"use client";

import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { ImportClient } from "@/components/import-client";
import { useBillingStore } from "@/components/billing-store-provider";
import { resolveCycle } from "@/lib/local-store";

function ImportContent() {
  const searchParams = useSearchParams();
  const { db } = useBillingStore();
  const requestedCycleId = searchParams.get("cycleId");
  const { activeCycle } = React.useMemo(
    () => resolveCycle(db, requestedCycleId),
    [db, requestedCycleId]
  );

  return (
    <AppShell activeCycleId={activeCycle?.id ?? null}>
      <ImportClient defaultCycleId={activeCycle?.id ?? ""} />
    </AppShell>
  );
}

export default function ImportPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-600">
          Loading importer...
        </div>
      }
    >
      <ImportContent />
    </Suspense>
  );
}
