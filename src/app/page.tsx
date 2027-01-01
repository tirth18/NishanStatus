"use client";

import * as React from "react";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Calendar, FileUp, Loader2, Plus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { DashboardClient } from "@/components/dashboard-client";
import { useBillingStore } from "@/components/billing-store-provider";
import { PdfReadingUploadModal } from "@/components/pdf-reading-upload-modal";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { MONTH_NAMES } from "@/lib/constants";
import { computeCycleDashboardData, resolveCycle } from "@/lib/local-store";

function EmptyDashboardState() {
  const router = useRouter();
  const { db, createCycle } = useBillingStore();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [pdfModalOpen, setPdfModalOpen] = React.useState(false);
  const [newMonth, setNewMonth] = React.useState(12);
  const [newYear, setNewYear] = React.useState(2026);
  const [newRate, setNewRate] = React.useState(db.settings.defaultWaterRate);
  const [creating, setCreating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    const res = createCycle({
      year: Number(newYear),
      month: Number(newMonth),
      waterRate: Number(newRate),
    });
    setCreating(false);
    if (!res.ok || !res.cycleId) {
      setError(res.error ?? "Failed to create billing month.");
      return;
    }
    setCreateOpen(false);
    router.push(`/?cycleId=${res.cycleId}`);
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-800">
          <Calendar className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">
          All Billing Data Cleared — Ready to Start
        </h1>
        <p className="font-gu mt-1 text-sm text-slate-600">
          {db.settings.societyNameGu}
        </p>
        <p className="mt-2 text-xs text-slate-500">
          <strong>{db.units.length}</strong> units ready • <strong>0</strong> billing cycles •{" "}
          <strong>0</strong> readings • <strong>0</strong> payments •{" "}
          <strong>0</strong> receipts.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Billing Month (e.g. December-26)
          </Button>
          <Button variant="outline" onClick={() => setPdfModalOpen(true)}>
            <FileUp className="h-4 w-4 text-blue-800" />
            Upload Prev. Month PDF
          </Button>
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Billing Month"
        description="Creates a clean empty billing month for all active flats and shops."
      >
        <form onSubmit={handleCreate} className="space-y-4">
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

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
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
              ) : (
                `Create ${MONTH_NAMES[newMonth - 1]}-${String(newYear).slice(-2)}`
              )}
            </Button>
          </div>
        </form>
      </Modal>

      <PdfReadingUploadModal
        open={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        targetCycleId=""
      />
    </AppShell>
  );
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const { db } = useBillingStore();
  const requestedCycleId = searchParams.get("cycleId");

  const { cycles, activeCycle } = React.useMemo(
    () => resolveCycle(db, requestedCycleId),
    [db, requestedCycleId]
  );

  const dashboard = React.useMemo(
    () => (activeCycle ? computeCycleDashboardData(db, activeCycle.id) : null),
    [db, activeCycle]
  );

  if (cycles.length === 0 || !activeCycle || !dashboard) {
    return <EmptyDashboardState />;
  }

  return (
    <AppShell activeCycleId={activeCycle.id}>
      <DashboardClient
        cycles={cycles.map((c) => ({
          id: c.id,
          year: c.year,
          month: c.month,
          label: c.label,
          billingDate: c.billingDate,
          waterRate: c.waterRate,
        }))}
        activeCycle={dashboard.cycle}
        summaries={dashboard.summaries}
        grandTotal={dashboard.grandTotal}
        alerts={dashboard.alerts}
        defaultWaterRate={db.settings.defaultWaterRate}
      />
    </AppShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-600">
          Loading Nishan Status Billing...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
