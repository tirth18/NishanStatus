"use client";

import * as React from "react";
import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { BillingGridClient } from "@/components/billing-grid-client";
import { useBillingStore } from "@/components/billing-store-provider";
import { parseBlockParam } from "@/lib/constants";
import { computeBlockBillingData } from "@/lib/local-store";

function BlockBillingContent() {
  const params = useParams<{ cycleId: string; block: string }>();
  const searchParams = useSearchParams();
  const { db } = useBillingStore();

  const block = parseBlockParam(params.block ?? "") ?? "BLOCK_A";
  const initialEditMode = searchParams.get("edit") === "1";

  const data = React.useMemo(
    () => computeBlockBillingData(db, params.cycleId, block),
    [db, params.cycleId, block]
  );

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
      <BillingGridClient
        cycle={data.cycle}
        block={data.block}
        approval={data.approval}
        initialRows={data.rows}
        initialEditMode={initialEditMode}
      />
    </AppShell>
  );
}

export default function BlockBillingPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-600">
          Loading billing grid...
        </div>
      }
    >
      <BlockBillingContent />
    </Suspense>
  );
}
