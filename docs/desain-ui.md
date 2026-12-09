# Pedoman UI/UX

Hasil penerapan plugin **UI/UX Pro Max** (nextlevelbuilder/ui-ux-pro-max-skill v2.15) pada Kedai Digi, Desember 2026.
Warna, font, dan bentuk tetap mengikuti brand Kedai Digi (PRD §18): Hijau Kedai `#0F5E4A`, Kunyit `#F2A93B`,
Krem `#FBF7EF`, Plus Jakarta Sans. Rekomendasi plugin dipakai untuk pola halaman, gerak, dan checklist, bukan
untuk mengganti brand.

## Toko (calon pembeli)

Pola **Feature-Rich Showcase**: hero dengan nilai utama + pencarian + CTA, keunggulan, kategori, rak produk, ajakan
mendaftar, FAQ. CTA diulang di hero dan sebelum FAQ.

- Hero dua kolom: kiri pesan & pencarian, kanan "cara belanja" 3 langkah (animasi masuk bertahap).
- Keunggulan sebagai strip ringkas di bawah hero, bukan seksi panjang.
- Kategori sebagai deret yang bisa digeser di ponsel, ikon per kategori.
- "Baru masuk" tidak mengulang produk "Paling laris".
- Kartu produk: naik sedikit + garis hijau saat hover, panah "buka" muncul; seluruh kartu bisa diklik/ditap.
- Halaman produk: bilah beli menempel di bawah layar ponsel; "Produk lain di kategori ini".
- Tidak ada testimoni atau angka penjualan karangan.

## Admin

Pola **App Shell**: sidebar berkelompok (Utama, Operasional, Katalog, Keuangan, Sistem) dengan ikon dan lencana
antrean, menu lipat di ponsel. Menu yang tidak boleh dibuka role disembunyikan (izin tetap dicek di halaman).

- Ringkasan dimulai dari **Perlu tindakan sekarang**: hanya antrean berisi, urgen dulu, masing-masing dengan
  penjelasan langkah. Antrean kosong diringkas sebagai chip.
- Status sistem (QRIS, maintenance, saldo supplier) sebagai pill di atas.
- KPI dengan ikon; grafik batang 30 hari dengan hari ini berwarna kunyit, tooltip, tabel angka sebagai alternatif
  aksesibel, dan keadaan kosong yang jelas.

## Gerak

- Masuk bertahap 300–450 ms (`.kd-rise`, `--i` = urutan), garis langkah (`.kd-draw`), denyut status (`.kd-ping`).
- Hover 150–300 ms. Semua animasi mati di `prefers-reduced-motion`.

## Checklist sebelum rilis UI

- [ ] Tanpa emoji sebagai ikon (pakai lucide-react)
- [ ] Semua elemen yang bisa diklik punya cursor-pointer, hover, dan fokus yang terlihat
- [ ] Kontras teks ≥ 4,5:1; target sentuh ≥ 44 px di ponsel
- [ ] Tidak ada geser horizontal di 375 px; cek juga 768, 1024, 1440 px
- [ ] Keadaan kosong memberi arahan + tombol aksi; loading memakai skeleton
- [ ] Komponen client yang membaca URL (`usePathname`) berada di dalam `<Suspense>`

## Beranda & dashboard pembeli (iterasi 2)

- **Beranda**: statistik katalog nyata di hero (`HeroStats`, dalam Suspense); langkah belanja ringkas 3 kolom di
  mobile, kartu lengkap di sm+; rak produk bertab (`ShelfTabs`: Paling laris, Baru masuk, 3 kategori teratas)
  dengan pola ARIA tabs + navigasi panah; di mobile rak menjadi rel geser horizontal (`ProductGrid layout="rail"`);
  FAQ beranimasi halus (`.kd-accordion`, `::details-content`, mati saat reduced-motion).
- **Dashboard pembeli** (`getCustomerHome`): banner QRIS yang belum dibayar, tombol isi cepat Rp20.000/50.000/100.000
  (`/dashboard/deposit?nominal=`), checklist "Mulai di Kedai Digi" dengan progress (hilang setelah lengkap, diganti
  ringkasan belanja), pesanan yang sedang diproses disorot, pesanan terbaru, aktivitas saldo, dan rekomendasi
  produk berdasarkan kategori yang pernah dibeli.
