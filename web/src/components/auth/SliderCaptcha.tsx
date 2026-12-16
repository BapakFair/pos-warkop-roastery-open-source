"use client";

import React, { useState, useRef } from "react";
import { CheckCircle2, ChevronsRight, RotateCcw } from "lucide-react";

interface SliderCaptchaProps {
  onVerify: (verified: boolean) => void;
}

export function SliderCaptcha({ onVerify }: SliderCaptchaProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [isVerified, setIsVerified] = useState(false);

  const draggingRef = useRef(false);
  const verifiedRef = useRef(false);
  const progressRef = useRef(0);

  const handleSize = 44;

  const updateFromValue = (nextVal: number) => {
    if (verifiedRef.current) return;
    const clamped = Math.min(Math.max(0, Math.round(nextVal)), 100);
    progressRef.current = clamped;
    setProgress(clamped);

    if (clamped >= 88) {
      verifiedRef.current = true;
      draggingRef.current = false;
      progressRef.current = 100;
      setProgress(100);
      setIsVerified(true);
      onVerify(true);
    }
  };

  const updateFromClientX = (clientX: number) => {
    if (verifiedRef.current || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const usable = Math.max(rect.width - handleSize - 4, 80);
    const offset = clientX - rect.left - handleSize / 2;
    const pct = (Math.min(Math.max(0, offset), usable) / usable) * 100;
    updateFromValue(pct);
  };

  const handleRelease = () => {
    if (verifiedRef.current) return;
    draggingRef.current = false;
    if (progressRef.current < 88) {
      progressRef.current = 0;
      setProgress(0);
      onVerify(false);
    }
  };

  const resetCaptcha = () => {
    verifiedRef.current = false;
    draggingRef.current = false;
    progressRef.current = 0;
    setIsVerified(false);
    setProgress(0);
    onVerify(false);
  };

  return (
    <div className="space-y-1.5 select-none">
      <div className="flex items-center justify-between text-xs font-medium text-[#523222]">
        <span>Verifikasi Keamanan</span>
        {isVerified && (
          <button
            type="button"
            onClick={resetCaptcha}
            className="inline-flex items-center gap-1 text-[#b45309] hover:underline"
          >
            <RotateCcw className="h-3 w-3" />
            Ulangi
          </button>
        )}
      </div>

      <div
        ref={trackRef}
        onTouchStart={(e) => {
          if (verifiedRef.current || e.touches.length === 0) return;
          draggingRef.current = true;
          updateFromClientX(e.touches[0].clientX);
        }}
        onTouchMove={(e) => {
          if (!draggingRef.current || verifiedRef.current || e.touches.length === 0)
            return;
          updateFromClientX(e.touches[0].clientX);
        }}
        onTouchEnd={handleRelease}
        onTouchCancel={handleRelease}
        className={`relative h-12 w-full overflow-hidden rounded-xl border transition-colors ${
          isVerified
            ? "border-emerald-600/40 bg-emerald-50"
            : "border-[#e2d1b5] bg-[#f8f3ea]"
        }`}
      >
        {/* Native HTML5 Range Input Overlay (tanpa e.preventDefault agar iOS & Android tidak memblokir) */}
        {!isVerified && (
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={progress}
            aria-label="Geser ke kanan untuk verifikasi keamanan"
            onChange={(e) => updateFromValue(Number(e.target.value))}
            onInput={(e) =>
              updateFromValue(Number((e.target as HTMLInputElement).value))
            }
            onTouchEnd={handleRelease}
            onTouchCancel={handleRelease}
            onMouseUp={handleRelease}
            onPointerUp={handleRelease}
            onKeyUp={handleRelease}
            className="slider-captcha-range absolute inset-0 z-30 m-0 h-full w-full cursor-grab opacity-0 active:cursor-grabbing"
          />
        )}

        {/* Progress fill */}
        <div
          className={`pointer-events-none absolute inset-y-0 left-0 transition-none ${
            isVerified ? "bg-emerald-500/20" : "bg-[#d97706]/20"
          }`}
          style={{
            width: `calc(${progress}% + ${((100 - progress) / 100) * 22}px)`,
          }}
        />

        {/* Instruction label */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-12 text-center text-xs font-semibold tracking-wide">
          {isVerified ? (
            <span className="flex items-center gap-1.5 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Terverifikasi — Siap Masuk
            </span>
          ) : (
            <span className="text-[#6f4530]">
              Geser ke kanan untuk verifikasi kasir &rarr;
            </span>
          )}
        </div>

        {/* Visual Slider Handle */}
        <div
          style={{
            left: `calc(2px + (100% - ${handleSize + 4}px) * ${progress / 100})`,
          }}
          className={`pointer-events-none absolute top-0.5 flex h-10.5 w-11 items-center justify-center rounded-lg shadow-sm transition-colors ${
            isVerified
              ? "bg-emerald-600 text-white"
              : "bg-[#261710] text-[#fdfbf7]"
          }`}
        >
          {isVerified ? (
            <CheckCircle2 className="h-5 w-5" />
          ) : (
            <ChevronsRight className="h-5 w-5" />
          )}
        </div>
      </div>
    </div>
  );
}
