import { createClient } from "@/lib/supabase/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { AssignedArea, Profile, UserRole } from "@/types/database";

export async function getCurrentProfile(): Promise<Profile> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // 1. Ambil profil dari tabel public.profiles — JANGAN PERNAH mengubah role yang sudah ada di database!
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (profile) {
    return profile as Profile;
  }

  // 2. Fallback hanya jika baris di public.profiles belum ada sama sekali:
  // Default role sesuai schema adalah 'kasir' kecuali user_metadata.role === 'admin' atau email admin@kopirahayu.id
  const emailLower = (user.email || "").toLowerCase();
  const isExplicitAdmin =
    user.user_metadata?.role === "admin" ||
    emailLower === "admin@kopirahayu.id";

  const defaultRole: UserRole = isExplicitAdmin ? "admin" : "kasir";

  const metaArea = user.user_metadata?.assigned_area;
  const defaultArea: AssignedArea =
    metaArea === "bar" || metaArea === "roastery" || metaArea === "all"
      ? metaArea
      : emailLower.startsWith("bar@") || emailLower.includes(".bar")
        ? "bar"
        : emailLower.startsWith("roastery@") || emailLower.includes(".roastery")
          ? "roastery"
          : "all";

  const fullName =
    (user.user_metadata?.full_name as string) ||
    user.email?.split("@")[0] ||
    "Staff Kopi Rahayu";

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceKey) {
    try {
      const adminClient = createSupabaseAdmin(supabaseUrl, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: inserted } = await adminClient
        .from("profiles")
        .insert({
          id: user.id,
          full_name: fullName,
          role: defaultRole,
          assigned_area: defaultArea,
        })
        .select("*")
        .single();

      if (inserted) {
        return inserted as Profile;
      }
    } catch {
      // Abaikan jika gagal insert
    }
  }

  return {
    id: user.id,
    full_name: fullName,
    role: defaultRole,
    assigned_area: defaultArea,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}
