import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { SessionsCard, TwoFactorCard } from "@/components/account/security-panels";
import { requiresTwoFactor } from "@/server/auth/permissions";
import { requireStaff } from "@/server/auth/session";

export const metadata: Metadata = { title: "Keamanan admin" };

export default function AdminSecurityPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminSecurityContent />
    </Suspense>
  );
}

async function AdminSecurityContent() {
  // Satu-satunya halaman admin yang boleh dibuka sebelum 2FA aktif.
  const user = await requireStaff({ allowWithoutTwoFactor: true });
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-h1">Keamanan akun admin</h1>
      <TwoFactorCard user={user} required={requiresTwoFactor(user.role)} returnHref="/admin" />
      <SessionsCard userId={user.id} />
    </div>
  );
}
