"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field } from "@/components/forms/field";
import { Alert } from "@/components/ui/alert";
import { Turnstile } from "@/components/forms/turnstile";
import { Button } from "@/components/ui/button";
import { forgotPasswordAction } from "../actions";

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(forgotPasswordAction, {});

  if (state.sent) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="success">
          Kalau email tersebut terdaftar, link reset password sudah kami kirim. Link berlaku 1 jam.
        </Alert>
        <Button asChild variant="outline">
          <Link href="/login">Kembali ke halaman masuk</Link>
        </Button>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <Field
        id="email"
        name="email"
        type="email"
        label="Email"
        autoComplete="email"
        inputMode="email"
        required
        error={state.error}
      />
      <Turnstile action="forgot" resetKey={state} />
      <Button type="submit" disabled={pending} aria-busy={pending}>
        {pending ? "Mengirim…" : "Kirim link reset"}
      </Button>
      <Link href="/login" className="text-center text-label font-normal text-primary hover:underline">
        Kembali ke halaman masuk
      </Link>
    </form>
  );
}
