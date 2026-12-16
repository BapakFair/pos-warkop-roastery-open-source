"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  upsertExpenseAction,
  deleteExpenseAction,
} from "@/app/(app)/expenses/actions";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_GROUP_META,
  PAYMENT_ACCOUNTS,
  getExpenseCategory,
} from "@/lib/expenses-config";
import { formatRupiah } from "@/lib/utils";
import type { Expense, ExpenseArea, ExpenseGroup } from "@/types/database";
import {
  Wallet,
  Plus,
  Pencil,
  Trash2,
  FileSpreadsheet,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Building2,
  Coffee,
  Flame,
  Layers,
} from "lucide-react";

interface ExpensesClientProps {
  expenses: Expense[];
  tableMissing: boolean;
}

function getTodayWibDate(): string {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

export function ExpensesClient({
  expenses,
  tableMissing,
}: ExpensesClientProps) {
  const router = useRouter();

  // Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expenseDate, setExpenseDate] = useState<string>(getTodayWibDate);
  const [categoryKey, setCategoryKey] = useState<string>("kulak_bahan_minuman");
  const [paymentAccount, setPaymentAccount] = useState<string>("kas_101");
  const [area, setArea] = useState<ExpenseArea>("bar");
  const [amountStr, setAmountStr] = useState<string>("");
  const [description, setDescription] = useState<string>("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);

  // Filter State
  const [datePreset, setDatePreset] = useState<
    "today" | "7days" | "month" | "all" | "custom"
  >("month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [groupFilter, setGroupFilter] = useState<"all" | ExpenseGroup>("all");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [areaFilter, setAreaFilter] = useState<"all" | ExpenseArea>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const selectedCat = useMemo(
    () => getExpenseCategory(categoryKey),
    [categoryKey]
  );

  const resetForm = () => {
    setEditingId(null);
    setExpenseDate(getTodayWibDate());
    setCategoryKey("kulak_bahan_minuman");
    setPaymentAccount("kas_101");
    setArea("bar");
    setAmountStr("");
    setDescription("");
  };

  const handleStartEdit = (exp: Expense) => {
    setEditingId(exp.id);
    setExpenseDate(exp.expense_date);
    setCategoryKey(exp.category_key);
    setPaymentAccount(exp.payment_account);
    setArea(exp.area);
    setAmountStr(String(Math.round(Number(exp.amount) || 0)));
    setDescription(exp.description);
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);

    const res = await upsertExpenseAction({
      id: editingId || undefined,
      expense_date: expenseDate,
      area,
      category_key: categoryKey,
      payment_account: paymentAccount,
      amount: Number(amountStr) || 0,
      description,
    });

    setIsSubmitting(false);
    if (!res.success) {
      setFeedback({ type: "error", text: res.message });
      return;
    }

    setFeedback({ type: "success", text: res.message });
    resetForm();
    router.refresh();
  };

  const handleConfirmDelete = async () => {
    if (!deletingExpense) return;
    setIsSubmitting(true);
    const res = await deleteExpenseAction(deletingExpense.id);
    setIsSubmitting(false);
    setDeletingExpense(null);

    if (!res.success) {
      setFeedback({ type: "error", text: res.message });
      return;
    }
    setFeedback({ type: "success", text: res.message });
    if (editingId === deletingExpense.id) resetForm();
    router.refresh();
  };

  // Filtered Expenses
  const filteredExpenses = useMemo(() => {
    const todayStr = getTodayWibDate();
    const [ty, tm, td] = todayStr.split("-").map(Number);
    const todayDate = new Date(ty, tm - 1, td);
    const sevenDaysAgo = new Date(todayDate.getTime() - 6 * 86400000);
    const monthPrefix = todayStr.slice(0, 7); // YYYY-MM

    return expenses.filter((exp) => {
      if (groupFilter !== "all" && exp.expense_group !== groupFilter) {
        return false;
      }
      if (accountFilter !== "all" && exp.payment_account !== accountFilter) {
        return false;
      }
      if (areaFilter !== "all" && exp.area !== areaFilter) {
        return false;
      }

      const dStr = (exp.expense_date || "").slice(0, 10);
      if (datePreset === "today" && dStr !== todayStr) return false;
      if (datePreset === "month" && !dStr.startsWith(monthPrefix)) return false;
      if (datePreset === "7days") {
        const [y, m, d] = dStr.split("-").map(Number);
        const expDate = new Date(y, m - 1, d);
        if (expDate < sevenDaysAgo) return false;
      }
      if (datePreset === "custom") {
        if (customStart && dStr < customStart) return false;
        if (customEnd && dStr > customEnd) return false;
      }

      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        const match =
          exp.description.toLowerCase().includes(q) ||
          exp.category_label.toLowerCase().includes(q) ||
          exp.coa_code.toLowerCase().includes(q) ||
          exp.payment_account_label.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [
    expenses,
    groupFilter,
    accountFilter,
    areaFilter,
    datePreset,
    customStart,
    customEnd,
    searchQuery,
  ]);

  // Summary Stats
  const summary = useMemo(() => {
    let totalAll = 0;
    let totalOpex = 0;
    let totalCogs = 0;
    let totalAssetPrive = 0;
    const byAccount: Record<string, number> = {};

    for (const exp of filteredExpenses) {
      const amt = Number(exp.amount) || 0;
      totalAll += amt;
      if (exp.expense_group === "opex") totalOpex += amt;
      else if (exp.expense_group === "cogs_purchase") totalCogs += amt;
      else totalAssetPrive += amt;

      byAccount[exp.payment_account] =
        (byAccount[exp.payment_account] || 0) + amt;
    }

    return {
      count: filteredExpenses.length,
      totalAll,
      totalOpex,
      totalCogs,
      totalAssetPrive,
      byAccount,
    };
  }, [filteredExpenses]);

  // Export CSV Jurnal (dengan Kode COA)
  const handleExportCsv = () => {
    const header = [
      "Tanggal",
      "Kode COA",
      "Kategori Pengeluaran",
      "Kelompok",
      "Area",
      "Sumber Dana",
      "Nominal (Rp)",
      "Keterangan",
      "Diinput Oleh",
    ];

    const rows = filteredExpenses.map((e) => [
      e.expense_date,
      e.coa_code,
      e.category_label,
      EXPENSE_GROUP_META[e.expense_group]?.shortLabel || e.expense_group,
      e.area.toUpperCase(),
      e.payment_account_label,
      Number(e.amount) || 0,
      e.description,
      e.created_by_name || "Admin",
    ]);

    const csv = [header, ...rows]
      .map((row) =>
        row
          .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Pengeluaran-Kopi-Rahayu-${getTodayWibDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#f8f3ea] px-2.5 py-1 text-xs font-extrabold text-[#b45309] uppercase">
            <Wallet className="h-3.5 w-3.5" />
            Pembukuan Sederhana • Khusus Admin
          </span>
          <h1 className="mt-1 text-xl font-extrabold text-[#1a100c]">
            Catat Pengeluaran &amp; Arus Kas Keluar
          </h1>
          <p className="text-xs text-[#6f4530]">
            Input cepat gaji, kulak greenbean/bahan baku, listrik, sampah, dll.
            Otomatis terpetakan ke Kode COA dan langsung mengurangi Laba Kotor
            di halaman Laporan.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredExpenses.length === 0}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-40"
        >
          <FileSpreadsheet className="h-4 w-4" />
          <span>Export CSV Jurnal (COA)</span>
        </button>
      </div>

      {/* Migration Notice if table public.expenses not created yet */}
      {tableMissing && (
        <div className="rounded-2xl border border-amber-400 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-extrabold">
            <AlertCircle className="h-4 w-4 text-amber-700" />
            <span>
              Tabel <code>public.expenses</code> belum dibuat di Supabase!
            </span>
          </div>
          <p className="mt-1">
            Jalankan file SQL{" "}
            <code className="rounded bg-white px-1.5 py-0.5 font-mono">
              supabase/migration_expenses.sql
            </code>{" "}
            di Supabase SQL Editor (1x saja), lalu refresh halaman ini.
          </p>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-xs font-bold ${
            feedback.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded p-0.5 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Quick Input Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs"
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#efe5d4] pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#261710] text-amber-400">
              {editingId ? (
                <Pencil className="h-4 w-4" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-[#1a100c]">
                {editingId
                  ? "Edit Catatan Pengeluaran"
                  : "Form Input Pengeluaran Cepat"}
              </h2>
              <p className="text-[11px] text-[#6f4530]">
                Pilih kategori sehari-hari — kode akuntansi (COA) otomatis terisi
              </p>
            </div>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-[#e2d1b5] px-3 py-1.5 text-xs font-bold text-[#523222] hover:bg-[#f8f3ea]"
            >
              Batal Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-12">
          {/* 1. Tanggal */}
          <div className="md:col-span-3">
            <label className="mb-1 block font-extrabold text-[#3a2318]">
              1. Tanggal Pengeluaran
            </label>
            <input
              type="date"
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2.5 font-bold text-[#1a100c]"
            />
          </div>

          {/* 2. Kategori */}
          <div className="md:col-span-5">
            <label className="mb-1 block font-extrabold text-[#3a2318]">
              2. Kategori Pengeluaran
            </label>
            <select
              value={categoryKey}
              onChange={(e) => {
                const nextKey = e.target.value;
                setCategoryKey(nextKey);
                if (!editingId) {
                  setArea(getExpenseCategory(nextKey).defaultArea);
                }
              }}
              className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2.5 font-bold text-[#1a100c]"
            >
              <optgroup label="── Beban Operasional (Mengurangi Laba Kotor)">
                {EXPENSE_CATEGORIES.filter((c) => c.group === "opex").map(
                  (c) => (
                    <option key={c.key} value={c.key}>
                      [{c.coaCode}] {c.label}
                    </option>
                  )
                )}
              </optgroup>
              <optgroup label="── Belanja Bahan Baku / Kulak (Arus Kas Bahan)">
                {EXPENSE_CATEGORIES.filter(
                  (c) => c.group === "cogs_purchase"
                ).map((c) => (
                  <option key={c.key} value={c.key}>
                    [{c.coaCode}] {c.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="── Aset & Prive Owner (Non-Beban)">
                {EXPENSE_CATEGORIES.filter(
                  (c) => c.group === "asset_prive"
                ).map((c) => (
                  <option key={c.key} value={c.key}>
                    [{c.coaCode}] {c.label}
                  </option>
                ))}
              </optgroup>
            </select>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[#6f4530]">
              <span
                className={`rounded px-1.5 py-0.5 font-extrabold ${
                  EXPENSE_GROUP_META[selectedCat.group].badgeClass
                }`}
              >
                {EXPENSE_GROUP_META[selectedCat.group].shortLabel} • COA{" "}
                {selectedCat.coaCode}
              </span>
              <span>{selectedCat.helper}</span>
            </div>
          </div>

          {/* 3. Nominal */}
          <div className="md:col-span-4">
            <label className="mb-1 block font-extrabold text-[#3a2318]">
              3. Nominal (Rp)
            </label>
            <input
              type="number"
              required
              min={1}
              step="any"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="Contoh: 150000"
              className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2.5 text-sm font-extrabold text-[#1a100c]"
            />
            {Number(amountStr) > 0 && (
              <div className="mt-1 text-[11px] font-extrabold text-amber-800">
                = {formatRupiah(Number(amountStr))}
              </div>
            )}
          </div>

          {/* 4. Sumber Dana */}
          <div className="md:col-span-6">
            <label className="mb-1.5 block font-extrabold text-[#3a2318]">
              4. Dibayar Dari Sumber Dana (Kas / Rekening)
            </label>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {PAYMENT_ACCOUNTS.map((acc) => {
                const active = paymentAccount === acc.key;
                return (
                  <button
                    key={acc.key}
                    type="button"
                    onClick={() => setPaymentAccount(acc.key)}
                    className={`rounded-xl border px-2.5 py-2 text-center text-[11px] font-extrabold transition ${
                      active
                        ? "border-[#261710] bg-[#261710] text-amber-300 shadow-xs"
                        : "border-[#e2d1b5] bg-[#fdfbf7] text-[#3a2318] hover:bg-[#f8f3ea]"
                    }`}
                  >
                    <div>{acc.shortLabel}</div>
                    <div
                      className={`text-[9px] ${
                        active ? "text-amber-100/80" : "text-[#6f4530]"
                      }`}
                    >
                      COA {acc.coaCode}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Area */}
          <div className="md:col-span-6">
            <label className="mb-1.5 block font-extrabold text-[#3a2318]">
              5. Area Operasional
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "general", label: "Umum / Bersama", icon: Layers },
                  { id: "bar", label: "Bar (Kedai)", icon: Coffee },
                  { id: "roastery", label: "Roastery", icon: Flame },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = area === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setArea(opt.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-[11px] font-extrabold transition ${
                      active
                        ? opt.id === "bar"
                          ? "border-amber-600 bg-amber-600 text-white"
                          : opt.id === "roastery"
                            ? "border-orange-700 bg-orange-700 text-white"
                            : "border-[#261710] bg-[#261710] text-white"
                        : "border-[#e2d1b5] bg-[#fdfbf7] text-[#3a2318] hover:bg-[#f8f3ea]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. Keterangan + Submit */}
          <div className="md:col-span-9">
            <label className="mb-1 block font-extrabold text-[#3a2318]">
              6. Keterangan Singkat
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Misal: Kulak Greenbean Nusantara 10kg / Gaji Barista (Budi Santoso) / Iuran Sampah RT"
              className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2.5 font-semibold text-[#1a100c]"
            />
          </div>

          <div className="flex items-end md:col-span-3">
            <button
              type="submit"
              disabled={isSubmitting || tableMissing}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#261710] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#3a2318] disabled:opacity-40"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              )}
              <span>
                {editingId ? "Simpan Perubahan" : "Simpan Pengeluaran"}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold text-[#6f4530] uppercase">
            Total Pengeluaran ({summary.count} Catatan)
          </div>
          <div className="mt-1 text-xl font-extrabold text-[#1a100c]">
            {formatRupiah(summary.totalAll)}
          </div>
          <div className="mt-1 text-[10px] text-[#6f4530]">
            Seluruh arus kas keluar sesuai filter
          </div>
        </div>

        <div className="rounded-2xl border border-red-200 bg-red-50/60 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-red-900 uppercase">
            Beban Operasional (OPEX)
          </div>
          <div className="mt-1 text-xl font-extrabold text-red-700">
            {formatRupiah(summary.totalOpex)}
          </div>
          <div className="mt-1 text-[10px] text-red-800">
            Pengurang Laba Kotor → Laba Bersih
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-amber-900 uppercase">
            Belanja Bahan / Kulak
          </div>
          <div className="mt-1 text-xl font-extrabold text-amber-900">
            {formatRupiah(summary.totalCogs)}
          </div>
          <div className="mt-1 text-[10px] text-amber-800">
            Greenbean, Susu, Sirup, Snack, Cup
          </div>
        </div>

        <div className="rounded-2xl border border-purple-200 bg-purple-50/60 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-purple-900 uppercase">
            Aset &amp; Prive Owner
          </div>
          <div className="mt-1 text-xl font-extrabold text-purple-900">
            {formatRupiah(summary.totalAssetPrive)}
          </div>
          <div className="mt-1 text-[10px] text-purple-800">
            Peralatan (126) &amp; Prive (302)
          </div>
        </div>
      </div>

      {/* Breakdown per Sumber Dana */}
      <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[#e2d1b5] bg-[#fdfbf7] p-3.5 sm:grid-cols-4">
        {PAYMENT_ACCOUNTS.map((acc) => (
          <div
            key={acc.key}
            className="flex items-center gap-2.5 rounded-xl border border-[#e2d1b5] bg-white px-3 py-2"
          >
            <Building2 className="h-4 w-4 shrink-0 text-[#b45309]" />
            <div className="min-w-0">
              <div className="truncate text-[10px] font-bold text-[#6f4530]">
                {acc.shortLabel} ({acc.coaCode})
              </div>
              <div className="text-xs font-extrabold text-[#1a100c]">
                {formatRupiah(summary.byAccount[acc.key] || 0)}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters + History Table */}
      <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
        <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6f4530]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari keterangan, kategori, atau kode COA..."
              className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] py-2 pr-3 pl-9 text-xs font-medium"
            />
          </div>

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
            className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-bold"
          >
            <option value="today">Hari Ini</option>
            <option value="7days">7 Hari Terakhir</option>
            <option value="month">Bulan Ini</option>
            <option value="all">Semua Waktu</option>
            <option value="custom">Rentang Custom</option>
          </select>

          <select
            value={groupFilter}
            onChange={(e) =>
              setGroupFilter(e.target.value as "all" | ExpenseGroup)
            }
            className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-bold"
          >
            <option value="all">Semua Kelompok</option>
            <option value="opex">Beban Operasional (OPEX)</option>
            <option value="cogs_purchase">Belanja Bahan / Kulak</option>
            <option value="asset_prive">Aset &amp; Prive</option>
          </select>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-bold"
          >
            <option value="all">Semua Sumber Dana</option>
            {PAYMENT_ACCOUNTS.map((acc) => (
              <option key={acc.key} value={acc.key}>
                {acc.label}
              </option>
            ))}
          </select>

          <select
            value={areaFilter}
            onChange={(e) =>
              setAreaFilter(e.target.value as "all" | ExpenseArea)
            }
            className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-bold"
          >
            <option value="all">Semua Area</option>
            <option value="general">Umum / Bersama</option>
            <option value="bar">Bar (Kedai)</option>
            <option value="roastery">Roastery</option>
          </select>
        </div>

        {datePreset === "custom" && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-[#6f4530]">Dari:</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-[#e2d1b5] px-2.5 py-1.5 font-semibold"
            />
            <span className="font-bold text-[#6f4530]">Sampai:</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-[#e2d1b5] px-2.5 py-1.5 font-semibold"
            />
          </div>
        )}

        {filteredExpenses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#e2d1b5] py-10 text-center text-xs text-[#6f4530]">
            Belum ada catatan pengeluaran untuk filter periode ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2d1b5] text-[10px] font-extrabold text-[#6f4530] uppercase">
                  <th className="py-2.5 pr-3">Tanggal</th>
                  <th className="py-2.5 pr-3">Kategori &amp; COA</th>
                  <th className="py-2.5 pr-3">Keterangan</th>
                  <th className="py-2.5 pr-3">Sumber Dana</th>
                  <th className="py-2.5 pr-3">Area</th>
                  <th className="py-2.5 pr-3 text-right">Nominal</th>
                  <th className="py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe5d4]">
                {filteredExpenses.map((exp) => {
                  const grp = EXPENSE_GROUP_META[exp.expense_group];
                  return (
                    <tr key={exp.id} className="hover:bg-[#fdfbf7]">
                      <td className="py-2.5 pr-3 font-mono font-bold whitespace-nowrap text-[#3a2318]">
                        {exp.expense_date}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-extrabold text-[#1a100c]">
                          {exp.category_label}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                              grp?.badgeClass || "bg-stone-100 text-stone-700"
                            }`}
                          >
                            {grp?.shortLabel || exp.expense_group}
                          </span>
                          <span className="font-mono text-[10px] text-[#6f4530]">
                            COA {exp.coa_code}
                          </span>
                        </div>
                      </td>
                      <td className="max-w-xs py-2.5 pr-3 font-medium text-[#3a2318]">
                        <div>{exp.description}</div>
                        {exp.created_by_name && (
                          <div className="text-[10px] text-[#6f4530]">
                            oleh {exp.created_by_name}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-bold whitespace-nowrap text-[#3a2318]">
                        {exp.payment_account_label}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded bg-[#f8f3ea] px-2 py-0.5 text-[10px] font-extrabold text-[#523222] uppercase">
                          {exp.area}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-extrabold whitespace-nowrap text-red-700">
                        {formatRupiah(Number(exp.amount) || 0)}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(exp)}
                            title="Edit"
                            className="rounded-lg border border-[#e2d1b5] p-1.5 text-[#523222] hover:bg-[#f8f3ea]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingExpense(exp)}
                            title="Hapus"
                            className="rounded-lg border border-red-200 bg-red-50 p-1.5 text-red-700 hover:bg-red-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Delete Modal */}
      {deletingExpense && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setDeletingExpense(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-red-200 bg-[#fffdf8] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold text-[#1a100c]">
              Hapus Catatan Pengeluaran?
            </h3>
            <p className="mt-1 text-xs text-[#6f4530]">
              Catatan berikut akan dihapus permanen dari pembukuan:
            </p>
            <div className="mt-3 rounded-xl border border-[#e2d1b5] bg-amber-50/60 p-3 text-xs">
              <div className="font-extrabold text-[#1a100c]">
                {deletingExpense.category_label}
              </div>
              <div className="text-[#523222]">{deletingExpense.description}</div>
              <div className="mt-1 font-extrabold text-red-700">
                {formatRupiah(Number(deletingExpense.amount) || 0)} •{" "}
                {deletingExpense.expense_date}
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingExpense(null)}
                className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2 text-xs font-bold text-[#3a2318]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
