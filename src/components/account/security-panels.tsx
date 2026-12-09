import { Laptop, LogOut, Smartphone, Tablet } from "lucide-react";
import { DeleteAccountForm } from "@/components/account/delete-account-form";
import { checkAccountDeletion } from "@/server/account/privacy";
import { listActiveSessions } from "@/server/auth/session";
import { logoutAllDevicesAction } from "@/app/(account)/security-actions";
import { TwoFactorSetup } from "@/components/account/two-factor-setup";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { describeUserAgent } from "@/shared/user-agent";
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
        <CardTitle>Perangkat yang masuk</CardTitle>
        <CardDescription>
          Tidak mengenali salah satunya? Keluarkan semua perangkat lalu ganti password.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col gap-2">
          {sessions.map((s, i) => {
            const d = describeUserAgent(s.userAgent);
            const Icon = d.kind === "mobile" ? Smartphone : d.kind === "tablet" ? Tablet : Laptop;
            return (
              <li key={s.id} className="flex items-center gap-3 rounded-xl bg-background px-3 py-2.5">
                <span
                  aria-hidden="true"
                  className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-hijau-kedai"
                >
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-label">
                    {d.label}
                    {i === 0 ? (
                      <span className="rounded-full bg-hijau-kedai px-2 py-0.5 text-caption font-semibold text-putih">
                        paling baru aktif
                      </span>
                    ) : null}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    Aktif {formatDateTimeWib(s.lastSeenAt)}
                    {s.ip ? `, IP ${s.ip}` : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
        <form action={logoutAllDevicesAction}>
          <Button type="submit" variant="outline">
            <LogOut aria-hidden="true" /> Keluar dari semua perangkat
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
