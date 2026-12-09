import { StatusPage } from "@/components/status-page";

export default function Forbidden() {
  return (
    <StatusPage
      code="403"
      title="Kamu tidak punya akses"
      description="Halaman ini butuh hak akses yang belum dimiliki akun kamu. Hubungi Super Admin jika menurutmu ini keliru."
    />
  );
}
