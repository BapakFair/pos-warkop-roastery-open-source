import { headers } from "next/headers";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { ActivityActionType } from "@/types/database";

export function parseDeviceInfo(ua: string): string {
  if (!ua) return "Perangkat Tidak Diketahui";

  // 1. Form Factor
  let deviceType = "Desktop";
  if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    deviceType = "Tablet";
  } else if (/Mobile|iP(hone|od)|Android|BlackBerry|IEMobile|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i.test(ua)) {
    deviceType = "Smartphone";
  }

  // 2. Operating System
  let os = "OS Lainnya";
  if (/windows nt/i.test(ua)) os = "Windows";
  else if (/macintosh|mac os x/i.test(ua)) {
    os = /iphone|ipad|ipod/i.test(ua) ? "iOS" : "macOS";
  } else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/android/i.test(ua)) os = "Android";
  else if (/linux/i.test(ua)) os = "Linux";

  // 3. Browser
  let browser = "Browser";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\/|opera/i.test(ua)) browser = "Opera";
  else if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) browser = "Safari";

  return `${deviceType} • ${os} • ${browser}`;
}

export async function getRequestMetadata() {
  try {
    const hdrs = await headers();
    const forwardedFor = hdrs.get("x-forwarded-for");
    const realIp = hdrs.get("x-real-ip");
    const cfIp = hdrs.get("cf-connecting-ip");
    const vercelIp = hdrs.get("x-vercel-forwarded-for");

    const rawIp =
      (forwardedFor ? forwardedFor.split(",")[0].trim() : null) ||
      cfIp ||
      vercelIp ||
      realIp ||
      "127.0.0.1 (Local)";

    const ipAddress = rawIp === "::1" ? "127.0.0.1 (Localhost)" : rawIp;
    const userAgent = hdrs.get("user-agent") || "";
    const deviceInfo = parseDeviceInfo(userAgent);

    return {
      ipAddress,
      userAgent,
      deviceInfo,
    };
  } catch {
    return {
      ipAddress: "127.0.0.1 (Local)",
      userAgent: "",
      deviceInfo: "Desktop • Web Browser",
    };
  }
}

export interface LogActivityPayload {
  user_id?: string | null;
  user_email?: string | null;
  user_name?: string;
  user_role?: string;
  area?: string;
  action_type: ActivityActionType | string;
  action_label: string;
  entity_type?: string | null;
  entity_id?: string | null;
  details?: Record<string, unknown>;
  status?: "success" | "failed" | "warning";
  custom_device_info?: string;
}

export async function logUserActivity(payload: LogActivityPayload) {
  try {
    const { ipAddress, userAgent, deviceInfo } = await getRequestMetadata();

    let userId = payload.user_id || null;
    let userEmail = payload.user_email || null;
    let userName = payload.user_name || "Staff Kopi Rahayu";
    let userRole = payload.user_role || "kasir";

    const supabase = await createClient();

    if (!userId || !userEmail) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        userId = userId || user.id;
        userEmail = userEmail || user.email || null;

        if (!payload.user_name || !payload.user_role) {
          const { data: prof } = await supabase
            .from("profiles")
            .select("full_name, role")
            .eq("id", user.id)
            .single();
          if (prof) {
            userName = prof.full_name || userName;
            userRole = prof.role || userRole;
          } else {
            userName =
              (user.user_metadata?.full_name as string) ||
              user.email?.split("@")[0] ||
              userName;
          }
        }
      }
    }

    const row = {
      user_id: userId,
      user_email: userEmail,
      user_name: userName,
      user_role: userRole,
      area: payload.area || "system",
      action_type: payload.action_type,
      action_label: payload.action_label,
      entity_type: payload.entity_type || null,
      entity_id: payload.entity_id || null,
      details: payload.details || {},
      ip_address: ipAddress,
      device_info: payload.custom_device_info
        ? `${deviceInfo} (${payload.custom_device_info})`
        : deviceInfo,
      user_agent: userAgent,
      status: payload.status || "success",
    };

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (supabaseUrl && serviceRoleKey) {
      const adminClient = createSupabaseAdmin(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      await adminClient.from("user_activity_logs").insert(row);
    } else {
      await supabase.from("user_activity_logs").insert(row);
    }
  } catch {
    // Jangan pernah menggagalkan transaksi utama bila tabel log belum dimigrasi
  }
}
