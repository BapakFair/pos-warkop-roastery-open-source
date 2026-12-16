import React from "react";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getRequestMetadata } from "@/lib/activity-logger";
import { ActivityLogsClient } from "@/components/activity/ActivityLogsClient";
import type { UserActivityLog } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ActivityLogsPage() {
  const profile = await getCurrentProfile();
  const { ipAddress, deviceInfo, userAgent } = await getRequestMetadata();
  const supabase = await createClient();

  const {
    data: authData,
  } = await supabase.auth.getUser();
  const currentUserEmail = authData.user?.email || null;

  // Query user_activity_logs table
  const { data: logsData, error: logsError } = await supabase
    .from("user_activity_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(300);

  const tableMissing = Boolean(
    logsError &&
      (logsError.message.includes("user_activity_logs") ||
        logsError.code === "42P01" ||
        logsError.code === "PGRST205")
  );

  let combinedLogs: UserActivityLog[] =
    (logsData as unknown as UserActivityLog[]) || [];

  // Jika tabel log baru dibuat atau belum memiliki entri, gabungkan juga histori nyata
  // dari sesi aktif, transaksi POS, kartu stok, dan roasting batch agar langsung informatif
  if (combinedLogs.length < 5) {
    const [{ data: trxList }, { data: movList }, { data: batchList }] =
      await Promise.all([
        supabase
          .from("transactions")
          .select("*, cashier:profiles(full_name, role)")
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("stock_movements")
          .select("*, item:items(name, sku, base_unit), creator:profiles(full_name, role)")
          .order("created_at", { ascending: false })
          .limit(40),
        supabase
          .from("roasting_batches")
          .select("*, green_bean:items!green_bean_id(name), roasted_bean:items!roasted_bean_id(name), creator:profiles(full_name, role)")
          .order("created_at", { ascending: false })
          .limit(15),
      ]);

    const syntheticLogs: UserActivityLog[] = [
      // Sesi aktif user saat ini
      {
        id: `session-active-${profile.id}`,
        user_id: profile.id,
        user_email: currentUserEmail,
        user_name: profile.full_name,
        user_role: profile.role,
        area: profile.assigned_area,
        action_type: "AUTH_LOGIN",
        action_label: `Sesi Login Aktif (${currentUserEmail || profile.full_name})`,
        entity_type: "auth",
        entity_id: profile.id,
        details: {
          session_status: "Active",
          email: currentUserEmail,
          assigned_area: profile.assigned_area,
          last_sign_in_at: authData.user?.last_sign_in_at || new Date().toISOString(),
        },
        ip_address: ipAddress,
        device_info: deviceInfo,
        user_agent: userAgent,
        status: "success",
        created_at: authData.user?.last_sign_in_at || new Date().toISOString(),
      },
    ];

    for (const trx of trxList || []) {
      syntheticLogs.push({
        id: `trx-${trx.id}`,
        user_id: trx.cashier_id,
        user_email: null,
        user_name: trx.cashier?.full_name || profile.full_name,
        user_role: trx.cashier?.role || profile.role,
        area: trx.area,
        action_type: "POS_CHECKOUT",
        action_label: `Transaksi POS ${String(trx.area).toUpperCase()} #${trx.invoice_number} (Rp ${Number(
          trx.total_amount
        ).toLocaleString("id-ID")})`,
        entity_type: "transaction",
        entity_id: trx.invoice_number,
        details: {
          invoice_number: trx.invoice_number,
          customer_name: trx.customer_name,
          order_type: trx.order_type,
          payment_method: trx.payment_method,
          total_amount: trx.total_amount,
        },
        ip_address: ipAddress,
        device_info: deviceInfo,
        user_agent: userAgent,
        status: "success",
        created_at: trx.created_at,
      });
    }

    for (const mov of movList || []) {
      const qty = Number(mov.qty_change);
      syntheticLogs.push({
        id: `mov-${mov.id}`,
        user_id: mov.created_by,
        user_email: null,
        user_name: mov.creator?.full_name || profile.full_name,
        user_role: mov.creator?.role || profile.role,
        area: mov.area,
        action_type:
          mov.type === "opname"
            ? "STOCK_OPNAME"
            : qty >= 0
              ? "STOCK_RESTOCK"
              : "STOCK_OUT",
        action_label: `Mutasi Stok [${String(mov.type).toUpperCase()}]: ${
          mov.item?.name || "Item"
        } (${qty > 0 ? `+${qty}` : qty} ${mov.item?.base_unit || ""})`,
        entity_type: "stock",
        entity_id: mov.item?.sku || mov.item_id,
        details: {
          item_name: mov.item?.name,
          sku: mov.item?.sku,
          movement_type: mov.type,
          qty_change: qty,
          notes: mov.notes,
        },
        ip_address: ipAddress,
        device_info: deviceInfo,
        user_agent: userAgent,
        status: "success",
        created_at: mov.created_at,
      });
    }

    for (const b of batchList || []) {
      syntheticLogs.push({
        id: `batch-${b.id}`,
        user_id: b.created_by,
        user_email: null,
        user_name: b.creator?.full_name || profile.full_name,
        user_role: b.creator?.role || profile.role,
        area: "roastery",
        action_type: "ROASTING_BATCH",
        action_label: `Roasting Batch #${b.batch_code}: ${b.green_bean?.name || "Green"} -> ${
          b.roasted_bean?.name || "Roasted"
        } (Susut ${b.weight_loss_pct}%)`,
        entity_type: "roasting",
        entity_id: b.batch_code,
        details: {
          batch_code: b.batch_code,
          green_weight_gram: b.green_weight_gram,
          roasted_weight_gram: b.roasted_weight_gram,
          weight_loss_pct: b.weight_loss_pct,
          roast_level: b.roast_level,
        },
        ip_address: ipAddress,
        device_info: deviceInfo,
        user_agent: userAgent,
        status: "success",
        created_at: b.created_at,
      });
    }

    const existingIds = new Set(combinedLogs.map((l) => l.id));
    for (const s of syntheticLogs) {
      if (!existingIds.has(s.id)) {
        combinedLogs.push(s);
      }
    }

    combinedLogs.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }

  return (
    <ActivityLogsClient
      logs={combinedLogs}
      tableMissing={tableMissing}
      currentIp={ipAddress}
      currentDevice={deviceInfo}
    />
  );
}
