"use server";

import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  getRequestMetadata,
  logUserActivity,
} from "@/lib/activity-logger";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AssignedArea, UserRole } from "@/types/database";

// ============================================================================
// MODERN ADAPTIVE ANTI-BRUTEFORCE & RATE LIMITING ENGINE (OWASP 2025/2026)
// ============================================================================
// - Non-blocking exponential backoff (tidak menahan thread server dengan sleep())
// - Dual-key sliding window (15 menit): per Kombinasi [IP + Email] dan [Global IP]
// - Sinkron dengan tabel audit `user_activity_logs` di Supabase (persisten lintas serverless instance)
// - Auto-reset streak ketika login berhasil
// ============================================================================

const WINDOW_MINUTES = 15;
const FREE_ATTEMPTS = 2; // Percobaan ke-1 & ke-2 bebas tunggu (ramah salah ketik kasir)

function getExponentialCooldownSeconds(failedCount: number): number {
  if (failedCount <= FREE_ATTEMPTS) return 0;
  // Eksponensial progresif:
  // Gagal 3x -> 5 detik
  // Gagal 4x -> 15 detik
  // Gagal 5x -> 30 detik
  // Gagal 6x -> 60 detik (1 menit)
  // Gagal 7x -> 180 detik (3 menit)
  // Gagal >= 8x -> 900 detik (15 menit Hard Lockout)
  const schedule = [0, 0, 0, 5, 15, 30, 60, 180, 900];
  if (failedCount >= schedule.length) return 900;
  return schedule[failedCount];
}

export interface BruteForceStatus {
  locked: boolean;
  remainingSeconds: number;
  failedAttempts: number;
  maxFreeAttempts: number;
  lockLevel: "normal" | "warning" | "throttled" | "blocked";
  reason?: string;
}

async function inspectBruteForceState(
  emailInput: string
): Promise<BruteForceStatus> {
  const cleanEmail = emailInput.trim().toLowerCase();
  const { ipAddress } = await getRequestMetadata();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      locked: false,
      remainingSeconds: 0,
      failedAttempts: 0,
      maxFreeAttempts: FREE_ATTEMPTS,
      lockLevel: "normal",
    };
  }

  try {
    const adminClient = createSupabaseAdmin(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const windowStartIso = new Date(
      Date.now() - WINDOW_MINUTES * 60 * 1000
    ).toISOString();

    // Ambil riwayat AUTH_LOGIN & AUTH_LOGIN_FAILED dalam 15 menit terakhir dari IP ini atau Email ini
    const { data: recentLogs } = await adminClient
      .from("user_activity_logs")
      .select("action_type, user_email, ip_address, created_at")
      .in("action_type", ["AUTH_LOGIN", "AUTH_LOGIN_FAILED"])
      .gte("created_at", windowStartIso)
      .order("created_at", { ascending: false })
      .limit(50);

    if (!recentLogs || recentLogs.length === 0) {
      return {
        locked: false,
        remainingSeconds: 0,
        failedAttempts: 0,
        maxFreeAttempts: FREE_ATTEMPTS,
        lockLevel: "normal",
      };
    }

    // 1. Hitung consecutive failed attempts untuk email ini (berhenti jika ada AUTH_LOGIN sukses)
    let emailFailedStreak = 0;
    let lastEmailFailTime = 0;

    for (const row of recentLogs) {
      const rowEmail = String(row.user_email || "").toLowerCase();
      if (cleanEmail && rowEmail === cleanEmail) {
        if (row.action_type === "AUTH_LOGIN") {
          break; // Streak terputus karena sudah berhasil login
        }
        if (row.action_type === "AUTH_LOGIN_FAILED") {
          emailFailedStreak++;
          if (!lastEmailFailTime) {
            lastEmailFailTime = new Date(row.created_at).getTime();
          }
        }
      }
    }

    // 2. Hitung consecutive failed attempts dari IP yang sama (mencegah credential stuffing banyak akun)
    let ipFailedStreak = 0;
    let lastIpFailTime = 0;

    for (const row of recentLogs) {
      if (row.ip_address === ipAddress) {
        if (row.action_type === "AUTH_LOGIN") {
          break;
        }
        if (row.action_type === "AUTH_LOGIN_FAILED") {
          ipFailedStreak++;
          if (!lastIpFailTime) {
            lastIpFailTime = new Date(row.created_at).getTime();
          }
        }
      }
    }

    const effectiveStreak = Math.max(
      emailFailedStreak,
      Math.floor(ipFailedStreak * 0.8)
    );
    const latestFailTimestamp = Math.max(lastEmailFailTime, lastIpFailTime);
    const requiredCooldownSec = getExponentialCooldownSeconds(effectiveStreak);

    if (requiredCooldownSec > 0 && latestFailTimestamp > 0) {
      const elapsedSec = Math.floor((Date.now() - latestFailTimestamp) / 1000);
      const remainingSeconds = Math.max(0, requiredCooldownSec - elapsedSec);

      if (remainingSeconds > 0) {
        const lockLevel =
          effectiveStreak >= 7
            ? "blocked"
            : effectiveStreak >= 4
              ? "throttled"
              : "warning";

        return {
          locked: true,
          remainingSeconds,
          failedAttempts: effectiveStreak,
          maxFreeAttempts: FREE_ATTEMPTS,
          lockLevel,
          reason:
            effectiveStreak >= 7
              ? `Terdeteksi ${effectiveStreak}x kegagalan login beruntun. Akun/IP dikunci sementara demi keamanan.`
              : `Terlalu banyak percobaan gagal (${effectiveStreak}x). Silakan tunggu ${remainingSeconds} detik.`,
        };
      }
    }

    return {
      locked: false,
      remainingSeconds: 0,
      failedAttempts: effectiveStreak,
      maxFreeAttempts: FREE_ATTEMPTS,
      lockLevel:
        effectiveStreak >= 4
          ? "throttled"
          : effectiveStreak >= 2
            ? "warning"
            : "normal",
    };
  } catch {
    return {
      locked: false,
      remainingSeconds: 0,
      failedAttempts: 0,
      maxFreeAttempts: FREE_ATTEMPTS,
      lockLevel: "normal",
    };
  }
}

export async function checkLoginBruteForceAction(
  email: string
): Promise<BruteForceStatus> {
  return await inspectBruteForceState(email);
}

export async function secureSignInAction(payload: {
  email: string;
  password: string;
  honeypot?: string;
  screen_resolution?: string;
  timezone?: string;
  language?: string;
  platform?: string;
}): Promise<{
  success: boolean;
  message: string;
  bruteForce: BruteForceStatus;
}> {
  const cleanEmail = payload.email.trim().toLowerCase();

  // 1. Bot Honeypot Trap (Jika field tersembunyi diisi oleh bot otomatis, tolak seketika)
  if (payload.honeypot && payload.honeypot.trim() !== "") {
    await logUserActivity({
      user_email: cleanEmail,
      user_name: cleanEmail.split("@")[0] || "Bot",
      area: "system",
      action_type: "AUTH_LOGIN_FAILED",
      action_label: `Blokir Bot Honeypot (${cleanEmail || "Unknown"})`,
      entity_type: "auth",
      status: "failed",
      details: {
        reason: "honeypot_triggered",
        email: cleanEmail,
      },
    });

    return {
      success: false,
      message: "Permintaan ditolak oleh sistem proteksi otomatis.",
      bruteForce: {
        locked: true,
        remainingSeconds: 60,
        failedAttempts: 5,
        maxFreeAttempts: FREE_ATTEMPTS,
        lockLevel: "blocked",
      },
    };
  }

  // 2. Cek Status Rate Limit / Exponential Backoff sebelum menyentuh Supabase Auth
  const preCheck = await inspectBruteForceState(cleanEmail);
  if (preCheck.locked) {
    return {
      success: false,
      message:
        preCheck.reason ||
        `Terlalu banyak percobaan login. Tunggu ${preCheck.remainingSeconds} detik lagi.`,
      bruteForce: preCheck,
    };
  }

  // 3. Verifikasi Kredensial ke Supabase Auth (Server-side)
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password: payload.password,
  });

  if (error) {
    const nextFailedCount = preCheck.failedAttempts + 1;
    const nextCooldownSec = getExponentialCooldownSeconds(nextFailedCount);

    await logUserActivity({
      user_email: cleanEmail,
      user_name: cleanEmail.split("@")[0] || "User",
      area: "system",
      action_type: "AUTH_LOGIN_FAILED",
      action_label: `Percobaan Login Gagal #${nextFailedCount} (${cleanEmail})${
        nextCooldownSec > 0 ? ` • Cooldown ${nextCooldownSec}d` : ""
      }`,
      entity_type: "auth",
      status: "failed",
      custom_device_info: payload.screen_resolution
        ? `Layar ${payload.screen_resolution}`
        : undefined,
      details: {
        email: cleanEmail,
        failed_streak: nextFailedCount,
        cooldown_applied_sec: nextCooldownSec,
        screen_resolution: payload.screen_resolution || "-",
        timezone: payload.timezone || "Asia/Jakarta",
        language: payload.language || "id-ID",
        platform: payload.platform || "-",
        error: error.message,
      },
    });

    const updatedState: BruteForceStatus = {
      locked: nextCooldownSec > 0,
      remainingSeconds: nextCooldownSec,
      failedAttempts: nextFailedCount,
      maxFreeAttempts: FREE_ATTEMPTS,
      lockLevel:
        nextFailedCount >= 7
          ? "blocked"
          : nextFailedCount >= 4
            ? "throttled"
            : nextFailedCount >= 2
              ? "warning"
              : "normal",
    };

    const baseMsg =
      error.message === "Invalid login credentials"
        ? "Email atau kata sandi tidak sesuai."
        : error.message;

    const penaltyMsg =
      nextCooldownSec > 0
        ? ` Proteksi Brute-Force aktif: tunggu ${nextCooldownSec} detik sebelum mencoba kembali.`
        : ` (Percobaan gagal ${nextFailedCount}/${FREE_ATTEMPTS} sebelum jeda keamanan aktif).`;

    return {
      success: false,
      message: `${baseMsg}${penaltyMsg}`,
      bruteForce: updatedState,
    };
  }

  // 4. Login Berhasil -> Catat AUTH_LOGIN (otomatis me-reset streak kegagalan)
  await logUserActivity({
    user_email: cleanEmail,
    user_name: cleanEmail.split("@")[0] || "User",
    area: "system",
    action_type: "AUTH_LOGIN",
    action_label: `Login Berhasil (${cleanEmail})`,
    entity_type: "auth",
    status: "success",
    custom_device_info: payload.screen_resolution
      ? `Layar ${payload.screen_resolution}`
      : undefined,
    details: {
      email: cleanEmail,
      screen_resolution: payload.screen_resolution || "-",
      timezone: payload.timezone || "Asia/Jakarta",
      language: payload.language || "id-ID",
      platform: payload.platform || "-",
    },
  });

  return {
    success: true,
    message: "Berhasil masuk ke sistem.",
    bruteForce: {
      locked: false,
      remainingSeconds: 0,
      failedAttempts: 0,
      maxFreeAttempts: FREE_ATTEMPTS,
      lockLevel: "normal",
    },
  };
}

export async function recordLoginActivityAction(payload: {
  email: string;
  status: "success" | "failed";
  error_message?: string;
  screen_resolution?: string;
  timezone?: string;
  language?: string;
  platform?: string;
}) {
  const isSuccess = payload.status === "success";
  await logUserActivity({
    user_email: payload.email,
    user_name: payload.email.split("@")[0] || "User",
    area: "system",
    action_type: isSuccess ? "AUTH_LOGIN" : "AUTH_LOGIN_FAILED",
    action_label: isSuccess
      ? `Login Berhasil (${payload.email})`
      : `Percobaan Login Gagal (${payload.email})`,
    entity_type: "auth",
    status: isSuccess ? "success" : "failed",
    custom_device_info: payload.screen_resolution
      ? `Layar ${payload.screen_resolution}`
      : undefined,
    details: {
      email: payload.email,
      screen_resolution: payload.screen_resolution || "-",
      timezone: payload.timezone || "Asia/Jakarta",
      language: payload.language || "id-ID",
      platform: payload.platform || "-",
      ...(payload.error_message ? { error: payload.error_message } : {}),
    },
  });
}

export async function signOutAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    await logUserActivity({
      user_id: user.id,
      user_email: user.email || null,
      area: "system",
      action_type: "AUTH_LOGOUT",
      action_label: `Logout Sesi (${user.email || "Staff"})`,
      entity_type: "auth",
      status: "success",
    });
  }

  await supabase.auth.signOut();
  redirect("/login");
}

export async function switchMyRoleAction(
  role: UserRole,
  assignedArea: AssignedArea
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, message: "Belum login" };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (supabaseUrl && serviceRoleKey) {
    const adminClient = createSupabaseAdmin(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    await adminClient.from("profiles").upsert(
      {
        id: user.id,
        full_name:
          (user.user_metadata?.full_name as string) ||
          user.email?.split("@")[0] ||
          "Staff Kopi Rahayu",
        role,
        assigned_area: assignedArea,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
  } else {
    await supabase
      .from("profiles")
      .update({
        role,
        assigned_area: assignedArea,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);
  }

  await logUserActivity({
    user_id: user.id,
    user_email: user.email || null,
    user_role: role,
    area: assignedArea,
    action_type: "ROLE_SWITCH",
    action_label: `Ubah Role Aktif menjadi ${role.toUpperCase()} (Area: ${assignedArea.toUpperCase()})`,
    entity_type: "auth",
    details: {
      new_role: role,
      assigned_area: assignedArea,
    },
  });

  revalidatePath("/", "layout");
  return { success: true };
}

export async function ensureDemoStaffAccounts() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      success: false,
      message: "SUPABASE_SERVICE_ROLE_KEY tidak ditemukan di .env.local",
    };
  }

  const adminClient = createSupabaseAdmin(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const demoUsers = [
    {
      email: "admin@kopirahayu.id",
      password: "Password123!",
      full_name: "Admin Utama Rahayu",
      role: "admin",
      assigned_area: "all",
    },
    {
      email: "kasir.bar@kopirahayu.id",
      password: "Password123!",
      full_name: "Raka (Kasir Bar)",
      role: "kasir",
      assigned_area: "bar",
    },
    {
      email: "kasir.roastery@kopirahayu.id",
      password: "Password123!",
      full_name: "Sinta (Kasir Roastery)",
      role: "kasir",
      assigned_area: "roastery",
    },
  ] as const;

  try {
    const { data: existingList } = await adminClient.auth.admin.listUsers();
    const existingEmails = new Map(
      (existingList?.users || []).map((u) => [u.email?.toLowerCase(), u.id])
    );

    for (const demo of demoUsers) {
      let userId = existingEmails.get(demo.email.toLowerCase());

      if (!userId) {
        const { data: created, error: createError } =
          await adminClient.auth.admin.createUser({
            email: demo.email,
            password: demo.password,
            email_confirm: true,
            user_metadata: {
              full_name: demo.full_name,
              role: demo.role,
              assigned_area: demo.assigned_area,
            },
          });

        if (createError) {
          return {
            success: false,
            message: `Gagal membuat akun ${demo.email}: ${createError.message}`,
          };
        }
        userId = created.user?.id;
      }

      if (userId) {
        await adminClient.from("profiles").upsert(
          {
            id: userId,
            full_name: demo.full_name,
            role: demo.role,
            assigned_area: demo.assigned_area,
          },
          { onConflict: "id" }
        );
      }
    }

    return {
      success: true,
      message:
        "3 Akun Operasional (Admin, Kasir Bar, Kasir Roastery) berhasil disiapkan dengan password: Password123!",
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Terjadi kesalahan server";
    return {
      success: false,
      message: msg,
    };
  }
}
