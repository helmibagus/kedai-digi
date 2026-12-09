import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell, EmptyMemberCard } from "@/components/auth/shop-front";
import { getRegistrationMode } from "@/server/ops/launch";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Daftar" };

export default function RegisterPage() {
  return (
    <AuthShell panel={<EmptyMemberCard />}>
      <AuthCard
        active="register"
        title="Buka akun, gratis"
        description="Cukup nama, email, dan password. Kartu langgananmu langsung aktif."
      >
        <Suspense fallback={<div className="h-96 animate-pulse rounded-md bg-muted" />}>
          <Form />
        </Suspense>
      </AuthCard>
    </AuthShell>
  );
}

async function Form() {
  const mode = await getRegistrationMode();
  return <RegisterForm inviteOnly={mode === "invite"} />;
}
