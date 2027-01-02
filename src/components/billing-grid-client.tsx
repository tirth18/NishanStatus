"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ApprovalStatus, BillingGridRowDTO, BlockType } from "@/lib/types";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileUp,
  Loader2,
  Lock,
  Printer,
  RotateCcw,
  Wallet,
} from "lucide-react";
import { downloadCycleCsv, downloadCycleExcel } from "@/lib/csv-export";
import { useBillingStore } from "./billing-store-provider";
import { CycleSelector } from "./cycle-selector";
import { PdfReadingUploadModal } from "./pdf-reading-upload-modal";
import {
  APPROVAL_STATUS_META,
  BILL_STATUS_META,
  BLOCK_META,
  BLOCK_ORDER,
} from "@/lib/constants";
import {
  calculateMonthlyBill,
  sumOtherFees,
} from "@/lib/billing";
import { formatDateDDMMYYYY, formatINR } from "@/lib/format";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Modal } from "./ui/dialog";

interface BillingGridClientProps {
  cycle: {
    id: string;
    year: number;
    month: number;
    label: string;
    monthCodeGu: string;
    billingDate: string;
    waterRate: number;
  };
  block: BlockType;
  approval: {
    status: ApprovalStatus;
    approvedAt: string | null;
    approvedBy: string | null;
    notes: string | null;
  };
  initialRows: BillingGridRowDTO[];
  initialEditMode?: boolean;
}

type SaveState = "idle" | "saving" | "saved" | "error";

export function BillingGridClient({
  cycle,
  block,
  approval,
  initialRows,
  initialEditMode = false,
}: BillingGridClientProps) {
  const router = useRouter();
  const { db, updateBill } = useBillingStore();
  const [rows, setRows] = React.useState<BillingGridRowDTO[]>(initialRows);
  const [editMode, setEditMode] = React.useState(initialEditMode);
  const [saveStates, setSaveStates] = React.useState<Record<string, SaveState>>({});
  const [saveErrors, setSaveErrors] = React.useState<Record<string, string>>({});
  const [editingPrevIds, setEditingPrevIds] = React.useState<Set<string>>(new Set());
  const [feesModalBillId, setFeesModalBillId] = React.useState<string | null>(null);
  const [paymentModalBillId, setPaymentModalBillId] = React.useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [pdfModalOpen, setPdfModalOpen] = React.useState(false);
  const [pdfBanner, setPdfBanner] = React.useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = React.useState(false);

  const readingInputRefs = React.useRef<Array<HTMLInputElement | null>>([]);
  const rowsRef = React.useRef<BillingGridRowDTO[]>(initialRows);

  const isApproved = approval.status === "APPROVED";
  const isLocked = isApproved && !editMode;
  const meta = BLOCK_META[block];
  const isShop = !meta.hasWaterMeter;

  React.useEffect(() => {
    rowsRef.current = initialRows;
    setRows(initialRows);
  }, [initialRows]);

  React.useEffect(() => {
    setSaveStates({});
    setSaveErrors({});
    setPdfBanner(null);
    setEditMode(initialEditMode);
  }, [block, cycle.id, initialEditMode]);

  // Flatten meter ref indexing for Enter / ArrowDown navigation
  const meterFocusIndexMap = React.useMemo(() => {
    const map = new Map<string, number>();
    let idx = 0;
    for (const r of rows) {
      for (const m of r.readings) {
        map.set(m.readingId, idx++);
      }
    }
    return map;
  }, [rows]);

  function saveRowNow(updatedRow: BillingGridRowDTO) {
    if (isLocked) return;
    const billId = updatedRow.billId;
    const res = updateBill(billId, {
      maintenanceAmount: updatedRow.maintenanceAmount,
      shareContribution: updatedRow.shareContribution,
      transferFee: updatedRow.transferFee,
      meterServiceCharge: updatedRow.meterServiceCharge,
      penalty: updatedRow.penalty,
      shareTransferFee: updatedRow.shareTransferFee,
      otherCharge: updatedRow.otherCharge,
      remarks: updatedRow.remarks,
      reviewFlag: updatedRow.reviewFlag,
      readings: updatedRow.readings.map((m) => ({
        readingId: m.readingId,
        previousReading: m.previousReading,
        currentReading: m.currentReading,
        isMeterReset: m.isMeterReset,
      })),
      payments: updatedRow.payments.map((p) => ({
        mode: p.mode,
        amount: p.amount,
        chequeNo: p.chequeNo,
        bankName: p.bankName,
        branchName: p.branchName,
        referenceNo: p.referenceNo,
        paidDate: p.paidDate,
      })),
    });
    if (!res.ok) {
      setSaveStates((s) => ({ ...s, [billId]: "error" }));
      setSaveErrors((e) => ({
        ...e,
        [billId]: res.error ?? "Failed to save row.",
      }));
      return;
    }
    setSaveErrors((e) => {
      if (!(billId in e)) return e;
      const copy = { ...e };
      delete copy[billId];
      return copy;
    });
    setSaveStates((s) => ({ ...s, [billId]: "saved" }));
  }

  function applyRowUpdate(
    billId: string,
    updater: (row: BillingGridRowDTO) => BillingGridRowDTO
  ) {
    let savedRow: BillingGridRowDTO | null = null;
    const nextRows = rowsRef.current.map((row) => {
      if (row.billId !== billId) return row;
      const draft = updater(row);
      const calc = calculateMonthlyBill({
        hasWaterMeter: draft.hasWaterMeter,
        meters: draft.readings.map((m) => ({
          previousReading: m.previousReading,
          currentReading: m.currentReading,
          isMeterReset: m.isMeterReset,
          rate: m.rate,
          priorMonthUnits: m.priorMonthUnits,
        })),
        fees: draft,
        payments: draft.payments.map((p) => ({ mode: p.mode, amount: p.amount })),
        isApproved,
      });

      const nextRow: BillingGridRowDTO = {
        ...draft,
        totalWaterUnits: calc.totalWaterUnits,
        waterAmount: calc.waterAmount,
        totalAmount: calc.totalAmount,
        status: calc.status,
        readings: draft.readings.map((m, idx) => ({
          ...m,
          unitsUsed: calc.meterResults[idx]?.unitsUsed ?? null,
          amount: calc.meterResults[idx]?.amount ?? 0,
        })),
      };
      savedRow = nextRow;
      return nextRow;
    });

    rowsRef.current = nextRows;
    setRows(nextRows);

    if (savedRow) {
      // Truly synchronous save to dbRef + localStorage (survives immediate navigation & refresh!)
      saveRowNow(savedRow);
    }
  }

  function handleReadingKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    focusIdx: number
  ) {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      const next = readingInputRefs.current[focusIdx + 1];
      if (next) {
        next.focus();
        next.select();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = readingInputRefs.current[focusIdx - 1];
      if (prev) {
        prev.focus();
        prev.select();
      }
    }
  }

  function setQuickPaymentAmount(
    billId: string,
    mode: "UPI" | "CASH" | "CHEQUE",
    rawAmount: string
  ) {
    const num = Math.max(0, Math.round(Number(rawAmount) || 0));
    applyRowUpdate(billId, (row) => {
      const others = row.payments.filter((p) => p.mode !== mode);
      const existing = row.payments.find((p) => p.mode === mode);
      const nextPayments =
        num > 0
          ? [
              ...others,
              {
                id: existing?.id ?? `temp-${mode}`,
                mode,
                amount: num,
                paidDate: existing?.paidDate ?? new Date().toISOString(),
                chequeNo: existing?.chequeNo ?? null,
                bankName: existing?.bankName ?? null,
                branchName: existing?.branchName ?? null,
                referenceNo: existing?.referenceNo ?? null,
              },
            ]
          : others;
      return { ...row, payments: nextPayments };
    });
  }

  // Computed sticky footer totals
  const totals = React.useMemo(() => {
    let waterUnits = 0;
    let waterAmount = 0;
    let maintenance = 0;
    let otherFees = 0;
    let grandTotal = 0;
    let upi = 0;
    let cash = 0;
    let cheque = 0;
    let pendingReadings = 0;
    let negativeErrors = 0;

    for (const r of rows) {
      waterUnits += r.totalWaterUnits;
      waterAmount += r.waterAmount;
      maintenance += r.maintenanceAmount;
      otherFees += sumOtherFees(r);
      grandTotal += r.totalAmount;
      for (const p of r.payments) {
        if (p.mode === "UPI") upi += p.amount;
        else if (p.mode === "CASH") cash += p.amount;
        else if (p.mode === "CHEQUE") cheque += p.amount;
      }
      for (const m of r.readings) {
        if (m.currentReading === null) pendingReadings++;
        else if (m.currentReading < m.previousReading && !m.isMeterReset)
          negativeErrors++;
      }
    }

    return {
      waterUnits,
      waterAmount,
      maintenance,
      otherFees,
      grandTotal,
      upi,
      cash,
      cheque,
      pendingReadings,
      negativeErrors,
    };
  }, [rows]);

  const activeFeesRow = rows.find((r) => r.billId === feesModalBillId) ?? null;
  const activePaymentRow =
    rows.find((r) => r.billId === paymentModalBillId) ?? null;

  return (
    <div className="space-y-4">
      {/* Header & Block Tabs */}
      <div className="no-print flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              {cycle.label} — {meta.labelEn}
            </h1>
            <Badge className={APPROVAL_STATUS_META[approval.status].badgeClass}>
              {isLocked && <Lock className="mr-1 h-3 w-3" />}
              {APPROVAL_STATUS_META[approval.status].label}
            </Badge>
          </div>
          <p className="font-gu mt-0.5 text-xs text-slate-600">
            {meta.labelGu} • Billing Date:{" "}
            <span className="font-sans font-medium">
              {formatDateDDMMYYYY(cycle.billingDate)}
            </span>{" "}
            {!isShop && (
              <>
                • Water Rate:{" "}
                <span className="font-sans font-medium">₹{cycle.waterRate}/unit</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CycleSelector
            id="billing-cycle-select"
            activeCycleId={cycle.id}
            onSelectCycle={(cycleId) =>
              router.push(`/billing/${cycleId}/${block}`)
            }
          />
          {!isShop && !isLocked && (
            <Button
              variant="outline"
              size="sm"
              className="border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100"
              onClick={() => setPdfModalOpen(true)}
            >
              <FileUp className="h-3.5 w-3.5 text-blue-800" />
              Upload Prev. PDF ({meta.labelEn})
            </Button>
          )}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1">
            {BLOCK_ORDER.map((b) => {
              const active = b === block;
              return (
                <Link
                  key={b}
                  href={`/billing/${cycle.id}/${b}`}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-blue-900 text-white shadow-sm"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {BLOCK_META[b].labelEn}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live confirmation banner after PDF upload fills આગાઉનું વાંચન */}
      {pdfBanner && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            {pdfBanner}
          </span>
          <button
            type="button"
            onClick={() => setPdfBanner(null)}
            className="text-emerald-800 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Approved Banner with direct Edit Data toggle */}
      {isApproved && (
        <div
          className={`no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            editMode
              ? "border-blue-300 bg-blue-50 text-blue-950"
              : "border-emerald-300 bg-emerald-50 text-emerald-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {editMode ? (
              <Edit3 className="h-4 w-4 text-blue-700" />
            ) : (
              <Lock className="h-4 w-4 text-emerald-700" />
            )}
            <span>
              {editMode ? (
                <>
                  <strong>Editing Approved Data</strong> — changes auto-save immediately and update receipts directly (keeps Approved status & receipt numbers).
                </>
              ) : (
                <>
                  <strong>Block Approved</strong>
                  {approval.approvedBy ? ` by ${approval.approvedBy}` : ""}
                  {approval.approvedAt
                    ? ` on ${formatDateDDMMYYYY(approval.approvedAt)}`
                    : ""}
                  . Click <strong>Edit Data</strong> anytime to make changes.
                </>
              )}
            </span>
          </div>
          <Button
            variant={editMode ? "success" : "outline"}
            size="sm"
            onClick={() => setEditMode((v) => !v)}
          >
            {editMode ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Done Editing
              </>
            ) : (
              <>
                <Edit3 className="h-3.5 w-3.5" />
                Edit Data
              </>
            )}
          </Button>
        </div>
      )}

      {/* Validation Status Strip */}
      {!isShop && (totals.negativeErrors > 0 || totals.pendingReadings > 0) && (
        <div className="no-print flex flex-wrap items-center gap-3 text-xs">
          {totals.negativeErrors > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-3 py-1 font-semibold text-red-800">
              <AlertCircle className="h-3.5 w-3.5" />
              {totals.negativeErrors} negative reading error(s) — fix or mark Meter Reset
            </span>
          )}
          {totals.pendingReadings > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 font-medium text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5" />
              {totals.pendingReadings} pending reading(s) (calculated safely as ₹0 until entered)
            </span>
          )}
        </div>
      )}

      {/* Spreadsheet Grid */}
      <div className="register-print-page">
      {/* Print Header */}
      <div className="print-only hidden pb-3 text-center">
        <h2 className="font-gu text-lg font-bold">
          નિશાન સ્ટેટસ (રાણીપ) સર્વીસ કો.ઓ.હા.સો.લી
        </h2>
        <p className="text-xs">
          {meta.labelEn} Register — {cycle.label} (Billing Date:{" "}
          {formatDateDDMMYYYY(cycle.billingDate)})
        </p>
      </div>
      <div className="register-print-card overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
        <div className="register-print-scroll overflow-x-auto">
          <table className="register-print-table w-full min-w-[920px] border-collapse text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 text-[11px] font-bold text-slate-800">
              {!isShop ? (
                <tr>
                  <th className="w-10 border-r border-slate-200 px-2 py-2.5 text-center">ક્રમ</th>
                  <th className="min-w-[180px] border-r border-slate-200 px-2.5 py-2.5 text-left">નામ</th>
                  <th className="w-16 border-r border-slate-200 px-2 py-2.5 text-center">ઘર નં</th>
                  <th className="w-28 border-r border-slate-200 px-2 py-2.5 text-center bg-blue-50/70">
                    હાલનું વાંચન
                  </th>
                  <th className="w-28 border-r border-slate-200 px-2 py-2.5 text-center">
                    આગાઉનું વાંચન
                  </th>
                  <th className="w-20 border-r border-slate-200 px-2 py-2.5 text-center">
                    વપરાયેલ યુનિટ
                  </th>
                  <th className="w-14 border-r border-slate-200 px-2 py-2.5 text-center">ભાવ</th>
                  <th className="w-20 border-r border-slate-200 px-2 py-2.5 text-right">
                    પાણીની રકમ
                  </th>
                  <th className="w-24 border-r border-slate-200 px-2 py-2.5 text-right">
                    મેન્ટેનન્સની રકમ
                  </th>
                  <th className="w-20 border-r border-slate-200 px-2 py-2.5 text-right">
                    અન્ય / ફી
                  </th>
                  <th className="w-24 border-r border-slate-200 px-2 py-2.5 text-right bg-slate-200/70">
                    કુલ રકમ
                  </th>
                  <th className="no-print w-24 px-2 py-2.5 text-center">Status</th>
                </tr>
              ) : (
                <tr>
                  <th className="w-12 border-r border-slate-200 px-2 py-2.5 text-center">NO.</th>
                  <th className="min-w-[170px] border-r border-slate-200 px-2.5 py-2.5 text-left">
                    SHOP NO.
                  </th>
                  <th className="min-w-[210px] border-r border-slate-200 px-2.5 py-2.5 text-left">
                    NAME
                  </th>
                  <th className="w-32 border-r border-slate-200 px-2 py-2.5 text-right">
                    AMOUNT (Maint.)
                  </th>
                  <th className="w-24 border-r border-slate-200 px-2 py-2.5 text-right">
                    Other Fees
                  </th>
                  <th className="w-28 border-r border-slate-200 px-2 py-2.5 text-right bg-slate-200/70">
                    Total
                  </th>
                  <th className="no-print w-24 px-2 py-2.5 text-center">Status</th>
                </tr>
              )}
            </thead>

            <tbody className="divide-y divide-slate-200">
              {rows.map((row) => {
                const otherFees = sumOtherFees(row);
                const calc = calculateMonthlyBill({
                  hasWaterMeter: row.hasWaterMeter,
                  meters: row.readings.map((m) => ({
                    previousReading: m.previousReading,
                    currentReading: m.currentReading,
                    isMeterReset: m.isMeterReset,
                    rate: m.rate,
                    priorMonthUnits: m.priorMonthUnits,
                  })),
                  fees: row,
                  payments: row.payments.map((p) => ({ mode: p.mode, amount: p.amount })),
                  isApproved: isLocked,
                });

                const saveState = saveStates[row.billId] ?? "idle";
                const saveError = saveErrors[row.billId];

                if (isShop) {
                  return (
                    <tr key={row.billId} className="hover:bg-slate-50/80">
                      <td className="border-r border-slate-200 px-2 py-2 text-center font-medium text-slate-600">
                        {row.srNo}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-2 font-semibold text-slate-900">
                        {row.unitNumber}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-2 text-slate-800">
                        {row.ownerName}
                      </td>
                      <td className="border-r border-slate-200 px-2 py-1.5 text-right">
                        <input
                          type="number"
                          min={0}
                          disabled={isLocked}
                          value={row.maintenanceAmount}
                          onChange={(e) =>
                            applyRowUpdate(row.billId, (r) => ({
                              ...r,
                              maintenanceAmount: Math.max(
                                0,
                                Math.round(Number(e.target.value) || 0)
                              ),
                            }))
                          }
                          className="no-spinner h-7 w-24 rounded border border-slate-300 bg-white px-2 text-right font-medium tabular-nums outline-none focus:border-blue-600 disabled:bg-slate-100"
                        />
                      </td>
                      <td className="border-r border-slate-200 px-2 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={() => setFeesModalBillId(row.billId)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50"
                        >
                          ₹{otherFees}
                          {!isLocked && <Edit3 className="h-3 w-3 text-slate-400" />}
                        </button>
                      </td>
                      <td className="border-r border-slate-200 bg-slate-50 px-2.5 py-2 text-right font-bold tabular-nums text-slate-900">
                        {formatINR(row.totalAmount)}
                      </td>
                      <td className="no-print px-2 py-2 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <Badge className={BILL_STATUS_META[row.status].badgeClass}>
                            {BILL_STATUS_META[row.status].label}
                          </Badge>
                          {saveState === "saving" && (
                            <span className="text-[10px] text-blue-600">Saving...</span>
                          )}
                          {saveState === "saved" && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600">
                              <Check className="h-2.5 w-2.5" /> Saved
                            </span>
                          )}
                          {saveState === "error" && (
                            <span className="text-[10px] text-red-600" title={saveError}>
                              Error
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                }

                // Metered blocks (Block A, B, C) with dual-meter grouped rows inside one unit border
                const meterCount = Math.max(1, row.readings.length);
                const unitGroupBorder =
                  meterCount > 1
                    ? "border-t-2 border-t-blue-300"
                    : "";

                return row.readings.map((m, mIdx) => {
                  const mCalc = calc.meterResults[mIdx];
                  const isFirst = mIdx === 0;
                  const isLast = mIdx === meterCount - 1;
                  const isEditingPrev = editingPrevIds.has(m.readingId);
                  const focusIdx = meterFocusIndexMap.get(m.readingId) ?? 0;

                  return (
                    <tr
                      key={m.readingId}
                      className={`${isFirst ? unitGroupBorder : "bg-blue-50/20"} ${
                        isLast && meterCount > 1 ? "border-b-2 border-b-blue-300" : ""
                      } hover:bg-slate-50/80`}
                    >
                      {isFirst && (
                        <>
                          <td
                            rowSpan={meterCount}
                            className="border-r border-slate-200 px-2 py-2 text-center font-medium text-slate-600 align-middle"
                          >
                            {row.srNo}
                          </td>
                          <td
                            rowSpan={meterCount}
                            className="font-gu border-r border-slate-200 px-2.5 py-2 align-middle text-[12.5px] text-slate-900"
                          >
                            <div>{row.ownerName}</div>
                            {meterCount > 1 && (
                              <span className="font-sans text-[10px] font-semibold text-blue-700">
                                {meterCount} Meters Grouped
                              </span>
                            )}
                            {row.remarks && (
                              <div className="font-sans text-[10px] italic text-amber-700">
                                {row.remarks}
                              </div>
                            )}
                          </td>
                          <td
                            rowSpan={meterCount}
                            className="border-r border-slate-200 px-2 py-2 text-center align-middle font-bold text-slate-900"
                          >
                            {row.unitNumber}
                            {row.reviewFlag && (
                              <div
                                className="mt-0.5 text-[10px] font-semibold text-amber-700"
                                title={row.remarks ?? "Review maintenance"}
                              >
                                Review
                              </div>
                            )}
                          </td>
                        </>
                      )}

                      {/* Current Reading Input */}
                      <td
                        className={`border-r border-slate-200 px-1.5 py-1.5 text-center ${
                          mCalc?.status === "NEGATIVE_ERROR"
                            ? "bg-red-50"
                            : mCalc?.status === "SPIKE_WARNING"
                            ? "bg-amber-50"
                            : "bg-blue-50/30"
                        }`}
                      >
                        <div className="flex flex-col items-center gap-0.5">
                          <div className="flex items-center gap-1">
                            {meterCount > 1 && (
                              <span className="text-[10px] font-semibold text-blue-800">
                                M{mIdx + 1}:
                              </span>
                            )}
                            <input
                              ref={(el) => {
                                readingInputRefs.current[focusIdx] = el;
                              }}
                              type="number"
                              min={0}
                              disabled={isLocked}
                              placeholder="Pending"
                              value={m.currentReading ?? ""}
                              onKeyDown={(e) => handleReadingKeyDown(e, focusIdx)}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const nextCur =
                                  raw.trim() === ""
                                    ? null
                                    : Math.round(Number(raw));
                                applyRowUpdate(row.billId, (r) => ({
                                  ...r,
                                  readings: r.readings.map((item) =>
                                    item.readingId === m.readingId
                                      ? { ...item, currentReading: nextCur }
                                      : item
                                  ),
                                }));
                              }}
                              className={`no-spinner h-7 w-20 rounded border px-1.5 text-center font-semibold tabular-nums outline-none disabled:bg-slate-100 ${
                                mCalc?.status === "NEGATIVE_ERROR"
                                  ? "border-red-500 bg-red-50 text-red-900 focus:ring-2 focus:ring-red-200"
                                  : mCalc?.status === "SPIKE_WARNING"
                                  ? "border-amber-400 bg-amber-50 text-amber-900 focus:ring-2 focus:ring-amber-200"
                                  : "border-slate-300 bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                              }`}
                            />
                          </div>
                          {mCalc?.status === "NEGATIVE_ERROR" && (
                            <div className="flex flex-col items-center gap-0.5 text-[10px] leading-tight text-red-700">
                              <span>&lt; Prev!</span>
                              {!isLocked && (
                                <label className="inline-flex cursor-pointer items-center gap-1 font-medium text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={m.isMeterReset}
                                    onChange={(e) =>
                                      applyRowUpdate(row.billId, (r) => ({
                                        ...r,
                                        readings: r.readings.map((item) =>
                                          item.readingId === m.readingId
                                            ? { ...item, isMeterReset: e.target.checked }
                                            : item
                                        ),
                                      }))
                                    }
                                  />
                                  Reset
                                </label>
                              )}
                            </div>
                          )}
                          {m.isMeterReset && mCalc?.status === "RESET_OK" && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-700">
                              <RotateCcw className="h-2.5 w-2.5" /> Reset
                            </span>
                          )}
                          {mCalc?.status === "SPIKE_WARNING" && (
                            <span
                              className="text-[10px] font-medium text-amber-800"
                              title={mCalc.warningMessage ?? ""}
                            >
                              Spike!
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Previous Reading (auto-carried + inline override toggle) */}
                      <td className="border-r border-slate-200 px-1.5 py-1.5 text-center">
                        {isEditingPrev && !isLocked ? (
                          <div className="flex items-center justify-center gap-1">
                            <input
                              type="number"
                              min={0}
                              value={m.previousReading}
                              onChange={(e) => {
                                const val = Math.max(
                                  0,
                                  Math.round(Number(e.target.value) || 0)
                                );
                                applyRowUpdate(row.billId, (r) => ({
                                  ...r,
                                  readings: r.readings.map((item) =>
                                    item.readingId === m.readingId
                                      ? { ...item, previousReading: val }
                                      : item
                                  ),
                                }));
                              }}
                              onBlur={() =>
                                setEditingPrevIds((s) => {
                                  const next = new Set(s);
                                  next.delete(m.readingId);
                                  return next;
                                })
                              }
                              className="no-spinner h-7 w-16 rounded border border-amber-400 bg-amber-50 px-1 text-center text-xs tabular-nums"
                            />
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-medium tabular-nums text-slate-700">
                            <span>{m.previousReading}</span>
                            {!isLocked && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingPrevIds((s) => new Set(s).add(m.readingId))
                                }
                                title="Override previous reading (logged to audit trail)"
                                className="no-print text-slate-400 hover:text-blue-700"
                              >
                                <Edit3 className="h-2.5 w-2.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Units Used */}
                      <td className="border-r border-slate-200 px-2 py-1.5 text-center tabular-nums">
                        {mCalc?.status === "PENDING" ? (
                          <span className="text-[11px] italic text-amber-700">
                            Pending
                          </span>
                        ) : mCalc?.status === "NEGATIVE_ERROR" ? (
                          <span className="font-bold text-red-600">Error</span>
                        ) : (
                          <span className="font-semibold text-slate-900">
                            {mCalc?.unitsUsed ?? 0}
                          </span>
                        )}
                      </td>

                      {/* Rate */}
                      <td className="border-r border-slate-200 px-2 py-1.5 text-center tabular-nums text-slate-600">
                        ₹{m.rate}
                      </td>

                      {/* Water Amount (summed once per unit) */}
                      {isFirst && (
                        <>
                          <td
                            rowSpan={meterCount}
                            className="border-r border-slate-200 px-2 py-2 text-right align-middle font-medium tabular-nums text-slate-900"
                          >
                            {formatINR(row.waterAmount)}
                            {meterCount > 1 && (
                              <div className="text-[10px] text-blue-700">
                                ({row.totalWaterUnits} u)
                              </div>
                            )}
                          </td>

                          {/* Maintenance Override */}
                          <td
                            rowSpan={meterCount}
                            className="border-r border-slate-200 px-1.5 py-1.5 text-right align-middle"
                          >
                            <input
                              type="number"
                              min={0}
                              disabled={isLocked}
                              value={row.maintenanceAmount}
                              onChange={(e) =>
                                applyRowUpdate(row.billId, (r) => ({
                                  ...r,
                                  maintenanceAmount: Math.max(
                                    0,
                                    Math.round(Number(e.target.value) || 0)
                                  ),
                                }))
                              }
                              className={`no-spinner h-7 w-20 rounded border px-1.5 text-right font-medium tabular-nums outline-none disabled:bg-slate-100 ${
                                row.maintenanceAmount === 0
                                  ? "border-amber-400 bg-amber-50 text-amber-900"
                                  : "border-slate-300 bg-white focus:border-blue-600"
                              }`}
                            />
                          </td>

                          {/* Other Fees button */}
                          <td
                            rowSpan={meterCount}
                            className="border-r border-slate-200 px-1.5 py-1.5 text-right align-middle"
                          >
                            <button
                              type="button"
                              onClick={() => setFeesModalBillId(row.billId)}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                                otherFees > 0
                                  ? "border-blue-300 bg-blue-50 text-blue-900"
                                  : "border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-400"
                              }`}
                            >
                              ₹{otherFees}
                              {!isLocked && <Edit3 className="h-2.5 w-2.5" />}
                            </button>
                          </td>

                          {/* Total */}
                          <td
                            rowSpan={meterCount}
                            className="border-r border-slate-200 bg-slate-50 px-2 py-2 text-right align-middle font-bold tabular-nums text-slate-900"
                          >
                            {formatINR(row.totalAmount)}
                          </td>

                          {/* Status */}
                          <td
                            rowSpan={meterCount}
                            className="no-print px-2 py-2 text-center align-middle"
                          >
                            <div className="flex flex-col items-center gap-0.5">
                              <Badge className={BILL_STATUS_META[row.status].badgeClass}>
                                {BILL_STATUS_META[row.status].label}
                              </Badge>
                              {saveState === "saving" && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-blue-600">
                                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                  Saving
                                </span>
                              )}
                              {saveState === "saved" && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600">
                                  <Check className="h-2.5 w-2.5" /> Saved
                                </span>
                              )}
                              {saveState === "error" && (
                                <span
                                  className="text-[10px] font-medium text-red-600"
                                  title={saveError}
                                >
                                  Error
                                </span>
                              )}
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                });
              })}
            </tbody>

            {/* Sticky Totals Footer */}
            <tfoot className="sticky bottom-0 z-10 border-t-2 border-slate-400 bg-slate-100 text-xs font-bold text-slate-900">
              {!isShop ? (
                <tr>
                  <td colSpan={3} className="border-r border-slate-300 px-3 py-2.5">
                    TOTAL ({rows.length} units)
                  </td>
                  <td colSpan={2} className="border-r border-slate-300 px-2 py-2.5 text-center text-[11px] font-medium text-slate-600">
                    {totals.pendingReadings > 0
                      ? `${totals.pendingReadings} pending`
                      : "All entered"}
                  </td>
                  <td className="border-r border-slate-300 px-2 py-2.5 text-center tabular-nums">
                    {totals.waterUnits}
                  </td>
                  <td className="border-r border-slate-300 px-2 py-2.5 text-center">
                    ₹{cycle.waterRate}
                  </td>
                  <td className="border-r border-slate-300 px-2 py-2.5 text-right tabular-nums">
                    {formatINR(totals.waterAmount)}
                  </td>
                  <td className="border-r border-slate-300 px-2 py-2.5 text-right tabular-nums">
                    {formatINR(totals.maintenance)}
                  </td>
                  <td className="border-r border-slate-300 px-2 py-2.5 text-right tabular-nums">
                    {formatINR(totals.otherFees)}
                  </td>
                  <td className="border-r border-slate-300 bg-slate-200 px-2 py-2.5 text-right tabular-nums">
                    {formatINR(totals.grandTotal)}
                  </td>
                  <td className="no-print px-2 py-2.5 text-center">—</td>
                </tr>
              ) : (
                <tr>
                  <td colSpan={3} className="border-r border-slate-300 px-3 py-2.5">
                    TOTAL ({rows.length} shops)
                  </td>
                  <td className="border-r border-slate-300 px-2 py-2.5 text-right tabular-nums">
                    {formatINR(totals.maintenance)}
                  </td>
                  <td className="border-r border-slate-300 px-2 py-2.5 text-right tabular-nums">
                    {formatINR(totals.otherFees)}
                  </td>
                  <td className="border-r border-slate-300 bg-slate-200 px-2 py-2.5 text-right tabular-nums">
                    {formatINR(totals.grandTotal)}
                  </td>
                  <td className="no-print px-2 py-2.5 text-center">—</td>
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-3.5 w-3.5" />
            Preview Table
          </Button>
          {!isShop && !isLocked && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPdfModalOpen(true)}
            >
              <FileUp className="h-3.5 w-3.5 text-blue-800" />
              Fetch Prev. Readings (PDF)
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={exportingExcel}
            onClick={async () => {
              setExportingExcel(true);
              try {
                await downloadCycleExcel(db, cycle.id);
              } finally {
                setExportingExcel(false);
              }
            }}
          >
            <Download className="h-3.5 w-3.5" />
            {exportingExcel ? "Exporting..." : "Download Excel (.xlsx)"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadCycleCsv(db, cycle.id)}
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print / Save Register PDF
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Link href={`/approvals?cycleId=${cycle.id}`}>
            <Button size="sm">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Go to Approval
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      {/* Fees & Remarks Modal */}
      <Modal
        open={Boolean(activeFeesRow)}
        onClose={() => setFeesModalBillId(null)}
        title={
          activeFeesRow
            ? `Other Fees & Remarks — ${meta.labelEn} ${activeFeesRow.unitNumber}`
            : ""
        }
        description={activeFeesRow?.ownerName}
      >
        {activeFeesRow && (
          <div className="space-y-3">
            {[
              { key: "shareContribution", label: "શેર ફાળો (Share Contribution)" },
              { key: "transferFee", label: "ટ્રાન્સફર ફી (Transfer Fee)" },
              { key: "meterServiceCharge", label: "મીટર સર્વિસ ચાર્જ (Meter Service Charge)" },
              { key: "penalty", label: "પેનલ્ટી (Penalty)" },
              { key: "shareTransferFee", label: "શેર ટ્રાન્સફર ફી (Share Transfer Fee)" },
              { key: "otherCharge", label: "અન્ય (Other Charge)" },
            ].map((field) => (
              <div key={field.key} className="flex items-center justify-between gap-3">
                <label className="font-gu text-xs font-medium text-slate-700">
                  {field.label}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={isLocked}
                  value={
                    (activeFeesRow[
                      field.key as keyof BillingGridRowDTO
                    ] as number) || 0
                  }
                  onChange={(e) => {
                    const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                    applyRowUpdate(activeFeesRow.billId, (r) => ({
                      ...r,
                      [field.key]: val,
                    }));
                  }}
                  className="no-spinner h-8 w-28 rounded border border-slate-300 px-2 text-right text-sm tabular-nums disabled:bg-slate-100"
                />
              </div>
            ))}

            <div className="pt-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Remarks / Advance Note
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={activeFeesRow.remarks ?? ""}
                onChange={(e) =>
                  applyRowUpdate(activeFeesRow.billId, (r) => ({
                    ...r,
                    remarks: e.target.value,
                  }))
                }
                placeholder="e.g., May26-Nov26 advance paid"
                className="h-9 w-full rounded border border-slate-300 px-3 text-sm disabled:bg-slate-100"
              />
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-3">
              <span className="text-xs font-semibold text-slate-700">
                Total Other Fees: {formatINR(sumOtherFees(activeFeesRow))}
              </span>
              <Button size="sm" onClick={() => setFeesModalBillId(null)}>
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cheque & Payment Details Modal */}
      <Modal
        open={Boolean(activePaymentRow)}
        onClose={() => setPaymentModalBillId(null)}
        title={
          activePaymentRow
            ? `Payment Details — ${meta.labelEn} ${activePaymentRow.unitNumber}`
            : ""
        }
        description={
          activePaymentRow
            ? `Total Payable: ${formatINR(activePaymentRow.totalAmount)}`
            : ""
        }
      >
        {activePaymentRow && (() => {
          const cheque = activePaymentRow.payments.find((p) => p.mode === "CHEQUE");
          const upi = activePaymentRow.payments.find((p) => p.mode === "UPI");
          return (
            <div className="space-y-4">
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-800">
                  Cheque Payment (ચેક)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-600">Amount (₹)</label>
                    <input
                      type="number"
                      min={0}
                      disabled={isLocked}
                      value={cheque?.amount ?? ""}
                      onChange={(e) =>
                        setQuickPaymentAmount(
                          activePaymentRow.billId,
                          "CHEQUE",
                          e.target.value
                        )
                      }
                      className="no-spinner mt-0.5 h-8 w-full rounded border border-slate-300 bg-white px-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600">Cheque No.</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={cheque?.chequeNo ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        applyRowUpdate(activePaymentRow.billId, (r) => {
                          const existing = r.payments.find((p) => p.mode === "CHEQUE");
                          const others = r.payments.filter((p) => p.mode !== "CHEQUE");
                          return {
                            ...r,
                            payments: [
                              ...others,
                              {
                                id: existing?.id ?? "temp-CHEQUE",
                                mode: "CHEQUE",
                                amount: existing?.amount ?? 0,
                                paidDate: existing?.paidDate ?? new Date().toISOString(),
                                chequeNo: val,
                                bankName: existing?.bankName ?? null,
                                branchName: existing?.branchName ?? null,
                                referenceNo: existing?.referenceNo ?? null,
                              },
                            ],
                          };
                        });
                      }}
                      className="mt-0.5 h-8 w-full rounded border border-slate-300 bg-white px-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600">Bank Name</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={cheque?.bankName ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        applyRowUpdate(activePaymentRow.billId, (r) => {
                          const existing = r.payments.find((p) => p.mode === "CHEQUE");
                          const others = r.payments.filter((p) => p.mode !== "CHEQUE");
                          return {
                            ...r,
                            payments: [
                              ...others,
                              {
                                id: existing?.id ?? "temp-CHEQUE",
                                mode: "CHEQUE",
                                amount: existing?.amount ?? 0,
                                paidDate: existing?.paidDate ?? new Date().toISOString(),
                                chequeNo: existing?.chequeNo ?? null,
                                bankName: val,
                                branchName: existing?.branchName ?? null,
                                referenceNo: existing?.referenceNo ?? null,
                              },
                            ],
                          };
                        });
                      }}
                      className="mt-0.5 h-8 w-full rounded border border-slate-300 bg-white px-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600">Branch</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={cheque?.branchName ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        applyRowUpdate(activePaymentRow.billId, (r) => {
                          const existing = r.payments.find((p) => p.mode === "CHEQUE");
                          const others = r.payments.filter((p) => p.mode !== "CHEQUE");
                          return {
                            ...r,
                            payments: [
                              ...others,
                              {
                                id: existing?.id ?? "temp-CHEQUE",
                                mode: "CHEQUE",
                                amount: existing?.amount ?? 0,
                                paidDate: existing?.paidDate ?? new Date().toISOString(),
                                chequeNo: existing?.chequeNo ?? null,
                                bankName: existing?.bankName ?? null,
                                branchName: val,
                                referenceNo: existing?.referenceNo ?? null,
                              },
                            ],
                          };
                        });
                      }}
                      className="mt-0.5 h-8 w-full rounded border border-slate-300 bg-white px-2 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-800">
                  UPI Reference (Optional)
                </p>
                <input
                  type="text"
                  disabled={isLocked}
                  placeholder="UTR / Transaction Ref No."
                  value={upi?.referenceNo ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    applyRowUpdate(activePaymentRow.billId, (r) => {
                      const existing = r.payments.find((p) => p.mode === "UPI");
                      const others = r.payments.filter((p) => p.mode !== "UPI");
                      return {
                        ...r,
                        payments: [
                          ...others,
                          {
                            id: existing?.id ?? "temp-UPI",
                            mode: "UPI",
                            amount: existing?.amount ?? 0,
                            paidDate: existing?.paidDate ?? new Date().toISOString(),
                            chequeNo: null,
                            bankName: null,
                            branchName: null,
                            referenceNo: val,
                          },
                        ],
                      };
                    });
                  }}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setPaymentModalBillId(null);
                    router.refresh();
                  }}
                >
                  Save & Close
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Register Preview Modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Register Preview — ${meta.labelEn} (${cycle.label})`}
        maxWidthClass="max-w-6xl"
      >
        <div className="space-y-3">
          <div className="overflow-x-auto rounded border border-slate-300">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 font-bold">
                <tr>
                  <th className="border-b border-r px-2 py-1.5 text-center">ક્રમ</th>
                  <th className="border-b border-r px-2 py-1.5 text-left">નામ</th>
                  <th className="border-b border-r px-2 py-1.5 text-center">
                    {isShop ? "Shop No." : "ઘર નં"}
                  </th>
                  {!isShop && (
                    <>
                      <th className="border-b border-r px-2 py-1.5 text-center">હાલનું વાંચન</th>
                      <th className="border-b border-r px-2 py-1.5 text-center">આગાઉનું વાંચન</th>
                      <th className="border-b border-r px-2 py-1.5 text-center">વપરાયેલ યુનિટ</th>
                      <th className="border-b border-r px-2 py-1.5 text-center">ભાવ</th>
                      <th className="border-b border-r px-2 py-1.5 text-right">પાણીની રકમ</th>
                    </>
                  )}
                  <th className="border-b border-r px-2 py-1.5 text-right">મેન્ટેનન્સની રકમ</th>
                  <th className="border-b border-r px-2 py-1.5 text-right">અન્ય / ફી</th>
                  <th className="border-b px-2 py-1.5 text-right">કુલ રકમ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => {
                  const curText = r.readings
                    .map((m, i) =>
                      r.readings.length > 1
                        ? `M${i + 1}: ${m.currentReading ?? "—"}`
                        : `${m.currentReading ?? "—"}`
                    )
                    .join(" / ");
                  const prevText = r.readings
                    .map((m, i) =>
                      r.readings.length > 1
                        ? `M${i + 1}: ${m.previousReading}`
                        : `${m.previousReading}`
                    )
                    .join(" / ");
                  return (
                    <tr key={r.billId}>
                      <td className="border-r px-2 py-1 text-center">{r.srNo}</td>
                      <td className="font-gu border-r px-2 py-1">{r.ownerName}</td>
                      <td className="border-r px-2 py-1 text-center font-medium">{r.unitNumber}</td>
                      {!isShop && (
                        <>
                          <td className="border-r px-2 py-1 text-center tabular-nums">{curText}</td>
                          <td className="border-r px-2 py-1 text-center tabular-nums">{prevText}</td>
                          <td className="border-r px-2 py-1 text-center tabular-nums">{r.totalWaterUnits}</td>
                          <td className="border-r px-2 py-1 text-center tabular-nums">₹{cycle.waterRate}</td>
                          <td className="border-r px-2 py-1 text-right tabular-nums">{formatINR(r.waterAmount)}</td>
                        </>
                      )}
                      <td className="border-r px-2 py-1 text-right tabular-nums">{formatINR(r.maintenanceAmount)}</td>
                      <td className="border-r px-2 py-1 text-right tabular-nums">{formatINR(sumOtherFees(r))}</td>
                      <td className="px-2 py-1 text-right font-semibold tabular-nums">{formatINR(r.totalAmount)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-slate-100 font-bold">
                <tr>
                  <td colSpan={3} className="border-t border-r px-2 py-1.5">TOTAL</td>
                  {!isShop && (
                    <>
                      <td colSpan={2} className="border-t border-r px-2 py-1.5 text-center text-[11px] font-medium">
                        {totals.pendingReadings > 0 ? `${totals.pendingReadings} pending` : "All entered"}
                      </td>
                      <td className="border-t border-r px-2 py-1.5 text-center tabular-nums">{totals.waterUnits}</td>
                      <td className="border-t border-r px-2 py-1.5 text-center tabular-nums">₹{cycle.waterRate}</td>
                      <td className="border-t border-r px-2 py-1.5 text-right tabular-nums">{formatINR(totals.waterAmount)}</td>
                    </>
                  )}
                  <td className="border-t border-r px-2 py-1.5 text-right tabular-nums">{formatINR(totals.maintenance)}</td>
                  <td className="border-t border-r px-2 py-1.5 text-right tabular-nums">{formatINR(totals.otherFees)}</td>
                  <td className="border-t px-2 py-1.5 text-right tabular-nums">{formatINR(totals.grandTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print Register (All Columns)
            </Button>
            <Button size="sm" onClick={() => setPreviewOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {/* Previous Month PDF Reading Upload Modal */}
      <PdfReadingUploadModal
        open={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        targetCycleId={cycle.id}
        defaultBlock={block}
        onApplied={(msg) => setPdfBanner(msg)}
      />
    </div>
  );
}
