import React from "react";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PosClient } from "@/components/pos/PosClient";
import type {
  CashierShift,
  Category,
  Item,
  RoastingBatch,
  Transaction,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  // Awal hari ini (WIB / lokal)
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [
    { data: itemsData },
    { data: categoriesData },
    { data: trxData },
    { data: batchesData },
    openShiftsRes,
  ] = await Promise.all([
    supabase
      .from("items")
      .select(
        `
          *,
          category:categories(*),
          units:item_units(*),
          price_tiers:item_price_tiers(*),
          recipes:item_recipes!parent_item_id(*)
        `
      )
      .order("name", { ascending: true }),
    supabase
      .from("categories")
      .select("*")
      .order("name", { ascending: true }),
    supabase
      .from("transactions")
      .select(
        `
          *,
          cashier:profiles(full_name),
          items:transaction_items(
            *,
            item:items(name, sku, area)
          )
        `
      )
      .gte("created_at", startOfDay.toISOString())
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("roasting_batches")
      .select(
        `
          *,
          green_bean:items!green_bean_id(id, name, sku, base_unit),
          roasted_bean:items!roasted_bean_id(id, name, sku, base_unit)
        `
      )
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("cashier_shifts")
      .select("*")
      .eq("status", "open")
      .order("checked_in_at", { ascending: false })
      .limit(5),
  ]);

  let activeOpenShifts: CashierShift[] =
    (openShiftsRes.data as unknown as CashierShift[]) || [];

  // Fallback jika tabel cashier_shifts belum dibuat di Supabase: baca dari user_activity_logs
  if (openShiftsRes.error) {
    const { data: shiftLogs } = await supabase
      .from("user_activity_logs")
      .select("*")
      .in("action_type", ["SHIFT_CHECKIN", "SHIFT_SETTLEMENT"])
      .order("created_at", { ascending: false })
      .limit(20);

    const latestByArea = new Map<string, CashierShift>();
    const settledAreas = new Set<string>();

    for (const log of shiftLogs || []) {
      const areaKey = log.area === "roastery" ? "roastery" : "bar";
      if (settledAreas.has(areaKey) || latestByArea.has(areaKey)) continue;
      if (log.action_type === "SHIFT_SETTLEMENT") {
        settledAreas.add(areaKey);
      } else if (log.action_type === "SHIFT_CHECKIN") {
        const det = (log.details || {}) as Record<string, unknown>;
        latestByArea.set(areaKey, {
          id: String(det.shift_id || log.entity_id || log.id),
          area: areaKey,
          cashier_user_id: log.user_id,
          cashier_name: String(det.cashier_name || log.user_name || "Kasir"),
          status: "open",
          starting_cash: Number(det.starting_cash) || 0,
          checkin_face_photo: det.checkin_face_photo
            ? String(det.checkin_face_photo)
            : null,
          checked_in_at: String(det.checked_in_at || log.created_at),
          closed_at: null,
          closed_by_name: null,
          closing_face_photo: null,
          total_bills: 0,
          total_items: 0,
          total_cash: 0,
          total_transfer: 0,
          total_qris: 0,
          total_omzet: 0,
          expected_drawer_cash: Number(det.starting_cash) || 0,
          actual_drawer_cash: 0,
          cash_variance: 0,
          closing_notes: null,
          created_at: log.created_at,
        });
      }
    }
    activeOpenShifts = Array.from(latestByArea.values());
  }

  return (
    <PosClient
      profile={profile}
      items={(itemsData as unknown as Item[]) || []}
      categories={(categoriesData as unknown as Category[]) || []}
      todayTransactions={(trxData as unknown as Transaction[]) || []}
      roastingBatches={(batchesData as unknown as RoastingBatch[]) || []}
      initialOpenShifts={activeOpenShifts}
    />
  );
}
