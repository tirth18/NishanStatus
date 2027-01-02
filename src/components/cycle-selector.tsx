"use client";

import * as React from "react";
import { Calendar } from "lucide-react";
import { MONTH_NAMES } from "@/lib/constants";
import { useBillingStore } from "./billing-store-provider";

interface CycleSelectorProps {
  activeCycleId: string;
  onSelectCycle: (cycleId: string) => void;
  id?: string;
}

interface PlannedMonth {
  year: number;
  month: number;
  label: string;
  key: string;
  exists: boolean;
}

/**
 * Grouped Month Selector showing:
 *  - 2026: December-26 only
 *  - 2027: January-27 through December-27
 * (plus any other custom months the user creates)
 *
 * Clicking any month automatically creates all blocks (A, B, C) & Shop Nishan
 * with basic unit details & carried-forward previous water readings if not yet created.
 */
export function CycleSelector({
  activeCycleId,
  onSelectCycle,
  id = "cycle-select",
}: CycleSelectorProps) {
  const { db, ensureCycle } = useBillingStore();

  const activeCycle = db.cycles.find((c) => c.id === activeCycleId) ?? null;
  const activeKey = activeCycle
    ? `${activeCycle.year}-${String(activeCycle.month).padStart(2, "0")}`
    : "2026-12";

  const groups = React.useMemo(() => {
    const existingSet = new Set(
      db.cycles.map((c) => `${c.year}-${String(c.month).padStart(2, "0")}`)
    );

    const byYear = new Map<number, PlannedMonth[]>();
    const addSlot = (year: number, month: number) => {
      const key = `${year}-${String(month).padStart(2, "0")}`;
      const list = byYear.get(year) ?? [];
      if (list.some((item) => item.key === key)) return;
      list.push({
        year,
        month,
        key,
        label: `${MONTH_NAMES[month - 1]}-${String(year).slice(-2)}`,
        exists: existingSet.has(key),
      });
      byYear.set(year, list);
    };

    // Year 2026: December only
    addSlot(2026, 12);

    // Year 2027: January to December
    for (let m = 1; m <= 12; m++) {
      addSlot(2027, m);
    }

    // Include any additional user-created cycles
    for (const c of db.cycles) {
      addSlot(c.year, c.month);
    }

    return [...byYear.entries()]
      .sort(([ya], [yb]) => ya - yb)
      .map(([year, items]) => ({
        year,
        items: items.sort((a, b) => a.month - b.month),
      }));
  }, [db.cycles]);

  return (
    <div className="flex items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
      <Calendar className="h-4 w-4 text-slate-500" />
      <label htmlFor={id} className="sr-only">
        Select Billing Month
      </label>
      <select
        id={id}
        value={activeKey}
        onChange={(e) => {
          const [yStr, mStr] = e.target.value.split("-");
          const year = Number(yStr);
          const month = Number(mStr);
          if (!year || !month) return;
          const cycleId = ensureCycle({ year, month });
          onSelectCycle(cycleId);
        }}
        className="bg-transparent text-sm font-semibold text-slate-900 outline-none"
      >
        {groups.map((g) => (
          <optgroup key={g.year} label={`Year ${g.year}`}>
            {g.items.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
