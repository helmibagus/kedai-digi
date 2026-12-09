"use client";

import { Copy, ShieldCheck } from "lucide-react";
import { useActionState, useState } from "react";
import { twoFactorSetupAction } from "@/app/(account)/security-actions";
import { Field } from "@/components/forms/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Alur aktivasi 2FA TOTP: mulai → scan QR → konfirmasi kode → simpan kode pemulihan. */
export function TwoFactorSetup({ onDoneHref }: { onDoneHref: string }) {
  const [current, action, pending] = useActionState(twoFactorSetupAction, { step: "idle" });
  const [copied, setCopied] = useState(false);

  if (current.step === "done") {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="success">
          2FA aktif. Mulai sekarang, login membutuhkan kode dari aplikasi authenticator.
        </Alert>
        <div className="rounded-md border border-border bg-warning-surface p-4">
          <p className="text-label">Simpan kode pemulihan ini di tempat aman</p>
          <p className="mt-1 text-caption text-warning">
            Setiap kode hanya bisa dipakai sekali, untuk masuk jika ponsel hilang. Kode tidak akan ditampilkan
            lagi.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-kode">
            {current.recoveryCodes.map((c) => (
              <li key={c} className="rounded-sm bg-card px-2 py-1 text-center">
                {c}
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={async () => {
              await navigator.clipboard.writeText(current.recoveryCodes.join("\n"));
              setCopied(true);
            }}
          >
            <Copy aria-hidden="true" /> {copied ? "Tersalin" : "Salin semua kode"}
          </Button>
        </div>
        <Button asChild>
          <a href={onDoneHref}>Saya sudah menyimpan kode pemulihan</a>
        </Button>
      </div>
    );
  }

  if (current.step === "scan") {
    return (
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="intent" value="confirm" />
        <ol className="list-decimal space-y-1 pl-5 text-body">
          <li>Buka aplikasi authenticator (Google Authenticator, Authy, 1Password, dll).</li>
          <li>Scan QR di bawah, atau masukkan kode setup secara manual.</li>
          <li>Ketik kode 6 digit yang muncul di aplikasi.</li>
        </ol>
        <div
          className="mx-auto size-48 rounded-md border border-border bg-card p-2 [&_svg]:size-full"
          role="img"
          aria-label="QR code untuk aplikasi authenticator"
          dangerouslySetInnerHTML={{ __html: current.qrSvg }}
        />
        <div>
          <p className="text-caption text-muted-foreground">Kode setup manual</p>
          <p className="break-all font-mono text-kode">{current.secret.match(/.{1,4}/g)?.join(" ")}</p>
        </div>
        {current.error ? <Alert variant="error">{current.error}</Alert> : null}
        <Field
          id="code"
          name="code"
          label="Kode 6 digit"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
        />
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Memeriksa…" : "Aktifkan 2FA"}
        </Button>
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="intent" value="start" />
      {current.error ? <Alert variant="error">{current.error}</Alert> : null}
      <Button type="submit" disabled={pending} aria-busy={pending}>
        <ShieldCheck aria-hidden="true" /> {pending ? "Menyiapkan…" : "Aktifkan 2FA"}
      </Button>
    </form>
  );
}
