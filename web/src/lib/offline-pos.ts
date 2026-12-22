import type {
  BusinessArea,
  OrderType,
  PaymentMethodType,
  Transaction,
} from "@/types/database";
import type { ReceiptData } from "@/app/(app)/pos/actions";

export const WEB_OFFLINE_QUEUE_KEY = "pos_warkop_web_offline_queue_v1";

export interface OfflineCheckoutItemPayload {
  item_id: string;
  item_name: string;
  item_area: BusinessArea;
  unit_name: string;
  qty: number;
  conversion_factor: number;
  unit_price: number;
  item_notes: string;
  packaging_item_id?: string | null;
  packaging_name?: string | null;
}

export interface PendingOfflineWebTransaction {
  local_id: string;
  local_invoice_number: string;
  area: BusinessArea;
  cashier_name: string;
  customer_name: string;
  order_type: OrderType;
  subtotal: number;
  discount: number;
  total_amount: number;
  payment_method: PaymentMethodType;
  amount_paid: number;
  change_amount: number;
  notes: string;
  created_at: string;
  items: OfflineCheckoutItemPayload[];
  last_sync_error?: string | null;
}

export function loadWebOfflineQueue(): PendingOfflineWebTransaction[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(WEB_OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWebOfflineQueue(
  queue: PendingOfflineWebTransaction[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WEB_OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors
  }
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg = String(
    err instanceof Error ? err.message : err || ""
  ).toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("fetch failed") ||
    msg.includes("econnrefused") ||
    msg.includes("enotfound") ||
    msg.includes("etimedout") ||
    msg.includes("timed out") ||
    msg.includes("abort")
  );
}

export function buildLocalOfflineInvoice(area: BusinessArea, now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const dateTag = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
    now.getDate()
  )}`;
  const timeTag = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(
    now.getSeconds()
  )}`;
  const areaTag = area === "roastery" ? "RST" : "BAR";
  return `OFFLINE-${areaTag}-${dateTag}-${timeTag}`;
}

export function offlineToReceiptData(
  pending: PendingOfflineWebTransaction
): ReceiptData {
  return {
    transaction_id: pending.local_id,
    invoice_number: pending.local_invoice_number,
    area: pending.area,
    cashier_name: pending.cashier_name,
    customer_name: pending.customer_name || "Pelanggan Umum",
    order_type: pending.order_type,
    subtotal: pending.subtotal,
    discount: pending.discount,
    total_amount: pending.total_amount,
    payment_method: pending.payment_method,
    amount_paid: pending.amount_paid,
    change_amount: pending.change_amount,
    notes: pending.notes
      ? `${pending.notes} • [OFFLINE - MENUNGGU SINKRON]`
      : "[OFFLINE - MENUNGGU SINKRON]",
    created_at: pending.created_at,
    items: pending.items.map((it) => ({
      item_name: it.item_name,
      unit_name: it.unit_name,
      qty: it.qty,
      unit_price: it.unit_price,
      subtotal: it.qty * it.unit_price,
      item_notes: it.packaging_name
        ? [it.item_notes, `Kemasan: ${it.packaging_name}`]
            .filter(Boolean)
            .join(" • ")
        : it.item_notes,
    })),
  };
}

export function offlineToVirtualTransaction(
  pending: PendingOfflineWebTransaction
): Transaction {
  return {
    id: pending.local_id,
    area: pending.area,
    invoice_number: pending.local_invoice_number,
    cashier_id: null,
    customer_name: pending.customer_name || "Pelanggan Umum",
    order_type: pending.order_type,
    subtotal: pending.subtotal,
    discount: pending.discount,
    total_amount: pending.total_amount,
    payment_method: pending.payment_method,
    amount_paid: pending.amount_paid,
    change_amount: pending.change_amount,
    notes: pending.notes
      ? `${pending.notes} • [OFFLINE_PENDING]`
      : "[OFFLINE_PENDING]",
    created_at: pending.created_at,
    cashier: {
      id: "offline",
      full_name: pending.cashier_name,
      role: "kasir",
      assigned_area: pending.area,
      created_at: pending.created_at,
      updated_at: pending.created_at,
    },
    items: pending.items.map((it, idx) => ({
      id: `${pending.local_id}_item_${idx}`,
      transaction_id: pending.local_id,
      item_id: it.item_id,
      unit_name: it.unit_name,
      qty: it.qty,
      conversion_factor: it.conversion_factor,
      base_qty: it.qty * it.conversion_factor,
      unit_price: it.unit_price,
      subtotal: it.qty * it.unit_price,
      buy_price_at_sale: 0,
      item_notes: it.item_notes || null,
      item: {
        id: it.item_id,
        area: it.item_area,
        item_type: "menu_product",
        sku: "",
        barcode: null,
        name: it.item_name,
        category_id: null,
        base_unit: "pcs",
        buy_price: 0,
        sell_price: it.unit_price,
        stock_qty: 0,
        min_stock_alert: 0,
        track_stock: false,
        is_active: true,
        created_at: pending.created_at,
        updated_at: pending.created_at,
      },
    })),
  };
}
