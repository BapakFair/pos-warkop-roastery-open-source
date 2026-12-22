# Changelog — POS Warkop & Roastery (Open Source)

## [1.2.3] - 2026-12-22
### Fixed — Stabilitas Sesi Kasir (Anti Auto-Logout), Anti Verifikasi Wajah Ulang, & Eliminasi False-Alarm Offline Saat Idle
- **Anti Auto-Logout & Auto-Session Recovery (`mobile-android/`):**
  - Menangani kedaluwarsa JWT Supabase (1 jam) saat layar tablet *idle/sleep* (*Android Doze Mode*) maupun rotasi *refresh token* multi-perangkat dengan `ensureValidSession()` + *silent re-authentication* otomatis di latar belakang, serta menjaga cache katalog/profil/shift tidak tertimpa kosong.
  - Menambahkan dialog konfirmasi pada tombol **Logout** agar tidak pernah tersentuh tidak sengaja di sebelah tombol Refresh.
- **Anti Verifikasi Wajah Berulang (`mobile-android/` & `web/`):**
  - Memperbaiki `fetchActiveOpenShift` agar tidak mengembalikan `null` saat terjadi error jaringan/JWT (sehingga shift kasir yang sedang `open` tetap terjaga dan tidak memicu popup verifikasi wajah ulang).
  - Tidak lagi memaksa popup Check-In Wajah baru (`canDismiss: false`) tepat setelah kasir melakukan **Settlement Closing** tutup kedai malam hari.
- **Eliminasi Notifikasi "Mode Offline" Palsu Saat Tablet/Tab Idle:**
  - Menambahkan *lifecycle-aware monitor* (`WidgetsBindingObserver` di Android & `visibilitychange` di Web) yang menghentikan ping DNS saat layar mati/background, memberi jeda pemulihan WiFi 2,5 detik saat layar menyala, menggunakan pengecekan berlapis (timeout 5 detik + fallback DNS), dan hanya memunculkan status `OFFLINE` jika gagal **2 kali berturut-turut** saat layar aktif.

## [1.2.2] - 2026-12-22
### Added — Mode Transaksi Offline-First, Cache Lokal, Auto-Sync, & Sinkron Manual (Web & Android)
- **Android POS (`mobile-android/`):**
  - **Cache Katalog & Shift Lokal:** Menyimpan snapshot katalog (menu, varian harga, resep, kategori), profil kasir, transaksi hari ini, dan shift aktif di `SharedPreferences` agar kasir tetap bisa beroperasi saat internet kedai terputus total.
  - **Antrean Transaksi Offline (`PendingOfflineTransaction`):** Saat internet mati atau koneksi ke server timeout (12 detik), checkout otomatis tersimpan aman di perangkat dengan invoice lokal `OFFLINE-BAR-...` / `OFFLINE-RST-...` sambil tetap mencetak struk pelanggan & Order Bar Auto-Delta ke printer thermal Bluetooth.
  - **Auto-Sync & Sinkron Manual:** Monitor koneksi otomatis setiap 15 detik berbasis host Supabase; begitu online kembali, antrean otomatis disinkronkan secara FIFO tanpa double-sync dengan penanda waktu asli (`[OFFLINE-SYNC | Ref: ... | Waktu Asli: ...]`). Dilengkapi badge status **ONLINE / OFFLINE / SYNC (N)**, banner peringatan, dialog antrean offline + tombol **Sinkron Manual**, serta proteksi sinkronisasi sebelum Settlement Closing.
- **Web POS (`web/`):**
  - **Antrean `localStorage` (`src/lib/offline-pos.ts` & `PosClient.tsx`):** Fallback checkout otomatis saat `!navigator.onLine` atau error jaringan; modal cetak struk tetap terbuka dan transaksi offline langsung masuk ke riwayat hari ini & preview Settlement Closing.
  - **Auto-Sync & Sinkron Manual:** Listener event `online`/`offline` browser + cek berkala 20 detik, banner status koneksi, modal daftar antrean offline, dan tombol **Sinkron Manual**.
- **Output Rilis:** `POS-Warkop-Roastery-v1.2.2.apk`.

## [1.1.2] - 2026-12-19
### Fixed — Pemisahan Pembukuan Settlement Closing Per-Item untuk Transaksi Campuran (BAR + ROASTERY)
- Memperbaiki rekap Settlement Closing (Web & Android) agar memecah omzet, metode pembayaran (CASH / TRANSFER / QRIS), serta jumlah item berdasarkan **`item.area` masing-masing baris produk**, bukan hanya area header transaksi.
- Dalam 1 transaksi campuran (minuman Bar + produk Roastery dalam satu bill), produk Roastery otomatis masuk ke **[2. PENJUALAN ROASTERY]** dan minuman masuk ke **[1. PENJUALAN BAR (KEDAI)]** dengan alokasi proporsional jika ada diskon, sementara **[TOTAL GABUNGAN HARIAN]** tetap menghitung jumlah transaksi unik tanpa dobel.

## [1.0.2] - 2026-12-16
### Fixed — Stabilitas Build CI/CD GitHub Actions (Android APK)
- Menambahkan **Google Maven Central Mirror** di `settings.gradle.kts` & `build.gradle.kts` serta caching Gradle (`gradle/actions/setup-gradle`) untuk mencegah error `HTTP 429 Too Many Requests` dari Maven Central saat build otomatis.
- Membersihkan skrip `init.d` yang tidak kompatibel dengan Gradle 9.5 dan memperbarui seluruh GitHub Actions ke versi kompatibel Node.js 24.

## [1.0.1] - 2026-12-16
### Fixed — Settlement Closing Harian Terbagi 2 Bagian (BAR & ROASTERY) dalam 1 Cetakan
- Memperbaiki Settlement Closing (Web & Android Bluetooth ESC/POS) agar mencakup seluruh transaksi **BAR + ROASTERY** sejak waktu Check-In (termasuk pembayaran QRIS / Transfer / Cash Roastery).
- Preview dialog dan 1 lembar struk Settlement Closing kini menampilkan 3 bagian jelas: **[1. PENJUALAN BAR (KEDAI)]**, **[2. PENJUALAN ROASTERY]**, dan **[TOTAL GABUNGAN HARIAN]** beserta rekonsiliasi laci kas.

## [1.0.0] - 2026-12-16
### Initial Open-Source Release
- **Web POS (`web/`):** Next.js 16 App Router + TypeScript + Tailwind CSS v4 + Supabase (POS Terpadu Bar & Roastery, Varian Biji & Kemasan, Add-Ons, Open Bill Auto-Delta Printing, Cetak 2x Nota & Order Bar, Check-In Wajah MediaPipe Active Liveness, Settlement Closing, VOID & Pemulihan Stok, Kontrol Stok BOM, Jasa Roasting, Pembukuan Pengeluaran COA, Laporan Laba Bersih & Arus Kas, Audit Log).
- **Android Tablet POS (`mobile-android/`):** Flutter Native APK (Bluetooth Thermal ESC/POS 58mm/80mm, Google ML Kit Active Liveness on-device, Unified Cart, Open Bill Auto-Delta & Checklist Reprint, Settlement Closing).
- **Database (`supabase/`):** Skema PostgreSQL lengkap (`schema.sql` & `migration_expenses.sql`) beserta data sampel (dummy) siap pakai.
