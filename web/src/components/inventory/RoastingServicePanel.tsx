"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  formatRupiah,
  formatNumber,
} from "@/lib/utils";
import { parseRoastingBatchMeta } from "@/lib/roasting-service";
import { recordRoastingBatchAction } from "@/app/(app)/inventory/actions";
import type {
  Item,
  PaymentMethodType,
  Profile,
  RoastingBatch,
} from "@/types/database";
import {
  Flame,
  UserCheck,
  Scale,
  Droplets,
  Gauge,
  Thermometer,
  Clock,
  Wallet,
  FileSpreadsheet,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Award,
  Sparkles,
} from "lucide-react";

interface RoastingServicePanelProps {
  profile: Profile;
  items: Item[];
  roastingBatches: RoastingBatch[];
  onSuccessFeedback?: (msg: string) => void;
}

export function RoastingServicePanel({
  profile,
  items,
  roastingBatches,
  onSuccessFeedback,
}: RoastingServicePanelProps) {
  const router = useRouter();

  // Form State
  const [serviceType, setServiceType] = useState<
    "jasa_roasting" | "internal_production"
  >("jasa_roasting");
  const [roasterName, setRoasterName] = useState<string>(
    profile.full_name || "Master Roaster"
  );
  const [customerName, setCustomerName] = useState<string>("");
  const [batchCount, setBatchCount] = useState<string>("1");
  const [serviceFeePerBatch, setServiceFeePerBatch] = useState<string>("50000");
  const [roasterFeePerBatch, setRoasterFeePerBatch] = useState<string>("10000");

  // Green Bean & Technical Specs
  const [greenBeanId, setGreenBeanId] = useState<string>("");
  const [greenBeanCustomName, setGreenBeanCustomName] = useState<string>("");
  const [roastedBeanId, setRoastedBeanId] = useState<string>("");
  const [densityGL, setDensityGL] = useState<string>("685");
  const [moisturePct, setMoisturePct] = useState<string>("11.5");
  const [greenWeightGram, setGreenWeightGram] = useState<string>("1000");
  const [roastedWeightGram, setRoastedWeightGram] = useState<string>("835");
  const [roastLevel, setRoastLevel] = useState<string>("Medium");
  const [chargeTempC, setChargeTempC] = useState<string>("195");
  const [dropTempC, setDropTempC] = useState<string>("206");
  const [firstCrackTime, setFirstCrackTime] = useState<string>("08:15");
  const [roastDuration, setRoastDuration] = useState<string>("10:30");
  const [recordToPos, setRecordToPos] = useState<boolean>(true);
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethodType>("cash");
  const [notes, setNotes] = useState<string>("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localFeedback, setLocalFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Filters for Table
  const [filterRoaster, setFilterRoaster] = useState<string>("all");
  const [filterServiceType, setFilterServiceType] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const greenBeans = useMemo(
    () =>
      items.filter(
        (i) =>
          i.area === "roastery" &&
          (i.item_type === "raw_material" ||
            i.name.toLowerCase().includes("green"))
      ),
    [items]
  );

  const roastedBeans = useMemo(
    () =>
      items.filter(
        (i) =>
          i.area === "roastery" &&
          (i.item_type === "both" ||
            i.item_type === "menu_product" ||
            i.name.toLowerCase().includes("roasted"))
      ),
    [items]
  );

  // Enrich all batches with parsed technical metadata
  const enrichedBatches = useMemo(() => {
    return roastingBatches.map((b) => ({
      batch: b,
      meta: parseRoastingBatchMeta(b),
    }));
  }, [roastingBatches]);

  // Unique roaster names for quick chips & filter
  const knownRoasters = useMemo(() => {
    const set = new Set<string>();
    if (profile.full_name) set.add(profile.full_name);
    for (const item of enrichedBatches) {
      if (item.meta.roaster_name) {
        set.add(item.meta.roaster_name);
      }
    }
    return Array.from(set);
  }, [enrichedBatches, profile.full_name]);

  // Summary per Roaster (Who roasted how many times, total weight, total fee Rp 10.000/batch)
  const roasterLeaderboard = useMemo(() => {
    const map = new Map<
      string,
      {
        roaster_name: string;
        sessions_count: number;
        total_batches: number;
        jasa_batches: number;
        internal_batches: number;
        total_green_gram: number;
        total_roasted_gram: number;
        total_roaster_fee: number;
        total_service_revenue: number;
        last_roasted_at: string;
        bean_types: Set<string>;
      }
    >();

    for (const { batch, meta } of enrichedBatches) {
      const name = meta.roaster_name || "Master Roaster";
      const existing = map.get(name) || {
        roaster_name: name,
        sessions_count: 0,
        total_batches: 0,
        jasa_batches: 0,
        internal_batches: 0,
        total_green_gram: 0,
        total_roasted_gram: 0,
        total_roaster_fee: 0,
        total_service_revenue: 0,
        last_roasted_at: batch.created_at,
        bean_types: new Set<string>(),
      };

      existing.sessions_count += 1;
      existing.total_batches += meta.batch_count;
      if (meta.service_type === "jasa_roasting") {
        existing.jasa_batches += meta.batch_count;
        existing.total_service_revenue += meta.total_service_fee;
      } else {
        existing.internal_batches += meta.batch_count;
      }
      existing.total_green_gram += Number(batch.green_weight_gram) || 0;
      existing.total_roasted_gram += Number(batch.roasted_weight_gram) || 0;
      existing.total_roaster_fee += meta.total_roaster_fee;

      if (
        new Date(batch.created_at).getTime() >
        new Date(existing.last_roasted_at).getTime()
      ) {
        existing.last_roasted_at = batch.created_at;
      }

      if (meta.green_bean_name) {
        existing.bean_types.add(meta.green_bean_name);
      }

      map.set(name, existing);
    }

    return Array.from(map.values()).sort(
      (a, b) => b.total_batches - a.total_batches
    );
  }, [enrichedBatches]);

  // Filtered batch history
  const filteredBatches = useMemo(() => {
    return enrichedBatches.filter(({ batch, meta }) => {
      if (filterRoaster !== "all" && meta.roaster_name !== filterRoaster) {
        return false;
      }
      if (
        filterServiceType !== "all" &&
        meta.service_type !== filterServiceType
      ) {
        return false;
      }
      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        const matchCode = batch.batch_code.toLowerCase().includes(q);
        const matchRoaster = meta.roaster_name.toLowerCase().includes(q);
        const matchBean = meta.green_bean_name.toLowerCase().includes(q);
        const matchCust = meta.customer_name.toLowerCase().includes(q);
        if (!matchCode && !matchRoaster && !matchBean && !matchCust) {
          return false;
        }
      }
      return true;
    });
  }, [enrichedBatches, filterRoaster, filterServiceType, searchQuery]);

  // Live calculations in form
  const computedWeightLossPct = useMemo(() => {
    const g = Number(greenWeightGram) || 0;
    const r = Number(roastedWeightGram) || 0;
    if (g <= 0 || r <= 0 || r > g) return 0;
    return Number((((g - r) / g) * 100).toFixed(2));
  }, [greenWeightGram, roastedWeightGram]);

  const batchCountNum = Math.max(1, Number(batchCount) || 1);
  const serviceFeeNum =
    serviceType === "jasa_roasting" ? Number(serviceFeePerBatch) || 50000 : 0;
  const roasterFeeNum = Number(roasterFeePerBatch) || 10000;
  const totalServiceFeeNum = batchCountNum * serviceFeeNum;
  const totalRoasterFeeNum = batchCountNum * roasterFeeNum;

  // Overall Totals across filtered logs
  const overallTotals = useMemo(() => {
    return filteredBatches.reduce(
      (acc, { batch, meta }) => {
        acc.totalBatches += meta.batch_count;
        acc.totalServiceRevenue += meta.total_service_fee;
        acc.totalRoasterFee += meta.total_roaster_fee;
        acc.totalGreenGram += Number(batch.green_weight_gram) || 0;
        acc.totalRoastedGram += Number(batch.roasted_weight_gram) || 0;
        return acc;
      },
      {
        totalBatches: 0,
        totalServiceRevenue: 0,
        totalRoasterFee: 0,
        totalGreenGram: 0,
        totalRoastedGram: 0,
      }
    );
  }, [filteredBatches]);

  const formatTimestampDetail = (iso: string) => {
    try {
      return new Date(iso).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalFeedback(null);

    if (!roasterName.trim()) {
      setLocalFeedback({
        type: "error",
        text: "Nama Roaster wajib diisi.",
      });
      return;
    }

    if (
      serviceType === "internal_production" &&
      (!greenBeanId || !roastedBeanId)
    ) {
      setLocalFeedback({
        type: "error",
        text: "Untuk Produksi Internal, pilih Green Bean dan Roasted Bean dari stok.",
      });
      return;
    }

    setIsSubmitting(true);
    const res = await recordRoastingBatchAction({
      service_type: serviceType,
      roaster_name: roasterName,
      customer_name:
        serviceType === "jasa_roasting"
          ? customerName.trim() || "Pelanggan Jasa Roasting"
          : "Internal Roastery",
      green_bean_id: greenBeanId || null,
      green_bean_custom_name: greenBeanCustomName,
      density_g_l: densityGL !== "" ? Number(densityGL) : null,
      moisture_pct: moisturePct !== "" ? Number(moisturePct) : null,
      green_weight_gram: Number(greenWeightGram),
      roasted_bean_id: roastedBeanId || null,
      roasted_weight_gram: Number(roastedWeightGram),
      roast_level: roastLevel,
      charge_temp_c: chargeTempC !== "" ? Number(chargeTempC) : null,
      drop_temp_c: dropTempC !== "" ? Number(dropTempC) : null,
      first_crack_time: firstCrackTime,
      roast_duration: roastDuration,
      batch_count: batchCountNum,
      service_fee_per_batch: serviceFeeNum,
      roaster_fee_per_batch: roasterFeeNum,
      record_to_pos_income: recordToPos,
      payment_method: paymentMethod,
      notes,
    });

    setIsSubmitting(false);
    if (res.success) {
      setLocalFeedback({ type: "success", text: res.message });
      onSuccessFeedback?.(res.message);
      setNotes("");
      router.refresh();
    } else {
      setLocalFeedback({ type: "error", text: res.message });
    }
  };

  // Export CSV Rekap Jasa Roasting & Fee Roaster
  const handleExportRoastingCsv = () => {
    const headers = [
      "Timestamp",
      "Kode_Batch",
      "Tipe_Layanan",
      "Nama_Roaster",
      "Pelanggan",
      "Jenis_Green_Bean",
      "Density_g_L",
      "Kadar_Air_Pct",
      "Berat_Green_Bean_Gr",
      "Berat_Roasted_Bean_Gr",
      "Susut_Weight_Loss_Pct",
      "Roast_Level",
      "Charge_Temp_C",
      "Drop_Temp_C",
      "First_Crack",
      "Durasi_Roast",
      "Jumlah_Batch",
      "Biaya_Jasa_Roasting_Rp",
      "Fee_Roaster_Rp",
      "Catatan",
    ];

    const rows = filteredBatches.map(({ batch, meta }) =>
      [
        `"${formatTimestampDetail(batch.created_at)}"`,
        batch.batch_code,
        meta.service_type === "jasa_roasting"
          ? "JASA_ROASTING"
          : "PRODUKSI_INTERNAL",
        `"${meta.roaster_name.replace(/"/g, '""')}"`,
        `"${meta.customer_name.replace(/"/g, '""')}"`,
        `"${meta.green_bean_name.replace(/"/g, '""')}"`,
        meta.density_g_l ?? "-",
        meta.moisture_pct ?? "-",
        batch.green_weight_gram,
        batch.roasted_weight_gram,
        batch.weight_loss_pct,
        batch.roast_level,
        meta.charge_temp_c ?? "-",
        meta.drop_temp_c ?? "-",
        `"${meta.first_crack_time || "-"}"`,
        `"${meta.roast_duration || "-"}"`,
        meta.batch_count,
        meta.total_service_fee,
        meta.total_roaster_fee,
        `"${(meta.clean_notes || "").replace(/"/g, '""')}"`,
      ].join(",")
    );

    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Log-Jasa-Roasting-Fee-Roaster-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Cards: Total Batch, Total Omzet Jasa Roasting (Rp 50rb/batch), Total Fee Roaster (Rp 10rb/batch) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-orange-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#6f4530] uppercase">
              Total Batch Roasting
            </span>
            <Flame className="h-4 w-4 text-orange-700" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-[#1a100c]">
            {formatNumber(overallTotals.totalBatches)} Batch
          </div>
          <div className="mt-0.5 text-[11px] text-[#6f4530]">
            Dari {filteredBatches.length} sesi pencatatan
          </div>
        </div>

        <div className="rounded-2xl border border-amber-300 bg-amber-50/50 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-950 uppercase">
              Total Omzet Jasa Roasting
            </span>
            <Wallet className="h-4 w-4 text-amber-700" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-amber-900">
            {formatRupiah(overallTotals.totalServiceRevenue)}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-amber-800">
            Tarif Standar: Rp 50.000 / batch
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-300 bg-emerald-50/50 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-950 uppercase">
              Total Fee Roaster
            </span>
            <UserCheck className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-emerald-900">
            {formatRupiah(overallTotals.totalRoasterFee)}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-emerald-800">
            Insentif: Rp 10.000 / batch
          </div>
        </div>

        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#6f4530] uppercase">
              Total Volume Kopi Disangrai
            </span>
            <Scale className="h-4 w-4 text-[#b45309]" />
          </div>
          <div className="mt-1.5 text-xl font-extrabold text-[#1a100c]">
            {formatNumber(overallTotals.totalGreenGram)} gr{" "}
            <span className="text-xs font-normal text-[#6f4530]">&rarr;</span>{" "}
            {formatNumber(overallTotals.totalRoastedGram)} gr
          </div>
          <div className="mt-0.5 text-[11px] text-[#6f4530]">
            Green Bean &rarr; Roasted Bean
          </div>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* REKAPITULASI PERFORMA & FEE PER ROASTER (SIAPA ROASTING BERAPA KALI) */}
      {/* ==================================================================== */}
      <div className="rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-orange-700" />
              <h2 className="text-base font-extrabold text-[#1a100c]">
                Rekapitulasi Roaster: Jumlah Batch, Volume Green Bean, &amp; Fee
                Roaster (Rp 10.000 / Batch)
              </h2>
            </div>
            <p className="text-xs text-[#6f4530]">
              Klik pada kartu atau nama Roaster untuk memfilter rincian timestamp
              dan jenis Green Bean yang dikerjakan oleh Roaster tersebut.
            </p>
          </div>

          {filterRoaster !== "all" && (
            <button
              type="button"
              onClick={() => setFilterRoaster("all")}
              className="rounded-xl bg-[#261710] px-3 py-1.5 text-xs font-bold text-white"
            >
              Tampilkan Semua Roaster
            </button>
          )}
        </div>

        {roasterLeaderboard.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#e2d1b5] bg-[#fdfbf7] p-6 text-center text-xs text-[#6f4530]">
            Belum ada data Roaster tercatat. Silakan input aktivitas Jasa
            Roasting atau Produksi Batch pada form di bawah.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {roasterLeaderboard.map((r) => {
              const isSelected = filterRoaster === r.roaster_name;
              return (
                <div
                  key={r.roaster_name}
                  onClick={() =>
                    setFilterRoaster(isSelected ? "all" : r.roaster_name)
                  }
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    isSelected
                      ? "border-orange-700 bg-orange-50/70 ring-2 ring-orange-600/20"
                      : "border-[#e2d1b5] bg-[#fdfbf7] hover:border-orange-400 hover:bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-extrabold text-[#1a100c]">
                        <UserCheck className="h-4 w-4 text-orange-700" />
                        <span>{r.roaster_name}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#6f4530]">
                        Terakhir Roasting:{" "}
                        {formatTimestampDetail(r.last_roasted_at)}
                      </div>
                    </div>
                    <span className="rounded-xl bg-orange-700 px-2.5 py-1 text-xs font-extrabold text-white">
                      {r.total_batches}x Batch
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-[#efe5d4] bg-white p-2.5 text-xs">
                    <div>
                      <div className="text-[10px] font-bold text-[#6f4530]">
                        Total Fee Roaster
                      </div>
                      <div className="font-extrabold text-emerald-700">
                        {formatRupiah(r.total_roaster_fee)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-[#6f4530]">
                        Omzet Jasa Dihasilkan
                      </div>
                      <div className="font-extrabold text-amber-800">
                        {formatRupiah(r.total_service_revenue)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#523222]">
                    <span>
                      Jasa: <strong>{r.jasa_batches}</strong> batch &bull;
                      Internal: <strong>{r.internal_batches}</strong> batch
                    </span>
                    <span>
                      Green:{" "}
                      <strong>{formatNumber(r.total_green_gram)} gr</strong>{" "}
                      &rarr; Roasted:{" "}
                      <strong>{formatNumber(r.total_roasted_gram)} gr</strong>
                    </span>
                  </div>

                  {r.bean_types.size > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {Array.from(r.bean_types)
                        .slice(0, 4)
                        .map((bean) => (
                          <span
                            key={bean}
                            className="rounded bg-[#efe5d4] px-2 py-0.5 text-[10px] font-semibold text-[#3a2318]"
                          >
                            {bean}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ==================================================================== */}
      {/* FORM INPUT JASA ROASTING & PARAMETER TEKNIS GREEN BEAN */}
      {/* ==================================================================== */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-orange-300 bg-white p-5 shadow-xs lg:col-span-5">
          <div className="mb-4 flex items-center gap-2.5 border-b border-[#efe5d4] pb-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-700 text-white">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#1a100c]">
                Input Jasa Roasting &amp; Log Sangrai
              </h2>
              <p className="text-[11px] text-[#6f4530]">
                Jasa Roasting Rp 50.000/batch &bull; Fee Roaster Rp 10.000/batch
              </p>
            </div>
          </div>

          {localFeedback && (
            <div
              className={`mb-4 flex items-start gap-2 rounded-xl border p-3 text-xs font-bold ${
                localFeedback.type === "success"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : "border-red-300 bg-red-50 text-red-900"
              }`}
            >
              {localFeedback.type === "success" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              )}
              <span>{localFeedback.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {/* 1. Tipe Layanan Roasting */}
            <div>
              <label className="mb-1.5 block font-extrabold text-[#3a2318]">
                1. Pilih Jenis Aktivitas Roasting
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setServiceType("jasa_roasting");
                    setServiceFeePerBatch("50000");
                  }}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    serviceType === "jasa_roasting"
                      ? "border-orange-700 bg-orange-700 text-white shadow-xs"
                      : "border-[#e2d1b5] bg-[#fdfbf7] text-[#3a2318]"
                  }`}
                >
                  <div className="font-extrabold">Jasa Roasting</div>
                  <div
                    className={`text-[10px] ${
                      serviceType === "jasa_roasting"
                        ? "text-orange-100"
                        : "text-[#6f4530]"
                    }`}
                  >
                    Rp 50.000 / batch (Fee 10rb)
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setServiceType("internal_production");
                    setServiceFeePerBatch("0");
                  }}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    serviceType === "internal_production"
                      ? "border-[#261710] bg-[#261710] text-white shadow-xs"
                      : "border-[#e2d1b5] bg-[#fdfbf7] text-[#3a2318]"
                  }`}
                >
                  <div className="font-extrabold">Produksi Internal</div>
                  <div
                    className={`text-[10px] ${
                      serviceType === "internal_production"
                        ? "text-amber-200"
                        : "text-[#6f4530]"
                    }`}
                  >
                    Potong Stok Green Bean (Fee 10rb)
                  </div>
                </button>
              </div>
            </div>

            {/* 2. Nama Roaster & Pelanggan */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-extrabold text-[#3a2318]">
                  Nama Roaster Bertugas *
                </label>
                <input
                  type="text"
                  required
                  value={roasterName}
                  onChange={(e) => setRoasterName(e.target.value)}
                  placeholder="Ketik nama Roaster..."
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-bold text-[#1a100c]"
                />
                {knownRoasters.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {knownRoasters.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setRoasterName(name)}
                        className="rounded bg-[#f8f3ea] px-1.5 py-0.5 text-[10px] font-semibold text-[#523222] hover:bg-[#efe5d4]"
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {serviceType === "jasa_roasting" ? (
                <div>
                  <label className="mb-1 block font-extrabold text-[#3a2318]">
                    Nama Pelanggan Jasa Roasting
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Misal: Pak Budi / Kedai Kopi Senja"
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-semibold text-[#1a100c]"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block font-extrabold text-[#3a2318]">
                    Jumlah Batch Roasting
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={batchCount}
                    onChange={(e) => setBatchCount(e.target.value)}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-extrabold text-[#1a100c]"
                  />
                </div>
              )}
            </div>

            {/* Jumlah Batch, Tarif Jasa Rp 50rb, & Fee Roaster Rp 10rb */}
            {serviceType === "jasa_roasting" && (
              <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                <div>
                  <label className="mb-1 block text-[10px] font-extrabold text-amber-950">
                    Jml Batch
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={batchCount}
                    onChange={(e) => setBatchCount(e.target.value)}
                    className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-center font-extrabold text-[#1a100c]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-extrabold text-amber-950">
                    Jasa / Batch (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={serviceFeePerBatch}
                    onChange={(e) => setServiceFeePerBatch(e.target.value)}
                    className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 font-bold text-[#1a100c]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-extrabold text-emerald-950">
                    Fee Roaster / Batch
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={roasterFeePerBatch}
                    onChange={(e) => setRoasterFeePerBatch(e.target.value)}
                    className="w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 font-bold text-emerald-900"
                  />
                </div>
                <div className="col-span-3 flex items-center justify-between border-t border-amber-200/80 pt-2 text-[11px]">
                  <span className="font-bold text-amber-950">
                    Total Jasa:{" "}
                    <strong>{formatRupiah(totalServiceFeeNum)}</strong>
                  </span>
                  <span className="font-extrabold text-emerald-800">
                    Hak Fee Roaster: {formatRupiah(totalRoasterFeeNum)}
                  </span>
                </div>
              </div>
            )}

            {/* 3. Jenis Green Bean */}
            {serviceType === "jasa_roasting" ? (
              <div className="space-y-2">
                <label className="block font-extrabold text-[#3a2318]">
                  Jenis / Varietas &amp; Asal Green Bean *
                </label>
                <input
                  type="text"
                  required
                  value={greenBeanCustomName}
                  onChange={(e) => setGreenBeanCustomName(e.target.value)}
                  placeholder="Contoh: Arabika Flores Natural / Robusta Nusantara / Single Origin"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-semibold text-[#1a100c]"
                />
                {greenBeans.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-[#6f4530]">
                      Pilih cepat:
                    </span>
                    {greenBeans.map((gb) => (
                      <button
                        key={gb.id}
                        type="button"
                        onClick={() => {
                          setGreenBeanCustomName(gb.name);
                          setGreenBeanId(gb.id);
                        }}
                        className="rounded bg-[#f8f3ea] px-2 py-0.5 text-[10px] font-semibold text-[#3a2318] hover:bg-[#efe5d4]"
                      >
                        {gb.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block font-extrabold text-[#3a2318]">
                    Pilih Green Bean Internal (Dipotong Stok) *
                  </label>
                  <select
                    required
                    value={greenBeanId}
                    onChange={(e) => {
                      setGreenBeanId(e.target.value);
                      const found = greenBeans.find(
                        (g) => g.id === e.target.value
                      );
                      if (found) setGreenBeanCustomName(found.name);
                    }}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 font-semibold text-[#1a100c]"
                  >
                    <option value="">-- Pilih Green Bean --</option>
                    {greenBeans.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} (Stok: {formatNumber(g.stock_qty)}{" "}
                        {g.base_unit})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-extrabold text-[#3a2318]">
                    Pilih Roasted Bean Tujuan (Ditambah Stok) *
                  </label>
                  <select
                    required
                    value={roastedBeanId}
                    onChange={(e) => setRoastedBeanId(e.target.value)}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 font-semibold text-[#1a100c]"
                  >
                    <option value="">-- Pilih Roasted Bean --</option>
                    {roastedBeans.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} (Stok: {formatNumber(r.stock_qty)}{" "}
                        {r.base_unit})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* 4. Parameter Fisik Green Bean: Density (g/L), Kadar Air (%), Berat Green (gr), Berat Roasted (gr) */}
            <div className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] p-3">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold text-[#3a2318] uppercase">
                <Gauge className="h-3.5 w-3.5 text-orange-700" />
                <span>Data Fisik Green Bean &amp; Hasil Roasting</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-[#523222]">
                    <Gauge className="h-3 w-3 text-[#b45309]" />
                    <span>Density Green Bean (g/L)</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={densityGL}
                    onChange={(e) => setDensityGL(e.target.value)}
                    placeholder="Misal: 685"
                    className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1.5 font-bold text-[#1a100c]"
                  />
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-[#523222]">
                    <Droplets className="h-3 w-3 text-blue-600" />
                    <span>Kadar Air / Moisture (%)</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={moisturePct}
                    onChange={(e) => setMoisturePct(e.target.value)}
                    placeholder="Misal: 11.5"
                    className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1.5 font-bold text-[#1a100c]"
                  />
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-[#523222]">
                    <Scale className="h-3 w-3 text-emerald-700" />
                    <span>Berat Green Bean (Gram) *</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="any"
                    value={greenWeightGram}
                    onChange={(e) => setGreenWeightGram(e.target.value)}
                    className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1.5 text-sm font-extrabold text-[#1a100c]"
                  />
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-[#523222]">
                    <Flame className="h-3 w-3 text-orange-700" />
                    <span>Berat Roasted Bean (Gram) *</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="any"
                    value={roastedWeightGram}
                    onChange={(e) => setRoastedWeightGram(e.target.value)}
                    className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1.5 text-sm font-extrabold text-[#1a100c]"
                  />
                </div>
              </div>

              {/* Weight Loss Live Banner */}
              <div className="mt-2.5 flex items-center justify-between rounded-lg bg-orange-100/80 px-3 py-1.5 text-xs">
                <span className="font-bold text-orange-950">
                  Susut Berat (Weight Loss):{" "}
                  {formatNumber(
                    Math.max(
                      0,
                      (Number(greenWeightGram) || 0) -
                        (Number(roastedWeightGram) || 0)
                    )
                  )}{" "}
                  gr
                </span>
                <span className="text-sm font-extrabold text-orange-800">
                  {computedWeightLossPct}%
                </span>
              </div>
            </div>

            {/* 5. Profil Mesin: Roast Level, Charge Temp, Drop Temp, First Crack, Total Durasi */}
            <div className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] p-3">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold text-[#3a2318] uppercase">
                <Thermometer className="h-3.5 w-3.5 text-red-700" />
                <span>Profil Sangrai (Roast Profile &amp; Log Mesin)</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1 block text-[10px] font-bold text-[#523222]">
                    Roast Level
                  </label>
                  <select
                    value={roastLevel}
                    onChange={(e) => setRoastLevel(e.target.value)}
                    className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2 py-1.5 font-bold"
                  >
                    <option value="Light">Light (Filter)</option>
                    <option value="Light-Medium">Light-Medium</option>
                    <option value="Medium">Medium</option>
                    <option value="Medium-Dark">Medium-Dark</option>
                    <option value="Dark / Espresso">Dark / Espresso</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-bold text-[#523222]">
                    Charge Temp (°C)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={chargeTempC}
                    onChange={(e) => setChargeTempC(e.target.value)}
                    placeholder="195"
                    className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2 py-1.5 font-bold"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-bold text-[#523222]">
                    Drop Temp (°C)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={dropTempC}
                    onChange={(e) => setDropTempC(e.target.value)}
                    placeholder="206"
                    className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2 py-1.5 font-bold"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-bold text-[#523222]">
                    Waktu First Crack
                  </label>
                  <input
                    type="text"
                    value={firstCrackTime}
                    onChange={(e) => setFirstCrackTime(e.target.value)}
                    placeholder="08:15"
                    className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2 py-1.5 font-mono font-bold"
                  />
                </div>

                <div className="col-span-1 sm:col-span-2">
                  <label className="mb-1 block text-[10px] font-bold text-[#523222]">
                    Total Durasi Roasting (mm:ss)
                  </label>
                  <input
                    type="text"
                    value={roastDuration}
                    onChange={(e) => setRoastDuration(e.target.value)}
                    placeholder="10:30"
                    className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2 py-1.5 font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            {/* 6. Opsi Catat Pemasukan ke POS Roastery (Untuk Jasa Roasting) */}
            {serviceType === "jasa_roasting" && (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <label className="flex cursor-pointer items-center gap-2 font-bold text-emerald-950">
                  <input
                    type="checkbox"
                    checked={recordToPos}
                    onChange={(e) => setRecordToPos(e.target.checked)}
                    className="h-4 w-4 accent-emerald-700"
                  />
                  <span>
                    Catat otomatis ke Omzet POS Roastery (
                    {formatRupiah(totalServiceFeeNum)})
                  </span>
                </label>

                {recordToPos && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[11px] font-semibold text-emerald-900">
                      Metode Bayar Jasa:
                    </span>
                    {(["cash", "qris", "transfer"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMethod(m)}
                        className={`rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                          paymentMethod === m
                            ? "bg-emerald-700 text-white"
                            : "border border-emerald-300 bg-white text-emerald-900"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="mb-1 block font-bold text-[#3a2318]">
                Catatan Tambahan (Cupping Notes / Defect / Agtron)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Misal: Aroma caramel kuat, clean cup, Agtron 65"
                className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-700 px-4 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-orange-800 disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>
                Simpan{" "}
                {serviceType === "jasa_roasting"
                  ? `Jasa Roasting (${formatRupiah(totalServiceFeeNum)}) & Fee Roaster (${formatRupiah(totalRoasterFeeNum)})`
                  : `Produksi Roasting & Fee Roaster (${formatRupiah(totalRoasterFeeNum)})`}
              </span>
            </button>
          </form>
        </div>

        {/* ================================================================== */}
        {/* TABEL RIWAYAT LENGKAP LOG JASA ROASTING & PARAMETER TEKNIS */}
        {/* ================================================================== */}
        <div className="space-y-4 rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-col justify-between gap-3 border-b border-[#efe5d4] pb-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-extrabold text-[#1a100c]">
                Tabel Log Jasa Roasting, Parameter Green Bean, &amp; Fee Roaster
              </h3>
              <p className="text-xs text-[#6f4530]">
                Menampilkan siapa yang me-roasting, timestamp, jenis green bean,
                density, kadar air, berat input/output, susut, dan fee roaster.
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportRoastingCsv}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white shadow-2xs hover:bg-emerald-800"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Export CSV / Excel</span>
            </button>
          </div>

          {/* Filter Bar */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6f4530]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari Roaster, Bean, Pelanggan..."
                className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] py-1.5 pr-3 pl-9 text-xs font-medium"
              />
            </div>

            <select
              value={filterRoaster}
              onChange={(e) => setFilterRoaster(e.target.value)}
              className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-1.5 text-xs font-semibold text-[#3a2318]"
            >
              <option value="all">Semua Nama Roaster</option>
              {knownRoasters.map((r) => (
                <option key={r} value={r}>
                  Roaster: {r}
                </option>
              ))}
            </select>

            <select
              value={filterServiceType}
              onChange={(e) => setFilterServiceType(e.target.value)}
              className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-1.5 text-xs font-semibold text-[#3a2318]"
            >
              <option value="all">Semua Tipe Roasting</option>
              <option value="jasa_roasting">
                Jasa Roasting (Rp 50rb / batch)
              </option>
              <option value="internal_production">
                Produksi Internal Roastery
              </option>
            </select>
          </div>

          {/* Mobile Card View (< md) */}
          <div className="space-y-3 md:hidden">
            {filteredBatches.length === 0 ? (
              <div className="rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] p-8 text-center text-xs text-[#6f4530]">
                Belum ada riwayat roasting yang sesuai dengan filter.
              </div>
            ) : (
              filteredBatches.map(({ batch, meta }) => (
                <div
                  key={batch.id}
                  className="rounded-2xl border border-[#e2d1b5] bg-[#fdfbf7] p-3.5 text-xs shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs font-extrabold text-[#1a100c]">
                        {batch.batch_code}
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-[#6f4530]">
                        <Clock className="h-3 w-3" />
                        <span>{formatTimestampDetail(batch.created_at)}</span>
                      </div>
                    </div>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        meta.service_type === "jasa_roasting"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-stone-200 text-stone-800"
                      }`}
                    >
                      {meta.service_type === "jasa_roasting"
                        ? "Jasa Roasting"
                        : "Produksi Internal"}
                    </span>
                  </div>

                  {/* Roaster & Green Bean */}
                  <div className="mt-2.5 rounded-xl border border-[#efe5d4] bg-white p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-[#1a100c]">
                        Roaster: {meta.roaster_name} ({meta.batch_count} Batch)
                      </span>
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                        Fee: {formatRupiah(meta.total_roaster_fee)}
                      </span>
                    </div>
                    <div className="mt-1 font-bold text-[#3a2318]">
                      Bean: {meta.green_bean_name}
                    </div>
                    <div className="text-[10px] text-[#6f4530]">
                      Pelanggan: {meta.customer_name}
                    </div>
                  </div>

                  {/* Technical Badges: Density, Moisture, Weight, Loss % */}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {meta.density_g_l !== null && (
                      <span className="rounded bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-900 ring-1 ring-orange-200">
                        Density: {meta.density_g_l} g/L
                      </span>
                    )}
                    {meta.moisture_pct !== null && (
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-900 ring-1 ring-blue-200">
                        Kadar Air: {meta.moisture_pct}%
                      </span>
                    )}
                    <span className="rounded bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-900">
                      {batch.roast_level}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between border-t border-dashed border-[#e2d1b5] pt-2 text-[11px]">
                    <div>
                      <span className="font-semibold text-[#523222]">
                        {formatNumber(batch.green_weight_gram)} gr &rarr;{" "}
                        <strong className="text-emerald-800">
                          {formatNumber(batch.roasted_weight_gram)} gr
                        </strong>
                      </span>
                      <span className="ml-1.5 font-extrabold text-orange-800">
                        (Susut {batch.weight_loss_pct}%)
                      </span>
                    </div>

                    {meta.service_type === "jasa_roasting" && (
                      <div className="font-extrabold text-[#1a100c]">
                        Jasa: {formatRupiah(meta.total_service_fee)}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Detailed Table (Tablet & Desktop >= md) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2d1b5] bg-[#f8f3ea] text-[10px] font-extrabold text-[#523222] uppercase">
                  <th className="px-3 py-2.5">Timestamp &amp; Batch</th>
                  <th className="px-3 py-2.5">Roaster &amp; Fee</th>
                  <th className="px-3 py-2.5">Jenis Green Bean &amp; Fisik</th>
                  <th className="px-3 py-2.5 text-right">
                    Berat (Green &rarr; Roasted)
                  </th>
                  <th className="px-3 py-2.5 text-center">Profil &amp; Susut</th>
                  <th className="px-3 py-2.5 text-right">Biaya Jasa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe5d4]">
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-10 text-center text-[#6f4530]"
                    >
                      Belum ada riwayat roasting yang sesuai dengan filter.
                    </td>
                  </tr>
                ) : (
                  filteredBatches.map(({ batch, meta }) => (
                    <tr key={batch.id} className="hover:bg-[#fdfbf7]">
                      {/* Timestamp & Kode Batch */}
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-mono font-extrabold text-[#1a100c]">
                          {batch.batch_code}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-[#6f4530]">
                          <Clock className="h-3 w-3" />
                          <span>{formatTimestampDetail(batch.created_at)}</span>
                        </div>
                        <span
                          className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                            meta.service_type === "jasa_roasting"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-stone-200 text-stone-800"
                          }`}
                        >
                          {meta.service_type === "jasa_roasting"
                            ? "Jasa Roasting"
                            : "Produksi Internal"}
                        </span>
                      </td>

                      {/* Roaster Name, Batch Count, & Roaster Fee */}
                      <td className="px-3 py-3">
                        <div className="font-extrabold text-[#1a100c]">
                          {meta.roaster_name}
                        </div>
                        <div className="text-[11px] font-semibold text-[#523222]">
                          {meta.batch_count} Batch
                        </div>
                        <div className="mt-0.5 inline-block rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-900">
                          Fee: {formatRupiah(meta.total_roaster_fee)}
                        </div>
                      </td>

                      {/* Green Bean Name, Density, & Moisture */}
                      <td className="px-3 py-3">
                        <div className="font-bold text-[#1a100c]">
                          {meta.green_bean_name}
                        </div>
                        <div className="text-[10px] text-[#6f4530]">
                          Pelanggan: <strong>{meta.customer_name}</strong>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {meta.density_g_l !== null && (
                            <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-orange-900 ring-1 ring-orange-200">
                              Density: {meta.density_g_l} g/L
                            </span>
                          )}
                          {meta.moisture_pct !== null && (
                            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-900 ring-1 ring-blue-200">
                              Kadar Air: {meta.moisture_pct}%
                            </span>
                          )}
                        </div>
                        {meta.clean_notes && (
                          <div className="mt-1 text-[10px] italic text-[#6f4530]">
                            &ldquo;{meta.clean_notes}&rdquo;
                          </div>
                        )}
                      </td>

                      {/* Weight Input & Output */}
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="text-[11px] font-bold text-stone-700">
                          Green: {formatNumber(batch.green_weight_gram)} gr
                        </div>
                        <div className="text-xs font-extrabold text-emerald-800">
                          Roasted: {formatNumber(batch.roasted_weight_gram)} gr
                        </div>
                        <div className="text-[10px] text-[#6f4530]">
                          Susut:{" "}
                          {formatNumber(
                            Number(batch.green_weight_gram) -
                              Number(batch.roasted_weight_gram)
                          )}{" "}
                          gr
                        </div>
                      </td>

                      {/* Roast Level, Temp/Time Profile, & Weight Loss % */}
                      <td className="px-3 py-3 text-center">
                        <span className="rounded-md bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-900">
                          {batch.roast_level}
                        </span>
                        <div className="mt-1 text-xs font-extrabold text-orange-800">
                          Susut {batch.weight_loss_pct}%
                        </div>
                        {(meta.charge_temp_c ||
                          meta.drop_temp_c ||
                          meta.roast_duration) && (
                          <div className="mt-0.5 font-mono text-[10px] text-[#6f4530]">
                            {meta.charge_temp_c ? `${meta.charge_temp_c}°C` : ""}
                            {meta.drop_temp_c ? `→${meta.drop_temp_c}°C` : ""}
                            {meta.roast_duration
                              ? ` • ${meta.roast_duration}`
                              : ""}
                          </div>
                        )}
                      </td>

                      {/* Total Service Fee */}
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {meta.service_type === "jasa_roasting" ? (
                          <div>
                            <div className="font-extrabold text-[#1a100c]">
                              {formatRupiah(meta.total_service_fee)}
                            </div>
                            <div className="text-[10px] text-emerald-700">
                              Net:{" "}
                              {formatRupiah(
                                meta.total_service_fee - meta.total_roaster_fee
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10px] text-[#6f4530]">
                            Stok Internal
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
