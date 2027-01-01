"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Info,
  Loader2,
  Plus,
  Printer,
  Wallet,
} from "lucide-react";
import type { BlockSummaryRow, AlertItem } from "@/lib/types";
import {
  APPROVAL_STATUS_META,
  BLOCK_META,
  MONTH_NAMES,
} from "@/lib/constants";
import { formatDateDDMMYYYY, formatINR } from "@/lib/format";
import { downloadCycleCsv, downloadCycleExcel } from "@/lib/csv-export";
import { useBillingStore } from "./billing-store-provider";
import { PdfReadingUploadModal } from "./pdf-reading-upload-modal";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Modal } from "./ui/dialog";

interface CycleOption {
  id: string;
  year: number;
  month: number;
  label: string;
  billingDate: string;
  waterRate: number;
}

interface DashboardClientProps {
  cycles: CycleOption[];
  activeCycle: CycleOption;
  summaries: BlockSummaryRow[];
  grandTotal: BlockSummaryRow;
  alerts: AlertItem[];
  defaultWaterRate: number;
}

export function DashboardClient({
  cycles,
  activeCycle,
  summaries,
  grandTotal,
  alerts,
  defaultWaterRate,
}: DashboardClientProps) {
  const router = useRouter();
  const { db, createCycle } = useBillingStore();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [pdfModalOpen, setPdfModalOpen] = React.useState(false);
  const [exportingExcel, setExportingExcel] = React.useState(false);

  // Suggest next month after newest cycle
  const newest = cycles[0] ?? activeCycle;
  const suggestedMonth = newest.month === 12 ? 1 : newest.month + 1;
  const suggestedYear = newest.month === 12 ? newest.year + 1 : newest.year;

  const [newMonth, setNewMonth] = React.useState(suggestedMonth);
  const [newYear, setNewYear] = React.useState(suggestedYear);
  const [newRate, setNewRate] = React.useState(defaultWaterRate);
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  const existingSelectedCycle = cycles.find(
    (c) => c.year === Number(newYear) && c.month === Number(newMonth)
  );

  async function handleCreateCycle(e: React.FormEvent) {
    e.preventDefault();
    if (existingSelectedCycle) {
      setCreateOpen(false);
      router.push(`/?cycleId=${existingSelectedCycle.id}`);
      return;
    }
    setCreateError(null);
    setCreating(true);
    const res = createCycle({
      year: Number(newYear),
      month: Number(newMonth),
      waterRate: Number(newRate),
    });
    setCreating(false);
    if (!res.ok || !res.cycleId) {
      setCreateError(res.error ?? "Failed to create billing month.");
      return;
    }
    setCreateOpen(false);
    router.push(`/?cycleId=${res.cycleId}`);
  }

  async function handleExcelExport() {
    setExportingExcel(true);
    try {
      await downloadCycleExcel(db, activeCycle.id);
    } finally {
      setExportingExcel(false);
    }
  }

  const errorAlerts = alerts.filter((a) => a.severity === "error");
  const warningAlerts = alerts.filter((a) => a.severity === "warning");
  const infoAlerts = alerts.filter((a) => a.severity === "info");

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Master Billing Dashboard
          </h1>
          <p className="font-gu mt-0.5 text-sm text-slate-600">
            નિશાન સ્ટેટસ (રાણીપ) સર્વીસ કો.ઓ.હા.સો.લી — Billing Date:{" "}
            <span className="font-sans font-semibold text-slate-900">
              {formatDateDDMMYYYY(activeCycle.billingDate)}
            </span>{" "}
            • Water Rate:{" "}
            <span className="font-sans font-semibold text-slate-900">
              ₹{activeCycle.waterRate}/unit
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
            <Calendar className="h-4 w-4 text-slate-500" />
            <label htmlFor="cycle-select" className="sr-only">
              Select Billing Cycle
            </label>
            <select
              id="cycle-select"
              value={activeCycle.id}
              onChange={(e) => router.push(`/?cycleId=${e.target.value}`)}
              className="bg-transparent text-sm font-semibold text-slate-900 outline-none"
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <Button variant="outline" onClick={() => setPdfModalOpen(true)}>
            <FileUp className="h-4 w-4 text-blue-800" />
            Upload Prev. PDF
          </Button>

          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create New Month
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Total Billed
              </p>
              <FileSpreadsheet className="h-4 w-4 text-blue-700" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {formatINR(grandTotal.totalBilled)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Water {formatINR(grandTotal.waterAmount)} + Maint{" "}
              {formatINR(grandTotal.maintenanceAmount)}
              {grandTotal.otherFees > 0
                ? ` + Fees ${formatINR(grandTotal.otherFees)}`
                : ""}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Total Collected
              </p>
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-700">
              {formatINR(grandTotal.totalCollected)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              UPI {formatINR(grandTotal.upiPaid)} • Cash{" "}
              {formatINR(grandTotal.cashPaid)} • Chq{" "}
              {formatINR(grandTotal.chequePaid)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Pending Balance
              </p>
              <Wallet className="h-4 w-4 text-amber-700" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {formatINR(grandTotal.pendingBalance)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Across {grandTotal.unitCount} active flats & shops
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Pending Readings
              </p>
              <AlertTriangle
                className={`h-4 w-4 ${
                  grandTotal.missingReadings > 0
                    ? "text-amber-600"
                    : "text-emerald-600"
                }`}
              />
            </div>
            <p
              className={`mt-2 text-2xl font-bold ${
                grandTotal.missingReadings > 0
                  ? "text-amber-700"
                  : "text-emerald-700"
              }`}
            >
              {grandTotal.missingReadings}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {grandTotal.enteredReadings} / {grandTotal.totalMeters} meters
              entered
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Smart Alert Strip */}
      {alerts.length > 0 && (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            Smart Billing Alerts ({alerts.length})
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
            {[...errorAlerts, ...warningAlerts, ...infoAlerts]
              .slice(0, 6)
              .map((a, idx) => {
                const Icon =
                  a.severity === "error"
                    ? AlertCircle
                    : a.severity === "warning"
                    ? AlertTriangle
                    : Info;
                const tone =
                  a.severity === "error"
                    ? "border-red-200 bg-red-50 text-red-900"
                    : a.severity === "warning"
                    ? "border-amber-200 bg-white text-amber-900"
                    : "border-blue-200 bg-blue-50 text-blue-900";
                return (
                  <Link
                    key={idx}
                    href={`/billing/${activeCycle.id}/${a.block}`}
                    className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs transition hover:shadow-sm ${tone}`}
                  >
                    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div>
                      <span className="font-semibold">
                        {BLOCK_META[a.block].labelEn} • {a.unitNumber}:
                      </span>{" "}
                      {a.message}
                    </div>
                  </Link>
                );
              })}
          </div>
        </div>
      )}

      {/* Auto-Calculated Master Summary Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>
              Master Summary — {activeCycle.label} (Live Auto-Calculated)
            </CardTitle>
            <p className="mt-1 text-xs text-slate-500">
              Live calculated in your browser — zero database or server setup required.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={exportingExcel}
              onClick={handleExcelExport}
            >
              <Download className="h-3.5 w-3.5" />
              {exportingExcel ? "Exporting..." : "Export Excel (.xlsx)"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => downloadCycleCsv(db, activeCycle.id)}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Link href={`/invoices/${activeCycle.id}`}>
              <Button variant="outline" size="sm">
                <Printer className="h-3.5 w-3.5" />
                Receipts
              </Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1060px] text-left text-xs">
              <thead className="border-y border-slate-200 bg-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                <tr>
                  <th className="px-4 py-3">Section</th>
                  <th className="px-3 py-3 text-center">Units</th>
                  <th className="px-3 py-3 text-center">Readings</th>
                  <th className="px-3 py-3 text-right">Water ₹</th>
                  <th className="px-3 py-3 text-right">Maintenance ₹</th>
                  <th className="px-3 py-3 text-right">Other Fees ₹</th>
                  <th className="px-3 py-3 text-right">Total Billed ₹</th>
                  <th className="px-3 py-3 text-right">UPI ₹</th>
                  <th className="px-3 py-3 text-right">Cash ₹</th>
                  <th className="px-3 py-3 text-right">Cheque ₹</th>
                  <th className="px-3 py-3 text-right">Pending ₹</th>
                  <th className="px-3 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {summaries.map((row) => {
                  const meta = BLOCK_META[row.block];
                  const st = APPROVAL_STATUS_META[row.status];
                  return (
                    <tr key={row.block} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {meta.labelEn}
                        </div>
                        <div className="font-gu text-[11px] text-slate-500">
                          {meta.labelGu}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center font-medium">
                        {row.unitCount}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {meta.hasWaterMeter ? (
                          <span
                            className={
                              row.missingReadings > 0
                                ? "font-semibold text-amber-700"
                                : "font-semibold text-emerald-700"
                            }
                          >
                            {row.enteredReadings}/{row.totalMeters}
                          </span>
                        ) : (
                          <span className="text-slate-400">Fixed</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {formatINR(row.waterAmount)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {formatINR(row.maintenanceAmount)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {formatINR(row.otherFees)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-900">
                        {formatINR(row.totalBilled)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                        {formatINR(row.upiPaid)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                        {formatINR(row.cashPaid)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                        {formatINR(row.chequePaid)}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-amber-800">
                        {formatINR(row.pendingBalance)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Badge className={st.badgeClass}>{st.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/billing/${activeCycle.id}/${row.block}`}>
                          <Button variant="outline" size="sm">
                            Open
                            <ArrowRight className="h-3 w-3" />
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {/* Grand Total Row */}
                <tr className="border-t-2 border-slate-300 bg-slate-100 font-bold text-slate-900">
                  <td className="px-4 py-3">Grand Total</td>
                  <td className="px-3 py-3 text-center">
                    {grandTotal.unitCount}
                  </td>
                  <td className="px-3 py-3 text-center">
                    {grandTotal.enteredReadings}/{grandTotal.totalMeters}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatINR(grandTotal.waterAmount)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatINR(grandTotal.maintenanceAmount)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatINR(grandTotal.otherFees)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatINR(grandTotal.totalBilled)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatINR(grandTotal.upiPaid)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatINR(grandTotal.cashPaid)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {formatINR(grandTotal.chequePaid)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-amber-800">
                    {formatINR(grandTotal.pendingBalance)}
                  </td>
                  <td className="px-3 py-3 text-center">—</td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/approvals?cycleId=${activeCycle.id}`}>
                      <Button size="sm">Approve</Button>
                    </Link>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Create New Month Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Billing Month"
        description="Clones all active units and automatically carries forward the previous month's closing meter readings."
      >
        <form onSubmit={handleCreateCycle} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Month
              </label>
              <select
                value={newMonth}
                onChange={(e) => setNewMonth(Number(e.target.value))}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm outline-none focus:border-blue-600"
              >
                {MONTH_NAMES.map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Year
              </label>
              <input
                type="number"
                min={2024}
                max={2099}
                value={newYear}
                onChange={(e) => setNewYear(Number(e.target.value))}
                className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Water Rate (₹ per unit)
            </label>
            <input
              type="number"
              min={0}
              max={500}
              value={newRate}
              onChange={(e) => setNewRate(Number(e.target.value))}
              className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm outline-none focus:border-blue-600"
            />
          </div>

          {existingSelectedCycle && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
              <span>
                <strong>{existingSelectedCycle.label}</strong> is already created and ready to edit.
              </span>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setCreateOpen(false);
                  router.push(`/?cycleId=${existingSelectedCycle.id}`);
                }}
              >
                Open {existingSelectedCycle.label} →
              </Button>
            </div>
          )}

          {createError && !existingSelectedCycle && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {createError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : existingSelectedCycle ? (
                `Open ${existingSelectedCycle.label}`
              ) : (
                `Create ${MONTH_NAMES[newMonth - 1]}-${String(newYear).slice(-2)}`
              )}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Previous Month PDF Reading Upload Modal */}
      <PdfReadingUploadModal
        open={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        targetCycleId={activeCycle.id}
      />
    </div>
  );
}
