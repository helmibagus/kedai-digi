import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Lupa password" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="Lupa password"
      description="Masukkan email akunmu. Kami kirim link untuk membuat password baru."
    >
      <ForgotPasswordForm />
    </AuthCard>
  );
}
