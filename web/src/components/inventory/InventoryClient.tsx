"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAreaStore } from "@/store/useAreaStore";
import { useQuickModalStore } from "@/store/useQuickModalStore";
import { CatalogCrudModals } from "./CatalogCrudModals";
import { RoastingServicePanel } from "./RoastingServicePanel";
import {
  formatRupiah,
  formatNumber,
  formatDateTime,
} from "@/lib/utils";
import type {
  Category,
  Item,
  ItemType,
  Profile,
  RoastingBatch,
  StockMovement,
} from "@/types/database";
import {
  deleteItemAction,
  createCategoryAction,
  saveItemRecipesAction,
  saveUnitsAndTiersAction,
  recordStockOpnameAction,
  transferRoasteryToBarAction,
} from "@/app/(app)/inventory/actions";
import {
  Coffee,
  Flame,
  Plus,
  Search,
  AlertTriangle,
  PackagePlus,
  ClipboardCheck,
  ChefHat,
  Layers,
  ArrowRightLeft,
  History,
  Edit3,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FolderPlus,
  Package,
  Lock,
} from "lucide-react";

interface InventoryClientProps {
  profile: Profile;
  items: Item[];
  categories: Category[];
  roastingBatches: RoastingBatch[];
  stockMovements: StockMovement[];
  initialAction?: string;
}

export function InventoryClient({
  profile,
  items,
  categories,
  roastingBatches,
  stockMovements,
  initialAction,
}: InventoryClientProps) {
  const router = useRouter();
  const isAdmin = profile.role === "admin";
  const { activeArea, setActiveArea } = useAreaStore();

  const canAccessBar = true;
  const canAccessRoastery = true;

  // Active sub-tab inside Inventory
  const [subTab, setSubTab] = useState<
    "items" | "roasting" | "transfer" | "movements"
  >("items");

  // Filters for Items tab
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | ItemType>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  // Filters for Stock Movements tab
  const [movementItemFilter, setMovementItemFilter] = useState<string>("all");
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>("all");

  // Feedback banner
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modals state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [defaultModalItemType, setDefaultModalItemType] =
    useState<ItemType>("menu_product");

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryDesc, setNewCategoryDesc] = useState("");

  const [bomModalItem, setBomModalItem] = useState<Item | null>(null);
  const [bomRows, setBomRows] = useState<
    { ingredient_item_id: string; qty_needed: number }[]
  >([]);

  const [unitsModalItem, setUnitsModalItem] = useState<Item | null>(null);
  const [unitRows, setUnitRows] = useState<
    { unit_name: string; conversion_factor: number; sell_price: number }[]
  >([]);
  const [tierRows, setTierRows] = useState<
    { min_qty: number; price_per_unit: number }[]
  >([]);

  const [restockModalOpen, setRestockModalOpen] = useState(false);
  const [restockModalItem, setRestockModalItem] = useState<Item | null>(null);

  const [opnameModalItem, setOpnameModalItem] = useState<Item | null>(null);
  const [opnameActualQty, setOpnameActualQty] = useState<string>("");
  const [opnameNotes, setOpnameNotes] = useState<string>("");

  // Roasting Batch Form State
  const [roastGreenId, setRoastGreenId] = useState("");
  const [roastGreenWeight, setRoastGreenWeight] = useState("5000");
  const [roastOutputId, setRoastOutputId] = useState("");
  const [roastOutputWeight, setRoastOutputWeight] = useState("4150");
  const [roastLevel, setRoastLevel] = useState("Medium");
  const [roastNotes, setRoastNotes] = useState("");

  // Transfer Roastery -> Bar Form State
  const [transferSourceId, setTransferSourceId] = useState("");
  const [transferTargetId, setTransferTargetId] = useState("");
  const [transferQty, setTransferQty] = useState("");
  const [transferNotes, setTransferNotes] = useState("");

  // Items filtered by activeArea
  const areaItems = useMemo(
    () => items.filter((item) => item.area === activeArea),
    [items, activeArea]
  );

  const areaCategories = useMemo(
    () => categories.filter((c) => c.area === activeArea),
    [categories, activeArea]
  );

  const lowStockCount = useMemo(
    () =>
      areaItems.filter(
        (i) => i.track_stock && Number(i.stock_qty) <= Number(i.min_stock_alert)
      ).length,
    [areaItems]
  );

  const filteredItems = useMemo(() => {
    return areaItems.filter((item) => {
      if (typeFilter !== "all" && item.item_type !== typeFilter) return false;
      if (categoryFilter !== "all" && item.category_id !== categoryFilter)
        return false;
      if (
        onlyLowStock &&
        (!item.track_stock ||
          Number(item.stock_qty) > Number(item.min_stock_alert))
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
  }, [areaItems, typeFilter, categoryFilter, onlyLowStock, searchQuery]);

  // Ingredients candidates for BOM (all raw materials or both in the same area or all areas)
  const ingredientCandidates = useMemo(
    () =>
      items.filter(
        (i) =>
          i.item_type === "raw_material" ||
          i.item_type === "both" ||
          i.track_stock
      ),
    [items]
  );

  // Green bean & Roasted bean candidates for Roastery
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

  const roasteryTransferSources = useMemo(
    () => items.filter((i) => i.area === "roastery" && i.track_stock),
    [items]
  );

  const barTransferTargets = useMemo(() => {
    const selectedSource = items.find((i) => i.id === transferSourceId);
    return items.filter(
      (i) =>
        i.area === "bar" &&
        i.track_stock &&
        (!selectedSource || i.base_unit === selectedSource.base_unit)
    );
  }, [items, transferSourceId]);

  const filteredMovements = useMemo(() => {
    return stockMovements.filter((m) => {
      if (m.area !== activeArea) return false;
      if (movementItemFilter !== "all" && m.item_id !== movementItemFilter)
        return false;
      if (movementTypeFilter !== "all" && m.type !== movementTypeFilter)
        return false;
      return true;
    });
  }, [stockMovements, activeArea, movementItemFilter, movementTypeFilter]);

  // Weight loss preview for Roasting Batch
  const computedWeightLossPct = useMemo(() => {
    const g = Number(roastGreenWeight) || 0;
    const r = Number(roastOutputWeight) || 0;
    if (g <= 0 || r <= 0 || r > g) return 0;
    return Number((((g - r) / g) * 100).toFixed(2));
  }, [roastGreenWeight, roastOutputWeight]);

  const { activeModal, triggerSeq, clearQuickModal } = useQuickModalStore();

  // Open Add Menu Modal (Produk Jual / Menu POS)
  const openAddMenuModal = () => {
    setEditingItem(null);
    setDefaultModalItemType(activeArea === "bar" ? "menu_product" : "both");
    setItemModalOpen(true);
  };

  // Open Add Raw Material / Packaging Modal (Stok Bahan Baku & Kemasan Baru)
  const openAddRawMaterialModal = () => {
    setEditingItem(null);
    setDefaultModalItemType("raw_material");
    setItemModalOpen(true);
  };

  // Open Quick Restock Modal (Tambah Stok Masuk dengan pemilih item)
  const openQuickRestockModal = () => {
    setRestockModalItem(null);
    setRestockModalOpen(true);
  };

  useEffect(() => {
    if (initialAction === "jasa-roasting") {
      setActiveArea("roastery");
      setSubTab("roasting");
      return;
    }
    if (!isAdmin) return;
    if (initialAction === "add-menu") {
      openAddMenuModal();
    } else if (initialAction === "add-stock") {
      openQuickRestockModal();
    } else if (initialAction === "add-raw") {
      openAddRawMaterialModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAction, isAdmin]);

  useEffect(() => {
    if (!activeModal) return;
    if (isAdmin) {
      if (activeModal === "add-menu" || activeModal === "add-item") {
        openAddMenuModal();
      } else if (activeModal === "add-raw") {
        openAddRawMaterialModal();
      } else if (activeModal === "add-stock") {
        openQuickRestockModal();
      }
    }
    clearQuickModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModal, triggerSeq, isAdmin]);

  const openEditItemModal = (item: Item) => {
    setEditingItem(item);
    setDefaultModalItemType(item.item_type);
    setItemModalOpen(true);
  };

  const handleDeleteRowItem = async (item: Item) => {
    const ok = window.confirm(
      `Apakah Anda yakin ingin menghapus item "${item.name}" dari katalog?`
    );
    if (!ok) return;
    setIsSubmitting(true);
    const res = await deleteItemAction(item.id);
    setIsSubmitting(false);
    if (res.success) {
      setFeedback({ type: "success", text: res.message });
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.message });
    }
  };

  const openBomModal = (item: Item) => {
    setBomModalItem(item);
    const existing = (item.recipes || []).map((r) => ({
      ingredient_item_id: r.ingredient_item_id,
      qty_needed: Number(r.qty_needed),
    }));
    setBomRows(
      existing.length > 0
        ? existing
        : [{ ingredient_item_id: "", qty_needed: 1 }]
    );
  };

  const openUnitsModal = (item: Item) => {
    setUnitsModalItem(item);
    const existingUnits = (item.units || []).map((u) => ({
      unit_name: u.unit_name,
      conversion_factor: Number(u.conversion_factor),
      sell_price: Number(u.sell_price),
    }));
    setUnitRows(
      existingUnits.length > 0
        ? existingUnits
        : [
            { unit_name: "200gr", conversion_factor: 200, sell_price: 65000 },
            { unit_name: "500gr", conversion_factor: 500, sell_price: 150000 },
            { unit_name: "1kg", conversion_factor: 1000, sell_price: 280000 },
          ]
    );

    const existingTiers = (item.price_tiers || []).map((t) => ({
      min_qty: Number(t.min_qty),
      price_per_unit: Number(t.price_per_unit),
    }));
    setTierRows(existingTiers);
  };

  const openRestockModal = (item: Item) => {
    setRestockModalItem(item);
    setRestockModalOpen(true);
  };

  const openOpnameModal = (item: Item) => {
    setOpnameModalItem(item);
    setOpnameActualQty(String(item.stock_qty));
    setOpnameNotes("");
  };

  // Handlers
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    setIsSubmitting(true);
    const res = await createCategoryAction({
      area: activeArea,
      name: newCategoryName,
      description: newCategoryDesc,
    });
    setIsSubmitting(false);
    if (res.success) {
      setFeedback({ type: "success", text: res.message });
      setNewCategoryName("");
      setNewCategoryDesc("");
      setCategoryModalOpen(false);
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.message });
    }
  };

  const handleSaveBom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bomModalItem) return;
    setIsSubmitting(true);
    const res = await saveItemRecipesAction({
      parent_item_id: bomModalItem.id,
      recipes: bomRows,
    });
    setIsSubmitting(false);
    if (res.success) {
      setFeedback({ type: "success", text: res.message });
      setBomModalItem(null);
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.message });
    }
  };

  const handleSaveUnitsAndTiers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitsModalItem) return;
    setIsSubmitting(true);
    const res = await saveUnitsAndTiersAction({
      item_id: unitsModalItem.id,
      units: unitRows,
      tiers: tierRows,
    });
    setIsSubmitting(false);
    if (res.success) {
      setFeedback({ type: "success", text: res.message });
      setUnitsModalItem(null);
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.message });
    }
  };

  const handleSaveOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opnameModalItem) return;
    setIsSubmitting(true);
    const res = await recordStockOpnameAction({
      item_id: opnameModalItem.id,
      actual_qty: Number(opnameActualQty),
      notes: opnameNotes,
    });
    setIsSubmitting(false);
    if (res.success) {
      setFeedback({ type: "success", text: res.message });
      setOpnameModalItem(null);
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.message });
    }
  };

  const handleTransferStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferSourceId || !transferTargetId) {
      setFeedback({
        type: "error",
        text: "Pilih item sumber di Roastery dan item tujuan di Bar.",
      });
      return;
    }
    setIsSubmitting(true);
    const res = await transferRoasteryToBarAction({
      source_item_id: transferSourceId,
      target_item_id: transferTargetId,
      qty: Number(transferQty),
      notes: transferNotes,
    });
    setIsSubmitting(false);
    if (res.success) {
      setFeedback({ type: "success", text: res.message });
      setTransferQty("");
      setTransferNotes("");
      router.refresh();
    } else {
      setFeedback({ type: "error", text: res.message });
    }
  };

  // Calculate BOM total HPP for Admin preview
  const computeBomCost = (
    rows: { ingredient_item_id: string; qty_needed: number }[]
  ) => {
    return rows.reduce((sum, r) => {
      const ing = items.find((i) => i.id === r.ingredient_item_id);
      if (!ing) return sum;
      return sum + Number(ing.buy_price) * (Number(r.qty_needed) || 0);
    }, 0);
  };

  const movementBadge = (type: string) => {
    switch (type) {
      case "in":
        return "bg-emerald-100 text-emerald-800";
      case "out":
        return "bg-red-100 text-red-800";
      case "sale":
        return "bg-amber-100 text-amber-900";
      case "roasting_in":
        return "bg-orange-100 text-orange-900";
      case "roasting_out":
        return "bg-stone-200 text-stone-800";
      case "transfer_in":
        return "bg-blue-100 text-blue-800";
      case "transfer_out":
        return "bg-purple-100 text-purple-800";
      case "opname":
        return "bg-indigo-100 text-indigo-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Header + Area Tabs */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e2d1b5] bg-white p-5 shadow-sm lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-extrabold uppercase ${
                activeArea === "bar"
                  ? "bg-amber-100 text-amber-900"
                  : "bg-orange-100 text-orange-900"
              }`}
            >
              {activeArea === "bar" ? (
                <Coffee className="h-3.5 w-3.5" />
              ) : (
                <Flame className="h-3.5 w-3.5" />
              )}
              INVENTORY {activeArea === "bar" ? "BAR (KEDAI)" : "ROASTERY"}
            </span>
            {lowStockCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSubTab("items");
                  setOnlyLowStock(!onlyLowStock);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white shadow-xs transition hover:bg-red-700"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {lowStockCount} Stok Menipis
              </button>
            )}
          </div>
          <h1 className="mt-1.5 text-xl font-extrabold text-[#1a100c]">
            {activeArea === "bar"
              ? "Manajemen Menu, Resep (BOM), & Bahan Baku Bar"
              : "Manajemen Roasted Bean, Green Bean, Kemasan, & Roasting Batch"}
          </h1>
          <p className="text-xs text-[#6f4530]">
            {isAdmin
              ? "Mode Admin: Akses penuh CRUD, HPP, Resep BOM, Multi-Satuan, Roasting Batch, & Transfer Antar-Area."
              : "Mode Kasir: Cek ketersediaan stok & riwayat mutasi kartu stok sesuai area tugas."}
          </p>
        </div>

        {/* Area Switcher Tabs & CRUD Action Buttons inside Inventory */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="grid grid-cols-2 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] p-1 sm:flex">
            <button
              type="button"
              disabled={!canAccessBar}
              onClick={() => {
                setActiveArea("bar");
                setSubTab("items");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                activeArea === "bar" && subTab === "items"
                  ? "bg-amber-600 text-white shadow-xs"
                  : canAccessBar
                    ? "text-[#523222] hover:bg-[#efe5d4]"
                    : "cursor-not-allowed opacity-40"
              }`}
            >
              <Coffee className="h-4 w-4" />
              <span>Stok BAR</span>
              {!canAccessBar && <Lock className="h-3 w-3" />}
            </button>
            <button
              type="button"
              disabled={!canAccessRoastery}
              onClick={() => {
                setActiveArea("roastery");
                setSubTab("items");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                activeArea === "roastery" && subTab === "items"
                  ? "bg-orange-700 text-white shadow-xs"
                  : canAccessRoastery
                    ? "text-[#523222] hover:bg-[#efe5d4]"
                    : "cursor-not-allowed opacity-40"
              }`}
            >
              <Flame className="h-4 w-4" />
              <span>Stok ROASTERY</span>
              {!canAccessRoastery && <Lock className="h-3 w-3" />}
            </button>
          </div>

          {isAdmin && (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={() => setCategoryModalOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] px-3 py-2.5 text-xs font-bold text-[#3a2318] transition hover:bg-[#efe5d4]"
              >
                <FolderPlus className="h-4 w-4 shrink-0 text-[#b45309]" />
                <span className="truncate">+ Kategori</span>
              </button>
              <button
                type="button"
                onClick={openAddRawMaterialModal}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e2d1b5] bg-white px-3 py-2.5 text-xs font-bold text-[#3a2318] shadow-2xs transition hover:bg-[#f8f3ea]"
              >
                <Package className="h-4 w-4 shrink-0 text-[#b45309]" />
                <span className="truncate">+ Bahan Baku</span>
              </button>
              <button
                type="button"
                onClick={openQuickRestockModal}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-800"
              >
                <PackagePlus className="h-4 w-4 shrink-0" />
                <span className="truncate">+ Tambah Stok</span>
              </button>
              <button
                type="button"
                onClick={openAddMenuModal}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#261710] px-3.5 py-2.5 text-xs font-extrabold text-[#fdfbf7] shadow-sm transition hover:bg-[#3a2318]"
              >
                <Plus className="h-4 w-4 shrink-0 text-amber-400" />
                <span className="truncate">
                  + Menu {activeArea === "bar" ? "Bar" : "Roastery"}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border p-3.5 text-xs font-semibold ${
            feedback.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs (Horizontally scrollable on mobile, wrapped on tablet/desktop) */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-[#e2d1b5] pb-2 sm:flex-wrap">
        <button
          type="button"
          onClick={() => setSubTab("items")}
          className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap transition sm:px-4 ${
            subTab === "items"
              ? "bg-[#261710] text-[#fdfbf7] shadow-xs"
              : "bg-white text-[#523222] ring-1 ring-[#e2d1b5] hover:bg-[#f8f3ea]"
          }`}
        >
          <Package className="h-4 w-4" />
          <span>Daftar Katalog &amp; Stok ({areaItems.length})</span>
        </button>

        {canAccessRoastery && (
          <button
            type="button"
            onClick={() => setSubTab("roasting")}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-extrabold whitespace-nowrap transition sm:px-4 ${
              subTab === "roasting"
                ? "bg-orange-800 text-white shadow-xs"
                : "bg-white text-orange-950 ring-1 ring-orange-300 hover:bg-orange-50"
            }`}
          >
            <Flame className="h-4 w-4" />
            <span>
              Jasa Roasting (Rp 50rb) &amp; Log Fee Roaster (Rp 10rb)
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setSubTab("transfer")}
          className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap transition sm:px-4 ${
            subTab === "transfer"
              ? "bg-amber-700 text-white shadow-xs"
              : "bg-white text-amber-950 ring-1 ring-amber-300 hover:bg-amber-50"
          }`}
        >
          <ArrowRightLeft className="h-4 w-4" />
          <span>Internal Transfer (Roastery &rarr; Bar)</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("movements")}
          className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap transition sm:px-4 ${
            subTab === "movements"
              ? "bg-[#261710] text-[#fdfbf7] shadow-xs"
              : "bg-white text-[#523222] ring-1 ring-[#e2d1b5] hover:bg-[#f8f3ea]"
          }`}
        >
          <History className="h-4 w-4" />
          <span>Kartu Stok &amp; Riwayat Mutasi</span>
        </button>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: DAFTAR ITEM & STOK */}
      {/* ==================================================================== */}
      {subTab === "items" && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6f4530]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari Nama Item, SKU, atau Scan Barcode..."
                className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] py-2 pr-3 pl-10 text-xs font-medium text-[#1a100c] focus:border-[#d97706] focus:outline-none"
              />
            </div>

            <div>
              <select
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as "all" | ItemType)
                }
                className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#3a2318] focus:border-[#d97706] focus:outline-none"
              >
                <option value="all">Semua Tipe Item</option>
                <option value="menu_product">Menu / Produk Jual</option>
                <option value="raw_material">Bahan Baku / Kemasan</option>
                <option value="both">Keduanya (Produk &amp; Bahan)</option>
              </select>
            </div>

            <div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#3a2318] focus:border-[#d97706] focus:outline-none"
              >
                <option value="all">Semua Kategori</option>
                {areaCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center">
              <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] px-3 py-2 text-xs font-bold text-[#3a2318] select-none hover:bg-[#efe5d4]">
                <input
                  type="checkbox"
                  checked={onlyLowStock}
                  onChange={(e) => setOnlyLowStock(e.target.checked)}
                  className="h-4 w-4 accent-red-600"
                />
                <span className="text-red-700">Hanya Stok Menipis</span>
              </label>
            </div>
          </div>

          {/* Mobile Card View (< md) */}
          <div className="space-y-3 md:hidden">
            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-[#e2d1b5] bg-white p-8 text-center text-xs text-[#6f4530]">
                Tidak ada item yang sesuai dengan filter pencarian.
              </div>
            ) : (
              filteredItems.map((item) => {
                const isLow =
                  item.track_stock &&
                  Number(item.stock_qty) <= Number(item.min_stock_alert);
                const recipesCount = item.recipes?.length || 0;
                const unitsCount = item.units?.length || 0;

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-4 text-xs shadow-xs ${
                      isLow
                        ? "border-red-300 bg-red-50/40"
                        : "border-[#e2d1b5] bg-white"
                    } ${!item.is_active ? "opacity-50" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-[#efe5d4] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#3a2318]">
                            {item.sku}
                          </span>
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                            {item.category?.name || "Umum"}
                          </span>
                        </div>
                        <div className="mt-1.5 text-sm font-extrabold text-[#1a100c]">
                          {item.name}
                        </div>
                      </div>

                      {item.track_stock ? (
                        <div className="text-right">
                          <span
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                              isLow
                                ? "bg-red-600 text-white"
                                : "bg-[#f8f3ea] text-[#1a100c]"
                            }`}
                          >
                            {isLow && <AlertTriangle className="h-3.5 w-3.5" />}
                            {formatNumber(item.stock_qty)} {item.base_unit}
                          </span>
                          <div className="mt-0.5 text-[10px] text-[#6f4530]">
                            Min: {formatNumber(item.min_stock_alert)}{" "}
                            {item.base_unit}
                          </div>
                        </div>
                      ) : (
                        <span className="rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800">
                          Potong BOM
                        </span>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-[#efe5d4] bg-[#fdfbf7] p-2.5">
                      <div>
                        <div className="text-[10px] text-[#6f4530]">
                          Harga Jual
                        </div>
                        <div className="font-extrabold text-[#1a100c]">
                          {unitsCount > 0
                            ? `${unitsCount} Satuan Kemasan`
                            : Number(item.sell_price) > 0
                              ? `${formatRupiah(item.sell_price)}/${item.base_unit}`
                              : "-"}
                        </div>
                      </div>
                      {isAdmin && (
                        <div>
                          <div className="text-[10px] text-[#6f4530]">
                            HPP Dasar
                          </div>
                          <div className="font-bold text-[#3a2318]">
                            {formatRupiah(item.buy_price)}/{item.base_unit}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Touch-friendly Action Buttons */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#efe5d4] pt-3">
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openRestockModal(item)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white"
                          >
                            <PackagePlus className="h-3.5 w-3.5" />
                            <span>+ Stok</span>
                          </button>

                          {item.track_stock && (
                            <button
                              type="button"
                              onClick={() => openOpnameModal(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#e2d1b5] bg-[#f8f3ea] px-2.5 py-1.5 text-[11px] font-bold text-[#3a2318]"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              <span>Opname</span>
                            </button>
                          )}

                          {item.item_type !== "raw_material" && (
                            <button
                              type="button"
                              onClick={() => openBomModal(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900"
                            >
                              <ChefHat className="h-3.5 w-3.5" />
                              <span>BOM ({recipesCount})</span>
                            </button>
                          )}

                          {item.area === "roastery" &&
                            item.item_type !== "raw_material" && (
                              <button
                                type="button"
                                onClick={() => openUnitsModal(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-[11px] font-bold text-orange-900"
                              >
                                <Layers className="h-3.5 w-3.5" />
                                <span>Satuan</span>
                              </button>
                            )}

                          <button
                            type="button"
                            onClick={() => openEditItemModal(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#523222]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteRowItem(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-bold text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setMovementItemFilter(item.id);
                          setSubTab("movements");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#e2d1b5] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#523222]"
                      >
                        <History className="h-3.5 w-3.5" />
                        <span>Kartu Stok</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Tablet & Desktop Items Table (>= md) */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#e2d1b5] bg-white shadow-xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e2d1b5] bg-[#f8f3ea] text-[11px] font-bold tracking-wider text-[#523222] uppercase">
                    <th className="px-4 py-3">SKU / Item</th>
                    <th className="px-3 py-3">Tipe &amp; Kategori</th>
                    <th className="px-3 py-3">Konfigurasi (BOM / Satuan)</th>
                    {isAdmin && (
                      <th className="px-3 py-3 text-right">HPP / Satuan</th>
                    )}
                    <th className="px-3 py-3 text-right">Harga Jual</th>
                    <th className="px-3 py-3 text-right">Stok Saat Ini</th>
                    <th className="px-4 py-3 text-right">Aksi Operasional</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efe5d4]">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isAdmin ? 7 : 6}
                        className="px-4 py-10 text-center text-sm text-[#6f4530]"
                      >
                        Tidak ada item yang sesuai dengan filter pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const isLow =
                        item.track_stock &&
                        Number(item.stock_qty) <= Number(item.min_stock_alert);
                      const recipesCount = item.recipes?.length || 0;
                      const unitsCount = item.units?.length || 0;
                      const tiersCount = item.price_tiers?.length || 0;

                      // Hitung HPP dari resep jika item adalah menu dengan BOM
                      const bomCost =
                        recipesCount > 0
                          ? (item.recipes || []).reduce((acc, r) => {
                              const ing = items.find(
                                (i) => i.id === r.ingredient_item_id
                              );
                              return (
                                acc +
                                (ing ? Number(ing.buy_price) : 0) *
                                  Number(r.qty_needed)
                              );
                            }, 0)
                          : Number(item.buy_price);

                      return (
                        <tr
                          key={item.id}
                          className={`transition hover:bg-[#fdfbf7] ${
                            !item.is_active ? "opacity-50" : ""
                          } ${isLow ? "bg-red-50/40" : ""}`}
                        >
                          {/* SKU & Name */}
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="rounded bg-[#efe5d4] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#3a2318]">
                                {item.sku}
                              </span>
                              {item.barcode && (
                                <span className="font-mono text-[10px] text-[#6f4530]">
                                  #{item.barcode}
                                </span>
                              )}
                              {!item.is_active && (
                                <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-bold text-stone-700">
                                  Nonaktif
                                </span>
                              )}
                            </div>
                            <div className="mt-1 font-bold text-[#1a100c]">
                              {item.name}
                            </div>
                          </td>

                          {/* Type & Category */}
                          <td className="px-3 py-3">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                item.item_type === "menu_product"
                                  ? "bg-amber-100 text-amber-900"
                                  : item.item_type === "raw_material"
                                    ? "bg-stone-200 text-stone-800"
                                    : "bg-orange-100 text-orange-900"
                              }`}
                            >
                              {item.item_type === "menu_product"
                                ? "Produk Jual"
                                : item.item_type === "raw_material"
                                  ? "Bahan Baku / Kemasan"
                                  : "Produk & Bahan"}
                            </span>
                            <div className="mt-1 text-[11px] text-[#6f4530]">
                              {item.category?.name || "Tanpa Kategori"}
                            </div>
                          </td>

                          {/* BOM & Multi-unit summary */}
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              {recipesCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                                  <ChefHat className="h-3 w-3" />
                                  Resep BOM ({recipesCount} bahan)
                                </span>
                              )}
                              {unitsCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-900">
                                  <Layers className="h-3 w-3" />
                                  {item.units
                                    ?.map((u) => u.unit_name)
                                    .join(", ")}
                                </span>
                              )}
                              {tiersCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-900">
                                  Grosir ({tiersCount} tier)
                                </span>
                              )}
                              {recipesCount === 0 &&
                                unitsCount === 0 &&
                                tiersCount === 0 && (
                                  <span className="text-[11px] text-[#6f4530]">
                                    Satuan Dasar: {item.base_unit}
                                  </span>
                                )}
                            </div>
                          </td>

                          {/* HPP (Admin Only) */}
                          {isAdmin && (
                            <td className="px-3 py-3 text-right font-medium text-[#3a2318]">
                              <div>
                                {formatRupiah(bomCost)}
                                <span className="text-[10px] text-[#6f4530]">
                                  /{recipesCount > 0 ? "porsi" : item.base_unit}
                                </span>
                              </div>
                              {recipesCount > 0 && (
                                <div className="text-[10px] text-emerald-700">
                                  Otomatis dari BOM
                                </div>
                              )}
                            </td>
                          )}

                          {/* Sell Price */}
                          <td className="px-3 py-3 text-right font-bold text-[#1a100c]">
                            {unitsCount > 0 ? (
                              <div className="space-y-0.5">
                                {item.units?.map((u) => (
                                  <div key={u.id} className="text-[11px]">
                                    <span className="font-normal text-[#6f4530]">
                                      {u.unit_name}:
                                    </span>{" "}
                                    {formatRupiah(u.sell_price)}
                                  </div>
                                ))}
                              </div>
                            ) : Number(item.sell_price) > 0 ? (
                              <div>
                                {formatRupiah(item.sell_price)}
                                <span className="text-[10px] font-normal text-[#6f4530]">
                                  /{item.base_unit}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] font-normal text-[#6f4530]">
                                -
                              </span>
                            )}
                          </td>

                          {/* Stock Qty + Low Stock Red Indicator */}
                          <td className="px-3 py-3 text-right">
                            {item.track_stock ? (
                              <div>
                                <div
                                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                                    isLow
                                      ? "bg-red-600 text-white shadow-2xs"
                                      : "bg-[#f8f3ea] text-[#1a100c]"
                                  }`}
                                >
                                  {isLow && (
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                  )}
                                  <span>
                                    {formatNumber(item.stock_qty)}{" "}
                                    {item.base_unit}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[10px] text-[#6f4530]">
                                  Min. Alert: {formatNumber(item.min_stock_alert)}{" "}
                                  {item.base_unit}
                                </div>
                              </div>
                            ) : (
                              <span className="inline-block rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">
                                Potong Bahan (BOM)
                              </span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="px-4 py-3 text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              {isAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openRestockModal(item)}
                                    title="Tambah Stok Masuk / Koreksi Keluar"
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-800"
                                  >
                                    <PackagePlus className="h-3.5 w-3.5" />
                                    <span>+ Stok</span>
                                  </button>

                                  {item.track_stock && (
                                    <button
                                      type="button"
                                      onClick={() => openOpnameModal(item)}
                                      title="Stok Opname Fisik"
                                      className="inline-flex items-center gap-1 rounded-lg border border-[#e2d1b5] bg-[#f8f3ea] px-2 py-1.5 text-[11px] font-bold text-[#3a2318] transition hover:bg-[#efe5d4]"
                                    >
                                      <ClipboardCheck className="h-3.5 w-3.5" />
                                      <span>Opname</span>
                                    </button>
                                  )}

                                  {item.item_type !== "raw_material" && (
                                    <button
                                      type="button"
                                      onClick={() => openBomModal(item)}
                                      title="Atur Resep / BOM"
                                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100"
                                    >
                                      <ChefHat className="h-3.5 w-3.5" />
                                      <span>BOM</span>
                                    </button>
                                  )}

                                  {item.area === "roastery" &&
                                    item.item_type !== "raw_material" && (
                                      <button
                                        type="button"
                                        onClick={() => openUnitsModal(item)}
                                        title="Atur Multi-Satuan (200gr/500gr/1kg) & Harga Grosir"
                                        className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-2 py-1.5 text-[11px] font-bold text-orange-900 transition hover:bg-orange-100"
                                      >
                                        <Layers className="h-3.5 w-3.5" />
                                        <span>Satuan &amp; Grosir</span>
                                      </button>
                                    )}

                                  <button
                                    type="button"
                                    onClick={() => openEditItemModal(item)}
                                    title="Edit Item Katalog"
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#e2d1b5] bg-white px-2 py-1.5 text-[11px] font-bold text-[#523222] transition hover:bg-[#f8f3ea]"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                    <span>Edit</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRowItem(item)}
                                    title="Hapus Item dari Katalog"
                                    className="rounded-lg border border-red-200 bg-red-50 p-1.5 text-red-700 transition hover:bg-red-100"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setMovementItemFilter(item.id);
                                  setSubTab("movements");
                                }}
                                title="Lihat Kartu Stok Item Ini"
                                className="inline-flex items-center gap-1 rounded-lg border border-[#e2d1b5] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#523222] transition hover:bg-[#f8f3ea]"
                              >
                                <History className="h-3.5 w-3.5" />
                                <span>Kartu Stok</span>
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
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: JASA ROASTING (RP 50RB/BATCH), LOG ROASTER (FEE RP 10RB), & PRODUKSI */}
      {/* ==================================================================== */}
      {subTab === "roasting" && (
        <RoastingServicePanel
          profile={profile}
          items={items}
          roastingBatches={roastingBatches}
          onSuccessFeedback={(msg) =>
            setFeedback({ type: "success", text: msg })
          }
        />
      )}

      {/* ==================================================================== */}
      {/* TAB 3: INTERNAL TRANSFER (ROASTERY -> BAR) */}
      {/* ==================================================================== */}
      {subTab === "transfer" && (
        <div className="mx-auto max-w-2xl rounded-2xl border border-amber-300 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-3 border-b border-[#efe5d4] pb-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-600 text-white">
              <ArrowRightLeft className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#1a100c]">
                Internal Transfer: ROASTERY &rarr; BAR (Kedai)
              </h2>
              <p className="text-xs text-[#6f4530]">
                Memindahkan stok Roasted Bean atau Kemasan dari Roastery ke
                operasional Bar tanpa masuk ke omzet penjualan.
              </p>
            </div>
          </div>

          <form onSubmit={handleTransferStock} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#3a2318]">
                1. Pilih Item Sumber di Area ROASTERY
              </label>
              <select
                required
                value={transferSourceId}
                onChange={(e) => {
                  setTransferSourceId(e.target.value);
                  setTransferTargetId("");
                }}
                className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2.5 text-xs font-semibold text-[#1a100c]"
              >
                <option value="">-- Pilih Item Roastery --</option>
                {roasteryTransferSources.map((src) => (
                  <option key={src.id} value={src.id}>
                    [{src.sku}] {src.name} — Stok:{" "}
                    {formatNumber(src.stock_qty)} {src.base_unit}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#3a2318]">
                2. Pilih Item Tujuan di Area BAR (Satuan dasar harus sama)
              </label>
              <select
                required
                value={transferTargetId}
                onChange={(e) => setTransferTargetId(e.target.value)}
                className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2.5 text-xs font-semibold text-[#1a100c]"
              >
                <option value="">-- Pilih Item Bar Tujuan --</option>
                {barTransferTargets.map((tgt) => (
                  <option key={tgt.id} value={tgt.id}>
                    [{tgt.sku}] {tgt.name} — Stok Saat Ini:{" "}
                    {formatNumber(tgt.stock_qty)} {tgt.base_unit}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#3a2318]">
                  Jumlah Transfer (dalam satuan dasar)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  placeholder="Misal: 2000 (gram)"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 text-sm font-bold text-[#1a100c]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#3a2318]">
                  Catatan Mutasi
                </label>
                <input
                  type="text"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="Refill hopper grinder espresso Bar"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 text-xs text-[#1a100c]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRightLeft className="h-4 w-4" />
              )}
              <span>Proses Transfer Stok (Roastery &rarr; Bar)</span>
            </button>
          </form>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: KARTU STOK & RIWAYAT MUTASI */}
      {/* ==================================================================== */}
      {subTab === "movements" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#e2d1b5] bg-white p-4 shadow-xs sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-[#6f4530]">
                Filter Item ({activeArea.toUpperCase()})
              </label>
              <select
                value={movementItemFilter}
                onChange={(e) => setMovementItemFilter(e.target.value)}
                className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#1a100c]"
              >
                <option value="all">Semua Item di Area Ini</option>
                {areaItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    [{item.sku}] {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-[#6f4530]">
                Tipe Mutasi Stok
              </label>
              <select
                value={movementTypeFilter}
                onChange={(e) => setMovementTypeFilter(e.target.value)}
                className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 text-xs font-semibold text-[#1a100c]"
              >
                <option value="all">Semua Tipe Mutasi</option>
                <option value="in">Restock Masuk (in)</option>
                <option value="out">Keluar Manual (out)</option>
                <option value="sale">Penjualan POS / BOM (sale)</option>
                <option value="roasting_in">Hasil Roasting (roasting_in)</option>
                <option value="roasting_out">
                  Input Green Bean (roasting_out)
                </option>
                <option value="transfer_in">
                  Transfer Masuk (transfer_in)
                </option>
                <option value="transfer_out">
                  Transfer Keluar (transfer_out)
                </option>
                <option value="opname">Stok Opname (opname)</option>
              </select>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setMovementItemFilter("all");
                  setMovementTypeFilter("all");
                }}
                className="w-full rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] px-3 py-2 text-xs font-bold text-[#3a2318] hover:bg-[#efe5d4]"
              >
                Reset Filter Kartu Stok
              </button>
            </div>
          </div>

          {/* Mobile Card View for Stock Movements (< md) */}
          <div className="space-y-2.5 md:hidden">
            {filteredMovements.length === 0 ? (
              <div className="rounded-2xl border border-[#e2d1b5] bg-white p-8 text-center text-xs text-[#6f4530]">
                Belum ada riwayat mutasi stok untuk filter ini.
              </div>
            ) : (
              filteredMovements.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-[#e2d1b5] bg-white p-3.5 text-xs shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-[#1a100c]">
                        {m.item?.name || "-"}
                      </div>
                      <div className="text-[10px] text-[#6f4530]">
                        {formatDateTime(m.created_at)}
                      </div>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${movementBadge(
                        m.type
                      )}`}
                    >
                      {m.type}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between border-t border-dashed border-[#efe5d4] pt-2">
                    <span className="text-[11px] text-[#3a2318]">
                      {m.notes || "-"}
                    </span>
                    <span
                      className={`shrink-0 text-sm font-extrabold ${
                        Number(m.qty_change) > 0
                          ? "text-emerald-700"
                          : "text-red-700"
                      }`}
                    >
                      {Number(m.qty_change) > 0
                        ? `+${formatNumber(m.qty_change)}`
                        : formatNumber(m.qty_change)}{" "}
                      {m.item?.base_unit}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Tablet & Desktop Table for Stock Movements (>= md) */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#e2d1b5] bg-white shadow-xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e2d1b5] bg-[#f8f3ea] text-[11px] font-bold text-[#523222] uppercase">
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-3 py-3">Item</th>
                    <th className="px-3 py-3">Tipe Mutasi</th>
                    <th className="px-3 py-3 text-right">Perubahan Qty</th>
                    <th className="px-4 py-3">Keterangan / Referensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efe5d4]">
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-[#6f4530]"
                      >
                        Belum ada riwayat mutasi stok untuk filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map((m) => (
                      <tr key={m.id} className="hover:bg-[#fdfbf7]">
                        <td className="px-4 py-2.5 whitespace-nowrap text-[#6f4530]">
                          {formatDateTime(m.created_at)}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-[#1a100c]">
                          {m.item?.name || "-"}
                          <span className="ml-1.5 font-mono text-[10px] font-normal text-[#6f4530]">
                            ({m.item?.sku})
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${movementBadge(
                              m.type
                            )}`}
                          >
                            {m.type}
                          </span>
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-extrabold ${
                            Number(m.qty_change) > 0
                              ? "text-emerald-700"
                              : "text-red-700"
                          }`}
                        >
                          {Number(m.qty_change) > 0
                            ? `+${formatNumber(m.qty_change)}`
                            : formatNumber(m.qty_change)}{" "}
                          {m.item?.base_unit}
                        </td>
                        <td className="px-4 py-2.5 text-[#3a2318]">
                          {m.notes || "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 1 & 5: CRUD KATALOG ITEM (TAMBAH/EDIT/HAPUS) & TAMBAH STOK */}
      {/* ==================================================================== */}
      {isAdmin && (
        <CatalogCrudModals
          activeArea={activeArea}
          items={items}
          categories={categories}
          itemModalOpen={itemModalOpen}
          setItemModalOpen={setItemModalOpen}
          editingItem={editingItem}
          defaultItemType={defaultModalItemType}
          restockModalOpen={restockModalOpen}
          setRestockModalOpen={setRestockModalOpen}
          initialRestockItem={restockModalItem}
          onSuccessMessage={(msg) => setFeedback({ type: "success", text: msg })}
        />
      )}

      {/* ==================================================================== */}
      {/* MODAL 2: TAMBAH KATEGORI */}
      {/* ==================================================================== */}
      {categoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <h3 className="text-base font-extrabold text-[#1a100c]">
                Tambah Kategori ({activeArea.toUpperCase()})
              </h3>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateCategory} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-[#3a2318]">
                  Nama Kategori
                </label>
                <input
                  type="text"
                  required
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Contoh: Manual Brew / Single Origin"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#3a2318]">
                  Deskripsi (Opsional)
                </label>
                <input
                  type="text"
                  value={newCategoryDesc}
                  onChange={(e) => setNewCategoryDesc(e.target.value)}
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(false)}
                  className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2 font-bold text-[#523222]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[#261710] px-4 py-2 font-bold text-white"
                >
                  Simpan Kategori
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 3: RESEP / BOM (BILL OF MATERIALS) */}
      {/* ==================================================================== */}
      {bomModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1a100c]">
                  Resep / BOM: {bomModalItem.name}
                </h3>
                <p className="text-[11px] text-[#6f4530]">
                  Bahan baku di bawah ini akan otomatis terpotong setiap kali
                  menu terjual di POS.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBomModalItem(null)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBom} className="space-y-3 text-xs">
              {bomRows.map((row, idx) => {
                const selectedIng = items.find(
                  (i) => i.id === row.ingredient_item_id
                );
                return (
                  <div
                    key={idx}
                    className="flex items-center gap-2 rounded-xl border border-[#e2d1b5] bg-white p-2.5"
                  >
                    <div className="flex-1">
                      <select
                        value={row.ingredient_item_id}
                        onChange={(e) => {
                          const next = [...bomRows];
                          next[idx].ingredient_item_id = e.target.value;
                          setBomRows(next);
                        }}
                        className="w-full rounded-lg border border-[#e2d1b5] bg-[#fdfbf7] px-2.5 py-1.5 font-semibold"
                      >
                        <option value="">-- Pilih Bahan Baku / Cup --</option>
                        {ingredientCandidates
                          .filter((ing) => ing.id !== bomModalItem.id)
                          .map((ing) => (
                            <option key={ing.id} value={ing.id}>
                              [{ing.area.toUpperCase()}] {ing.name} (
                              {ing.base_unit} &bull; HPP:{" "}
                              {formatRupiah(ing.buy_price)})
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="w-28">
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        value={row.qty_needed}
                        onChange={(e) => {
                          const next = [...bomRows];
                          next[idx].qty_needed = Number(e.target.value);
                          setBomRows(next);
                        }}
                        className="w-full rounded-lg border border-[#e2d1b5] px-2.5 py-1.5 text-right font-bold"
                      />
                    </div>

                    <span className="w-10 text-[11px] font-semibold text-[#6f4530]">
                      {selectedIng?.base_unit || "unit"}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setBomRows(bomRows.filter((_, i) => i !== idx))
                      }
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() =>
                  setBomRows([
                    ...bomRows,
                    { ingredient_item_id: "", qty_needed: 1 },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-xl border border-dashed border-[#6f4530] px-3 py-2 text-xs font-bold text-[#3a2318] hover:bg-[#efe5d4]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Baris Bahan Baku</span>
              </button>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-emerald-950">
                    Total Estimasi HPP Resep per Porsi:
                  </span>
                  <span className="text-sm font-extrabold text-emerald-800">
                    {formatRupiah(computeBomCost(bomRows))}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-emerald-700">
                  Harga Jual Menu: {formatRupiah(bomModalItem.sell_price)}{" "}
                  &bull; Estimasi Margin Kotor:{" "}
                  {formatRupiah(
                    Number(bomModalItem.sell_price) - computeBomCost(bomRows)
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-[#e2d1b5] pt-3">
                <button
                  type="button"
                  onClick={() => setBomModalItem(null)}
                  className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2 font-bold text-[#523222]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[#261710] px-5 py-2 font-bold text-white"
                >
                  Simpan Resep BOM
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 4: MULTI-SATUAN & HARGA GROSIR ROASTERY */}
      {/* ==================================================================== */}
      {unitsModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1a100c]">
                  Multi-Satuan &amp; Grosir: {unitsModalItem.name}
                </h3>
                <p className="text-[11px] text-[#6f4530]">
                  Satuan Dasar: <strong>{unitsModalItem.base_unit}</strong>.
                  Atur konversi kemasan (200gr, 500gr, 1kg) &amp; harga grosir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUnitsModalItem(null)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveUnitsAndTiers}
              className="space-y-5 text-xs"
            >
              {/* Multi-Satuan Section */}
              <div className="space-y-2">
                <div className="font-extrabold text-[#3a2318] uppercase">
                  1. Varian Kemasan / Multi-Satuan (item_units)
                </div>
                {unitRows.map((u, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded-xl border border-[#e2d1b5] bg-white p-2"
                  >
                    <div className="col-span-4">
                      <label className="text-[10px] text-[#6f4530]">
                        Nama Satuan
                      </label>
                      <input
                        type="text"
                        placeholder="200gr / 1kg"
                        value={u.unit_name}
                        onChange={(e) => {
                          const next = [...unitRows];
                          next[idx].unit_name = e.target.value;
                          setUnitRows(next);
                        }}
                        className="w-full rounded-lg border border-[#e2d1b5] px-2 py-1 font-bold"
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="text-[10px] text-[#6f4530]">
                        Konversi ({unitsModalItem.base_unit})
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={u.conversion_factor}
                        onChange={(e) => {
                          const next = [...unitRows];
                          next[idx].conversion_factor = Number(e.target.value);
                          setUnitRows(next);
                        }}
                        className="w-full rounded-lg border border-[#e2d1b5] px-2 py-1 font-bold"
                      />
                    </div>
                    <div className="col-span-4">
                      <label className="text-[10px] text-[#6f4530]">
                        Harga Jual (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={u.sell_price}
                        onChange={(e) => {
                          const next = [...unitRows];
                          next[idx].sell_price = Number(e.target.value);
                          setUnitRows(next);
                        }}
                        className="w-full rounded-lg border border-[#e2d1b5] px-2 py-1 font-bold"
                      />
                    </div>
                    <div className="col-span-1 flex justify-end pt-4">
                      <button
                        type="button"
                        onClick={() =>
                          setUnitRows(unitRows.filter((_, i) => i !== idx))
                        }
                        className="text-red-600 hover:text-red-800"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setUnitRows([
                      ...unitRows,
                      {
                        unit_name: "",
                        conversion_factor: 200,
                        sell_price: 50000,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#6f4530] px-3 py-1.5 font-bold text-[#3a2318]"
                >
                  <Plus className="h-3.5 w-3.5" /> Tambah Satuan Kemasan
                </button>
              </div>

              {/* Harga Grosir Bertingkat Section */}
              <div className="space-y-2 border-t border-[#e2d1b5] pt-4">
                <div className="font-extrabold text-[#3a2318] uppercase">
                  2. Harga Grosir Bertingkat / Tiered Pricing (item_price_tiers)
                </div>
                {tierRows.map((t, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded-xl border border-[#e2d1b5] bg-white p-2"
                  >
                    <div className="col-span-5">
                      <label className="text-[10px] text-[#6f4530]">
                        Minimal Pembelian (Qty Pack)
                      </label>
                      <input
                        type="number"
                        min={2}
                        value={t.min_qty}
                        onChange={(e) => {
                          const next = [...tierRows];
                          next[idx].min_qty = Number(e.target.value);
                          setTierRows(next);
                        }}
                        className="w-full rounded-lg border border-[#e2d1b5] px-2 py-1 font-bold"
                      />
                    </div>
                    <div className="col-span-6">
                      <label className="text-[10px] text-[#6f4530]">
                        Harga Grosir per Unit/Pack (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={t.price_per_unit}
                        onChange={(e) => {
                          const next = [...tierRows];
                          next[idx].price_per_unit = Number(e.target.value);
                          setTierRows(next);
                        }}
                        className="w-full rounded-lg border border-[#e2d1b5] px-2 py-1 font-bold"
                      />
                    </div>
                    <div className="col-span-1 flex justify-end pt-4">
                      <button
                        type="button"
                        onClick={() =>
                          setTierRows(tierRows.filter((_, i) => i !== idx))
                        }
                        className="text-red-600 hover:text-red-800"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setTierRows([
                      ...tierRows,
                      { min_qty: 5, price_per_unit: 200000 },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#6f4530] px-3 py-1.5 font-bold text-[#3a2318]"
                >
                  <Plus className="h-3.5 w-3.5" /> Tambah Tier Grosir
                </button>
              </div>

              <div className="flex justify-end gap-2 border-t border-[#e2d1b5] pt-3">
                <button
                  type="button"
                  onClick={() => setUnitsModalItem(null)}
                  className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2 font-bold text-[#523222]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[#261710] px-5 py-2 font-bold text-white"
                >
                  Simpan Satuan &amp; Grosir
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 6: STOK OPNAME FISIK */}
      {/* ==================================================================== */}
      {opnameModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#1a100c]">
                  Stok Opname: {opnameModalItem.name}
                </h3>
                <p className="text-[11px] text-[#6f4530]">
                  Stok Sistem Saat Ini:{" "}
                  <strong>
                    {formatNumber(opnameModalItem.stock_qty)}{" "}
                    {opnameModalItem.base_unit}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpnameModalItem(null)}
                className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveOpname} className="space-y-3.5 text-xs">
              <div>
                <label className="mb-1 block font-bold text-[#3a2318]">
                  Hasil Hitung Fisik Aktual ({opnameModalItem.base_unit})
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  value={opnameActualQty}
                  onChange={(e) => setOpnameActualQty(e.target.value)}
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 text-sm font-bold"
                />
              </div>

              <div className="rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] p-3">
                <div className="flex justify-between">
                  <span>Selisih Opname:</span>
                  <span className="font-extrabold">
                    {Number(opnameActualQty) -
                      Number(opnameModalItem.stock_qty) >
                    0
                      ? `+${formatNumber(
                          Number(opnameActualQty) -
                            Number(opnameModalItem.stock_qty)
                        )}`
                      : formatNumber(
                          Number(opnameActualQty) -
                            Number(opnameModalItem.stock_qty)
                        )}{" "}
                    {opnameModalItem.base_unit}
                  </span>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-[#3a2318]">
                  Alasan / Catatan Opname
                </label>
                <input
                  type="text"
                  required
                  value={opnameNotes}
                  onChange={(e) => setOpnameNotes(e.target.value)}
                  placeholder="Misal: Opname rutin penutupan shift"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setOpnameModalItem(null)}
                  className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2 font-bold text-[#523222]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[#261710] px-5 py-2 font-bold text-white"
                >
                  Simpan Opname
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
