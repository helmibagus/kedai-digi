import "server-only";
import { db } from "@/server/db";
import { verifyPassword } from "./password";
import { hit, RATE_LIMITS } from "./rate-limit";
import { verifyTwoFactor } from "./two-factor";

/**
 * Re-authentication untuk aksi sensitif (PRD 6.4): adjustment saldo, refund manual,
 * perubahan konfigurasi provider, membuka data pengiriman pelanggan.
 *
 * Aksi sensitif menerima password (+ kode 2FA jika aktif) bersama payload-nya dan
 * memanggil fungsi ini sebelum menjalankan perubahan. Tidak ada "jendela" reauth yang
 * disimpan, sehingga setiap aksi sensitif dikonfirmasi ulang.
 */
export async function verifyReauthentication(
  userId: string,
  input: { password: string; code?: string },
): Promise<{ ok: true } | { ok: false; reason: "invalid" | "rate_limited" | "two_factor_required" }> {
  const limit = await hit(`reauth:${userId}`, RATE_LIMITS.twoFactorPerUser);
  if (!limit.ok) return { ok: false, reason: "rate_limited" };

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true, twoFactorEnabled: true, status: true },
  });
  if (!user || user.status !== "ACTIVE") return { ok: false, reason: "invalid" };
  if (!(await verifyPassword(user.passwordHash, input.password))) return { ok: false, reason: "invalid" };
  if (user.twoFactorEnabled) {
    if (!input.code) return { ok: false, reason: "two_factor_required" };
    if (!(await verifyTwoFactor(userId, input.code))) return { ok: false, reason: "invalid" };
  }
  return { ok: true };
}
