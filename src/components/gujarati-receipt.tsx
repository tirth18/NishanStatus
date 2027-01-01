"use client";

import * as React from "react";
import type { ReceiptViewDTO, SocietySettingsDTO } from "@/lib/types";
import { BLOCK_META } from "@/lib/constants";
import { formatDateDDMMYYYY } from "@/lib/format";
import {
  formatDualMeterReadingLine,
  formatDualMeterUnitsLine,
} from "@/lib/billing";

interface GujaratiReceiptProps {
  receipt: ReceiptViewDTO;
  settings: SocietySettingsDTO;
  compact?: boolean;
  quad?: boolean;
  id?: string;
}

function rupeesCell(value: number, showZero = false): string {
  if (!value && !showZero) return "";
  return String(Math.round(value));
}

function paiseCell(value: number, showZero = false): string {
  if (!value && !showZero) return "";
  return "00";
}

export function GujaratiReceipt({
  receipt,
  settings,
  compact = false,
  quad = false,
  id,
}: GujaratiReceiptProps) {
  const blockMeta = BLOCK_META[receipt.block];
  const isShop = !receipt.hasWaterMeter;

  const paymentSummary =
    receipt.payments.length > 0
      ? receipt.payments
          .map((p) => {
            if (p.mode === "CHEQUE") {
              return `ચેક નં ${p.chequeNo ?? ""} (₹${p.amount})`;
            }
            if (p.mode === "UPI") {
              return `UPI${p.referenceNo ? ` (${p.referenceNo})` : ""} ₹${p.amount}`;
            }
            return `રોકડા ₹${p.amount}`;
          })
          .join(", ")
      : "";

  const bankName = receipt.payments.find((p) => p.bankName)?.bankName ?? "";
  const branchName = receipt.payments.find((p) => p.branchName)?.branchName ?? "";

  const curReadingText = isShop
    ? ""
    : formatDualMeterReadingLine(
        receipt.meters.map((m) => ({
          meterLabel: m.meterLabel,
          value: m.currentReading,
        }))
      );
  const prevReadingText = isShop
    ? ""
    : formatDualMeterReadingLine(
        receipt.meters.map((m) => ({
          meterLabel: m.meterLabel,
          value: m.previousReading,
        }))
      );
  const unitsUsedText = isShop
    ? ""
    : formatDualMeterUnitsLine(receipt.meters.map((m) => m.unitsUsed));

  const rows: Array<{ label: string; rs: string; ps: string }> = [
    {
      label: "શેર ફાળો",
      rs: rupeesCell(receipt.shareContribution),
      ps: paiseCell(receipt.shareContribution),
    },
    {
      label: "ટ્રાન્સફર ફી",
      rs: rupeesCell(receipt.transferFee),
      ps: paiseCell(receipt.transferFee),
    },
    {
      label: `મેઇન્ટેનન્સ ફંડ ${receipt.monthLabelGu}`,
      rs: rupeesCell(receipt.maintenanceAmount, true),
      ps: paiseCell(receipt.maintenanceAmount, true),
    },
    {
      label: "પાણીનો ચાર્જ",
      rs: isShop ? "" : rupeesCell(receipt.waterAmount, true),
      ps: isShop ? "" : paiseCell(receipt.waterAmount, true),
    },
    {
      label: "મીટર સર્વિસ ચાર્જ",
      rs: rupeesCell(receipt.meterServiceCharge),
      ps: paiseCell(receipt.meterServiceCharge),
    },
    {
      label: "પેનલ્ટી",
      rs: rupeesCell(receipt.penalty),
      ps: paiseCell(receipt.penalty),
    },
    {
      label: "શેર ટ્રાન્સફર ફી",
      rs: rupeesCell(receipt.shareTransferFee),
      ps: paiseCell(receipt.shareTransferFee),
    },
    {
      label: "અન્ય",
      rs: rupeesCell(receipt.otherCharge),
      ps: paiseCell(receipt.otherCharge),
    },
    {
      label: "હાલનું વાંચન",
      rs: curReadingText,
      ps: "",
    },
    {
      label: "અગાઉનું વાંચન",
      rs: prevReadingText,
      ps: "",
    },
    {
      label: "વપરાયેલ યુનિટ",
      rs: unitsUsedText,
      ps: "",
    },
  ];

  // Dedicated VERTICAL (portrait ~0.69 aspect ratio) layout for 4 receipts per A4 page.
  // Matches one A4 quarter-slot (99mm x 142.5mm) almost 1:1 so fonts print HUGE and crisp!
  if (quad) {
    return (
      <div
        id={id}
        className="receipt-sheet relative mx-auto flex flex-col justify-between border-[2px] border-black bg-white p-3 text-black print-avoid-break"
        style={{ width: "380px", minHeight: "548px", maxWidth: "100%" }}
      >
        {!receipt.isApproved && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <span className="-rotate-[32deg] select-none whitespace-nowrap text-3xl font-extrabold tracking-widest text-red-500/20">
              DRAFT - NOT APPROVED
            </span>
          </div>
        )}

        <div>
          {/* Society Header */}
          <div className="border-b-[2px] border-black pb-2 text-center">
            <h2 className="text-[15.5px] font-bold leading-snug tracking-tight">
              {settings.societyNameGu}
            </h2>
            <p className="mt-0.5 text-[10.5px] font-medium leading-snug">
              {settings.addressGu}
            </p>
            <p className="mt-0.5 text-[10px] font-semibold leading-snug">
              {settings.regNoGu}
            </p>
          </div>

          {/* Stacked Vertical Meta Fields (Full-width owner name + clean underline offset for html2canvas) */}
          <div className="mt-2 space-y-1.5 border-b-[1.5px] border-black pb-2.5 text-[11px]">
            <div className="flex items-end justify-between gap-2">
              <div className="flex flex-1 items-end gap-1.5">
                <span className="shrink-0 pb-[5px] font-bold leading-snug">પહોંચ નં.</span>
                <span className="flex-1 border-b border-dotted border-black px-1 pb-[5px] font-mono text-[10.5px] font-bold leading-snug">
                  {receipt.receiptNo}
                </span>
              </div>
              <div className="flex shrink-0 items-end gap-1">
                <span className="shrink-0 pb-[5px] font-bold leading-snug">તા.</span>
                <span className="border-b border-dotted border-black px-1 pb-[5px] font-semibold leading-snug">
                  {formatDateDDMMYYYY(receipt.receiptDate)}
                </span>
              </div>
            </div>

            {/* Full-width owner name row so long Gujarati/shop names never clip */}
            <div className="flex items-end gap-1.5">
              <span className="shrink-0 pb-[6px] font-bold leading-snug">સભ્યશ્રી</span>
              <span className="flex-1 border-b border-dotted border-black px-1 pb-[6px] text-[11.5px] font-bold leading-[1.45]">
                {receipt.ownerName}
              </span>
            </div>

            <div className="flex items-end justify-between gap-2">
              <div className="flex shrink-0 items-end gap-1.5">
                <span className="shrink-0 pb-[5px] font-bold leading-snug">{blockMeta.unitLabelGu}</span>
                <span className="min-w-[60px] border-b border-dotted border-black px-1.5 pb-[5px] text-center text-[12px] font-extrabold leading-snug whitespace-nowrap">
                  {isShop
                    ? receipt.unitNumber
                    : `${blockMeta.shortCode}-${receipt.unitNumber}`}
                </span>
              </div>
              <div className="flex flex-1 items-end justify-end gap-1.5">
                <span className="shrink-0 pb-[5px] font-bold leading-snug">આપના તરફથી</span>
                <span className="min-w-[74px] border-b border-dotted border-black px-1 pb-[5px] text-center text-[12px] font-extrabold leading-snug">
                  ₹{receipt.totalAmount}.00
                </span>
              </div>
            </div>

            <div className="flex items-end gap-1.5">
              <span className="shrink-0 pb-[5px] font-bold leading-snug">રોકડા/ચેક</span>
              <span className="flex-1 border-b border-dotted border-black px-1 pb-[5px] text-[10px] leading-[1.4]">
                {paymentSummary || "\u00A0"}
              </span>
            </div>

            <div className="flex items-end gap-1.5">
              <span className="shrink-0 pb-[5px] font-bold leading-snug">બેંક</span>
              <span className="flex-1 border-b border-dotted border-black px-1 pb-[5px] leading-[1.4]">
                {bankName || "\u00A0"}
              </span>
              <span className="shrink-0 pb-[5px] font-bold leading-snug">શાખા</span>
              <span className="w-[76px] border-b border-dotted border-black px-1 pb-[5px] leading-[1.4]">
                {branchName || "\u00A0"}
              </span>
            </div>
          </div>

          {/* Particulars Table (Tall & Legible) */}
          <table className="mt-2 w-full border-collapse border-[1.5px] border-black">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black px-2 py-[5px] text-center text-[11.5px] font-bold">
                  વિગત
                </th>
                <th className="w-[88px] border border-black px-1.5 py-[5px] text-center text-[11.5px] font-bold">
                  રુ
                </th>
                <th className="w-[40px] border border-black px-1 py-[5px] text-center text-[11px] font-bold">
                  પૈસા
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="border border-black px-2 py-[5px] text-[11.5px] font-medium">
                    {r.label}
                  </td>
                  <td
                    className={`border border-black px-1.5 py-[5px] text-right font-semibold tabular-nums ${
                      r.rs.includes("/") || r.rs.includes("+")
                        ? "text-[9.5px]"
                        : "text-[12px]"
                    }`}
                  >
                    {r.rs}
                  </td>
                  <td className="border border-black px-1 py-[5px] text-center text-[11px]">
                    {r.ps}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-bold">
                <td className="border border-black px-2 py-[6px] text-right text-[12.5px] font-extrabold">
                  કુલ
                </td>
                <td className="border border-black px-1.5 py-[6px] text-right text-[13.5px] font-extrabold tabular-nums">
                  ₹{receipt.totalAmount}
                </td>
                <td className="border border-black px-1 py-[6px] text-center text-[11.5px] font-bold">
                  00
                </td>
              </tr>
            </tbody>
          </table>

          {receipt.remarks && (
            <p className="mt-1.5 text-[10px] italic text-slate-900">
              નોંધ: {receipt.remarks}
            </p>
          )}
        </div>

        {/* Bottom Signatures & Footer */}
        <div className="mt-auto pt-4">
          <div className="flex items-end justify-between gap-2 text-[10.5px]">
            <div className="text-center">
              <div className="border-t border-black px-2 pt-1 font-bold">
                નાણાં આપનારની સહી
              </div>
            </div>
            <div className="text-center">
              <p className="font-bold">{settings.signatoryTitleGu}</p>
              <p className="max-w-[165px] text-[9px] leading-tight">
                {settings.societyNameGu}.
              </p>
            </div>
          </div>

          <div className="mt-2 border-t-[1.5px] border-black pt-1.5 text-center text-[9.5px] font-semibold">
            {settings.footerNoteGu}
          </div>
        </div>
      </div>
    );
  }

  // Standard Full (1 / Page) and Half-page Compact (2 / Page) layouts
  const cellPad = compact
    ? "px-2 py-0.5 text-[11px]"
    : "px-2.5 py-1 text-[13px]";

  return (
    <div
      id={id}
      className={`receipt-sheet relative mx-auto w-full border-[2px] border-black bg-white text-black print-avoid-break ${
        compact ? "p-3" : "p-5"
      }`}
      style={{ maxWidth: compact ? "100%" : "760px" }}
    >
      {/* Draft Watermark if not approved */}
      {!receipt.isApproved && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
        >
          <span className="-rotate-[24deg] select-none whitespace-nowrap text-4xl font-extrabold tracking-widest text-red-500/20 md:text-5xl">
            DRAFT - NOT APPROVED
          </span>
        </div>
      )}

      {/* Header */}
      <div
        className={`border-b-[2px] border-black text-center ${
          compact ? "pb-1.5" : "pb-2.5"
        }`}
      >
        <h2
          className={`font-bold leading-snug tracking-tight ${
            compact ? "text-[16px]" : "text-[22px]"
          }`}
        >
          {settings.societyNameGu}
        </h2>
        <p
          className={`mt-0.5 leading-snug ${
            compact ? "text-[11px]" : "text-[13px]"
          }`}
        >
          {settings.addressGu}
        </p>
        <p
          className={`mt-0.5 font-medium leading-snug ${
            compact ? "text-[10.5px]" : "text-[12.5px]"
          }`}
        >
          {settings.regNoGu}
        </p>
      </div>

      {/* Top Meta Grid */}
      <div
        className={`mt-2 space-y-1.5 border-b border-black ${
          compact ? "pb-2 text-[11px]" : "pb-3 text-[13px]"
        }`}
      >
        <div className="flex items-baseline justify-between gap-4">
          <div className="flex flex-1 items-baseline gap-2">
            <span className="shrink-0 font-semibold">પહોંચ નં.</span>
            <span className="min-w-[120px] flex-1 border-b border-dotted border-black px-1 font-mono text-[12px] font-bold">
              {receipt.receiptNo}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="shrink-0 font-semibold">તા</span>
            <span className="min-w-[100px] border-b border-dotted border-black px-1 text-center font-medium">
              {formatDateDDMMYYYY(receipt.receiptDate)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div className="flex min-w-[200px] flex-1 items-baseline gap-2">
            <span className="shrink-0 font-semibold">સભ્યશ્રી</span>
            <span className="flex-1 border-b border-dotted border-black px-1 font-semibold">
              {receipt.ownerName}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="shrink-0 font-semibold">{blockMeta.unitLabelGu}</span>
            <span className="min-w-[80px] border-b border-dotted border-black px-1 text-center font-bold">
              {isShop
                ? receipt.unitNumber
                : `${blockMeta.shortCode}-${receipt.unitNumber}`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div className="flex items-baseline gap-2">
            <span className="shrink-0 font-semibold">આપના તરફથી</span>
            <span className="min-w-[110px] border-b border-dotted border-black px-1 font-bold">
              ₹{receipt.totalAmount}.00
            </span>
          </div>
          <div className="flex min-w-[180px] flex-1 items-baseline gap-2">
            <span className="shrink-0 font-semibold">રોકડા / ચેક નં.</span>
            <span className="flex-1 border-b border-dotted border-black px-1 text-[12px]">
              {paymentSummary || " "}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline gap-2">
          <span className="shrink-0 font-semibold">બેંકનું નામ.</span>
          <span className="min-w-[110px] flex-1 border-b border-dotted border-black px-1">
            {bankName || " "}
          </span>
          <span className="shrink-0 font-semibold">શાખા</span>
          <span className="min-w-[90px] flex-1 border-b border-dotted border-black px-1">
            {branchName || " "}
          </span>
          <span className="shrink-0">થી મળ્યા છે તે નીચે મુજબ જમા કર્યા છે.</span>
        </div>
      </div>

      {/* Particulars Table */}
      <table className="mt-2 w-full border-collapse border border-black">
        <thead>
          <tr className="bg-slate-100">
            <th className={`border border-black text-center font-bold ${cellPad}`}>
              વિગત
            </th>
            <th
              className={`w-[160px] border border-black text-center font-bold ${cellPad}`}
            >
              રુ
            </th>
            <th
              className={`w-[60px] border border-black text-center font-bold ${cellPad}`}
            >
              પૈસા
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td className={`border border-black ${cellPad}`}>{r.label}</td>
              <td
                className={`border border-black text-right font-medium ${cellPad} ${
                  r.rs.includes("/") || r.rs.includes("+") ? "text-[11px]" : ""
                }`}
              >
                {r.rs}
              </td>
              <td className={`border border-black text-center ${cellPad}`}>
                {r.ps}
              </td>
            </tr>
          ))}
          <tr className="bg-slate-50 font-bold">
            <td className={`border border-black text-right ${cellPad}`}>કુલ</td>
            <td className={`border border-black text-right text-[14px] ${cellPad}`}>
              ₹{receipt.totalAmount}
            </td>
            <td className={`border border-black text-center ${cellPad}`}>00</td>
          </tr>
        </tbody>
      </table>

      {receipt.remarks && (
        <p
          className={`mt-1.5 italic text-slate-800 ${
            compact ? "text-[10px]" : "text-[11.5px]"
          }`}
        >
          નોંધ: {receipt.remarks}
        </p>
      )}

      {/* Signatures */}
      <div
        className={`flex items-end justify-between gap-4 ${
          compact ? "mt-5 text-[11px]" : "mt-8 text-[13px]"
        }`}
      >
        <div className="text-center">
          <div className="border-t border-black px-4 pt-1 font-semibold">
            નાણાં આપનારની સહી
          </div>
        </div>
        <div className="text-center">
          <p className="font-bold">{settings.signatoryTitleGu}</p>
          <p className={compact ? "text-[10px]" : "text-[11.5px]"}>
            {settings.societyNameGu}.
          </p>
        </div>
      </div>

      {/* Footer Note */}
      <div
        className={`mt-2 border-t border-black pt-1.5 text-center font-medium ${
          compact ? "text-[10px]" : "text-[11.5px]"
        }`}
      >
        {settings.footerNoteGu}
      </div>
    </div>
  );
}
