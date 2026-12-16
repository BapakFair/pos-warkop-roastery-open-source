"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/lib/utils";
import type { UserActivityLog } from "@/types/database";
import {
  ShieldAlert,
  Search,
  Monitor,
  Smartphone,
  Tablet,
  Globe,
  Clock,
  User as UserIcon,
  FileSpreadsheet,
  Eye,
  X,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Copy,
  Check,
  RefreshCw,
  LogIn,
  ShoppingCart,
  Package,
  Flame,
} from "lucide-react";

interface ActivityLogsClientProps {
  logs: UserActivityLog[];
  tableMissing?: boolean;
  currentIp: string;
  currentDevice: string;
}

const MIGRATION_SQL = `CREATE TABLE IF NOT EXISTS public.user_activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    user_email TEXT,
    user_name TEXT NOT NULL DEFAULT 'Staff Kopi Rahayu',
    user_role TEXT NOT NULL DEFAULT 'kasir',
    area TEXT NOT NULL DEFAULT 'system',
    action_type TEXT NOT NULL,
    action_label TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    device_info TEXT,
    user_agent TEXT,
    status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failed', 'warning')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.user_activity_logs(created_at DESC);
ALTER TABLE public.user_activity_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Activity logs readable by authenticated" ON public.user_activity_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Activity logs insertable by all" ON public.user_activity_logs FOR INSERT TO authenticated, anon WITH CHECK (true);
GRANT ALL ON TABLE public.user_activity_logs TO postgres, anon, authenticated, service_role, supabase_auth_admin;`;

export function ActivityLogsClient({
  logs,
  tableMissing = false,
  currentIp,
  currentDevice,
}: ActivityLogsClientProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [areaFilter, setAreaFilter] = useState<string>("all");
  const [userFilter, setUserFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedLog, setSelectedLog] = useState<UserActivityLog | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const uniqueUsers = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((l) => {
      if (l.user_name) set.add(l.user_name);
    });
    return Array.from(set);
  }, [logs]);

  const matchCategory = (actionType: string, cat: string) => {
    if (cat === "all") return true;
    if (cat === "auth")
      return (
        actionType.startsWith("AUTH_") || actionType === "ROLE_SWITCH"
      );
    if (cat === "pos")
      return actionType === "POS_CHECKOUT" || actionType === "POS_VOID";
    if (cat === "catalog")
      return (
        actionType.startsWith("ITEM_") ||
        actionType.startsWith("CATEGORY_") ||
        actionType === "BOM_UPDATE" ||
        actionType === "UNITS_TIERS_UPDATE"
      );
    if (cat === "stock")
      return (
        actionType === "STOCK_RESTOCK" ||
        actionType === "STOCK_OUT" ||
        actionType === "STOCK_OPNAME"
      );
    if (cat === "roasting")
      return (
        actionType === "ROASTING_BATCH" || actionType === "STOCK_TRANSFER"
      );
    return true;
  };

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (!matchCategory(log.action_type, categoryFilter)) return false;
      if (areaFilter !== "all" && log.area !== areaFilter) return false;
      if (userFilter !== "all" && log.user_name !== userFilter) return false;
      if (statusFilter !== "all" && log.status !== statusFilter) return false;

      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        const matchLabel = (log.action_label || "").toLowerCase().includes(q);
        const matchUser = (log.user_name || "").toLowerCase().includes(q);
        const matchEmail = (log.user_email || "").toLowerCase().includes(q);
        const matchIp = (log.ip_address || "").toLowerCase().includes(q);
        const matchDevice = (log.device_info || "").toLowerCase().includes(q);
        const matchEntity = (log.entity_id || "").toLowerCase().includes(q);
        if (
          !matchLabel &&
          !matchUser &&
          !matchEmail &&
          !matchIp &&
          !matchDevice &&
          !matchEntity
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    logs,
    categoryFilter,
    areaFilter,
    userFilter,
    statusFilter,
    searchQuery,
  ]);

  // Summary metrics
  const stats = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();

    let todayCount = 0;
    let authCount = 0;
    let posCount = 0;
    let stockCatalogCount = 0;
    const ips = new Set<string>();

    for (const l of logs) {
      if (new Date(l.created_at).getTime() >= todayMs) todayCount++;
      if (l.action_type.startsWith("AUTH_") || l.action_type === "ROLE_SWITCH")
        authCount++;
      else if (l.action_type === "POS_CHECKOUT") posCount++;
      else stockCatalogCount++;

      if (l.ip_address) ips.add(l.ip_address);
    }

    return {
      total: logs.length,
      todayCount,
      authCount,
      posCount,
      stockCatalogCount,
      uniqueIps: ips.size || 1,
    };
  }, [logs]);

  const getDeviceIcon = (deviceInfo: string | null) => {
    const d = (deviceInfo || "").toLowerCase();
    if (d.includes("smartphone") || d.includes("mobile") || d.includes("iphone") || d.includes("android")) {
      return <Smartphone className="h-3.5 w-3.5 text-amber-700" />;
    }
    if (d.includes("tablet") || d.includes("ipad")) {
      return <Tablet className="h-3.5 w-3.5 text-orange-700" />;
    }
    return <Monitor className="h-3.5 w-3.5 text-[#523222]" />;
  };

  const getActionBadgeStyle = (actionType: string) => {
    if (actionType === "AUTH_LOGIN") return "bg-emerald-100 text-emerald-900";
    if (actionType === "AUTH_LOGOUT") return "bg-stone-200 text-stone-800";
    if (actionType === "AUTH_LOGIN_FAILED") return "bg-red-100 text-red-900";
    if (actionType === "POS_CHECKOUT") return "bg-amber-100 text-amber-900";
    if (actionType.startsWith("ITEM_") || actionType.startsWith("CATEGORY_"))
      return "bg-blue-100 text-blue-900";
    if (actionType.startsWith("STOCK_")) return "bg-purple-100 text-purple-900";
    if (actionType === "ROASTING_BATCH") return "bg-orange-100 text-orange-900";
    return "bg-[#efe5d4] text-[#3a2318]";
  };

  const formatExactTimestamp = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return formatDateTime(iso);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Timestamp",
      "User_Name",
      "User_Email",
      "Role",
      "Area",
      "Action_Type",
      "Action_Label",
      "Status",
      "IP_Address",
      "Device_Info",
      "Entity_ID",
      "Details_JSON",
    ];

    const rows = filteredLogs.map((l) =>
      [
        `"${formatExactTimestamp(l.created_at)}"`,
        `"${(l.user_name || "").replace(/"/g, '""')}"`,
        `"${(l.user_email || "-").replace(/"/g, '""')}"`,
        l.user_role.toUpperCase(),
        l.area.toUpperCase(),
        l.action_type,
        `"${(l.action_label || "").replace(/"/g, '""')}"`,
        l.status.toUpperCase(),
        `"${l.ip_address || "-"}"`,
        `"${(l.device_info || "-").replace(/"/g, '""')}"`,
        `"${l.entity_id || "-"}"`,
        `"${JSON.stringify(l.details || {}).replace(/"/g, '""')}"`,
      ].join(",")
    );

    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Audit-Log-Kopi-Rahayu-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyMigrationSql = () => {
    navigator.clipboard.writeText(MIGRATION_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#261710] px-2.5 py-1 text-xs font-extrabold text-amber-300 uppercase">
              <ShieldAlert className="h-3.5 w-3.5" />
              User Activity &amp; Security Audit Trail
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2d1b5] bg-[#f8f3ea] px-2.5 py-1 font-mono text-[11px] font-bold text-[#3a2318]">
              <Globe className="h-3 w-3 text-[#b45309]" />
              Sesi Anda: {currentIp} &bull; {currentDevice}
            </span>
          </div>
          <h1 className="mt-1.5 text-xl font-extrabold text-[#1a100c]">
            Log Aktivitas User, Login, Timestamp, Device, &amp; IP Address
          </h1>
          <p className="text-xs text-[#6f4530]">
            Rekam jejak otomatis seluruh aktivitas login, transaksi kasir POS,
            perubahan katalog/menu, mutasi stok, opname, dan produksi sangrai.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] px-3.5 py-2.5 text-xs font-bold text-[#3a2318] transition hover:bg-[#efe5d4]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh Log</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Export Audit CSV / Excel</span>
          </button>
        </div>
      </div>

      {/* Notice if user_activity_logs table hasn't been created in Supabase yet */}
      {tableMissing && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div className="font-extrabold">
                Tabel `public.user_activity_logs` Belum Dijalankan di Supabase
              </div>
              <p className="mt-0.5 text-[11px] text-amber-800">
                Saat ini menampilkan gabungan histori aktivitas dari Transaksi,
                Kartu Stok, dan Roasting Batch. Untuk mengaktifkan penyimpanan
                IP Address &amp; Device Login secara permanen, salin dan
                jalankan SQL singkat ini di Supabase SQL Editor:
              </p>
            </div>
            <button
              type="button"
              onClick={copyMigrationSql}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#261710] px-3.5 py-2 text-xs font-bold text-white"
            >
              {copiedSql ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>SQL Disalin!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Salin SQL Tabel Log</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#6f4530] uppercase">
              Total Aktivitas Tercatat
            </span>
            <Clock className="h-4 w-4 text-[#b45309]" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#1a100c]">
            {stats.total} Log
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-emerald-700">
            {stats.todayCount} aktivitas hari ini
          </div>
        </div>

        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#6f4530] uppercase">
              Login &amp; Sesi Keamanan
            </span>
            <LogIn className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#1a100c]">
            {stats.authCount} Sesi
          </div>
          <div className="mt-0.5 text-[11px] text-[#6f4530]">
            {stats.uniqueIps} IP Address terdeteksi
          </div>
        </div>

        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#6f4530] uppercase">
              Aktivitas Transaksi POS
            </span>
            <ShoppingCart className="h-4 w-4 text-amber-700" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#1a100c]">
            {stats.posCount} Checkout
          </div>
          <div className="mt-0.5 text-[11px] text-[#6f4530]">
            POS Bar &amp; POS Roastery
          </div>
        </div>

        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#6f4530] uppercase">
              CRUD Katalog, Stok, &amp; Produksi
            </span>
            <Package className="h-4 w-4 text-orange-700" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#1a100c]">
            {stats.stockCatalogCount} Perubahan
          </div>
          <div className="mt-0.5 text-[11px] text-[#6f4530]">
            Menu, Restock, Opname, &amp; Roasting
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6f4530]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari User, Email, IP Address, Device, Struk, atau Item..."
            className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] py-2 pr-3 pl-10 text-xs font-medium text-[#1a100c]"
          />
        </div>

        <div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#3a2318]"
          >
            <option value="all">Semua Kategori Aktivitas</option>
            <option value="auth">Login, Logout, &amp; Role</option>
            <option value="pos">Transaksi Kasir POS</option>
            <option value="catalog">CRUD Katalog, Menu, &amp; BOM</option>
            <option value="stock">Tambah Stok &amp; Opname</option>
            <option value="roasting">Roasting Batch &amp; Transfer</option>
          </select>
        </div>

        <div>
          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#3a2318]"
          >
            <option value="all">Semua Area</option>
            <option value="bar">BAR (Kedai)</option>
            <option value="roastery">ROASTERY</option>
            <option value="system">SYSTEM / AUTH</option>
          </select>
        </div>

        <div>
          <select
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#3a2318]"
          >
            <option value="all">Semua User / Staff</option>
            {uniqueUsers.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>

        <div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#3a2318]"
          >
            <option value="all">Semua Status</option>
            <option value="success">Berhasil (Success)</option>
            <option value="warning">Peringatan (Warning)</option>
            <option value="failed">Gagal (Failed)</option>
          </select>
        </div>
      </div>

      {/* Mobile Card View (< md) */}
      <div className="space-y-3 md:hidden">
        {filteredLogs.length === 0 ? (
          <div className="rounded-2xl border border-[#e2d1b5] bg-white p-8 text-center text-xs text-[#6f4530]">
            Belum ada log aktivitas yang cocok dengan filter ini.
          </div>
        ) : (
          filteredLogs.map((log) => (
            <div
              key={log.id}
              className="rounded-2xl border border-[#e2d1b5] bg-white p-4 text-xs shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                      log.area === "bar"
                        ? "bg-amber-100 text-amber-900"
                        : log.area === "roastery"
                          ? "bg-orange-100 text-orange-900"
                          : "bg-stone-200 text-stone-800"
                    }`}
                  >
                    {log.area}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${getActionBadgeStyle(
                      log.action_type
                    )}`}
                  >
                    {log.action_type}
                  </span>
                </div>

                {log.status === "success" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" /> OK
                  </span>
                ) : log.status === "warning" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                    <AlertTriangle className="h-3 w-3" /> WARN
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                    <XCircle className="h-3 w-3" /> FAIL
                  </span>
                )}
              </div>

              <div className="mt-2 font-extrabold text-[#1a100c]">
                {log.action_label}
              </div>

              <div className="mt-1 flex items-center justify-between text-[11px] text-[#6f4530]">
                <span className="flex items-center gap-1 font-bold text-[#3a2318]">
                  <UserIcon className="h-3 w-3 text-[#b45309]" />
                  {log.user_name} ({log.user_role.toUpperCase()})
                </span>
                <span className="font-mono text-[10px]">
                  {formatExactTimestamp(log.created_at)}
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#efe5d4] pt-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#e2d1b5] bg-[#fdfbf7] px-2 py-0.5 font-mono text-[10px] font-bold text-[#1a100c]">
                    <Globe className="h-3 w-3 text-[#6f4530]" />
                    {log.ip_address || "127.0.0.1"}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#f8f3ea] px-2 py-0.5 text-[10px] font-semibold text-[#3a2318]">
                    {getDeviceIcon(log.device_info)}
                    <span>{log.device_info || "Desktop"}</span>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedLog(log)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] px-3 py-1.5 text-[11px] font-bold text-[#3a2318]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Detail</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Tablet & Desktop Activity Logs Table (>= md) */}
      <div className="hidden overflow-hidden rounded-2xl border border-[#e2d1b5] bg-white shadow-xs md:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#e2d1b5] bg-[#f8f3ea] text-[11px] font-bold text-[#523222] uppercase">
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-3 py-3">User &amp; Role</th>
                <th className="px-3 py-3">Area &amp; Tipe Aksi</th>
                <th className="px-3 py-3">Deskripsi Aktivitas</th>
                <th className="px-3 py-3">Device / Perangkat</th>
                <th className="px-3 py-3">IP Address</th>
                <th className="px-3 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efe5d4]">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-[#6f4530]"
                  >
                    Belum ada log aktivitas yang cocok dengan filter ini.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#fdfbf7]">
                    {/* Timestamp */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-[11px] font-bold text-[#1a100c]">
                        {formatExactTimestamp(log.created_at)}
                      </div>
                    </td>

                    {/* User & Role */}
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5 font-bold text-[#1a100c]">
                        <UserIcon className="h-3.5 w-3.5 text-[#b45309]" />
                        <span>{log.user_name}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#6f4530]">
                        <span className="rounded bg-[#efe5d4] px-1.5 py-0.2 font-bold text-[#3a2318] uppercase">
                          {log.user_role}
                        </span>
                        {log.user_email && (
                          <span className="truncate">{log.user_email}</span>
                        )}
                      </div>
                    </td>

                    {/* Area & Action Type */}
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            log.area === "bar"
                              ? "bg-amber-100 text-amber-900"
                              : log.area === "roastery"
                                ? "bg-orange-100 text-orange-900"
                                : "bg-stone-200 text-stone-800"
                          }`}
                        >
                          {log.area}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${getActionBadgeStyle(
                            log.action_type
                          )}`}
                        >
                          {log.action_type}
                        </span>
                      </div>
                    </td>

                    {/* Action Label */}
                    <td className="px-3 py-3 font-semibold text-[#1a100c]">
                      <div>{log.action_label}</div>
                      {log.entity_id && (
                        <div className="font-mono text-[10px] text-[#6f4530]">
                          Ref: {log.entity_id}
                        </div>
                      )}
                    </td>

                    {/* Device Info */}
                    <td className="px-3 py-3">
                      <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#f8f3ea] px-2.5 py-1 text-[11px] font-semibold text-[#3a2318]">
                        {getDeviceIcon(log.device_info)}
                        <span>{log.device_info || "Desktop • Web Browser"}</span>
                      </div>
                    </td>

                    {/* IP Address */}
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#e2d1b5] bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#1a100c]">
                        <Globe className="h-3 w-3 text-[#6f4530]" />
                        {log.ip_address || "127.0.0.1"}
                      </span>
                    </td>

                    {/* Status */}
                    <td className="px-3 py-3 text-center">
                      {log.status === "success" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" /> OK
                        </span>
                      ) : log.status === "warning" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          <AlertTriangle className="h-3 w-3" /> WARN
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                          <XCircle className="h-3 w-3" /> FAIL
                        </span>
                      )}
                    </td>

                    {/* Detail Button */}
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#3a2318] transition hover:bg-[#f8f3ea]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Detail</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Detail Log Aktivitas */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <span className="rounded bg-[#261710] px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                  {selectedLog.action_type}
                </span>
                <h3 className="mt-1 text-base font-extrabold text-[#1a100c]">
                  Detail Audit Aktivitas User
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-[#e2d1b5] bg-white p-3.5">
                <div className="font-extrabold text-[#1a100c]">
                  {selectedLog.action_label}
                </div>
                <div className="mt-1 font-mono text-[11px] text-[#6f4530]">
                  Waktu: {formatExactTimestamp(selectedLog.created_at)}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[#e2d1b5] bg-white p-3">
                  <div className="text-[10px] font-bold text-[#6f4530] uppercase">
                    Pelaku / User
                  </div>
                  <div className="mt-0.5 font-extrabold text-[#1a100c]">
                    {selectedLog.user_name}
                  </div>
                  <div className="text-[11px] text-[#6f4530]">
                    {selectedLog.user_email || "-"} ({selectedLog.user_role.toUpperCase()})
                  </div>
                </div>

                <div className="rounded-xl border border-[#e2d1b5] bg-white p-3">
                  <div className="text-[10px] font-bold text-[#6f4530] uppercase">
                    IP Address &amp; Area
                  </div>
                  <div className="mt-0.5 font-mono font-extrabold text-[#1a100c]">
                    {selectedLog.ip_address || "127.0.0.1"}
                  </div>
                  <div className="text-[11px] font-bold text-[#b45309] uppercase">
                    Area: {selectedLog.area}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#e2d1b5] bg-white p-3">
                <div className="text-[10px] font-bold text-[#6f4530] uppercase">
                  Perangkat (Device, OS, &amp; Browser)
                </div>
                <div className="mt-0.5 font-bold text-[#1a100c]">
                  {selectedLog.device_info || "Desktop • Web Browser"}
                </div>
                {selectedLog.user_agent && (
                  <div className="mt-1 break-all font-mono text-[10px] text-[#6f4530]">
                    UA: {selectedLog.user_agent}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#e2d1b5] bg-[#1a100c] p-3.5 text-[#fdfbf7]">
                <div className="mb-1.5 text-[10px] font-bold tracking-wider text-amber-400 uppercase">
                  Payload / Detail Data Aktivitas (JSON)
                </div>
                <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-[#e2d1b5]">
                  {JSON.stringify(selectedLog.details || {}, null, 2)}
                </pre>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="rounded-xl bg-[#261710] px-5 py-2 font-bold text-white"
                >
                  Tutup Detail
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
