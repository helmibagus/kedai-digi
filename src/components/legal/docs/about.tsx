import Link from "next/link";
import { V } from "@/components/legal/legal-page";
import type { Business } from "@/server/legal/business-rules";

export function AboutDoc({ b }: { b: Business }) {
  return (
    <>
      <p>
        Kedai Digi adalah toko produk digital untuk pembeli di Indonesia: akun email, akun dan langganan
        aplikasi, serta kode digital lainnya. Kedai Digi dikelola oleh{" "}
        <V v={b.legalName} label="Nama badan usaha" /> (NIB <V v={b.nib} label="NIB" />
        ).
      </p>
      <h2>Cara kerjanya</h2>
      <ol>
        <li>Isi saldo lewat QRIS dari aplikasi bank atau dompet digital mana pun.</li>
        <li>Pilih produk dan bayar dengan saldo. Pesanan langsung diteruskan ke penyedia.</li>
        <li>Data produk muncul terenkripsi di halaman pesananmu, biasanya dalam hitungan detik.</li>
      </ol>
      <h2>Yang kami pegang</h2>
      <ul>
        <li>Harga yang tampil adalah harga yang kamu bayar.</li>
        <li>Hanya produk yang dikirim otomatis, dan setiap produk ditinjau sebelum tampil.</li>
        <li>Pesanan yang gagal dikembalikan penuh ke saldo secara otomatis.</li>
        <li>Data pesananmu dienkripsi dan setiap pembukaannya tercatat.</li>
      </ul>
      <p>
        Semua produk dijual tanpa garansi. Baca <Link href="/kebijakan-produk">Kebijakan Produk</Link> dan{" "}
        <Link href="/kebijakan-refund">Kebijakan Refund</Link> sebelum membeli.
      </p>
    </>
  );
}
