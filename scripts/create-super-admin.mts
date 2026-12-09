/**
 * Membuat akun SUPER_ADMIN pertama tanpa password, lalu mencetak link sekali pakai untuk
 * membuat password (berlaku 1 jam). Setelah login, 2FA wajib diaktifkan.
 *
 *   pnpm admin:create --email=owner@kedaidigi.com --name="Nama Pemilik"
 *
 * Membutuhkan DATABASE_URL (atau POSTGRES_PRISMA_URL), HASH_PEPPER, dan APP_URL di environment.
 */
import "dotenv/config";
import { createHmac, randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { pgPoolConfig, runtimeDatabaseUrl } from "../src/server/database-url";

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit?.slice(name.length + 3);
}

const email = arg("email")?.trim().toLowerCase();
const name = arg("name")?.trim() || null;
const { HASH_PEPPER, APP_URL } = process.env;
const DATABASE_URL = runtimeDatabaseUrl();

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Gunakan: pnpm admin:create --email=alamat@domain.com --name="Nama"');
  process.exit(1);
}
if (!DATABASE_URL || !HASH_PEPPER || !APP_URL) {
  console.error("DATABASE_URL, HASH_PEPPER, dan APP_URL wajib diisi.");
  process.exit(1);
}

const db = new PrismaClient({ adapter: new PrismaPg(pgPoolConfig(DATABASE_URL)) });

try {
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    console.error(`User ${email} sudah ada (role ${existing.role}). Tidak ada yang diubah.`);
    process.exit(1);
  }

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHmac("sha256", HASH_PEPPER).update(`auth-token:${token}`).digest("hex");

  await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email, name, role: "SUPER_ADMIN", emailVerifiedAt: new Date() },
    });
    await tx.wallet.create({ data: { userId: user.id } });
    await tx.authToken.create({
      data: {
        userId: user.id,
        type: "PASSWORD_RESET",
        tokenHash,
        expiresAt: new Date(Date.now() + 60 * 60_000),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: null,
        action: "admin.bootstrap_super_admin",
        entityType: "User",
        entityId: user.id,
        after: { email, role: "SUPER_ADMIN" },
        reason: "Dibuat lewat skrip create-super-admin",
      },
    });
  });

  console.log(`SUPER_ADMIN ${email} dibuat.`);
  console.log(`Buka link ini (berlaku 1 jam, sekali pakai) untuk membuat password:`);
  console.log(`${APP_URL.replace(/\/$/, "")}/reset-password?token=${token}`);
  console.log("Setelah login, aktifkan 2FA di /admin/security.");
} finally {
  await db.$disconnect();
}
