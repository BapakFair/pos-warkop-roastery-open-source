# Changelog — POS Warkop & Roastery (Open Source)

## [1.0.1] - 2026-12-16
### Fixed — Settlement Closing Harian Terbagi 2 Bagian (BAR & ROASTERY) dalam 1 Cetakan
- Memperbaiki Settlement Closing (Web & Android Bluetooth ESC/POS) agar mencakup seluruh transaksi **BAR + ROASTERY** sejak waktu Check-In (termasuk pembayaran QRIS / Transfer / Cash Roastery).
- Preview dialog dan 1 lembar struk Settlement Closing kini menampilkan 3 bagian jelas: **[1. PENJUALAN BAR (KEDAI)]**, **[2. PENJUALAN ROASTERY]**, dan **[TOTAL GABUNGAN HARIAN]** beserta rekonsiliasi laci kas.

## [1.0.0] - 2026-12-16
### Initial Open-Source Release
- **Web POS (`web/`):** Next.js 16 App Router + TypeScript + Tailwind CSS v4 + Supabase (POS Terpadu Bar & Roastery, Varian Biji & Kemasan, Add-Ons, Open Bill Auto-Delta Printing, Cetak 2x Nota & Order Bar, Check-In Wajah MediaPipe Active Liveness, Settlement Closing, VOID & Pemulihan Stok, Kontrol Stok BOM, Jasa Roasting, Pembukuan Pengeluaran COA, Laporan Laba Bersih & Arus Kas, Audit Log).
- **Android Tablet POS (`mobile-android/`):** Flutter Native APK (Bluetooth Thermal ESC/POS 58mm/80mm, Google ML Kit Active Liveness on-device, Unified Cart, Open Bill Auto-Delta & Checklist Reprint, Settlement Closing).
- **Database (`supabase/`):** Skema PostgreSQL lengkap (`schema.sql` & `migration_expenses.sql`) beserta data sampel (dummy) siap pakai.
