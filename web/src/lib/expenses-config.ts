import type { ExpenseArea, ExpenseGroup } from "@/types/database";

export interface ExpenseCategoryOption {
  key: string;
  label: string;
  coaCode: string;
  coaName: string;
  group: ExpenseGroup;
  helper: string;
  defaultArea: ExpenseArea;
}

export interface PaymentAccountOption {
  key: string;
  label: string;
  coaCode: string;
  shortLabel: string;
}

export const PAYMENT_ACCOUNTS: PaymentAccountOption[] = [
  {
    key: "kas_101",
    label: "Kas Tunai (101)",
    coaCode: "101",
    shortLabel: "Kas Tunai",
  },
  {
    key: "bca_103",
    label: "Bank BCA (103)",
    coaCode: "103",
    shortLabel: "Bank BCA",
  },
  {
    key: "bni_102",
    label: "Bank BNI (102)",
    coaCode: "102",
    shortLabel: "Bank BNI",
  },
  {
    key: "mandiri_104",
    label: "Bank Mandiri (104 • Marketplace)",
    coaCode: "104",
    shortLabel: "Bank Mandiri",
  },
];

export const EXPENSE_CATEGORIES: ExpenseCategoryOption[] = [
  // 1. BELANJA BAHAN BAKU / KULAK (Arus Kas Bahan Baku — Anti Double-Counting HPP)
  {
    key: "kulak_greenbean",
    label: "Kulak Greenbean / Roasted Bean",
    coaCode: "501",
    coaName: "HPP / Persediaan Beans (105-107 / 501-503)",
    group: "cogs_purchase",
    helper: "Pembelian biji kopi mentah (greenbean) atau roasted bean",
    defaultArea: "roastery",
  },
  {
    key: "kulak_bahan_minuman",
    label: "Belanja Bahan Minuman (Susu, Sirup, Es, Cup)",
    coaCode: "504",
    coaName: "HPP / Persediaan Bahan Minuman (504-521)",
    group: "cogs_purchase",
    helper: "Susu UHT, Oatside, sirup, coklat, matcha, taro, gula, es batu, galon, cup plastik",
    defaultArea: "bar",
  },
  {
    key: "kulak_bahan_makanan",
    label: "Belanja Bahan Makanan & Snack",
    coaCode: "539",
    coaName: "Beban Bahan Baku Makanan (510-518 / 539)",
    group: "cogs_purchase",
    helper: "Pisang, singkong, roti, minyak goreng, tepung, keju, saus, sambal",
    defaultArea: "bar",
  },

  // 2. BEBAN OPERASIONAL (OPEX — Pengurang Laba Kotor -> Laba Bersih Usaha)
  {
    key: "gaji",
    label: "Gaji & Bonus Karyawan",
    coaCode: "522",
    coaName: "Gaji (522)",
    group: "opex",
    helper: "Gaji barista, roaster, uang makan, lembur, atau bonus staf",
    defaultArea: "general",
  },
  {
    key: "listrik_utilitas",
    label: "Listrik, Internet & LPG",
    coaCode: "523",
    coaName: "Listrik / Internet / LPG (523 / 525 / 526)",
    group: "opex",
    helper: "Token listrik PLN, tagihan WiFi/Internet, isi ulang gas LPG",
    defaultArea: "general",
  },
  {
    key: "sewa",
    label: "Sewa Tempat / Kedai",
    coaCode: "524",
    coaName: "Sewa (524)",
    group: "opex",
    helper: "Sewa ruko/kedai/lahan bulanan atau tahunan",
    defaultArea: "general",
  },
  {
    key: "sampah",
    label: "Iuran Sampah & Kebersihan",
    coaCode: "531",
    coaName: "Sampah (531)",
    group: "opex",
    helper: "Retribusi sampah, iuran RT/RW, keamanan lingkungan",
    defaultArea: "bar",
  },
  {
    key: "perlengkapan",
    label: "Perlengkapan Habis Pakai",
    coaCode: "528",
    coaName: "Perlengkapan Habis Pakai (528)",
    group: "opex",
    helper: "Tisu, sabun cuci, lap, kertas struk thermal, plastik kresek, ATK",
    defaultArea: "bar",
  },
  {
    key: "maintenance",
    label: "Maintenance & Perbaikan",
    coaCode: "529",
    coaName: "Maintenance (529)",
    group: "opex",
    helper: "Servis mesin espresso, grinder, mesin roasting, kulkas, AC",
    defaultArea: "general",
  },
  {
    key: "marketing",
    label: "Marketing & Iklan Digital",
    coaCode: "530",
    coaName: "Marketing / Digital Ads (530 / 533)",
    group: "opex",
    helper: "Ads Instagram/TikTok, cetak banner/menu, endorse, promo",
    defaultArea: "general",
  },
  {
    key: "admin_bank",
    label: "Biaya Admin Bank / QRIS / Merchant",
    coaCode: "532",
    coaName: "Admin QRIS / Bank / Merchant (532-536)",
    group: "opex",
    helper: "MDR QRIS, potongan marketplace, biaya transfer / admin bank",
    defaultArea: "general",
  },
  {
    key: "operasional_lain",
    label: "Beban Operasional Lainnya",
    coaCode: "537",
    coaName: "Beban Operasional (537)",
    group: "opex",
    helper: "Transportasi, bensin, parkir, ongkir, konsumsi rapat, dll.",
    defaultArea: "general",
  },

  // 3. ASET & PRIVE (Arus Kas Non-Beban)
  {
    key: "peralatan",
    label: "Beli Peralatan / Inventaris (Aset)",
    coaCode: "126",
    coaName: "Peralatan (126)",
    group: "asset_prive",
    helper: "Pembelian alat kopi, meja/kursi, blender, timbangan, perangkat kasir",
    defaultArea: "general",
  },
  {
    key: "prive",
    label: "Prive / Pengambilan Owner",
    coaCode: "302",
    coaName: "Prive (302)",
    group: "asset_prive",
    helper: "Penarikan dana pribadi pemilik (bukan beban usaha)",
    defaultArea: "general",
  },
];

export const EXPENSE_GROUP_META: Record<
  ExpenseGroup,
  { label: string; shortLabel: string; badgeClass: string; desc: string }
> = {
  opex: {
    label: "Beban Operasional (OPEX)",
    shortLabel: "OPEX",
    badgeClass: "bg-red-100 text-red-900",
    desc: "Mengurangi Laba Kotor → Laba Bersih Usaha",
  },
  cogs_purchase: {
    label: "Belanja Bahan / Kulak",
    shortLabel: "Kulak / Bahan",
    badgeClass: "bg-amber-100 text-amber-950",
    desc: "Tercatat di Arus Kas (tidak double-count dengan HPP Resep)",
  },
  asset_prive: {
    label: "Aset & Prive Owner",
    shortLabel: "Aset / Prive",
    badgeClass: "bg-purple-100 text-purple-900",
    desc: "Arus kas keluar non-beban (Peralatan / Prive)",
  },
};

export function getExpenseCategory(key: string): ExpenseCategoryOption {
  return (
    EXPENSE_CATEGORIES.find((c) => c.key === key) ||
    EXPENSE_CATEGORIES.find((c) => c.key === "operasional_lain")!
  );
}

export function getPaymentAccount(key: string): PaymentAccountOption {
  return (
    PAYMENT_ACCOUNTS.find((p) => p.key === key) || PAYMENT_ACCOUNTS[0]
  );
}
