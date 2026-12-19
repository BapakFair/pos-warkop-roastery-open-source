"use server";

import { revalidatePath } from "next/cache";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { logUserActivity } from "@/lib/activity-logger";
import {
  encodeVoidTransactionNotes,
  isTransactionVoided,
} from "@/lib/utils";
import type {
  BusinessArea,
  CashierShift,
  OrderType,
  PaymentMethodType,
} from "@/types/database";

export interface CheckoutLinePayload {
  item_id: string;
  item_name: string;
  unit_name: string;
  qty: number;
  conversion_factor: number;
  unit_price: number;
  item_notes: string;
  packaging_item_id?: string | null;
  packaging_name?: string | null;
}

export interface ReceiptData {
  transaction_id: string;
  invoice_number: string;
  area: BusinessArea;
  cashier_name: string;
  customer_name: string;
  order_type: OrderType;
  payment_method: PaymentMethodType;
  subtotal: number;
  discount: number;
  total_amount: number;
  amount_paid: number;
  change_amount: number;
  notes: string;
  created_at: string;
  items: {
    item_name: string;
    unit_name: string;
    qty: number;
    unit_price: number;
    subtotal: number;
    item_notes: string;
  }[];
}

export async function processPosCheckoutAction(payload: {
  area: BusinessArea;
  customer_name: string;
  order_type: OrderType;
  discount: number;
  payment_method: PaymentMethodType;
  amount_paid: number;
  notes: string;
  items: CheckoutLinePayload[];
}): Promise<{
  success: boolean;
  message: string;
  receipt?: ReceiptData;
}> {
  const profile = await getCurrentProfile();

  if (!payload.items || payload.items.length === 0) {
    return { success: false, message: "Keranjang belanja kosong." };
  }

  const supabase = await createClient();

  const rpcItems = payload.items.map((line) => ({
    item_id: line.item_id,
    unit_name: line.unit_name,
    qty: Number(line.qty),
    conversion_factor: Number(line.conversion_factor) || 1,
    unit_price: Number(line.unit_price),
    item_notes: line.packaging_name
      ? [line.item_notes, `Kemasan: ${line.packaging_name}`]
          .filter(Boolean)
          .join(" • ")
      : line.item_notes || null,
    packaging_item_id: line.packaging_item_id || null,
  }));

  const { data, error } = await supabase.rpc("process_pos_transaction", {
    p_area: payload.area,
    p_cashier_id: profile.id,
    p_customer_name: payload.customer_name.trim() || "Pelanggan Umum",
    p_order_type: payload.order_type,
    p_discount: Number(payload.discount) || 0,
    p_payment_method: payload.payment_method,
    p_amount_paid: Number(payload.amount_paid),
    p_notes: payload.notes.trim() || null,
    p_items: rpcItems,
  });

  if (error) {
    return { success: false, message: error.message };
  }

  revalidatePath("/pos");
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  revalidatePath("/activity-logs");

  const rpcResult = data as {
    transaction_id: string;
    invoice_number: string;
    subtotal: number;
    discount: number;
    total_amount: number;
    amount_paid: number;
    change_amount: number;
    created_at: string;
  };

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: payload.area,
    action_type: "POS_CHECKOUT",
    action_label: `Transaksi POS ${payload.area.toUpperCase()} #${rpcResult.invoice_number} (Rp ${Number(
      rpcResult.total_amount
    ).toLocaleString("id-ID")})`,
    entity_type: "transaction",
    entity_id: rpcResult.invoice_number,
    details: {
      transaction_id: rpcResult.transaction_id,
      invoice_number: rpcResult.invoice_number,
      customer_name: payload.customer_name.trim() || "Pelanggan Umum",
      order_type: payload.order_type,
      payment_method: payload.payment_method,
      subtotal: Number(rpcResult.subtotal),
      discount: Number(rpcResult.discount),
      total_amount: Number(rpcResult.total_amount),
      amount_paid: Number(rpcResult.amount_paid),
      change_amount: Number(rpcResult.change_amount),
      items_count: payload.items.length,
      items: payload.items.map(
        (i) => `${i.qty}x ${i.item_name} (${i.unit_name})`
      ),
    },
  });

  const receipt: ReceiptData = {
    transaction_id: rpcResult.transaction_id,
    invoice_number: rpcResult.invoice_number,
    area: payload.area,
    cashier_name: profile.full_name,
    customer_name: payload.customer_name.trim() || "Pelanggan Umum",
    order_type: payload.order_type,
    payment_method: payload.payment_method,
    subtotal: Number(rpcResult.subtotal),
    discount: Number(rpcResult.discount),
    total_amount: Number(rpcResult.total_amount),
    amount_paid: Number(rpcResult.amount_paid),
    change_amount: Number(rpcResult.change_amount),
    notes: payload.notes,
    created_at: rpcResult.created_at || new Date().toISOString(),
    items: payload.items.map((line) => ({
      item_name: line.item_name,
      unit_name: line.unit_name,
      qty: Number(line.qty),
      unit_price: Number(line.unit_price),
      subtotal: Number(line.qty) * Number(line.unit_price),
      item_notes: line.packaging_name
        ? [line.item_notes, `Kemasan: ${line.packaging_name}`]
            .filter(Boolean)
            .join(" • ")
        : line.item_notes,
    })),
  };

  return {
    success: true,
    message: `Transaksi ${receipt.invoice_number} berhasil diproses!`,
    receipt,
  };
}

export async function voidPosTransactionAction(payload: {
  transaction_id: string;
  reason: string;
}): Promise<{
  success: boolean;
  message: string;
}> {
  const profile = await getCurrentProfile();
  const cleanReason = (payload.reason || "").trim();

  if (cleanReason.length < 3) {
    return {
      success: false,
      message: "Alasan VOID / pembatalan transaksi wajib diisi (minimal 3 karakter).",
    };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabase =
    supabaseUrl && serviceRoleKey
      ? createSupabaseAdmin(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : await createClient();

  const { data: trx, error: fetchErr } = await supabase
    .from("transactions")
    .select(
      `
        *,
        items:transaction_items(
          *,
          item:items(id, name, sku, base_unit)
        )
      `
    )
    .eq("id", payload.transaction_id)
    .single();

  if (fetchErr || !trx) {
    return {
      success: false,
      message: "Data transaksi tidak ditemukan.",
    };
  }

  if (isTransactionVoided(trx.notes)) {
    return {
      success: false,
      message: `Transaksi ${trx.invoice_number} sudah berstatus VOID sebelumnya.`,
    };
  }

  // 1. Kembalikan seluruh potongan stok (produk langsung, bahan baku BOM, maupun kemasan pouch)
  // berdasarkan riwayat stock_movements yang merujuk ke transaction_id ini
  const { data: saleMovements } = await supabase
    .from("stock_movements")
    .select("*")
    .eq("reference_id", trx.id)
    .eq("type", "sale");

  let restoredStockCount = 0;

  if (saleMovements && saleMovements.length > 0) {
    for (const mv of saleMovements) {
      const qtyToRestore = Math.abs(Number(mv.qty_change) || 0);
      if (qtyToRestore <= 0) continue;

      const { data: targetItem } = await supabase
        .from("items")
        .select("id, name, stock_qty, base_unit, area")
        .eq("id", mv.item_id)
        .single();

      if (targetItem) {
        const nextStock = Number(targetItem.stock_qty || 0) + qtyToRestore;
        await supabase
          .from("items")
          .update({
            stock_qty: nextStock,
            updated_at: new Date().toISOString(),
          })
          .eq("id", targetItem.id);

        await supabase.from("stock_movements").insert({
          area: targetItem.area || mv.area,
          item_id: targetItem.id,
          type: "in",
          qty_change: qtyToRestore,
          reference_id: trx.id,
          notes: `Pengembalian stok VOID Struk #${trx.invoice_number} (${cleanReason}) oleh ${profile.full_name}`,
          created_by: profile.id,
        });

        restoredStockCount++;
      }
    }
  }

  // 2. Tandai transaksi sebagai VOID di kolom notes
  const voidedNotes = encodeVoidTransactionNotes(trx.notes, {
    reason: cleanReason,
    voidedBy: `${profile.full_name} (${profile.role.toUpperCase()})`,
    voidedAt: new Date().toISOString(),
  });

  const { error: updErr } = await supabase
    .from("transactions")
    .update({
      notes: voidedNotes,
    })
    .eq("id", trx.id);

  if (updErr) {
    return {
      success: false,
      message: `Gagal memproses VOID: ${updErr.message}`,
    };
  }

  // 3. Catat ke Log Aktivitas User (Audit Trail)
  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: trx.area,
    action_type: "POS_VOID",
    action_label: `VOID / Cancel Transaksi #${trx.invoice_number} (Rp ${Number(
      trx.total_amount
    ).toLocaleString("id-ID")}) • Alasan: ${cleanReason}`,
    entity_type: "transaction",
    entity_id: trx.invoice_number,
    status: "warning",
    details: {
      transaction_id: trx.id,
      invoice_number: trx.invoice_number,
      customer_name: trx.customer_name,
      void_reason: cleanReason,
      voided_by: profile.full_name,
      voided_role: profile.role,
      original_total_amount: Number(trx.total_amount),
      restored_stock_movements: restoredStockCount,
      items: (trx.items || []).map(
        (ti: {
          qty: number;
          unit_name: string;
          item?: { name?: string };
        }) => `${ti.qty}x ${ti.item?.name || "Item"} (${ti.unit_name})`
      ),
    },
  });

  revalidatePath("/pos");
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  revalidatePath("/activity-logs");

  return {
    success: true,
    message: `Transaksi #${trx.invoice_number} berhasil di-VOID (Dibatalkan) dan ${restoredStockCount} mutasi stok/bahan baku telah dikembalikan.`,
  };
}

// ============================================================================
// CHECK-IN KASIR (VERIFIKASI WAJAH + KAS STARTING) & SETTLEMENT CLOSING BAR
// ============================================================================

function getAdminOrServerClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceRoleKey) {
    return createSupabaseAdmin(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return null;
}

export interface AreaSettlementSummary {
  bills: number;
  items: number;
  cash: number;
  transfer: number;
  qris: number;
  omzet: number;
}

export interface SettlementRecapData {
  shift_id: string;
  area: BusinessArea;
  cashier_name: string;
  checked_in_at: string;
  closed_at: string;
  starting_cash: number;
  bar_summary: AreaSettlementSummary;
  roastery_summary: AreaSettlementSummary;
  total_bills: number;
  total_items: number;
  total_cash: number;
  total_transfer: number;
  total_qris: number;
  total_omzet: number;
  expected_drawer_cash: number;
  actual_drawer_cash: number;
  cash_variance: number;
  closing_notes: string;
}

export async function checkInCashierShiftAction(payload: {
  area: BusinessArea;
  cashier_name: string;
  starting_cash: number;
  face_photo_base64: string;
}): Promise<{
  success: boolean;
  message: string;
  shift?: CashierShift;
}> {
  const profile = await getCurrentProfile();
  const cleanName = (payload.cashier_name || "").trim();

  if (cleanName.length < 2) {
    return {
      success: false,
      message: "Nama kasir yang bertugas wajib diisi (minimal 2 karakter).",
    };
  }

  if (!payload.face_photo_base64 || !payload.face_photo_base64.startsWith("data:image")) {
    return {
      success: false,
      message: "Verifikasi kamera wajah wajib diambil sebelum Check-In kasir.",
    };
  }

  const startingCash = Math.max(0, Number(payload.starting_cash) || 0);
  const client = getAdminOrServerClient() || (await createClient());
  const nowIso = new Date().toISOString();

  // Cek apakah masih ada shift berstatus open di area ini
  const { data: openShift, error: openErr } = await client
    .from("cashier_shifts")
    .select("*")
    .eq("area", payload.area)
    .eq("status", "open")
    .order("checked_in_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!openErr && openShift) {
    return {
      success: false,
      message: `Masih ada sesi aktif atas nama "${openShift.cashier_name}". Lakukan Settlement Closing terlebih dahulu sebelum Check-In baru.`,
    };
  }

  let createdShift: CashierShift | null = null;

  if (!openErr) {
    const { data: inserted, error: insErr } = await client
      .from("cashier_shifts")
      .insert({
        area: payload.area,
        cashier_user_id: profile.id,
        cashier_name: cleanName,
        status: "open",
        starting_cash: startingCash,
        checkin_face_photo: payload.face_photo_base64,
        checked_in_at: nowIso,
      })
      .select("*")
      .single();

    if (!insErr && inserted) {
      createdShift = inserted as unknown as CashierShift;
    }
  }

  // Fallback jika tabel cashier_shifts belum di-migrasi di Supabase
  if (!createdShift) {
    createdShift = {
      id: `SHIFT-${Date.now()}`,
      area: payload.area,
      cashier_user_id: profile.id,
      cashier_name: cleanName,
      status: "open",
      starting_cash: startingCash,
      checkin_face_photo: payload.face_photo_base64,
      checked_in_at: nowIso,
      closed_at: null,
      closed_by_name: null,
      closing_face_photo: null,
      total_bills: 0,
      total_items: 0,
      total_cash: 0,
      total_transfer: 0,
      total_qris: 0,
      total_omzet: 0,
      expected_drawer_cash: startingCash,
      actual_drawer_cash: 0,
      cash_variance: 0,
      closing_notes: null,
      created_at: nowIso,
    };
  }

  await logUserActivity({
    user_id: profile.id,
    user_name: cleanName,
    user_role: profile.role,
    area: payload.area,
    action_type: "SHIFT_CHECKIN",
    action_label: `Check-In Kasir ${payload.area.toUpperCase()}: ${cleanName} (Kas Starting: Rp ${startingCash.toLocaleString("id-ID")})`,
    entity_type: "shift",
    entity_id: createdShift.id,
    details: {
      shift_id: createdShift.id,
      cashier_name: cleanName,
      starting_cash: startingCash,
      checked_in_at: nowIso,
      face_verified: true,
      checkin_face_photo: payload.face_photo_base64,
    },
  });

  revalidatePath("/pos");
  revalidatePath("/activity-logs");

  return {
    success: true,
    message: `Check-In berhasil! Kasir "${cleanName}" siap bertugas dengan Kas Starting Rp ${startingCash.toLocaleString("id-ID")}.`,
    shift: createdShift,
  };
}

export async function settleCashierShiftAction(payload: {
  shift_id: string;
  area: BusinessArea;
  cashier_name: string;
  checked_in_at: string;
  starting_cash: number;
  actual_drawer_cash: number;
  closing_notes: string;
  closing_face_photo?: string | null;
}): Promise<{
  success: boolean;
  message: string;
  recap?: SettlementRecapData;
}> {
  const profile = await getCurrentProfile();
  const client = getAdminOrServerClient() || (await createClient());
  const closedAt = new Date().toISOString();

  // Hitung rekapitulasi SELURUH transaksi aktif (BAR & ROASTERY, non-VOID) sejak waktu Check-In shift ini
  // Pemisahan BAR vs ROASTERY dilakukan PER-ITEM (berdasarkan item.area) sehingga transaksi campuran
  // dalam 1 bill tetap tercatat terpisah sesuai pembukuan unit usahanya.
  const { data: shiftTrxs } = await client
    .from("transactions")
    .select(
      `
        id, area, total_amount, payment_method, notes, created_at,
        items:transaction_items(
          qty,
          subtotal,
          item:items(area)
        )
      `
    )
    .gte("created_at", payload.checked_in_at)
    .lte("created_at", closedAt);

  const barSummary: AreaSettlementSummary = {
    bills: 0,
    items: 0,
    cash: 0,
    transfer: 0,
    qris: 0,
    omzet: 0,
  };
  const roasterySummary: AreaSettlementSummary = {
    bills: 0,
    items: 0,
    cash: 0,
    transfer: 0,
    qris: 0,
    omzet: 0,
  };

  let uniqueTotalBills = 0;

  for (const trx of shiftTrxs || []) {
    if (isTransactionVoided(trx.notes)) continue;
    uniqueTotalBills += 1;

    const totalAmt = Number(trx.total_amount) || 0;
    const lineItems =
      (trx.items as unknown as {
        qty: number;
        subtotal: number;
        item?: { area?: string } | { area?: string }[] | null;
      }[]) || [];

    let barQty = 0;
    let rstQty = 0;
    let barLineSub = 0;
    let rstLineSub = 0;

    for (const li of lineItems) {
      const qty = Number(li.qty) || 0;
      const sub = Number(li.subtotal) || 0;
      const itemRef = Array.isArray(li.item) ? li.item[0] : li.item;
      const itemArea = itemRef?.area || trx.area;

      if (itemArea === "roastery") {
        rstQty += qty;
        rstLineSub += sub;
      } else {
        barQty += qty;
        barLineSub += sub;
      }
    }

    const hasBar = barQty > 0;
    const hasRst = rstQty > 0;

    let barAmt = 0;
    let rstAmt = 0;

    if (hasBar && hasRst) {
      const lineSum = barLineSub + rstLineSub;
      if (lineSum > 0) {
        rstAmt = Math.round((totalAmt * rstLineSub) / lineSum);
        barAmt = totalAmt - rstAmt;
      } else {
        if (trx.area === "roastery") rstAmt = totalAmt;
        else barAmt = totalAmt;
      }
      barSummary.bills += 1;
      roasterySummary.bills += 1;
    } else if (hasRst || (!hasBar && trx.area === "roastery")) {
      rstAmt = totalAmt;
      roasterySummary.bills += 1;
    } else {
      barAmt = totalAmt;
      barSummary.bills += 1;
    }

    barSummary.items += barQty;
    roasterySummary.items += rstQty;

    if (trx.payment_method === "cash") {
      barSummary.cash += barAmt;
      roasterySummary.cash += rstAmt;
    } else if (trx.payment_method === "transfer") {
      barSummary.transfer += barAmt;
      roasterySummary.transfer += rstAmt;
    } else if (trx.payment_method === "qris") {
      barSummary.qris += barAmt;
      roasterySummary.qris += rstAmt;
    }
  }

  barSummary.omzet = barSummary.cash + barSummary.transfer + barSummary.qris;
  roasterySummary.omzet =
    roasterySummary.cash + roasterySummary.transfer + roasterySummary.qris;

  const totalBills = uniqueTotalBills;
  const totalItems = barSummary.items + roasterySummary.items;
  const totalCash = barSummary.cash + roasterySummary.cash;
  const totalTransfer = barSummary.transfer + roasterySummary.transfer;
  const totalQris = barSummary.qris + roasterySummary.qris;
  const totalOmzet = barSummary.omzet + roasterySummary.omzet;
  const startingCash = Math.max(0, Number(payload.starting_cash) || 0);
  const expectedDrawerCash = startingCash + totalCash;
  const actualDrawerCash = Math.max(0, Number(payload.actual_drawer_cash) || 0);
  const cashVariance = actualDrawerCash - expectedDrawerCash;

  // Update di tabel cashier_shifts jika UUID valid
  if (!payload.shift_id.startsWith("SHIFT-")) {
    await client
      .from("cashier_shifts")
      .update({
        status: "closed",
        closed_at: closedAt,
        closed_by_name: payload.cashier_name || profile.full_name,
        closing_face_photo: payload.closing_face_photo || null,
        total_bills: totalBills,
        total_items: totalItems,
        total_cash: totalCash,
        total_transfer: totalTransfer,
        total_qris: totalQris,
        total_omzet: totalOmzet,
        expected_drawer_cash: expectedDrawerCash,
        actual_drawer_cash: actualDrawerCash,
        cash_variance: cashVariance,
        closing_notes: payload.closing_notes.trim() || null,
        updated_at: closedAt,
      })
      .eq("id", payload.shift_id);
  }

  const recap: SettlementRecapData = {
    shift_id: payload.shift_id,
    area: payload.area,
    cashier_name: payload.cashier_name,
    checked_in_at: payload.checked_in_at,
    closed_at: closedAt,
    starting_cash: startingCash,
    bar_summary: barSummary,
    roastery_summary: roasterySummary,
    total_bills: totalBills,
    total_items: totalItems,
    total_cash: totalCash,
    total_transfer: totalTransfer,
    total_qris: totalQris,
    total_omzet: totalOmzet,
    expected_drawer_cash: expectedDrawerCash,
    actual_drawer_cash: actualDrawerCash,
    cash_variance: cashVariance,
    closing_notes: payload.closing_notes.trim(),
  };

  await logUserActivity({
    user_id: profile.id,
    user_name: payload.cashier_name || profile.full_name,
    user_role: profile.role,
    area: payload.area,
    action_type: "SHIFT_SETTLEMENT",
    action_label: `Settlement Closing ${payload.area.toUpperCase()} (${payload.cashier_name}): ${totalBills} Bill, ${totalItems} Item, Omzet Rp ${totalOmzet.toLocaleString("id-ID")}`,
    entity_type: "shift",
    entity_id: payload.shift_id,
    details: {
      ...recap,
      ...(payload.closing_face_photo
        ? { closing_face_photo: payload.closing_face_photo }
        : {}),
    },
  });

  revalidatePath("/pos");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  revalidatePath("/activity-logs");

  return {
    success: true,
    message: `Settlement Closing berhasil dicatat (${totalBills} Bill • Omzet Rp ${totalOmzet.toLocaleString("id-ID")}).`,
    recap,
  };
}
