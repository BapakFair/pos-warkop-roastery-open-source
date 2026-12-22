"use client";

import React, {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
} from "react";
import { useRouter } from "next/navigation";
import { useAreaStore } from "@/store/useAreaStore";
import {
  usePosStore,
  DRINK_ADDONS,
  type AddOnOption,
  type SavedOpenBill,
} from "@/store/usePosStore";
import { useQuickModalStore } from "@/store/useQuickModalStore";
import { CatalogCrudModals } from "@/components/inventory/CatalogCrudModals";
import { RoastingServicePanel } from "@/components/inventory/RoastingServicePanel";
import { deleteItemAction } from "@/app/(app)/inventory/actions";
import {
  formatRupiah,
  formatNumber,
  formatDateTime,
  parseVoidTransactionNotes,
} from "@/lib/utils";
import {
  processPosCheckoutAction,
  voidPosTransactionAction,
  type ReceiptData,
} from "@/app/(app)/pos/actions";
import {
  ThermalReceiptModal,
  OpenBillProductListModal,
} from "./ThermalReceipt";
import {
  ShiftCheckInModal,
  ShiftSettlementModal,
} from "./ShiftModals";
import type {
  CashierShift,
  Category,
  Item,
  ItemType,
  OrderType,
  PaymentMethodType,
  Profile,
  RoastingBatch,
  Transaction,
} from "@/types/database";
import {
  Coffee,
  Flame,
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  CreditCard,
  Banknote,
  QrCode,
  Printer,
  Keyboard,
  History,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Lock,
  Sparkles,
  Package,
  Utensils,
  ShoppingBag,
  Edit3,
  PackagePlus,
  Settings2,
  Ban,
  Eye,
  BookmarkPlus,
  FolderClock,
  UserCheck,
  Calculator,
  ClipboardList,
  Wifi,
  WifiOff,
  RefreshCw,
  CloudUpload,
} from "lucide-react";
import {
  buildLocalOfflineInvoice,
  isLikelyNetworkError,
  loadWebOfflineQueue,
  offlineToReceiptData,
  offlineToVirtualTransaction,
  saveWebOfflineQueue,
  type OfflineCheckoutItemPayload,
  type PendingOfflineWebTransaction,
} from "@/lib/offline-pos";

interface PosClientProps {
  profile: Profile;
  items: Item[];
  categories: Category[];
  todayTransactions: Transaction[];
  roastingBatches?: RoastingBatch[];
  initialOpenShifts?: CashierShift[];
}

const BAR_QUICK_NOTES = [
  "Less Sugar",
  "Normal Sugar",
  "No Sugar",
  "Less Ice",
  "Normal Ice",
  "Extra Ice",
  "Hot",
  "Extra Shot",
];

const ROASTERY_GRIND_OPTIONS = [
  "Roasted Bean",
  "Giling Halus",
  "Giling Medium",
  "Giling Kasar",
];

export function PosClient({
  profile,
  items,
  categories,
  todayTransactions,
  roastingBatches = [],
  initialOpenShifts = [],
}: PosClientProps) {
  const router = useRouter();
  const isAdmin = profile.role === "admin";
  const { activeArea, setActiveArea, areaSwitchSeq } = useAreaStore();

  const canAccessBar = true;
  const canAccessRoastery = true;

  const {
    carts,
    openBills,
    addToCart,
    updateLineQty,
    updateLineNotes,
    updateLineAddons,
    removeLine,
    clearCart,
    setCustomerName,
    setOrderType,
    setDiscount,
    setOrderNotes,
    saveCurrentAsOpenBill,
    resumeOpenBill,
    deleteOpenBill,
    markOpenBillLinesPrinted,
  } = usePosStore();

  const currentCart = carts.bar;
  const areaOpenBills = openBills;
  const checkoutArea: "bar" | "roastery" = useMemo(() => {
    if (
      currentCart.lines.length > 0 &&
      currentCart.lines.every((l) => l.item.area === "roastery")
    ) {
      return "roastery";
    }
    return "bar";
  }, [currentCart.lines]);

  // Open Bill Modal State
  const [openBillsModalOpen, setOpenBillsModalOpen] = useState(false);
  const [saveBillModalOpen, setSaveBillModalOpen] = useState(false);
  const [saveBillLabel, setSaveBillLabel] = useState("");
  const [printingOpenBillId, setPrintingOpenBillId] = useState<string | null>(
    null
  );
  const printingOpenBill = useMemo(
    () => openBills.find((b) => b.billId === printingOpenBillId) || null,
    [openBills, printingOpenBillId]
  );
  const [lastCheckoutUnprintedItems, setLastCheckoutUnprintedItems] = useState<
    ReceiptData["items"] | undefined
  >(undefined);
  const [deletingOpenBill, setDeletingOpenBill] =
    useState<SavedOpenBill | null>(null);

  // Cashier Shift Check-In & Settlement Closing State
  const [openShifts, setOpenShifts] =
    useState<CashierShift[]>(initialOpenShifts);
  const [checkInModalOpen, setCheckInModalOpen] = useState(false);
  const [settlementModalOpen, setSettlementModalOpen] = useState(false);
  const voluntarySettlementDoneRef = useRef(false);

  // Offline-First Queue & Auto/Manual Sync State
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [offlineQueue, setOfflineQueue] = useState<
    PendingOfflineWebTransaction[]
  >([]);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const [offlineQueueModalOpen, setOfflineQueueModalOpen] = useState(false);
  const syncingRef = useRef(false);

  const activeBarShift = useMemo(
    () => openShifts.find((s) => s.area === "bar" && s.status === "open") || null,
    [openShifts]
  );

  // Cek apakah shift sebelumnya berasal dari hari yang lalu (wajib settlement dulu)
  const isPreviousDayShiftUnsettled = useMemo(() => {
    if (!activeBarShift) return false;
    const shiftDate = new Date(activeBarShift.checked_in_at)
      .toISOString()
      .slice(0, 10);
    const todayDate = new Date().toISOString().slice(0, 10);
    return shiftDate !== todayDate;
  }, [activeBarShift]);

  // Untuk akun kasir Bar (non-admin): wajib Check-In atau Settlement dulu sebelum input transaksi
  useEffect(() => {
    if (isAdmin) return;
    if (isPreviousDayShiftUnsettled) {
      setSettlementModalOpen(true);
    } else if (!activeBarShift && !voluntarySettlementDoneRef.current) {
      setCheckInModalOpen(true);
    }
  }, [isAdmin, activeBarShift, isPreviousDayShiftUnsettled]);

  // View toggle: 'pos', 'history', or 'roasting_service'
  const [viewMode, setViewMode] = useState<
    "pos" | "history" | "roasting_service"
  >("pos");

  // Saat tombol AREA BAR / POS BAR atau ROASTERY / POS ROASTERY di-klik (termasuk dari Navbar atas),
  // otomatis kembali ke tampilan "Kasir Aktif" (viewMode = "pos")
  const prevSwitchSeqRef = useRef(areaSwitchSeq);
  const skipNextAreaSwitchResetRef = useRef(false);
  useEffect(() => {
    if (prevSwitchSeqRef.current !== areaSwitchSeq) {
      prevSwitchSeqRef.current = areaSwitchSeq;
      if (skipNextAreaSwitchResetRef.current) {
        skipNextAreaSwitchResetRef.current = false;
        return;
      }
      setViewMode("pos");
      setSelectedCategoryId("all");
    }
  }, [areaSwitchSeq]);

  // Mobile Tab ('catalog' | 'cart')
  const [mobileTab, setMobileTab] = useState<"catalog" | "cart">("catalog");

  // Search & Category filter
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");

  // Roastery Configurator Modal State
  const [roasteryOptionItem, setRoasteryOptionItem] = useState<Item | null>(
    null
  );
  const [selectedUnitName, setSelectedUnitName] = useState<string>("");
  const [selectedConversion, setSelectedConversion] = useState<number>(1);
  const [selectedBasePrice, setSelectedBasePrice] = useState<number>(0);
  const [selectedGrind, setSelectedGrind] = useState<string>(
    ROASTERY_GRIND_OPTIONS[0]
  );
  const [selectedPackagingId, setSelectedPackagingId] = useState<string>("");
  const [roasteryCustomNote, setRoasteryCustomNote] = useState<string>("");
  const [roasteryModalQty, setRoasteryModalQty] = useState<number>(1);

  // Payment Modal State
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethodType>("cash");
  const [amountPaidStr, setAmountPaidStr] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active Receipt Modal
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);

  // Transaction Detail & VOID / Cancel Order Modal State
  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);
  const [showVoidForm, setShowVoidForm] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  // Active line note editor in cart
  const [editingNoteLineId, setEditingNoteLineId] = useState<string | null>(
    null
  );

  // Visual Notice & Flash Feedback for Cashier (when adding, updating qty, or removing items)
  const [cartNotice, setCartNotice] = useState<{
    id: number;
    type: "add" | "remove" | "clear";
    title: string;
    subtitle: string;
  } | null>(null);
  const [flashedItemId, setFlashedItemId] = useState<string | null>(null);
  const [flashedItemType, setFlashedItemType] = useState<"add" | "remove">(
    "add"
  );
  const [cartBoxFlash, setCartBoxFlash] = useState<
    "add" | "remove" | "clear" | null
  >(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cartFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerCashierFeedback = useCallback(
    (params: {
      type: "add" | "remove" | "clear";
      itemId?: string;
      title: string;
      subtitle: string;
    }) => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (itemFlashTimerRef.current) clearTimeout(itemFlashTimerRef.current);
      if (cartFlashTimerRef.current) clearTimeout(cartFlashTimerRef.current);

      setCartNotice({
        id: Date.now(),
        type: params.type,
        title: params.title,
        subtitle: params.subtitle,
      });
      setCartBoxFlash(params.type);

      if (params.itemId) {
        setFlashedItemId(params.itemId);
        setFlashedItemType(params.type === "remove" ? "remove" : "add");
        itemFlashTimerRef.current = setTimeout(() => {
          setFlashedItemId(null);
        }, 900);
      }

      cartFlashTimerRef.current = setTimeout(() => {
        setCartBoxFlash(null);
      }, 900);

      noticeTimerRef.current = setTimeout(() => {
        setCartNotice(null);
      }, 1700);
    },
    []
  );

  // Direct Catalog CRUD & Restock Modals right on POS page
  const [crudManageMode, setCrudManageMode] = useState(false);
  const [crudItemModalOpen, setCrudItemModalOpen] = useState(false);
  const [crudEditingItem, setCrudEditingItem] = useState<Item | null>(null);
  const [crudDefaultType, setCrudDefaultType] =
    useState<ItemType>("menu_product");
  const [crudRestockModalOpen, setCrudRestockModalOpen] = useState(false);
  const [crudRestockItem, setCrudRestockItem] = useState<Item | null>(null);
  const [crudBanner, setCrudBanner] = useState<string | null>(null);

  const { activeModal, triggerSeq, clearQuickModal } = useQuickModalStore();

  useEffect(() => {
    if (!activeModal || !isAdmin) return;
    if (activeModal === "add-menu" || activeModal === "add-item") {
      setCrudEditingItem(null);
      setCrudDefaultType(activeArea === "bar" ? "menu_product" : "both");
      setCrudItemModalOpen(true);
    } else if (activeModal === "add-raw") {
      setCrudEditingItem(null);
      setCrudDefaultType("raw_material");
      setCrudItemModalOpen(true);
    } else if (activeModal === "add-stock") {
      setCrudRestockItem(null);
      setCrudRestockModalOpen(true);
    }
    clearQuickModal();
  }, [activeModal, triggerSeq, activeArea, clearQuickModal, isAdmin]);

  const handleQuickDeleteCatalogItem = async (item: Item) => {
    const ok = window.confirm(
      `Hapus item "${item.name}" dari katalog ${activeArea.toUpperCase()}?`
    );
    if (!ok) return;
    const res = await deleteItemAction(item.id);
    if (res.success) {
      setCrudBanner(res.message);
      router.refresh();
    } else {
      alert(res.message);
    }
  };

  // Filter catalog items for current area
  const sellableItems = useMemo(() => {
    if (crudManageMode) {
      return items.filter((i) => i.area === activeArea);
    }
    return items.filter(
      (i) =>
        i.area === activeArea &&
        i.is_active &&
        (i.item_type === "menu_product" || i.item_type === "both")
    );
  }, [items, activeArea, crudManageMode]);

  // Roastery packaging items (raw_material in roastery with pcs unit)
  const roasteryPackagings = useMemo(() => {
    return items.filter(
      (i) =>
        i.area === "roastery" &&
        i.is_active &&
        i.item_type === "raw_material" &&
        i.base_unit === "pcs"
    );
  }, [items]);

  const areaCategories = useMemo(() => {
    return categories.filter((c) => c.area === activeArea);
  }, [categories, activeArea]);

  const filteredCatalog = useMemo(() => {
    return sellableItems.filter((item) => {
      if (
        selectedCategoryId !== "all" &&
        item.category_id !== selectedCategoryId
      ) {
        return false;
      }
      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        const matchName = item.name.toLowerCase().includes(q);
        const matchSku = item.sku.toLowerCase().includes(q);
        const matchBarcode = (item.barcode || "").toLowerCase().includes(q);
        if (!matchName && !matchSku && !matchBarcode) return false;
      }
      return true;
    });
  }, [sellableItems, selectedCategoryId, searchQuery]);

  // Totals
  const subtotal = useMemo(() => {
    return currentCart.lines.reduce(
      (acc, l) => acc + l.qty * l.unit_price,
      0
    );
  }, [currentCart.lines]);

  const totalAmount = useMemo(() => {
    return Math.max(0, subtotal - (Number(currentCart.discount) || 0));
  }, [subtotal, currentCart.discount]);

  const totalItemsCount = useMemo(() => {
    return currentCart.lines.reduce((acc, l) => acc + l.qty, 0);
  }, [currentCart.lines]);

  // Open Payment Modal
  const openPaymentModal = useCallback(() => {
    if (currentCart.lines.length === 0) return;
    if (!isAdmin && !activeBarShift) {
      setCheckInModalOpen(true);
      return;
    }
    setErrorMsg(null);
    setPaymentMethod("cash");
    setAmountPaidStr(String(totalAmount));
    setPaymentModalOpen(true);
  }, [currentCart.lines.length, totalAmount, isAdmin, activeBarShift]);

  // Keyboard Shortcuts: F2 (Search), F8 (Pay), Esc (Close Modal), Alt+C (Clear Cart)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        setViewMode("pos");
        setMobileTab("catalog");
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === "F8") {
        e.preventDefault();
        if (currentCart.lines.length > 0 && !paymentModalOpen) {
          openPaymentModal();
        }
      } else if (e.key === "Escape") {
        if (activeReceipt) {
          setActiveReceipt(null);
        } else if (paymentModalOpen) {
          setPaymentModalOpen(false);
        } else if (roasteryOptionItem) {
          setRoasteryOptionItem(null);
        }
      } else if (e.altKey && (e.key === "c" || e.key === "C")) {
        e.preventDefault();
        clearCart(activeArea);
        triggerCashierFeedback({
          type: "clear",
          title: `Keranjang ${activeArea.toUpperCase()} Dikosongkan`,
          subtitle: "Seluruh item keranjang telah di-reset",
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeArea,
    activeReceipt,
    clearCart,
    currentCart.lines.length,
    openPaymentModal,
    paymentModalOpen,
    roasteryOptionItem,
    triggerCashierFeedback,
  ]);

  // Check if a Bar item with BOM has enough raw materials
  const checkItemAvailability = (
    item: Item
  ): { available: boolean; label: string } => {
    const recipes = item.recipes || [];
    if (recipes.length > 0) {
      for (const r of recipes) {
        const ing = items.find((i) => i.id === r.ingredient_item_id);
        if (ing && ing.track_stock && Number(ing.stock_qty) < Number(r.qty_needed)) {
          return {
            available: false,
            label: `Habis (${ing.name})`,
          };
        }
      }
      return { available: true, label: "Siap Seduh (BOM)" };
    }

    if (item.track_stock) {
      if (Number(item.stock_qty) <= 0) {
        return { available: false, label: "Stok Habis" };
      }
      return {
        available: true,
        label: `Stok: ${formatNumber(item.stock_qty)} ${item.base_unit}`,
      };
    }

    return { available: true, label: "Tersedia" };
  };

  // Handle clicking a product card in catalog
  const sortItemVariants = (item: Item) => {
    const units = item.units || [];
    if (item.area === "bar") {
      const rank = (name: string) => {
        const lower = name.toLowerCase();
        if (lower.includes("single") && lower.includes("house")) return 0;
        if (lower.includes("double") && lower.includes("house")) return 1;
        if (lower.includes("single") && lower.includes("arabika")) return 2;
        if (lower.includes("double") && lower.includes("arabika")) return 3;
        if (lower.includes("house") || lower.includes("robusta")) return 0;
        if (lower.includes("arabika")) return 1;
        return 10;
      };
      return [...units].sort((a, b) => {
        const diff = rank(a.unit_name) - rank(b.unit_name);
        if (diff !== 0) return diff;
        return Number(a.sell_price) - Number(b.sell_price);
      });
    }
    return [...units].sort(
      (a, b) => Number(a.conversion_factor) - Number(b.conversion_factor)
    );
  };

  const handleSelectProduct = (item: Item) => {
    const status = checkItemAvailability(item);
    if (!status.available) return;

    // If Roastery item or item has multi-units/variants (e.g. Espresso Based House Bean / Arabika), open configurator modal
    if (item.area === "roastery" || (item.units && item.units.length > 0)) {
      const sorted = sortItemVariants(item);
      if (sorted.length > 0) {
        const firstUnit = sorted[0];
        setSelectedUnitName(firstUnit.unit_name);
        setSelectedConversion(Number(firstUnit.conversion_factor));
        setSelectedBasePrice(Number(firstUnit.sell_price));

        // Auto-match packaging pouch only for Roastery
        if (item.area === "roastery") {
          const matchingPouch = roasteryPackagings.find((p) =>
            p.name.toLowerCase().includes(firstUnit.unit_name.toLowerCase())
          );
          setSelectedPackagingId(matchingPouch?.id || "");
        } else {
          setSelectedPackagingId("");
        }
      } else {
        setSelectedUnitName(item.base_unit);
        setSelectedConversion(1);
        setSelectedBasePrice(Number(item.sell_price));
        setSelectedPackagingId("");
      }

      setSelectedGrind(ROASTERY_GRIND_OPTIONS[0]);
      setRoasteryCustomNote("");
      setRoasteryModalQty(1);
      setRoasteryOptionItem(item);
      return;
    }

    // Standard Bar item -> directly add to cart
    addToCart(activeArea, {
      item,
      unit_name: item.base_unit,
      conversion_factor: 1,
      base_unit_price: Number(item.sell_price),
      qty: 1,
      item_notes: "",
    });
    triggerCashierFeedback({
      type: "add",
      itemId: item.id,
      title: `+1 ${item.name}`,
      subtitle: `Ditambahkan ke Keranjang ${activeArea.toUpperCase()}`,
    });
  };

  // Barcode scan / Enter key in search input
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && searchQuery.trim() !== "") {
      e.preventDefault();
      const q = searchQuery.trim().toLowerCase();
      const exactMatch = sellableItems.find(
        (i) =>
          (i.barcode && i.barcode.toLowerCase() === q) ||
          i.sku.toLowerCase() === q
      );
      if (exactMatch) {
        handleSelectProduct(exactMatch);
        setSearchQuery("");
      } else if (filteredCatalog.length === 1) {
        handleSelectProduct(filteredCatalog[0]);
        setSearchQuery("");
      }
    }
  };

  // Confirm adding Roastery or Bar Variant item from configurator modal
  const handleConfirmRoasteryModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roasteryOptionItem) return;

    const isBarVariant = roasteryOptionItem.area === "bar";
    const combinedNotes = isBarVariant
      ? roasteryCustomNote.trim()
      : [`Giling: ${selectedGrind}`, roasteryCustomNote.trim()]
          .filter(Boolean)
          .join(", ");

    const selectedPack = isBarVariant
      ? null
      : roasteryPackagings.find((p) => p.id === selectedPackagingId) || null;

    addToCart(activeArea, {
      item: roasteryOptionItem,
      unit_name: selectedUnitName,
      conversion_factor: selectedConversion,
      base_unit_price: selectedBasePrice,
      qty: roasteryModalQty,
      item_notes: combinedNotes,
      packaging_item_id: selectedPack?.id || null,
      packaging_name: selectedPack?.name || null,
    });

    triggerCashierFeedback({
      type: "add",
      itemId: roasteryOptionItem.id,
      title: `+${roasteryModalQty}x ${roasteryOptionItem.name} (${selectedUnitName})`,
      subtitle: `Ditambahkan ke Keranjang ${isBarVariant ? "BAR" : "ROASTERY"}`,
    });

    setRoasteryOptionItem(null);
  };

  // Toggle a quick note tag on a Bar cart line
  const toggleQuickNoteTag = (
    lineId: string,
    currentNotes: string,
    tag: string
  ) => {
    const parts = currentNotes
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const exists = parts.includes(tag);
    const nextParts = exists
      ? parts.filter((p) => p !== tag)
      : [...parts, tag];

    updateLineNotes(activeArea, lineId, nextParts.join(", "));
  };

  // Process Checkout
  const handleConfirmCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentCart.lines.length === 0) return;

    const paid =
      paymentMethod === "cash" ? Number(amountPaidStr) || 0 : totalAmount;

    if (paid < totalAmount) {
      setErrorMsg(
        `Jumlah uang diterima (${formatRupiah(paid)}) kurang dari total tagihan (${formatRupiah(totalAmount)}).`
      );
      return;
    }

    setIsProcessing(true);
    setErrorMsg(null);

    const checkoutItemsPayload: OfflineCheckoutItemPayload[] =
      currentCart.lines.map((l) => {
        const addonLabel =
          l.addons && l.addons.length > 0
            ? `Add-On: ${l.addons
                .map((a) => `${a.name} (+${a.price / 1000}k)`)
                .join(", ")}`
            : "";
        const combinedNotes = [addonLabel, l.item_notes]
          .filter(Boolean)
          .join(" • ");
        return {
          item_id: l.item.id,
          item_name: l.item.name,
          item_area: l.item.area,
          unit_name: l.unit_name,
          qty: l.qty,
          conversion_factor: l.conversion_factor,
          unit_price: l.unit_price,
          item_notes: combinedNotes,
          packaging_item_id: l.packaging_item_id,
          packaging_name: l.packaging_name,
        };
      });

    // Hitung item yang belum pernah dicetak ke Bar (Auto-Delta) sebelum clearCart
    const hasAnyPreviouslyPrinted = currentCart.lines.some(
      (l) => (l.printed_qty || 0) > 0
    );
    const unprintedForBar: ReceiptData["items"] | undefined =
      hasAnyPreviouslyPrinted
        ? currentCart.lines
            .map((l) => {
              const deltaQty = Math.max(0, l.qty - (l.printed_qty || 0));
              if (deltaQty <= 0) return null;
              const addonLabel =
                l.addons && l.addons.length > 0
                  ? `Add-On: ${l.addons
                      .map((a) => `${a.name} (+${a.price / 1000}k)`)
                      .join(", ")}`
                  : "";
              const combinedNotes = [
                addonLabel,
                l.item_notes,
                l.packaging_name ? `Kemasan: ${l.packaging_name}` : "",
              ]
                .filter(Boolean)
                .join(" • ");
              return {
                item_name: l.item.name,
                unit_name: l.unit_name,
                qty: deltaQty,
                unit_price: l.unit_price,
                subtotal: deltaQty * l.unit_price,
                item_notes: combinedNotes,
              };
            })
            .filter((x): x is ReceiptData["items"][number] => x !== null)
        : undefined;

    const enqueueOffline = () => {
      const now = new Date();
      const pending: PendingOfflineWebTransaction = {
        local_id: `offline_${now.getTime()}`,
        local_invoice_number: buildLocalOfflineInvoice(checkoutArea, now),
        area: checkoutArea,
        cashier_name: activeBarShift?.cashier_name || profile.full_name,
        customer_name: currentCart.customerName.trim() || "Pelanggan Umum",
        order_type: currentCart.orderType,
        subtotal,
        discount: Number(currentCart.discount) || 0,
        total_amount: totalAmount,
        payment_method: paymentMethod,
        amount_paid: paid,
        change_amount: Math.max(0, paid - totalAmount),
        notes: currentCart.notes,
        created_at: now.toISOString(),
        items: checkoutItemsPayload,
      };
      setOfflineQueue((prev) => {
        const next = [pending, ...prev];
        saveWebOfflineQueue(next);
        return next;
      });
      setIsOnline(false);
      clearCart(activeArea);
      setPaymentModalOpen(false);
      setLastCheckoutUnprintedItems(unprintedForBar);
      setActiveReceipt(offlineToReceiptData(pending));
      triggerCashierFeedback({
        type: "add",
        title: `Disimpan Offline: ${pending.local_invoice_number}`,
        subtitle: "Struk tetap bisa dicetak & otomatis sinkron saat online",
      });
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsProcessing(false);
      enqueueOffline();
      return;
    }

    try {
      const res = await processPosCheckoutAction({
        area: checkoutArea,
        customer_name: currentCart.customerName,
        order_type: currentCart.orderType,
        discount: Number(currentCart.discount) || 0,
        payment_method: paymentMethod,
        amount_paid: paid,
        notes: currentCart.notes,
        items: checkoutItemsPayload,
      });

      setIsProcessing(false);

      if (!res.success) {
        setErrorMsg(res.message);
        return;
      }

      // Clear cart, close payment modal, and open Thermal Receipt modal
      clearCart(activeArea);
      setPaymentModalOpen(false);
      setLastCheckoutUnprintedItems(unprintedForBar);
      if (res.receipt) {
        setActiveReceipt(res.receipt);
      }
      router.refresh();
    } catch (err) {
      setIsProcessing(false);
      if (isLikelyNetworkError(err)) {
        enqueueOffline();
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat memproses transaksi."
        );
      }
    }
  };

  // Convert past transaction to ReceiptData for reprint
  const handleReprintTransaction = (trx: Transaction) => {
    const voidMeta = parseVoidTransactionNotes(trx.notes);
    const receipt: ReceiptData = {
      transaction_id: trx.id,
      invoice_number: trx.invoice_number,
      area: trx.area,
      cashier_name: trx.cashier?.full_name || profile.full_name,
      customer_name: trx.customer_name || "Pelanggan Umum",
      order_type: trx.order_type,
      payment_method: trx.payment_method,
      subtotal: Number(trx.subtotal),
      discount: Number(trx.discount),
      total_amount: Number(trx.total_amount),
      amount_paid: Number(trx.amount_paid),
      change_amount: Number(trx.change_amount),
      notes: voidMeta.isVoided
        ? `[VOID: ${voidMeta.reason}] ${voidMeta.originalNotes}`.trim()
        : trx.notes || "",
      created_at: trx.created_at,
      items: (trx.items || []).map((ti) => ({
        item_name: ti.item?.name || "Item",
        unit_name: ti.unit_name,
        qty: Number(ti.qty),
        unit_price: Number(ti.unit_price),
        subtotal: Number(ti.subtotal),
        item_notes: ti.item_notes || "",
      })),
    };
    setActiveReceipt(receipt);
  };

  const openTransactionDetailModal = (trx: Transaction, openVoidDirectly = false) => {
    setSelectedTransaction(trx);
    setShowVoidForm(openVoidDirectly);
    setVoidReason("");
    setVoidError(null);
  };

  const handleConfirmVoidTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTransaction) return;

    const cleanReason = voidReason.trim();
    if (cleanReason.length < 3) {
      setVoidError("Alasan VOID wajib diisi (minimal 3 karakter).");
      return;
    }

    setVoidSubmitting(true);
    setVoidError(null);

    const res = await voidPosTransactionAction({
      transaction_id: selectedTransaction.id,
      reason: cleanReason,
    });

    setVoidSubmitting(false);

    if (!res.success) {
      setVoidError(res.message);
      return;
    }

    setCrudBanner(res.message);
    triggerCashierFeedback({
      type: "remove",
      title: `VOID: #${selectedTransaction.invoice_number}`,
      subtitle: `Alasan: ${cleanReason}`,
    });
    setSelectedTransaction(null);
    setShowVoidForm(false);
    setVoidReason("");
    router.refresh();
  };

  // Sinkronisasi Antrean Transaksi Offline (Otomatis saat Online / Manual)
  const syncOfflineQueue = useCallback(
    async (silent = false) => {
      if (syncingRef.current) return;
      const currentQueue = loadWebOfflineQueue();
      if (currentQueue.length === 0) {
        setOfflineQueue([]);
        if (!silent) {
          setCrudBanner("Tidak ada transaksi offline yang perlu disinkronkan.");
        }
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOnline(false);
        if (!silent) {
          setCrudBanner(
            "Internet masih offline. Transaksi tetap aman tersimpan di browser."
          );
        }
        return;
      }

      syncingRef.current = true;
      setIsSyncingOffline(true);
      let remaining = [...currentQueue];
      let syncedCount = 0;

      const fifoList = [...currentQueue].reverse();
      for (const pending of fifoList) {
        const syncTag = `[OFFLINE-SYNC | Ref: ${pending.local_invoice_number} | Waktu Asli: ${formatDateTime(pending.created_at)}]`;
        const mergedNotes = pending.notes.trim()
          ? `${pending.notes.trim()} • ${syncTag}`
          : syncTag;

        try {
          const res = await processPosCheckoutAction({
            area: pending.area,
            customer_name: pending.customer_name,
            order_type: pending.order_type,
            discount: pending.discount,
            payment_method: pending.payment_method,
            amount_paid: pending.amount_paid,
            notes: mergedNotes,
            items: pending.items,
          });

          if (res.success) {
            syncedCount += 1;
            remaining = remaining.filter(
              (q) => q.local_id !== pending.local_id
            );
            saveWebOfflineQueue(remaining);
            setOfflineQueue(remaining);
          } else {
            remaining = remaining.map((q) =>
              q.local_id === pending.local_id
                ? { ...q, last_sync_error: res.message }
                : q
            );
            saveWebOfflineQueue(remaining);
            setOfflineQueue(remaining);
          }
        } catch (err) {
          const errMsg =
            err instanceof Error ? err.message : "Gagal terhubung ke server.";
          remaining = remaining.map((q) =>
            q.local_id === pending.local_id
              ? { ...q, last_sync_error: errMsg }
              : q
          );
          saveWebOfflineQueue(remaining);
          setOfflineQueue(remaining);
          if (isLikelyNetworkError(err)) {
            setIsOnline(false);
            break;
          }
        }
      }

      syncingRef.current = false;
      setIsSyncingOffline(false);

      if (syncedCount > 0) {
        setIsOnline(true);
        const msg =
          remaining.length === 0
            ? `✓ ${syncedCount} transaksi offline berhasil disinkronkan ke server!`
            : `✓ ${syncedCount} tersinkron, sisa ${remaining.length} transaksi masih menunggu.`;
        setCrudBanner(msg);
        triggerCashierFeedback({
          type: "add",
          title: `Sinkronisasi Offline (${syncedCount})`,
          subtitle: msg,
        });
        router.refresh();
      } else if (!silent) {
        setCrudBanner(
          `Sinkronisasi belum berhasil (${remaining.length} transaksi masih dalam antrean).`
        );
      }
    },
    [router, triggerCashierFeedback]
  );

  useEffect(() => {
    const initialQueue = loadWebOfflineQueue();
    setOfflineQueue(initialQueue);
    const onlineNow =
      typeof navigator !== "undefined" ? navigator.onLine : true;
    setIsOnline(onlineNow);

    if (onlineNow && initialQueue.length > 0) {
      void syncOfflineQueue(true);
    }

    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineQueue(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        setIsOnline(true);
        if (loadWebOfflineQueue().length > 0) {
          void syncOfflineQueue(true);
        }
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);

    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (navigator.onLine) {
        if (loadWebOfflineQueue().length > 0) {
          void syncOfflineQueue(true);
        } else {
          setIsOnline(true);
        }
      }
    }, 20000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(interval);
    };
  }, [syncOfflineQueue]);

  const mergedTodayTransactions = useMemo(() => {
    const virtualOffline = offlineQueue.map(offlineToVirtualTransaction);
    return [...virtualOffline, ...todayTransactions];
  }, [offlineQueue, todayTransactions]);

  const areaTodayTransactions = useMemo(
    () => mergedTodayTransactions.filter((t) => t.area === activeArea),
    [mergedTodayTransactions, activeArea]
  );

  const paidAmountNum =
    paymentMethod === "cash" ? Number(amountPaidStr) || 0 : totalAmount;
  const changeAmountNum = Math.max(0, paidAmountNum - totalAmount);

  return (
    <div className="space-y-4">
      {/* Banner Status Offline & Antrean Sinkronisasi Manual/Otomatis */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-extrabold text-white shadow-sm ${
            !isOnline
              ? "border-red-900 bg-red-700"
              : "border-amber-700 bg-amber-600"
          }`}
        >
          <div className="flex items-center gap-2">
            {!isOnline ? (
              <WifiOff className="h-4 w-4 shrink-0" />
            ) : (
              <CloudUpload className="h-4 w-4 shrink-0" />
            )}
            <span>
              {!isOnline
                ? `MODE OFFLINE AKTIF — Transaksi tetap bisa diproses & cetak struk.${
                    offlineQueue.length > 0
                      ? ` (${offlineQueue.length} transaksi menunggu sinkron)`
                      : ""
                  }`
                : `${offlineQueue.length} transaksi offline siap disinkronkan ke server.`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOfflineQueueModalOpen(true)}
              className="rounded-lg bg-white/15 px-2.5 py-1.5 text-[11px] font-extrabold text-white underline-offset-2 hover:bg-white/25"
            >
              Lihat Antrean ({offlineQueue.length})
            </button>
            {offlineQueue.length > 0 && (
              <button
                type="button"
                disabled={isSyncingOffline}
                onClick={() => void syncOfflineQueue(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#1a100c] shadow-xs transition hover:bg-[#fdfbf7] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncingOffline ? "animate-spin" : ""}`}
                />
                <span>
                  {isSyncingOffline ? "Menyinkronkan..." : "Sinkron Manual"}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top Bar: POS BAR vs POS ROASTERY Switcher + Shortcut Legend + Riwayat Hari Ini */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#e2d1b5] bg-white p-3.5 shadow-xs sm:p-4 lg:flex-row lg:items-center">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          {/* Prominent POS BAR vs POS ROASTERY Switcher */}
          <div className="grid grid-cols-2 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] p-1 sm:flex">
            <button
              type="button"
              disabled={!canAccessBar}
              onClick={() => {
                setActiveArea("bar");
                setSelectedCategoryId("all");
                setViewMode("pos");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition sm:px-4 ${
                activeArea === "bar" && viewMode === "pos"
                  ? "bg-amber-600 text-white shadow-xs"
                  : canAccessBar
                    ? "text-[#523222] hover:bg-[#efe5d4]"
                    : "cursor-not-allowed opacity-40"
              }`}
            >
              <Coffee className="h-4 w-4 shrink-0" />
              <span className="truncate">POS BAR (KEDAI)</span>
              {carts.bar.lines.length > 0 && (
                <span className="rounded-full bg-white px-1.5 py-0.2 text-[10px] font-extrabold text-amber-800">
                  {carts.bar.lines.length}
                </span>
              )}
              {!canAccessBar && <Lock className="h-3 w-3 shrink-0" />}
            </button>

            <button
              type="button"
              disabled={!canAccessRoastery}
              onClick={() => {
                setActiveArea("roastery");
                setSelectedCategoryId("all");
                setViewMode("pos");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition sm:px-4 ${
                activeArea === "roastery" && viewMode === "pos"
                  ? "bg-orange-700 text-white shadow-xs"
                  : canAccessRoastery
                    ? "text-[#523222] hover:bg-[#efe5d4]"
                    : "cursor-not-allowed opacity-40"
              }`}
            >
              <Flame className="h-4 w-4 shrink-0" />
              <span className="truncate">POS ROASTERY</span>
              {carts.roastery.lines.length > 0 && (
                <span className="rounded-full bg-white px-1.5 py-0.2 text-[10px] font-extrabold text-orange-900">
                  {carts.roastery.lines.length}
                </span>
              )}
              {!canAccessRoastery && <Lock className="h-3 w-3 shrink-0" />}
            </button>
          </div>

          {/* Toggle Katalog POS vs Riwayat Transaksi Hari Ini vs Jasa Roasting */}
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-[#e2d1b5] bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode("pos")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition ${
                viewMode === "pos"
                  ? "bg-[#261710] text-white"
                  : "text-[#523222] hover:bg-[#f8f3ea]"
              }`}
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>Kasir Aktif</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("history")}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition ${
                viewMode === "history"
                  ? "bg-[#261710] text-white"
                  : "text-[#523222] hover:bg-[#f8f3ea]"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>
                Transaksi Hari Ini ({areaTodayTransactions.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setOpenBillsModalOpen(true)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold whitespace-nowrap transition ${
                areaOpenBills.length > 0
                  ? "bg-amber-100 text-amber-950 ring-1 ring-amber-400 hover:bg-amber-200"
                  : "text-[#523222] hover:bg-[#f8f3ea]"
              }`}
            >
              <FolderClock className="h-3.5 w-3.5" />
              <span>Open Bill ({areaOpenBills.length})</span>
            </button>
            {activeBarShift ? (
              <button
                type="button"
                onClick={() => setSettlementModalOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-extrabold whitespace-nowrap text-emerald-900 ring-1 ring-emerald-400 transition hover:bg-emerald-100"
              >
                <Calculator className="h-3.5 w-3.5 text-emerald-700" />
                <span>
                  Shift: {activeBarShift.cashier_name} • Settlement
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCheckInModalOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-extrabold whitespace-nowrap text-white shadow-2xs transition hover:bg-red-700"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Check-In Kasir</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setOfflineQueueModalOpen(true)}
              title="Status Koneksi & Antrean Sinkronisasi Offline"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold whitespace-nowrap transition ${
                !isOnline
                  ? "bg-red-600 text-white"
                  : offlineQueue.length > 0
                    ? "bg-amber-500 text-[#1a100c]"
                    : "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-100"
              }`}
            >
              {isSyncingOffline ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : !isOnline ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <Wifi className="h-3.5 w-3.5" />
              )}
              <span>
                {!isOnline
                  ? `Offline${offlineQueue.length > 0 ? ` (${offlineQueue.length})` : ""}`
                  : offlineQueue.length > 0
                    ? `Sync (${offlineQueue.length})`
                    : "Online"}
              </span>
            </button>
            {canAccessRoastery && (
              <button
                type="button"
                onClick={() => {
                  skipNextAreaSwitchResetRef.current = true;
                  setActiveArea("roastery");
                  setViewMode("roasting_service");
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold whitespace-nowrap transition ${
                  viewMode === "roasting_service"
                    ? "bg-orange-700 text-white shadow-2xs"
                    : "text-orange-900 hover:bg-orange-50"
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                <span>Jasa Roasting (Rp 50rb) &amp; Fee Roaster</span>
              </button>
            )}
          </div>

          {/* Tombol Cepat: + Tambah Menu / Item Katalog, + Tambah Stok, & Mode CRUD Katalog (HANYA ADMIN) */}
          {isAdmin && (
            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={() => {
                  setCrudEditingItem(null);
                  setCrudDefaultType(
                    activeArea === "bar" ? "menu_product" : "both"
                  );
                  setCrudItemModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#261710] px-2.5 py-2 text-[11px] font-extrabold text-[#fdfbf7] shadow-2xs transition hover:bg-[#3a2318] sm:px-3 sm:text-xs"
              >
                <Plus className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">+ Menu</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCrudRestockItem(null);
                  setCrudRestockModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-700 px-2.5 py-2 text-[11px] font-extrabold text-white shadow-2xs transition hover:bg-emerald-800 sm:px-3 sm:text-xs"
              >
                <PackagePlus className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">+ Stok</span>
              </button>

              <button
                type="button"
                onClick={() => setCrudManageMode(!crudManageMode)}
                className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-extrabold transition sm:px-3 sm:text-xs ${
                  crudManageMode
                    ? "border-amber-600 bg-amber-100 text-amber-950 shadow-2xs"
                    : "border-[#e2d1b5] bg-[#f8f3ea] text-[#3a2318] hover:bg-[#efe5d4]"
                }`}
              >
                <Settings2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {crudManageMode ? "Selesai CRUD" : "CRUD Katalog"}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Keyboard Shortcuts Legend */}
        <div className="hidden flex-wrap items-center gap-2 text-[11px] text-[#6f4530] xl:flex">
          <Keyboard className="h-4 w-4 text-[#b45309]" />
          <span>
            <kbd className="rounded border border-[#e2d1b5] bg-[#f8f3ea] px-1.5 py-0.5 font-mono font-bold text-[#1a100c]">
              F2
            </kbd>{" "}
            Cari / Scan
          </span>
          <span>&bull;</span>
          <span>
            <kbd className="rounded border border-[#e2d1b5] bg-[#f8f3ea] px-1.5 py-0.5 font-mono font-bold text-[#1a100c]">
              F8
            </kbd>{" "}
            Bayar
          </span>
          <span>&bull;</span>
          <span>
            <kbd className="rounded border border-[#e2d1b5] bg-[#f8f3ea] px-1.5 py-0.5 font-mono font-bold text-[#1a100c]">
              Alt+C
            </kbd>{" "}
            Reset Keranjang
          </span>
          <span>&bull;</span>
          <span>
            <kbd className="rounded border border-[#e2d1b5] bg-[#f8f3ea] px-1.5 py-0.5 font-mono font-bold text-[#1a100c]">
              Esc
            </kbd>{" "}
            Tutup Modal
          </span>
        </div>
      </div>

      {/* Semi-Transparent Cashier Action Notice Pill (Auto-dismiss, high visibility on mobile & desktop) */}
      {cartNotice && (
        <div className="pointer-events-none fixed inset-x-3 top-24 z-[100] flex justify-center sm:top-20">
          <div
            key={cartNotice.id}
            className={`flex w-full max-w-sm items-center gap-3 rounded-2xl border-2 px-4 py-3 text-white shadow-2xl backdrop-blur-md transition-all duration-200 ${
              cartNotice.type === "add"
                ? "border-emerald-300 bg-emerald-950/92 shadow-emerald-950/50"
                : cartNotice.type === "remove"
                  ? "border-red-300 bg-red-950/92 shadow-red-950/50"
                  : "border-amber-300 bg-stone-900/95 shadow-black/50"
            }`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-inner ${
                cartNotice.type === "add"
                  ? "bg-emerald-500 text-white"
                  : cartNotice.type === "remove"
                    ? "bg-red-500 text-white"
                    : "bg-amber-500 text-[#1a100c]"
              }`}
            >
              {cartNotice.type === "add" ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <Trash2 className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-extrabold tracking-wide sm:text-sm">
                {cartNotice.title}
              </div>
              <div className="truncate text-[11px] font-medium text-white/90">
                {cartNotice.subtitle}
              </div>
            </div>
          </div>
        </div>
      )}

      {crudBanner && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>{crudBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setCrudBanner(null)}
            className="rounded p-1 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 0: JASA ROASTING (RP 50RB/BATCH) & LOG FEE ROASTER (RP 10RB/BATCH) */}
      {/* ==================================================================== */}
      {viewMode === "roasting_service" && (
        <RoastingServicePanel
          profile={profile}
          items={items}
          roastingBatches={roastingBatches}
          onSuccessFeedback={(msg) => setCrudBanner(msg)}
        />
      )}

      {/* ==================================================================== */}
      {/* VIEW 1: RIWAYAT TRANSAKSI HARI INI (DETAIL, VOID / CANCEL, & CETAK STRUK) */}
      {/* ==================================================================== */}
      {viewMode === "history" && (
        <div className="rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs sm:p-5">
          <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-extrabold text-[#1a100c]">
                Riwayat Transaksi Hari Ini — Area{" "}
                {activeArea === "bar" ? "BAR (Kedai)" : "ROASTERY"}
              </h2>
              <p className="text-xs text-[#6f4530]">
                Klik pada baris/kartu transaksi untuk melihat{" "}
                <strong>Detail Transaksi</strong>, melakukan{" "}
                <strong className="text-red-700">VOID / Cancel Order</strong>{" "}
                (dengan pengembalian stok otomatis), atau{" "}
                <strong>Cetak Ulang Struk</strong>.
              </p>
            </div>
          </div>

          {/* Mobile Card View (< md) */}
          <div className="space-y-3 md:hidden">
            {areaTodayTransactions.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6f4530]">
                Belum ada transaksi hari ini di area {activeArea.toUpperCase()}.
              </div>
            ) : (
              areaTodayTransactions.map((trx) => {
                const voidMeta = parseVoidTransactionNotes(trx.notes);
                return (
                  <div
                    key={trx.id}
                    onClick={() => openTransactionDetailModal(trx, false)}
                    className={`cursor-pointer rounded-xl border p-3.5 text-xs transition active:scale-[0.99] ${
                      voidMeta.isVoided
                        ? "border-red-300 bg-red-50/40"
                        : "border-[#e2d1b5] bg-[#fdfbf7] hover:border-[#d97706]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`font-mono font-extrabold ${
                              voidMeta.isVoided
                                ? "text-red-800 line-through"
                                : "text-[#1a100c]"
                            }`}
                          >
                            {trx.invoice_number}
                          </span>
                          {voidMeta.isVoided && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-extrabold text-white uppercase">
                              <Ban className="h-3 w-3" /> VOID / BATAL
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#6f4530]">
                          {formatDateTime(trx.created_at)}
                        </div>
                      </div>
                      <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
                        {trx.payment_method}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#1a100c]">
                        {trx.customer_name}
                      </span>
                      <span className="rounded bg-[#efe5d4] px-1.5 py-0.5 text-[10px] font-semibold text-[#3a2318] uppercase">
                        {trx.order_type.replace("_", " ")}
                      </span>
                    </div>

                    {voidMeta.isVoided && (
                      <div className="mt-2 rounded-lg border border-red-200 bg-red-100/70 px-2.5 py-1.5 text-[11px] text-red-900">
                        <strong>Alasan VOID:</strong> {voidMeta.reason}
                        {voidMeta.voidedBy && (
                          <span className="block text-[10px] text-red-700">
                            Dibatalkan oleh: {voidMeta.voidedBy}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-2 space-y-1 border-t border-dashed border-[#e2d1b5] pt-2">
                      {(trx.items || []).map((ti) => (
                        <div key={ti.id} className="text-[11px] text-[#3a2318]">
                          <strong>
                            {ti.qty}x {ti.item?.name}
                          </strong>{" "}
                          ({ti.unit_name})
                          {ti.item_notes && (
                            <span className="ml-1 italic text-[#6f4530]">
                              — {ti.item_notes}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#e2d1b5] pt-2.5">
                      <span
                        className={`text-sm font-extrabold ${
                          voidMeta.isVoided
                            ? "text-red-700 line-through"
                            : "text-[#1a100c]"
                        }`}
                      >
                        {formatRupiah(trx.total_amount)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openTransactionDetailModal(trx, false);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#e2d1b5] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#3a2318]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Detail</span>
                        </button>
                        {!voidMeta.isVoided && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openTransactionDetailModal(trx, true);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            <span>VOID</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleReprintTransaction(trx);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#261710] px-2.5 py-1.5 text-[11px] font-bold text-white"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Struk</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Tablet & Desktop Table View (>= md) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2d1b5] bg-[#f8f3ea] text-[11px] font-bold text-[#523222] uppercase">
                  <th className="px-4 py-3">No. Struk / Waktu</th>
                  <th className="px-3 py-3">Pelanggan &amp; Tipe</th>
                  <th className="px-3 py-3">Detail Pesanan</th>
                  <th className="px-3 py-3">Metode &amp; Status</th>
                  <th className="px-3 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Aksi (Detail / VOID / Struk)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe5d4]">
                {areaTodayTransactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-[#6f4530]"
                    >
                      Belum ada transaksi hari ini di area{" "}
                      {activeArea.toUpperCase()}.
                    </td>
                  </tr>
                ) : (
                  areaTodayTransactions.map((trx) => {
                    const voidMeta = parseVoidTransactionNotes(trx.notes);
                    return (
                      <tr
                        key={trx.id}
                        onClick={() => openTransactionDetailModal(trx, false)}
                        className={`cursor-pointer transition ${
                          voidMeta.isVoided
                            ? "bg-red-50/40 hover:bg-red-50/70"
                            : "hover:bg-[#fdfbf7]"
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-mono font-bold ${
                                voidMeta.isVoided
                                  ? "text-red-800 line-through"
                                  : "text-[#1a100c]"
                              }`}
                            >
                              {trx.invoice_number}
                            </span>
                            {voidMeta.isVoided && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white uppercase">
                                <Ban className="h-2.5 w-2.5" /> VOID
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#6f4530]">
                            {formatDateTime(trx.created_at)}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-bold text-[#1a100c]">
                            {trx.customer_name}
                          </div>
                          <span className="inline-block rounded bg-[#efe5d4] px-1.5 py-0.5 text-[10px] font-semibold text-[#3a2318] uppercase">
                            {trx.order_type.replace("_", " ")}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="space-y-0.5">
                            {(trx.items || []).map((ti) => (
                              <div key={ti.id} className="text-[11px]">
                                <span className="font-bold">
                                  {ti.qty}x {ti.item?.name}
                                </span>{" "}
                                ({ti.unit_name})
                                {ti.item_notes && (
                                  <span className="ml-1 italic text-[#6f4530]">
                                    — {ti.item_notes}
                                  </span>
                                )}
                              </div>
                            ))}
                            {voidMeta.isVoided && (
                              <div className="mt-1 rounded bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">
                                Alasan VOID: {voidMeta.reason} ({voidMeta.voidedBy})
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
                              {trx.payment_method}
                            </span>
                            {voidMeta.isVoided ? (
                              <span className="rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-800">
                                Dibatalkan
                              </span>
                            ) : (
                              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                Sukses
                              </span>
                            )}
                          </div>
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-extrabold ${
                            voidMeta.isVoided
                              ? "text-red-700 line-through"
                              : "text-[#1a100c]"
                          }`}
                        >
                          {formatRupiah(trx.total_amount)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openTransactionDetailModal(trx, false);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#3a2318] hover:bg-[#f8f3ea]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Detail</span>
                            </button>
                            {!voidMeta.isVoided && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openTransactionDetailModal(trx, true);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-red-700"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                <span>VOID</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleReprintTransaction(trx);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#261710] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#3a2318]"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              <span>Cetak Struk</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 2: KASIR POS UTAMA (2 KOLOM DESKTOP/TABLET, TAB + FLOATING BAR MOBILE) */}
      {/* ==================================================================== */}
      {viewMode === "pos" && (
        <>
          {/* Mobile Tab Switcher (Catalog vs Cart) — Sticky on Mobile/Tablet so cashier always sees flash */}
          <div className="sticky top-[88px] z-30 grid grid-cols-2 gap-2 rounded-xl border border-[#e2d1b5] bg-white/95 p-1 shadow-sm backdrop-blur-md sm:top-[96px] lg:hidden">
            <button
              type="button"
              onClick={() => setMobileTab("catalog")}
              className={`rounded-lg py-2 text-xs font-extrabold transition ${
                mobileTab === "catalog"
                  ? "bg-[#261710] text-white"
                  : "text-[#523222]"
              }`}
            >
              Katalog Produk ({filteredCatalog.length})
            </button>
            <button
              type="button"
              onClick={() => setMobileTab("cart")}
              className={`rounded-lg py-2 text-xs font-extrabold transition-all duration-300 ${
                cartBoxFlash === "add"
                  ? "bg-emerald-600 text-white ring-2 ring-emerald-400"
                  : cartBoxFlash === "remove" || cartBoxFlash === "clear"
                    ? "bg-red-600 text-white ring-2 ring-red-400"
                    : mobileTab === "cart"
                      ? "bg-[#261710] text-white"
                      : "text-[#523222]"
              }`}
            >
              Keranjang ({totalItemsCount}) &bull; {formatRupiah(totalAmount)}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* LEFT COLUMN: PRODUCT CATALOG (7 cols on lg, 8 cols on xl) */}
            <div
              className={`space-y-4 lg:col-span-7 xl:col-span-8 ${
                mobileTab === "cart" ? "hidden lg:block" : "block"
              }`}
            >
              {/* Search & Category Pills */}
              <div className="space-y-3 rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6f4530]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder={
                      activeArea === "bar"
                        ? "Tekan [F2] untuk Cari Menu Bar / Scan Barcode lalu Enter..."
                        : "Tekan [F2] untuk Cari Roasted Bean / Bubuk / Scan Barcode..."
                    }
                    className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] py-2.5 pr-4 pl-10 text-xs font-semibold text-[#1a100c] focus:border-[#d97706] focus:ring-2 focus:ring-[#d97706]/20 focus:outline-none"
                  />
                </div>

                {/* Category Filter Pills (Horizontally scrollable on mobile, wrapped on tablet/desktop) */}
                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId("all")}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition ${
                      selectedCategoryId === "all"
                        ? activeArea === "bar"
                          ? "bg-amber-600 text-white"
                          : "bg-orange-700 text-white"
                        : "bg-[#f8f3ea] text-[#523222] hover:bg-[#efe5d4]"
                    }`}
                  >
                    Semua Kategori
                  </button>
                  {areaCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition ${
                        selectedCategoryId === cat.id
                          ? activeArea === "bar"
                            ? "bg-amber-600 text-white"
                            : "bg-orange-700 text-white"
                          : "bg-[#f8f3ea] text-[#523222] hover:bg-[#efe5d4]"
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Catalog Grid (1 col mobile, 2 cols small tablet, 3 cols tablet portrait, 2 cols lg split, 3 cols xl) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                {/* Quick Card: + Tambah Item Katalog Baru (HANYA ADMIN) */}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setCrudEditingItem(null);
                      setCrudDefaultType(
                        activeArea === "bar" ? "menu_product" : "both"
                      );
                      setCrudItemModalOpen(true);
                    }}
                    className="flex min-h-[140px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#d97706]/60 bg-[#fdfbf7] p-4 text-center transition hover:border-[#b45309] hover:bg-amber-50/50"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                      <Plus className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-xs font-extrabold text-[#1a100c]">
                        + Tambah Item Katalog ({activeArea.toUpperCase()})
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#6f4530]">
                        Tambah Menu Jual, Produk Kopi, atau Bahan Baku
                      </div>
                    </div>
                  </button>
                )}

                {filteredCatalog.map((item) => {
                  const status = checkItemAvailability(item);
                  const units = item.units || [];
                  const tiers = item.price_tiers || [];
                  const isItemFlashed = flashedItemId === item.id;
                  const matchingLines = currentCart.lines.filter(
                    (l) => l.item.id === item.id
                  );
                  const qtyInCart = matchingLines.reduce(
                    (acc, l) => acc + l.qty,
                    0
                  );
                  const primaryLine = matchingLines[0] || null;

                  return (
                    <div
                      key={item.id}
                      className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-300 ${
                        isItemFlashed
                          ? flashedItemType === "add"
                            ? "scale-[1.02] border-emerald-500 bg-emerald-50/95 shadow-lg ring-2 ring-emerald-400"
                            : "scale-[0.99] border-red-500 bg-red-50/95 shadow-lg ring-2 ring-red-400"
                          : qtyInCart > 0
                            ? "border-amber-500/80 bg-amber-50/25 shadow-xs"
                            : status.available
                              ? "border-[#e2d1b5] bg-white shadow-xs hover:border-[#d97706] hover:shadow-md"
                              : "border-red-200 bg-red-50/40"
                      }`}
                    >
                      {qtyInCart > 0 && (
                        <div
                          className={`pointer-events-none absolute -top-2 -right-2 z-10 flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-md transition-transform duration-300 ${
                            isItemFlashed && flashedItemType === "add"
                              ? "scale-125 bg-emerald-600 ring-2 ring-emerald-200"
                              : isItemFlashed && flashedItemType === "remove"
                                ? "scale-110 bg-red-600 ring-2 ring-red-200"
                                : activeArea === "bar"
                                  ? "bg-amber-600"
                                  : "bg-orange-700"
                          }`}
                        >
                          <ShoppingCart className="h-3 w-3" />
                          <span>{qtyInCart} di keranjang</span>
                        </div>
                      )}
                      <div
                        onClick={() => {
                          if (status.available) handleSelectProduct(item);
                        }}
                        className={
                          status.available
                            ? "cursor-pointer"
                            : "cursor-not-allowed opacity-70"
                        }
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-[#f8f3ea] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#6f4530]">
                            {item.sku}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              status.available
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-red-100 text-red-800"
                            }`}
                          >
                            {status.label}
                          </span>
                        </div>

                        <h3 className="mt-2 text-sm font-extrabold text-[#1a100c] group-hover:text-[#b45309]">
                          {item.name}
                        </h3>
                        <p className="text-[11px] text-[#6f4530]">
                          {item.category?.name || "Umum"}
                        </p>

                        {/* Roastery Multi-Unit & Wholesale Tier Badges */}
                        {units.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {units.map((u) => (
                              <span
                                key={u.id}
                                className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-orange-900 ring-1 ring-orange-200"
                              >
                                {u.unit_name}: {formatRupiah(u.sell_price)}
                              </span>
                            ))}
                          </div>
                        )}

                        {tiers.length > 0 && (
                          <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-900">
                            <Sparkles className="h-3 w-3" />
                            <span>
                              Harga Grosir tersedia (min.{" "}
                              {Math.min(...tiers.map((t) => Number(t.min_qty)))}{" "}
                              pack)
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Bottom Row: Price + Add to Cart OR CRUD Quick Buttons */}
                      <div className="mt-3 space-y-2 border-t border-[#f8f3ea] pt-2.5">
                        <div className="flex items-center justify-between">
                          <div>
                            {units.length > 0 ? (
                              <div className="text-xs font-extrabold text-[#1a100c]">
                                Mulai{" "}
                                {formatRupiah(
                                  Math.min(
                                    ...units.map((u) => Number(u.sell_price))
                                  )
                                )}
                              </div>
                            ) : (
                              <div className="text-sm font-extrabold text-[#1a100c]">
                                {formatRupiah(item.sell_price)}
                                <span className="text-[10px] font-normal text-[#6f4530]">
                                  /{item.base_unit}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            {isAdmin && (
                              <>
                                {/* Quick Edit Catalog Button (HANYA ADMIN) */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCrudEditingItem(item);
                                    setCrudItemModalOpen(true);
                                  }}
                                  title="Edit Item Katalog"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] text-[#523222] transition hover:bg-[#efe5d4]"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>

                                {/* Quick Restock Button (HANYA ADMIN) */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCrudRestockItem(item);
                                    setCrudRestockModalOpen(true);
                                  }}
                                  title="Tambah Stok Item Ini"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 transition hover:bg-emerald-100"
                                >
                                  <PackagePlus className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}

                            {/* Add / Inline Stepper on Catalog Card (Great for Mobile & Desktop) */}
                            {qtyInCart > 0 &&
                            matchingLines.length === 1 &&
                            primaryLine &&
                            item.area === "bar" &&
                            units.length === 0 ? (
                              <div className="inline-flex items-center rounded-xl border border-amber-500 bg-[#fdfbf7] p-0.5 shadow-2xs">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const nextQty = primaryLine.qty - 1;
                                    updateLineQty(
                                      activeArea,
                                      primaryLine.lineId,
                                      nextQty
                                    );
                                    triggerCashierFeedback({
                                      type: "remove",
                                      itemId: item.id,
                                      title:
                                        nextQty <= 0
                                          ? `Dihapus: ${item.name}`
                                          : `-1 ${item.name} (Sisa ${nextQty}x)`,
                                      subtitle:
                                        nextQty <= 0
                                          ? "Item dikeluarkan dari keranjang"
                                          : `Jumlah dikurangi di Keranjang ${activeArea.toUpperCase()}`,
                                    });
                                  }}
                                  title="Kurangi / Hapus dari Keranjang"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-red-100 text-red-700 transition hover:bg-red-200 active:scale-95"
                                >
                                  {primaryLine.qty <= 1 ? (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  ) : (
                                    <Minus className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <span className="min-w-[26px] px-1 text-center text-xs font-extrabold text-[#1a100c]">
                                  {primaryLine.qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const nextQty = primaryLine.qty + 1;
                                    updateLineQty(
                                      activeArea,
                                      primaryLine.lineId,
                                      nextQty
                                    );
                                    triggerCashierFeedback({
                                      type: "add",
                                      itemId: item.id,
                                      title: `+1 ${item.name} (Total ${nextQty}x)`,
                                      subtitle: `Ditambahkan ke Keranjang ${activeArea.toUpperCase()}`,
                                    });
                                  }}
                                  title="Tambah Jumlah"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-700 active:scale-95"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={!status.available}
                                onClick={() => handleSelectProduct(item)}
                                title="Masukkan ke Keranjang"
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-xl text-white transition active:scale-95 disabled:opacity-40 ${
                                  activeArea === "bar"
                                    ? "bg-amber-600 hover:bg-amber-700"
                                    : "bg-orange-700 hover:bg-orange-800"
                                }`}
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Expanded CRUD Action Bar when Kelola Katalog mode is ON (HANYA ADMIN) */}
                        {isAdmin && crudManageMode && (
                          <div className="flex items-center justify-between gap-1.5 border-t border-dashed border-[#e2d1b5] pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCrudEditingItem(item);
                                setCrudItemModalOpen(true);
                              }}
                              className="flex-1 rounded-lg bg-[#261710] px-2 py-1.5 text-center text-[11px] font-bold text-white hover:bg-[#3a2318]"
                            >
                              Edit Data
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCrudRestockItem(item);
                                setCrudRestockModalOpen(true);
                              }}
                              className="flex-1 rounded-lg bg-emerald-700 px-2 py-1.5 text-center text-[11px] font-bold text-white hover:bg-emerald-800"
                            >
                              + Stok
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickDeleteCatalogItem(item)}
                              className="rounded-lg bg-red-100 px-2.5 py-1.5 text-[11px] font-bold text-red-700 hover:bg-red-200"
                            >
                              Hapus
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RIGHT COLUMN: CART & CHECKOUT PANEL (5 cols on lg, 4 cols on xl) */}
            <div
              className={`lg:col-span-5 xl:col-span-4 ${
                mobileTab === "catalog" ? "hidden lg:block" : "block"
              }`}
            >
              <div
                className={`sticky top-20 flex flex-col rounded-2xl border transition-all duration-300 ${
                  cartBoxFlash === "add"
                    ? "border-emerald-500 bg-emerald-50/40 shadow-lg ring-2 ring-emerald-400"
                    : cartBoxFlash === "remove" || cartBoxFlash === "clear"
                      ? "border-red-500 bg-red-50/40 shadow-lg ring-2 ring-red-400"
                      : "border-[#e2d1b5] bg-white shadow-sm"
                }`}
              >
                {/* Cart Header */}
                <div
                  className={`flex items-center justify-between rounded-t-2xl px-4 py-3 text-white transition-colors duration-300 ${
                    cartBoxFlash === "add"
                      ? "bg-gradient-to-r from-emerald-700 to-emerald-600"
                      : cartBoxFlash === "remove" || cartBoxFlash === "clear"
                        ? "bg-gradient-to-r from-red-800 to-red-600"
                        : activeArea === "bar"
                          ? "bg-gradient-to-r from-[#261710] to-amber-900"
                          : "bg-gradient-to-r from-[#261710] to-orange-900"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <ShoppingCart className="h-4 w-4" />
                    <span className="text-xs font-extrabold tracking-wider uppercase">
                      Keranjang Belanja ({totalItemsCount})
                    </span>
                  </div>
                  {currentCart.lines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        clearCart(activeArea);
                        triggerCashierFeedback({
                          type: "clear",
                          title: "Keranjang Belanja Dikosongkan",
                          subtitle: "Seluruh item keranjang telah dihapus",
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-600/80"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Kosongkan (Alt+C)</span>
                    </button>
                  )}
                </div>

                {/* Customer & Order Type Selector (Unified BAR + ROASTERY) */}
                <div className="space-y-2.5 border-b border-[#efe5d4] bg-[#fdfbf7] p-3.5 text-xs">
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    <button
                      type="button"
                      onClick={() => setOrderType("bar", "dine_in")}
                      className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                        currentCart.orderType === "dine_in"
                          ? "bg-amber-600 text-white shadow-2xs"
                          : "border border-[#e2d1b5] bg-white text-[#523222]"
                      }`}
                    >
                      <Utensils className="h-3 w-3" />
                      <span>Dine-In</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderType("bar", "takeaway")}
                      className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                        currentCart.orderType === "takeaway"
                          ? "bg-amber-600 text-white shadow-2xs"
                          : "border border-[#e2d1b5] bg-white text-[#523222]"
                      }`}
                    >
                      <ShoppingBag className="h-3 w-3" />
                      <span>Takeaway</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOrderType("roastery", "roastery_retail")
                      }
                      className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                        currentCart.orderType === "roastery_retail"
                          ? "bg-orange-700 text-white shadow-2xs"
                          : "border border-[#e2d1b5] bg-white text-[#523222]"
                      }`}
                    >
                      <ShoppingBag className="h-3 w-3" />
                      <span>Eceran</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOrderType("roastery", "roastery_wholesale")
                      }
                      className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                        currentCart.orderType === "roastery_wholesale"
                          ? "bg-orange-700 text-white shadow-2xs"
                          : "border border-[#e2d1b5] bg-white text-[#523222]"
                      }`}
                    >
                      <Package className="h-3 w-3" />
                      <span>Grosir</span>
                    </button>
                  </div>

                  <div>
                    <input
                      type="text"
                      value={currentCart.customerName}
                      onChange={(e) =>
                        setCustomerName(activeArea, e.target.value)
                      }
                      placeholder="Nama Pelanggan / Nomor Meja..."
                      className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-1.5 text-xs font-semibold text-[#1a100c]"
                    />
                  </div>
                </div>

                {/* Cart Items List */}
                <div className="max-h-[42vh] flex-1 divide-y divide-[#efe5d4] overflow-y-auto p-3">
                  {currentCart.lines.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#6f4530]">
                      Keranjang masih kosong. Pilih produk dari katalog di
                      sebelah kiri.
                    </div>
                  ) : (
                    currentCart.lines.map((line) => {
                      const isWholesaleDiscounted =
                        line.unit_price < line.base_unit_price;
                      const isLineFlashed = flashedItemId === line.item.id;
                      return (
                        <div
                          key={line.lineId}
                          className={`rounded-xl px-2 py-2.5 transition-colors duration-300 first:pt-2 ${
                            isLineFlashed
                              ? flashedItemType === "add"
                                ? "bg-emerald-100/80 ring-1 ring-emerald-400"
                                : "bg-red-100/80 ring-1 ring-red-400"
                              : ""
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#1a100c]">
                                <span>{line.item.name}</span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                                    line.item.area === "bar"
                                      ? "bg-amber-100 text-amber-900"
                                      : "bg-orange-100 text-orange-900"
                                  }`}
                                >
                                  {line.item.area === "bar" ? "BAR" : "ROASTERY"}
                                </span>
                                {(line.printed_qty || 0) > 0 && (
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                                      (line.printed_qty || 0) >= line.qty
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-amber-200 text-amber-950"
                                    }`}
                                  >
                                    {(line.printed_qty || 0) >= line.qty
                                      ? "✓ Terkirim Bar"
                                      : `Terkirim ${line.printed_qty}/${line.qty}`}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6f4530]">
                                <span className="rounded bg-[#f8f3ea] px-1.5 py-0.5 font-bold text-[#3a2318]">
                                  {line.unit_name}
                                </span>
                                <span>@ {formatRupiah(line.unit_price)}</span>
                                {isWholesaleDiscounted && (
                                  <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-900">
                                    Harga Grosir!
                                  </span>
                                )}
                              </div>
                              {line.packaging_name && (
                                <div className="mt-0.5 text-[10px] font-semibold text-orange-800">
                                  + Kemasan: {line.packaging_name}
                                </div>
                              )}
                              {line.addons && line.addons.length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {line.addons.map((a) => (
                                    <span
                                      key={a.id}
                                      className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950"
                                    >
                                      + {a.name} ({a.price / 1000}k)
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="text-right">
                              <div className="text-xs font-extrabold text-[#1a100c]">
                                {formatRupiah(line.qty * line.unit_price)}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  removeLine(activeArea, line.lineId);
                                  triggerCashierFeedback({
                                    type: "remove",
                                    itemId: line.item.id,
                                    title: `Dihapus: ${line.item.name}`,
                                    subtitle: `${line.qty}x (${line.unit_name}) dihapus dari keranjang`,
                                  });
                                }}
                                className="mt-0.5 text-[10px] font-semibold text-red-600 hover:underline"
                              >
                                Hapus
                              </button>
                            </div>
                          </div>

                          {/* Qty Stepper + Notes Toggle */}
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <div className="flex items-center rounded-lg border border-[#e2d1b5] bg-[#fdfbf7]">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextQty = line.qty - 1;
                                  updateLineQty(
                                    activeArea,
                                    line.lineId,
                                    nextQty
                                  );
                                  triggerCashierFeedback({
                                    type: "remove",
                                    itemId: line.item.id,
                                    title:
                                      nextQty <= 0
                                        ? `Dihapus: ${line.item.name}`
                                        : `-1 ${line.item.name} (Sisa ${nextQty})`,
                                    subtitle:
                                      nextQty <= 0
                                        ? "Item dikeluarkan dari keranjang"
                                        : `Jumlah dikurangi di Keranjang ${activeArea.toUpperCase()}`,
                                  });
                                }}
                                className="px-2 py-1 text-[#3a2318] hover:bg-[#efe5d4]"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                value={line.qty}
                                onChange={(e) => {
                                  const nextQty = Math.max(
                                    1,
                                    Number(e.target.value) || 1
                                  );
                                  const isIncrease = nextQty >= line.qty;
                                  updateLineQty(
                                    activeArea,
                                    line.lineId,
                                    nextQty
                                  );
                                  triggerCashierFeedback({
                                    type: isIncrease ? "add" : "remove",
                                    itemId: line.item.id,
                                    title: `${line.item.name} -> ${nextQty}x`,
                                    subtitle: `Jumlah diperbarui di Keranjang ${activeArea.toUpperCase()}`,
                                  });
                                }}
                                className="w-11 bg-transparent text-center text-xs font-extrabold text-[#1a100c] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const nextQty = line.qty + 1;
                                  updateLineQty(
                                    activeArea,
                                    line.lineId,
                                    nextQty
                                  );
                                  triggerCashierFeedback({
                                    type: "add",
                                    itemId: line.item.id,
                                    title: `+1 ${line.item.name} (Total ${nextQty}x)`,
                                    subtitle: `Jumlah ditambah di Keranjang ${activeArea.toUpperCase()}`,
                                  });
                                }}
                                className="px-2 py-1 text-[#3a2318] hover:bg-[#efe5d4]"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setEditingNoteLineId(
                                  editingNoteLineId === line.lineId
                                    ? null
                                    : line.lineId
                                )
                              }
                              className="truncate rounded-lg border border-[#e2d1b5] bg-[#f8f3ea] px-2.5 py-1 text-[10px] font-semibold text-[#523222] hover:bg-[#efe5d4]"
                            >
                              {line.item_notes ||
                              (line.addons && line.addons.length > 0)
                                ? `${
                                    line.addons && line.addons.length > 0
                                      ? `Add-On (${line.addons.length})`
                                      : ""
                                  }${
                                    line.addons &&
                                    line.addons.length > 0 &&
                                    line.item_notes
                                      ? " • "
                                      : ""
                                  }${line.item_notes || ""}`
                                : line.item.area === "bar"
                                  ? "+ Add-On / Catatan"
                                  : "+ Catatan / Gilingan"}
                            </button>
                          </div>

                          {/* Quick Note & Add-Ons Editor for Line */}
                          {editingNoteLineId === line.lineId && (
                            <div className="mt-2 space-y-2.5 rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] p-2.5">
                              {line.item.area === "bar" && (
                                <>
                                  <div>
                                    <div className="mb-1 text-[10px] font-extrabold tracking-wide text-[#523222] uppercase">
                                      Add-Ons / Tambahan Minuman:
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                      {DRINK_ADDONS.map((addon) => {
                                        const currentAddons = line.addons || [];
                                        const isSelected = currentAddons.some(
                                          (a) => a.id === addon.id
                                        );
                                        return (
                                          <button
                                            key={addon.id}
                                            type="button"
                                            onClick={() => {
                                              const nextAddons: AddOnOption[] =
                                                isSelected
                                                  ? currentAddons.filter(
                                                      (a) => a.id !== addon.id
                                                    )
                                                  : [...currentAddons, addon];
                                              updateLineAddons(
                                                activeArea,
                                                line.lineId,
                                                nextAddons
                                              );
                                            }}
                                            className={`rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                                              isSelected
                                                ? "bg-[#261710] text-amber-300 shadow-2xs"
                                                : "border border-[#e2d1b5] bg-white text-[#3a2318] hover:bg-[#f8f3ea]"
                                            }`}
                                          >
                                            {isSelected ? "✓ " : "+ "}
                                            {addon.name} ({addon.price / 1000}k)
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div className="border-t border-dashed border-[#e2d1b5] pt-2">
                                    <div className="mb-1 text-[10px] font-extrabold tracking-wide text-[#523222] uppercase">
                                      Catatan Cepat:
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                      {BAR_QUICK_NOTES.map((tag) => {
                                        const active = line.item_notes
                                          .split(",")
                                          .map((s) => s.trim())
                                          .includes(tag);
                                        return (
                                          <button
                                            key={tag}
                                            type="button"
                                            onClick={() =>
                                              toggleQuickNoteTag(
                                                line.lineId,
                                                line.item_notes,
                                                tag
                                              )
                                            }
                                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                              active
                                                ? "bg-amber-600 text-white"
                                                : "border border-[#e2d1b5] bg-white text-[#523222]"
                                            }`}
                                          >
                                            {tag}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </>
                              )}
                              <input
                                type="text"
                                value={line.item_notes}
                                onChange={(e) =>
                                  updateLineNotes(
                                    activeArea,
                                    line.lineId,
                                    e.target.value
                                  )
                                }
                                placeholder="Ketik catatan pesanan..."
                                className="w-full rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1 text-[11px]"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Cart Summary & Checkout Button */}
                <div className="space-y-2.5 border-t border-[#e2d1b5] bg-[#fdfbf7] p-4 text-xs">
                  <div className="flex items-center justify-between text-[#523222]">
                    <span>Subtotal</span>
                    <span className="font-bold">{formatRupiah(subtotal)}</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[#523222]">
                    <span>Diskon (Rp)</span>
                    <input
                      type="number"
                      min={0}
                      value={currentCart.discount || ""}
                      onChange={(e) =>
                        setDiscount(activeArea, Number(e.target.value) || 0)
                      }
                      placeholder="0"
                      className="w-28 rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1 text-right text-xs font-bold text-[#1a100c]"
                    />
                  </div>

                  <div className="flex items-center justify-between border-t border-[#e2d1b5] pt-2 text-base font-extrabold text-[#1a100c]">
                    <span>TOTAL TAGIHAN</span>
                    <span>{formatRupiah(totalAmount)}</span>
                  </div>

                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={currentCart.lines.length === 0}
                      onClick={() => {
                        setSaveBillLabel(
                          currentCart.customerName === "Pelanggan Umum"
                            ? ""
                            : currentCart.customerName
                        );
                        setSaveBillModalOpen(true);
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#261710] bg-[#f8f3ea] py-3 text-xs font-extrabold text-[#1a100c] transition hover:bg-[#efe5d4] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <BookmarkPlus className="h-4 w-4 text-[#b45309]" />
                      <span>Simpan (Open Bill)</span>
                    </button>

                    <button
                      type="button"
                      disabled={currentCart.lines.length === 0}
                      onClick={openPaymentModal}
                      className={`flex items-center justify-center gap-1.5 rounded-xl py-3 text-xs font-extrabold text-white shadow-md transition disabled:cursor-not-allowed disabled:opacity-40 ${
                        activeArea === "bar"
                          ? "bg-amber-600 hover:bg-amber-700"
                          : "bg-orange-700 hover:bg-orange-800"
                      }`}
                    >
                      <CreditCard className="h-4 w-4" />
                      <span>Bayar (F8)</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Mobile Floating Checkout Bar (Only when viewing Catalog on mobile/tablet portrait) */}
          {(currentCart.lines.length > 0 || cartBoxFlash !== null) &&
            mobileTab === "catalog" && (
              <div
                className={`fixed right-3 bottom-16 left-3 z-30 flex items-center justify-between rounded-2xl px-4 py-3 text-white shadow-xl transition-all duration-300 sm:bottom-4 lg:hidden ${
                  cartBoxFlash === "add"
                    ? "scale-[1.02] bg-emerald-700 ring-2 ring-emerald-300"
                    : cartBoxFlash === "remove" || cartBoxFlash === "clear"
                      ? "scale-[0.99] bg-red-700 ring-2 ring-red-300"
                      : "bg-[#261710]"
                }`}
              >
                <div
                  onClick={() => setMobileTab("cart")}
                  className="min-w-0 flex-1 cursor-pointer"
                >
                  <div className="truncate text-[10px] font-bold text-amber-300 uppercase">
                    {cartNotice
                      ? cartNotice.title
                      : `${totalItemsCount} Item • Lihat Keranjang ${
                          activeArea === "bar" ? "BAR" : "ROASTERY"
                        }`}
                  </div>
                  <div className="text-sm font-extrabold">
                    {currentCart.lines.length === 0
                      ? "Keranjang Kosong (Rp 0)"
                      : formatRupiah(totalAmount)}
                  </div>
                </div>
                {currentCart.lines.length > 0 && (
                  <button
                    type="button"
                    onClick={openPaymentModal}
                    className="shrink-0 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-[#1a100c]"
                  >
                    Bayar &rarr;
                  </button>
                )}
              </div>
            )}
        </>
      )}

      {/* ==================================================================== */}
      {/* MODAL 1: KONFIGURASI VARIAN BAR (ESPRESSO BASED) / PRODUK ROASTERY  */}
      {/* ==================================================================== */}
      {roasteryOptionItem && (() => {
        const isBarVariant = roasteryOptionItem.area === "bar";
        const sortedVariants = sortItemVariants(roasteryOptionItem);
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                    isBarVariant
                      ? "bg-amber-100 text-amber-900"
                      : "bg-orange-100 text-orange-900"
                  }`}
                >
                  {isBarVariant ? "POS BAR • PILIH VARIAN" : "POS ROASTERY"}
                </span>
                <h3 className="mt-1 text-base font-extrabold text-[#1a100c]">
                  {roasteryOptionItem.name}
                </h3>
                <p className="text-[11px] text-[#6f4530]">
                  {isBarVariant ? (
                    <>
                      Default terpilih: <strong>{sortedVariants[0]?.unit_name || "House Bean"}</strong>
                    </>
                  ) : (
                    <>
                      Stok Tersedia:{" "}
                      <strong>
                        {formatNumber(roasteryOptionItem.stock_qty)}{" "}
                        {roasteryOptionItem.base_unit}
                      </strong>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoasteryOptionItem(null)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleConfirmRoasteryModal}
              className="space-y-4 text-xs"
            >
              {/* 1. Pilih Varian Biji Kopi (Bar) / Satuan Kemasan (Roastery) */}
              {sortedVariants.length > 0 && (
                <div>
                  <label className="mb-1.5 block font-extrabold text-[#3a2318]">
                    {isBarVariant
                      ? "1. Pilih Varian Biji Kopi"
                      : "1. Pilih Ukuran / Satuan Kemasan"}
                  </label>
                  <div
                    className={`grid gap-2 ${
                      isBarVariant ? "grid-cols-2" : "grid-cols-3"
                    }`}
                  >
                    {sortedVariants.map((u, idx) => {
                      const isSelected = selectedUnitName === u.unit_name;
                      const isDefault = isBarVariant && idx === 0;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setSelectedUnitName(u.unit_name);
                            setSelectedConversion(Number(u.conversion_factor));
                            setSelectedBasePrice(Number(u.sell_price));
                            if (!isBarVariant) {
                              const matchingPouch = roasteryPackagings.find(
                                (p) =>
                                  p.name
                                    .toLowerCase()
                                    .includes(u.unit_name.toLowerCase())
                              );
                              if (matchingPouch) {
                                setSelectedPackagingId(matchingPouch.id);
                              }
                            }
                          }}
                          className={`rounded-xl border p-3 text-left transition ${
                            isSelected
                              ? isBarVariant
                                ? "border-[#261710] bg-[#261710] text-white shadow-sm"
                                : "border-orange-700 bg-orange-700 text-white shadow-xs"
                              : "border-[#e2d1b5] bg-white text-[#1a100c] hover:bg-[#f8f3ea]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-extrabold">
                              {u.unit_name}
                            </span>
                            {isDefault && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                                  isSelected
                                    ? "bg-amber-400 text-[#1a100c]"
                                    : "bg-amber-100 text-amber-900"
                                }`}
                              >
                                Default
                              </span>
                            )}
                          </div>
                          <div
                            className={`mt-1 text-xs font-bold ${
                              isSelected
                                ? isBarVariant
                                  ? "text-amber-300"
                                  : "text-orange-100"
                                : "text-amber-800"
                            }`}
                          >
                            {formatRupiah(u.sell_price)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 2. Quick Notes untuk BAR / Grind Size untuk ROASTERY */}
              {isBarVariant ? (
                <div>
                  <label className="mb-1.5 block font-extrabold text-[#3a2318]">
                    2. Catatan Cepat Bar (Opsional)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {["Iced", "Hot", "Less Sugar", "No Sugar", "Less Ice"].map(
                      (tag) => {
                        const active = roasteryCustomNote
                          .split(",")
                          .map((s) => s.trim().toLowerCase())
                          .includes(tag.toLowerCase());
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => {
                              const parts = roasteryCustomNote
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean);
                              if (active) {
                                setRoasteryCustomNote(
                                  parts
                                    .filter(
                                      (p) =>
                                        p.toLowerCase() !== tag.toLowerCase()
                                    )
                                    .join(", ")
                                );
                              } else {
                                setRoasteryCustomNote([...parts, tag].join(", "));
                              }
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                              active
                                ? "border-amber-700 bg-amber-100 text-amber-950"
                                : "border-[#e2d1b5] bg-white text-[#523222] hover:bg-[#f8f3ea]"
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* 2. Pilih Level Gilingan */}
                  <div>
                    <label className="mb-1.5 block font-extrabold text-[#3a2318]">
                      2. Pilih Opsi Gilingan (Grind Size)
                    </label>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {ROASTERY_GRIND_OPTIONS.map((grind) => (
                        <button
                          key={grind}
                          type="button"
                          onClick={() => setSelectedGrind(grind)}
                          className={`rounded-xl border px-3 py-2 text-left text-[11px] font-bold transition ${
                            selectedGrind === grind
                              ? "border-[#261710] bg-[#261710] text-white"
                              : "border-[#e2d1b5] bg-white text-[#3a2318] hover:bg-[#f8f3ea]"
                          }`}
                        >
                          {grind}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. Pilih Pouch / Kemasan Roastery untuk Dipotong Stoknya */}
                  <div>
                    <label className="mb-1 block font-extrabold text-[#3a2318]">
                      3. Potong Stok Pouch / Kemasan Roastery (Opsional)
                    </label>
                    <select
                      value={selectedPackagingId}
                      onChange={(e) => setSelectedPackagingId(e.target.value)}
                      className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-semibold text-[#1a100c]"
                    >
                      <option value="">
                        -- Tanpa Potong Kemasan (Bawa Wadah Sendiri) --
                      </option>
                      {roasteryPackagings.map((pack) => (
                        <option key={pack.id} value={pack.id}>
                          {pack.name} (Sisa: {formatNumber(pack.stock_qty)}{" "}
                          {pack.base_unit})
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {/* 4. Jumlah Qty & Catatan Tambahan */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-extrabold text-[#3a2318]">
                    {isBarVariant ? "Jumlah (Cup)" : "Jumlah (Qty Pack)"}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={roasteryModalQty}
                    onChange={(e) =>
                      setRoasteryModalQty(Math.max(1, Number(e.target.value)))
                    }
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 text-sm font-extrabold"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-extrabold text-[#3a2318]">
                    Catatan Tambahan
                  </label>
                  <input
                    type="text"
                    value={roasteryCustomNote}
                    onChange={(e) => setRoasteryCustomNote(e.target.value)}
                    placeholder={
                      isBarVariant
                        ? "Misal: Iced, Less Sugar"
                        : "Misal: Packing dus kirim"
                    }
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2"
                  />
                </div>
              </div>

              {!isBarVariant &&
                roasteryOptionItem.price_tiers &&
                roasteryOptionItem.price_tiers.length > 0 && (
                  <div className="rounded-xl border border-purple-200 bg-purple-50 p-3">
                    <div className="font-bold text-purple-950">
                      Daftar Harga Grosir Bertingkat (Otomatis Aktif):
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2">
                      {roasteryOptionItem.price_tiers.map((t) => (
                        <span
                          key={t.id}
                          className="rounded bg-white px-2 py-0.5 text-[11px] font-bold text-purple-900 shadow-2xs"
                        >
                          Min. {t.min_qty} pack:{" "}
                          {formatRupiah(t.price_per_unit)} (Basis 1kg)
                        </span>
                      ))}
                    </div>
                  </div>
                )}

              <div className="flex justify-end gap-2 border-t border-[#e2d1b5] pt-3">
                <button
                  type="button"
                  onClick={() => setRoasteryOptionItem(null)}
                  className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2.5 font-bold text-[#523222]"
                >
                  Batal (Esc)
                </button>
                <button
                  type="submit"
                  className={`rounded-xl px-5 py-2.5 font-extrabold text-white shadow-sm ${
                    isBarVariant
                      ? "bg-[#261710] hover:bg-[#3a2318]"
                      : "bg-orange-700 hover:bg-orange-800"
                  }`}
                >
                  + Tambah • {formatRupiah(selectedBasePrice * roasteryModalQty)}
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* ==================================================================== */}
      {/* MODAL 2: PEMBAYARAN KASIR (CASH, QRIS, TRANSFER) */}
      {/* ==================================================================== */}
      {paymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1a100c]">
                  Pembayaran POS — Area{" "}
                  {activeArea === "bar" ? "BAR (Kedai)" : "ROASTERY"}
                </h3>
                <p className="text-xs text-[#6f4530]">
                  Pelanggan: <strong>{currentCart.customerName}</strong> &bull;{" "}
                  {totalItemsCount} item
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-bold text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleConfirmCheckout} className="space-y-4 text-xs">
              {/* Total Tagihan Highlight */}
              <div className="rounded-2xl bg-[#261710] p-4 text-center text-[#fdfbf7]">
                <div className="text-[11px] font-semibold tracking-wider text-[#e2d1b5] uppercase">
                  Total yang Harus Dibayar
                </div>
                <div className="mt-1 text-2xl font-extrabold text-amber-400">
                  {formatRupiah(totalAmount)}
                </div>
              </div>

              {/* Metode Pembayaran */}
              <div>
                <label className="mb-1.5 block font-extrabold text-[#3a2318]">
                  Pilih Metode Pembayaran
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod("cash");
                      setAmountPaidStr(String(totalAmount));
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-3 font-extrabold transition ${
                      paymentMethod === "cash"
                        ? "border-amber-600 bg-amber-600 text-white shadow-xs"
                        : "border-[#e2d1b5] bg-white text-[#3a2318]"
                    }`}
                  >
                    <Banknote className="h-5 w-5" />
                    <span>CASH (Tunai)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod("qris");
                      setAmountPaidStr(String(totalAmount));
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-3 font-extrabold transition ${
                      paymentMethod === "qris"
                        ? "border-amber-600 bg-amber-600 text-white shadow-xs"
                        : "border-[#e2d1b5] bg-white text-[#3a2318]"
                    }`}
                  >
                    <QrCode className="h-5 w-5" />
                    <span>QRIS</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod("transfer");
                      setAmountPaidStr(String(totalAmount));
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-3 font-extrabold transition ${
                      paymentMethod === "transfer"
                        ? "border-amber-600 bg-amber-600 text-white shadow-xs"
                        : "border-[#e2d1b5] bg-white text-[#3a2318]"
                    }`}
                  >
                    <CreditCard className="h-5 w-5" />
                    <span>TRANSFER</span>
                  </button>
                </div>
              </div>

              {/* Cash Input & Pecahan Cepat */}
              {paymentMethod === "cash" && (
                <div className="space-y-3 rounded-xl border border-[#e2d1b5] bg-white p-3.5">
                  <div>
                    <label className="mb-1 block font-extrabold text-[#3a2318]">
                      Nominal Uang Tunai Diterima (Rp)
                    </label>
                    <input
                      type="number"
                      required
                      min={totalAmount}
                      value={amountPaidStr}
                      onChange={(e) => setAmountPaidStr(e.target.value)}
                      className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2.5 text-base font-extrabold text-[#1a100c]"
                    />
                  </div>

                  {/* Quick Denominations */}
                  <div>
                    <div className="mb-1.5 text-[11px] font-bold text-[#6f4530]">
                      Pecahan Cepat:
                    </div>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      <button
                        type="button"
                        onClick={() => setAmountPaidStr(String(totalAmount))}
                        className="rounded-lg bg-emerald-700 px-2 py-2 text-[11px] font-extrabold text-white hover:bg-emerald-800"
                      >
                        Uang Pas
                      </button>
                      {[10000, 20000, 50000, 100000].map((denom) => (
                        <button
                          key={denom}
                          type="button"
                          onClick={() => setAmountPaidStr(String(denom))}
                          className="rounded-lg border border-[#e2d1b5] bg-[#f8f3ea] px-2 py-2 text-[11px] font-bold text-[#1a100c] hover:bg-[#efe5d4]"
                        >
                          {formatNumber(denom)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Kembalian Box */}
              <div className="flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3">
                <span className="font-bold text-emerald-950">
                  Uang Kembalian:
                </span>
                <span className="text-lg font-extrabold text-emerald-800">
                  {formatRupiah(changeAmountNum)}
                </span>
              </div>

              <div>
                <label className="mb-1 block font-bold text-[#3a2318]">
                  Catatan Struk (Opsional)
                </label>
                <input
                  type="text"
                  value={currentCart.notes}
                  onChange={(e) => setOrderNotes(activeArea, e.target.value)}
                  placeholder="Misal: Meja Outdoor 3 / Kirim Kurir Instan"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-[#e2d1b5] pt-3">
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2.5 font-bold text-[#523222]"
                >
                  Batal (Esc)
                </button>
                <button
                  type="submit"
                  disabled={isProcessing || paidAmountNum < totalAmount}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#261710] px-6 py-2.5 text-xs font-extrabold text-white shadow-md hover:bg-[#3a2318] disabled:opacity-50"
                >
                  {isProcessing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  )}
                  <span>Selesaikan &amp; Cetak Struk</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 3: CETAK STRUK THERMAL (58MM / 80MM) */}
      {/* ==================================================================== */}
      <ThermalReceiptModal
        receipt={activeReceipt}
        unprintedBarItems={lastCheckoutUnprintedItems}
        onClose={() => {
          setActiveReceipt(null);
          setLastCheckoutUnprintedItems(undefined);
        }}
      />

      {/* ==================================================================== */}
      {/* MODAL 3B: DETAIL TRANSAKSI & VOID / CANCEL ORDER (WAJIB ALASAN) */}
      {/* ==================================================================== */}
      {selectedTransaction &&
        (() => {
          const voidMeta = parseVoidTransactionNotes(selectedTransaction.notes);
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
              <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#fdfbf7] p-5 shadow-2xl sm:p-6">
                {/* Header */}
                <div className="mb-4 flex items-start justify-between gap-2 border-b border-[#e2d1b5] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#261710] px-2 py-0.5 font-mono text-xs font-extrabold text-[#fdfbf7]">
                        {selectedTransaction.invoice_number}
                      </span>
                      <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
                        {selectedTransaction.area} &bull;{" "}
                        {selectedTransaction.order_type.replace("_", " ")}
                      </span>
                      {voidMeta.isVoided ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-extrabold text-white uppercase">
                          <Ban className="h-3 w-3" /> VOID / DIBATALKAN
                        </span>
                      ) : (
                        <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 uppercase">
                          Transaksi Aktif
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-extrabold text-[#1a100c]">
                      Detail Transaksi — {selectedTransaction.customer_name}
                    </h3>
                    <p className="text-[11px] text-[#6f4530]">
                      Waktu: {formatDateTime(selectedTransaction.created_at)}{" "}
                      &bull; Kasir:{" "}
                      <strong>
                        {selectedTransaction.cashier?.full_name ||
                          profile.full_name}
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTransaction(null);
                      setShowVoidForm(false);
                    }}
                    className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Void Status Alert Box if already voided */}
                {voidMeta.isVoided && (
                  <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-950">
                    <div className="flex items-center gap-1.5 font-extrabold text-red-800">
                      <Ban className="h-4 w-4 shrink-0" />
                      <span>Transaksi Ini Telah Di-VOID (Dibatalkan)</span>
                    </div>
                    <div className="mt-1.5 space-y-0.5 text-[11px]">
                      <div>
                        <strong>Alasan Pembatalan:</strong> {voidMeta.reason}
                      </div>
                      {voidMeta.voidedBy && (
                        <div>
                          <strong>Dibatalkan Oleh:</strong> {voidMeta.voidedBy}
                        </div>
                      )}
                      {voidMeta.voidedAt && (
                        <div>
                          <strong>Waktu VOID:</strong>{" "}
                          {formatDateTime(voidMeta.voidedAt)}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Order Items Breakdown */}
                <div className="space-y-2 rounded-xl border border-[#e2d1b5] bg-white p-3.5 text-xs">
                  <div className="text-[11px] font-extrabold tracking-wider text-[#6f4530] uppercase">
                    Rincian Item Pesanan (
                    {(selectedTransaction.items || []).length} baris)
                  </div>
                  <div className="divide-y divide-[#efe5d4]">
                    {(selectedTransaction.items || []).map((ti) => (
                      <div
                        key={ti.id}
                        className="flex items-start justify-between gap-2 py-2 first:pt-1 last:pb-0"
                      >
                        <div>
                          <div className="font-extrabold text-[#1a100c]">
                            {ti.qty}x {ti.item?.name || "Item"}
                          </div>
                          <div className="text-[11px] text-[#6f4530]">
                            Satuan: {ti.unit_name} @{" "}
                            {formatRupiah(ti.unit_price)}
                          </div>
                          {ti.item_notes && (
                            <div className="mt-0.5 text-[11px] italic text-amber-900">
                              Catatan: {ti.item_notes}
                            </div>
                          )}
                        </div>
                        <div className="font-extrabold text-[#1a100c]">
                          {formatRupiah(ti.subtotal)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Payment Summary */}
                <div className="mt-3 space-y-1.5 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] p-3.5 text-xs">
                  <div className="flex justify-between text-[#523222]">
                    <span>Subtotal</span>
                    <span className="font-bold">
                      {formatRupiah(selectedTransaction.subtotal)}
                    </span>
                  </div>
                  {Number(selectedTransaction.discount) > 0 && (
                    <div className="flex justify-between text-red-700">
                      <span>Potongan Diskon</span>
                      <span className="font-bold">
                        - {formatRupiah(selectedTransaction.discount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-[#e2d1b5] pt-1.5 text-sm font-extrabold text-[#1a100c]">
                    <span>Total Tagihan</span>
                    <span
                      className={
                        voidMeta.isVoided ? "text-red-700 line-through" : ""
                      }
                    >
                      {formatRupiah(selectedTransaction.total_amount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-[#6f4530]">
                    <span>
                      Pembayaran (
                      {selectedTransaction.payment_method.toUpperCase()})
                    </span>
                    <span>
                      Dibayar: {formatRupiah(selectedTransaction.amount_paid)}{" "}
                      &bull; Kembali:{" "}
                      {formatRupiah(selectedTransaction.change_amount)}
                    </span>
                  </div>
                  {voidMeta.originalNotes && (
                    <div className="border-t border-dashed border-[#e2d1b5] pt-1.5 text-[11px] text-[#523222]">
                      <strong>Catatan Struk:</strong> {voidMeta.originalNotes}
                    </div>
                  )}
                </div>

                {/* VOID / Cancel Order Form Section */}
                {!voidMeta.isVoided && showVoidForm && (
                  <form
                    onSubmit={handleConfirmVoidTransaction}
                    className="mt-4 space-y-3 rounded-xl border-2 border-red-400 bg-red-50/80 p-4 text-xs"
                  >
                    <div className="flex items-center gap-2 font-extrabold text-red-900">
                      <Ban className="h-4 w-4 shrink-0 text-red-600" />
                      <span>
                        Konfirmasi VOID / Pembatalan Order #
                        {selectedTransaction.invoice_number}
                      </span>
                    </div>
                    <p className="text-[11px] text-red-800">
                      Tindakan ini akan membatalkan transaksi dari perhitungan
                      omzet dan{" "}
                      <strong>
                        mengembalikan stok produk / bahan baku resep (BOM)
                      </strong>{" "}
                      secara otomatis.
                    </p>

                    {voidError && (
                      <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-white p-2.5 text-[11px] font-bold text-red-700">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{voidError}</span>
                      </div>
                    )}

                    {/* Quick Preset Reasons */}
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-red-950">
                        Pilih Cepat Alasan VOID:
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          "Salah input menu / item pesanan",
                          "Salah input metode pembayaran",
                          "Pelanggan batal / ganti pesanan",
                          "Salah input jumlah (qty) pesanan",
                          "Transaksi duplikat / dobel input",
                        ].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setVoidReason(preset)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                              voidReason === preset
                                ? "border-red-700 bg-red-700 text-white"
                                : "border-red-200 bg-white text-red-900 hover:bg-red-100"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block font-extrabold text-red-950">
                        Alasan VOID / Cancel Order (Wajib Diisi) *
                      </label>
                      <textarea
                        required
                        rows={2}
                        value={voidReason}
                        onChange={(e) => setVoidReason(e.target.value)}
                        placeholder="Tuliskan alasan kenapa transaksi ini harus di-VOID..."
                        className="w-full rounded-xl border border-red-300 bg-white p-2.5 text-xs font-semibold text-[#1a100c] focus:border-red-600 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowVoidForm(false);
                          setVoidError(null);
                        }}
                        className="rounded-xl border border-red-300 bg-white px-3.5 py-2 font-bold text-red-900"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={voidSubmitting || voidReason.trim().length < 3}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 font-extrabold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
                      >
                        {voidSubmitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Ban className="h-4 w-4" />
                        )}
                        <span>Konfirmasi VOID Transaksi</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Modal Footer Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#e2d1b5] pt-3.5 text-xs">
                  {!voidMeta.isVoided && !showVoidForm ? (
                    <button
                      type="button"
                      onClick={() => setShowVoidForm(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 font-extrabold text-white shadow-xs transition hover:bg-red-700"
                    >
                      <Ban className="h-4 w-4" />
                      <span>VOID / Cancel Order</span>
                    </button>
                  ) : (
                    <div />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReprintTransaction(selectedTransaction)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#261710] px-4 py-2.5 font-extrabold text-white transition hover:bg-[#3a2318]"
                    >
                      <Printer className="h-4 w-4" />
                      <span>Cetak Struk</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTransaction(null);
                        setShowVoidForm(false);
                      }}
                      className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2.5 font-bold text-[#523222]"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* ==================================================================== */}
      {/* MODAL 5: SIMPAN OPEN BILL & DAFTAR PESANAN TERSIMPAN (OPEN BILL) */}
      {/* ==================================================================== */}
      {saveBillModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1a100c]">
                  Simpan Pesanan (Open Bill)
                </h3>
                <p className="text-[11px] text-[#6f4530]">
                  Simpan keranjang sementara untuk rombongan / meja yang bayar
                  belakangan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSaveBillModalOpen(false)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const saved = saveCurrentAsOpenBill(activeArea, saveBillLabel);
                setSaveBillModalOpen(false);
                if (saved) {
                  triggerCashierFeedback({
                    type: "add",
                    title: `Open Bill Disimpan: ${saved.billLabel}`,
                    subtitle: `${saved.lines.length} item tersimpan sementara`,
                  });
                }
              }}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="mb-1 block font-extrabold text-[#3a2318]">
                  Nama Pelanggan / Rombongan / Nomor Meja *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={saveBillLabel}
                  onChange={(e) => setSaveBillLabel(e.target.value)}
                  placeholder="Contoh: Meja 5 (Rombongan Mas Andi)"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2.5 text-sm font-bold text-[#1a100c]"
                />
              </div>

              <div className="rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] p-3">
                <div className="flex justify-between font-bold text-[#3a2318]">
                  <span>Jumlah Item:</span>
                  <span>{totalItemsCount} item</span>
                </div>
                <div className="mt-1 flex justify-between text-sm font-extrabold text-[#1a100c]">
                  <span>Estimasi Tagihan:</span>
                  <span>{formatRupiah(totalAmount)}</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSaveBillModalOpen(false)}
                  className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2 font-bold text-[#523222]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#261710] px-5 py-2 font-extrabold text-white hover:bg-[#3a2318]"
                >
                  <BookmarkPlus className="h-4 w-4 text-amber-400" />
                  <span>Simpan ke Open Bill</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {openBillsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1a100c]">
                  Daftar Pesanan Tersimpan (Open Bill —{" "}
                  {activeArea.toUpperCase()})
                </h3>
                <p className="text-[11px] text-[#6f4530]">
                  Klik &ldquo;Buka &amp; Lanjutkan&rdquo; untuk menambah pesanan
                  atau memproses pembayaran.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenBillsModalOpen(false)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {areaOpenBills.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6f4530]">
                Belum ada pesanan tersimpan (Open Bill) di area{" "}
                {activeArea.toUpperCase()}.
              </div>
            ) : (
              <div className="space-y-3">
                {areaOpenBills.map((bill) => {
                  const billSubtotal = bill.lines.reduce(
                    (s, l) => s + l.qty * l.unit_price,
                    0
                  );
                  const billTotal = Math.max(
                    0,
                    billSubtotal - (bill.discount || 0)
                  );
                  const unprintedQty = bill.lines.reduce(
                    (s, l) => s + Math.max(0, l.qty - (l.printed_qty || 0)),
                    0
                  );
                  const printedQtyTotal = bill.lines.reduce(
                    (s, l) => s + (l.printed_qty || 0),
                    0
                  );
                  return (
                    <div
                      key={bill.billId}
                      className="rounded-xl border border-[#e2d1b5] bg-white p-3.5 text-xs shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-sm font-extrabold text-[#1a100c]">
                            <span>{bill.billLabel}</span>
                            {unprintedQty === 0 ? (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-800">
                                ✓ Semua Terkirim Bar
                              </span>
                            ) : printedQtyTotal > 0 ? (
                              <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-950">
                                +{unprintedQty} Baru Belum Dicetak
                              </span>
                            ) : (
                              <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[9px] font-bold text-stone-700">
                                Belum Dicetak ({unprintedQty})
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#6f4530]">
                            Disimpan: {formatDateTime(bill.savedAt)} &bull;{" "}
                            {bill.orderType.replace("_", " ").toUpperCase()}
                          </div>
                        </div>
                        <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-amber-950">
                          {formatRupiah(billTotal)}
                        </span>
                      </div>

                      <div className="mt-2 space-y-0.5 border-t border-dashed border-[#efe5d4] pt-2 text-[11px] text-[#3a2318]">
                        {bill.lines.map((l) => {
                          const pQty = l.printed_qty || 0;
                          const delta = Math.max(0, l.qty - pQty);
                          return (
                            <div
                              key={l.lineId}
                              className="flex items-center justify-between gap-2"
                            >
                              <div>
                                <strong>
                                  {l.qty}x {l.item.name}
                                </strong>{" "}
                                ({l.unit_name})
                                {l.addons && l.addons.length > 0 && (
                                  <span className="ml-1 text-amber-800">
                                    [+ {l.addons.map((a) => a.name).join(", ")}]
                                  </span>
                                )}
                              </div>
                              {pQty > 0 && (
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                                    delta === 0
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-amber-100 text-amber-900"
                                  }`}
                                >
                                  {delta === 0
                                    ? "✓ Terkirim"
                                    : `Baru +${delta}`}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenBillsModalOpen(false);
                            setPrintingOpenBillId(bill.billId);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-[11px] font-extrabold text-amber-950 hover:bg-amber-100"
                        >
                          <ClipboardList className="h-3.5 w-3.5" />
                          <span>
                            {unprintedQty === 0
                              ? "Reprint Order"
                              : printedQtyTotal > 0
                                ? `Cetak Tambahan (+${unprintedQty})`
                                : `Cetak Order (${unprintedQty})`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setDeletingOpenBill(bill);
                          }}
                          className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resumeOpenBill(bill.billId);
                            setViewMode("pos");
                            setMobileTab("cart");
                            setOpenBillsModalOpen(false);
                            triggerCashierFeedback({
                              type: "add",
                              title: `Open Bill Dibuka: ${bill.billLabel}`,
                              subtitle: "Siap tambah pesanan atau bayar",
                            });
                          }}
                          className="rounded-lg bg-[#261710] px-3.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#3a2318]"
                        >
                          Buka &amp; Lanjutkan &rarr;
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL KONFIRMASI HAPUS OPEN BILL (Agar Kasir Lebih Hati-hati)         */}
      {/* ==================================================================== */}
      {deletingOpenBill && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDeletingOpenBill(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-red-200 bg-[#fffdf8] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1a100c]">
                  Hapus Open Bill?
                </h3>
                <p className="mt-1 text-xs text-[#6f4530]">
                  Tindakan ini tidak dapat dibatalkan. Pastikan pelanggan sudah
                  membatalkan pesanan atau bill tidak lagi dibutuhkan.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-[#e2d1b5] bg-amber-50/70 p-3 text-xs">
              <div className="font-extrabold text-[#1a100c]">
                {deletingOpenBill.billLabel}
              </div>
              <div className="mt-1 flex items-center justify-between text-[#6f4530]">
                <span>
                  {deletingOpenBill.lines.reduce((s, l) => s + l.qty, 0)} item (
                  {deletingOpenBill.lines.length} baris)
                </span>
                <span className="font-extrabold text-amber-950">
                  {formatRupiah(
                    Math.max(
                      0,
                      deletingOpenBill.lines.reduce(
                        (s, l) => s + l.qty * l.unit_price,
                        0
                      ) - Number(deletingOpenBill.discount || 0)
                    )
                  )}
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDeletingOpenBill(null);
                }}
                className="rounded-xl border border-[#d6c2a3] bg-white px-4 py-2 text-xs font-bold text-[#3a2318] hover:bg-[#f6efe2]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const label = deletingOpenBill.billLabel;
                  deleteOpenBill(deletingOpenBill.billId);
                  setDeletingOpenBill(null);
                  triggerCashierFeedback({
                    type: "remove",
                    title: `Open Bill Dihapus: ${label}`,
                    subtitle: "Tagihan gantung telah dihapus dari daftar",
                  });
                }}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-red-700"
              >
                Ya, Hapus Open Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 6: CETAK PRODUCT LIST OPEN BILL + CHECK-IN WAJAH + SETTLEMENT */}
      {/* ==================================================================== */}
      <OpenBillProductListModal
        bill={printingOpenBill}
        cashierName={activeBarShift?.cashier_name || profile.full_name}
        onMarkPrinted={(billId, lineIds) => {
          markOpenBillLinesPrinted(billId, lineIds);
        }}
        onClose={() => setPrintingOpenBillId(null)}
      />

      <ShiftCheckInModal
        open={checkInModalOpen}
        area="bar"
        defaultName={profile.full_name === "bar" ? "" : profile.full_name}
        canDismiss={
          isAdmin ||
          Boolean(activeBarShift) ||
          voluntarySettlementDoneRef.current
        }
        onDismiss={() => setCheckInModalOpen(false)}
        onCheckedIn={(shift, msg) => {
          voluntarySettlementDoneRef.current = false;
          setOpenShifts((prev) => [
            shift,
            ...prev.filter((s) => s.area !== shift.area),
          ]);
          setCheckInModalOpen(false);
          setCrudBanner(msg);
          router.refresh();
        }}
      />

      <ShiftSettlementModal
        open={settlementModalOpen}
        shift={activeBarShift}
        todayTransactions={mergedTodayTransactions}
        mustSettleBeforeNewShift={!isAdmin && isPreviousDayShiftUnsettled}
        onClose={() => {
          setSettlementModalOpen(false);
          if (
            !isAdmin &&
            !activeBarShift &&
            !voluntarySettlementDoneRef.current
          ) {
            setCheckInModalOpen(true);
          }
        }}
        onSettled={(_recap, msg) => {
          if (!isPreviousDayShiftUnsettled) {
            voluntarySettlementDoneRef.current = true;
          }
          setOpenShifts((prev) => prev.filter((s) => s.area !== "bar"));
          setCrudBanner(msg);
          router.refresh();
        }}
      />

      {/* MODAL ANTREAN TRANSAKSI OFFLINE & SINKRONISASI MANUAL */}
      {offlineQueueModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-[#fdfbf7] p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between border-b border-[#e2d1b5] pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl text-white ${
                    isOnline ? "bg-emerald-600" : "bg-red-600"
                  }`}
                >
                  {isOnline ? (
                    <CloudUpload className="h-5 w-5" />
                  ) : (
                    <WifiOff className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#1a100c]">
                    Antrean Transaksi Offline ({offlineQueue.length})
                  </h3>
                  <p className="text-[11px] font-bold text-[#6f4530]">
                    {isOnline
                      ? "Status: ONLINE — Auto-sync aktif & siap sinkron manual"
                      : "Status: OFFLINE — Transaksi tersimpan aman di browser ini"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOfflineQueueModalOpen(false)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto py-1">
              {offlineQueue.length === 0 ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center text-xs font-bold text-emerald-800">
                  Semua transaksi sudah tersinkronisasi ke server Supabase.
                </div>
              ) : (
                offlineQueue.map((item) => (
                  <div
                    key={item.local_id}
                    className="rounded-xl border border-[#e2d1b5] bg-white p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-extrabold text-[#1a100c]">
                        {item.local_invoice_number}
                      </span>
                      <span className="font-extrabold text-amber-700">
                        {formatRupiah(item.total_amount)}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#6f4530]">
                      {item.customer_name} &bull;{" "}
                      {item.payment_method.toUpperCase()} &bull;{" "}
                      {formatDateTime(item.created_at)}
                    </div>
                    <div className="mt-1 text-[11px] text-[#3a2318]">
                      {item.items
                        .map((i) => `${i.qty}x ${i.item_name}`)
                        .join(", ")}
                    </div>
                    {item.last_sync_error && (
                      <div className="mt-1.5 rounded-lg bg-red-50 px-2 py-1 text-[10px] font-bold text-red-700">
                        Error terakhir: {item.last_sync_error}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 flex items-center justify-end gap-2 border-t border-[#e2d1b5] pt-3">
              <button
                type="button"
                onClick={() => setOfflineQueueModalOpen(false)}
                className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2 text-xs font-bold text-[#3a2318] hover:bg-[#f8f3ea]"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={isSyncingOffline || offlineQueue.length === 0}
                onClick={() => void syncOfflineQueue(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncingOffline ? "animate-spin" : ""}`}
                />
                <span>
                  {isSyncingOffline
                    ? "Menyinkronkan..."
                    : `Sinkronkan Manual (${offlineQueue.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 4: CRUD KATALOG ITEM & TAMBAH STOK LANGSUNG DI POS (HANYA ADMIN) */}
      {/* ==================================================================== */}
      {isAdmin && (
        <CatalogCrudModals
          activeArea={activeArea}
          items={items}
          categories={categories}
          itemModalOpen={crudItemModalOpen}
          setItemModalOpen={setCrudItemModalOpen}
          editingItem={crudEditingItem}
          defaultItemType={crudDefaultType}
          restockModalOpen={crudRestockModalOpen}
          setRestockModalOpen={setCrudRestockModalOpen}
          initialRestockItem={crudRestockItem}
          onSuccessMessage={(msg) => setCrudBanner(msg)}
        />
      )}
    </div>
  );
}
