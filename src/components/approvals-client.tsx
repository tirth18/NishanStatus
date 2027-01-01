"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ApprovalStatus, BlockType } from "@/lib/types";
import { useBillingStore } from "./billing-store-provider";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Loader2,
  Lock,
  Printer,
  ShieldAlert,
  TrendingUp,
  Unlock,
} from "lucide-react";
import { APPROVAL_STATUS_META, BLOCK_META } from "@/lib/constants";
import { formatDateDDMMYYYY, formatINR } from "@/lib/format";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Modal } from "./ui/dialog";

export type ApprovalBlockCardData = {
  block: BlockType;
  unitCount: number;
  enteredReadings: number;
  totalMeters: number;
  missingUnits: string[];
  negativeUnits: string[];
  spikeUnits: Array<{ unitNumber: string; units: number }>;
  zeroMaintUnits: string[];
  waterAmount: number;
  maintenanceAmount: number;
  otherFees: number;
  totalBilled: number;
  priorTotalBilled: number | null;
  status: ApprovalStatus;
  approvedAt: string | null;
  approvedBy: string | null;
  notes: string | null;
  receiptCount: number;
};

interface ApprovalsClientProps {
  cycles: Array<{ id: string; label: string }>;
  activeCycle: { id: string; label: string; billingDate: string };
  priorCycleLabel: string | null;
  blocks: ApprovalBlockCardData[];
}

export function ApprovalsClient({
  cycles,
  activeCycle,
  priorCycleLabel,
  blocks,
}: ApprovalsClientProps) {
  const router = useRouter();
  const { approveBlocks, unlockBlock } = useBillingStore();
  const [approveModalBlock, setApproveModalBlock] = React.useState<ApprovalBlockCardData | null>(null);
  const [skipMissing, setSkipMissing] = React.useState(false);
  const [approveNotes, setApproveNotes] = React.useState("");
  const [approveError, setApproveError] = React.useState<string | null>(null);
  const [approving, setApproving] = React.useState(false);

  const [unlockModalBlock, setUnlockModalBlock] = React.useState<ApprovalBlockCardData | null>(null);
  const [unlockReason, setUnlockReason] = React.useState("");
  const [unlockError, setUnlockError] = React.useState<string | null>(null);
  const [unlocking, setUnlocking] = React.useState(false);

  const [batchApproving, setBatchApproving] = React.useState(false);
  const [batchMessage, setBatchMessage] = React.useState<string | null>(null);

  const readyDraftBlocks = blocks.filter(
    (b) =>
      b.status !== "APPROVED" &&
      b.negativeUnits.length === 0 &&
      b.missingUnits.length === 0
  );

  const grandTotalCurrent = blocks.reduce((s, b) => s + b.totalBilled, 0);
  const grandTotalPrior = blocks.some((b) => b.priorTotalBilled !== null)
    ? blocks.reduce((s, b) => s + (b.priorTotalBilled ?? 0), 0)
    : null;

  async function handleConfirmApprove() {
    if (!approveModalBlock) return;
    setApproveError(null);
    setApproving(true);
    const res = approveBlocks({
      cycleId: activeCycle.id,
      blocks: [approveModalBlock.block],
      allowSkipMissing: skipMissing,
      notes: approveNotes.trim() || undefined,
    });
    setApproving(false);
    if (!res.ok) {
      setApproveError(res.error ?? "Approval failed.");
      return;
    }
    setApproveModalBlock(null);
    setSkipMissing(false);
    setApproveNotes("");
  }

  async function handleBatchApprove() {
    if (readyDraftBlocks.length === 0) return;
    setBatchMessage(null);
    setBatchApproving(true);
    const res = approveBlocks({
      cycleId: activeCycle.id,
      blocks: readyDraftBlocks.map((b) => b.block),
      notes: "Batch approved — all validation checks passed.",
    });
    setBatchApproving(false);
    if (!res.ok) {
      setBatchMessage(res.error ?? "Batch approval failed.");
    } else {
      setBatchMessage(
        `Approved ${readyDraftBlocks.length} ready block(s) and generated invoices.`
      );
    }
  }

  async function handleConfirmUnlock() {
    if (!unlockModalBlock) return;
    setUnlockError(null);
    setUnlocking(true);
    unlockBlock({
      cycleId: activeCycle.id,
      block: unlockModalBlock.block,
      reason: unlockReason.trim(),
    });
    setUnlocking(false);
    setUnlockModalBlock(null);
    setUnlockReason("");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Approval & Validation Gate
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Verify readings and overrides before locking a block and generating
            sequential Gujarati receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
            <Calendar className="h-4 w-4 text-slate-500" />
            <select
              value={activeCycle.id}
              onChange={(e) => router.push(`/approvals?cycleId=${e.target.value}`)}
              className="bg-transparent text-sm font-semibold text-slate-900 outline-none"
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {readyDraftBlocks.length > 0 && (
            <Button
              variant="success"
              onClick={handleBatchApprove}
              disabled={batchApproving}
            >
              {batchApproving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Approving...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Approve {readyDraftBlocks.length} Ready Block(s)
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {batchMessage && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900">
          {batchMessage}
        </div>
      )}

      {/* Month-over-Month Diff Card */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 text-blue-900">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Month-over-Month Comparison
              </p>
              <p className="text-sm font-semibold text-slate-900">
                {priorCycleLabel ?? "No prior cycle"} vs {activeCycle.label}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm">
            {grandTotalPrior !== null && (
              <div>
                <p className="text-[11px] text-slate-500">{priorCycleLabel}</p>
                <p className="font-bold text-slate-700">
                  {formatINR(grandTotalPrior)}
                </p>
              </div>
            )}
            <div>
              <p className="text-[11px] text-slate-500">{activeCycle.label}</p>
              <p className="font-bold text-slate-900">
                {formatINR(grandTotalCurrent)}
              </p>
            </div>
            {grandTotalPrior !== null && (
              <div>
                <p className="text-[11px] text-slate-500">Delta</p>
                <p
                  className={`font-bold ${
                    grandTotalCurrent - grandTotalPrior >= 0
                      ? "text-blue-800"
                      : "text-amber-700"
                  }`}
                >
                  {grandTotalCurrent - grandTotalPrior >= 0 ? "+" : ""}
                  {formatINR(grandTotalCurrent - grandTotalPrior)}
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Per-Block Validation Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {blocks.map((b) => {
          const meta = BLOCK_META[b.block];
          const isApproved = b.status === "APPROVED";
          const hasHardBlock = b.negativeUnits.length > 0;
          const hasMissing = b.missingUnits.length > 0;

          return (
            <Card key={b.block} className={isApproved ? "border-emerald-300" : ""}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    {meta.labelEn}
                    <span className="font-gu text-xs font-normal text-slate-500">
                      ({meta.labelGu})
                    </span>
                  </CardTitle>
                  <p className="mt-1 text-xs text-slate-500">
                    {b.unitCount} units • Total Billed:{" "}
                    <span className="font-semibold text-slate-900">
                      {formatINR(b.totalBilled)}
                    </span>
                    {b.priorTotalBilled !== null && (
                      <span className="ml-2 text-slate-400">
                        (Prior: {formatINR(b.priorTotalBilled)})
                      </span>
                    )}
                  </p>
                </div>
                <Badge className={APPROVAL_STATUS_META[b.status].badgeClass}>
                  {isApproved && <Lock className="mr-1 h-3 w-3" />}
                  {APPROVAL_STATUS_META[b.status].label}
                </Badge>
              </CardHeader>

              <CardContent className="space-y-3">
                {/* Checklist */}
                <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  {meta.hasWaterMeter ? (
                    <div className="flex items-start gap-2">
                      {hasMissing ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      ) : (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      )}
                      <div>
                        <span className="font-medium text-slate-800">
                          Readings entered: {b.enteredReadings}/{b.totalMeters}
                        </span>
                        {hasMissing && (
                          <p className="text-[11px] text-amber-800">
                            Missing: {b.missingUnits.join(", ")}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Fixed maintenance register (no water meters)</span>
                    </div>
                  )}

                  <div className="flex items-start gap-2">
                    {hasHardBlock ? (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    )}
                    <span className={hasHardBlock ? "font-semibold text-red-700" : "text-slate-700"}>
                      {hasHardBlock
                        ? `Hard block — reading < previous on: ${b.negativeUnits.join(", ")}`
                        : "Zero negative-reading errors"}
                    </span>
                  </div>

                  {b.spikeUnits.length > 0 && (
                    <div className="flex items-start gap-2 text-amber-800">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>
                        Usage spike warning:{" "}
                        {b.spikeUnits.map((s) => `${s.unitNumber} (${s.units}u)`).join(", ")}
                      </span>
                    </div>
                  )}

                  {b.zeroMaintUnits.length > 0 && (
                    <div className="flex items-start gap-2 text-blue-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span>
                        ₹0 maintenance override: {b.zeroMaintUnits.join(", ")}
                      </span>
                    </div>
                  )}
                </div>

                {isApproved && (
                  <p className="text-[11px] text-emerald-800">
                    Approved by <strong>{b.approvedBy ?? "Admin"}</strong>
                    {b.approvedAt ? ` on ${formatDateDDMMYYYY(b.approvedAt)}` : ""} •{" "}
                    {b.receiptCount} frozen receipts generated.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Link href={`/billing/${activeCycle.id}/${b.block}`}>
                    <Button variant="outline" size="sm">
                      Review Grid
                      <ArrowRight className="h-3 w-3" />
                    </Button>
                  </Link>

                  <div className="flex items-center gap-2">
                    {isApproved ? (
                      <>
                        <Link href={`/invoices/${activeCycle.id}?block=${b.block}`}>
                          <Button variant="outline" size="sm">
                            <Printer className="h-3.5 w-3.5" />
                            Receipts
                          </Button>
                        </Link>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setUnlockError(null);
                            setUnlockReason("");
                            setUnlockModalBlock(b);
                          }}
                        >
                          <Unlock className="h-3.5 w-3.5" />
                          Unlock / Reopen
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        disabled={hasHardBlock}
                        onClick={() => {
                          setApproveError(null);
                          setSkipMissing(false);
                          setApproveNotes("");
                          setApproveModalBlock(b);
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve & Generate Invoices
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Approve Modal */}
      <Modal
        open={Boolean(approveModalBlock)}
        onClose={() => setApproveModalBlock(null)}
        title={
          approveModalBlock
            ? `Approve ${BLOCK_META[approveModalBlock.block].labelEn} (${activeCycle.label})`
            : ""
        }
        description="Approving locks this block from accidental editing, assigns sequential receipt numbers, and freezes invoice snapshots."
      >
        {approveModalBlock && (
          <div className="space-y-4">
            {approveModalBlock.missingUnits.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">
                  {approveModalBlock.missingUnits.length} unit(s) have missing meter readings:
                </p>
                <p className="mt-1">
                  {approveModalBlock.missingUnits.join(", ")}
                </p>
                <label className="mt-2.5 flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={skipMissing}
                    onChange={(e) => setSkipMissing(e.target.checked)}
                  />
                  Explicitly skip missing readings and approve with ₹0 water for those units
                </label>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Admin Approval Remark{" "}
                {approveModalBlock.missingUnits.length > 0 && (
                  <span className="text-red-600">* (required)</span>
                )}
              </label>
              <textarea
                rows={3}
                value={approveNotes}
                onChange={(e) => setApproveNotes(e.target.value)}
                placeholder="e.g., Verified readings against paper register."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
              />
            </div>

            {approveError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {approveError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setApproveModalBlock(null)}>
                Cancel
              </Button>
              <Button
                variant="success"
                onClick={handleConfirmApprove}
                disabled={approving}
              >
                {approving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating Receipts...
                  </>
                ) : (
                  "Confirm & Lock Block"
                )}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Unlock Modal */}
      <Modal
        open={Boolean(unlockModalBlock)}
        onClose={() => setUnlockModalBlock(null)}
        title={
          unlockModalBlock
            ? `Unlock ${BLOCK_META[unlockModalBlock.block].labelEn} for Editing`
            : ""
        }
        description="This action will be logged in the Audit Log. Re-approve after making corrections to refresh frozen receipt snapshots."
      >
        {unlockModalBlock && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Reason for reopening <span className="text-red-600">*</span>
              </label>
              <textarea
                rows={3}
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
                placeholder="e.g., Correcting meter reading typo for flat 302."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600"
              />
            </div>

            {unlockError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {unlockError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setUnlockModalBlock(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmUnlock}
                disabled={unlocking || unlockReason.trim().length < 3}
              >
                {unlocking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Unlocking...
                  </>
                ) : (
                  "Unlock Block"
                )}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
