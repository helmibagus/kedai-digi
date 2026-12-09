import { MonitorSmartphone } from "lucide-react";
import { DeleteAccountForm } from "@/components/account/delete-account-form";
import { checkAccountDeletion } from "@/server/account/privacy";
import { listActiveSessions } from "@/server/auth/session";
import { logoutAllDevicesAction } from "@/app/(account)/security-actions";
import { TwoFactorSetup } from "@/components/account/two-factor-setup";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import type { CurrentUser } from "@/server/auth/session";
import { DisableTwoFactorForm } from "./disable-two-factor-form";

export function TwoFactorCard({
  user,
  required,
  returnHref,
}: {
  user: CurrentUser;
  required: boolean;
  returnHref: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Verifikasi dua langkah (2FA)</CardTitle>
        <CardDescription>
          Saat login, selain password kamu juga memasukkan kode 6 digit dari aplikasi authenticator.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {user.twoFactorEnabled ? (
          <>
            <Alert variant="success">2FA aktif untuk akun ini.</Alert>
            {required ? (
              <p className="text-label font-normal text-muted-foreground">
                2FA wajib untuk akun admin. Kehilangan perangkat? Minta Super Admin mereset 2FA kamu.
              </p>
            ) : (
              <DisableTwoFactorForm />
            )}
          </>
        ) : (
          <>
            {required ? (
              <Alert variant="warning">
                Akun admin wajib mengaktifkan 2FA sebelum bisa membuka fitur admin lainnya.
              </Alert>
            ) : null}
            <TwoFactorSetup onDoneHref={returnHref} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

export async function SessionsCard({ userId }: { userId: string }) {
  const sessions = await listActiveSessions(userId);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Sesi aktif</CardTitle>
        <CardDescription>Perangkat yang sedang masuk ke akun kamu.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col divide-y divide-border">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-start gap-3 py-3">
              <MonitorSmartphone
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 text-muted-foreground"
              />
              <div className="min-w-0">
                <p className="truncate text-label">{s.userAgent ?? "Perangkat tidak dikenal"}</p>
                <p className="text-caption text-muted-foreground">
                  Terakhir aktif {formatDateTimeWib(s.lastSeenAt)}
                  {s.ip ? ` · IP ${s.ip}` : ""}
                </p>
              </div>
            </li>
          ))}
        </ul>
        <form action={logoutAllDevicesAction}>
          <Button type="submit" variant="outline">
            Keluar dari semua perangkat
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

/** Hak data pribadi: unduh data & hapus akun (PRD 6.4, UU PDP). Hanya untuk pelanggan. */
export async function PrivacyCard({ userId, twoFactor }: { userId: string; twoFactor: boolean }) {
  const check = await checkAccountDeletion(userId);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Data &amp; akun</CardTitle>
        <CardDescription>
          Unduh salinan data pribadimu, atau hapus akun. Catatan transaksi tetap disimpan sesuai kewajiban
          pajak, tanpa identitasmu.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <Button asChild variant="outline" className="w-fit">
          <a href="/dashboard/security/ekspor">Unduh data saya (JSON)</a>
        </Button>
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <h3 className="text-label">Hapus akun</h3>
          {check.ok ? (
            <DeleteAccountForm balanceLabel={formatRupiah(check.balance)} twoFactor={twoFactor} />
          ) : (
            <ul className="list-disc pl-5 text-body text-muted-foreground">
              {check.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
              <li>Selesaikan dulu hal di atas, lalu kembali ke halaman ini.</li>
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
