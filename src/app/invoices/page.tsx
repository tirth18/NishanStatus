"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { useBillingStore } from "@/components/billing-store-provider";
import { resolveCycle } from "@/lib/local-store";

export default function InvoicesIndexPage() {
  const router = useRouter();
  const { db, hydrated } = useBillingStore();

  React.useEffect(() => {
    if (!hydrated) return;
    const { activeCycle } = resolveCycle(db, null);
    if (activeCycle) {
      router.replace(`/invoices/${activeCycle.id}`);
    }
  }, [db, hydrated, router]);

  if (hydrated && db.cycles.length === 0) {
    return (
      <AppShell>
        <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">No Invoices Yet</h2>
          <p className="mt-2 text-xs text-slate-600">
            Create your first billing month from the Dashboard to generate Gujarati receipts.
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
    <AppShell>
      <div className="p-8 text-center text-sm text-slate-600">
        Opening receipts...
      </div>
    </AppShell>
  );
}
