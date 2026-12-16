"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SliderCaptcha } from "@/components/auth/SliderCaptcha";
import {
  ensureDemoStaffAccounts,
  secureSignInAction,
  checkLoginBruteForceAction,
  type BruteForceStatus,
} from "./actions";
import {
  Coffee,
  Flame,
  Lock,
  Mail,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  Eye,
  EyeOff,
  ShieldAlert,
  ShieldCheck,
  Timer,
} from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [captchaVerified, setCaptchaVerified] = useState(false);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Adaptive Anti-BruteForce State
  const [bruteState, setBruteState] = useState<BruteForceStatus>({
    locked: false,
    remainingSeconds: 0,
    failedAttempts: 0,
    maxFreeAttempts: 2,
    lockLevel: "normal",
  });
  const [cooldownLeft, setCooldownLeft] = useState(0);

  // Check initial rate-limit status on page mount
  useEffect(() => {
    checkLoginBruteForceAction("").then((st) => {
      setBruteState(st);
      if (st.remainingSeconds > 0) {
        setCooldownLeft(st.remainingSeconds);
      }
    });
  }, []);

  // Live 1-second countdown timer when account/IP is in exponential backoff cooldown
  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = setInterval(() => {
      setCooldownLeft((prev) => {
        if (prev <= 1) {
          setBruteState((curr) => ({
            ...curr,
            locked: false,
            remainingSeconds: 0,
          }));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownLeft]);

  const formatCooldownTime = (sec: number) => {
    if (sec < 60) return `${sec} detik`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s}d`;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (cooldownLeft > 0) {
      setErrorMsg(
        `Proteksi Brute-Force aktif. Silakan tunggu ${formatCooldownTime(
          cooldownLeft
        )} lagi.`
      );
      return;
    }

    if (!captchaVerified) {
      setErrorMsg("Silakan geser Slider CAPTCHA terlebih dahulu.");
      return;
    }

    setLoading(true);
    try {
      const screenRes =
        typeof window !== "undefined"
          ? `${window.screen.width}x${window.screen.height}`
          : "";
      const tz =
        typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : "Asia/Jakarta";
      const lang =
        typeof navigator !== "undefined" ? navigator.language : "id-ID";
      const platform =
        typeof navigator !== "undefined" ? navigator.platform : "";

      const res = await secureSignInAction({
        email: email.trim(),
        password,
        honeypot,
        screen_resolution: screenRes,
        timezone: tz,
        language: lang,
        platform,
      });

      setBruteState(res.bruteForce);

      if (!res.success) {
        setErrorMsg(res.message);
        if (res.bruteForce.remainingSeconds > 0) {
          setCooldownLeft(res.bruteForce.remainingSeconds);
        }
        // Reset Slider CAPTCHA pada setiap percobaan gagal agar bot otomatis tidak bisa replay
        setCaptchaVerified(false);
        setCaptchaResetKey((k) => k + 1);
        setLoading(false);
        return;
      }

      router.push("/pos");
      router.refresh();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal masuk ke sistem."
      );
      setCaptchaVerified(false);
      setCaptchaResetKey((k) => k + 1);
      setLoading(false);
    }
  };

  const handleProvisionDemo = async () => {
    setSeeding(true);
    setErrorMsg(null);
    setInfoMsg(null);
    const res = await ensureDemoStaffAccounts();
    setSeeding(false);
    if (res.success) {
      setInfoMsg(res.message);
      setEmail("admin@kopirahayu.id");
      setPassword("Password123!");
    } else {
      setErrorMsg(res.message);
    }
  };

  const fillPreset = (presetEmail: string) => {
    setEmail(presetEmail);
    setPassword("Password123!");
    setErrorMsg(null);
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-gradient-to-br from-[#1a100c] via-[#261710] to-[#3a2318] px-4 py-8 text-[#1a100c]">
      <div className="mx-auto w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-6 text-center text-[#fdfbf7]">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#d97706] to-[#b45309] shadow-lg shadow-black/40">
            <Coffee className="h-9 w-9 text-[#fdfbf7]" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-wider uppercase">
            KOPI RAHAYU
          </h1>
          <p className="mt-1 text-xs font-medium tracking-widest text-[#e2d1b5] uppercase">
            POS &amp; Stock Control &bull; Bar &amp; Roastery
          </p>
          <div className="mt-3">
            <Link
              href="/pricelist"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3.5 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              <span>Lihat Daftar Menu &amp; Pricelist Pelanggan &rarr;</span>
            </Link>
          </div>
        </div>

        {/* Main Card */}
        <div className="rounded-2xl border border-[#e2d1b5]/30 bg-[#fdfbf7] p-6 shadow-2xl sm:p-8">
          <div className="mb-5 flex items-center justify-between border-b border-[#efe5d4] pb-4">
            <div>
              <h2 className="text-lg font-bold text-[#1a100c]">
                Masuk Operasional
              </h2>
              <p className="text-xs text-[#6f4530]">
                Gunakan akun Admin atau Kasir sesuai area tugas
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                <Coffee className="h-3 w-3" /> BAR
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold text-orange-900">
                <Flame className="h-3 w-3" /> ROASTERY
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Adaptive Brute-Force Cooldown Lockout Banner */}
          {cooldownLeft > 0 && (
            <div className="mb-4 rounded-xl border border-amber-400 bg-amber-50/90 p-3.5 text-xs text-amber-950 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-extrabold">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />
                  <span>Proteksi Anti Brute-Force Aktif</span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-0.5 font-mono text-xs font-extrabold text-white">
                  <Timer className="h-3.5 w-3.5" />
                  {formatCooldownTime(cooldownLeft)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-amber-900">
                Terdeteksi <strong>{bruteState.failedAttempts}x</strong>{" "}
                percobaan gagal beruntun. Sistem menerapkan{" "}
                <em>Exponential Backoff</em> otomatis tanpa membebani server.
              </p>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3a2318]">
                Alamat Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6f4530]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@kopirahayu.id"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white py-2.5 pr-4 pl-10 text-sm text-[#1a100c] placeholder-[#6f4530]/50 focus:border-[#d97706] focus:ring-2 focus:ring-[#d97706]/20 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3a2318]">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6f4530]" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#e2d1b5] bg-white py-2.5 pr-10 pl-10 text-sm text-[#1a100c] placeholder-[#6f4530]/50 focus:border-[#d97706] focus:ring-2 focus:ring-[#d97706]/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-[#6f4530] hover:text-[#1a100c]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Invisible Bot Honeypot Trap */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0"
            >
              <label htmlFor="company_website_hp">Website</label>
              <input
                id="company_website_hp"
                type="text"
                name="company_website_hp"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            <SliderCaptcha
              key={captchaResetKey}
              onVerify={(verified) => setCaptchaVerified(verified)}
            />

            <button
              type="submit"
              disabled={loading || !captchaVerified || cooldownLeft > 0}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#261710] px-4 py-3 text-sm font-bold text-[#fdfbf7] shadow-md transition hover:bg-[#3a2318] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cooldownLeft > 0 ? (
                <>
                  <Timer className="h-4 w-4 animate-pulse text-amber-400" />
                  <span>
                    Terkunci Sementara ({formatCooldownTime(cooldownLeft)})
                  </span>
                </>
              ) : loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Memverifikasi Sesi...
                </>
              ) : (
                "Masuk ke Sistem"
              )}
            </button>

            <div className="flex items-center justify-between pt-1 text-[10px] text-[#6f4530]">
              <span className="inline-flex items-center gap-1 font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                Dilindungi Adaptive Rate-Limiter &amp; Exponential Backoff
              </span>
              {bruteState.failedAttempts > 0 && (
                <span className="font-bold text-amber-800">
                  Gagal: {bruteState.failedAttempts}x
                </span>
              )}
            </div>
          </form>

          {/* Quick Demo / Operational Staff Helper */}
          <div className="mt-6 border-t border-[#efe5d4] pt-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-wider text-[#6f4530] uppercase">
                Akses Cepat Staff Demo
              </span>
              <button
                type="button"
                onClick={handleProvisionDemo}
                disabled={seeding}
                className="inline-flex items-center gap-1 rounded-lg bg-[#f8f3ea] px-2.5 py-1 text-[11px] font-semibold text-[#b45309] ring-1 ring-[#e2d1b5] transition hover:bg-[#efe5d4] disabled:opacity-50"
              >
                {seeding ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                Inisialisasi Akun Staff
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => fillPreset("admin@kopirahayu.id")}
                className="rounded-lg border border-[#e2d1b5] bg-[#f8f3ea] px-2 py-1.5 text-left transition hover:border-[#d97706] hover:bg-amber-50/60"
              >
                <div className="text-[11px] font-bold text-[#1a100c]">
                  Admin All
                </div>
                <div className="truncate text-[10px] text-[#6f4530]">
                  Bar + Roastery
                </div>
              </button>

              <button
                type="button"
                onClick={() => fillPreset("kasir.bar@kopirahayu.id")}
                className="rounded-lg border border-amber-300/80 bg-amber-50/50 px-2 py-1.5 text-left transition hover:border-amber-500 hover:bg-amber-100/50"
              >
                <div className="text-[11px] font-bold text-amber-900">
                  Kasir BAR
                </div>
                <div className="truncate text-[10px] text-amber-700">
                  Khusus Kedai
                </div>
              </button>

              <button
                type="button"
                onClick={() => fillPreset("kasir.roastery@kopirahayu.id")}
                className="rounded-lg border border-orange-300/80 bg-orange-50/50 px-2 py-1.5 text-left transition hover:border-orange-600 hover:bg-orange-100/50"
              >
                <div className="text-[11px] font-bold text-orange-950">
                  Kasir RST
                </div>
                <div className="truncate text-[10px] text-orange-800">
                  Khusus Roastery
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
