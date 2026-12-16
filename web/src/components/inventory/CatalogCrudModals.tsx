"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  upsertItemAction,
  deleteItemAction,
  recordStockRestockOrOutAction,
} from "@/app/(app)/inventory/actions";
import { formatNumber } from "@/lib/utils";
import type {
  BaseUnit,
  BusinessArea,
  Category,
  Item,
  ItemType,
} from "@/types/database";
import {
  X,
  Loader2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Plus,
  PackagePlus,
} from "lucide-react";

interface CatalogCrudModalsProps {
  activeArea: BusinessArea;
  items: Item[];
  categories: Category[];
  // Controlled modal states
  itemModalOpen: boolean;
  setItemModalOpen: (open: boolean) => void;
  editingItem: Item | null;
  defaultItemType?: ItemType;
  restockModalOpen: boolean;
  setRestockModalOpen: (open: boolean) => void;
  initialRestockItem?: Item | null;
  onSuccessMessage?: (msg: string) => void;
}

export function CatalogCrudModals({
  activeArea,
  items,
  categories,
  itemModalOpen,
  setItemModalOpen,
  editingItem,
  defaultItemType = "menu_product",
  restockModalOpen,
  setRestockModalOpen,
  initialRestockItem,
  onSuccessMessage,
}: CatalogCrudModalsProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Item Form State
  const [formArea, setFormArea] = useState<BusinessArea>(activeArea);
  const [formType, setFormType] = useState<ItemType>(defaultItemType);
  const [formSku, setFormSku] = useState("");
  const [formBarcode, setFormBarcode] = useState("");
  const [formName, setFormName] = useState("");
  const [formCategoryId, setFormCategoryId] = useState("");
  const [useNewCategory, setUseNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [formBaseUnit, setFormBaseUnit] = useState<BaseUnit>("pcs");
  const [formBuyPrice, setFormBuyPrice] = useState("0");
  const [formSellPrice, setFormSellPrice] = useState("0");
  const [formStockQty, setFormStockQty] = useState("0");
  const [formMinAlert, setFormMinAlert] = useState("5");
  const [formTrackStock, setFormTrackStock] = useState(true);
  const [formIsActive, setFormIsActive] = useState(true);
  const [formVariants, setFormVariants] = useState<
    { unit_name: string; conversion_factor: string; sell_price: string }[]
  >([]);

  // Restock Form State
  const [selectedRestockItemId, setSelectedRestockItemId] = useState("");
  const [restockType, setRestockType] = useState<"in" | "out">("in");
  const [restockQty, setRestockQty] = useState("");
  const [restockBuyPrice, setRestockBuyPrice] = useState("");
  const [restockNotes, setRestockNotes] = useState("");

  // Sync Item Form when opened
  useEffect(() => {
    if (!itemModalOpen) return;
    setErrorMsg(null);
    setUseNewCategory(false);
    setNewCategoryName("");

    if (editingItem) {
      setFormArea(editingItem.area);
      setFormType(editingItem.item_type);
      setFormSku(editingItem.sku);
      setFormBarcode(editingItem.barcode || "");
      setFormName(editingItem.name);
      setFormCategoryId(editingItem.category_id || "");
      setFormBaseUnit(editingItem.base_unit);
      setFormBuyPrice(String(editingItem.buy_price));
      setFormSellPrice(String(editingItem.sell_price));
      setFormStockQty(String(editingItem.stock_qty));
      setFormMinAlert(String(editingItem.min_stock_alert));
      setFormTrackStock(editingItem.track_stock);
      setFormIsActive(editingItem.is_active);
      const existingUnits = editingItem.units || [];
      const sortedUnits =
        editingItem.area === "bar"
          ? [...existingUnits].sort((a, b) => {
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
              const diff = rank(a.unit_name) - rank(b.unit_name);
              return diff !== 0 ? diff : Number(a.sell_price) - Number(b.sell_price);
            })
          : [...existingUnits].sort(
              (a, b) => Number(a.conversion_factor) - Number(b.conversion_factor)
            );
      setFormVariants(
        sortedUnits.map((u) => ({
          unit_name: u.unit_name,
          conversion_factor: String(u.conversion_factor),
          sell_price: String(u.sell_price),
        }))
      );
    } else {
      const areaCats = categories.filter((c) => c.area === activeArea);
      const isRaw = defaultItemType === "raw_material";
      const prefix =
        activeArea === "bar"
          ? isRaw
            ? "BAR-RAW"
            : "BAR-MNU"
          : isRaw
            ? "RST-RAW"
            : "RST-PRD";
      const rand = Math.floor(100 + Math.random() * 900);

      setFormArea(activeArea);
      setFormType(defaultItemType);
      setFormSku(`${prefix}-${rand}`);
      setFormBarcode("");
      setFormName("");
      setFormCategoryId(areaCats[0]?.id || "");
      setFormBaseUnit(
        isRaw
          ? activeArea === "bar"
            ? "ml"
            : "gram"
          : activeArea === "bar"
            ? "pcs"
            : "gram"
      );
      setFormBuyPrice("0");
      setFormSellPrice(isRaw ? "0" : activeArea === "bar" ? "20000" : "300");
      setFormStockQty(isRaw ? "1000" : activeArea === "bar" ? "25" : "5000");
      setFormMinAlert(isRaw ? "200" : activeArea === "bar" ? "5" : "1000");
      setFormTrackStock(true);
      setFormIsActive(true);
      setFormVariants([]);
    }
  }, [itemModalOpen, editingItem, activeArea, defaultItemType, categories]);

  // Sync Restock Form when opened
  useEffect(() => {
    if (!restockModalOpen) return;
    setErrorMsg(null);
    setRestockType("in");
    setRestockQty("");
    setRestockNotes("");

    if (initialRestockItem) {
      setSelectedRestockItemId(initialRestockItem.id);
      setRestockBuyPrice(String(initialRestockItem.buy_price));
    } else {
      const areaItems = items.filter((i) => i.area === activeArea);
      const first =
        areaItems.find((i) => i.track_stock) || areaItems[0] || items[0];
      if (first) {
        setSelectedRestockItemId(first.id);
        setRestockBuyPrice(String(first.buy_price));
      } else {
        setSelectedRestockItemId("");
        setRestockBuyPrice("0");
      }
    }
  }, [restockModalOpen, initialRestockItem, items, activeArea]);

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);

    const res = await upsertItemAction({
      id: editingItem?.id,
      area: formArea,
      item_type: formType,
      sku: formSku,
      barcode: formBarcode || null,
      name: formName,
      category_id: useNewCategory ? null : formCategoryId || null,
      new_category_name: useNewCategory ? newCategoryName : null,
      base_unit: formBaseUnit,
      buy_price: Number(formBuyPrice) || 0,
      sell_price: Number(formSellPrice) || 0,
      stock_qty: Number(formStockQty) || 0,
      min_stock_alert: Number(formMinAlert) || 0,
      track_stock: formTrackStock,
      is_active: formIsActive,
      units:
        formType === "raw_material"
          ? []
          : formVariants
              .filter((v) => v.unit_name.trim() !== "")
              .map((v) => ({
                unit_name: v.unit_name.trim(),
                conversion_factor:
                  formArea === "bar"
                    ? 1
                    : Math.max(0.001, Number(v.conversion_factor) || 1),
                sell_price: Math.max(0, Number(v.sell_price) || 0),
              })),
    });

    setIsSubmitting(false);
    if (!res.success) {
      setErrorMsg(res.message);
      return;
    }

    setItemModalOpen(false);
    onSuccessMessage?.(res.message);
    router.refresh();
  };

  const handleDeleteItem = async () => {
    if (!editingItem) return;
    const confirmed = window.confirm(
      `Apakah Anda yakin ingin menghapus item "${editingItem.name}" dari katalog?`
    );
    if (!confirmed) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    const res = await deleteItemAction(editingItem.id);
    setIsSubmitting(false);

    if (!res.success) {
      setErrorMsg(res.message);
      return;
    }

    setItemModalOpen(false);
    onSuccessMessage?.(res.message);
    router.refresh();
  };

  const handleSaveRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRestockItemId) {
      setErrorMsg("Pilih item terlebih dahulu.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    const res = await recordStockRestockOrOutAction({
      item_id: selectedRestockItemId,
      movement_type: restockType,
      qty: Number(restockQty),
      new_buy_price:
        restockType === "in" && restockBuyPrice !== ""
          ? Number(restockBuyPrice)
          : null,
      notes: restockNotes,
    });

    setIsSubmitting(false);
    if (!res.success) {
      setErrorMsg(res.message);
      return;
    }

    setRestockModalOpen(false);
    onSuccessMessage?.(res.message);
    router.refresh();
  };

  const selectedRestockItem = items.find((i) => i.id === selectedRestockItemId);

  return (
    <>
      {/* ================================================================== */}
      {/* MODAL 1: TAMBAH / EDIT / HAPUS ITEM KATALOG & MENU */}
      {/* ================================================================== */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 uppercase">
                  CRUD Katalog &amp; Menu
                </span>
                <h3 className="mt-1 text-base font-extrabold text-[#1a100c]">
                  {editingItem
                    ? `Edit Item Katalog: ${editingItem.name}`
                    : formType === "raw_material"
                      ? "Tambah Bahan Baku / Kemasan Baru"
                      : "Tambah Menu / Item Katalog Baru"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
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

            <form onSubmit={handleSaveItem} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Area Operasional
                  </label>
                  <select
                    value={formArea}
                    onChange={(e) => {
                      const nextArea = e.target.value as BusinessArea;
                      setFormArea(nextArea);
                      const firstCat = categories.find(
                        (c) => c.area === nextArea
                      );
                      setFormCategoryId(firstCat?.id || "");
                    }}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-semibold"
                  >
                    <option value="bar">BAR (Kedai)</option>
                    <option value="roastery">ROASTERY</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Tipe Item Katalog
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => {
                      const val = e.target.value as ItemType;
                      setFormType(val);
                      if (val === "raw_material") setFormTrackStock(true);
                    }}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-semibold"
                  >
                    <option value="menu_product">
                      Menu / Produk Jual POS
                    </option>
                    <option value="raw_material">
                      Bahan Baku / Kemasan Stok
                    </option>
                    <option value="both">
                      Keduanya (Produk Jual &amp; Bahan)
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Kode SKU (Unik)
                  </label>
                  <input
                    type="text"
                    required
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Barcode (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formBarcode}
                    onChange={(e) => setFormBarcode(e.target.value)}
                    placeholder="899..."
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-[#3a2318]">
                  Nama Menu / Item Katalog
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: Es Kopi Susu Caramel / Susu Oat / Arabika Flores"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="font-bold text-[#3a2318]">Kategori</label>
                    <button
                      type="button"
                      onClick={() => setUseNewCategory(!useNewCategory)}
                      className="text-[10px] font-bold text-[#b45309] hover:underline"
                    >
                      {useNewCategory
                        ? "Pilih Kategori Lama"
                        : "+ Kategori Baru"}
                    </button>
                  </div>
                  {useNewCategory ? (
                    <input
                      type="text"
                      required
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="Ketik nama kategori baru..."
                      className="w-full rounded-xl border border-amber-400 bg-amber-50/40 px-3 py-2 font-semibold"
                    />
                  ) : (
                    <select
                      value={formCategoryId}
                      onChange={(e) => setFormCategoryId(e.target.value)}
                      className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-semibold"
                    >
                      <option value="">-- Tanpa Kategori --</option>
                      {categories
                        .filter((c) => c.area === formArea)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Satuan Dasar (Base Unit)
                  </label>
                  <select
                    value={formBaseUnit}
                    onChange={(e) =>
                      setFormBaseUnit(e.target.value as BaseUnit)
                    }
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-semibold"
                  >
                    <option value="pcs">pcs (Porsi / Cup / Kemasan)</option>
                    <option value="gram">gram (Biji Kopi / Bubuk)</option>
                    <option value="ml">ml (Susu / Sirup / Cairan)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    HPP / Harga Modal per {formBaseUnit} (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formBuyPrice}
                    onChange={(e) => setFormBuyPrice(e.target.value)}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-bold"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Harga Jual per {formBaseUnit} (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formSellPrice}
                    onChange={(e) => setFormSellPrice(e.target.value)}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-bold"
                  />
                </div>
              </div>

              {/* Varian Harga / Multi-Satuan (Untuk Menu Bar & Produk Roastery) */}
              {formType !== "raw_material" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-[#3a2318]">
                        {formArea === "bar"
                          ? "Varian Harga Biji / Ukuran (Opsional)"
                          : "Varian Kemasan / Multi-Satuan (Opsional)"}
                      </div>
                      <p className="text-[10px] text-[#6f4530]">
                        {formArea === "bar"
                          ? "Ubah, tambah, atau hapus harga varian (misal: House Bean, 100% Arabika Bean, Robusta, Arabika)."
                          : "Atur variasi kemasan dan faktor konversi terhadap satuan dasar."}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {formArea === "bar" && formVariants.length === 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormVariants([
                              {
                                unit_name: "House Bean",
                                conversion_factor: "1",
                                sell_price: formSellPrice || "15000",
                              },
                              {
                                unit_name: "100% Arabika Bean",
                                conversion_factor: "1",
                                sell_price: String(
                                  (Number(formSellPrice) || 15000) + 3000
                                ),
                              },
                            ])
                          }
                          className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                        >
                          + Preset House / Arabika
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setFormVariants((prev) => [
                            ...prev,
                            {
                              unit_name: "",
                              conversion_factor: "1",
                              sell_price: formSellPrice || "0",
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#261710] px-2.5 py-1 text-[10px] font-extrabold text-white hover:bg-[#3a2318]"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Tambah Varian</span>
                      </button>
                    </div>
                  </div>

                  {formVariants.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#e2d1b5] bg-white/70 px-3 py-2 text-[11px] text-[#6f4530]">
                      Belum ada varian harga (item menggunakan 1 Harga Jual
                      Dasar di atas).
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {formVariants.map((variant, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-12 items-center gap-2 rounded-lg border border-[#e2d1b5] bg-white p-2"
                        >
                          <div
                            className={
                              formArea === "roastery"
                                ? "col-span-5"
                                : "col-span-6"
                            }
                          >
                            <label className="mb-0.5 block text-[10px] font-bold text-[#6f4530]">
                              Nama Varian {idx === 0 && formArea === "bar" ? "(Default)" : ""}
                            </label>
                            <input
                              type="text"
                              required
                              value={variant.unit_name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormVariants((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, unit_name: val } : row
                                  )
                                );
                              }}
                              placeholder={
                                formArea === "bar"
                                  ? "Misal: Arabika / House Bean"
                                  : "Misal: 200gr / 1kg"
                              }
                              className="w-full rounded-lg border border-[#e2d1b5] px-2.5 py-1.5 text-xs font-bold text-[#1a100c]"
                            />
                          </div>

                          {formArea === "roastery" && (
                            <div className="col-span-2">
                              <label className="mb-0.5 block text-[10px] font-bold text-[#6f4530]">
                                Konversi ({formBaseUnit})
                              </label>
                              <input
                                type="number"
                                min={0.001}
                                step="any"
                                required
                                value={variant.conversion_factor}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFormVariants((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? { ...row, conversion_factor: val }
                                        : row
                                    )
                                  );
                                }}
                                className="w-full rounded-lg border border-[#e2d1b5] px-2 py-1.5 text-xs font-bold"
                              />
                            </div>
                          )}

                          <div
                            className={
                              formArea === "roastery"
                                ? "col-span-4"
                                : "col-span-5"
                            }
                          >
                            <label className="mb-0.5 block text-[10px] font-bold text-[#6f4530]">
                              Harga Jual (Rp)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              required
                              value={variant.sell_price}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormVariants((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, sell_price: val } : row
                                  )
                                );
                              }}
                              className="w-full rounded-lg border border-[#e2d1b5] px-2.5 py-1.5 text-xs font-extrabold text-[#1a100c]"
                            />
                          </div>

                          <div className="col-span-1 flex justify-end pt-3.5">
                            <button
                              type="button"
                              title="Hapus Varian"
                              onClick={() =>
                                setFormVariants((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#e2d1b5] bg-white p-3">
                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Jumlah Stok Saat Ini ({formBaseUnit})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formStockQty}
                    onChange={(e) => setFormStockQty(e.target.value)}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 font-extrabold text-[#1a100c]"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Batas Alert Stok Menipis ({formBaseUnit})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={formMinAlert}
                    onChange={(e) => setFormMinAlert(e.target.value)}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-[#fdfbf7] px-3 py-2 font-bold"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#3a2318]">
                  <input
                    type="checkbox"
                    checked={formTrackStock}
                    onChange={(e) => setFormTrackStock(e.target.checked)}
                    className="h-4 w-4 accent-[#d97706]"
                  />
                  <span>
                    Potong Stok Item Ini Langsung (Matikan jika menu hanya
                    memotong Resep BOM)
                  </span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#3a2318]">
                  <input
                    type="checkbox"
                    checked={formIsActive}
                    onChange={(e) => setFormIsActive(e.target.checked)}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  <span>Tampilkan Aktif di Katalog</span>
                </label>
              </div>

              <div className="flex items-center justify-between border-t border-[#e2d1b5] pt-4">
                {editingItem ? (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleDeleteItem}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Hapus Item</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setItemModalOpen(false)}
                    className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2 font-bold text-[#523222]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#261710] px-5 py-2 font-extrabold text-[#fdfbf7] shadow-sm hover:bg-[#3a2318] disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    )}
                    <span>
                      {editingItem ? "Simpan Perubahan" : "Simpan ke Katalog"}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL 2: TAMBAH STOK MASUK (RESTOCK) / KOREKSI STOK */}
      {/* ================================================================== */}
      {restockModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#fdfbf7] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3">
              <div>
                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900 uppercase">
                  Form Tambah Stok
                </span>
                <h3 className="mt-1 text-base font-extrabold text-[#1a100c]">
                  Tambah Stok Masuk / Koreksi Stok
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRestockModalOpen(false)}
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

            {items.length === 0 ? (
              <div className="space-y-3 text-center text-xs">
                <p className="text-[#6f4530]">
                  Belum ada item di database. Silakan buat item atau bahan baku
                  baru terlebih dahulu.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setRestockModalOpen(false);
                    setItemModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#261710] px-4 py-2.5 font-extrabold text-white"
                >
                  <Plus className="h-4 w-4" />
                  <span>Buat Item / Bahan Baku Baru</span>
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSaveRestock}
                className="space-y-3.5 text-xs"
              >
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="font-bold text-[#3a2318]">
                      Pilih Item / Bahan Baku
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setRestockModalOpen(false);
                        setItemModalOpen(true);
                      }}
                      className="text-[11px] font-bold text-[#b45309] hover:underline"
                    >
                      + Buat Item / Bahan Baku Baru
                    </button>
                  </div>
                  <select
                    required
                    value={selectedRestockItemId}
                    onChange={(e) => {
                      setSelectedRestockItemId(e.target.value);
                      const found = items.find((i) => i.id === e.target.value);
                      if (found) {
                        setRestockBuyPrice(String(found.buy_price));
                      }
                    }}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2.5 font-semibold text-[#1a100c]"
                  >
                    {items
                      .filter((i) => i.area === activeArea)
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          [{i.area.toUpperCase()} &bull; {i.sku}] {i.name} (Stok:{" "}
                          {formatNumber(i.stock_qty)} {i.base_unit})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRestockType("in")}
                    className={`rounded-xl py-2 font-extrabold transition ${
                      restockType === "in"
                        ? "bg-emerald-700 text-white shadow-xs"
                        : "border border-[#e2d1b5] bg-white text-[#523222]"
                    }`}
                  >
                    + Tambah Stok Masuk (IN)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestockType("out")}
                    className={`rounded-xl py-2 font-extrabold transition ${
                      restockType === "out"
                        ? "bg-red-700 text-white shadow-xs"
                        : "border border-[#e2d1b5] bg-white text-[#523222]"
                    }`}
                  >
                    - Kurangi Stok (OUT)
                  </button>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Jumlah Stok ({selectedRestockItem?.base_unit || "unit"})
                  </label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="any"
                    value={restockQty}
                    onChange={(e) => setRestockQty(e.target.value)}
                    placeholder={`Masukkan jumlah dalam ${
                      selectedRestockItem?.base_unit || "unit"
                    }`}
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 text-sm font-extrabold"
                  />
                </div>

                {restockType === "in" && (
                  <div>
                    <label className="mb-1 block font-bold text-[#3a2318]">
                      Update HPP per{" "}
                      {selectedRestockItem?.base_unit || "unit"} (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={restockBuyPrice}
                      onChange={(e) => setRestockBuyPrice(e.target.value)}
                      className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2 font-bold"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-bold text-[#3a2318]">
                    Catatan / No. Nota Supplier
                  </label>
                  <input
                    type="text"
                    required
                    value={restockNotes}
                    onChange={(e) => setRestockNotes(e.target.value)}
                    placeholder={
                      restockType === "in"
                        ? "Misal: Restock belanja harian / supplier"
                        : "Misal: Koreksi stok / tumpah / rusak"
                    }
                    className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2"
                  />
                </div>

                <div className="flex justify-end gap-2 border-t border-[#e2d1b5] pt-3">
                  <button
                    type="button"
                    onClick={() => setRestockModalOpen(false)}
                    className="rounded-xl border border-[#e2d1b5] bg-white px-4 py-2 font-bold text-[#523222]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2 font-extrabold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <PackagePlus className="h-4 w-4" />
                    )}
                    <span>Simpan Tambah Stok</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
