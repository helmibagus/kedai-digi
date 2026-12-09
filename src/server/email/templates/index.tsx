import { Link, Text } from "@react-email/components";
import { formatDateTimeWib } from "@/shared/format";
import { brand, ButtonLink, EmailLayout, Heading, InfoPanel, Muted, Paragraph } from "./layout";

/**
 * Template email transaksional dasar (PRD 6.7). Tidak ada template yang memuat
 * password, kredensial produk, kode voucher, atau data pembayaran lengkap.
 */

type WithApp<P> = P & { appUrl: string };

const greet = (name: string | null | undefined) => (name ? `Halo, ${name}!` : "Halo!");

export function VerifyEmail(p: WithApp<{ name: string | null; url: string }>) {
  return (
    <EmailLayout preview="Satu langkah lagi: verifikasi email kamu." appUrl={p.appUrl}>
      <Heading>{greet(p.name)}</Heading>
      <Paragraph>
        Terima kasih sudah daftar di Kedai Digi. Klik tombol di bawah untuk memverifikasi email kamu. Link
        berlaku 24 jam.
      </Paragraph>
      <ButtonLink href={p.url}>Verifikasi email</ButtonLink>
      <Muted>
        Tombol tidak bisa diklik? Salin link ini ke browser:{" "}
        <Link href={p.url} style={{ color: brand.hijauKedai, wordBreak: "break-all" }}>
          {p.url}
        </Link>
      </Muted>
      <Muted>Tidak merasa mendaftar? Abaikan email ini. Akun tidak akan aktif tanpa verifikasi.</Muted>
    </EmailLayout>
  );
}

export function ResetPassword(p: WithApp<{ name: string | null; url: string }>) {
  return (
    <EmailLayout preview="Link untuk membuat password baru." appUrl={p.appUrl}>
      <Heading>{greet(p.name)}</Heading>
      <Paragraph>
        Kami menerima permintaan reset password untuk akun Kedai Digi kamu. Klik tombol di bawah untuk membuat
        password baru. Link berlaku 1 jam dan hanya bisa dipakai sekali.
      </Paragraph>
      <ButtonLink href={p.url}>Buat password baru</ButtonLink>
      <Muted>Setelah password diganti, kamu otomatis keluar dari semua perangkat lain.</Muted>
      <InfoPanel>
        <Text style={{ fontSize: 14, lineHeight: "20px", margin: 0, color: brand.tinta }}>
          Tidak merasa meminta reset? Abaikan email ini. Password kamu tetap aman dan tidak berubah.
        </Text>
      </InfoPanel>
    </EmailLayout>
  );
}

export function AdminNewLogin(
  p: WithApp<{ name: string | null; ip: string; userAgent: string; time: Date }>,
) {
  return (
    <EmailLayout preview="Login baru ke akun admin Kedai Digi." appUrl={p.appUrl}>
      <Heading>Login dari perangkat baru</Heading>
      <Paragraph>
        Akun admin kamu baru saja masuk dari perangkat yang belum pernah dipakai sebelumnya.
      </Paragraph>
      <InfoPanel>
        <Text style={{ fontSize: 14, lineHeight: "22px", margin: 0, color: brand.tinta }}>
          Waktu: {formatDateTimeWib(p.time)}
          <br />
          Alamat IP: {p.ip}
          <br />
          Perangkat: {p.userAgent}
        </Text>
      </InfoPanel>
      <Paragraph>
        Kalau ini kamu, tidak perlu melakukan apa-apa. Kalau bukan, segera ganti password, keluar dari semua
        perangkat, dan hubungi Super Admin.
      </Paragraph>
      <ButtonLink href={`${p.appUrl}/admin/security`}>Periksa keamanan akun</ButtonLink>
    </EmailLayout>
  );
}

export function PasswordChanged(p: WithApp<{ name: string | null; time: Date }>) {
  return (
    <EmailLayout preview="Password akun Kedai Digi kamu sudah diganti." appUrl={p.appUrl}>
      <Heading>{greet(p.name)}</Heading>
      <Paragraph>
        Password akun Kedai Digi kamu diganti pada {formatDateTimeWib(p.time)}. Semua sesi di perangkat lain
        sudah dikeluarkan.
      </Paragraph>
      <Muted>Bukan kamu? Segera reset password dan hubungi kami lewat halaman Kontak.</Muted>
    </EmailLayout>
  );
}

/**
 * Notifikasi umum (deposit berhasil, pesanan selesai/gagal, refund, balasan tiket).
 * Isinya hanya ringkasan + link ke halaman terkait, tanpa kode atau kredensial.
 */
export function Notification(
  p: WithApp<{ title: string; lines: string[]; ctaLabel?: string; ctaPath?: string }>,
) {
  return (
    <EmailLayout preview={p.title} appUrl={p.appUrl}>
      <Heading>{p.title}</Heading>
      {p.lines.map((line, i) => (
        <Paragraph key={i}>{line}</Paragraph>
      ))}
      {p.ctaLabel && p.ctaPath ? (
        <ButtonLink href={`${p.appUrl}${p.ctaPath}`}>{p.ctaLabel}</ButtonLink>
      ) : null}
    </EmailLayout>
  );
}

export const EMAIL_TEMPLATES = {
  "verify-email": { component: VerifyEmail, subject: () => "Verifikasi email akun Kedai Digi" },
  "reset-password": { component: ResetPassword, subject: () => "Reset password Kedai Digi" },
  "admin-new-login": {
    component: AdminNewLogin,
    subject: () => "Login admin dari perangkat baru",
  },
  "password-changed": { component: PasswordChanged, subject: () => "Password kamu sudah diganti" },
  notification: {
    component: Notification,
    subject: (p: { title: string }) => p.title,
  },
} as const;

export type EmailTemplateName = keyof typeof EMAIL_TEMPLATES;

export type EmailTemplateProps<T extends EmailTemplateName> = Omit<
  Parameters<(typeof EMAIL_TEMPLATES)[T]["component"]>[0],
  "appUrl"
>;
