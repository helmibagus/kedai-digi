import { StatusPage } from "@/components/status-page";

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="Halaman tidak ditemukan"
      description="Link mungkin salah ketik atau halamannya sudah dipindah. Coba kembali ke beranda."
    />
  );
}
