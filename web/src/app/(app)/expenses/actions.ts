"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { logUserActivity } from "@/lib/activity-logger";
import {
  getExpenseCategory,
  getPaymentAccount,
} from "@/lib/expenses-config";
import type { ExpenseArea } from "@/types/database";

export async function upsertExpenseAction(payload: {
  id?: string;
  expense_date: string;
  area: ExpenseArea;
  category_key: string;
  payment_account: string;
  amount: number;
  description: string;
}): Promise<{ success: boolean; message: string }> {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    return {
      success: false,
      message: "Akses ditolak: Hanya Admin yang dapat mencatat pengeluaran.",
    };
  }

  const amount = Number(payload.amount) || 0;
  if (amount <= 0) {
    return {
      success: false,
      message: "Nominal pengeluaran harus lebih dari Rp 0.",
    };
  }

  const desc = (payload.description || "").trim();
  if (desc.length < 2) {
    return {
      success: false,
      message: "Keterangan pengeluaran wajib diisi (minimal 2 karakter).",
    };
  }

  const cat = getExpenseCategory(payload.category_key);
  const payAcc = getPaymentAccount(payload.payment_account);
  const supabase = await createClient();

  const rowData = {
    expense_date: payload.expense_date || new Date().toISOString().slice(0, 10),
    area: payload.area || cat.defaultArea,
    expense_group: cat.group,
    category_key: cat.key,
    category_label: cat.label,
    coa_code: cat.coaCode,
    payment_account: payAcc.key,
    payment_account_label: payAcc.label,
    amount,
    description: desc,
    updated_at: new Date().toISOString(),
  };

  if (payload.id) {
    const { error } = await supabase
      .from("expenses")
      .update(rowData)
      .eq("id", payload.id);

    if (error) {
      return { success: false, message: error.message };
    }

    await logUserActivity({
      user_id: profile.id,
      user_name: profile.full_name,
      user_role: profile.role,
      area: rowData.area === "general" ? "system" : rowData.area,
      action_type: "EXPENSE_UPDATE",
      action_label: `Edit Pengeluaran [${cat.coaCode}] ${cat.label} (Rp ${amount.toLocaleString("id-ID")})`,
      entity_type: "expense",
      entity_id: payload.id,
      details: rowData,
    });

    revalidatePath("/expenses");
    revalidatePath("/reports");
    revalidatePath("/dashboard");
    revalidatePath("/activity-logs");
    return { success: true, message: "Pengeluaran berhasil diperbarui." };
  } else {
    const { data: inserted, error } = await supabase
      .from("expenses")
      .insert({
        ...rowData,
        created_by: profile.id,
        created_by_name: profile.full_name,
      })
      .select("id")
      .single();

    if (error) {
      return { success: false, message: error.message };
    }

    await logUserActivity({
      user_id: profile.id,
      user_name: profile.full_name,
      user_role: profile.role,
      area: rowData.area === "general" ? "system" : rowData.area,
      action_type: "EXPENSE_CREATE",
      action_label: `Catat Pengeluaran [${cat.coaCode}] ${cat.label} (Rp ${amount.toLocaleString("id-ID")}) via ${payAcc.shortLabel}`,
      entity_type: "expense",
      entity_id: inserted?.id || null,
      details: rowData,
    });

    revalidatePath("/expenses");
    revalidatePath("/reports");
    revalidatePath("/dashboard");
    revalidatePath("/activity-logs");
    return {
      success: true,
      message: `Pengeluaran "${cat.label}" sebesar Rp ${amount.toLocaleString("id-ID")} berhasil dicatat.`,
    };
  }
}

export async function deleteExpenseAction(
  expenseId: string
): Promise<{ success: boolean; message: string }> {
  const profile = await getCurrentProfile();
  if (profile.role !== "admin") {
    return {
      success: false,
      message: "Akses ditolak: Hanya Admin yang dapat menghapus pengeluaran.",
    };
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("expenses")
    .select("*")
    .eq("id", expenseId)
    .maybeSingle();

  const { error } = await supabase
    .from("expenses")
    .delete()
    .eq("id", expenseId);

  if (error) {
    return { success: false, message: error.message };
  }

  await logUserActivity({
    user_id: profile.id,
    user_name: profile.full_name,
    user_role: profile.role,
    area: existing?.area === "bar" || existing?.area === "roastery" ? existing.area : "system",
    action_type: "EXPENSE_DELETE",
    action_label: `Hapus Pengeluaran: ${existing?.category_label || expenseId} (Rp ${Number(existing?.amount || 0).toLocaleString("id-ID")})`,
    entity_type: "expense",
    entity_id: expenseId,
    status: "warning",
    details: existing || { id: expenseId },
  });

  revalidatePath("/expenses");
  revalidatePath("/reports");
  revalidatePath("/dashboard");
  revalidatePath("/activity-logs");
  return { success: true, message: "Catatan pengeluaran berhasil dihapus." };
}
