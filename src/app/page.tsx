import { BadgeCheck, QrCode, ShieldCheck, Zap } from "lucide-react";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Homepage dasar (Phase 1). Katalog, kategori unggulan, produk populer, FAQ, dan blog
 * ditambahkan di Phase 2 & 7 (PRD 6.1).
 */
const KEUNGGULAN = [
  {
    icon: Zap,
    title: "Diproses otomatis",
    body: "Setelah pembayaran terverifikasi, pesanan langsung dikirim ke supplier tanpa menunggu admin.",
  },
  {
    icon: QrCode,
    title: "Bayar pakai QRIS",
    body: "Scan dari aplikasi bank atau e-wallet mana pun. Saldo masuk otomatis.",
  },
  {
    icon: BadgeCheck,
    title: "Harga final di depan",
    body: "Harga yang kamu lihat adalah harga yang kamu bayar. Tanpa biaya tersembunyi.",
  },
  {
    icon: ShieldCheck,
    title: "Data dijaga",
    body: "Kode voucher dan kredensial disimpan terenkripsi dan hanya bisa dibuka oleh kamu.",
  },
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main id="konten" className="flex-1">
        <section className="relative overflow-hidden bg-hijau-kedai text-putih">
          <div
            aria-hidden="true"
            className="motif-tenda absolute inset-x-0 top-0 h-6 opacity-20 [--tenda-size:56px]"
          />
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-16 sm:py-24">
            <Badge variant="accent" className="w-fit">
              Segera hadir
            </Badge>
            <h1 className="max-w-2xl text-h1 sm:text-display">Kedai produk digital, langsung jadi.</h1>
            <p className="max-w-xl text-body-lg text-putih/90">
              Top up, voucher, langganan, dan layanan digital. Bayar pakai QRIS, pesanan diproses otomatis.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="accent" size="lg">
                <Link href="/register">Daftar sekarang</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="border-putih/60 bg-transparent text-putih hover:bg-hijau-tua"
              >
                <Link href="/login">Sudah punya akun? Masuk</Link>
              </Button>
            </div>
          </div>
        </section>

        <section aria-labelledby="keunggulan" className="motif-piksel">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
            <h2 id="keunggulan" className="text-h2">
              Kenapa belanja di Kedai Digi
            </h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {KEUNGGULAN.map(({ icon: Icon, title, body }) => (
                <Card key={title}>
                  <CardHeader>
                    <span className="flex size-10 items-center justify-center rounded-md bg-secondary text-primary">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <CardTitle>{title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-body text-muted-foreground">{body}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
