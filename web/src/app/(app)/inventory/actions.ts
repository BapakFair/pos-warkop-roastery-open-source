"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { logUserActivity } from "@/lib/activity-logger";
import { encodeRoastingNotesWithMeta } from "@/lib/roasting-service";
import type {
  BaseUnit,
  BusinessArea,
  ItemType,
  PaymentMethodType,
} from "@/types/database";

function revalidateAll() {
  revalidatePath("/inventory");
  revalidatePath("/pos");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  revalidatePath("/activity-logs");
}

// 1. Tambah / Update Item Katalog (Menu, Bahan Baku, atau Keduanya)
export async function upsertItemAction(payload: {
  id?: string;
  area: BusinessArea;
  item_type: ItemType;
  sku: string;
  barcode?: string | null;
  name: string;
  category_id?: string | null;
  new_category_name?: string | null;
  base_unit: BaseUnit;
  buy_price: number;
  sell_price: number;
  stock_qty: number;
  min_stock_alert: number;
  track_stock: boolean;
  is_active: boolean;
  units?: {
    unit_name: string;
    conversion_factor: number;
    sell_price: number;
  }[];
}) {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    return {
      success: false,
      message: "Akses ditolak: Hanya Admin yang dapat menambah atau mengubah item katalog.",
    };
  }
  const supabase = await createClient();

  let resolvedCategoryId = payload.category_id || null;

  // Jika user mengetik nama kategori baru langsung di form item
  if (payload.new_category_name && payload.new_category_name.trim() !== "") {
    const catName = payload.new_category_name.trim();
    const { data: createdCat } = await supabase
      .from("categories")
      .upsert(
        {
          area: payload.area,
          name: catName,
        },
        { onConflict: "area,name" }
      )
      .select("id")
      .single();

    if (createdCat?.id) {
      resolvedCategoryId = createdCat.id;
    }
  }

  const nextStockQty = Number(payload.stock_qty) || 0;

  const cleanData = {
    area: payload.area,
    item_type: payload.item_type,
    sku: payload.sku.trim().toUpperCase(),
    barcode: payload.barcode?.trim() || null,
    name: payload.name.trim(),
    category_id: resolvedCategoryId,
    base_unit: payload.base_unit,
    buy_price: Number(payload.buy_price) || 0,
    sell_price: Number(payload.sell_price) || 0,
    stock_qty: nextStockQty,
    min_stock_alert: Number(payload.min_stock_alert) || 0,
    track_stock: Boolean(payload.track_stock),
    is_active: Boolean(payload.is_active),
    updated_at: new Date().toISOString(),
  };

  if (payload.id) {
    const { data: oldItem } = await supabase
      .from("items")
      .select("name, sku, stock_qty, buy_price, sell_price")
      .eq("id", payload.id)
      .single();

    const { error } = await supabase
      .from("items")
      .update(cleanData)
      .eq("id", payload.id);

    if (error) {
      return { success: false, message: error.message };
    }

    // Sync Varian Harga / Multi-Satuan (item_units) jika dikirim dari form
    if (payload.units !== undefined) {
      const { error: delUnitsErr } = await supabase
        .from("item_units")
        .delete()
        .eq("item_id", payload.id);

      if (delUnitsErr) {
        return {
          success: false,
          message: `Gagal memperbarui varian lama: ${delUnitsErr.message}`,
        };
      }

      const validUnits = payload.units
        .filter((u) => u.unit_name && u.unit_name.trim() !== "")
        .map((u) => ({
          item_id: payload.id!,
          unit_name: u.unit_name.trim(),
          conversion_factor: Math.max(0.001, Number(u.conversion_factor) || 1),
          sell_price: Math.max(0, Number(u.sell_price) || 0),
        }));

      if (validUnits.length > 0) {
        const { error: insUnitsErr } = await supabase
          .from("item_units")
          .insert(validUnits);

        if (insUnitsErr) {
          return {
            success: false,
            message: `Gagal menyimpan varian harga: ${insUnitsErr.message}`,
          };
        }
      }
    }

    const oldQty = Number(oldItem?.stock_qty ?? nextStockQty);
    const diff = nextStockQty - oldQty;
    if (diff !== 0 && cleanData.track_stock) {
      await supabase.from("stock_movements").insert({
        area: cleanData.area,
        item_id: payload.id,
        type: "adjustment",
        qty_change: diff,
        notes: `Penyesuaian stok via Edit Katalog (${oldQty} -> ${nextStockQty} ${cleanData.base_unit})`,
        created_by: profile.id,
      });
    }

    await logUserActivity({
      user_id: profile.id,
      user_name: profile.full_name,
      user_role: profile.role,
      area: cleanData.area,
      action_type: "ITEM_UPDATE",
      action_label: `Update Item Katalog: [${cleanData.sku}] ${cleanData.name}`,
      entity_type: "item",
      entity_id: payload.id,
      details: {
        sku: cleanData.sku,
        name: cleanData.name,
        item_type: cleanData.item_type,
        old_stock: oldQty,
        new_stock: nextStockQty,
        buy_price: cleanData.buy_price,
        sell_price: cleanData.sell_price,
        is_active: cleanData.is_active,
      },
    });

    revalidateAll();
    return {
      success: true,
      message: `Item "${cleanData.name}" berhasil diperbarui.`,
    };
  } else {
    const { data: inserted, error } = await supabase
      .from("items")
      .insert(cleanData)
      .select("id")
      .single();

    if (error) {
      return { success: false, message: error.message };
    }

    // Simpan Varian Harga / Multi-Satuan (item_units) untuk item baru
    if (inserted?.id && payload.units && payload.units.length > 0) {
      const validUnits = payload.units
        .filter((u) => u.unit_name && u.unit_name.trim() !== "")
        .map((u) => ({
          item_id: inserted.id,
          unit_name: u.unit_name.trim(),
          conversion_factor: Math.max(0.001, Number(u.conversion_factor) || 1),
          sell_price: Math.max(0, Number(u.sell_price) || 0),
        }));

      if (validUnits.length > 0) {
        const { error: insUnitsErr } = await supabase
          .from("item_units")
          .insert(validUnits);
        if (insUnitsErr) {
          return {
            success: false,
            message: `Item tersimpan, tetapi gagal menyimpan varian harga: ${insUnitsErr.message}`,
          };
        }
      }
    }

    if (inserted && nextStockQty > 0 && cleanData.track_stock) {
      await supabase.from("stock_movements").insert({
        area: cleanData.area,
        item_id: inserted.id,
        type: "in",
        qty_change: nextStockQty,
        notes: "Stok awal pendaftaran item baru",
        created_by: profile.id,
      });
    }

    await logUserActivity({
      user_id: profile.id,
      user_name: profile.full_name,
      user_role: profile.role,
      area: cleanData.area,
      action_type: "ITEM_CREATE",
      action_label: `Tambah Item Katalog Baru: [${cleanData.sku}] ${cleanData.name}`,
      entity_type: "item",
      entity_id: inserted?.id || cleanData.sku,
      details: {
        sku: cleanData.sku,
        name: cleanData.name,
        item_type: cleanData.item_type,
        initial_stock: nextStockQty,
        base_unit: cleanData.base_unit,
        buy_price: cleanData.buy_price,
        sell_price: cleanData.sell_price,
      },
    });

    revalidateAll();
    return {
      success: true,
      message: `Item baru "${cleanData.name}" berhasil ditambahkan ke katalog.`,
    };
  }
}

// 2. Hapus Item Katalog (Delete CRUD)
export async function deleteItemAction(itemId: string) {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    return {
      success: false,
      message: "Akses ditolak: Hanya Admin yang dapat menambah atau mengubah item katalog.",
    };
  }
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("items")
    .select("name, sku, area")
    .eq("id", itemId)
    .single();

  const itemName = existing?.name || "Item";
  const itemSku = existing?.sku || "-";
  const itemArea = existing?.area || "bar";

  const { error } = await supabase.from("items").delete().eq("id", itemId);

  if (error) {
    // Jika item sudah pernah dipakai di transaction_items (ON DELETE RESTRICT),
    // nonaktifkan item tersebut agar riwayat struk tetap aman
    const { error: softErr } = await supabase
      .from("items")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("id", itemId);

    if (softErr) {
      return { success: false, message: error.message };
    }

    await logUserActivity({
      user_id: profile.id,
      user_name: profile.full_name,
      user_role: profile.role,
      area: itemArea,
      action_type: "ITEM_DELETE",
      action_label: `Nonaktifkan Item Katalog: [${itemSku}] ${itemName}`,
      entity_type: "item",
      entity_id: itemId,
      status: "warning",
      details: {
        sku: itemSku,
        name: itemName,
        mode: "soft_deactivate",
      },
    });

    revalidateAll();
    return {
      success: true,
      message: `"${itemName}" memiliki riwayat transaksi sehingga dinonaktifkan dari katalog aktif.`,
    };
  }

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: itemArea,
    action_type: "ITEM_DELETE",
    action_label: `Hapus Permanen Item Katalog: [${itemSku}] ${itemName}`,
    entity_type: "item",
    entity_id: itemId,
    details: {
      sku: itemSku,
      name: itemName,
      mode: "hard_delete",
    },
  });

  revalidateAll();
  return {
    success: true,
    message: `Item "${itemName}" berhasil dihapus permanen dari katalog.`,
  };
}

// 3. Tambah Kategori Baru
export async function createCategoryAction(payload: {
  area: BusinessArea;
  name: string;
  description?: string;
}) {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    return {
      success: false,
      message: "Akses ditolak: Hanya Admin yang dapat menambah atau mengubah item katalog.",
    };
  }
  const supabase = await createClient();

  const { error } = await supabase.from("categories").insert({
    area: payload.area,
    name: payload.name.trim(),
    description: payload.description?.trim() || null,
  });

  if (error) {
    return { success: false, message: error.message };
  }

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: payload.area,
    action_type: "CATEGORY_CREATE",
    action_label: `Tambah Kategori Baru (${payload.area.toUpperCase()}): ${payload.name.trim()}`,
    entity_type: "category",
    details: {
      name: payload.name.trim(),
      description: payload.description || "",
    },
  });

  revalidateAll();
  return {
    success: true,
    message: `Kategori "${payload.name}" berhasil dibuat.`,
  };
}

// 4. Simpan Resep / BOM (item_recipes)
export async function saveItemRecipesAction(payload: {
  parent_item_id: string;
  recipes: { ingredient_item_id: string; qty_needed: number }[];
}) {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    return {
      success: false,
      message: "Akses ditolak: Hanya Admin yang dapat menambah atau mengubah item katalog.",
    };
  }
  const supabase = await createClient();

  const { data: parentItem } = await supabase
    .from("items")
    .select("name, sku, area")
    .eq("id", payload.parent_item_id)
    .single();

  const { error: delError } = await supabase
    .from("item_recipes")
    .delete()
    .eq("parent_item_id", payload.parent_item_id);

  if (delError) {
    return { success: false, message: delError.message };
  }

  const validRecipes = payload.recipes.filter(
    (r) => r.ingredient_item_id && Number(r.qty_needed) > 0
  );

  if (validRecipes.length > 0) {
    const { error: insError } = await supabase.from("item_recipes").insert(
      validRecipes.map((r) => ({
        parent_item_id: payload.parent_item_id,
        ingredient_item_id: r.ingredient_item_id,
        qty_needed: Number(r.qty_needed),
      }))
    );

    if (insError) {
      return { success: false, message: insError.message };
    }
  }

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: parentItem?.area || "bar",
    action_type: "BOM_UPDATE",
    action_label: `Update Resep BOM: ${parentItem?.name || "Menu"} (${validRecipes.length} bahan baku)`,
    entity_type: "recipe",
    entity_id: payload.parent_item_id,
    details: {
      menu_name: parentItem?.name,
      ingredients_count: validRecipes.length,
    },
  });

  revalidateAll();
  return {
    success: true,
    message: `Resep / BOM (${validRecipes.length} bahan baku) berhasil disimpan.`,
  };
}

// 5. Simpan Multi-Satuan (item_units) & Harga Grosir Bertingkat (item_price_tiers)
export async function saveUnitsAndTiersAction(payload: {
  item_id: string;
  units: { unit_name: string; conversion_factor: number; sell_price: number }[];
  tiers: { min_qty: number; price_per_unit: number }[];
}) {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    return {
      success: false,
      message: "Akses ditolak: Hanya Admin yang dapat menambah atau mengubah item katalog.",
    };
  }
  const supabase = await createClient();

  const { data: targetItem } = await supabase
    .from("items")
    .select("name, sku, area")
    .eq("id", payload.item_id)
    .single();

  const { error: delUnitErr } = await supabase
    .from("item_units")
    .delete()
    .eq("item_id", payload.item_id);

  if (delUnitErr) {
    return { success: false, message: delUnitErr.message };
  }

  const validUnits = payload.units.filter(
    (u) => u.unit_name.trim() !== "" && Number(u.conversion_factor) > 0
  );

  if (validUnits.length > 0) {
    const { error: insUnitErr } = await supabase.from("item_units").insert(
      validUnits.map((u) => ({
        item_id: payload.item_id,
        unit_name: u.unit_name.trim(),
        conversion_factor: Number(u.conversion_factor),
        sell_price: Number(u.sell_price) || 0,
      }))
    );

    if (insUnitErr) {
      return { success: false, message: insUnitErr.message };
    }
  }

  const { error: delTierErr } = await supabase
    .from("item_price_tiers")
    .delete()
    .eq("item_id", payload.item_id);

  if (delTierErr) {
    return { success: false, message: delTierErr.message };
  }

  const validTiers = payload.tiers.filter(
    (t) => Number(t.min_qty) > 0 && Number(t.price_per_unit) >= 0
  );

  if (validTiers.length > 0) {
    const { error: insTierErr } = await supabase
      .from("item_price_tiers")
      .insert(
        validTiers.map((t) => ({
          item_id: payload.item_id,
          min_qty: Number(t.min_qty),
          price_per_unit: Number(t.price_per_unit),
        }))
      );

    if (insTierErr) {
      return { success: false, message: insTierErr.message };
    }
  }

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: targetItem?.area || "roastery",
    action_type: "UNITS_TIERS_UPDATE",
    action_label: `Update Multi-Satuan & Grosir: ${targetItem?.name || "Produk"}`,
    entity_type: "item",
    entity_id: payload.item_id,
    details: {
      units: validUnits.map((u) => `${u.unit_name}: Rp ${u.sell_price}`),
      tiers_count: validTiers.length,
    },
  });

  revalidateAll();
  return {
    success: true,
    message: "Konfigurasi Multi-Satuan & Harga Grosir berhasil disimpan.",
  };
}

// 6. Restock Masuk / Stok Keluar Manual
export async function recordStockRestockOrOutAction(payload: {
  item_id: string;
  movement_type: "in" | "out";
  qty: number;
  new_buy_price?: number | null;
  notes: string;
}) {
  const profile = await getCurrentProfile();

  const qty = Number(payload.qty);
  if (qty <= 0) {
    return { success: false, message: "Jumlah stok harus lebih dari 0." };
  }

  const supabase = await createClient();
  const { data: item, error: fetchErr } = await supabase
    .from("items")
    .select("*")
    .eq("id", payload.item_id)
    .single();

  if (fetchErr || !item) {
    return { success: false, message: "Item tidak ditemukan." };
  }

  const prevStock = Number(item.stock_qty);
  const qtyChange = payload.movement_type === "in" ? qty : -qty;
  const nextStock = prevStock + qtyChange;

  if (nextStock < 0) {
    return {
      success: false,
      message: `Stok tidak mencukupi untuk dikurangi (Stok saat ini: ${item.stock_qty} ${item.base_unit}).`,
    };
  }

  const updateFields: Record<string, unknown> = {
    stock_qty: nextStock,
    track_stock: true,
    updated_at: new Date().toISOString(),
  };

  if (
    payload.movement_type === "in" &&
    payload.new_buy_price !== undefined &&
    payload.new_buy_price !== null &&
    Number(payload.new_buy_price) >= 0
  ) {
    updateFields.buy_price = Number(payload.new_buy_price);
  }

  const { error: updErr } = await supabase
    .from("items")
    .update(updateFields)
    .eq("id", payload.item_id);

  if (updErr) {
    return { success: false, message: updErr.message };
  }

  await supabase.from("stock_movements").insert({
    area: item.area,
    item_id: item.id,
    type: payload.movement_type,
    qty_change: qtyChange,
    notes:
      payload.notes.trim() ||
      (payload.movement_type === "in"
        ? "Restock barang masuk"
        : "Pengeluaran stok manual"),
    created_by: profile.id,
  });

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: item.area,
    action_type: payload.movement_type === "in" ? "STOCK_RESTOCK" : "STOCK_OUT",
    action_label: `${
      payload.movement_type === "in" ? "Tambah Stok Masuk" : "Stok Keluar Manual"
    }: ${item.name} (${qtyChange > 0 ? `+${qtyChange}` : qtyChange} ${item.base_unit})`,
    entity_type: "stock",
    entity_id: item.id,
    details: {
      sku: item.sku,
      item_name: item.name,
      movement_type: payload.movement_type,
      qty_change: qtyChange,
      previous_stock: prevStock,
      new_stock: nextStock,
      unit: item.base_unit,
      notes: payload.notes.trim(),
    },
  });

  revalidateAll();
  return {
    success: true,
    message: `Stok "${item.name}" berhasil diperbarui menjadi ${nextStock} ${item.base_unit}.`,
  };
}

// 7. Stok Opname (Penyesuaian Fisik Aktual)
export async function recordStockOpnameAction(payload: {
  item_id: string;
  actual_qty: number;
  notes: string;
}) {
  const profile = await getCurrentProfile();

  const actualQty = Number(payload.actual_qty);
  if (actualQty < 0) {
    return { success: false, message: "Stok fisik aktual tidak boleh negatif." };
  }

  const supabase = await createClient();
  const { data: item, error: fetchErr } = await supabase
    .from("items")
    .select("*")
    .eq("id", payload.item_id)
    .single();

  if (fetchErr || !item) {
    return { success: false, message: "Item tidak ditemukan." };
  }

  const currentQty = Number(item.stock_qty);
  const diff = actualQty - currentQty;

  if (diff === 0) {
    return {
      success: true,
      message: `Stok fisik "${item.name}" sudah sesuai dengan stok sistem (${currentQty} ${item.base_unit}).`,
    };
  }

  const { error: updErr } = await supabase
    .from("items")
    .update({
      stock_qty: actualQty,
      updated_at: new Date().toISOString(),
    })
    .eq("id", item.id);

  if (updErr) {
    return { success: false, message: updErr.message };
  }

  await supabase.from("stock_movements").insert({
    area: item.area,
    item_id: item.id,
    type: "opname",
    qty_change: diff,
    notes: `Stok Opname (Sistem: ${currentQty} -> Fisik: ${actualQty} ${item.base_unit}). ${payload.notes.trim()}`,
    created_by: profile.id,
  });

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: item.area,
    action_type: "STOCK_OPNAME",
    action_label: `Stok Opname Fisik: ${item.name} (Sistem: ${currentQty} -> Fisik: ${actualQty} ${item.base_unit})`,
    entity_type: "stock",
    entity_id: item.id,
    details: {
      sku: item.sku,
      item_name: item.name,
      system_qty: currentQty,
      actual_qty: actualQty,
      diff_qty: diff,
      unit: item.base_unit,
      notes: payload.notes.trim(),
    },
  });

  revalidateAll();
  return {
    success: true,
    message: `Stok Opname "${item.name}" berhasil disimpan (Selisih: ${diff > 0 ? `+${diff}` : diff} ${item.base_unit}).`,
  };
}

// 8. Catat Jasa Roasting (Rp 50rb/batch, Fee Roaster Rp 10rb/batch) & Produksi Roasting Batch
export async function recordRoastingBatchAction(payload: {
  service_type: "jasa_roasting" | "internal_production";
  roaster_name: string;
  customer_name?: string;
  green_bean_id?: string | null;
  green_bean_custom_name?: string;
  density_g_l?: number | null;
  moisture_pct?: number | null;
  green_weight_gram: number;
  roasted_bean_id?: string | null;
  roasted_weight_gram: number;
  roast_level: string;
  charge_temp_c?: number | null;
  drop_temp_c?: number | null;
  first_crack_time?: string;
  roast_duration?: string;
  batch_count?: number;
  service_fee_per_batch?: number;
  roaster_fee_per_batch?: number;
  record_to_pos_income?: boolean;
  payment_method?: PaymentMethodType;
  notes: string;
}) {
  const profile = await getCurrentProfile();
  const supabase = await createClient();

  const greenWeight = Number(payload.green_weight_gram) || 0;
  const roastedWeight = Number(payload.roasted_weight_gram) || 0;

  if (greenWeight <= 0 || roastedWeight <= 0) {
    return {
      success: false,
      message: "Berat Green Bean dan Roasted Bean harus lebih dari 0 gram.",
    };
  }

  if (roastedWeight > greenWeight) {
    return {
      success: false,
      message: "Berat hasil Roasted Bean tidak boleh melebihi berat Green Bean.",
    };
  }

  const roasterName = payload.roaster_name.trim() || profile.full_name || "Master Roaster";
  const batchCount = Math.max(1, Number(payload.batch_count) || 1);
  const serviceType = payload.service_type || "jasa_roasting";
  const serviceFeePerBatch =
    serviceType === "jasa_roasting"
      ? Number(payload.service_fee_per_batch ?? 50000)
      : 0;
  const totalServiceFee = batchCount * serviceFeePerBatch;
  const roasterFeePerBatch = Number(payload.roaster_fee_per_batch ?? 10000);
  const totalRoasterFee = batchCount * roasterFeePerBatch;
  const weightLossPct = Number(
    (((greenWeight - roastedWeight) / greenWeight) * 100).toFixed(2)
  );

  // Cari nama green bean jika dipilih dari katalog atau diketik manual
  let resolvedGreenBeanName = (payload.green_bean_custom_name || "").trim();
  if (payload.green_bean_id) {
    const { data: gb } = await supabase
      .from("items")
      .select("name")
      .eq("id", payload.green_bean_id)
      .single();
    if (gb?.name && !resolvedGreenBeanName) {
      resolvedGreenBeanName = gb.name;
    }
  }
  if (!resolvedGreenBeanName) {
    resolvedGreenBeanName = "Green Bean Pelanggan";
  }

  const customerName =
    (payload.customer_name || "").trim() ||
    (serviceType === "jasa_roasting"
      ? "Pelanggan Jasa Roasting"
      : "Internal Roastery");

  const encodedNotes = encodeRoastingNotesWithMeta(payload.notes, {
    service_type: serviceType,
    roaster_name: roasterName,
    customer_name: customerName,
    green_bean_name: resolvedGreenBeanName,
    density_g_l:
      payload.density_g_l !== undefined && payload.density_g_l !== null
        ? Number(payload.density_g_l)
        : null,
    moisture_pct:
      payload.moisture_pct !== undefined && payload.moisture_pct !== null
        ? Number(payload.moisture_pct)
        : null,
    charge_temp_c:
      payload.charge_temp_c !== undefined && payload.charge_temp_c !== null
        ? Number(payload.charge_temp_c)
        : null,
    drop_temp_c:
      payload.drop_temp_c !== undefined && payload.drop_temp_c !== null
        ? Number(payload.drop_temp_c)
        : null,
    first_crack_time: (payload.first_crack_time || "").trim(),
    roast_duration: (payload.roast_duration || "").trim(),
    batch_count: batchCount,
    service_fee_per_batch: serviceFeePerBatch,
    total_service_fee: totalServiceFee,
    roaster_fee_per_batch: roasterFeePerBatch,
    total_roaster_fee: totalRoasterFee,
  });

  let batchCode = "";
  let batchId = "";

  if (serviceType === "internal_production") {
    if (!payload.green_bean_id || !payload.roasted_bean_id) {
      return {
        success: false,
        message:
          "Untuk Produksi Internal, pilih item Green Bean dan Roasted Bean dari stok Roastery.",
      };
    }

    const { data, error } = await supabase.rpc("record_roasting_batch", {
      p_green_bean_id: payload.green_bean_id,
      p_green_weight_gram: greenWeight,
      p_roasted_bean_id: payload.roasted_bean_id,
      p_roasted_weight_gram: roastedWeight,
      p_roast_level: payload.roast_level,
      p_notes: encodedNotes,
      p_user_id: profile.id,
    });

    if (error) {
      return { success: false, message: error.message };
    }

    batchCode = (data as { batch_code?: string })?.batch_code || "";
    batchId = (data as { batch_id?: string })?.batch_id || "";

    // Update kolom tambahan bila tabel sudah di-ALTER
    if (batchId) {
      await supabase
        .from("roasting_batches")
        .update({
          service_type: "internal_production",
          roaster_name: roasterName,
          customer_name: "Internal Roastery",
          green_bean_name: resolvedGreenBeanName,
          density_g_l: payload.density_g_l ? Number(payload.density_g_l) : null,
          moisture_pct: payload.moisture_pct
            ? Number(payload.moisture_pct)
            : null,
          charge_temp_c: payload.charge_temp_c
            ? Number(payload.charge_temp_c)
            : null,
          drop_temp_c: payload.drop_temp_c ? Number(payload.drop_temp_c) : null,
          first_crack_time: payload.first_crack_time || null,
          roast_duration: payload.roast_duration || null,
          batch_count: batchCount,
          service_fee_per_batch: 0,
          total_service_fee: 0,
          roaster_fee_per_batch: roasterFeePerBatch,
          total_roaster_fee: totalRoasterFee,
        })
        .eq("id", batchId);
    }
  } else {
    // JASA ROASTING PELANGGAN (Rp 50.000 / batch, Fee Roaster Rp 10.000 / batch)
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const randSeq = Math.floor(100 + Math.random() * 900);
    batchCode = `JASA-${todayStr}-${randSeq}`;

    // Coba insert dengan kolom-kolom baru terlebih dahulu
    const { data: insertedFull, error: fullErr } = await supabase
      .from("roasting_batches")
      .insert({
        batch_code: batchCode,
        service_type: "jasa_roasting",
        roaster_name: roasterName,
        customer_name: customerName,
        green_bean_id: payload.green_bean_id || null,
        green_bean_name: resolvedGreenBeanName,
        density_g_l: payload.density_g_l ? Number(payload.density_g_l) : null,
        moisture_pct: payload.moisture_pct
          ? Number(payload.moisture_pct)
          : null,
        green_weight_gram: greenWeight,
        roasted_bean_id: payload.roasted_bean_id || null,
        roasted_weight_gram: roastedWeight,
        weight_loss_pct: weightLossPct,
        roast_level: payload.roast_level,
        charge_temp_c: payload.charge_temp_c
          ? Number(payload.charge_temp_c)
          : null,
        drop_temp_c: payload.drop_temp_c ? Number(payload.drop_temp_c) : null,
        first_crack_time: payload.first_crack_time || null,
        roast_duration: payload.roast_duration || null,
        batch_count: batchCount,
        service_fee_per_batch: serviceFeePerBatch,
        total_service_fee: totalServiceFee,
        roaster_fee_per_batch: roasterFeePerBatch,
        total_roaster_fee: totalRoasterFee,
        notes: encodedNotes,
        created_by: profile.id,
      })
      .select("id")
      .single();

    if (fullErr) {
      // Fallback jika user belum menjalankan ALTER TABLE pada roasting_batches (masih skema awal)
      let fallbackGreenId = payload.green_bean_id;
      let fallbackRoastedId = payload.roasted_bean_id;

      if (!fallbackGreenId || !fallbackRoastedId) {
        const { data: anyRoasteryItems } = await supabase
          .from("items")
          .select("id")
          .eq("area", "roastery")
          .limit(2);
        fallbackGreenId =
          fallbackGreenId || anyRoasteryItems?.[0]?.id || null;
        fallbackRoastedId =
          fallbackRoastedId ||
          anyRoasteryItems?.[1]?.id ||
          anyRoasteryItems?.[0]?.id ||
          null;
      }

      const { data: insertedFallback, error: fallbackErr } = await supabase
        .from("roasting_batches")
        .insert({
          batch_code: batchCode,
          green_bean_id: fallbackGreenId,
          green_weight_gram: greenWeight,
          roasted_bean_id: fallbackRoastedId,
          roasted_weight_gram: roastedWeight,
          weight_loss_pct: weightLossPct,
          roast_level: payload.roast_level,
          notes: encodedNotes,
          created_by: profile.id,
        })
        .select("id")
        .single();

      if (fallbackErr) {
        return { success: false, message: fallbackErr.message };
      }
      batchId = insertedFallback?.id || "";
    } else {
      batchId = insertedFull?.id || "";
    }

    // Jika Jasa Roasting dicatat langsung sebagai pemasukan POS Roastery
    if (payload.record_to_pos_income !== false && totalServiceFee > 0) {
      // Pastikan item 'RST-JASA-001' (Jasa Roasting Kopi Per Batch) ada di tabel items
      let jasaItemId: string | null = null;
      const { data: existingJasa } = await supabase
        .from("items")
        .select("id")
        .eq("sku", "RST-JASA-001")
        .single();

      if (existingJasa?.id) {
        jasaItemId = existingJasa.id;
      } else {
        const { data: createdJasa } = await supabase
          .from("items")
          .insert({
            area: "roastery",
            item_type: "menu_product",
            sku: "RST-JASA-001",
            name: "Jasa Roasting Kopi (Per Batch)",
            base_unit: "pcs",
            buy_price: roasterFeePerBatch, // HPP = Fee Roaster Rp 10.000
            sell_price: serviceFeePerBatch, // Harga Jual Jasa = Rp 50.000
            stock_qty: 0,
            min_stock_alert: 0,
            track_stock: false,
            is_active: true,
          })
          .select("id")
          .single();
        jasaItemId = createdJasa?.id || null;
      }

      if (jasaItemId) {
        await supabase.rpc("process_pos_transaction", {
          p_area: "roastery",
          p_cashier_id: profile.id,
          p_customer_name: customerName,
          p_order_type: "roastery_retail",
          p_discount: 0,
          p_payment_method: payload.payment_method || "cash",
          p_amount_paid: totalServiceFee,
          p_notes: `Jasa Roasting #${batchCode} • Roaster: ${roasterName} (${batchCount} batch) • ${resolvedGreenBeanName}`,
          p_items: [
            {
              item_id: jasaItemId,
              unit_name: "batch",
              qty: batchCount,
              conversion_factor: 1,
              unit_price: serviceFeePerBatch,
              item_notes: `Roaster: ${roasterName} (Fee: Rp ${totalRoasterFee.toLocaleString("id-ID")}) • Bean: ${resolvedGreenBeanName} (${greenWeight}gr -> ${roastedWeight}gr, Susut ${weightLossPct}%)`,
            },
          ],
        });
      }
    }
  }

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: "roastery",
    action_type: "ROASTING_BATCH",
    action_label: `${
      serviceType === "jasa_roasting"
        ? `Jasa Roasting Pelanggan (Rp ${totalServiceFee.toLocaleString("id-ID")})`
        : "Produksi Roasting Internal"
    } #${batchCode} • Roaster: ${roasterName} (${batchCount} Batch, Fee: Rp ${totalRoasterFee.toLocaleString("id-ID")})`,
    entity_type: "roasting",
    entity_id: batchCode,
    details: {
      batch_code: batchCode,
      service_type: serviceType,
      roaster_name: roasterName,
      customer_name: customerName,
      green_bean_name: resolvedGreenBeanName,
      density_g_l: payload.density_g_l,
      moisture_pct: payload.moisture_pct,
      green_weight_gram: greenWeight,
      roasted_weight_gram: roastedWeight,
      weight_loss_pct: weightLossPct,
      roast_level: payload.roast_level,
      charge_temp_c: payload.charge_temp_c,
      drop_temp_c: payload.drop_temp_c,
      first_crack_time: payload.first_crack_time,
      roast_duration: payload.roast_duration,
      batch_count: batchCount,
      service_fee_per_batch: serviceFeePerBatch,
      total_service_fee: totalServiceFee,
      roaster_fee_per_batch: roasterFeePerBatch,
      total_roaster_fee: totalRoasterFee,
      notes: payload.notes.trim(),
    },
  });

  revalidateAll();

  return {
    success: true,
    message:
      serviceType === "jasa_roasting"
        ? `Jasa Roasting #${batchCode} (${batchCount} Batch) oleh Roaster "${roasterName}" berhasil dicatat! Biaya Jasa: Rp ${totalServiceFee.toLocaleString("id-ID")} • Fee Roaster: Rp ${totalRoasterFee.toLocaleString("id-ID")} • Susut: ${weightLossPct}%`
        : `Produksi Roasting #${batchCode} (${batchCount} Batch) oleh Roaster "${roasterName}" berhasil dicatat! Fee Roaster: Rp ${totalRoasterFee.toLocaleString("id-ID")} • Susut: ${weightLossPct}%`,
  };
}

// 9. Internal Transfer Roastery -> Bar (RPC transfer_stock_between_areas)
export async function transferRoasteryToBarAction(payload: {
  source_item_id: string;
  target_item_id: string;
  qty: number;
  notes: string;
}) {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    return {
      success: false,
      message: "Akses ditolak: Hanya Admin yang dapat menambah atau mengubah item katalog.",
    };
  }
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("transfer_stock_between_areas", {
    p_source_item_id: payload.source_item_id,
    p_target_item_id: payload.target_item_id,
    p_qty: Number(payload.qty),
    p_notes: payload.notes.trim() || null,
    p_user_id: profile.id,
  });

  if (error) {
    return { success: false, message: error.message };
  }

  const res = data as {
    source_item?: string;
    target_item?: string;
    qty?: number;
    unit?: string;
  };

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: "roastery",
    action_type: "STOCK_TRANSFER",
    action_label: `Transfer Internal Roastery -> Bar: ${res.qty} ${res.unit} (${res.source_item} -> ${res.target_item})`,
    entity_type: "transfer",
    details: {
      source_item: res.source_item,
      target_item: res.target_item,
      qty: res.qty,
      unit: res.unit,
      notes: payload.notes.trim(),
    },
  });

  revalidateAll();

  return {
    success: true,
    message: `Berhasil transfer ${res.qty} ${res.unit} dari Roastery (${res.source_item}) ke Bar (${res.target_item}).`,
  };
}
