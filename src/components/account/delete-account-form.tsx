"use client";

import { useActionState } from "react";
import { deleteAccountAction, type DeleteAccountState } from "@/app/(account)/security-actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function DeleteAccountForm({ balanceLabel, twoFactor }: { balanceLabel: string; twoFactor: boolean }) {
  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(deleteAccountAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      {state.error ? <Alert variant="error">{state.error}</Alert> : null}
      <label className="flex items-start gap-2 text-body">
        <input type="checkbox" name="forfeit" className="mt-1 size-4" required />
        <span>
          Saya paham saldo tersisa <strong>{balanceLabel}</strong> hangus dan tidak dapat dicairkan, data akun
          pesanan ikut dihapus, dan akun ini tidak bisa dipulihkan.
        </span>
      </label>
      <div className="grid gap-2 sm:grid-cols-3">
        <Input
          name="password"
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          required
        />
        {twoFactor ? (
          <Input name="code" inputMode="numeric" placeholder="Kode 2FA" autoComplete="one-time-code" />
        ) : null}
        <Input name="confirm" placeholder='Ketik "HAPUS"' autoComplete="off" required />
      </div>
      <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending} className="w-fit">
        {pending ? "Menghapus…" : "Hapus akun saya"}
      </Button>
    </form>
  );
}
