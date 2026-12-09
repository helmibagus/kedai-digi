import { Check, ShieldCheck, X } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { PageHeader } from "@/components/account/page-header";
import { PrivacyCard, SessionsCard, TwoFactorCard } from "@/components/account/security-panels";
import { isStaff, requiresTwoFactor } from "@/server/auth/permissions";
import { requireUser } from "@/server/auth/session";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Keamanan akun" };

export default function SecurityPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SecurityContent />
    </Suspense>
  );
}

async function SecurityContent() {
  const user = await requireUser("/dashboard/security");
  const checks = [
    { label: "Email terverifikasi", ok: user.emailVerified },
    { label: "Password terpasang", ok: true },
    { label: "Verifikasi dua langkah (2FA)", ok: user.twoFactorEnabled, href: "#2fa" },
  ];
  const score = checks.filter((c) => c.ok).length;
  const full = score === checks.length;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        icon={ShieldCheck}
        title="Keamanan akun"
        description="Lindungi saldo dan data pesananmu dari orang lain."
      />

      <section
        aria-labelledby="perlindungan"
        className={cn(
          "relative flex flex-col gap-5 overflow-hidden rounded-2xl p-6 shadow-kartu sm:flex-row sm:items-center sm:justify-between",
          full ? "bg-hijau-kedai text-putih" : "bg-kunyit-muda text-tinta",
        )}
      >
        <div className="flex items-center gap-4">
          <span
            className={cn(
              "grid size-16 shrink-0 place-items-center rounded-full text-h2 font-extrabold tabular-nums",
              full ? "bg-kunyit text-tinta" : "bg-card text-tinta ring-4 ring-kunyit",
            )}
          >
            {score}/{checks.length}
          </span>
          <div>
            <h2 id="perlindungan" className="text-h3">
              {full ? "Akunmu terlindungi penuh" : "Satu langkah lagi untuk akun yang aman"}
            </h2>
            <p className={cn("text-body", full ? "text-putih/80" : "text-muted-foreground")}>
              {full
                ? "Login butuh password dan kode dari aplikasi authenticator."
                : "Aktifkan 2FA supaya akun tetap aman walau password bocor."}
            </p>
          </div>
        </div>
        <ul className="flex flex-col gap-1.5">
          {checks.map((c) => (
            <li key={c.label} className="flex items-center gap-2 text-label">
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-5 place-items-center rounded-full",
                  c.ok
                    ? full
                      ? "bg-kunyit text-tinta"
                      : "bg-hijau-kedai text-putih"
                    : "bg-destructive text-putih",
                )}
              >
                {c.ok ? (
                  <Check className="size-3" strokeWidth={3} />
                ) : (
                  <X className="size-3" strokeWidth={3} />
                )}
              </span>
              {c.href && !c.ok ? (
                <a href={c.href} className="underline underline-offset-2">
                  {c.label}
                </a>
              ) : (
                c.label
              )}
              <span className="sr-only">{c.ok ? "(aktif)" : "(belum aktif)"}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <div id="2fa" className="scroll-mt-6">
            <TwoFactorCard
              user={user}
              required={requiresTwoFactor(user.role)}
              returnHref="/dashboard/security"
            />
          </div>
          <SessionsCard userId={user.id} />
        </div>
        {isStaff(user.role) ? null : <PrivacyCard userId={user.id} twoFactor={user.twoFactorEnabled} />}
      </div>
    </div>
  );
}
