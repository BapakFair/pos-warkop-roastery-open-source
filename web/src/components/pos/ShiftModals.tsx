"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import {
  formatRupiah,
  formatDateTime,
  isTransactionVoided,
} from "@/lib/utils";
import {
  checkInCashierShiftAction,
  settleCashierShiftAction,
  type SettlementRecapData,
} from "@/app/(app)/pos/actions";
import type {
  BusinessArea,
  CashierShift,
  Transaction,
} from "@/types/database";
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Wallet,
  Calculator,
  Printer,
  X,
  UserCheck,
  Lock,
} from "lucide-react";

// ============================================================================
// 1. MODAL CHECK-IN KASIR (NAMA KASIR + KAS STARTING + AI FACE LIVENESS CHECK)
//    Tahap Liveness Anti-Spoofing (Gelas/Foto Statis Ditolak 100%):
//    1) Deteksi Wajah Manusia (468 3D Landmarks)
//    2) Toleh Kiri  ->  3) Toleh Kanan  ->  4) Senyum / Kedip  -> Auto Capture
// ============================================================================
type LivenessStep =
  | "loading_ai"
  | "need_face"
  | "turn_left"
  | "turn_right"
  | "smile_or_blink"
  | "verified";

export function ShiftCheckInModal({
  open,
  area,
  defaultName,
  canDismiss,
  onDismiss,
  onCheckedIn,
}: {
  open: boolean;
  area: BusinessArea;
  defaultName: string;
  canDismiss: boolean;
  onDismiss: () => void;
  onCheckedIn: (shift: CashierShift, msg: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const stepRef = useRef<LivenessStep>("loading_ai");

  const [cashierName, setCashierName] = useState(defaultName);
  const [startingCash, setStartingCash] = useState("200000");
  const [facePhoto, setFacePhoto] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [livenessStep, setLivenessStep] = useState<LivenessStep>("loading_ai");
  const [faceCount, setFaceCount] = useState(0);
  const [livenessHint, setLivenessHint] = useState(
    "Memuat model AI Deteksi Wajah..."
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const updateStep = useCallback((next: LivenessStep, hint: string) => {
    stepRef.current = next;
    setLivenessStep(next);
    setLivenessHint(hint);
  }, []);

  const stopCameraAndLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const captureVerifiedFace = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    const w = 360;
    const h = Math.round((video.videoHeight / video.videoWidth) * w) || 270;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Un-mirror snapshot agar foto natural
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.75);
    setFacePhoto(dataUrl);
    updateStep("verified", "Verifikasi Wajah Manusia Nyata BERHASIL!");
    stopCameraAndLoop();
  }, [stopCameraAndLoop, updateStep]);

  const startLivenessLoop = useCallback(() => {
    let lastVideoTime = -1;

    const tick = () => {
      const video = videoRef.current;
      const landmarker = landmarkerRef.current;
      if (!video || !landmarker || stepRef.current === "verified") return;

      if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        try {
          const result = landmarker.detectForVideo(video, performance.now());
          const landmarksList = result.faceLandmarks || [];
          setFaceCount(landmarksList.length);

          if (landmarksList.length === 0) {
            if (stepRef.current !== "need_face") {
              updateStep(
                "need_face",
                "Wajah manusia TIDAK terdeteksi! Arahkan wajah ke dalam lingkaran."
              );
            } else {
              setLivenessHint(
                "Wajah manusia TIDAK terdeteksi! (Gelas / objek lain ditolak)"
              );
            }
          } else if (landmarksList.length > 1) {
            setLivenessHint(
              "Terdeteksi lebih dari 1 wajah. Pastikan hanya 1 kasir di depan kamera."
            );
          } else {
            const lm = landmarksList[0];
            // Landmark 1 = ujung hidung, 234 = sisi pipi kiri (kamera), 454 = sisi pipi kanan (kamera)
            const nose = lm[1];
            const leftCheek = lm[234];
            const rightCheek = lm[454];
            const faceWidth = Math.max(0.01, Math.abs(rightCheek.x - leftCheek.x));
            const faceCenterX = (leftCheek.x + rightCheek.x) / 2;
            // Rasio pergeseran hidung terhadap tengah wajah (yaw proxy):
            // Saat video di-mirror: toleh kiri pengguna -> nose.x bergeser ke kanan frame (+), toleh kanan -> (-)
            const yawRatio = (nose.x - faceCenterX) / faceWidth;

            const blendshapes = result.faceBlendshapes?.[0]?.categories || [];
            const getScore = (name: string) =>
              blendshapes.find((c) => c.categoryName === name)?.score || 0;
            const smileScore = Math.max(
              getScore("mouthSmileLeft"),
              getScore("mouthSmileRight")
            );
            const blinkScore = Math.max(
              getScore("eyeBlinkLeft"),
              getScore("eyeBlinkRight")
            );

            if (stepRef.current === "need_face" || stepRef.current === "loading_ai") {
              updateStep(
                "turn_left",
                "Langkah 1/3: Wajah terdeteksi! Tolehkan kepala ke KIRI sedikit ←"
              );
            } else if (stepRef.current === "turn_left") {
              if (yawRatio > 0.14 || yawRatio < -0.14) {
                // Catat arah toleh pertama; jika sudah menoleh jelas (> 14% lebar wajah)
                if (yawRatio > 0.14) {
                  updateStep(
                    "turn_right",
                    "Langkah 2/3: Bagus! Sekarang tolehkan kepala ke KANAN →"
                  );
                }
              }
            } else if (stepRef.current === "turn_right") {
              if (yawRatio < -0.14) {
                updateStep(
                  "smile_or_blink",
                  "Langkah 3/3: Hadap depan lalu SENYUM atau KEDIPKAN MATA 😊"
                );
              }
            } else if (stepRef.current === "smile_or_blink") {
              const lookingCenter = Math.abs(yawRatio) < 0.12;
              if (lookingCenter && (smileScore > 0.42 || blinkScore > 0.42)) {
                captureVerifiedFace();
                return;
              }
            }
          }
        } catch {
          // Ignore single frame error
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [captureVerifiedFace, updateStep]);

  const initCameraAndAi = useCallback(async () => {
    setCameraError(null);
    updateStep("loading_ai", "Memuat AI Deteksi Wajah & membuka kamera depan...");

    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          "Kamera browser tidak didukung. Gunakan browser modern (Chrome/Safari HTTPS) atau APK Android."
        );
        return;
      }

      // 1. Buka Kamera Depan
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 480 },
          height: { ideal: 360 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      // 2. Muat MediaPipe Face Landmarker AI (sekali saja)
      if (!landmarkerRef.current) {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );
        landmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
            delegate: "GPU",
          },
          outputFaceBlendshapes: true,
          runningMode: "VIDEO",
          numFaces: 2,
        });
      }

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current
            .play()
            .then(() => {
              updateStep(
                "need_face",
                "Arahkan wajah manusia ke dalam lingkaran kamera..."
              );
              startLivenessLoop();
            })
            .catch(() => {});
        }
      }, 80);
    } catch {
      setCameraError(
        "Gagal membuka kamera depan atau memuat AI Deteksi Wajah. Pastikan izin kamera diizinkan & koneksi internet aktif."
      );
    }
  }, [startLivenessLoop, updateStep]);

  useEffect(() => {
    if (open && !facePhoto) {
      initCameraAndAi();
    }
    return () => {
      stopCameraAndLoop();
    };
  }, [open, facePhoto, initCameraAndAi, stopCameraAndLoop]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!cashierName.trim()) {
      setErrorMsg("Nama kasir yang bertugas wajib diisi.");
      return;
    }
    if (!facePhoto || livenessStep !== "verified") {
      setErrorMsg(
        "Verifikasi AI Liveness Wajah belum selesai (Toleh Kiri → Kanan → Senyum/Kedip)."
      );
      return;
    }

    setSubmitting(true);
    const res = await checkInCashierShiftAction({
      area,
      cashier_name: cashierName.trim(),
      starting_cash: Number(startingCash) || 0,
      face_photo_base64: facePhoto,
    });
    setSubmitting(false);

    if (!res.success || !res.shift) {
      setErrorMsg(res.message);
      return;
    }

    stopCameraAndLoop();
    onCheckedIn(res.shift, res.message);
  };

  const stepIndex =
    livenessStep === "turn_left"
      ? 1
      : livenessStep === "turn_right"
        ? 2
        : livenessStep === "smile_or_blink"
          ? 3
          : livenessStep === "verified"
            ? 4
            : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#fdfbf7] p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between border-b border-[#e2d1b5] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-600 text-white shadow-sm">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#1a100c]">
                Check-In Kasir + AI Liveness Wajah ({area.toUpperCase()})
              </h3>
              <p className="text-[11px] text-[#6f4530]">
                Anti-Spoofing: Wajib wajah manusia nyata (Toleh Kiri → Kanan →
                Senyum/Kedip).
              </p>
            </div>
          </div>
          {canDismiss && (
            <button
              type="button"
              onClick={() => {
                stopCameraAndLoop();
                onDismiss();
              }}
              className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="mb-3 flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-bold text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* 1. Nama Kasir Bertugas */}
          <div>
            <label className="mb-1 block font-extrabold text-[#3a2318]">
              1. Nama Kasir yang Bertugas *
            </label>
            <input
              type="text"
              required
              value={cashierName}
              onChange={(e) => setCashierName(e.target.value)}
              placeholder="Contoh: Budi Santoso / Siti Rahmawati (Shift Pagi)"
              className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3.5 py-2.5 text-sm font-bold text-[#1a100c] focus:border-amber-600 focus:outline-none"
            />
          </div>

          {/* 2. Kas Starting (Modal Cash Drawer Harian) */}
          <div>
            <label className="mb-1 block font-extrabold text-[#3a2318]">
              2. Kas Starting / Modal Laci Harian (Rp) *
            </label>
            <div className="relative">
              <Wallet className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#b45309]" />
              <input
                type="number"
                required
                min={0}
                step={1000}
                value={startingCash}
                onChange={(e) => setStartingCash(e.target.value)}
                className="w-full rounded-xl border border-[#e2d1b5] bg-white py-2.5 pr-3 pl-10 text-sm font-extrabold text-[#1a100c] focus:border-amber-600 focus:outline-none"
              />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {[0, 100000, 200000, 300000, 500000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStartingCash(String(val))}
                  className="rounded-lg border border-[#e2d1b5] bg-[#f8f3ea] px-2.5 py-1 text-[11px] font-bold text-[#3a2318] hover:bg-[#efe5d4]"
                >
                  {formatRupiah(val)}
                </button>
              ))}
            </div>
          </div>

          {/* 3. AI Face Detection + Active Liveness (Toleh Kiri -> Toleh Kanan -> Senyum/Kedip) */}
          <div className="rounded-2xl border border-[#e2d1b5] bg-white p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-extrabold text-[#1a100c]">
                <Camera className="h-4 w-4 text-amber-600" />
                3. Verifikasi AI Wajah Nyata (Liveness) *
              </span>
              {livenessStep === "verified" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                  <ShieldCheck className="h-3.5 w-3.5" /> Liveness Verified
                </span>
              ) : (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    faceCount === 1
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-red-100 text-red-700"
                  }`}
                >
                  {faceCount === 1
                    ? "Wajah Terdeteksi"
                    : faceCount > 1
                      ? `${faceCount} Wajah`
                      : "Tidak Ada Wajah"}
                </span>
              )}
            </div>

            {/* 3-Step Liveness Progress Pills */}
            <div className="mb-2.5 grid grid-cols-3 gap-1.5 text-[10px] font-extrabold">
              <div
                className={`rounded-lg px-2 py-1.5 text-center ${
                  stepIndex > 1
                    ? "bg-emerald-600 text-white"
                    : stepIndex === 1
                      ? "bg-amber-500 text-[#1a100c]"
                      : "bg-[#f8f3ea] text-[#6f4530]"
                }`}
              >
                {stepIndex > 1 ? "✓ " : "1. "}Toleh Kiri
              </div>
              <div
                className={`rounded-lg px-2 py-1.5 text-center ${
                  stepIndex > 2
                    ? "bg-emerald-600 text-white"
                    : stepIndex === 2
                      ? "bg-amber-500 text-[#1a100c]"
                      : "bg-[#f8f3ea] text-[#6f4530]"
                }`}
              >
                {stepIndex > 2 ? "✓ " : "2. "}Toleh Kanan
              </div>
              <div
                className={`rounded-lg px-2 py-1.5 text-center ${
                  stepIndex >= 4
                    ? "bg-emerald-600 text-white"
                    : stepIndex === 3
                      ? "bg-amber-500 text-[#1a100c]"
                      : "bg-[#f8f3ea] text-[#6f4530]"
                }`}
              >
                {stepIndex >= 4 ? "✓ " : "3. "}Senyum / Kedip
              </div>
            </div>

            <div className="relative overflow-hidden rounded-xl border border-[#e2d1b5] bg-[#1a100c]">
              {facePhoto ? (
                <img
                  src={facePhoto}
                  alt="Snapshot Wajah Kasir Terverifikasi Liveness"
                  className="h-56 w-full object-cover"
                />
              ) : cameraActive ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-56 w-full scale-x-[-1] object-cover"
                />
              ) : (
                <div className="flex h-48 flex-col items-center justify-center gap-2 p-4 text-center text-[#e2d1b5]">
                  <Camera className="h-8 w-8 text-amber-400" />
                  <p className="text-[11px]">
                    {cameraError || "Menyiapkan kamera depan & AI deteksi wajah..."}
                  </p>
                </div>
              )}

              {/* Oval Guide Ring */}
              {!facePhoto && cameraActive && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className={`h-40 w-32 rounded-full border-3 border-dashed transition-colors ${
                      faceCount === 1
                        ? "border-emerald-400"
                        : "border-red-400/90"
                    }`}
                  />
                </div>
              )}

              {/* Live Instruction Banner */}
              <div
                className={`absolute right-2 bottom-2 left-2 rounded-lg px-3 py-1.5 text-center text-[11px] font-extrabold backdrop-blur-md ${
                  livenessStep === "verified"
                    ? "bg-emerald-700/90 text-white"
                    : faceCount === 1
                      ? "bg-amber-500/95 text-[#1a100c]"
                      : "bg-red-700/90 text-white"
                }`}
              >
                {livenessHint}
              </div>
            </div>

            {facePhoto && (
              <button
                type="button"
                onClick={() => {
                  setFacePhoto(null);
                  initCameraAndAi();
                }}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] py-2 text-xs font-bold text-[#3a2318] hover:bg-[#efe5d4]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Ulangi Verifikasi Wajah</span>
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || !facePhoto || livenessStep !== "verified"}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#261710] py-3.5 text-sm font-extrabold text-white shadow-md transition hover:bg-[#3a2318] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            )}
            <span>Check-In &amp; Buka Sesi Kasir</span>
          </button>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// 2. MODAL SETTLEMENT CLOSING KASIR (REKAP BILL, ITEM, CASH, TRANSFER, QRIS + STRUK)
// ============================================================================
export function ShiftSettlementModal({
  open,
  shift,
  todayTransactions,
  mustSettleBeforeNewShift,
  onClose,
  onSettled,
}: {
  open: boolean;
  shift: CashierShift | null;
  todayTransactions: Transaction[];
  mustSettleBeforeNewShift: boolean;
  onClose: () => void;
  onSettled: (recap: SettlementRecapData, msg: string) => void;
}) {
  const [actualCashStr, setActualCashStr] = useState("");
  const [closingNotes, setClosingNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completedRecap, setCompletedRecap] =
    useState<SettlementRecapData | null>(null);

  if (!open || !shift) return null;

  // Hitung preview live dari SELURUH transaksi (BAR & ROASTERY) sejak checked_in_at
  const checkedInMs = new Date(shift.checked_in_at).getTime();
  const liveBar = { bills: 0, items: 0, cash: 0, transfer: 0, qris: 0, omzet: 0 };
  const liveRoastery = {
    bills: 0,
    items: 0,
    cash: 0,
    transfer: 0,
    qris: 0,
    omzet: 0,
  };

  let liveUniqueBills = 0;

  for (const trx of todayTransactions) {
    if (isTransactionVoided(trx.notes)) continue;
    if (new Date(trx.created_at).getTime() < checkedInMs) continue;

    liveUniqueBills += 1;
    const totalAmt = Number(trx.total_amount) || 0;
    let barQty = 0;
    let rstQty = 0;
    let barLineSub = 0;
    let rstLineSub = 0;

    for (const ti of trx.items || []) {
      const qty = Number(ti.qty) || 0;
      const sub = Number(ti.subtotal) || 0;
      const itemArea = ti.item?.area || trx.area;

      if (itemArea === "roastery") {
        rstQty += qty;
        rstLineSub += sub;
      } else {
        barQty += qty;
        barLineSub += sub;
      }
    }

    const hasBar = barQty > 0;
    const hasRst = rstQty > 0;
    let barAmt = 0;
    let rstAmt = 0;

    if (hasBar && hasRst) {
      const lineSum = barLineSub + rstLineSub;
      if (lineSum > 0) {
        rstAmt = Math.round((totalAmt * rstLineSub) / lineSum);
        barAmt = totalAmt - rstAmt;
      } else {
        if (trx.area === "roastery") rstAmt = totalAmt;
        else barAmt = totalAmt;
      }
      liveBar.bills += 1;
      liveRoastery.bills += 1;
    } else if (hasRst || (!hasBar && trx.area === "roastery")) {
      rstAmt = totalAmt;
      liveRoastery.bills += 1;
    } else {
      barAmt = totalAmt;
      liveBar.bills += 1;
    }

    liveBar.items += barQty;
    liveRoastery.items += rstQty;

    if (trx.payment_method === "cash") {
      liveBar.cash += barAmt;
      liveRoastery.cash += rstAmt;
    } else if (trx.payment_method === "transfer") {
      liveBar.transfer += barAmt;
      liveRoastery.transfer += rstAmt;
    } else if (trx.payment_method === "qris") {
      liveBar.qris += barAmt;
      liveRoastery.qris += rstAmt;
    }
  }

  liveBar.omzet = liveBar.cash + liveBar.transfer + liveBar.qris;
  liveRoastery.omzet =
    liveRoastery.cash + liveRoastery.transfer + liveRoastery.qris;

  const liveBills = liveUniqueBills;
  const liveItems = liveBar.items + liveRoastery.items;
  const liveCash = liveBar.cash + liveRoastery.cash;
  const liveTransfer = liveBar.transfer + liveRoastery.transfer;
  const liveQris = liveBar.qris + liveRoastery.qris;
  const liveOmzet = liveBar.omzet + liveRoastery.omzet;
  const startingCash = Number(shift.starting_cash) || 0;
  const expectedDrawer = startingCash + liveCash;
  const actualDrawerNum =
    actualCashStr === "" ? expectedDrawer : Number(actualCashStr) || 0;
  const variance = actualDrawerNum - expectedDrawer;

  const handleConfirmSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    const res = await settleCashierShiftAction({
      shift_id: shift.id,
      area: shift.area,
      cashier_name: shift.cashier_name,
      checked_in_at: shift.checked_in_at,
      starting_cash: startingCash,
      actual_drawer_cash: actualDrawerNum,
      closing_notes: closingNotes,
    });

    setSubmitting(false);
    if (!res.success || !res.recap) {
      setErrorMsg(res.message);
      return;
    }

    setCompletedRecap(res.recap);
    onSettled(res.recap, res.message);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#fdfbf7] p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between border-b border-[#e2d1b5] pb-3 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#261710] text-amber-400">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#1a100c]">
                Settlement Closing Kasir ({shift.area.toUpperCase()})
              </h3>
              <p className="text-[11px] text-[#6f4530]">
                Kasir: <strong>{shift.cashier_name}</strong> &bull; Check-In:{" "}
                {formatDateTime(shift.checked_in_at)}
              </p>
            </div>
          </div>
          {!mustSettleBeforeNewShift && (
            <button
              type="button"
              onClick={() => {
                setCompletedRecap(null);
                onClose();
              }}
              className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {mustSettleBeforeNewShift && !completedRecap && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs font-bold text-amber-950">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              Sesi kasir sebelumnya atas nama &ldquo;{shift.cashier_name}
              &rdquo; belum di-Settlement Closing. Selesaikan Settlement
              terlebih dahulu sebelum melakukan Check-In sesi baru.
            </span>
          </div>
        )}

        {/* Jika Settlement Selesai -> Tampilkan Struk Settlement Siap Cetak */}
        {completedRecap ? (
          <div className="space-y-4">
            <div
              id="thermal-receipt-print-area"
              className="mx-auto w-[58mm] max-w-full rounded-xl border border-dashed border-stone-400 bg-white p-4 font-mono text-[11px] text-black"
            >
              <div className="text-center">
                <div className="text-sm font-extrabold">WARKOP &amp; ROASTERY</div>
                <div className="text-[10px] font-bold uppercase">
                  SETTLEMENT CLOSING HARIAN
                </div>
                <div className="text-[9px] font-bold uppercase">
                  (BAR &amp; ROASTERY)
                </div>
              </div>
              <div className="my-2 border-t border-dashed border-black" />
              <div className="space-y-0.5 text-[10px]">
                <div className="flex justify-between">
                  <span>Kasir:</span>
                  <span className="font-bold">
                    {completedRecap.cashier_name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Check-In:</span>
                  <span>{formatDateTime(completedRecap.checked_in_at)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Closing:</span>
                  <span>{formatDateTime(completedRecap.closed_at)}</span>
                </div>
              </div>

              {/* BAGIAN 1: PENJUALAN BAR (KEDAI) */}
              <div className="my-2 border-t border-dashed border-black" />
              <div className="space-y-0.5 text-[10px]">
                <div className="font-extrabold uppercase">
                  [1. PENJUALAN BAR (KEDAI)]
                </div>
                <div className="flex justify-between">
                  <span>Bill / Item:</span>
                  <span className="font-bold">
                    {completedRecap.bar_summary.bills} bill /{" "}
                    {completedRecap.bar_summary.items} item
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>CASH:</span>
                  <span>{formatRupiah(completedRecap.bar_summary.cash)}</span>
                </div>
                <div className="flex justify-between">
                  <span>TRANSFER:</span>
                  <span>
                    {formatRupiah(completedRecap.bar_summary.transfer)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>QRIS:</span>
                  <span>{formatRupiah(completedRecap.bar_summary.qris)}</span>
                </div>
                <div className="flex justify-between border-t border-dotted border-black pt-0.5 font-bold">
                  <span>Subtotal BAR:</span>
                  <span>{formatRupiah(completedRecap.bar_summary.omzet)}</span>
                </div>
              </div>

              {/* BAGIAN 2: PENJUALAN ROASTERY */}
              <div className="my-2 border-t border-dashed border-black" />
              <div className="space-y-0.5 text-[10px]">
                <div className="font-extrabold uppercase">
                  [2. PENJUALAN ROASTERY]
                </div>
                <div className="flex justify-between">
                  <span>Bill / Item:</span>
                  <span className="font-bold">
                    {completedRecap.roastery_summary.bills} bill /{" "}
                    {completedRecap.roastery_summary.items} item
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>CASH:</span>
                  <span>
                    {formatRupiah(completedRecap.roastery_summary.cash)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>TRANSFER:</span>
                  <span>
                    {formatRupiah(completedRecap.roastery_summary.transfer)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>QRIS:</span>
                  <span>
                    {formatRupiah(completedRecap.roastery_summary.qris)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-dotted border-black pt-0.5 font-bold">
                  <span>Subtotal ROASTERY:</span>
                  <span>
                    {formatRupiah(completedRecap.roastery_summary.omzet)}
                  </span>
                </div>
              </div>

              {/* TOTAL GABUNGAN HARIAN */}
              <div className="my-2 border-t-2 border-black" />
              <div className="space-y-1 text-[10px]">
                <div className="font-extrabold uppercase">
                  [TOTAL GABUNGAN HARIAN]
                </div>
                <div className="flex justify-between">
                  <span>Total Bill / Item:</span>
                  <span className="font-bold">
                    {completedRecap.total_bills} bill /{" "}
                    {completedRecap.total_items} item
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Total CASH:</span>
                  <span className="font-bold">
                    {formatRupiah(completedRecap.total_cash)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Total TRANSFER:</span>
                  <span className="font-bold">
                    {formatRupiah(completedRecap.total_transfer)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Total QRIS:</span>
                  <span className="font-bold">
                    {formatRupiah(completedRecap.total_qris)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-dashed border-black pt-1 font-extrabold">
                  <span>TOTAL OMZET:</span>
                  <span>{formatRupiah(completedRecap.total_omzet)}</span>
                </div>
              </div>
              <div className="my-2 border-t border-dashed border-black" />
              <div className="space-y-1 text-[10px]">
                <div className="flex justify-between">
                  <span>Kas Starting:</span>
                  <span>{formatRupiah(completedRecap.starting_cash)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Estimasi Laci:</span>
                  <span>
                    {formatRupiah(completedRecap.expected_drawer_cash)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Kas Aktual Laci:</span>
                  <span className="font-bold">
                    {formatRupiah(completedRecap.actual_drawer_cash)}
                  </span>
                </div>
                <div className="flex justify-between font-extrabold">
                  <span>Selisih Kas:</span>
                  <span>{formatRupiah(completedRecap.cash_variance)}</span>
                </div>
              </div>
              {completedRecap.closing_notes && (
                <>
                  <div className="my-2 border-t border-dashed border-black" />
                  <div className="text-[10px] italic">
                    Catatan: {completedRecap.closing_notes}
                  </div>
                </>
              )}
            </div>

            <div className="flex gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#261710] py-2.5 text-xs font-extrabold text-white"
              >
                <Printer className="h-4 w-4 text-amber-400" />
                <span>Cetak Struk Settlement</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompletedRecap(null);
                  onClose();
                }}
                className="flex-1 rounded-xl border border-[#e2d1b5] bg-white py-2.5 text-xs font-bold text-[#3a2318]"
              >
                Selesai &amp; Tutup
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmSettlement} className="space-y-4 text-xs">
            {/* Foto Wajah Kasir Check-In jika ada */}
            {shift.checkin_face_photo && (
              <div className="flex items-center gap-3 rounded-xl border border-[#e2d1b5] bg-white p-2.5">
                <img
                  src={shift.checkin_face_photo}
                  alt="Wajah Kasir Check-In"
                  className="h-12 w-12 rounded-lg object-cover ring-1 ring-[#e2d1b5]"
                />
                <div>
                  <div className="font-extrabold text-[#1a100c]">
                    {shift.cashier_name}
                  </div>
                  <div className="text-[10px] text-emerald-700 font-bold">
                    Terverifikasi Kamera Wajah saat Check-In
                  </div>
                </div>
              </div>
            )}

            {/* Rincian Terpisah: 1) BAR (Kedai) & 2) ROASTERY */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-[11px]">
                <div className="mb-1.5 font-extrabold text-amber-950 uppercase">
                  1. Penjualan BAR ({liveBar.bills} Bill • {liveBar.items} Item)
                </div>
                <div className="space-y-0.5 text-[#3a2318]">
                  <div className="flex justify-between">
                    <span>CASH</span>
                    <span className="font-bold">{formatRupiah(liveBar.cash)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TRANSFER</span>
                    <span className="font-bold">{formatRupiah(liveBar.transfer)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>QRIS</span>
                    <span className="font-bold">{formatRupiah(liveBar.qris)}</span>
                  </div>
                  <div className="flex justify-between border-t border-amber-200 pt-1 font-extrabold text-amber-950">
                    <span>Subtotal BAR</span>
                    <span>{formatRupiah(liveBar.omzet)}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-3 text-[11px]">
                <div className="mb-1.5 font-extrabold text-orange-950 uppercase">
                  2. Penjualan ROASTERY ({liveRoastery.bills} Bill •{" "}
                  {liveRoastery.items} Item)
                </div>
                <div className="space-y-0.5 text-[#3a2318]">
                  <div className="flex justify-between">
                    <span>CASH</span>
                    <span className="font-bold">
                      {formatRupiah(liveRoastery.cash)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>TRANSFER</span>
                    <span className="font-bold">
                      {formatRupiah(liveRoastery.transfer)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>QRIS</span>
                    <span className="font-bold">
                      {formatRupiah(liveRoastery.qris)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-orange-200 pt-1 font-extrabold text-orange-950">
                    <span>Subtotal ROASTERY</span>
                    <span>{formatRupiah(liveRoastery.omzet)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Rekapitulasi Gabungan */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-[#e2d1b5] bg-white p-3">
                <div className="text-[10px] font-bold text-[#6f4530] uppercase">
                  Jumlah Transaksi Bill
                </div>
                <div className="mt-0.5 text-lg font-extrabold text-[#1a100c]">
                  {liveBills} Bill
                </div>
              </div>
              <div className="rounded-xl border border-[#e2d1b5] bg-white p-3">
                <div className="text-[10px] font-bold text-[#6f4530] uppercase">
                  Total Jumlah Item
                </div>
                <div className="mt-0.5 text-lg font-extrabold text-[#1a100c]">
                  {liveItems} Item
                </div>
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl border border-[#e2d1b5] bg-white p-3.5">
              <div className="flex justify-between">
                <span className="text-[#6f4530]">Kas Starting (Modal Laci)</span>
                <span className="font-bold">{formatRupiah(startingCash)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6f4530]">Pembayaran CASH (Tunai)</span>
                <span className="font-extrabold text-emerald-800">
                  {formatRupiah(liveCash)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6f4530]">Pembayaran TRANSFER</span>
                <span className="font-extrabold text-blue-800">
                  {formatRupiah(liveTransfer)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6f4530]">Pembayaran QRIS</span>
                <span className="font-extrabold text-purple-800">
                  {formatRupiah(liveQris)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#e2d1b5] pt-2 text-sm font-extrabold text-[#1a100c]">
                <span>TOTAL OMZET SHIFT</span>
                <span>{formatRupiah(liveOmzet)}</span>
              </div>
              <div className="flex justify-between rounded-lg bg-[#f8f3ea] px-2.5 py-2 font-extrabold text-[#3a2318]">
                <span>Estimasi Uang Tunai di Laci (Starting + Cash)</span>
                <span>{formatRupiah(expectedDrawer)}</span>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-2.5 font-bold text-red-800">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="mb-1 block font-extrabold text-[#3a2318]">
                Total Uang Fisik Aktual di Laci Kasir (Rp) *
              </label>
              <input
                type="number"
                required
                min={0}
                value={actualCashStr}
                onChange={(e) => setActualCashStr(e.target.value)}
                placeholder={String(expectedDrawer)}
                className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2.5 text-sm font-extrabold text-[#1a100c]"
              />
              <div className="mt-1 flex justify-between text-[11px] font-bold">
                <span className="text-[#6f4530]">Selisih Kas (Aktual - Estimasi):</span>
                <span
                  className={
                    variance === 0
                      ? "text-emerald-700"
                      : variance > 0
                        ? "text-blue-700"
                        : "text-red-700"
                  }
                >
                  {variance > 0 ? `+${formatRupiah(variance)}` : formatRupiah(variance)}
                </span>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-[#3a2318]">
                Catatan Closing (Opsional)
              </label>
              <input
                type="text"
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="Misal: Setor ke brankas aman / uang receh lengkap"
                className="w-full rounded-xl border border-[#e2d1b5] bg-white px-3 py-2"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-700 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-red-800 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>Konfirmasi Settlement &amp; Tutup Shift Kasir</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
