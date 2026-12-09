"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { PasswordField } from "@/components/forms/password-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { resetPasswordAction } from "../actions";

export function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? "";
  const [state, formAction, pending] = useActionState(resetPasswordAction, {});

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="warning">Link reset tidak lengkap. Minta link baru dari halaman Lupa password.</Alert>
        <Button asChild variant="outline">
          <Link href="/forgot-password">Minta link baru</Link>
        </Button>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {state.error ? (
        <Alert variant="error">
          {state.error}{" "}
          <Link href="/forgot-password" className="font-semibold underline">
            Minta link baru
          </Link>
        </Alert>
      ) : null}
      <input type="hidden" name="token" value={token} />
      <PasswordField
        id="password"
        name="password"
        label="Password baru"
        autoComplete="new-password"
        hint="Minimal 10 karakter, kombinasi huruf dan angka."
        required
        error={state.fieldErrors?.password}
      />
      <PasswordField
        id="confirmPassword"
        name="confirmPassword"
        label="Ulangi password baru"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.confirmPassword}
      />
      <Button type="submit" disabled={pending} aria-busy={pending}>
        {pending ? "Menyimpan…" : "Simpan password baru"}
      </Button>
    </form>
  );
}
