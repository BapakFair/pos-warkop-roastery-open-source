import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function formatNumber(amount: number): string {
  return new Intl.NumberFormat("id-ID").format(amount || 0);
}

export function formatDateTime(dateStr: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}

export interface VoidMetaInfo {
  isVoided: boolean;
  reason: string;
  voidedBy: string;
  voidedAt: string;
  originalNotes: string;
}

const VOID_PREFIX = "[VOID]";

export function encodeVoidTransactionNotes(
  existingNotes: string | null | undefined,
  meta: {
    reason: string;
    voidedBy: string;
    voidedAt?: string;
  }
): string {
  const parsed = parseVoidTransactionNotes(existingNotes);
  const cleanOriginal = parsed.originalNotes;
  const payload = JSON.stringify({
    reason: meta.reason.trim(),
    voidedBy: meta.voidedBy.trim(),
    voidedAt: meta.voidedAt || new Date().toISOString(),
  });
  return cleanOriginal
    ? `${VOID_PREFIX}${payload} || ${cleanOriginal}`
    : `${VOID_PREFIX}${payload}`;
}

export function parseVoidTransactionNotes(
  notes: string | null | undefined
): VoidMetaInfo {
  const raw = (notes || "").trim();
  if (!raw.startsWith(VOID_PREFIX)) {
    return {
      isVoided: false,
      reason: "",
      voidedBy: "",
      voidedAt: "",
      originalNotes: raw,
    };
  }

  const afterPrefix = raw.slice(VOID_PREFIX.length);
  const splitIdx = afterPrefix.indexOf(" || ");
  const jsonPart =
    splitIdx >= 0 ? afterPrefix.slice(0, splitIdx) : afterPrefix;
  const originalNotes =
    splitIdx >= 0 ? afterPrefix.slice(splitIdx + 4).trim() : "";

  try {
    const obj = JSON.parse(jsonPart) as {
      reason?: string;
      voidedBy?: string;
      voidedAt?: string;
    };
    return {
      isVoided: true,
      reason: obj.reason || "Salah input pesanan",
      voidedBy: obj.voidedBy || "Kasir/Admin",
      voidedAt: obj.voidedAt || "",
      originalNotes,
    };
  } catch {
    return {
      isVoided: true,
      reason: afterPrefix,
      voidedBy: "Staff",
      voidedAt: "",
      originalNotes: "",
    };
  }
}

export function isTransactionVoided(notes: string | null | undefined): boolean {
  return Boolean(notes && notes.trim().startsWith(VOID_PREFIX));
}
