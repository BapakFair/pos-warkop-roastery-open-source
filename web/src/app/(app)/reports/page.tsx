import React from "react";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ReportsClient } from "@/components/reports/ReportsClient";
import type { Expense, Transaction } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    redirect("/pos");
  }

  const supabase = await createClient();

  // Paginated fetch agar seluruh transaksi (>1.000 baris termasuk historis Moka POS) terbaca penuh
  const allTransactions: Transaction[] = [];
  const PAGE_SIZE = 1000;
  for (let page = 0; page < 20; page++) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data: chunk } = await supabase
      .from("transactions")
      .select(
        `
        *,
        cashier:profiles(full_name),
        items:transaction_items(
          *,
          item:items(name, sku)
        )
      `
      )
      .order("created_at", { ascending: false })
      .range(from, to);

    if (!chunk || chunk.length === 0) break;
    allTransactions.push(...(chunk as unknown as Transaction[]));
    if (chunk.length < PAGE_SIZE) break;
  }

  // Fetch pengeluaran (safe fallback ke [] jika tabel belum dimigrasi)
  const { data: expData } = await supabase
    .from("expenses")
    .select("*")
    .order("expense_date", { ascending: false })
    .limit(5000);

  return (
    <ReportsClient
      transactions={allTransactions}
      expenses={(expData as unknown as Expense[]) || []}
    />
  );
}
