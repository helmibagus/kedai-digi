import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { PrivacyCard, SessionsCard, TwoFactorCard } from "@/components/account/security-panels";
import { isStaff, requiresTwoFactor } from "@/server/auth/permissions";
import { requireUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Keamanan akun" };

export default function SecurityPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SecurityContent />
    </Suspense>
  );
}

async function SecurityContent() {
  const user = await requireUser("/dashboard/security");
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-h1">Keamanan akun</h1>
      <TwoFactorCard user={user} required={requiresTwoFactor(user.role)} returnHref="/dashboard/security" />
      <SessionsCard userId={user.id} />
      {isStaff(user.role) ? null : <PrivacyCard userId={user.id} twoFactor={user.twoFactorEnabled} />}
    </div>
  );
}
