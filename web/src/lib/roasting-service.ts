import type { RoastingBatch } from "@/types/database";

export interface RoastingTechnicalMeta {
  service_type: "jasa_roasting" | "internal_production";
  roaster_name: string;
  customer_name: string;
  green_bean_name: string;
  density_g_l: number | null;
  moisture_pct: number | null;
  charge_temp_c: number | null;
  drop_temp_c: number | null;
  first_crack_time: string;
  roast_duration: string;
  batch_count: number;
  service_fee_per_batch: number;
  total_service_fee: number;
  roaster_fee_per_batch: number;
  total_roaster_fee: number;
  clean_notes: string;
}

const META_PREFIX = "[[RHY_META:";
const META_SUFFIX = "]]";

export function encodeRoastingNotesWithMeta(
  cleanNotes: string,
  meta: Omit<RoastingTechnicalMeta, "clean_notes">
): string {
  const jsonStr = JSON.stringify(meta);
  const trimmed = (cleanNotes || "").trim();
  return `${trimmed}${trimmed ? " " : ""}${META_PREFIX}${jsonStr}${META_SUFFIX}`;
}

export function parseRoastingBatchMeta(
  batch: RoastingBatch
): RoastingTechnicalMeta {
  const rawNotes = batch.notes || "";
  let parsedFromJson: Partial<RoastingTechnicalMeta> = {};
  let cleanNotes = rawNotes;

  const startIdx = rawNotes.indexOf(META_PREFIX);
  if (startIdx !== -1) {
    const endIdx = rawNotes.indexOf(META_SUFFIX, startIdx);
    if (endIdx !== -1) {
      const jsonPart = rawNotes.slice(startIdx + META_PREFIX.length, endIdx);
      cleanNotes = rawNotes.slice(0, startIdx).trim();
      try {
        parsedFromJson = JSON.parse(jsonPart);
      } catch {
        // ignore invalid json
      }
    }
  }

  const batchCount =
    Number(batch.batch_count ?? parsedFromJson.batch_count ?? 1) || 1;
  const serviceType =
    batch.service_type ||
    parsedFromJson.service_type ||
    "jasa_roasting";
  const serviceFeePerBatch =
    Number(
      batch.service_fee_per_batch ??
        parsedFromJson.service_fee_per_batch ??
        (serviceType === "jasa_roasting" ? 50000 : 0)
    ) || 0;
  const roasterFeePerBatch =
    Number(
      batch.roaster_fee_per_batch ??
        parsedFromJson.roaster_fee_per_batch ??
        10000
    ) || 10000;

  return {
    service_type: serviceType,
    roaster_name:
      batch.roaster_name ||
      parsedFromJson.roaster_name ||
      batch.creator?.full_name ||
      "Master Roaster",
    customer_name:
      batch.customer_name ||
      parsedFromJson.customer_name ||
      (serviceType === "jasa_roasting"
        ? "Pelanggan Jasa Roasting"
        : "Internal Roastery"),
    green_bean_name:
      batch.green_bean_name ||
      parsedFromJson.green_bean_name ||
      batch.green_bean?.name ||
      "Green Bean Pilihan",
    density_g_l:
      batch.density_g_l !== undefined && batch.density_g_l !== null
        ? Number(batch.density_g_l)
        : parsedFromJson.density_g_l ?? null,
    moisture_pct:
      batch.moisture_pct !== undefined && batch.moisture_pct !== null
        ? Number(batch.moisture_pct)
        : parsedFromJson.moisture_pct ?? null,
    charge_temp_c:
      batch.charge_temp_c !== undefined && batch.charge_temp_c !== null
        ? Number(batch.charge_temp_c)
        : parsedFromJson.charge_temp_c ?? null,
    drop_temp_c:
      batch.drop_temp_c !== undefined && batch.drop_temp_c !== null
        ? Number(batch.drop_temp_c)
        : parsedFromJson.drop_temp_c ?? null,
    first_crack_time:
      batch.first_crack_time || parsedFromJson.first_crack_time || "",
    roast_duration:
      batch.roast_duration || parsedFromJson.roast_duration || "",
    batch_count: batchCount,
    service_fee_per_batch: serviceFeePerBatch,
    total_service_fee:
      Number(batch.total_service_fee ?? parsedFromJson.total_service_fee) ||
      batchCount * serviceFeePerBatch,
    roaster_fee_per_batch: roasterFeePerBatch,
    total_roaster_fee:
      Number(batch.total_roaster_fee ?? parsedFromJson.total_roaster_fee) ||
      batchCount * roasterFeePerBatch,
    clean_notes: cleanNotes,
  };
}
