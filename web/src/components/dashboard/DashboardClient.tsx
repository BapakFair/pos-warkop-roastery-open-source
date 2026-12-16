"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useAreaStore } from "@/store/useAreaStore";
import {
  formatRupiah,
  formatNumber,
  formatDateTime,
  isTransactionVoided,
} from "@/lib/utils";
import type {
  Item,
  RoastingBatch,
  Transaction,
} from "@/types/database";
import {
  Coffee,
  Flame,
  Layers,
  TrendingUp,
  ShoppingBag,
  Wallet,
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  QrCode,
  CreditCard,
  FileBarChart2,
  Package,
} from "lucide-react";

interface DashboardClientProps {
  transactions: Transaction[];
  items: Item[];
  roastingBatches: RoastingBatch[];
}

export function DashboardClient({
  transactions,
  items,
  roastingBatches,
}: DashboardClientProps) {
  const { reportFilterArea, setReportFilterArea, setActiveArea } =
    useAreaStore();

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  // Filter transactions by selected area ('all' | 'bar' | 'roastery')
  const areaTransactions = useMemo(() => {
    if (reportFilterArea === "all") return transactions;
    return transactions.filter((t) => t.area === reportFilterArea);
  }, [transactions, reportFilterArea]);

  // Calculate transaction HPP helper
  const calcTrxHpp = (trx: Transaction): number => {
    return (trx.items || []).reduce(
      (sum, ti) => sum + Number(ti.buy_price_at_sale || 0) * Number(ti.qty || 0),
      0
    );
  };

  // Today's & Month's metrics
  const metrics = useMemo(() => {
    let todayOmzet = 0;
    let todayHpp = 0;
    let todayCount = 0;

    let monthOmzet = 0;
    let monthHpp = 0;
    let monthCount = 0;

    let barMonthOmzet = 0;
    let roasteryMonthOmzet = 0;

    let cashTotal = 0;
    let qrisTotal = 0;
    let transferTotal = 0;

    for (const trx of transactions) {
      if (isTransactionVoided(trx.notes)) continue;
      const createdMs = new Date(trx.created_at).getTime();
      const amount = Number(trx.total_amount) || 0;
      const hpp = calcTrxHpp(trx);

      if (createdMs >= startOfMonth) {
        if (trx.area === "bar") barMonthOmzet += amount;
        if (trx.area === "roastery") roasteryMonthOmzet += amount;
      }

      if (reportFilterArea !== "all" && trx.area !== reportFilterArea) {
        continue;
      }

      if (createdMs >= startOfToday) {
        todayOmzet += amount;
        todayHpp += hpp;
        todayCount += 1;
      }

      if (createdMs >= startOfMonth) {
        monthOmzet += amount;
        monthHpp += hpp;
        monthCount += 1;

        if (trx.payment_method === "cash") cashTotal += amount;
        if (trx.payment_method === "qris") qrisTotal += amount;
        if (trx.payment_method === "transfer") transferTotal += amount;
      }
    }

    const todayProfit = todayOmzet - todayHpp;
    const monthProfit = monthOmzet - monthHpp;
    const monthMarginPct =
      monthOmzet > 0 ? Math.round((monthProfit / monthOmzet) * 100) : 0;

    return {
      todayOmzet,
      todayHpp,
      todayProfit,
      todayCount,
      monthOmzet,
      monthHpp,
      monthProfit,
      monthCount,
      monthMarginPct,
      barMonthOmzet,
      roasteryMonthOmzet,
      cashTotal,
      qrisTotal,
      transferTotal,
    };
  }, [transactions, reportFilterArea, startOfToday, startOfMonth]);

  // Low stock alerts filtered by area
  const lowStockItems = useMemo(() => {
    return items.filter((item) => {
      if (reportFilterArea !== "all" && item.area !== reportFilterArea) {
        return false;
      }
      return (
        item.track_stock &&
        item.is_active &&
        Number(item.stock_qty) <= Number(item.min_stock_alert)
      );
    });
  }, [items, reportFilterArea]);

  return (
    <div className="space-y-6">
      {/* Top Header & Area Filter Switcher (All / Bar / Roastery) */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs lg:flex-row lg:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#f8f3ea] px-2.5 py-1 text-xs font-extrabold text-[#b45309] uppercase">
            Dashboard Eksekutif Admin
          </span>
          <h1 className="mt-1 text-xl font-extrabold text-[#1a100c]">
            Ringkasan Operasional KOPI RAHAYU
          </h1>
          <p className="text-xs text-[#6f4530]">
            Pantau Omzet, HPP, Estimasi Laba Kotor, dan Peringatan Stok Menipis
            secara real-time.
          </p>
        </div>

        {/* Area Filter: Semua (Gabungan), Khusus Bar, Khusus Roastery */}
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

          <Link
            href="/reports"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#261710] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#3a2318]"
          >
            <FileBarChart2 className="h-4 w-4" />
            <span>Laporan &amp; Export CSV</span>
          </Link>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Omzet Hari Ini */}
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#6f4530] uppercase">
              Omzet Hari Ini
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Wallet className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#1a100c]">
            {formatRupiah(metrics.todayOmzet)}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-[#6f4530]">
            <span>{metrics.todayCount} transaksi hari ini</span>
            <span className="font-bold text-emerald-700">
              Laba: {formatRupiah(metrics.todayProfit)}
            </span>
          </div>
        </div>

        {/* Card 2: Omzet Bulan Ini */}
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#6f4530] uppercase">
              Omzet Bulan Ini
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-800">
              <ShoppingBag className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#1a100c]">
            {formatRupiah(metrics.monthOmzet)}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-[#6f4530]">
            <span>Total {metrics.monthCount} transaksi</span>
            <span>HPP: {formatRupiah(metrics.monthHpp)}</span>
          </div>
        </div>

        {/* Card 3: Estimasi Laba Kotor Bulan Ini */}
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/50 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-950 uppercase">
              Estimasi Laba Kotor (Bulan Ini)
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <TrendingUp className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-900">
            {formatRupiah(metrics.monthProfit)}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-emerald-800">
            <span>Rumus: Omzet Bersih - HPP</span>
            <span className="rounded bg-emerald-200 px-1.5 py-0.5 font-extrabold">
              Margin {metrics.monthMarginPct}%
            </span>
          </div>
        </div>

        {/* Card 4: Peringatan Stok Menipis */}
        <div
          className={`rounded-2xl border p-5 shadow-xs ${
            lowStockItems.length > 0
              ? "border-red-300 bg-red-50/50"
              : "border-[#e2d1b5] bg-white"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#6f4530] uppercase">
              Stok Menipis (Alert)
            </span>
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                lowStockItems.length > 0
                  ? "bg-red-600 text-white"
                  : "bg-[#f8f3ea] text-[#6f4530]"
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
          </div>
          <div
            className={`mt-2 text-2xl font-extrabold ${
              lowStockItems.length > 0 ? "text-red-700" : "text-[#1a100c]"
            }`}
          >
            {lowStockItems.length} Item
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-[#6f4530]">
            <span>stock_qty &le; min_stock_alert</span>
            <Link
              href="/inventory"
              className="inline-flex items-center gap-0.5 font-bold text-[#b45309] hover:underline"
            >
              Kelola Stok <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* Kontribusi Area (Bar vs Roastery) & Metode Pembayaran */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Perbandingan Area Bar vs Roastery */}
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs">
          <h2 className="text-sm font-extrabold text-[#1a100c] uppercase">
            Kontribusi Omzet Bulan Ini per Area
          </h2>
          <p className="text-[11px] text-[#6f4530]">
            Perbandingan performa Kedai (Bar) vs Roastery
          </p>

          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                  <Coffee className="h-4 w-4" /> AREA BAR (KEDAI)
                </span>
                <span className="text-sm font-extrabold text-[#1a100c]">
                  {formatRupiah(metrics.barMonthOmzet)}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-orange-950">
                  <Flame className="h-4 w-4" /> AREA ROASTERY
                </span>
                <span className="text-sm font-extrabold text-[#1a100c]">
                  {formatRupiah(metrics.roasteryMonthOmzet)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-[#efe5d4] pt-4">
            <h3 className="mb-2.5 text-xs font-extrabold text-[#3a2318] uppercase">
              Metode Pembayaran (Bulan Ini)
            </h3>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-[#f8f3ea] p-2.5">
                <Banknote className="mx-auto mb-1 h-4 w-4 text-emerald-700" />
                <div className="text-[10px] font-bold text-[#6f4530]">CASH</div>
                <div className="mt-0.5 font-extrabold text-[#1a100c]">
                  {formatRupiah(metrics.cashTotal)}
                </div>
              </div>
              <div className="rounded-xl bg-[#f8f3ea] p-2.5">
                <QrCode className="mx-auto mb-1 h-4 w-4 text-amber-700" />
                <div className="text-[10px] font-bold text-[#6f4530]">QRIS</div>
                <div className="mt-0.5 font-extrabold text-[#1a100c]">
                  {formatRupiah(metrics.qrisTotal)}
                </div>
              </div>
              <div className="rounded-xl bg-[#f8f3ea] p-2.5">
                <CreditCard className="mx-auto mb-1 h-4 w-4 text-blue-700" />
                <div className="text-[10px] font-bold text-[#6f4530]">
                  TRANSFER
                </div>
                <div className="mt-0.5 font-extrabold text-[#1a100c]">
                  {formatRupiah(metrics.transferTotal)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Daftar Stok Menipis per Area */}
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-extrabold text-[#1a100c] uppercase">
                Daftar Peringatan Stok Menipis ({lowStockItems.length})
              </h2>
              <p className="text-[11px] text-[#6f4530]">
                Bahan baku, kemasan, atau produk yang telah menyentuh batas
                minimum stok
              </p>
            </div>
            <Link
              href="/inventory"
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] px-3 py-1.5 text-xs font-bold text-[#3a2318] hover:bg-[#efe5d4]"
            >
              <Package className="h-3.5 w-3.5" />
              <span>Buka Inventory</span>
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2d1b5] bg-[#f8f3ea] text-[11px] font-bold text-[#523222] uppercase">
                  <th className="px-3 py-2.5">Area</th>
                  <th className="px-3 py-2.5">SKU / Nama Item</th>
                  <th className="px-3 py-2.5 text-right">Sisa Stok</th>
                  <th className="px-3 py-2.5 text-right">Batas Min.</th>
                  <th className="px-3 py-2.5 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe5d4]">
                {lowStockItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-8 text-center text-[#6f4530]"
                    >
                      Seluruh stok bahan baku &amp; produk berada di atas batas
                      aman.
                    </td>
                  </tr>
                ) : (
                  lowStockItems.slice(0, 8).map((item) => (
                    <tr key={item.id} className="bg-red-50/30">
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            item.area === "bar"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-orange-100 text-orange-900"
                          }`}
                        >
                          {item.area}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-[#1a100c]">
                          {item.name}
                        </div>
                        <div className="font-mono text-[10px] text-[#6f4530]">
                          {item.sku}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-red-700">
                        {formatNumber(item.stock_qty)} {item.base_unit}
                      </td>
                      <td className="px-3 py-2.5 text-right text-[#6f4530]">
                        {formatNumber(item.min_stock_alert)} {item.base_unit}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Link
                          href="/inventory"
                          onClick={() => setActiveArea(item.area)}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-red-700"
                        >
                          Restock
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Transaksi Terbaru & Roasting Batch Terbaru */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#1a100c] uppercase">
              Transaksi Terbaru ({reportFilterArea.toUpperCase()})
            </h2>
            <Link
              href="/reports"
              className="text-xs font-bold text-[#b45309] hover:underline"
            >
              Lihat Semua &rarr;
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2d1b5] bg-[#f8f3ea] text-[11px] font-bold text-[#523222] uppercase">
                  <th className="px-3 py-2.5">No. Struk</th>
                  <th className="px-3 py-2.5">Area</th>
                  <th className="px-3 py-2.5 text-right">Omzet</th>
                  <th className="px-3 py-2.5 text-right">HPP</th>
                  <th className="px-3 py-2.5 text-right">Laba Kotor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe5d4]">
                {areaTransactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-8 text-center text-[#6f4530]"
                    >
                      Belum ada transaksi tercatat.
                    </td>
                  </tr>
                ) : (
                  areaTransactions.slice(0, 6).map((trx) => {
                    const hpp = calcTrxHpp(trx);
                    const profit = Number(trx.total_amount) - hpp;
                    return (
                      <tr key={trx.id} className="hover:bg-[#fdfbf7]">
                        <td className="px-3 py-2.5">
                          <div className="font-mono font-bold text-[#1a100c]">
                            {trx.invoice_number}
                          </div>
                          <div className="text-[10px] text-[#6f4530]">
                            {formatDateTime(trx.created_at)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                              trx.area === "bar"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-orange-100 text-orange-900"
                            }`}
                          >
                            {trx.area}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-[#1a100c]">
                          {formatRupiah(trx.total_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[#6f4530]">
                          {formatRupiah(hpp)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700">
                          {formatRupiah(profit)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Roasting Batch Terbaru */}
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#1a100c] uppercase">
              Produksi Roasting Batch Terbaru
            </h2>
            <Link
              href="/inventory"
              className="text-xs font-bold text-orange-800 hover:underline"
            >
              Catat Batch &rarr;
            </Link>
          </div>
          <div className="space-y-2.5">
            {roastingBatches.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6f4530]">
                Belum ada riwayat produksi sangrai (Roasting Batch).
              </div>
            ) : (
              roastingBatches.slice(0, 5).map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-xl border border-[#efe5d4] bg-[#fdfbf7] p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#1a100c]">
                        {b.batch_code}
                      </span>
                      <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-900">
                        {b.roast_level}
                      </span>
                    </div>
                    <div className="mt-0.5 font-semibold text-[#3a2318]">
                      {b.green_bean?.name} &rarr; {b.roasted_bean?.name}
                    </div>
                    <div className="text-[10px] text-[#6f4530]">
                      {formatNumber(b.green_weight_gram)} gr &rarr;{" "}
                      {formatNumber(b.roasted_weight_gram)} gr
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-extrabold text-orange-800">
                      Susut {b.weight_loss_pct}%
                    </div>
                    <div className="text-[10px] text-[#6f4530]">
                      {formatDateTime(b.created_at)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
