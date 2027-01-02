"use client";

import * as React from "react";
import type {
  BillingDatabase,
  BlockType,
  PaymentMode,
  SocietySettingsDTO,
  UnitItemDTO,
} from "@/lib/types";
import {
  createCleanDatabase,
  createEmptyDatabase,
} from "@/lib/seed-data";
import {
  LOCAL_STORAGE_KEY,
  applyPreviousReadingsInDb,
  applySpreadsheetRowsInDb,
  approveBlocksInDb,
  createCycleInDb,
  createUnitInDb,
  loadDatabaseFromStorage,
  repairZeroMaintenanceInDb,
  saveDatabaseToStorage,
  unlockBlockInDb,
  updateBillInDb,
  updateSettingsInDb,
  updateUnitInDb,
  type PdfReadingApplyRow,
} from "@/lib/local-store";

interface BillingStoreContextValue {
  db: BillingDatabase;
  hydrated: boolean;
  createCycle: (input: { year: number; month: number; waterRate: number }) => {
    ok: boolean;
    cycleId?: string;
    error?: string;
  };
  ensureCycle: (input: { year: number; month: number }) => string;
  updateBill: (
    billId: string,
    patch: {
      maintenanceAmount: number;
      shareContribution: number;
      transferFee: number;
      meterServiceCharge: number;
      penalty: number;
      shareTransferFee: number;
      otherCharge: number;
      remarks: string | null;
      reviewFlag: boolean;
      readings: Array<{
        readingId: string;
        previousReading: number;
        currentReading: number | null;
        isMeterReset: boolean;
      }>;
      payments: Array<{
        mode: PaymentMode;
        amount: number;
        paidDate: string | null;
        chequeNo: string | null;
        bankName: string | null;
        branchName: string | null;
        referenceNo: string | null;
      }>;
    }
  ) => { ok: boolean; error?: string };
  approveBlocks: (input: {
    cycleId: string;
    blocks: BlockType[];
    allowSkipMissing?: boolean;
    notes?: string;
  }) => { ok: boolean; error?: string };
  unlockBlock: (input: {
    cycleId: string;
    block: BlockType;
    reason: string;
  }) => void;
  createUnit: (input: {
    block: BlockType;
    srNo: number;
    unitNumber: string;
    ownerName: string;
    phone: string | null;
    hasWaterMeter: boolean;
    defaultMaintenance: number;
    meterCount: number;
  }) => { ok: boolean; unit?: UnitItemDTO; error?: string };
  updateUnit: (
    unitId: string,
    patch: {
      srNo?: number;
      unitNumber?: string;
      ownerName?: string;
      phone?: string | null;
      defaultMaintenance?: number;
      isActive?: boolean;
      addMeterLabel?: string;
      removeMeterId?: string;
    }
  ) => { ok: boolean; unit?: UnitItemDTO; error?: string };
  updateSettings: (settings: SocietySettingsDTO) => void;
  applyPreviousReadingsFromPdf: (
    cycleId: string,
    rows: PdfReadingApplyRow[]
  ) => { updatedCount: number; skippedLockedCount: number };
  applySpreadsheetRows: (
    cycleId: string,
    rows: Array<{
      block: BlockType;
      unitNumber: string;
      meterLabel: string;
      currentReading: number | null;
      previousReading?: number | null;
      maintenanceAmount: number | null;
      remarks: string | null;
    }>
  ) => { updatedCount: number; skippedLockedCount: number };
  importFullBackup: (backup: BillingDatabase) => { ok: boolean; error?: string };
  clearBillingData: () => void;
  clearAllData: () => void;
  removeBrowserData: () => void;
  resetToDemoData: () => void;
}

const BillingStoreContext = React.createContext<BillingStoreContextValue | null>(
  null
);

export function BillingStoreProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [db, setDb] = React.useState<BillingDatabase>(() =>
    createCleanDatabase()
  );
  const [hydrated, setHydrated] = React.useState(false);
  const dbRef = React.useRef<BillingDatabase>(db);

  React.useEffect(() => {
    const loaded = loadDatabaseFromStorage();
    dbRef.current = loaded;
    setDb(loaded);
    setHydrated(true);
  }, []);

  const commit = React.useCallback((next: BillingDatabase) => {
    dbRef.current = next;
    setDb(next);
    saveDatabaseToStorage(next);
  }, []);

  const value = React.useMemo<BillingStoreContextValue>(
    () => ({
      db,
      hydrated,
      createCycle: (input) => {
        const res = createCycleInDb(dbRef.current, input);
        if (res.error) return { ok: false, error: res.error };
        commit(res.db);
        return { ok: true, cycleId: res.cycle.id };
      },
      ensureCycle: ({ year, month }) => {
        const existing = dbRef.current.cycles.find(
          (c) => c.year === year && c.month === month
        );
        if (existing) {
          const repaired = repairZeroMaintenanceInDb(dbRef.current);
          if (repaired.changed) commit(repaired.db);
          return existing.id;
        }
        const res = createCycleInDb(dbRef.current, {
          year,
          month,
          waterRate: dbRef.current.settings.defaultWaterRate,
        });
        const repaired = repairZeroMaintenanceInDb(res.db);
        commit(repaired.db);
        return res.cycle.id;
      },
      updateBill: (billId, patch) => {
        const res = updateBillInDb(dbRef.current, billId, patch);
        if (res.error) return { ok: false, error: res.error };
        commit(res.db);
        return { ok: true };
      },
      approveBlocks: (input) => {
        const res = approveBlocksInDb(dbRef.current, input);
        if (res.error) return { ok: false, error: res.error };
        commit(res.db);
        return { ok: true };
      },
      unlockBlock: (input) => {
        const next = unlockBlockInDb(dbRef.current, input);
        commit(next);
      },
      createUnit: (input) => {
        const res = createUnitInDb(dbRef.current, input);
        if (res.error) return { ok: false, error: res.error };
        commit(res.db);
        return { ok: true, unit: res.unit };
      },
      updateUnit: (unitId, patch) => {
        const res = updateUnitInDb(dbRef.current, unitId, patch);
        if (res.error) return { ok: false, error: res.error };
        commit(res.db);
        return { ok: true, unit: res.unit };
      },
      updateSettings: (settings) => {
        commit(updateSettingsInDb(dbRef.current, settings));
      },
      applyPreviousReadingsFromPdf: (cycleId, rows) => {
        const res = applyPreviousReadingsInDb(dbRef.current, cycleId, rows);
        commit(res.db);
        return {
          updatedCount: res.updatedCount,
          skippedLockedCount: res.skippedLockedCount,
        };
      },
      applySpreadsheetRows: (cycleId, rows) => {
        const res = applySpreadsheetRowsInDb(dbRef.current, cycleId, rows);
        commit(res.db);
        return {
          updatedCount: res.updatedCount,
          skippedLockedCount: res.skippedLockedCount,
        };
      },
      importFullBackup: (backup) => {
        if (
          !backup ||
          backup.version !== 1 ||
          !Array.isArray(backup.units) ||
          !Array.isArray(backup.cycles) ||
          !Array.isArray(backup.bills)
        ) {
          return { ok: false, error: "Invalid backup JSON file format." };
        }
        const repaired = repairZeroMaintenanceInDb(backup);
        commit(repaired.db);
        return { ok: true };
      },
      clearBillingData: () => {
        const cur = dbRef.current;
        commit({
          ...cur,
          cycles: [],
          approvals: [],
          bills: [],
          readings: [],
          payments: [],
          receipts: [],
          auditLogs: [],
        });
      },
      clearAllData: () => {
        commit(createEmptyDatabase());
      },
      removeBrowserData: () => {
        if (typeof window !== "undefined") {
          try {
            window.localStorage.removeItem(LOCAL_STORAGE_KEY);
            window.localStorage.removeItem("nishan_billing_db_v1");
          } catch {
            // ignore storage errors
          }
        }
        const empty = createEmptyDatabase();
        dbRef.current = empty;
        setDb(empty);
      },
      resetToDemoData: () => {
        commit(createCleanDatabase());
      },
    }),
    [db, hydrated, commit]
  );

  return (
    <BillingStoreContext.Provider value={value}>
      {children}
    </BillingStoreContext.Provider>
  );
}

export function useBillingStore(): BillingStoreContextValue {
  const ctx = React.useContext(BillingStoreContext);
  if (!ctx) {
    throw new Error("useBillingStore must be used inside BillingStoreProvider");
  }
  return ctx;
}
