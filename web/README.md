# Web POS, Inventory BOM & Pembukuan (`web/`)

Aplikasi web full-stack berbasis **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **Zustand**, dan **Supabase** yang menjadi pusat kendali untuk **Admin/Owner** sekaligus **Kasir POS Web**.

---

## 1. Struktur Folder & File Detail

```text
web/
├── .env.local.example                     # Template environment variable (salin ke .env.local)
├── next.config.ts                         # Konfigurasi Next.js
├── vercel.json                            # Jadwal cron keep-alive Supabase (opsional)
└── src/
    ├── app/
    │   ├── page.tsx                       # Redirect otomatis ke /pos atau /login
    │   ├── login/
    │   │   ├── page.tsx                   # Halaman login + Slider Captcha
    │   │   └── actions.ts                 # Auth login/logout + anti brute-force backoff
    │   ├── pricelist/ & menu/             # Katalog Pricelist Digital publik (tanpa login)
    │   ├── api/cron/keep-alive/route.ts   # Endpoint ping database agar Free Tier tidak pause
    │   └── (app)/                         # Route terproteksi (wajib login)
    │       ├── layout.tsx                 # Cek sesi & profil user, bungkus dengan AppShell
    │       ├── dashboard/page.tsx         # [Admin] Ringkasan omzet, stok kritis, & grafik
    │       ├── pos/
    │       │   ├── page.tsx               # Server loader katalog, shift aktif, & transaksi hari ini
    │       │   └── actions.ts             # Server Actions: Checkout, VOID, Check-In, Settlement
    │       ├── inventory/
    │       │   ├── page.tsx               # Katalog, stok, BOM/resep, & Jasa Roasting
    │       │   └── actions.ts             # Server Actions: CRUD item + varian, BOM, restock, opname, roasting
    │       ├── expenses/
    │       │   ├── page.tsx               # [Admin] Pembukuan sederhana & kas keluar (COA)
    │       │   └── actions.ts             # Server Actions: Catat, edit, & hapus pengeluaran
    │       ├── reports/page.tsx           # [Admin] Laporan Omzet, HPP, Laba Bersih & Arus Kas (paginated)
    │       └── activity-logs/page.tsx     # Audit log seluruh aktivitas login, POS, stok, & keuangan
    ├── components/
    │   ├── layout/AppShell.tsx            # Navbar, Area Switcher (BAR/ROASTERY), & menu RBAC
    │   ├── auth/SliderCaptcha.tsx         # Captcha geser ramah desktop & mobile Safari
    │   ├── pos/
    │   │   ├── PosClient.tsx              # Layar Kasir Terpadu (Unified Cart BAR + ROASTERY)
    │   │   ├── ShiftModals.tsx            # Check-In Wajah (MediaPipe AI Liveness) & Settlement Closing
    │   │   └── ThermalReceipt.tsx         # Cetak 2x (Nota + Order Bar) & Open Bill Auto-Delta/Reprint
    │   ├── inventory/
    │   │   ├── InventoryClient.tsx        # Manajemen stok, BOM resep, multi-satuan, & opname
    │   │   ├── CatalogCrudModals.tsx      # Modal Admin Tambah/Edit Item + Editor Varian Harga
    │   │   └── RoastingServicePanel.tsx   # Pencatatan batch roasting & Jasa Roasting
    │   ├── expenses/ExpensesClient.tsx    # Form input pengeluaran cepat + filter + Export CSV COA
    │   ├── reports/ReportsClient.tsx      # Laporan per struk, per produk, Laba Bersih & Arus Kas
    │   ├── pricelist/PricelistClient.tsx  # Tampilan Pricelist Digital pelanggan
    │   └── activity/ActivityLogsClient.tsx# Viewer audit log
    ├── lib/
    │   ├── supabase/                      # Client & Server Supabase SSR helper
    │   ├── auth.ts                        # Helper getCurrentProfile() & proteksi role
    │   ├── expenses-config.ts             # Daftar kategori pengeluaran (terpetakan ke COA) & 4 rekening
    │   ├── activity-logger.ts             # Pencatat audit trail otomatis
    │   └── utils.ts                       # Formatter Rupiah/tanggal & parser status [VOID]
    ├── store/
    │   ├── usePosStore.ts                 # Zustand Unified Cart, Open Bill, printed_qty, & daftar Add-Ons
    │   ├── useAreaStore.ts                # State area aktif (BAR / ROASTERY)
    │   └── useQuickModalStore.ts          # Shortcut modal tambah item/restock
    └── types/database.ts                  # Definisi tipe TypeScript seluruh tabel Supabase
```

---

## 2. Pengaturan Environment & Menjalankan Lokal

```bash
cd web
cp .env.local.example .env.local
```

Isi `.env.local` dengan kredensial dari **Supabase Project Settings → API**:
```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
CRON_SECRET=random-secret-string
```

Jalankan server development:
```bash
npm install
npm run dev
```
Buka `http://localhost:3000`.

---

## 3. Panduan Penggunaan Operasional (Admin & Kasir)

### A. Menambah Item / Menu Baru (Khusus Admin)
1. Login sebagai akun dengan role **`admin`**.
2. Buka menu **Katalog & Stok** (`/inventory`) atau klik tombol **Edit / Tambah Item** langsung dari halaman **Kasir POS** (`/pos`).
3. Klik **`+ Tambah Item Baru`**, lalu isi:
   - **Area Operasional:** `BAR (Kedai)` untuk minuman/snack, atau `ROASTERY` untuk biji kopi/greenbean/pouch.
   - **Tipe Item:**
     - `Menu / Produk Jual POS` — tampil di layar kasir.
     - `Bahan Baku / Kemasan Stok` — hanya muncul di gudang & daftar bahan resep (BOM).
     - `Keduanya` — bisa dijual langsung sekaligus menjadi bahan baku (misal Roasted Bean).
   - **SKU, Nama Menu, Kategori** (bisa buat kategori baru langsung dari form), **Satuan Dasar** (`pcs` / `gram` / `ml`), **HPP/Modal**, dan **Harga Jual Dasar**.
   - **Potong Stok Langsung:** matikan (*uncheck*) untuk menu minuman yang menggunakan **Resep BOM** agar sistem memotong bahan bakunya, bukan stok produk jadi.
4. Klik **Simpan ke Katalog**. Perubahan langsung tersinkronisasi ke Web POS dan Android APK.

### B. Mengatur & Mengubah Harga Varian (Contoh: House Bean vs Arabika / 200gr vs 1000gr)
1. Buka modal **Edit Item Katalog** pada item yang diinginkan (bisa dari `/inventory` maupun ikon edit di `/pos`).
2. Gulir ke bagian **Varian Harga Biji / Ukuran (Opsional)**:
   - Untuk menu **BAR** (misal *Es Kopi Hitam Klasik* atau *Kopi Tubruk*): klik **`+ Preset House / Arabika`** atau **`+ Tambah Varian`**, lalu isi nama varian (`House Bean`, `100% Arabika Bean`, `Robusta`, `Arabika`) beserta harga jual masing-masing.
   - Untuk produk **ROASTERY** (misal *Roasted Bean*): tambahkan kemasan (`200gr`, `500gr`, `1000gr`), isi **Konversi (gram)** (`200`, `500`, `1000`), dan **Harga Jual** per kemasan.
3. Klik **Simpan Perubahan**.
   - Di layar kasir (Web & Android), varian pertama (`House Bean` / `Robusta`) otomatis menjadi **pilihan default** saat kasir mengetuk menu tersebut.

### C. Mengatur Resep / BOM (Auto-Potong Stok Bahan Baku)
1. Buka **Katalog & Stok** (`/inventory`) → pilih tab **BAR**.
2. Klik tombol **Resep (BOM)** pada menu minuman (misal *Es Kopi Susu Pandan*).
3. Tambahkan bahan baku beserta takarannya (contoh: `18 gram` Espresso Blend, `150 ml` Susu Full Cream, `20 ml` Sirup Pandan, `1 pcs` Cup 14oz).
4. Klik **Simpan Resep**. Setiap kali menu terjual, stok bahan otomatis berkurang dan HPP dihitung otomatis.

### D. Mengubah Daftar Add-Ons Minuman & Pricelist Digital
- **Add-Ons Minuman (Sirup, Extra Shot, Susu Oat, dll.):** edit array `DRINK_ADDONS` di [`src/store/usePosStore.ts`](src/store/usePosStore.ts) (dan samakan di `mobile-android/lib/models/pos_models.dart`).
- **Pricelist Digital Publik (`/pricelist`):** edit array `PRICELIST_ITEMS` di [`src/components/pricelist/PricelistClient.tsx`](src/components/pricelist/PricelistClient.tsx).

### E. Alur Kasir Harian di Web POS (`/pos`)
1. **Check-In Shift (Kasir Bar):**
   - Jika shift hari sebelumnya belum ditutup, sistem meminta **Settlement Closing** dulu.
   - Isi **Nama Kasir Bertugas** (contoh: *Budi Santoso*), **Kas Starting** (modal awal laci), lalu selesaikan verifikasi wajah **Active Liveness 3-Tahap** (*Toleh Kiri → Toleh Kanan → Senyum/Kedip*).
2. **Input Transaksi Terpadu (1 Bill untuk Bar + Roastery):**
   - Pindah tab antara **POS BAR** dan **POS ROASTERY** di kiri untuk memilih produk — seluruh item masuk ke **1 Keranjang Belanja** yang sama di sisi kanan.
   - Klik item di keranjang untuk menambah **Add-Ons** atau catatan (*Less Sugar, Iced, dll.*).
3. **Open Bill & Auto-Delta Printing:**
   - Klik **Simpan Open Bill** untuk pesanan rombongan/meja yang bayar belakangan.
   - Buka daftar **Open Bill** → klik **Cetak Order**: sistem otomatis menandai item yang sudah dicetak (`✓ Terkirim Bar`). Jika meja menambah pesanan susulan, klik **Cetak Tambahan (+N)** agar printer **hanya mencetak pesanan barunya saja**. Gunakan tab **Pilih / Cetak Ulang Manual** jika butuh reprint khusus.
   - Tombol **Hapus** pada Open Bill dilindungi modal konfirmasi ulang.
4. **Pembayaran & Cetak 2x:**
   - Pilih metode (**CASH**, **QRIS**, atau **TRANSFER**), masukkan nominal bayar, lalu konfirmasi.
   - Modal struk menyediakan **Cetak 2x (Nota Pelanggan + Order List Bar)**. Jika semua item sudah pernah dicetak via Open Bill, sistem otomatis menyarankan **Cetak Nota Pelanggan Saja**.
5. **VOID Transaksi:**
   - Buka tab **Transaksi Hari Ini**, pilih transaksi, klik **VOID / Batalkan**, dan isi alasan wajib. Stok otomatis dikembalikan dan omzet tidak dihitung ke Settlement.
6. **Settlement Closing (Tutup Shift):**
   - Klik **Settlement Closing** di header POS, cek rekap **CASH / TRANSFER / QRIS** dan **Estimasi Tunai di Laci (`Kas Starting + Cash`)**, masukkan **Uang Fisik Aktual di Laci**, lalu **Simpan & Cetak Struk Settlement**.

### F. Pembukuan Pengeluaran & Laporan Laba Bersih (`/expenses` & `/reports`)
1. Buka menu **Pengeluaran** (`/expenses`):
   - Pilih **Tanggal**, **Kategori** (otomatis terpetakan ke Kode COA), **Nominal**, **Sumber Dana** (`Kas Tunai`, `Bank BCA`, `Bank BNI`, `Bank Mandiri`), **Area**, dan **Keterangan**.
   - Klik **Export CSV Jurnal (COA)** kapan saja untuk arsip Excel akuntansi.
2. Buka menu **Laporan & Laba** (`/reports`):
   - Filter berdasarkan Area (`Semua`, `Khusus BAR`, `Khusus ROASTERY`) dan rentang tanggal.
   - Sistem otomatis menampilkan **Omzet**, **HPP**, **Laba Kotor**, **Beban Operasional (OPEX)**, **Estimasi Laba Bersih Usaha**, dan **Arus Kas Bersih (Cashflow Riil)**.
