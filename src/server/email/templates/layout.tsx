import { Body, Container, Head, Hr, Html, Img, Link, Preview, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";

/**
 * Layout email Kedai Digi (design system §9): header hijau-kedai dengan logo reverse,
 * isi di atas putih, footer krem. Bahasa Indonesia, tanpa data rahasia (PRD 6.7).
 */
export const brand = {
  hijauKedai: "#0F5E4A",
  hijauTua: "#0A4536",
  kunyit: "#F2A93B",
  kunyitMuda: "#FDF1DC",
  krem: "#FBF7EF",
  putih: "#FFFFFF",
  tinta: "#1B2420",
  tintaRedup: "#5B6B64",
  garis: "#E6E0D4",
  font: '"Plus Jakarta Sans", -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
};

export function EmailLayout(props: { preview: string; appUrl: string; children: ReactNode }) {
  return (
    <Html lang="id">
      <Head />
      <Preview>{props.preview}</Preview>
      <Body style={{ backgroundColor: brand.krem, margin: 0, padding: "24px 0", fontFamily: brand.font }}>
        <Container
          style={{
            maxWidth: 560,
            margin: "0 auto",
            backgroundColor: brand.putih,
            borderRadius: 16,
            overflow: "hidden",
            border: `1px solid ${brand.garis}`,
          }}
        >
          <Section style={{ backgroundColor: brand.hijauKedai, padding: "20px 28px" }}>
            <Img
              src={`${props.appUrl}/brand/email-logo.png`}
              width="166"
              height="32"
              alt="Kedai Digi"
              style={{ display: "block" }}
            />
          </Section>
          <Section style={{ padding: "28px 28px 8px", color: brand.tinta }}>{props.children}</Section>
          <Hr style={{ borderColor: brand.garis, margin: "16px 28px" }} />
          <Section style={{ padding: "0 28px 24px" }}>
            <Text style={{ fontSize: 12, lineHeight: "18px", color: brand.tintaRedup, margin: 0 }}>
              Email ini dikirim otomatis oleh Kedai Digi. Kami tidak pernah meminta password, kode 2FA, atau
              kode voucher lewat email, chat, maupun telepon.
            </Text>
            <Text style={{ fontSize: 12, lineHeight: "18px", color: brand.tintaRedup, margin: "8px 0 0" }}>
              Butuh bantuan? Buka{" "}
              <Link href={`${props.appUrl}/kontak`} style={{ color: brand.hijauKedai }}>
                halaman Kontak
              </Link>
              .
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function Heading(props: { children: ReactNode }) {
  return (
    <Text
      style={{ fontSize: 22, lineHeight: "30px", fontWeight: 700, margin: "0 0 12px", color: brand.tinta }}
    >
      {props.children}
    </Text>
  );
}

export function Paragraph(props: { children: ReactNode }) {
  return (
    <Text style={{ fontSize: 16, lineHeight: "24px", margin: "0 0 16px", color: brand.tinta }}>
      {props.children}
    </Text>
  );
}

export function Muted(props: { children: ReactNode }) {
  return (
    <Text style={{ fontSize: 14, lineHeight: "20px", margin: "0 0 16px", color: brand.tintaRedup }}>
      {props.children}
    </Text>
  );
}

/** Tombol aksi utama: hijau-kedai, teks putih, radius 10px. */
export function ButtonLink(props: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: "8px 0 20px" }}>
      <Link
        href={props.href}
        style={{
          display: "inline-block",
          backgroundColor: brand.hijauKedai,
          color: brand.putih,
          fontSize: 15,
          fontWeight: 600,
          padding: "12px 20px",
          borderRadius: 10,
          textDecoration: "none",
        }}
      >
        {props.children}
      </Link>
    </Section>
  );
}

export function InfoPanel(props: { children: ReactNode }) {
  return (
    <Section
      style={{
        backgroundColor: brand.kunyitMuda,
        borderRadius: 10,
        padding: "12px 16px",
        margin: "0 0 16px",
      }}
    >
      {props.children}
    </Section>
  );
}
