"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field } from "@/components/forms/field";
import { PasswordField } from "@/components/forms/password-field";
import { TrackEvent } from "@/components/analytics/track-event";
import { Alert } from "@/components/ui/alert";
import { Turnstile } from "@/components/forms/turnstile";
import { Button } from "@/components/ui/button";
import { registerAction } from "../actions";

export function RegisterForm({ inviteOnly = false }: { inviteOnly?: boolean }) {
  const [state, formAction, pending] = useActionState(registerAction, {});

  if (state.ok) {
    return (
      <div className="flex flex-col gap-4">
        <TrackEvent name="sign_up" params={{ method: "email" }} />
        <Alert variant="success">
          <p className="font-semibold">Cek email kamu.</p>
          <p>
            Kami kirim link verifikasi ke <span className="font-semibold">{state.email}</span>. Link berlaku
            24 jam. Tidak ada di inbox? Cek folder spam atau promosi.
          </p>
        </Alert>
        <Button asChild variant="outline">
          <Link href="/login">Ke halaman masuk</Link>
        </Button>
      </div>
    );
  }

  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.formError ? <Alert variant="error">{state.formError}</Alert> : null}
      {inviteOnly ? (
        <Field
          id="inviteCode"
          name="inviteCode"
          label="Kode undangan"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          hint="Kedai Digi sedang soft launch. Kode ada di pesan undangan kamu."
          required
          error={fe.inviteCode}
        />
      ) : null}
      <Field id="name" name="name" label="Nama" autoComplete="name" required error={fe.name} />
      <Field
        id="email"
        name="email"
        type="email"
        label="Email"
        autoComplete="email"
        inputMode="email"
        required
        error={fe.email}
      />
      <PasswordField
        id="password"
        name="password"
        label="Password"
        autoComplete="new-password"
        hint="Minimal 10 karakter, kombinasi huruf dan angka."
        required
        error={fe.password}
      />
      <PasswordField
        id="confirmPassword"
        name="confirmPassword"
        label="Ulangi password"
        autoComplete="new-password"
        required
        error={fe.confirmPassword}
      />
      <div className="flex flex-col gap-1.5">
        <label className="flex items-start gap-3 text-label font-normal">
          <input
            type="checkbox"
            name="acceptTerms"
            className="mt-0.5 size-5 shrink-0 accent-[var(--kd-hijau-kedai)]"
            aria-invalid={fe.acceptTerms ? true : undefined}
            aria-describedby={fe.acceptTerms ? "acceptTerms-error" : undefined}
          />
          <span>
            Saya setuju dengan{" "}
            <Link href="/syarat-ketentuan" className="text-primary underline" target="_blank">
              Syarat & Ketentuan
            </Link>{" "}
            dan{" "}
            <Link href="/kebijakan-refund" className="text-primary underline" target="_blank">
              Kebijakan Refund
            </Link>
            , termasuk bahwa saldo tidak dapat dicairkan.
          </span>
        </label>
        {fe.acceptTerms ? (
          <p id="acceptTerms-error" className="text-caption text-destructive">
            {fe.acceptTerms}
          </p>
        ) : null}
      </div>
      <Turnstile action="register" resetKey={state} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {pending ? "Mendaftarkan…" : "Daftar gratis"}
      </Button>
      <p className="text-center text-label font-normal text-muted-foreground">
        Sudah punya akun?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Masuk
        </Link>
      </p>
    </form>
  );
}
