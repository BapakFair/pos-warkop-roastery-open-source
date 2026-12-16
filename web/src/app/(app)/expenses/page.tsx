import React from "react";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ExpensesClient } from "@/components/expenses/ExpensesClient";
import type { Expense } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ExpensesPage() {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    redirect("/pos");
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expenses")
    .select("*")
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(2000);

  const tableMissing =
    Boolean(error) &&
    (error?.code === "42P01" ||
      (error?.message || "").toLowerCase().includes("expenses") ||
      (error?.message || "").toLowerCase().includes("does not exist") ||
      (error?.message || "").toLowerCase().includes("schema cache"));

  return (
    <ExpensesClient
      expenses={(data as unknown as Expense[]) || []}
      tableMissing={tableMissing}
    />
  );
}
