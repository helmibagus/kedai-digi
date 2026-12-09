import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { authConfig, type MfaState } from "@/auth.config";
import { db } from "@/server/db";
import { hmac, randomToken } from "@/server/crypto";
import { env } from "@/server/env";
import { writeAuditLog } from "@/server/audit";
import { sendEmail } from "@/server/email/send";
import { getLogger } from "@/server/observability/logger";
import { maskEmail } from "@/server/observability/redact";
import { hit, peek, RATE_LIMITS } from "@/server/auth/rate-limit";
import { verifyPassword } from "@/server/auth/password";
import { verifyTwoFactor } from "@/server/auth/two-factor";
import {
  isRole,
  isStaff,
  requiresTwoFactor,
  sessionMaxAgeSeconds,
  type Role,
} from "@/server/auth/permissions";

/**
 * Kode error login. Dikirim ke form login (bukan pesan mentah) agar pesan tetap
 * generik dan tidak membocorkan apakah email terdaftar.
 */
export type LoginErrorCode =
  "invalid_credentials" | "locked" | "rate_limited" | "email_not_verified" | "totp_required" | "totp_invalid";

class LoginError extends CredentialsSignin {
  constructor(code: LoginErrorCode) {
    super();
    this.code = code;
  }
}

const credentialsSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
  code: z.string().max(32).optional(),
});

const log = getLogger({ module: "auth" });

function clientInfo(request: Request) {
  const fwd = request.headers.get("x-forwarded-for");
  const ip = fwd?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || null;
  const userAgent = request.headers.get("user-agent")?.slice(0, 512) ?? null;
  return { ip, userAgent };
}

function mfaStateFor(role: Role, twoFactorEnabled: boolean): MfaState {
  if (twoFactorEnabled) return "verified";
  return requiresTwoFactor(role) ? "setup_required" : "none";
}

async function recordFailure(identifier: string, ip: string | null, userId?: string) {
  await db.loginAttempt.create({ data: { identifier, ip, success: false } });
  const ipHit = ip ? hit(`login:ip:${ip}`, RATE_LIMITS.loginPerIp) : Promise.resolve(null);
  const acctHit = await hit(`login:acct:${identifier}`, RATE_LIMITS.loginPerAccount);
  await ipHit;
  if (userId && !acctHit.ok) {
    // 5 gagal / 15 menit → lockout 15 menit (PRD 19.1).
    await db.user.update({
      where: { id: userId },
      data: { lockedUntil: new Date(Date.now() + RATE_LIMITS.loginPerAccount.windowSec * 1000) },
    });
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { type: "email" },
        password: { type: "password" },
        code: { type: "text" },
      },
      async authorize(raw, request) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) throw new LoginError("invalid_credentials");
        const email = parsed.data.email.toLowerCase().trim();
        const identifier = hmac(`login:${email}`, env().HASH_PEPPER);
        const { ip, userAgent } = clientInfo(request);

        if (ip && !(await peek(`login:ip:${ip}`, RATE_LIMITS.loginPerIp)).ok) {
          throw new LoginError("rate_limited");
        }

        const user = await db.user.findUnique({ where: { email } });
        if (user?.lockedUntil && user.lockedUntil > new Date()) {
          throw new LoginError("locked");
        }

        const passwordOk = await verifyPassword(user?.passwordHash, parsed.data.password);
        if (!user || !passwordOk || user.status !== "ACTIVE" || !isRole(user.role)) {
          await recordFailure(identifier, ip, user?.id);
          log.info({ email: maskEmail(email), ip }, "login gagal");
          throw new LoginError("invalid_credentials");
        }

        if (!user.emailVerifiedAt) throw new LoginError("email_not_verified");

        if (user.twoFactorEnabled) {
          if (!parsed.data.code) throw new LoginError("totp_required");
          const limit = await hit(`2fa:${user.id}`, RATE_LIMITS.twoFactorPerUser);
          if (!limit.ok) throw new LoginError("rate_limited");
          if (!(await verifyTwoFactor(user.id, parsed.data.code))) {
            await recordFailure(identifier, ip, user.id);
            throw new LoginError("totp_invalid");
          }
        }

        await db.$transaction([
          db.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date(), lockedUntil: null, failedLoginCount: 0 },
          }),
          db.loginAttempt.create({ data: { identifier, ip, success: true } }),
        ]);

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          mfa: mfaStateFor(user.role, user.twoFactorEnabled),
          sessionVersion: user.sessionVersion,
          clientIp: ip,
          clientUserAgent: userAgent,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      // ── Login baru: buat baris Session ──────────────────────────
      if (user?.id && user.role) {
        const maxAge = sessionMaxAgeSeconds(user.role);
        const expires = new Date(Date.now() + maxAge * 1000);
        const sessionToken = randomToken(32);

        const knownDevice =
          isStaff(user.role) && user.clientUserAgent
            ? await db.session.findFirst({
                where: { userId: user.id, userAgent: user.clientUserAgent },
                select: { id: true },
              })
            : { id: "n/a" };

        await db.session.create({
          data: {
            sessionToken,
            userId: user.id,
            expires,
            ip: user.clientIp,
            userAgent: user.clientUserAgent,
          },
        });

        if (isStaff(user.role)) {
          await writeAuditLog({
            actorId: user.id,
            action: "auth.login",
            entityType: "User",
            entityId: user.id,
            ip: user.clientIp,
            userAgent: user.clientUserAgent,
          });
          if (!knownDevice && user.email) {
            // PRD 6.7: notifikasi login admin dari perangkat baru. Gagal kirim tidak memblokir login.
            await sendEmail({
              to: user.email,
              template: "admin-new-login",
              props: {
                name: user.name ?? null,
                ip: user.clientIp ?? "tidak diketahui",
                userAgent: user.clientUserAgent ?? "tidak diketahui",
                time: new Date(),
              },
            });
          }
        }

        token.uid = user.id;
        token.sid = sessionToken;
        token.role = user.role;
        token.mfa = user.mfa ?? "none";
        token.sv = user.sessionVersion ?? 0;
        token.sexp = Math.floor(expires.getTime() / 1000);
        return token;
      }

      // ── Request berikutnya: validasi sesi ke database ───────────
      if (!token.sid || !token.uid) return null;
      const session = await db.session.findUnique({
        where: { sessionToken: token.sid },
        select: {
          id: true,
          userId: true,
          expires: true,
          revokedAt: true,
          lastSeenAt: true,
          user: {
            select: { role: true, status: true, sessionVersion: true, twoFactorEnabled: true, name: true },
          },
        },
      });
      const now = new Date();
      if (
        !session ||
        session.userId !== token.uid ||
        session.revokedAt ||
        session.expires <= now ||
        session.user.status !== "ACTIVE" ||
        session.user.sessionVersion !== token.sv ||
        !isRole(session.user.role)
      ) {
        return null;
      }

      // Role/2FA bisa berubah selama sesi; selalu ikuti database.
      token.role = session.user.role;
      token.name = session.user.name;
      if (token.mfa !== "verified") {
        token.mfa = mfaStateFor(session.user.role, session.user.twoFactorEnabled);
        // Baru selesai mendaftar 2FA di sesi ini → dianggap terverifikasi.
        if (session.user.twoFactorEnabled) token.mfa = "verified";
      }

      if (now.getTime() - session.lastSeenAt.getTime() > 5 * 60_000) {
        await db.session.update({ where: { id: session.id }, data: { lastSeenAt: now } });
      }
      return token;
    },
  },
  events: {
    async signOut(message) {
      const sid = "token" in message ? message.token?.sid : undefined;
      if (sid) {
        await db.session.updateMany({
          where: { sessionToken: sid, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    },
  },
  logger: {
    error(error) {
      // CredentialsSignin adalah alur normal (password salah), bukan error sistem.
      if (error instanceof CredentialsSignin) return;
      log.error({ err: { name: error.name, message: error.message } }, "auth error");
    },
    warn(code) {
      log.warn({ code }, "auth warning");
    },
  },
});
