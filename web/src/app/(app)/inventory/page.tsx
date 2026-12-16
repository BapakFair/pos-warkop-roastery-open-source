import React from "react";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { InventoryClient } from "@/components/inventory/InventoryClient";
import type {
  Category,
  Item,
  RoastingBatch,
  StockMovement,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string }>;
}) {
  const profile = await getCurrentProfile();
  const resolvedSearchParams = await searchParams;
  const supabase = await createClient();

  const [
    { data: itemsData },
    { data: categoriesData },
    { data: batchesData },
    { data: movementsData },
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
      .order("area", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("categories")
      .select("*")
      .order("name", { ascending: true }),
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
      .limit(50),
    supabase
      .from("stock_movements")
      .select(
        `
        *,
        item:items(id, name, sku, base_unit)
      `
      )
      .order("created_at", { ascending: false })
      .limit(150),
  ]);

  return (
    <InventoryClient
      profile={profile}
      items={(itemsData as unknown as Item[]) || []}
      categories={(categoriesData as unknown as Category[]) || []}
      roastingBatches={(batchesData as unknown as RoastingBatch[]) || []}
      stockMovements={(movementsData as unknown as StockMovement[]) || []}
      initialAction={resolvedSearchParams?.action}
    />
  );
}
