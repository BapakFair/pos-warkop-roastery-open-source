# POS Warkop & Roastery — Open Source Edition

> **Berangkat dari pengalaman roastery sejak 2016 dan operasional kedai sejak 2023, kami di Kopi Rahayu membagikan sistem ini secara terbuka (*open-source*) untuk saling membantu sesama pelaku UMKM kopi & warkop agar maju bersama.**

---

## Mengapa Sistem Ini Dibagikan Gratis?

Biaya langganan sistem POS (*Point of Sale*) yang layak untuk kedai kopi saat ini sering kali terasa berat bagi pelaku **UMKM, warkop, dan micro-roastery** — terutama yang masih berada di kisaran **omzet di bawah Rp15 juta/bulan** dengan margin yang sangat tipis.

Alih-alih margin usaha habis untuk biaya langganan bulanan per-outlet, sistem ini dirancang agar bisa dijalankan secara mandiri menggunakan **free tier** (Supabase + Vercel) dan **tablet Android apa pun** dengan printer thermal Bluetooth 58mm/80mm.

> **Catatan Data Contoh:** Seluruh nama menu, daftar sirup/add-ons, harga, stok awal, greenbean, dan nama kasir di dalam repositori ini adalah **data sampel (*dummy*)**. Silakan ubah seluruh katalog & harga langsung melalui menu **Admin → Katalog & Stok** setelah instalasi.

---

## Fitur Utama

### 1. Kasir POS Terpadu (Kedai / Bar + Roastery dalam 1 Bill)
- **Unified Cart:** Pelanggan yang membeli minuman kedai sekaligus biji/bubuk kopi roastery cukup diproses dalam **1 keranjang & 1 struk**.
- **Varian Biji & Kemasan Dinamis:** Mendukung varian harga minuman (misal *House Bean* vs *100% Arabika Bean*, *Robusta* vs *Arabika*) serta kemasan roastery (`200gr`, `500gr`, `1000gr`), opsi gilingan (*Roasted Bean, Giling Halus, Giling Medium, Giling Kasar*), dan harga grosir bertingkat.
- **Add-Ons & Catatan Cepat:** Tambahan sirup/shot/susu yang otomatis menambah harga item.
- **Open Bill + Auto-Delta Printing:** Melacak jumlah item yang sudah pernah dicetak ke Bar (`printedQty`). Jika pelanggan menambah pesanan susulan, printer **hanya mencetak tambahan barunya** (`*** TAMBAHAN ORDER ***`) agar Bar/dapur tidak produksi ganda — dilengkapi opsi checklist **Cetak Ulang Manual (`REPRINT`)** dan modal konfirmasi hapus.
- **Cetak 2x Otomatis:** Cetakan 1 **Nota Pelanggan** + Cetakan 2 **Tiket Produksi Bar** (otomatis dilewati jika semua item sudah dikirim via Open Bill).

### 2. Kontrol Shift Kasir, Anti-Spoofing & Audit Trail
- **Wajib Check-In Shift & Kas Starting:** Sebelum bertransaksi, kasir mencatat nama petugas, modal awal laci (*starting cash*), serta **verifikasi kamera wajah AI *Active Liveness* 3-tahap** (Toleh Kiri → Toleh Kanan → Senyum/Kedip) menggunakan MediaPipe (Web) & Google ML Kit (Android *on-device*).
- **Settlement Closing Harian:** Rekap otomatis jumlah bill, jumlah item, total pembayaran **CASH / TRANSFER / QRIS**, estimasi tunai di laci (`Kas Starting + Cash`), selisih kas aktual, serta cetak struk closing.
- **VOID Transaksi & Pemulihan Stok:** Pembatalan transaksi wajib alasan, otomatis mengembalikan potongan stok bahan baku/produk, dan tercatat di **Log Aktivitas**.

### 3. Kontrol Stok BOM (Resep), Roastery & Pembukuan Sederhana
- **Auto-Deduct Resep (BOM):** Setiap penjualan minuman otomatis memotong stok bahan baku (gram kopi, ml susu, sirup, cup).
- **Jasa Roasting per Batch:** Pencatatan batch sangrai, susut (*weight loss*), profil roast, & biaya jasa.
- **Pembukuan Sederhana Admin (`/expenses` & `/reports`):** Form input pengeluaran ramah orang awam (gaji, kulak greenbean/bahan baku, listrik, sampah, dll.) yang otomatis terpetakan ke kode **COA** (SAK EMKM) dan 4 sumber dana (`Kas Tunai`, `Bank BCA`, `Bank BNI`, `Bank Mandiri`), langsung menghitung **Laba Kotor → Laba Bersih Usaha** dan **Arus Kas Bersih** + Export CSV Jurnal.

---

## Struktur Monorepo & Dokumentasi Detail

```text
pos-warkop-roastery-open-source/
├── web/                  # Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 + Zustand
├── mobile-android/       # Flutter Native Tablet Kasir (Bluetooth Thermal ESC/POS + ML Kit)
├── supabase/
│   ├── schema.sql               # Skema database lengkap + RPC + RLS + data sampel
│   └── migration_expenses.sql   # Tabel pembukuan pengeluaran (public.expenses)
└── .github/workflows/
    └── build-android-apk.yml    # CI otomatis build Android APK
```

### Panduan Lengkap per Modul
- **Dokumentasi Web POS & Admin:** [`web/README.md`](web/README.md) — struktur file detail, cara tambah/edit menu & varian harga, resep BOM, pembukuan pengeluaran COA, dan alur kasir Web.
- **Dokumentasi Android Tablet Kasir:** [`mobile-android/README.md`](mobile-android/README.md) — struktur file Flutter, setup `.env` & build APK, pairing printer Bluetooth 58mm/80mm, Active Liveness, Open Bill Auto-Delta, dan Settlement Closing.
- **Skema Database Supabase:** [`supabase/schema.sql`](supabase/schema.sql) & [`supabase/migration_expenses.sql`](supabase/migration_expenses.sql).

---

## Panduan Instalasi Cepat (5 Menit)

### Langkah 1 — Setup Database (Supabase Free Tier)
1. Buat proyek baru gratis di [supabase.com](https://supabase.com).
2. Buka **SQL Editor**, salin dan jalankan seluruh isi file [`supabase/schema.sql`](supabase/schema.sql).
3. Buat akun pengguna di **Authentication → Users** (minimal 1 akun `admin` dan 1 akun `kasir`, misal nama kasir contoh: *Budi Santoso*, *Siti Rahmawati*), lalu atur `role` (`admin` / `kasir`) di tabel `public.profiles`.
4. *(Keamanan disarankan)* Matikan *Public Signups* di **Authentication → Providers → Email** jika akun hanya dibuat oleh Owner/Admin.

### Langkah 2 — Jalankan Web POS (Lokal / Deploy ke Vercel)
```bash
cd web
cp .env.local.example .env.local
# Isi NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, dan SUPABASE_SERVICE_ROLE_KEY
npm install
npm run dev
```
Untuk deploy gratis ke **Vercel**: import repositori ini, atur **Root Directory** ke `web`, lalu masukkan environment variable dari `.env.local.example`.

### Langkah 3 — Build Aplikasi Android Tablet Kasir (Flutter)
```bash
cd mobile-android
cp .env.example .env
# Isi SUPABASE_URL dan SUPABASE_ANON_KEY proyek Anda di file .env
chmod +x build-apk.sh
./build-apk.sh
```
File APK hasil build akan tersimpan di `mobile-android/build/app/outputs/flutter-apk/POS-Warkop-Roastery-v<versi>.apk` dan siap di-install ke tablet Android + dihubungkan ke printer thermal Bluetooth 58mm/80mm.

---

## Lisensi & Kontribusi

Proyek ini dirilis dengan **MIT License** — bebas digunakan, dimodifikasi, dan disesuaikan untuk kedai kopi, warkop, maupun roastery Anda.

Jika sistem ini membantu usaha Anda, silakan beri **Star**, bagikan ke rekan sesama pelaku UMKM, atau kirimkan *Pull Request* untuk saling menyempurnakan!

**Salam seduh hangat — Kopi Rahayu (Roastery sejak 2016 • Kedai sejak 2023).**
