# Android Tablet Kasir Native (`mobile-android/`)

Aplikasi kasir Android native berbasis **Flutter** yang dirancang khusus untuk **tablet kasir layar penuh (*immersive landscape*)** dengan dukungan **Printer Thermal Bluetooth ESC/POS 58mm/80mm** dan **Google ML Kit Face Detection Active Liveness *on-device***.

Seluruh data produk, harga, varian, stok, shift kasir, dan transaksi tersinkronisasi **real-time** dengan database Supabase yang sama dengan Web POS.

---

## 1. Struktur Folder & File Detail

```text
mobile-android/
├── .env.example                            # Template SUPABASE_URL & SUPABASE_ANON_KEY
├── build-apk.sh                            # Script build APK release otomatis berversi
├── pubspec.yaml                            # Dependensi Flutter & versi aplikasi
├── android/
│   ├── build.gradle.kts                    # Konfigurasi Gradle proyek (AGP 9.x / Kotlin 2.x)
│   ├── settings.gradle.kts                 # Plugin loader Flutter & Android
│   └── app/
│       ├── build.gradle.kts                # Application ID, minSdk/targetSdk, & JVM 17
│       └── src/main/
│           ├── AndroidManifest.xml         # Izin Bluetooth, Kamera, & Internet
│           └── kotlin/.../MainActivity.kt  # Mode layar penuh (immersive)
└── lib/
    ├── main.dart                           # Entry point, inisialisasi Supabase & Provider
    ├── core/
    │   ├── config.dart                     # Pembaca SUPABASE_URL/ANON_KEY (--dart-define) & formatter
    │   └── theme.dart                      # Tema warna warm coffee & typography tablet
    ├── models/
    │   └── pos_models.dart                 # Model Item, Variant, AddOn (kDrinkAddOns), CartLine (printedQty), OpenBill, Shift, Transaction
    ├── providers/
    │   └── pos_provider.dart               # State management Unified Cart, Open Bill (SharedPreferences), Checkout, VOID, & Shift
    ├── services/
    │   ├── supabase_pos_service.dart       # Query katalog/varian/resep, RPC checkout, VOID, Jasa Roasting, & Shift
    │   └── thermal_printer_service.dart    # Engine cetak Bluetooth ESC/POS 58mm/80mm (Nota, Order Bar, Open Bill Auto-Delta, Settlement)
    ├── screens/
    │   ├── login_screen.dart               # Halaman login akun kasir/admin
    │   └── pos_home_screen.dart            # Layar utama kasir: Katalog, Varian Picker, Unified Cart, Open Bill Auto-Delta & Reprint
    └── widgets/
        ├── shift_dialogs.dart              # Check-In Wajah (Camera + ML Kit 3-Step Liveness) & Settlement Closing
        ├── payment_dialog.dart             # Modal bayar (CASH/QRIS/TRANSFER) & ReceiptSuccessDialog (2x Print Auto-Delta)
        ├── printer_settings_dialog.dart    # Scan, hubungkan, pilih ukuran kertas (58mm/80mm), & test print Bluetooth
        ├── today_transactions_view.dart    # Riwayat transaksi hari ini, cetak ulang nota, & VOID wajib alasan
        └── roasting_service_view.dart      # Input Jasa Roasting per batch langsung dari tablet
```

---

## 2. Konfigurasi & Cara Build APK Release

### Prasyarat
- **Flutter SDK** `3.50.x` (Dart `3.11+`) dan **JDK 17**.
- Proyek Supabase sudah menjalankan `supabase/schema.sql`.

### Langkah Build Lokal
```bash
cd mobile-android
cp .env.example .env
```

Buka `mobile-android/.env` dan isi kredensial Supabase proyek Anda:
```env
SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

Jalankan script build (otomatis menamai APK sesuai versi di `pubspec.yaml`):
```bash
chmod +x build-apk.sh
./build-apk.sh
```

Output file siap install:
```text
mobile-android/build/app/outputs/flutter-apk/POS-Warkop-Roastery-v<versi>.apk
```

### Build & GitHub Release Otomatis via GitHub Actions (Tag `v*`)
Di repository GitHub Anda, buka **Settings → Secrets and variables → Actions** lalu tambahkan 2 secret:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

- **Push biasa ke `main`:** workflow [`.github/workflows/build-android-apk.yml`](../.github/workflows/build-android-apk.yml) mem-build APK dan menyimpannya di tab **Actions → Artifacts** (tanpa membuat Release).
- **Merilis versi resmi (GitHub Release + APK siap unduh + Release Notes otomatis):** cukup dorong *Semantic Versioning tag*:
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```

---

## 3. Cara Mengubah Data Menu, Harga, Varian & Add-Ons

- **Tambah/Edit Menu, Harga Dasar, Kategori, & Varian Biji/Kemasan:**
  **Tidak perlu rebuild APK!** Semua perubahan yang dilakukan Admin melalui **Web POS → Katalog & Stok** (`/inventory`) langsung tersimpan di Supabase. Di tablet Android, cukup tekan tombol **Refresh** (ikon panah melingkar di header kanan atas) untuk memuat harga & menu terbaru.
- **Ubah Daftar Add-Ons Minuman (Sirup, Extra Shot, Susu Oat, dll.):**
  Edit konstanta `kDrinkAddOns` di [`lib/models/pos_models.dart`](lib/models/pos_models.dart), naikkan versi di `pubspec.yaml`, lalu build ulang APK.
- **Ubah Opsi Gilingan Roastery:**
  Edit `_roasteryGrindOptions` di [`lib/screens/pos_home_screen.dart`](lib/screens/pos_home_screen.dart).

---

## 4. Panduan Penggunaan Harian di Tablet Kasir

### A. Menghubungkan Printer Thermal Bluetooth (58mm / 80mm)
1. Nyalakan printer thermal Bluetooth dan lakukan *pair* terlebih dahulu di menu **Pengaturan Bluetooth Android** (PIN standar biasanya `0000` atau `1234`).
2. Di aplikasi POS, ketuk tombol **Printer** di header atas.
3. Pilih ukuran kertas (**`58mm`** atau **`80mm`**), ketuk nama printer Bluetooth yang muncul, lalu tekan **Test Print**.
4. Printer akan tersimpan otomatis (*auto-reconnect* saat mencetak struk berikutnya).

### B. Check-In Shift Kasir (Verifikasi Wajah AI On-Device)
1. Setelah login dengan akun kasir, sistem memeriksa apakah shift sebelumnya sudah di-**Settlement**.
2. Pada dialog **Check-In Kasir**:
   - Isi **Nama Kasir yang Bertugas** (contoh: *Budi Santoso* / *Siti Rahmawati*).
   - Isi **Kas Starting** (modal awal uang kembalian di laci).
   - Arahkan kamera depan ke wajah kasir dan ikuti 3 instruksi *Active Liveness* (**Toleh Kiri → Toleh Kanan → Senyum / Kedip**). Benda mati atau foto diam di layar HP otomatis ditolak oleh Google ML Kit.
   - Setelah terverifikasi, ketuk **Mulai Shift**.

### C. Transaksi Terpadu (1 Bill untuk Kedai + Roastery)
1. Ketuk tab **POS BAR** untuk memilih minuman/snack, lalu ketuk tab **POS ROASTERY** bila pelanggan juga membeli biji/bubuk kopi — semuanya masuk ke **1 Keranjang Belanja** di sisi kanan (masing-masing item diberi badge `BAR` / `ROASTERY`).
2. Saat mengetuk menu bervarian (misal *Es Kopi Hitam Klasik*), dialog **`POS BAR • PILIH VARIAN`** muncul dengan default terpilih **`House Bean`** + pilihan catatan cepat (*Iced, Hot, Less Sugar, No Sugar, Less Ice*).
3. Ketuk tombol **`+ Add-On / Catatan`** pada item minuman di keranjang untuk menambah topping/sirup.

### D. Open Bill, Auto-Delta Printing & Konfirmasi Hapus
1. Ketuk **Simpan Open Bill** dan masukkan label meja/pelanggan (misal `"Meja 3 - Bagus"`).
2. Buka daftar **Open Bill**:
   - **Cetak Order Pertama:** ketuk **`Cetak Order (N)`** → mencetak tiket produksi Bar dan otomatis menandai item sebagai **`✓ Semua Terkirim Bar`**.
   - **Pesanan Susulan:** ketuk **`Buka & Lanjutkan`**, tambah minuman baru, simpan lagi ke Open Bill → tombol berubah menjadi **`Cetak Tambahan (+N)`** dan **hanya mencetak tambahan barunya** (`*** TAMBAHAN ORDER ***`).
   - **Cetak Ulang Manual:** ketuk **`Reprint / Pilih`** (atau `Pilih Manual`) untuk mencentang item tertentu yang perlu dicetak ulang (`*** REPRINT ORDER BAR ***`).
   - **Hapus Open Bill:** mengetuk **`Hapus`** selalu memunculkan dialog konfirmasi ulang agar kasir tidak tidak sengaja menghapus bill pelanggan.

### E. Pembayaran, Cetak 2x, VOID & Settlement Closing
1. Ketuk **BAYAR**, pilih **CASH / QRIS / TRANSFER**, lalu konfirmasi transaksi.
2. Pada dialog transaksi berhasil:
   - Jika transaksi biasa: ketuk **`CETAK 2x (NOTA + ORDER BAR)`** untuk mencetak Nota Pelanggan diikuti Tiket Produksi Bar.
   - Jika berasal dari Open Bill yang semua itemnya sudah dicetak: tombol otomatis berubah menjadi **`CETAK NOTA PELANGGAN SAJA`** agar Bar tidak produksi ganda.
3. **VOID Transaksi:** buka tab **Transaksi Hari Ini**, ketuk **VOID**, isi alasan batal — stok otomatis kembali dan transaksi tidak dihitung ke omzet.
4. **Settlement Closing:** di akhir shift, ketuk tombol **Closing / Settlement**, verifikasi rekap **CASH / TRANSFER / QRIS**, masukkan **Uang Fisik Aktual di Laci**, lalu simpan & cetak **Struk Settlement Closing**.
