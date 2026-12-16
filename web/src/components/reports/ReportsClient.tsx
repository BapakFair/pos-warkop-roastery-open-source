"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useAreaStore } from "@/store/useAreaStore";
import {
  formatRupiah,
  formatNumber,
  formatDateTime,
  isTransactionVoided,
  parseVoidTransactionNotes,
} from "@/lib/utils";
import { ThermalReceiptModal } from "@/components/pos/ThermalReceipt";
import type { ReceiptData } from "@/app/(app)/pos/actions";
import type { Expense, Transaction } from "@/types/database";
import {
  Coffee,
  Flame,
  Layers,
  Download,
  Printer,
  Search,
  Calendar,
  TrendingUp,
  FileSpreadsheet,
  Wallet,
} from "lucide-react";

interface ReportsClientProps {
  transactions: Transaction[];
  expenses?: Expense[];
}

export function ReportsClient({
  transactions,
  expenses = [],
}: ReportsClientProps) {
  const { reportFilterArea, setReportFilterArea } = useAreaStore();

  const [reportTab, setReportTab] = useState<"transactions" | "products">(
    "transactions"
  );
  const [datePreset, setDatePreset] = useState<
    "today" | "7days" | "month" | "all" | "custom"
  >("month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);

  const calcTrxHpp = (trx: Transaction): number => {
    return (trx.items || []).reduce(
      (sum, ti) => sum + Number(ti.buy_price_at_sale || 0) * Number(ti.qty || 0),
      0
    );
  };

  // Filtered Transactions
  const filteredTransactions = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const startOf7Days = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1
    ).getTime();

    return transactions.filter((trx) => {
      if (reportFilterArea !== "all" && trx.area !== reportFilterArea) {
        return false;
      }

      if (paymentFilter !== "all" && trx.payment_method !== paymentFilter) {
        return false;
      }

      const createdMs = new Date(trx.created_at).getTime();
      if (datePreset === "today" && createdMs < startOfToday) return false;
      if (datePreset === "7days" && createdMs < startOf7Days) return false;
      if (datePreset === "month" && createdMs < startOfMonth) return false;
      if (datePreset === "custom") {
        if (customStart) {
          const s = new Date(`${customStart}T00:00:00`).getTime();
          if (createdMs < s) return false;
        }
        if (customEnd) {
          const e = new Date(`${customEnd}T23:59:59`).getTime();
          if (createdMs > e) return false;
        }
      }

      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        const matchInv = trx.invoice_number.toLowerCase().includes(q);
        const matchCust = (trx.customer_name || "").toLowerCase().includes(q);
        if (!matchInv && !matchCust) return false;
      }

      return true;
    });
  }, [
    transactions,
    reportFilterArea,
    paymentFilter,
    datePreset,
    customStart,
    customEnd,
    searchQuery,
  ]);

  // Aggregated Summary Metrics
  const summary = useMemo(() => {
    let subtotal = 0;
    let discount = 0;
    let omzet = 0;
    let hpp = 0;

    for (const trx of filteredTransactions) {
      if (isTransactionVoided(trx.notes)) continue;
      subtotal += Number(trx.subtotal) || 0;
      discount += Number(trx.discount) || 0;
      omzet += Number(trx.total_amount) || 0;
      hpp += calcTrxHpp(trx);
    }

    const grossProfit = omzet - hpp;
    const marginPct = omzet > 0 ? Math.round((grossProfit / omzet) * 100) : 0;

    return {
      count: filteredTransactions.length,
      subtotal,
      discount,
      omzet,
      hpp,
      grossProfit,
      marginPct,
    };
  }, [filteredTransactions]);

  // Filtered Expenses (mengikuti periode & area yang sama)
  const expenseSummary = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const startOf7Days = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const startOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1
    ).getTime();

    let opex = 0;
    let cogsPurchase = 0;
    let assetPrive = 0;
    let count = 0;

    for (const exp of expenses) {
      if (reportFilterArea !== "all" && exp.area !== reportFilterArea) {
        continue;
      }

      const expMs = new Date(`${exp.expense_date}T12:00:00`).getTime();
      if (datePreset === "today" && expMs < startOfToday) continue;
      if (datePreset === "7days" && expMs < startOf7Days) continue;
      if (datePreset === "month" && expMs < startOfMonth) continue;
      if (datePreset === "custom") {
        if (customStart) {
          const s = new Date(`${customStart}T00:00:00`).getTime();
          if (expMs < s) continue;
        }
        if (customEnd) {
          const e = new Date(`${customEnd}T23:59:59`).getTime();
          if (expMs > e) continue;
        }
      }

      const amt = Number(exp.amount) || 0;
      count++;
      if (exp.expense_group === "opex") opex += amt;
      else if (exp.expense_group === "cogs_purchase") cogsPurchase += amt;
      else assetPrive += amt;
    }

    const totalOutflow = opex + cogsPurchase + assetPrive;
    const netProfit = summary.grossProfit - opex;
    const netCashflow = summary.omzet - totalOutflow;

    return {
      count,
      opex,
      cogsPurchase,
      assetPrive,
      totalOutflow,
      netProfit,
      netCashflow,
    };
  }, [
    expenses,
    reportFilterArea,
    datePreset,
    customStart,
    customEnd,
    summary.grossProfit,
    summary.omzet,
  ]);

  // Aggregated Product Performance
  const productPerformance = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        area: string;
        sku: string;
        name: string;
        unit_name: string;
        qty_sold: number;
        revenue: number;
        hpp: number;
        profit: number;
      }
    >();

    for (const trx of filteredTransactions) {
      if (isTransactionVoided(trx.notes)) continue;
      for (const ti of trx.items || []) {
        const key = `${ti.item_id}::${ti.unit_name}`;
        const existing = map.get(key) || {
          key,
          area: trx.area,
          sku: ti.item?.sku || "-",
          name: ti.item?.name || "Item",
          unit_name: ti.unit_name,
          qty_sold: 0,
          revenue: 0,
          hpp: 0,
          profit: 0,
        };

        const lineQty = Number(ti.qty) || 0;
        const lineRev = Number(ti.subtotal) || 0;
        const lineHpp = Number(ti.buy_price_at_sale || 0) * lineQty;

        existing.qty_sold += lineQty;
        existing.revenue += lineRev;
        existing.hpp += lineHpp;
        existing.profit = existing.revenue - existing.hpp;

        map.set(key, existing);
      }
    }

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [filteredTransactions]);

  // Export Transactions to CSV (Excel Compatible with UTF-8 BOM)
  const handleExportTransactionsCsv = () => {
    const headers = [
      "No_Invoice",
      "Waktu_Transaksi",
      "Area",
      "Kasir",
      "Pelanggan",
      "Tipe_Pesanan",
      "Metode_Bayar",
      "Subtotal_Rp",
      "Diskon_Rp",
      "Omzet_Bersih_Rp",
      "Total_HPP_Rp",
      "Laba_Kotor_Rp",
      "Rincian_Item",
    ];

    const rows = filteredTransactions.map((trx) => {
      const hpp = calcTrxHpp(trx);
      const profit = Number(trx.total_amount) - hpp;
      const itemsText = (trx.items || [])
        .map(
          (ti) =>
            `${ti.qty}x ${ti.item?.name || "Item"} (${ti.unit_name})${
              ti.item_notes ? ` [${ti.item_notes}]` : ""
            }`
        )
        .join("; ");

      return [
        trx.invoice_number,
        new Date(trx.created_at).toLocaleString("id-ID"),
        trx.area.toUpperCase(),
        trx.cashier?.full_name || "Kasir",
        trx.customer_name || "Pelanggan Umum",
        trx.order_type,
        trx.payment_method.toUpperCase(),
        Number(trx.subtotal),
        Number(trx.discount),
        Number(trx.total_amount),
        hpp,
        profit,
        `"${itemsText.replace(/"/g, '""')}"`,
      ].join(",");
    });

    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan-Transaksi-Kopi-Rahayu-${reportFilterArea.toUpperCase()}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export Product Performance to CSV
  const handleExportProductsCsv = () => {
    const headers = [
      "Area",
      "SKU",
      "Nama_Produk",
      "Satuan",
      "Qty_Terjual",
      "Total_Omzet_Rp",
      "Total_HPP_Rp",
      "Estimasi_Laba_Kotor_Rp",
    ];

    const rows = productPerformance.map((p) =>
      [
        p.area.toUpperCase(),
        p.sku,
        `"${p.name.replace(/"/g, '""')}"`,
        p.unit_name,
        p.qty_sold,
        p.revenue,
        p.hpp,
        p.profit,
      ].join(",")
    );

    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan-Produk-Kopi-Rahayu-${reportFilterArea.toUpperCase()}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReprint = (trx: Transaction) => {
    const receipt: ReceiptData = {
      transaction_id: trx.id,
      invoice_number: trx.invoice_number,
      area: trx.area,
      cashier_name: trx.cashier?.full_name || "Kasir",
      customer_name: trx.customer_name || "Pelanggan Umum",
      order_type: trx.order_type,
      payment_method: trx.payment_method,
      subtotal: Number(trx.subtotal),
      discount: Number(trx.discount),
      total_amount: Number(trx.total_amount),
      amount_paid: Number(trx.amount_paid),
      change_amount: Number(trx.change_amount),
      notes: trx.notes || "",
      created_at: trx.created_at,
      items: (trx.items || []).map((ti) => ({
        item_name: ti.item?.name || "Item",
        unit_name: ti.unit_name,
        qty: Number(ti.qty),
        unit_price: Number(ti.unit_price),
        subtotal: Number(ti.subtotal),
        item_notes: ti.item_notes || "",
      })),
    };
    setActiveReceipt(receipt);
  };

  return (
    <div className="space-y-5">
      {/* Header & Area Filter Switcher */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs lg:flex-row lg:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#f8f3ea] px-2.5 py-1 text-xs font-extrabold text-[#b45309] uppercase">
            Laporan Keuangan &amp; Operasional
          </span>
          <h1 className="mt-1 text-xl font-extrabold text-[#1a100c]">
            Laporan Omzet, HPP, &amp; Laba Kotor — KOPI RAHAYU
          </h1>
          <p className="text-xs text-[#6f4530]">
            Filter laporan berdasarkan Area (Gabungan All, Bar, atau Roastery)
            dan export langsung ke CSV / Excel.
          </p>
        </div>

        {/* Area Filter Buttons */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] p-1">
            <button
              type="button"
              onClick={() => setReportFilterArea("all")}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold whitespace-nowrap transition sm:px-3.5 ${
                reportFilterArea === "all"
                  ? "bg-[#261710] text-white shadow-xs"
                  : "text-[#523222] hover:bg-[#efe5d4]"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Semua (Gabungan)</span>
            </button>
            <button
              type="button"
              onClick={() => setReportFilterArea("bar")}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold whitespace-nowrap transition sm:px-3.5 ${
                reportFilterArea === "bar"
                  ? "bg-amber-600 text-white shadow-xs"
                  : "text-[#523222] hover:bg-[#efe5d4]"
              }`}
            >
              <Coffee className="h-3.5 w-3.5" />
              <span>Khusus BAR</span>
            </button>
            <button
              type="button"
              onClick={() => setReportFilterArea("roastery")}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold whitespace-nowrap transition sm:px-3.5 ${
                reportFilterArea === "roastery"
                  ? "bg-orange-700 text-white shadow-xs"
                  : "text-[#523222] hover:bg-[#efe5d4]"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Khusus ROASTERY</span>
            </button>
          </div>

          <button
            type="button"
            onClick={
              reportTab === "transactions"
                ? handleExportTransactionsCsv
                : handleExportProductsCsv
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>
              Export CSV / Excel (
              {reportTab === "transactions" ? "Transaksi" : "Produk"})
            </span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6f4530]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari Nomor Invoice (RHY-BAR / RHY-RST) atau Nama Pelanggan..."
            className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] py-2 pr-3 pl-10 text-xs font-medium text-[#1a100c]"
          />
        </div>

        <div>
          <select
            value={datePreset}
            onChange={(e) =>
              setDatePreset(
                e.target.value as
                  | "today"
                  | "7days"
                  | "month"
                  | "all"
                  | "custom"
              )
            }
            className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#3a2318]"
          >
            <option value="today">Hari Ini</option>
            <option value="7days">7 Hari Terakhir</option>
            <option value="month">Bulan Ini</option>
            <option value="all">Semua Waktu</option>
            <option value="custom">Pilih Tanggal Manual</option>
          </select>
        </div>

        <div>
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#3a2318]"
          >
            <option value="all">Semua Metode Bayar</option>
            <option value="cash">CASH (Tunai)</option>
            <option value="qris">QRIS</option>
            <option value="transfer">TRANSFER</option>
          </select>
        </div>

        <div className="flex rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] p-1">
          <button
            type="button"
            onClick={() => setReportTab("transactions")}
            className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${
              reportTab === "transactions"
                ? "bg-[#261710] text-white"
                : "text-[#523222]"
            }`}
          >
            Per Struk
          </button>
          <button
            type="button"
            onClick={() => setReportTab("products")}
            className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${
              reportTab === "products"
                ? "bg-[#261710] text-white"
                : "text-[#523222]"
            }`}
          >
            Per Produk
          </button>
        </div>

        {datePreset === "custom" && (
          <div className="col-span-full flex flex-wrap items-center gap-3 border-t border-[#efe5d4] pt-3 text-xs">
            <span className="inline-flex items-center gap-1 font-bold text-[#3a2318]">
              <Calendar className="h-3.5 w-3.5" /> Rentang Tanggal:
            </span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-[#e2d1b5] px-2.5 py-1.5"
            />
            <span>s/d</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-[#e2d1b5] px-2.5 py-1.5"
            />
          </div>
        )}
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold text-[#6f4530] uppercase">
            Jumlah Transaksi
          </div>
          <div className="mt-1 text-xl font-extrabold text-[#1a100c]">
            {formatNumber(summary.count)} Struk
          </div>
          <div className="mt-0.5 text-[11px] text-[#6f4530]">
            Diskon diberikan: {formatRupiah(summary.discount)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold text-[#6f4530] uppercase">
            Total Omzet Bersih
          </div>
          <div className="mt-1 text-xl font-extrabold text-[#1a100c]">
            {formatRupiah(summary.omzet)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#6f4530]">
            Omzet Kotor: {formatRupiah(summary.subtotal)}
          </div>
        </div>

        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold text-[#6f4530] uppercase">
            Total HPP (Pokok Penjualan)
          </div>
          <div className="mt-1 text-xl font-extrabold text-[#3a2318]">
            {formatRupiah(summary.hpp)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#6f4530]">
            Dari HPP Resep BOM &amp; Produk
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/60 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-950 uppercase">
              Estimasi Laba Kotor
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-1 text-xl font-extrabold text-emerald-900">
            {formatRupiah(summary.grossProfit)}
          </div>
          <div className="mt-0.5 text-[11px] font-bold text-emerald-800">
            Margin Laba Kotor: {summary.marginPct}%
          </div>
        </div>
      </div>

      {/* Ringkasan Pembukuan Sederhana: Beban Operasional -> Laba Bersih & Arus Kas */}
      <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#efe5d4] pb-2.5">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#b45309]" />
            <span className="text-xs font-extrabold text-[#1a100c] uppercase">
              Pembukuan Sederhana — Pengurang Laba &amp; Arus Kas ({expenseSummary.count} Catatan Pengeluaran)
            </span>
          </div>
          <Link
            href="/expenses"
            className="inline-flex items-center gap-1 rounded-lg bg-[#261710] px-3 py-1.5 text-[11px] font-extrabold text-amber-300 hover:bg-[#3a2318]"
          >
            <span>+ Catat Pengeluaran</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-red-200 bg-red-50/50 p-3">
            <div className="text-[10px] font-bold text-red-900 uppercase">
              Beban Operasional (OPEX)
            </div>
            <div className="mt-1 text-lg font-extrabold text-red-700">
              -{formatRupiah(expenseSummary.opex)}
            </div>
            <div className="text-[10px] text-red-800">
              Gaji, Listrik, Sewa, Sampah, dll.
            </div>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              expenseSummary.netProfit >= 0
                ? "border-emerald-300 bg-emerald-50/70"
                : "border-red-300 bg-red-50/80"
            }`}
          >
            <div className="text-[10px] font-bold text-[#1a100c] uppercase">
              Estimasi Laba Bersih Usaha
            </div>
            <div
              className={`mt-1 text-lg font-extrabold ${
                expenseSummary.netProfit >= 0
                  ? "text-emerald-800"
                  : "text-red-700"
              }`}
            >
              {formatRupiah(expenseSummary.netProfit)}
            </div>
            <div className="text-[10px] text-[#523222]">
              Laba Kotor − Beban Operasional
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
            <div className="text-[10px] font-bold text-amber-900 uppercase">
              Belanja Bahan / Kulak &amp; Aset
            </div>
            <div className="mt-1 text-lg font-extrabold text-amber-950">
              -{formatRupiah(expenseSummary.cogsPurchase + expenseSummary.assetPrive)}
            </div>
            <div className="text-[10px] text-amber-800">
              Kulak: {formatRupiah(expenseSummary.cogsPurchase)} • Aset/Prive:{" "}
              {formatRupiah(expenseSummary.assetPrive)}
            </div>
          </div>

          <div className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] p-3">
            <div className="text-[10px] font-bold text-[#6f4530] uppercase">
              Arus Kas Bersih (Cashflow Riil)
            </div>
            <div
              className={`mt-1 text-lg font-extrabold ${
                expenseSummary.netCashflow >= 0
                  ? "text-[#1a100c]"
                  : "text-red-700"
              }`}
            >
              {formatRupiah(expenseSummary.netCashflow)}
            </div>
            <div className="text-[10px] text-[#6f4530]">
              Omzet − Seluruh Uang Keluar
            </div>
          </div>
        </div>
      </div>

      {/* Table 1: Transactions Detail */}
      {reportTab === "transactions" && (
        <>
          {/* Mobile Card View (< md) */}
          <div className="space-y-3 md:hidden">
            {filteredTransactions.length === 0 ? (
              <div className="rounded-2xl border border-[#e2d1b5] bg-white p-8 text-center text-xs text-[#6f4530]">
                Tidak ada data transaksi pada periode dan filter ini.
              </div>
            ) : (
              filteredTransactions.map((trx) => {
                const hpp = calcTrxHpp(trx);
                const profit = Number(trx.total_amount) - hpp;
                return (
                  <div
                    key={trx.id}
                    className="rounded-2xl border border-[#e2d1b5] bg-white p-4 text-xs shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono font-extrabold text-[#1a100c]">
                          {trx.invoice_number}
                        </div>
                        <div className="text-[10px] text-[#6f4530]">
                          {formatDateTime(trx.created_at)}
                        </div>
                      </div>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          trx.area === "bar"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-orange-100 text-orange-900"
                        }`}
                      >
                        {trx.area}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#1a100c]">
                        {trx.customer_name}
                      </span>
                      <span className="rounded bg-[#f8f3ea] px-2 py-0.5 text-[10px] font-bold text-[#3a2318] uppercase">
                        {trx.payment_method}
                      </span>
                    </div>

                    <div className="mt-2 space-y-0.5 border-t border-dashed border-[#efe5d4] pt-2">
                      {(trx.items || []).map((ti) => (
                        <div key={ti.id} className="text-[11px]">
                          <strong>
                            {ti.qty}x {ti.item?.name}
                          </strong>{" "}
                          ({ti.unit_name})
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#fdfbf7] p-2.5 text-center">
                      <div>
                        <div className="text-[10px] text-[#6f4530]">Omzet</div>
                        <div className="font-bold text-[#1a100c]">
                          {formatRupiah(trx.total_amount)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#6f4530]">HPP</div>
                        <div className="font-semibold text-[#6f4530]">
                          {formatRupiah(hpp)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-emerald-800">
                          Laba Kotor
                        </div>
                        <div className="font-extrabold text-emerald-700">
                          {formatRupiah(profit)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleReprint(trx)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] px-3 py-1.5 text-[11px] font-bold text-[#3a2318]"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Cetak Struk</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Tablet & Desktop Table View (>= md) */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#e2d1b5] bg-white shadow-xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2d1b5] bg-[#f8f3ea] text-[11px] font-bold text-[#523222] uppercase">
                  <th className="px-4 py-3">No. Invoice / Waktu</th>
                  <th className="px-3 py-3">Area</th>
                  <th className="px-3 py-3">Pelanggan &amp; Kasir</th>
                  <th className="px-3 py-3">Item Terjual</th>
                  <th className="px-3 py-3">Metode</th>
                  <th className="px-3 py-3 text-right">Omzet Bersih</th>
                  <th className="px-3 py-3 text-right">Total HPP</th>
                  <th className="px-3 py-3 text-right">Laba Kotor</th>
                  <th className="px-4 py-3 text-right">Struk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe5d4]">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-10 text-center text-[#6f4530]"
                    >
                      Tidak ada data transaksi pada periode dan filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((trx) => {
                    const hpp = calcTrxHpp(trx);
                    const profit = Number(trx.total_amount) - hpp;
                    return (
                      <tr key={trx.id} className="hover:bg-[#fdfbf7]">
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-[#1a100c]">
                            {trx.invoice_number}
                          </div>
                          <div className="text-[10px] text-[#6f4530]">
                            {formatDateTime(trx.created_at)}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                              trx.area === "bar"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-orange-100 text-orange-900"
                            }`}
                          >
                            {trx.area}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-bold text-[#1a100c]">
                            {trx.customer_name}
                          </div>
                          <div className="text-[10px] text-[#6f4530]">
                            Kasir: {trx.cashier?.full_name || "Staff"} &bull;{" "}
                            {trx.order_type.replace("_", " ")}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="space-y-0.5">
                            {(trx.items || []).map((ti) => (
                              <div key={ti.id} className="text-[11px]">
                                <strong>
                                  {ti.qty}x {ti.item?.name}
                                </strong>{" "}
                                ({ti.unit_name})
                                {ti.item_notes && (
                                  <span className="ml-1 italic text-[#6f4530]">
                                    [{ti.item_notes}]
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span className="rounded bg-[#f8f3ea] px-2 py-0.5 text-[10px] font-bold text-[#3a2318] uppercase">
                            {trx.payment_method}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-[#1a100c]">
                          {formatRupiah(trx.total_amount)}
                        </td>
                        <td className="px-3 py-3 text-right text-[#6f4530]">
                          {formatRupiah(hpp)}
                        </td>
                        <td className="px-3 py-3 text-right font-extrabold text-emerald-700">
                          {formatRupiah(profit)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleReprint(trx)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#3a2318] hover:bg-[#f8f3ea]"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Struk</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {/* Table 2: Product Performance Summary */}
      {reportTab === "products" && (
        <>
          {/* Mobile Card View (< md) */}
          <div className="space-y-3 md:hidden">
            {productPerformance.length === 0 ? (
              <div className="rounded-2xl border border-[#e2d1b5] bg-white p-8 text-center text-xs text-[#6f4530]">
                Belum ada produk terjual pada filter periode ini.
              </div>
            ) : (
              productPerformance.map((p) => (
                <div
                  key={p.key}
                  className="rounded-2xl border border-[#e2d1b5] bg-white p-4 text-xs shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-[#1a100c]">
                        {p.name}
                      </div>
                      <div className="font-mono text-[10px] text-[#6f4530]">
                        {p.sku} &bull; Satuan: {p.unit_name}
                      </div>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        p.area === "bar"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-orange-100 text-orange-900"
                      }`}
                    >
                      {p.area}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-4 gap-1.5 rounded-xl bg-[#fdfbf7] p-2.5 text-center">
                    <div>
                      <div className="text-[10px] text-[#6f4530]">Qty</div>
                      <div className="font-extrabold text-[#1a100c]">
                        {formatNumber(p.qty_sold)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6f4530]">Omzet</div>
                      <div className="font-bold text-[#1a100c]">
                        {formatRupiah(p.revenue)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6f4530]">HPP</div>
                      <div className="text-[#6f4530]">
                        {formatRupiah(p.hpp)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-emerald-800">Laba</div>
                      <div className="font-extrabold text-emerald-700">
                        {formatRupiah(p.profit)}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Tablet & Desktop Table View (>= md) */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#e2d1b5] bg-white shadow-xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2d1b5] bg-[#f8f3ea] text-[11px] font-bold text-[#523222] uppercase">
                  <th className="px-4 py-3">Area</th>
                  <th className="px-3 py-3">SKU / Nama Produk</th>
                  <th className="px-3 py-3">Satuan Jual</th>
                  <th className="px-3 py-3 text-right">Qty Terjual</th>
                  <th className="px-3 py-3 text-right">Total Omzet</th>
                  <th className="px-3 py-3 text-right">Total HPP</th>
                  <th className="px-4 py-3 text-right">Laba Kotor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe5d4]">
                {productPerformance.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center text-[#6f4530]"
                    >
                      Belum ada produk terjual pada filter periode ini.
                    </td>
                  </tr>
                ) : (
                  productPerformance.map((p) => (
                    <tr key={p.key} className="hover:bg-[#fdfbf7]">
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            p.area === "bar"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-orange-100 text-orange-900"
                          }`}
                        >
                          {p.area}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-bold text-[#1a100c]">{p.name}</div>
                        <div className="font-mono text-[10px] text-[#6f4530]">
                          {p.sku}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-semibold text-[#3a2318]">
                        {p.unit_name}
                      </td>
                      <td className="px-3 py-3 text-right font-extrabold text-[#1a100c]">
                        {formatNumber(p.qty_sold)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-[#1a100c]">
                        {formatRupiah(p.revenue)}
                      </td>
                      <td className="px-3 py-3 text-right text-[#6f4530]">
                        {formatRupiah(p.hpp)}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-emerald-700">
                        {formatRupiah(p.profit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {/* Reprint Thermal Receipt Modal */}
      <ThermalReceiptModal
        receipt={activeReceipt}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
}
