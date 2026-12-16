"use client";

import React, { useState, useEffect } from "react";
import { formatRupiah, formatDateTime } from "@/lib/utils";
import type { ReceiptData } from "@/app/(app)/pos/actions";
import type { SavedOpenBill } from "@/store/usePosStore";
import { Printer, X, CheckCircle2, ClipboardList, Receipt } from "lucide-react";

interface ThermalReceiptModalProps {
  receipt: ReceiptData | null;
  /** Item yang belum pernah dicetak ke Bar (hasil Auto-Delta Open Bill). Jika undefined = cetak semua item seperti biasa. */
  unprintedBarItems?: ReceiptData["items"];
  onClose: () => void;
}

export function ThermalReceiptModal({
  receipt,
  unprintedBarItems,
  onClose,
}: ThermalReceiptModalProps) {
  const [paperSize, setPaperSize] = useState<"58mm" | "80mm">("58mm");
  const allAlreadyPrintedToBar =
    unprintedBarItems !== undefined && unprintedBarItems.length === 0;
  const barItemsToPrint =
    unprintedBarItems !== undefined && unprintedBarItems.length > 0
      ? unprintedBarItems
      : receipt?.items || [];
  const totalAllQty =
    receipt?.items.reduce((s, i) => s + Number(i.qty || 0), 0) || 0;
  const totalBarQty = barItemsToPrint.reduce(
    (s, i) => s + Number(i.qty || 0),
    0
  );
  const isDeltaBarTicket =
    unprintedBarItems !== undefined &&
    unprintedBarItems.length > 0 &&
    totalBarQty < totalAllQty;

  const [printMode, setPrintMode] = useState<"both" | "customer" | "bar">(
    allAlreadyPrintedToBar ? "customer" : "both"
  );

  useEffect(() => {
    setPrintMode(allAlreadyPrintedToBar ? "customer" : "both");
  }, [receipt?.transaction_id, allAlreadyPrintedToBar]);

  if (!receipt) return null;

  const orderTypeLabel: Record<string, string> = {
    dine_in: "Dine-In (Makan di Tempat)",
    takeaway: "Takeaway (Bawa Pulang)",
    roastery_retail: "Roastery Eceran (Retail)",
    roastery_wholesale: "Roastery Grosir (Wholesale)",
  };

  const handlePrint = (mode: "both" | "customer" | "bar") => {
    setPrintMode(mode);
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const widthClass =
    paperSize === "58mm"
      ? "w-[58mm] max-w-full text-[11px]"
      : "w-[80mm] max-w-full text-xs";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-[#fdfbf7] p-5 shadow-2xl">
        {/* Top Action Controls (Hidden on Print) */}
        <div className="mb-4 flex items-center justify-between border-b border-[#e2d1b5] pb-3 print:hidden">
          <div className="flex items-center gap-2 text-emerald-800">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <span className="text-sm font-extrabold">
              {allAlreadyPrintedToBar
                ? "Transaksi Berhasil (Nota Pelanggan)"
                : isDeltaBarTicket
                  ? `Transaksi Berhasil (+${totalBarQty} Tambahan Bar)`
                  : "Transaksi Berhasil (2x Cetak)"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-[#e2d1b5] bg-white p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setPaperSize("58mm")}
                className={`rounded-md px-2 py-1 ${
                  paperSize === "58mm"
                    ? "bg-[#261710] text-white"
                    : "text-[#6f4530]"
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setPaperSize("80mm")}
                className={`rounded-md px-2 py-1 ${
                  paperSize === "80mm"
                    ? "bg-[#261710] text-white"
                    : "text-[#6f4530]"
                }`}
              >
                80mm
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Printable Thermal Receipt Area (2 Slips: 1. Nota Pelanggan, 2. Product List Bar Produksi) */}
        <div id="thermal-receipt-print-area" className="space-y-4">
          {/* CETAKAN 1: NOTA PELANGGAN */}
          {(printMode === "both" || printMode === "customer") && (
            <div
              className={`mx-auto rounded-xl border border-dashed border-stone-300 bg-white p-4 font-mono text-black shadow-xs ${widthClass}`}
              style={
                printMode === "both"
                  ? { pageBreakAfter: "always", breakAfter: "page" }
                  : undefined
              }
            >
              <div className="mb-1 text-center text-[9px] font-bold tracking-widest uppercase">
                [1/2 • NOTA PELANGGAN]
              </div>
              <div className="text-center">
                <div className="text-base font-extrabold tracking-wider">
                  KOPI RAHAYU
                </div>
                <div className="text-[10px] font-semibold uppercase">
                  Kedai Kopi &amp; Artisanal Roastery
                </div>
                <div className="mt-1 inline-block rounded border border-black px-2 py-0.5 text-[10px] font-bold uppercase">
                  AREA: {receipt.area === "bar" ? "BAR (KEDAI)" : "ROASTERY"}
                </div>
              </div>

              <div className="my-2.5 border-t border-dashed border-black" />

              <div className="space-y-0.5 text-[10px]">
                <div className="flex justify-between">
                  <span>No. Struk:</span>
                  <span className="font-bold">{receipt.invoice_number}</span>
                </div>
                <div className="flex justify-between">
                  <span>Waktu:</span>
                  <span>{formatDateTime(receipt.created_at)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Kasir:</span>
                  <span>{receipt.cashier_name}</span>
                </div>
                <div className="flex justify-between">
                  <span>Pelanggan:</span>
                  <span>{receipt.customer_name}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tipe:</span>
                  <span className="font-bold">
                    {orderTypeLabel[receipt.order_type] || receipt.order_type}
                  </span>
                </div>
              </div>

              <div className="my-2.5 border-t border-dashed border-black" />

              <div className="space-y-2">
                {receipt.items.map((item, idx) => (
                  <div key={idx} className="text-[11px]">
                    <div className="font-bold">{item.item_name}</div>
                    <div className="flex justify-between text-[10px]">
                      <span>
                        {item.qty} x {item.unit_name} @{" "}
                        {formatRupiah(item.unit_price)}
                      </span>
                      <span className="font-bold">
                        {formatRupiah(item.subtotal)}
                      </span>
                    </div>
                    {item.item_notes && (
                      <div className="text-[10px] italic">
                        * {item.item_notes}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="my-2.5 border-t border-dashed border-black" />

              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatRupiah(receipt.subtotal)}</span>
                </div>
                {receipt.discount > 0 && (
                  <div className="flex justify-between">
                    <span>Diskon</span>
                    <span>-{formatRupiah(receipt.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-dashed border-black pt-1 text-xs font-extrabold">
                  <span>TOTAL</span>
                  <span>{formatRupiah(receipt.total_amount)}</span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span>Metode Bayar</span>
                  <span className="font-bold uppercase">
                    {receipt.payment_method}
                  </span>
                </div>
                <div className="flex justify-between text-[10px]">
                  <span>Dibayar</span>
                  <span>{formatRupiah(receipt.amount_paid)}</span>
                </div>
                <div className="flex justify-between text-[10px] font-bold">
                  <span>Kembalian</span>
                  <span>{formatRupiah(receipt.change_amount)}</span>
                </div>
              </div>

              {receipt.notes && (
                <>
                  <div className="my-2 border-t border-dashed border-black" />
                  <div className="text-[10px] italic">
                    Catatan: {receipt.notes}
                  </div>
                </>
              )}

              <div className="my-2.5 border-t border-dashed border-black" />

              <div className="space-y-0.5 text-center text-[10px]">
                <div className="font-bold">Terima Kasih atas Kunjungan Anda</div>
                <div>Seduhan Hangat &amp; Sangrai Terbaik setiap hari</div>
                <div className="text-[9px]">IG: @kopirahayu.id</div>
              </div>
            </div>
          )}

          {/* CETAKAN 2: PRODUCT LIST / TIKET PRODUKSI BAR */}
          {(printMode === "both" || printMode === "bar") && (
            <div
              className={`mx-auto rounded-xl border-2 border-dashed border-amber-500 bg-white p-4 font-mono text-black shadow-xs ${widthClass}`}
            >
              <div className="text-center">
                <div className="text-[9px] font-bold tracking-widest uppercase">
                  {allAlreadyPrintedToBar
                    ? "[REPRINT • TIKET PRODUKSI BAR]"
                    : isDeltaBarTicket
                      ? "[2/2 • TAMBAHAN ORDER BAR]"
                      : "[2/2 • TIKET PRODUKSI BAR]"}
                </div>
                <div className="mt-0.5 text-sm font-extrabold tracking-wider uppercase">
                  {allAlreadyPrintedToBar
                    ? "*** REPRINT ORDER BAR ***"
                    : isDeltaBarTicket
                      ? "*** TAMBAHAN ORDER BAR ***"
                      : "ORDER LIST BAR"}
                </div>
                <div className="text-[10px] font-bold">
                  #{receipt.invoice_number}
                </div>
              </div>

              <div className="my-2 border-t border-dashed border-black" />

              <div className="space-y-0.5 text-[10px]">
                <div className="flex justify-between">
                  <span>Pelanggan:</span>
                  <span className="font-extrabold uppercase">
                    {receipt.customer_name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Tipe:</span>
                  <span className="font-bold uppercase">
                    {receipt.order_type.replace("_", " ")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Waktu:</span>
                  <span>{formatDateTime(receipt.created_at)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Kasir:</span>
                  <span>{receipt.cashier_name}</span>
                </div>
              </div>

              <div className="my-2 border-t-2 border-black" />

              <div className="space-y-2.5">
                {barItemsToPrint.map((item, idx) => (
                  <div key={idx} className="border-b border-dotted border-black pb-1.5 last:border-b-0">
                    <div className="text-xs font-extrabold">
                      [ {item.qty}x ] {item.item_name}
                    </div>
                    <div className="text-[10px] font-semibold">
                      Satuan: {item.unit_name}
                    </div>
                    {item.item_notes && (
                      <div className="mt-0.5 font-bold text-[11px]">
                        &gt;&gt; {item.item_notes}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {receipt.notes && (
                <>
                  <div className="my-2 border-t border-dashed border-black" />
                  <div className="text-[10px] font-bold">
                    CATATAN: {receipt.notes}
                  </div>
                </>
              )}

              <div className="my-2 border-t border-dashed border-black" />
              <div className="text-center text-[10px] font-bold">
                TOTAL ITEM: {totalBarQty} PCS
              </div>
            </div>
          )}
        </div>

        {/* Auto-Delta Info Banner when all items already sent to Bar */}
        {allAlreadyPrintedToBar && (
          <div className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 p-2.5 text-[11px] font-bold text-emerald-900 print:hidden">
            ✓ Semua item di Open Bill ini sudah pernah dicetak ke Bar. Secara
            default hanya <strong>Nota Pelanggan</strong> yang dicetak agar
            tidak terjadi produksi ganda.
          </div>
        )}

        {/* Bottom Print / Done Buttons (Hidden on Print) */}
        <div className="mt-4 space-y-2 print:hidden">
          {allAlreadyPrintedToBar ? (
            <button
              type="button"
              onClick={() => handlePrint("customer")}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-800"
            >
              <Printer className="h-4 w-4 text-emerald-200" />
              <span>Cetak Nota Pelanggan Saja [{paperSize}]</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handlePrint("both")}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#261710] py-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#3a2318]"
            >
              <Printer className="h-4 w-4 text-amber-400" />
              <span>
                {isDeltaBarTicket
                  ? `Cetak 2x (Nota + ${totalBarQty} Tambahan Bar) [${paperSize}]`
                  : `Cetak 2x (Nota Pelanggan + Order Bar) [${paperSize}]`}
              </span>
            </button>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => handlePrint("customer")}
              className="flex items-center justify-center gap-1 rounded-xl border border-[#e2d1b5] bg-white py-2 text-[11px] font-bold text-[#3a2318] hover:bg-[#f8f3ea]"
            >
              <Receipt className="h-3.5 w-3.5" />
              <span>Nota Saja</span>
            </button>
            <button
              type="button"
              onClick={() => handlePrint("bar")}
              className="flex items-center justify-center gap-1 rounded-xl border border-amber-400 bg-amber-50 py-2 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              <span>{allAlreadyPrintedToBar ? "Reprint Bar" : "Order Bar"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#e2d1b5] bg-[#f8f3ea] py-2 text-[11px] font-bold text-[#523222] hover:bg-[#efe5d4]"
            >
              Tutup (Esc)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MODAL CETAK PRODUCT LIST KHUSUS OPEN BILL (AUTO-DELTA + CHECKLIST REPRINT)
// ============================================================================
export function OpenBillProductListModal({
  bill,
  cashierName,
  onMarkPrinted,
  onClose,
}: {
  bill: SavedOpenBill | null;
  cashierName: string;
  onMarkPrinted?: (billId: string, lineIds: string[]) => void;
  onClose: () => void;
}) {
  const [paperSize, setPaperSize] = useState<"58mm" | "80mm">("58mm");
  const [mode, setMode] = useState<"delta" | "manual">("delta");
  const [manualSelectedIds, setManualSelectedIds] = useState<string[]>([]);

  const deltaLines = (bill?.lines || [])
    .map((l) => ({
      ...l,
      printQty: Math.max(0, l.qty - (l.printed_qty || 0)),
    }))
    .filter((l) => l.printQty > 0);

  const hasPreviouslyPrinted = (bill?.lines || []).some(
    (l) => (l.printed_qty || 0) > 0
  );

  useEffect(() => {
    if (!bill) return;
    const unprinted = bill.lines.filter((l) => l.qty - (l.printed_qty || 0) > 0);
    if (unprinted.length > 0) {
      setMode("delta");
      setManualSelectedIds(unprinted.map((l) => l.lineId));
    } else {
      setMode("manual");
      setManualSelectedIds([]);
    }
  }, [bill?.billId]);

  if (!bill) return null;

  const linesToPrint =
    mode === "delta"
      ? deltaLines
      : bill.lines
          .filter((l) => manualSelectedIds.includes(l.lineId))
          .map((l) => ({ ...l, printQty: l.qty }));

  const totalQty = linesToPrint.reduce((s, l) => s + l.printQty, 0);
  const isReprintMode = mode === "manual";
  const ticketTitle = isReprintMode
    ? "*** REPRINT ORDER — OPEN BILL ***"
    : hasPreviouslyPrinted
      ? "*** TAMBAHAN ORDER — OPEN BILL ***"
      : "ORDER LIST — OPEN BILL";

  const handlePrintNow = () => {
    if (linesToPrint.length === 0) return;
    window.print();
    onMarkPrinted?.(
      bill.billId,
      linesToPrint.map((l) => l.lineId)
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-[#fdfbf7] p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#e2d1b5] pb-2.5 print:hidden">
          <div className="flex items-center gap-2 text-amber-900">
            <ClipboardList className="h-5 w-5 text-amber-600" />
            <span className="text-sm font-extrabold">
              Cetak Order Bar (Auto-Delta)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-[#e2d1b5] bg-white p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setPaperSize("58mm")}
                className={`rounded-md px-2 py-1 ${
                  paperSize === "58mm"
                    ? "bg-[#261710] text-white"
                    : "text-[#6f4530]"
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setPaperSize("80mm")}
                className={`rounded-md px-2 py-1 ${
                  paperSize === "80mm"
                    ? "bg-[#261710] text-white"
                    : "text-[#6f4530]"
                }`}
              >
                80mm
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-[#6f4530] hover:bg-[#efe5d4]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Mode Switcher: Auto-Delta vs Checklist Manual Reprint */}
        <div className="mb-3 space-y-2 print:hidden">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#e2d1b5] bg-white p-1 text-[11px] font-extrabold">
            <button
              type="button"
              onClick={() => setMode("delta")}
              className={`rounded-lg py-1.5 transition ${
                mode === "delta"
                  ? "bg-[#261710] text-amber-300"
                  : "text-[#6f4530] hover:bg-[#f8f3ea]"
              }`}
            >
              Tambahan Baru ({deltaLines.reduce((s, l) => s + l.printQty, 0)})
            </button>
            <button
              type="button"
              onClick={() => setMode("manual")}
              className={`rounded-lg py-1.5 transition ${
                mode === "manual"
                  ? "bg-amber-600 text-white"
                  : "text-[#6f4530] hover:bg-[#f8f3ea]"
              }`}
            >
              Pilih / Cetak Ulang Manual
            </button>
          </div>

          {mode === "delta" && deltaLines.length === 0 && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
              ✓ Semua item di Open Bill ini sudah pernah dicetak ke Bar. Tidak
              ada tambahan baru. Gunakan tab{" "}
              <strong>Pilih / Cetak Ulang Manual</strong> jika ingin mencetak
              ulang item tertentu.
            </div>
          )}

          {mode === "manual" && (
            <div className="space-y-1.5 rounded-xl border border-[#e2d1b5] bg-white p-2.5 text-xs">
              <div className="flex items-center justify-between text-[10px] font-extrabold text-[#6f4530] uppercase">
                <span>Centang item yang ingin dicetak ulang:</span>
                <button
                  type="button"
                  onClick={() =>
                    setManualSelectedIds(
                      manualSelectedIds.length === bill.lines.length
                        ? []
                        : bill.lines.map((l) => l.lineId)
                    )
                  }
                  className="text-amber-800 hover:underline"
                >
                  {manualSelectedIds.length === bill.lines.length
                    ? "Batal Semua"
                    : "Pilih Semua"}
                </button>
              </div>
              {bill.lines.map((l) => {
                const checked = manualSelectedIds.includes(l.lineId);
                const printed = l.printed_qty || 0;
                return (
                  <label
                    key={l.lineId}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#efe5d4] px-2.5 py-1.5 hover:bg-[#fdfbf7]"
                  >
                    <span className="flex items-center gap-2 font-bold text-[#1a100c]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setManualSelectedIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== l.lineId)
                              : [...prev, l.lineId]
                          )
                        }
                        className="h-4 w-4 accent-[#d97706]"
                      />
                      <span>
                        {l.qty}x {l.item.name} ({l.unit_name})
                      </span>
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                        printed >= l.qty
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {printed >= l.qty
                        ? `✓ Terkirim (${printed}/${l.qty})`
                        : `Baru +${l.qty - printed}`}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {linesToPrint.length > 0 && (
          <div
            id="thermal-receipt-print-area"
            className={`mx-auto rounded-xl border-2 border-dashed border-amber-500 bg-white p-4 font-mono text-black shadow-xs ${
              paperSize === "58mm"
                ? "w-[58mm] max-w-full text-[11px]"
                : "w-[80mm] max-w-full text-xs"
            }`}
          >
            <div className="text-center">
              <div className="text-sm font-extrabold tracking-wider uppercase">
                {ticketTitle}
              </div>
              <div className="text-[10px] font-bold">
                KOPI RAHAYU ({bill.area.toUpperCase()})
              </div>
              <div className="mt-1 inline-block rounded border border-black px-2 py-0.5 text-[10px] font-extrabold uppercase">
                BELUM LUNAS / OPEN BILL
              </div>
            </div>

            <div className="my-2 border-t border-dashed border-black" />

            <div className="space-y-0.5 text-[10px]">
              <div className="flex justify-between">
                <span>Meja/Bill:</span>
                <span className="font-extrabold">{bill.billLabel}</span>
              </div>
              <div className="flex justify-between">
                <span>Tipe:</span>
                <span className="font-bold uppercase">
                  {bill.orderType.replace("_", " ")}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Waktu:</span>
                <span>{formatDateTime(bill.savedAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Kasir:</span>
                <span>{cashierName}</span>
              </div>
            </div>

            <div className="my-2 border-t-2 border-black" />

            <div className="space-y-2.5">
              {linesToPrint.map((line) => (
                <div
                  key={line.lineId}
                  className="border-b border-dotted border-black pb-1.5 last:border-b-0"
                >
                  <div className="text-xs font-extrabold">
                    [ {line.printQty}x ] {line.item.name}
                  </div>
                  <div className="text-[10px]">Satuan: {line.unit_name}</div>
                  {line.addons && line.addons.length > 0 && (
                    <div className="mt-0.5 text-[11px] font-bold">
                      + Add-On: {line.addons.map((a) => a.name).join(", ")}
                    </div>
                  )}
                  {line.item_notes && (
                    <div className="text-[11px] font-bold italic">
                      &gt;&gt; {line.item_notes}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="my-2 border-t border-dashed border-black" />
            <div className="text-center text-[10px] font-extrabold">
              TOTAL PRODUKSI: {totalQty} ITEM
            </div>
          </div>
        )}

        <div className="mt-4 flex gap-2 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-[#e2d1b5] bg-white py-2.5 text-xs font-bold text-[#523222]"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={linesToPrint.length === 0}
            onClick={handlePrintNow}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#261710] py-2.5 text-xs font-extrabold text-white disabled:opacity-40"
          >
            <Printer className="h-4 w-4 text-amber-400" />
            <span>
              {isReprintMode
                ? `Cetak Ulang (${totalQty} Item)`
                : `Cetak Order Baru (${totalQty} Item)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
