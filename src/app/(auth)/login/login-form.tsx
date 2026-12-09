"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useState } from "react";
import { Field } from "@/components/forms/field";
import { PasswordField } from "@/components/forms/password-field";
import { Alert } from "@/components/ui/alert";
import { Turnstile } from "@/components/forms/turnstile";
import { Button } from "@/components/ui/button";
import { loginAction, resendVerificationAction, type LoginState } from "../actions";

const ERROR_MESSAGES: Record<NonNullable<LoginState["error"]>, string> = {
  invalid_credentials: "Email atau password salah. Periksa lagi, lalu coba masuk.",
  locked: "Terlalu banyak percobaan gagal. Akun dikunci sementara, coba lagi dalam 15 menit.",
  rate_limited: "Terlalu banyak percobaan dari jaringan ini. Tunggu beberapa menit, lalu coba lagi.",
  email_not_verified: "Email kamu belum diverifikasi. Cek inbox atau kirim ulang link verifikasi.",
  totp_required: "Masukkan kode 2FA dari aplikasi authenticator.",
  totp_invalid: "Kode 2FA salah atau sudah dipakai. Masukkan kode terbaru dari aplikasi authenticator.",
  challenge: "Selesaikan verifikasi keamanan di atas tombol, lalu coba lagi.",
  unknown: "Ada gangguan saat masuk. Coba lagi sebentar lagi.",
};

export function LoginForm() {
  const params = useSearchParams();
  const [state, formAction, pending] = useActionState(loginAction, { step: "password" });
  const [resendState, resendAction, resending] = useActionState(resendVerificationAction, {});
  // Input dikontrol agar tetap terisi saat lanjut ke langkah kode 2FA.
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const verify = params.get("verify");
  const reset = params.get("reset");

  return (
    <div className="flex flex-col gap-5">
      {verify === "ok" ? <Alert variant="success">Email berhasil diverifikasi. Silakan masuk.</Alert> : null}
      {verify === "invalid" ? (
        <Alert variant="warning">
          Link verifikasi sudah kedaluwarsa atau sudah dipakai. Masuk untuk mengirim ulang.
        </Alert>
      ) : null}
      {reset ? (
        <Alert variant="success">Password berhasil diganti. Silakan masuk dengan password baru.</Alert>
      ) : null}
      {state.error ? <Alert variant="error">{ERROR_MESSAGES[state.error]}</Alert> : null}

      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <input type="hidden" name="callbackUrl" value={params.get("callbackUrl") ?? ""} />
        <Field
          id="email"
          name="email"
          type="email"
          label="Email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={state.step === "totp"}
        />
        <PasswordField
          id="password"
          name="password"
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          readOnly={state.step === "totp"}
        />
        {state.step === "totp" ? (
          <Field
            id="code"
            name="code"
            label="Kode 2FA"
            hint="6 digit dari aplikasi authenticator, atau kode pemulihan."
            autoComplete="one-time-code"
            inputMode="numeric"
            autoFocus
            required
          />
        ) : null}
        <Link
          href="/forgot-password"
          className="-mt-2 w-fit self-end text-label font-normal text-primary hover:underline"
        >
          Lupa password?
        </Link>
        {state.challenge ? <Turnstile action="login" resetKey={state} /> : null}
        <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
          {pending ? "Memproses…" : state.step === "totp" ? "Verifikasi & masuk" : "Masuk"}
        </Button>
      </form>

      {state.error === "email_not_verified" ? (
        <form action={resendAction}>
          <input type="hidden" name="email" value={email} />
          {resendState.sent ? (
            <Alert variant="info">
              Kalau email terdaftar dan belum diverifikasi, link baru sudah kami kirim.
            </Alert>
          ) : (
            <Button type="submit" variant="outline" className="w-full" disabled={resending}>
              Kirim ulang link verifikasi
            </Button>
          )}
        </form>
      ) : null}

      <p className="text-center text-label font-normal text-muted-foreground">
        Belum punya akun?{" "}
        <Link href="/register" className="font-semibold text-primary hover:underline">
          Daftar gratis
        </Link>
      </p>
    </div>
  );
}
