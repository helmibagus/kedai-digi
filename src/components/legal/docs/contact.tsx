import Link from "next/link";
import { ContactLines, V } from "@/components/legal/legal-page";
import type { Business } from "@/server/legal/business-rules";

export function ContactDoc({ b }: { b: Business }) {
  return (
    <>
      <h2>Masalah pesanan atau saldo</h2>
      <p>
        Cara tercepat: masuk lalu buat tiket di{" "}
        <Link href="/dashboard/bantuan/baru">Bantuan → Buat tiket</Link>. Tiket terhubung ke pesananmu
        sehingga kami bisa langsung memeriksanya. Kami menargetkan balasan pertama dalam 24 jam pada jam
        layanan; masalah dana kami dahulukan.
      </p>
      <p>Jangan pernah mengirim password akunmu ke siapa pun, termasuk ke tim kami.</p>

      <h2>Kontak Kedai Digi</h2>
      <ContactLines b={b} />

      <h2>Identitas usaha</h2>
      <ul>
        <li>
          Nama usaha: <V v={b.legalName} label="Nama badan usaha" />
        </li>
        <li>
          NIB: <V v={b.nib} label="NIB" />
        </li>
      </ul>

      <h2>Layanan pengaduan konsumen</h2>
      <p>
        Bila keluhanmu tidak terselesaikan bersama kami, kamu dapat menghubungi Direktorat Jenderal
        Perlindungan Konsumen dan Tertib Niaga, Kementerian Perdagangan Republik Indonesia:
      </p>
      <ul>
        <li>WhatsApp: 0853-1111-1010</li>
        <li>
          Email: <a href="mailto:pengaduan.konsumen@kemendag.go.id">pengaduan.konsumen@kemendag.go.id</a>
        </li>
        <li>Telepon: (021) 3441839</li>
        <li>
          Situs: <a href="https://simpktn.kemendag.go.id/">simpktn.kemendag.go.id</a>
        </li>
      </ul>
    </>
  );
}
