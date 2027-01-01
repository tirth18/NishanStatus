"use client";

import * as React from "react";
import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { ApprovalsClient } from "@/components/approvals-client";
import { Button } from "@/components/ui/button";
import { useBillingStore } from "@/components/billing-store-provider";
import { computeApprovalsData, resolveCycle } from "@/lib/local-store";

function ApprovalsContent() {
  const searchParams = useSearchParams();
  const { db } = useBillingStore();
  const requestedCycleId = searchParams.get("cycleId");

  const { cycles, activeCycle } = React.useMemo(
    () => resolveCycle(db, requestedCycleId),
    [db, requestedCycleId]
  );
  const data = React.useMemo(
    () => (activeCycle ? computeApprovalsData(db, activeCycle.id) : null),
    [db, activeCycle]
  );

  if (cycles.length === 0 || !activeCycle || !data) {
    return (
      <AppShell>
        <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">No Billing Month Yet</h2>
          <p className="mt-2 text-xs text-slate-600">
            Create your first billing month from the Dashboard to review and approve bills.
          </p>
          <div className="mt-4">
            <Link href="/">
              <Button size="sm">Go to Dashboard</Button>
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell activeCycleId={activeCycle.id}>
      <ApprovalsClient
        cycles={cycles.map((c) => ({ id: c.id, label: c.label }))}
        activeCycle={{
          id: activeCycle.id,
          label: activeCycle.label,
          billingDate: activeCycle.billingDate,
        }}
        priorCycleLabel={data.priorCycleLabel}
        blocks={data.blocks}
      />
    </AppShell>
  );
}

export default function ApprovalsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-600">
          Loading approvals...
        </div>
      }
    >
      <ApprovalsContent />
    </Suspense>
  );
}
