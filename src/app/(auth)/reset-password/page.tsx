import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell, ShopShelves } from "@/components/auth/shop-front";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "Buat password baru", referrer: "no-referrer" };

export default function ResetPasswordPage() {
  return (
    <AuthShell panel={<ShopShelves />}>
      <AuthCard
        title="Buat password baru"
        description="Setelah diganti, kamu otomatis keluar dari semua perangkat lain."
      >
        <Suspense fallback={<div className="h-48 animate-pulse rounded-md bg-muted" />}>
          <ResetPasswordForm />
        </Suspense>
      </AuthCard>
    </AuthShell>
  );
}
