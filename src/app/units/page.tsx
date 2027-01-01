"use client";

import * as React from "react";
import { AppShell } from "@/components/app-shell";
import { UnitsClient } from "@/components/units-client";
import { useBillingStore } from "@/components/billing-store-provider";
import { getUnitDTOs, resolveCycle } from "@/lib/local-store";

export default function UnitsPage() {
  const { db } = useBillingStore();
  const units = React.useMemo(() => getUnitDTOs(db), [db]);
  const { activeCycle } = React.useMemo(() => resolveCycle(db, null), [db]);

  return (
    <AppShell activeCycleId={activeCycle?.id ?? null}>
      <UnitsClient initialUnits={units} />
    </AppShell>
  );
}
