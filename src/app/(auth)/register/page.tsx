import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { getRegistrationMode } from "@/server/ops/launch";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Daftar" };

export default function RegisterPage() {
  return (
    <AuthCard
      active="register"
      title="Buat akun gratis"
      description="Cukup nama, email, dan password. Langsung bisa belanja dan kumpulkan level."
    >
      <Suspense fallback={<div className="h-96 animate-pulse rounded-md bg-muted" />}>
        <Form />
      </Suspense>
    </AuthCard>
  );
}

async function Form() {
  const mode = await getRegistrationMode();
  return <RegisterForm inviteOnly={mode === "invite"} />;
}
