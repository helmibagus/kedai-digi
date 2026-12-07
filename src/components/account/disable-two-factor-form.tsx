"use client";

import { useActionState } from "react";
import { disableTwoFactorAction } from "@/app/(account)/security-actions";
import { Field } from "@/components/forms/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Menonaktifkan 2FA membutuhkan re-authentication (password + kode 2FA). */
export function DisableTwoFactorForm() {
  const [state, action, pending] = useActionState(disableTwoFactorAction, {});
  return (
    <details className="rounded-md border border-border p-4">
      <summary className="cursor-pointer text-label">Nonaktifkan 2FA</summary>
      <form action={action} className="mt-4 flex flex-col gap-4">
        {state.error ? <Alert variant="error">{state.error}</Alert> : null}
        <Field
          id="disable-password"
          name="password"
          type="password"
          label="Password"
          autoComplete="current-password"
          required
        />
        <Field
          id="disable-code"
          name="code"
          label="Kode 2FA"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
        />
        <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
          {pending ? "Memproses…" : "Nonaktifkan 2FA"}
        </Button>
      </form>
    </details>
  );
}
