import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell, ShopShelves } from "@/components/auth/shop-front";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Lupa password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell panel={<ShopShelves />}>
      <AuthCard
        title="Lupa password"
        description="Masukkan email akunmu. Kami kirim link untuk membuat password baru."
      >
        <ForgotPasswordForm />
      </AuthCard>
    </AuthShell>
  );
}
