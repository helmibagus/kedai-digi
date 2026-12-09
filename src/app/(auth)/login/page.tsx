import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell, ShopShelves } from "@/components/auth/shop-front";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

export default function LoginPage() {
  return (
    <AuthShell panel={<ShopShelves />}>
      <AuthCard
        active="login"
        title="Senang kamu mampir lagi"
        description="Masuk pakai email dan password akunmu."
      >
        <Suspense fallback={<div className="h-64 animate-pulse rounded-md bg-muted" />}>
          <LoginForm />
        </Suspense>
      </AuthCard>
    </AuthShell>
  );
}
