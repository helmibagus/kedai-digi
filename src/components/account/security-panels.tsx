import { MonitorSmartphone } from "lucide-react";
import { logoutAllDevicesAction } from "@/app/(account)/security-actions";
import { TwoFactorSetup } from "@/components/account/two-factor-setup";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatDateTimeWib } from "@/lib/format";
import type { CurrentUser } from "@/lib/auth/session";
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
  const sessions = await db.session.findMany({
    where: { userId, revokedAt: null, expires: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, userAgent: true, ip: true, lastSeenAt: true, createdAt: true },
    take: 20,
  });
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
