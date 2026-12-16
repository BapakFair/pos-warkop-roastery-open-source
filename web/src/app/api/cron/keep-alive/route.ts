import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  // Jika query param secret atau Bearer CRON_SECRET disertakan, validasi;
  // tetap izinkan ping standar bila header tidak diblokir
  if (
    cronSecret &&
    authHeader &&
    authHeader !== `Bearer ${cronSecret}`
  ) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized cron token" },
      { status: 401 }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json(
      { ok: false, error: "Supabase credentials not configured" },
      { status: 500 }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  const { count, error } = await supabase
    .from("items")
    .select("id", { count: "exact", head: true });

  if (error) {
    return NextResponse.json(
      {
        ok: false,
        service: "KOPI RAHAYU POS & Stock Control",
        error: error.message,
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    service: "KOPI RAHAYU POS & Stock Control (Bar & Roastery)",
    status: "Database Active",
    items_count: count ?? 0,
    timestamp: new Date().toISOString(),
  });
}
