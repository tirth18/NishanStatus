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

  const bankName =
    receipt.payments.find((p) => p.bankName)?.bankName ?? "";
  const branchName =
    receipt.payments.find((p) => p.branchName)?.branchName ?? "";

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

  const cellPad = quad
    ? "px-1.5 py-[2px] text-[10px]"
    : compact
    ? "px-2 py-0.5 text-[11px]"
    : "px-2.5 py-1 text-[13px]";

  const rows: Array<{ label: string; rs: string; ps: string; bold?: boolean }> = [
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

  return (
    <div
      id={id}
      className={`receipt-sheet relative mx-auto w-full border-[2px] border-black bg-white text-black print-avoid-break ${
        quad ? "p-2.5" : compact ? "p-3" : "p-5"
      }`}
      style={{ maxWidth: compact || quad ? "100%" : "760px" }}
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
          quad ? "pb-1" : compact ? "pb-1.5" : "pb-2.5"
        }`}
      >
        <h2
          className={`font-bold leading-snug tracking-tight ${
            quad ? "text-[13px]" : compact ? "text-[16px]" : "text-[22px]"
          }`}
        >
          {settings.societyNameGu}
        </h2>
        <p
          className={`mt-0.5 leading-snug ${
            quad ? "text-[9.5px]" : compact ? "text-[11px]" : "text-[13px]"
          }`}
        >
          {settings.addressGu}
        </p>
        <p
          className={`mt-0.5 font-medium leading-snug ${
            quad ? "text-[9px]" : compact ? "text-[10.5px]" : "text-[12.5px]"
          }`}
        >
          {settings.regNoGu}
        </p>
      </div>

      {/* Top Meta Grid */}
      <div
        className={`border-b border-black ${
          quad
            ? "mt-1.5 space-y-1 pb-1.5 text-[9.5px]"
            : compact
            ? "mt-2 space-y-1.5 pb-2 text-[11px]"
            : "mt-2 space-y-1.5 pb-3 text-[13px]"
        }`}
      >
        <div className={`flex items-baseline justify-between ${quad ? "gap-2" : "gap-4"}`}>
          <div className="flex flex-1 items-baseline gap-1.5">
            <span className="shrink-0 font-semibold">પહોંચ નં.</span>
            <span
              className={`${
                quad ? "min-w-[60px] text-[9.5px]" : "min-w-[120px] text-[12px]"
              } flex-1 border-b border-dotted border-black px-1 font-mono font-bold`}
            >
              {receipt.receiptNo}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="shrink-0 font-semibold">તા</span>
            <span
              className={`${
                quad ? "min-w-[58px]" : "min-w-[100px]"
              } border-b border-dotted border-black px-1 text-center font-medium`}
            >
              {formatDateDDMMYYYY(receipt.receiptDate)}
            </span>
          </div>
        </div>

        <div className={`flex flex-wrap items-baseline justify-between ${quad ? "gap-2" : "gap-4"}`}>
          <div className={`flex ${quad ? "min-w-[120px]" : "min-w-[200px]"} flex-1 items-baseline gap-1.5`}>
            <span className="shrink-0 font-semibold">સભ્યશ્રી</span>
            <span className="flex-1 border-b border-dotted border-black px-1 font-semibold">
              {receipt.ownerName}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="shrink-0 font-semibold">{blockMeta.unitLabelGu}</span>
            <span
              className={`${
                quad ? "min-w-[44px]" : "min-w-[80px]"
              } border-b border-dotted border-black px-1 text-center font-bold`}
            >
              {isShop
                ? receipt.unitNumber
                : `${blockMeta.shortCode}-${receipt.unitNumber}`}
            </span>
          </div>
        </div>

        <div className={`flex flex-wrap items-baseline justify-between ${quad ? "gap-2" : "gap-4"}`}>
          <div className="flex items-baseline gap-1.5">
            <span className="shrink-0 font-semibold">આપના તરફથી</span>
            <span
              className={`${
                quad ? "min-w-[58px]" : "min-w-[110px]"
              } border-b border-dotted border-black px-1 font-bold`}
            >
              ₹{receipt.totalAmount}.00
            </span>
          </div>
          <div className={`flex ${quad ? "min-w-[100px]" : "min-w-[180px]"} flex-1 items-baseline gap-1.5`}>
            <span className="shrink-0 font-semibold">રોકડા / ચેક નં.</span>
            <span className={`flex-1 border-b border-dotted border-black px-1 ${quad ? "text-[9px]" : "text-[12px]"}`}>
              {paymentSummary || " "}
            </span>
          </div>
        </div>

        <div className={`flex flex-wrap items-baseline ${quad ? "gap-1.5" : "gap-2"}`}>
          <span className="shrink-0 font-semibold">બેંકનું નામ.</span>
          <span className={`${quad ? "min-w-[55px]" : "min-w-[110px]"} flex-1 border-b border-dotted border-black px-1`}>
            {bankName || " "}
          </span>
          <span className="shrink-0 font-semibold">શાખા</span>
          <span className={`${quad ? "min-w-[45px]" : "min-w-[90px]"} flex-1 border-b border-dotted border-black px-1`}>
            {branchName || " "}
          </span>
          <span className="shrink-0">થી મળ્યા છે તે નીચે મુજબ જમા કર્યા છે.</span>
        </div>
      </div>

      {/* Particulars Table */}
      <table className={`${quad ? "mt-1.5" : "mt-2"} w-full border-collapse border border-black`}>
        <thead>
          <tr className="bg-slate-100">
            <th className={`border border-black text-center font-bold ${cellPad}`}>
              વિગત
            </th>
            <th
              className={`${quad ? "w-[88px]" : "w-[160px]"} border border-black text-center font-bold ${cellPad}`}
            >
              રુ
            </th>
            <th
              className={`${quad ? "w-[40px]" : "w-[60px]"} border border-black text-center font-bold ${cellPad}`}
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
        <p className={`mt-1.5 italic text-slate-800 ${compact ? "text-[10px]" : "text-[11.5px]"}`}>
          નોંધ: {receipt.remarks}
        </p>
      )}

      {/* Signatures */}
      <div
        className={`flex items-end justify-between gap-3 ${
          quad ? "mt-3 text-[9.5px]" : compact ? "mt-5 text-[11px]" : "mt-8 text-[13px]"
        }`}
      >
        <div className="text-center">
          <div className="border-t border-black px-3 pt-1 font-semibold">
            નાણાં આપનારની સહી
          </div>
        </div>
        <div className="text-center">
          <p className="font-bold">{settings.signatoryTitleGu}</p>
          <p className={quad ? "text-[8.5px]" : compact ? "text-[10px]" : "text-[11.5px]"}>
            {settings.societyNameGu}.
          </p>
        </div>
      </div>

      {/* Footer Note */}
      <div
        className={`border-t border-black pt-1 text-center font-medium ${
          quad ? "mt-1.5 text-[8.5px]" : compact ? "mt-2 pt-1.5 text-[10px]" : "mt-2 pt-1.5 text-[11.5px]"
        }`}
      >
        {settings.footerNoteGu}
      </div>
    </div>
  );
}
