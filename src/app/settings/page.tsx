"use client";

import * as React from "react";
import { AppShell } from "@/components/app-shell";
import { SettingsClient } from "@/components/settings-client";
import { useBillingStore } from "@/components/billing-store-provider";
import { resolveCycle } from "@/lib/local-store";

export default function SettingsPage() {
  const { db } = useBillingStore();
  const { activeCycle } = React.useMemo(() => resolveCycle(db, null), [db]);

  return (
    <AppShell activeCycleId={activeCycle?.id ?? null}>
      <SettingsClient initialSettings={db.settings} />
    </AppShell>
  );
}
