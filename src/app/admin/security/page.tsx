import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { SessionsCard, TwoFactorCard } from "@/components/account/security-panels";
import { AdminHeader } from "@/components/admin/ui";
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
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Keamanan akun admin"
        description={`Masuk sebagai ${user.email}. Akun staf wajib memakai 2FA; keluarkan sesi yang tidak kamu kenali.`}
      />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <TwoFactorCard user={user} required={requiresTwoFactor(user.role)} returnHref="/admin" />
        <SessionsCard userId={user.id} />
      </div>
    </div>
  );
}
