import React from "react";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import type {
  Item,
  RoastingBatch,
  Transaction,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    redirect("/pos");
  }

  const supabase = await createClient();

  const [{ data: trxData }, { data: itemsData }, { data: batchesData }] =
    await Promise.all([
      supabase
        .from("transactions")
        .select(
          `
          *,
          cashier:profiles(full_name),
          items:transaction_items(*)
        `
        )
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("items")
        .select("*")
        .order("stock_qty", { ascending: true }),
      supabase
        .from("roasting_batches")
        .select(
          `
          *,
          green_bean:items!green_bean_id(id, name, sku),
          roasted_bean:items!roasted_bean_id(id, name, sku)
        `
        )
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  return (
    <DashboardClient
      transactions={(trxData as unknown as Transaction[]) || []}
      items={(itemsData as unknown as Item[]) || []}
      roastingBatches={(batchesData as unknown as RoastingBatch[]) || []}
    />
  );
}
