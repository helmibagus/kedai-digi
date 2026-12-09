"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type State =
  | { ok: true; accounts: string[]; files: Array<{ id: string; name: string }> }
  | { ok: false; error: string }
  | null;

/** Form buka data pesanan khusus SUPER_ADMIN (alasan + re-auth). Hasil hanya ada di memori halaman. */
export function AdminReveal({
  itemId,
  action,
}: {
  itemId: string;
  action: (prev: State, formData: FormData) => Promise<State>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  if (state?.ok) {
    return (
      <div className="flex flex-col gap-2">
        <Alert variant="warning">Akses ini tercatat di AuditLog dan DeliveryAccessLog.</Alert>
        <pre className="max-h-64 overflow-auto rounded-md bg-secondary p-3 font-mono text-caption whitespace-pre-wrap break-all">
          {state.accounts.join("\n")}
          {state.files.length ? `\n${state.files.map((f) => `[file] ${f.name}`).join("\n")}` : ""}
        </pre>
      </div>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="itemId" value={itemId} />
      <div className="flex flex-col gap-1">
        <label htmlFor={`reason-${itemId}`} className="text-caption text-muted-foreground">
          Alasan (mis. nomor tiket support)
        </label>
        <Input id={`reason-${itemId}`} name="reason" required minLength={10} maxLength={300} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          placeholder="Password"
          className="w-44"
          aria-label="Password"
        />
        <Input
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          placeholder="Kode 2FA"
          className="w-28"
          aria-label="Kode 2FA"
        />
      </div>
      {state && !state.ok ? <Alert variant="warning">{state.error}</Alert> : null}
      <Button type="submit" variant="destructive" disabled={pending} className="w-fit">
        {pending ? "Membuka…" : "Buka data (tercatat)"}
      </Button>
    </form>
  );
}
