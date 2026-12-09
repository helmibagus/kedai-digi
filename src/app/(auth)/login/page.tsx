import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

export default function LoginPage() {
  return (
    <AuthCard
      active="login"
      title="Selamat datang lagi"
      description="Masuk dengan email dan password akunmu."
    >
      <Suspense fallback={<div className="h-64 animate-pulse rounded-md bg-muted" />}>
        <LoginForm />
      </Suspense>
    </AuthCard>
  );
}
