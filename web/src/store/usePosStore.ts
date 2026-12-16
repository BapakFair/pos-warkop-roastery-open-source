"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  BusinessArea,
  Item,
  OrderType,
} from "@/types/database";

export interface AddOnOption {
  id: string;
  name: string;
  subtitle?: string;
  price: number;
}

// Sample Add-Ons / Modifiers (Silakan sesuaikan nama & harga dengan kedai Anda)
export const DRINK_ADDONS: AddOnOption[] = [
  { id: "addon-extra-shot", name: "Extra 1 Shot Espresso", price: 6000 },
  { id: "addon-oat-milk", name: "Upgrade Susu Oat", price: 8000 },
  { id: "addon-syrup-pandan", name: "Sirup Pandan", price: 4000 },
  { id: "addon-syrup-butterscotch", name: "Sirup Butterscotch", price: 4000 },
  { id: "addon-syrup-irish", name: "Sirup Irish Cream", price: 4000 },
  { id: "addon-whipped-cream", name: "Whipped Cream", price: 5000 },
  { id: "addon-jelly-coffee", name: "Coffee Jelly", price: 4000 },
];

export interface CartLine {
  lineId: string;
  item: Item;
  unit_name: string;
  conversion_factor: number;
  qty: number;
  printed_qty?: number;
  base_unit_price: number;
  unit_price: number;
  item_notes: string;
  addons?: AddOnOption[];
  packaging_item_id?: string | null;
  packaging_name?: string | null;
}

export interface SavedOpenBill {
  billId: string;
  area: BusinessArea;
  billLabel: string;
  customerName: string;
  orderType: OrderType;
  discount: number;
  notes: string;
  lines: CartLine[];
  savedAt: string;
}

interface AreaCartState {
  lines: CartLine[];
  customerName: string;
  orderType: OrderType;
  discount: number;
  notes: string;
  activeOpenBillId: string | null;
}

interface PosState {
  carts: Record<BusinessArea, AreaCartState>;
  openBills: SavedOpenBill[];
  addToCart: (
    area: BusinessArea,
    payload: {
      item: Item;
      unit_name: string;
      conversion_factor: number;
      base_unit_price: number;
      qty?: number;
      item_notes?: string;
      addons?: AddOnOption[];
      packaging_item_id?: string | null;
      packaging_name?: string | null;
    }
  ) => void;
  updateLineQty: (area: BusinessArea, lineId: string, nextQty: number) => void;
  updateLineNotes: (area: BusinessArea, lineId: string, notes: string) => void;
  updateLineAddons: (
    area: BusinessArea,
    lineId: string,
    addons: AddOnOption[]
  ) => void;
  updateLinePrice: (area: BusinessArea, lineId: string, price: number) => void;
  removeLine: (area: BusinessArea, lineId: string) => void;
  clearCart: (area: BusinessArea) => void;
  setCustomerName: (area: BusinessArea, name: string) => void;
  setOrderType: (area: BusinessArea, orderType: OrderType) => void;
  setDiscount: (area: BusinessArea, discount: number) => void;
  setOrderNotes: (area: BusinessArea, notes: string) => void;
  saveCurrentAsOpenBill: (area: BusinessArea, billLabel: string) => SavedOpenBill | null;
  resumeOpenBill: (billId: string) => SavedOpenBill | null;
  deleteOpenBill: (billId: string) => void;
  markOpenBillLinesPrinted: (billId: string, lineIds?: string[]) => void;
}

// Hitung harga efektif jika item memiliki Tiered Pricing (Harga Grosir Roastery)
function computeEffectiveUnitPrice(
  item: Item,
  unitName: string,
  baseUnitPrice: number,
  qty: number,
  conversionFactor: number,
  addons: AddOnOption[] = []
): number {
  const addonsTotal = addons.reduce((s, a) => s + Number(a.price || 0), 0);
  const tiers = item.price_tiers || [];
  if (tiers.length === 0) return baseUnitPrice + addonsTotal;

  // Urutkan tier dari min_qty terbesar ke terkecil
  const sortedTiers = [...tiers].sort(
    (a, b) => Number(b.min_qty) - Number(a.min_qty)
  );
  const matchedTier = sortedTiers.find((t) => qty >= Number(t.min_qty));
  if (!matchedTier) return baseUnitPrice + addonsTotal;

  const tierPrice = Number(matchedTier.price_per_unit);
  if (item.base_unit === "gram" && conversionFactor !== 1000 && tierPrice > 10000) {
    const scaled = Math.round((tierPrice * conversionFactor) / 1000);
    return Math.min(baseUnitPrice, scaled) + addonsTotal;
  }
  return Math.min(baseUnitPrice, tierPrice) + addonsTotal;
}

const initialUnifiedCart = (): AreaCartState => ({
  lines: [],
  customerName: "Pelanggan Umum",
  orderType: "dine_in",
  discount: 0,
  notes: "",
  activeOpenBillId: null,
});

const syncUnifiedCarts = (nextCart: AreaCartState): Record<BusinessArea, AreaCartState> => ({
  bar: nextCart,
  roastery: nextCart,
});

export const usePosStore = create<PosState>()(
  persist(
    (set, get) => ({
      carts: syncUnifiedCarts(initialUnifiedCart()),
      openBills: [],

      addToCart: (_area, payload) =>
        set((state) => {
          const currentCart = state.carts.bar;
          const addQty = payload.qty ?? 1;
          const notes = (payload.item_notes || "").trim();
          const addons = payload.addons || [];
          const addonsKey = addons
            .map((a) => a.id)
            .sort()
            .join(",");
          const packId = payload.packaging_item_id || null;
          const lineId = `${payload.item.id}::${payload.unit_name}::${notes}::${addonsKey}::${packId || ""}`;

          const existingIdx = currentCart.lines.findIndex(
            (l) => l.lineId === lineId
          );

          let nextLines: CartLine[];
          if (existingIdx > -1) {
            nextLines = currentCart.lines.map((line, idx) => {
              if (idx !== existingIdx) return line;
              const nextQty = line.qty + addQty;
              const nextUnitPrice = computeEffectiveUnitPrice(
                line.item,
                line.unit_name,
                line.base_unit_price,
                nextQty,
                line.conversion_factor,
                line.addons || []
              );
              return {
                ...line,
                qty: nextQty,
                unit_price: nextUnitPrice,
              };
            });
          } else {
            const effectivePrice = computeEffectiveUnitPrice(
              payload.item,
              payload.unit_name,
              payload.base_unit_price,
              addQty,
              payload.conversion_factor,
              addons
            );
            nextLines = [
              ...currentCart.lines,
              {
                lineId,
                item: payload.item,
                unit_name: payload.unit_name,
                conversion_factor: payload.conversion_factor,
                qty: addQty,
                printed_qty: 0,
                base_unit_price: payload.base_unit_price,
                unit_price: effectivePrice,
                item_notes: notes,
                addons,
                packaging_item_id: packId,
                packaging_name: payload.packaging_name || null,
              },
            ];
          }

          return {
            carts: syncUnifiedCarts({
              ...currentCart,
              lines: nextLines,
            }),
          };
        }),

      updateLineQty: (_area, lineId, nextQty) =>
        set((state) => {
          const currentCart = state.carts.bar;
          if (nextQty <= 0) {
            return {
              carts: syncUnifiedCarts({
                ...currentCart,
                lines: currentCart.lines.filter((l) => l.lineId !== lineId),
              }),
            };
          }

          const nextLines = currentCart.lines.map((line) => {
            if (line.lineId !== lineId) return line;
            const effectivePrice = computeEffectiveUnitPrice(
              line.item,
              line.unit_name,
              line.base_unit_price,
              nextQty,
              line.conversion_factor,
              line.addons || []
            );
            return {
              ...line,
              qty: nextQty,
              printed_qty: Math.min(line.printed_qty || 0, nextQty),
              unit_price: effectivePrice,
            };
          });

          return {
            carts: syncUnifiedCarts({
              ...currentCart,
              lines: nextLines,
            }),
          };
        }),

      updateLineNotes: (_area, lineId, notes) =>
        set((state) => {
          const currentCart = state.carts.bar;
          return {
            carts: syncUnifiedCarts({
              ...currentCart,
              lines: currentCart.lines.map((l) =>
                l.lineId === lineId ? { ...l, item_notes: notes } : l
              ),
            }),
          };
        }),

      updateLineAddons: (_area, lineId, addons) =>
        set((state) => {
          const currentCart = state.carts.bar;
          return {
            carts: syncUnifiedCarts({
              ...currentCart,
              lines: currentCart.lines.map((l) => {
                if (l.lineId !== lineId) return l;
                const nextPrice = computeEffectiveUnitPrice(
                  l.item,
                  l.unit_name,
                  l.base_unit_price,
                  l.qty,
                  l.conversion_factor,
                  addons
                );
                return {
                  ...l,
                  addons,
                  unit_price: nextPrice,
                };
              }),
            }),
          };
        }),

      updateLinePrice: (_area, lineId, price) =>
        set((state) => {
          const currentCart = state.carts.bar;
          return {
            carts: syncUnifiedCarts({
              ...currentCart,
              lines: currentCart.lines.map((l) =>
                l.lineId === lineId ? { ...l, unit_price: Math.max(0, price) } : l
              ),
            }),
          };
        }),

      removeLine: (_area, lineId) =>
        set((state) => {
          const currentCart = state.carts.bar;
          return {
            carts: syncUnifiedCarts({
              ...currentCart,
              lines: currentCart.lines.filter((l) => l.lineId !== lineId),
            }),
          };
        }),

      clearCart: (_area) =>
        set((state) => {
          const activeBillId = state.carts.bar.activeOpenBillId;
          return {
            carts: syncUnifiedCarts(initialUnifiedCart()),
            openBills: activeBillId
              ? state.openBills.filter((b) => b.billId !== activeBillId)
              : state.openBills,
          };
        }),

      setCustomerName: (_area, customerName) =>
        set((state) => ({
          carts: syncUnifiedCarts({ ...state.carts.bar, customerName }),
        })),

      setOrderType: (_area, orderType) =>
        set((state) => ({
          carts: syncUnifiedCarts({ ...state.carts.bar, orderType }),
        })),

      setDiscount: (_area, discount) =>
        set((state) => ({
          carts: syncUnifiedCarts({
            ...state.carts.bar,
            discount: Math.max(0, discount),
          }),
        })),

      setOrderNotes: (_area, notes) =>
        set((state) => ({
          carts: syncUnifiedCarts({ ...state.carts.bar, notes }),
        })),

      saveCurrentAsOpenBill: (_area, billLabel) => {
        const state = get();
        const cart = state.carts.bar;
        if (cart.lines.length === 0) return null;

        const billArea: BusinessArea = cart.lines.every(
          (l) => l.item.area === "roastery"
        )
          ? "roastery"
          : "bar";
        const billId =
          cart.activeOpenBillId ||
          `BILL-${Date.now().toString().slice(-6)}`;
        const cleanLabel =
          billLabel.trim() ||
          (cart.customerName && cart.customerName !== "Pelanggan Umum"
            ? cart.customerName
            : `Open Bill #${state.openBills.length + 1}`);

        const bill: SavedOpenBill = {
          billId,
          area: billArea,
          billLabel: cleanLabel,
          customerName: cleanLabel,
          orderType: cart.orderType,
          discount: cart.discount,
          notes: cart.notes,
          lines: [...cart.lines],
          savedAt: new Date().toISOString(),
        };

        set((prev) => {
          const exists = prev.openBills.some((b) => b.billId === billId);
          const nextBills = exists
            ? prev.openBills.map((b) => (b.billId === billId ? bill : b))
            : [bill, ...prev.openBills];

          return {
            openBills: nextBills,
            carts: syncUnifiedCarts(initialUnifiedCart()),
          };
        });

        return bill;
      },

      resumeOpenBill: (billId) => {
        const state = get();
        const bill = state.openBills.find((b) => b.billId === billId);
        if (!bill) return null;

        set(() => ({
          carts: syncUnifiedCarts({
            lines: [...bill.lines],
            customerName: bill.customerName,
            orderType: bill.orderType,
            discount: bill.discount,
            notes: bill.notes,
            activeOpenBillId: bill.billId,
          }),
        }));

        return bill;
      },

      deleteOpenBill: (billId) =>
        set((state) => ({
          openBills: state.openBills.filter((b) => b.billId !== billId),
        })),

      markOpenBillLinesPrinted: (billId, lineIds) =>
        set((state) => {
          const idSet = lineIds && lineIds.length > 0 ? new Set(lineIds) : null;
          const markLines = (lines: CartLine[]) =>
            lines.map((l) =>
              !idSet || idSet.has(l.lineId) ? { ...l, printed_qty: l.qty } : l
            );

          const nextOpenBills = state.openBills.map((b) =>
            b.billId === billId ? { ...b, lines: markLines(b.lines) } : b
          );

          const currentCart = state.carts.bar;
          const nextCart =
            currentCart.activeOpenBillId === billId
              ? { ...currentCart, lines: markLines(currentCart.lines) }
              : currentCart;

          return {
            openBills: nextOpenBills,
            carts: syncUnifiedCarts(nextCart),
          };
        }),
    }),
    {
      name: "kopi-rahayu-pos-cart-unified-v3",
    }
  )
);
