"use client";

import * as React from "react";
import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { InvoicesClient } from "@/components/invoices-client";
import { useBillingStore } from "@/components/billing-store-provider";
import { parseBlockParam } from "@/lib/constants";
import { computeCycleReceiptsData, getSortedCycles } from "@/lib/local-store";

function InvoicesContent() {
  const params = useParams<{ cycleId: string }>();
  const searchParams = useSearchParams();
  const { db } = useBillingStore();

  const cycles = React.useMemo(() => getSortedCycles(db), [db]);
  const data = React.useMemo(
    () => computeCycleReceiptsData(db, params.cycleId),
    [db, params.cycleId]
  );

  const rawBlock = searchParams.get("block");
  const initialBlock = rawBlock
    ? parseBlockParam(rawBlock) ?? "BLOCK_A"
    : "BLOCK_A";

  if (!data) {
    return (
      <AppShell>
        <div className="p-8 text-center text-sm text-slate-600">
          Billing cycle not found.
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell activeCycleId={data.cycle.id}>
      <InvoicesClient
        cycles={cycles.map((c) => ({ id: c.id, label: c.label }))}
        activeCycle={{
          id: data.cycle.id,
          label: data.cycle.label,
          billingDate: data.cycle.billingDate,
        }}
        settings={data.settings}
        approvals={data.approvals}
        receipts={data.receipts}
        initialBlock={initialBlock}
      />
    </AppShell>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-600">
          Loading invoices...
        </div>
      }
    >
      <InvoicesContent />
    </Suspense>
  );
}
