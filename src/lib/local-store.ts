import type {
  AlertItem,
  ApprovalStatus,
  BillingCycleRecord,
  BillingDatabase,
  BillingGridRowDTO,
  BlockSummaryRow,
  BlockType,
  PaymentMode,
  PdfEmbeddedPayload,
  ReceiptViewDTO,
  SocietySettingsDTO,
  UnitItemDTO,
} from "./types";
import { createCleanDatabase } from "./seed-data";
import {
  BLOCK_META,
  BLOCK_ORDER,
  USAGE_SPIKE_THRESHOLD,
} from "./constants";
import {
  calculateMeterReading,
  calculateMonthlyBill,
  sumOtherFees,
} from "./billing";
import {
  formatReceiptBatchPrefix,
  getCycleLabels,
} from "./format";

export const LOCAL_STORAGE_KEY = "nishan_billing_db_v2";

function getOfficialMaintenanceMap(): Map<string, number> {
  const seed = createCleanDatabase();
  return new Map(
    seed.units.map((u) => [
      `${u.block}::${u.unitNumber.trim().toUpperCase()}`,
      u.defaultMaintenance,
    ])
  );
}

/**
 * Automatically ensures fixed maintenance amounts are never accidentally ₹0:
 *  - Repairs any unit missing defaultMaintenance using official Nishan Status values.
 *  - For unapproved 2027+ cycles, fills any bill with maintenanceAmount === 0 (and no
 *    advance/exemption remark) using the latest prior month's positive maintenance,
 *    unit defaultMaintenance, or official Nishan Status maintenance.
 *  - NEVER modifies approved blocks or December-26 readings/amounts/approvals.
 */
export function repairZeroMaintenanceInDb(db: BillingDatabase): {
  db: BillingDatabase;
  changed: boolean;
} {
  const officialMap = getOfficialMaintenanceMap();
  let changed = false;

  const fixedUnits = db.units.map((u) => {
    if (u.defaultMaintenance > 0) return u;
    const official =
      officialMap.get(`${u.block}::${u.unitNumber.trim().toUpperCase()}`) ?? 0;
    if (official > 0) {
      changed = true;
      return { ...u, defaultMaintenance: official };
    }
    return u;
  });

  const unitMap = new Map(fixedUnits.map((u) => [u.id, u]));
  const approvedSet = new Set(
    db.approvals
      .filter((a) => a.status === "APPROVED")
      .map((a) => `${a.cycleId}::${a.block}`)
  );

  // Build fallback positive maintenance from latest cycle <= 2026-12 (e.g., December-26)
  const dec26First = [...db.cycles]
    .filter((c) => c.year <= 2026)
    .sort((a, b) => (a.year !== b.year ? b.year - a.year : b.month - a.month))[0];
  const priorMaintByUnit = new Map<string, number>();
  if (dec26First) {
    for (const b of db.bills) {
      if (b.cycleId === dec26First.id && b.maintenanceAmount > 0) {
        priorMaintByUnit.set(b.unitId, b.maintenanceAmount);
      }
    }
  }

  const cycleById = new Map(db.cycles.map((c) => [c.id, c]));

  const fixedBills = db.bills.map((b) => {
    const cycle = cycleById.get(b.cycleId);
    if (!cycle || cycle.year < 2027) return b;
    const unit = unitMap.get(b.unitId);
    if (!unit) return b;
    if (approvedSet.has(`${b.cycleId}::${unit.block}`)) return b;
    if (b.maintenanceAmount > 0) return b;
    if (b.remarks && b.remarks.trim().length > 0) return b;

    const official =
      officialMap.get(`${unit.block}::${unit.unitNumber.trim().toUpperCase()}`) ?? 0;
    const targetMaint =
      priorMaintByUnit.get(unit.id) ??
      (unit.defaultMaintenance > 0 ? unit.defaultMaintenance : official);

    if (targetMaint <= 0) return b;
    changed = true;
    const otherFees = sumOtherFees(b);
    return {
      ...b,
      maintenanceAmount: targetMaint,
      totalAmount: b.waterAmount + targetMaint + otherFees,
    };
  });

  if (!changed) return { db, changed: false };
  return {
    db: { ...db, units: fixedUnits, bills: fixedBills },
    changed: true,
  };
}

function uid(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadDatabaseFromStorage(): BillingDatabase {
  if (typeof window === "undefined") {
    return createCleanDatabase();
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const clean = createCleanDatabase();
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(clean));
      return clean;
    }
    const parsed = JSON.parse(raw) as Partial<BillingDatabase>;
    if (
      parsed &&
      parsed.version === 1 &&
      Array.isArray(parsed.units) &&
      Array.isArray(parsed.cycles) &&
      Array.isArray(parsed.bills)
    ) {
      const repaired = repairZeroMaintenanceInDb(parsed as BillingDatabase);
      if (repaired.changed) {
        try {
          window.localStorage.setItem(
            LOCAL_STORAGE_KEY,
            JSON.stringify(repaired.db)
          );
        } catch {
          // ignore quota error
        }
      }
      return repaired.db;
    }
  } catch {
    // Fallback to clean state if storage is corrupted or blocked
  }
  const clean = createCleanDatabase();
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore quota error
  }
  return clean;
}

export function saveDatabaseToStorage(db: BillingDatabase): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.warn("Could not save to localStorage:", err);
  }
}

export function getSortedCycles(db: BillingDatabase): BillingCycleRecord[] {
  return [...db.cycles].sort((a, b) =>
    a.year !== b.year ? b.year - a.year : b.month - a.month
  );
}

export function resolveCycle(
  db: BillingDatabase,
  requestedCycleId?: string | null
): { cycles: BillingCycleRecord[]; activeCycle: BillingCycleRecord | null } {
  const cycles = getSortedCycles(db);
  if (cycles.length === 0) return { cycles: [], activeCycle: null };
  if (requestedCycleId) {
    const found = cycles.find((c) => c.id === requestedCycleId);
    if (found) return { cycles, activeCycle: found };
  }
  const dec26 = cycles.find((c) => c.label === "December-26");
  return { cycles, activeCycle: dec26 ?? cycles[0] };
}

export function getUnitDTOs(db: BillingDatabase): UnitItemDTO[] {
  return [...db.units]
    .sort((a, b) => {
      const bi = BLOCK_ORDER.indexOf(a.block) - BLOCK_ORDER.indexOf(b.block);
      if (bi !== 0) return bi;
      if (a.srNo !== b.srNo) return a.srNo - b.srNo;
      return a.unitNumber.localeCompare(b.unitNumber);
    })
    .map((u) => ({
      id: u.id,
      block: u.block,
      srNo: u.srNo,
      unitNumber: u.unitNumber,
      ownerName: u.ownerName,
      phone: u.phone,
      hasWaterMeter: u.hasWaterMeter,
      defaultMaintenance: u.defaultMaintenance,
      isActive: u.isActive,
      meters: db.meters
        .filter((m) => m.unitId === u.id)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((m) => ({
          id: m.id,
          meterLabel: m.meterLabel,
          sortOrder: m.sortOrder,
        })),
    }));
}

export function computeCycleDashboardData(db: BillingDatabase, cycleId: string) {
  const cycle = db.cycles.find((c) => c.id === cycleId);
  if (!cycle) return null;

  const unitMap = new Map(db.units.map((u) => [u.id, u]));
  const meterMap = new Map(db.meters.map((m) => [m.id, m]));
  const cycleBills = db.bills.filter((b) => b.cycleId === cycleId);

  const summaries: BlockSummaryRow[] = [];
  const alerts: AlertItem[] = [];

  for (const block of BLOCK_ORDER) {
    const approval = db.approvals.find(
      (a) => a.cycleId === cycleId && a.block === block
    );
    const bills = cycleBills.filter((b) => unitMap.get(b.unitId)?.block === block);

    let enteredReadings = 0;
    let totalMeters = 0;
    let missingReadings = 0;
    let negativeErrors = 0;
    let spikeWarnings = 0;
    let zeroMaintCount = 0;
    let waterUnits = 0;
    let waterAmount = 0;
    let maintenanceAmount = 0;
    let otherFees = 0;
    let totalBilled = 0;
    let upiPaid = 0;
    let cashPaid = 0;
    let chequePaid = 0;

    for (const bill of bills) {
      const unit = unitMap.get(bill.unitId);
      if (!unit) continue;
      const billOther = sumOtherFees(bill);
      maintenanceAmount += bill.maintenanceAmount;
      otherFees += billOther;
      waterUnits += bill.totalWaterUnits;
      waterAmount += bill.waterAmount;
      totalBilled += bill.totalAmount;

      if (bill.maintenanceAmount === 0) {
        zeroMaintCount++;
        alerts.push({
          severity: "info",
          block,
          unitNumber: unit.unitNumber,
          message: `Maintenance overridden to ₹0${bill.remarks ? ` (${bill.remarks})` : ""}.`,
        });
      }

      if (bill.reviewFlag) {
        alerts.push({
          severity: "warning",
          block,
          unitNumber: unit.unitNumber,
          message: bill.remarks || "Flagged for review before approval.",
        });
      }

      const billReadings = db.readings
        .filter((r) => r.billId === bill.id)
        .sort(
          (a, b) =>
            (meterMap.get(a.meterId)?.sortOrder ?? 0) -
            (meterMap.get(b.meterId)?.sortOrder ?? 0)
        );

      for (const r of billReadings) {
        totalMeters++;
        const meterLabel = meterMap.get(r.meterId)?.meterLabel ?? "Meter";
        const calc = calculateMeterReading({
          previousReading: r.previousReading,
          currentReading: r.currentReading,
          isMeterReset: r.isMeterReset,
          rate: r.rate,
        });
        if (calc.status === "PENDING") {
          missingReadings++;
        } else if (calc.status === "NEGATIVE_ERROR") {
          enteredReadings++;
          negativeErrors++;
          alerts.push({
            severity: "error",
            block,
            unitNumber: unit.unitNumber,
            message: `${meterLabel}: ${calc.errorMessage}`,
          });
        } else {
          enteredReadings++;
          if (
            calc.status === "SPIKE_WARNING" &&
            (calc.unitsUsed ?? 0) > USAGE_SPIKE_THRESHOLD
          ) {
            spikeWarnings++;
            alerts.push({
              severity: "warning",
              block,
              unitNumber: unit.unitNumber,
              message: `${meterLabel}: High usage (${calc.unitsUsed} units).`,
            });
          }
        }
      }

      const billPayments = db.payments.filter((p) => p.billId === bill.id);
      for (const p of billPayments) {
        if (p.mode === "UPI") upiPaid += p.amount;
        else if (p.mode === "CASH") cashPaid += p.amount;
        else if (p.mode === "CHEQUE") chequePaid += p.amount;
      }
    }

    if (missingReadings > 0) {
      alerts.push({
        severity: "warning",
        block,
        unitNumber: `${missingReadings} pending`,
        message: `${missingReadings} meter reading${missingReadings > 1 ? "s" : ""} still pending entry.`,
      });
    }

    const totalCollected = upiPaid + cashPaid + chequePaid;
    summaries.push({
      block,
      unitCount: bills.length,
      enteredReadings,
      totalMeters,
      missingReadings,
      negativeErrors,
      spikeWarnings,
      zeroMaintCount,
      waterUnits,
      waterAmount,
      maintenanceAmount,
      otherFees,
      totalBilled,
      upiPaid,
      cashPaid,
      chequePaid,
      totalCollected,
      pendingBalance: Math.max(0, totalBilled - totalCollected),
      status: approval?.status ?? "DRAFT",
      approvedAt: approval?.approvedAt ?? null,
      approvedBy: approval?.approvedBy ?? null,
      notes: approval?.notes ?? null,
    });
  }

  const grandTotal: BlockSummaryRow = summaries.reduce(
    (acc, row) => ({
      block: "BLOCK_A",
      unitCount: acc.unitCount + row.unitCount,
      enteredReadings: acc.enteredReadings + row.enteredReadings,
      totalMeters: acc.totalMeters + row.totalMeters,
      missingReadings: acc.missingReadings + row.missingReadings,
      negativeErrors: acc.negativeErrors + row.negativeErrors,
      spikeWarnings: acc.spikeWarnings + row.spikeWarnings,
      zeroMaintCount: acc.zeroMaintCount + row.zeroMaintCount,
      waterUnits: acc.waterUnits + row.waterUnits,
      waterAmount: acc.waterAmount + row.waterAmount,
      maintenanceAmount: acc.maintenanceAmount + row.maintenanceAmount,
      otherFees: acc.otherFees + row.otherFees,
      totalBilled: acc.totalBilled + row.totalBilled,
      upiPaid: acc.upiPaid + row.upiPaid,
      cashPaid: acc.cashPaid + row.cashPaid,
      chequePaid: acc.chequePaid + row.chequePaid,
      totalCollected: acc.totalCollected + row.totalCollected,
      pendingBalance: acc.pendingBalance + row.pendingBalance,
      status: summaries.every((s) => s.status === "APPROVED")
        ? "APPROVED"
        : summaries.some((s) => s.status === "PENDING_REVIEW")
          ? "PENDING_REVIEW"
          : "DRAFT",
      approvedAt: null,
      approvedBy: null,
      notes: null,
    }),
    {
      block: "BLOCK_A" as BlockType,
      unitCount: 0,
      enteredReadings: 0,
      totalMeters: 0,
      missingReadings: 0,
      negativeErrors: 0,
      spikeWarnings: 0,
      zeroMaintCount: 0,
      waterUnits: 0,
      waterAmount: 0,
      maintenanceAmount: 0,
      otherFees: 0,
      totalBilled: 0,
      upiPaid: 0,
      cashPaid: 0,
      chequePaid: 0,
      totalCollected: 0,
      pendingBalance: 0,
      status: "DRAFT" as ApprovalStatus,
      approvedAt: null,
      approvedBy: null,
      notes: null,
    }
  );

  return { cycle, summaries, grandTotal, alerts };
}

export function computeBlockBillingData(
  db: BillingDatabase,
  cycleId: string,
  block: BlockType
) {
  const cycle = db.cycles.find((c) => c.id === cycleId);
  if (!cycle) return null;

  const approval = db.approvals.find(
    (a) => a.cycleId === cycleId && a.block === block
  );

  const prevMonth = cycle.month === 1 ? 12 : cycle.month - 1;
  const prevYear = cycle.month === 1 ? cycle.year - 1 : cycle.year;
  const priorCycle = db.cycles.find(
    (c) => c.year === prevYear && c.month === prevMonth
  );

  const priorUnitsByMeterId = new Map<string, number | null>();
  if (priorCycle) {
    const priorBills = db.bills.filter((b) => b.cycleId === priorCycle.id);
    const priorBillIds = new Set(priorBills.map((b) => b.id));
    for (const r of db.readings) {
      if (priorBillIds.has(r.billId)) {
        priorUnitsByMeterId.set(r.meterId, r.unitsUsed);
      }
    }
  }

  const unitMap = new Map(db.units.map((u) => [u.id, u]));
  const meterMap = new Map(db.meters.map((m) => [m.id, m]));
  const receiptByBill = new Map(db.receipts.map((r) => [r.billId, r]));

  const rows: BillingGridRowDTO[] = db.bills
    .filter(
      (b) => b.cycleId === cycleId && unitMap.get(b.unitId)?.block === block
    )
    .sort((a, b) => {
      const ua = unitMap.get(a.unitId)!;
      const ub = unitMap.get(b.unitId)!;
      if (ua.srNo !== ub.srNo) return ua.srNo - ub.srNo;
      return ua.unitNumber.localeCompare(ub.unitNumber);
    })
    .map((b) => {
      const unit = unitMap.get(b.unitId)!;
      const billReadings = db.readings
        .filter((r) => r.billId === b.id)
        .sort(
          (x, y) =>
            (meterMap.get(x.meterId)?.sortOrder ?? 0) -
            (meterMap.get(y.meterId)?.sortOrder ?? 0)
        );
      const billPayments = db.payments.filter((p) => p.billId === b.id);
      const rcpt = receiptByBill.get(b.id);

      return {
        billId: b.id,
        unitId: b.unitId,
        srNo: unit.srNo,
        unitNumber: unit.unitNumber,
        ownerName: unit.ownerName,
        phone: unit.phone,
        hasWaterMeter: unit.hasWaterMeter,
        defaultMaintenance: unit.defaultMaintenance,
        maintenanceAmount: b.maintenanceAmount,
        shareContribution: b.shareContribution,
        transferFee: b.transferFee,
        meterServiceCharge: b.meterServiceCharge,
        penalty: b.penalty,
        shareTransferFee: b.shareTransferFee,
        otherCharge: b.otherCharge,
        totalWaterUnits: b.totalWaterUnits,
        waterAmount: b.waterAmount,
        totalAmount: b.totalAmount,
        remarks: b.remarks,
        reviewFlag: b.reviewFlag,
        status: b.status,
        receiptNo: rcpt?.receiptNo ?? null,
        readings: billReadings.map((r) => {
          const m = meterMap.get(r.meterId);
          return {
            readingId: r.id,
            meterId: r.meterId,
            meterLabel: m?.meterLabel ?? "Meter 1",
            sortOrder: m?.sortOrder ?? 1,
            previousReading: r.previousReading,
            currentReading: r.currentReading,
            isMeterReset: r.isMeterReset,
            unitsUsed: r.unitsUsed,
            rate: r.rate,
            amount: r.amount,
            priorMonthUnits: priorUnitsByMeterId.get(r.meterId) ?? null,
          };
        }),
        payments: billPayments.map((p) => ({
          id: p.id,
          mode: p.mode,
          amount: p.amount,
          paidDate: p.paidDate,
          chequeNo: p.chequeNo,
          bankName: p.bankName,
          branchName: p.branchName,
          referenceNo: p.referenceNo,
        })),
      };
    });

  return {
    cycle,
    block,
    approval: {
      status: approval?.status ?? ("DRAFT" as ApprovalStatus),
      approvedAt: approval?.approvedAt ?? null,
      approvedBy: approval?.approvedBy ?? null,
      notes: approval?.notes ?? null,
      receiptBatchPrefix: approval?.receiptBatchPrefix ?? null,
    },
    priorCycleLabel: priorCycle?.label ?? null,
    rows,
  };
}

export function computeCycleReceiptsData(db: BillingDatabase, cycleId: string) {
  const cycle = db.cycles.find((c) => c.id === cycleId);
  if (!cycle) return null;

  const unitMap = new Map(db.units.map((u) => [u.id, u]));
  const meterMap = new Map(db.meters.map((m) => [m.id, m]));
  const receiptByBill = new Map(db.receipts.map((r) => [r.billId, r]));

  const approvalMap = new Map<BlockType, ApprovalStatus>();
  for (const a of db.approvals) {
    if (a.cycleId === cycleId) {
      approvalMap.set(a.block, a.status);
    }
  }

  const receipts: ReceiptViewDTO[] = db.bills
    .filter((b) => b.cycleId === cycleId && unitMap.has(b.unitId))
    .sort((a, b) => {
      const ua = unitMap.get(a.unitId)!;
      const ub = unitMap.get(b.unitId)!;
      const bi = BLOCK_ORDER.indexOf(ua.block) - BLOCK_ORDER.indexOf(ub.block);
      if (bi !== 0) return bi;
      return ua.srNo - ub.srNo;
    })
    .map((bill) => {
      const unit = unitMap.get(bill.unitId)!;
      const rcpt = receiptByBill.get(bill.id);
      const isApproved =
        approvalMap.get(unit.block) === "APPROVED" && Boolean(rcpt);
      const billReadings = db.readings
        .filter((r) => r.billId === bill.id)
        .sort(
          (x, y) =>
            (meterMap.get(x.meterId)?.sortOrder ?? 0) -
            (meterMap.get(y.meterId)?.sortOrder ?? 0)
        );
      const billPayments = db.payments.filter((p) => p.billId === bill.id);
      const totalPaid = billPayments.reduce((sum, p) => sum + p.amount, 0);

      return {
        billId: bill.id,
        block: unit.block,
        srNo: unit.srNo,
        unitNumber: unit.unitNumber,
        ownerName: unit.ownerName,
        phone: unit.phone,
        hasWaterMeter: unit.hasWaterMeter,
        isApproved,
        receiptNo: rcpt?.receiptNo ?? "DRAFT",
        receiptDate: rcpt?.receiptDate ?? cycle.billingDate,
        monthLabelGu: rcpt?.monthLabelGu ?? cycle.monthCodeGu,
        shareContribution: bill.shareContribution,
        transferFee: bill.transferFee,
        maintenanceAmount: bill.maintenanceAmount,
        waterAmount: bill.waterAmount,
        meterServiceCharge: bill.meterServiceCharge,
        penalty: bill.penalty,
        shareTransferFee: bill.shareTransferFee,
        otherCharge: bill.otherCharge,
        totalWaterUnits: bill.totalWaterUnits,
        waterRate: cycle.waterRate,
        totalAmount: bill.totalAmount,
        remarks: bill.remarks,
        meters: billReadings.map((r) => ({
          meterLabel: meterMap.get(r.meterId)?.meterLabel ?? "Meter 1",
          previousReading: r.previousReading,
          currentReading: r.currentReading,
          unitsUsed: r.unitsUsed,
          isMeterReset: r.isMeterReset,
        })),
        payments: billPayments.map((p) => ({
          mode: p.mode,
          amount: p.amount,
          chequeNo: p.chequeNo,
          bankName: p.bankName,
          branchName: p.branchName,
          referenceNo: p.referenceNo,
        })),
        totalPaid,
      };
    });

  return {
    settings: db.settings,
    cycle,
    approvals: Object.fromEntries(
      BLOCK_ORDER.map((b) => [b, approvalMap.get(b) ?? "DRAFT"])
    ) as Record<BlockType, ApprovalStatus>,
    receipts,
  };
}

export function buildPdfEmbeddedPayload(
  db: BillingDatabase,
  cycleId: string,
  receipts: ReceiptViewDTO[]
): PdfEmbeddedPayload {
  const cycle = db.cycles.find((c) => c.id === cycleId);
  return {
    v: 1,
    cycleLabel: cycle?.label ?? "Billing",
    billingDate: cycle?.billingDate ?? new Date().toISOString(),
    waterRate: cycle?.waterRate ?? db.settings.defaultWaterRate,
    exportedAt: new Date().toISOString(),
    items: receipts
      .filter((r) => r.hasWaterMeter)
      .map((r) => ({
        block: r.block,
        unitNumber: r.unitNumber,
        ownerName: r.ownerName,
        meters: r.meters.map((m) => ({
          meterLabel: m.meterLabel,
          previousReading: m.previousReading,
          currentReading: m.currentReading,
        })),
      })),
  };
}

export function computeApprovalsData(db: BillingDatabase, cycleId: string) {
  const cycle = db.cycles.find((c) => c.id === cycleId);
  if (!cycle) return null;

  const prevMonth = cycle.month === 1 ? 12 : cycle.month - 1;
  const prevYear = cycle.month === 1 ? cycle.year - 1 : cycle.year;
  const priorCycle = db.cycles.find(
    (c) => c.year === prevYear && c.month === prevMonth
  );

  const unitMap = new Map(db.units.map((u) => [u.id, u]));
  const receiptBillIds = new Set(db.receipts.map((r) => r.billId));

  const blocks = BLOCK_ORDER.map((block) => {
    const approval = db.approvals.find(
      (a) => a.cycleId === cycleId && a.block === block
    );
    const bills = db.bills.filter(
      (b) => b.cycleId === cycleId && unitMap.get(b.unitId)?.block === block
    );
    const priorBills = priorCycle
      ? db.bills.filter(
        (b) =>
          b.cycleId === priorCycle.id && unitMap.get(b.unitId)?.block === block
      )
      : [];

    let enteredReadings = 0;
    let totalMeters = 0;
    const missingUnits: string[] = [];
    const negativeUnits: string[] = [];
    const spikeUnits: Array<{ unitNumber: string; units: number }> = [];
    const zeroMaintUnits: string[] = [];
    let waterAmount = 0;
    let maintenanceAmount = 0;
    let otherFees = 0;
    let totalBilled = 0;
    let receiptCount = 0;

    for (const bill of bills) {
      const unit = unitMap.get(bill.unitId);
      if (!unit) continue;
      waterAmount += bill.waterAmount;
      maintenanceAmount += bill.maintenanceAmount;
      otherFees += sumOtherFees(bill);
      totalBilled += bill.totalAmount;
      if (receiptBillIds.has(bill.id)) receiptCount++;
      if (bill.maintenanceAmount === 0) zeroMaintUnits.push(unit.unitNumber);

      let missing = false;
      let negative = false;
      let unitSpike = 0;
      const billReadings = db.readings.filter((r) => r.billId === bill.id);
      for (const r of billReadings) {
        totalMeters++;
        const calc = calculateMeterReading({
          previousReading: r.previousReading,
          currentReading: r.currentReading,
          isMeterReset: r.isMeterReset,
          rate: r.rate,
        });
        if (calc.status === "PENDING") {
          missing = true;
        } else if (calc.status === "NEGATIVE_ERROR") {
          enteredReadings++;
          negative = true;
        } else {
          enteredReadings++;
          if ((calc.unitsUsed ?? 0) > USAGE_SPIKE_THRESHOLD) {
            unitSpike = Math.max(unitSpike, calc.unitsUsed ?? 0);
          }
        }
      }
      if (missing) missingUnits.push(unit.unitNumber);
      if (negative) negativeUnits.push(unit.unitNumber);
      if (unitSpike > 0)
        spikeUnits.push({ unitNumber: unit.unitNumber, units: unitSpike });
    }

    const priorTotalBilled = priorCycle
      ? priorBills.reduce((s, b) => s + b.totalAmount, 0)
      : null;

    return {
      block,
      unitCount: bills.length,
      enteredReadings,
      totalMeters,
      missingUnits,
      negativeUnits,
      spikeUnits,
      zeroMaintUnits,
      waterAmount,
      maintenanceAmount,
      otherFees,
      totalBilled,
      priorTotalBilled,
      status: approval?.status ?? ("DRAFT" as ApprovalStatus),
      approvedAt: approval?.approvedAt ?? null,
      approvedBy: approval?.approvedBy ?? null,
      notes: approval?.notes ?? null,
      receiptCount,
    };
  });

  return {
    cycle,
    priorCycleLabel: priorCycle?.label ?? null,
    blocks,
  };
}

// =========================================================================
// MUTATIONS (all pure functions returning a new BillingDatabase snapshot)
// =========================================================================

export function createCycleInDb(
  db: BillingDatabase,
  input: { year: number; month: number; waterRate: number; zeroAmounts?: boolean }
): { db: BillingDatabase; cycle: BillingCycleRecord; error?: string } {
  const existing = db.cycles.find(
    (c) => c.year === input.year && c.month === input.month
  );
  if (existing) {
    return { db, cycle: existing, error: `${existing.label} already exists.` };
  }

  const { label, monthCodeGu, billingDate } = getCycleLabels(
    input.year,
    input.month
  );
  const now = new Date().toISOString();
  const cycleId = `cycle-${input.year}-${String(input.month).padStart(2, "0")}`;

  const newCycle: BillingCycleRecord = {
    id: cycleId,
    year: input.year,
    month: input.month,
    label,
    monthCodeGu,
    billingDate: billingDate.toISOString(),
    waterRate: Math.max(0, Math.round(input.waterRate)),
    createdAt: now,
    updatedAt: now,
  };

  // Find latest prior cycle to carry forward closing meter readings
  const priorCycles = db.cycles
    .filter(
      (c) =>
        c.year < input.year || (c.year === input.year && c.month < input.month)
    )
    .sort((a, b) => (a.year !== b.year ? b.year - a.year : b.month - a.month));
  const latestPrior = priorCycles[0] ?? null;

  const priorClosingByMeterId = new Map<string, number>();
  const priorMaintByUnitId = new Map<string, number>();
  if (latestPrior) {
    const priorBills = db.bills.filter((b) => b.cycleId === latestPrior.id);
    const priorBillIds = new Set(priorBills.map((b) => b.id));
    for (const pb of priorBills) {
      if (pb.maintenanceAmount > 0) {
        priorMaintByUnitId.set(pb.unitId, pb.maintenanceAmount);
      }
    }
    for (const r of db.readings) {
      if (priorBillIds.has(r.billId)) {
        priorClosingByMeterId.set(
          r.meterId,
          r.currentReading ?? r.previousReading
        );
      }
    }
  }

  const newApprovals = BLOCK_ORDER.map((block) => ({
    id: uid(`appr-${block}`),
    cycleId,
    block,
    status: "DRAFT" as ApprovalStatus,
    approvedAt: null,
    approvedBy: null,
    notes: null,
    receiptBatchPrefix: formatReceiptBatchPrefix(
      db.settings.receiptPrefixFormat,
      input.year,
      input.month,
      BLOCK_META[block].shortCode
    ),
  }));

  const newBills = [...db.bills];
  const newReadings = [...db.readings];

  for (const unit of db.units.filter((u) => u.isActive)) {
    const billId = uid("bill");
    // Carry forward fixed maintenance from previous month (fallback to unit defaultMaintenance)
    const fixedMaint = priorMaintByUnitId.get(unit.id) ?? unit.defaultMaintenance;
    const initialMaint = input.zeroAmounts ? 0 : unit.defaultMaintenance;
    newBills.push({
      id: billId,
      cycleId,
      unitId: unit.id,
      maintenanceAmount: fixedMaint,
      shareContribution: 0,
      transferFee: 0,
      meterServiceCharge: 0,
      penalty: 0,
      shareTransferFee: 0,
      otherCharge: 0,
      totalWaterUnits: 0,
      waterAmount: 0,
      totalAmount: fixedMaint,
      remarks: null,
      reviewFlag: false,
      status: unit.hasWaterMeter ? "INCOMPLETE" : "READY",
      updatedAt: now,
    });

    if (unit.hasWaterMeter) {
      const unitMeters = db.meters
        .filter((m) => m.unitId === unit.id)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      for (const m of unitMeters) {
        newReadings.push({
          id: uid("rd"),
          billId,
          meterId: m.id,
          previousReading: priorClosingByMeterId.get(m.id) ?? 0,
          currentReading: null,
          isMeterReset: false,
          unitsUsed: null,
          rate: newCycle.waterRate,
          amount: 0,
        });
      }
    }
  }

  return {
    cycle: newCycle,
    db: {
      ...db,
      cycles: [...db.cycles, newCycle],
      approvals: [...db.approvals, ...newApprovals],
      bills: newBills,
      readings: newReadings,
    },
  };
}

export function updateBillInDb(
  db: BillingDatabase,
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
): { db: BillingDatabase; error?: string } {
  const bill = db.bills.find((b) => b.id === billId);
  if (!bill) return { db, error: "Bill not found." };
  const unit = db.units.find((u) => u.id === bill.unitId);
  if (!unit) return { db, error: "Unit not found." };

  const approval = db.approvals.find(
    (a) => a.cycleId === bill.cycleId && a.block === unit.block
  );
  const keepApproved = approval?.status === "APPROVED";

  const patchReadingMap = new Map(patch.readings.map((r) => [r.readingId, r]));
  const existingReadings = db.readings.filter((r) => r.billId === billId);
  const meterMap = new Map(db.meters.map((m) => [m.id, m]));
  existingReadings.sort(
    (a, b) =>
      (meterMap.get(a.meterId)?.sortOrder ?? 0) -
      (meterMap.get(b.meterId)?.sortOrder ?? 0)
  );

  const calc = calculateMonthlyBill({
    hasWaterMeter: unit.hasWaterMeter,
    meters: existingReadings.map((r) => {
      const pr = patchReadingMap.get(r.id);
      return {
        previousReading: pr?.previousReading ?? r.previousReading,
        currentReading:
          pr !== undefined ? pr.currentReading : r.currentReading,
        isMeterReset: pr?.isMeterReset ?? r.isMeterReset,
        rate: r.rate,
      };
    }),
    fees: patch,
    payments: patch.payments.map((p) => ({ mode: p.mode, amount: p.amount })),
    isApproved: keepApproved,
  });

  const updatedReadings = db.readings.map((r) => {
    if (r.billId !== billId) return r;
    const idx = existingReadings.findIndex((er) => er.id === r.id);
    const pr = patchReadingMap.get(r.id);
    const res = calc.meterResults[idx];
    return {
      ...r,
      previousReading: pr?.previousReading ?? r.previousReading,
      currentReading: pr !== undefined ? pr.currentReading : r.currentReading,
      isMeterReset: pr?.isMeterReset ?? r.isMeterReset,
      unitsUsed: res?.unitsUsed ?? null,
      amount: res?.amount ?? 0,
    };
  });

  const updatedBills = db.bills.map((b) =>
    b.id !== billId
      ? b
      : {
        ...b,
        maintenanceAmount: Math.max(0, Math.round(patch.maintenanceAmount)),
        shareContribution: Math.max(0, Math.round(patch.shareContribution)),
        transferFee: Math.max(0, Math.round(patch.transferFee)),
        meterServiceCharge: Math.max(0, Math.round(patch.meterServiceCharge)),
        penalty: Math.max(0, Math.round(patch.penalty)),
        shareTransferFee: Math.max(0, Math.round(patch.shareTransferFee)),
        otherCharge: Math.max(0, Math.round(patch.otherCharge)),
        totalWaterUnits: calc.totalWaterUnits,
        waterAmount: calc.waterAmount,
        totalAmount: calc.totalAmount,
        remarks: patch.remarks?.trim() || null,
        reviewFlag: patch.reviewFlag,
        status: calc.status,
        updatedAt: new Date().toISOString(),
      }
  );

  const otherPayments = db.payments.filter((p) => p.billId !== billId);
  const nextPayments = patch.payments
    .filter((p) => p.amount > 0)
    .map((p) => ({
      id: uid("pay"),
      billId,
      mode: p.mode,
      amount: Math.max(0, Math.round(p.amount)),
      paidDate: p.paidDate,
      chequeNo: p.chequeNo,
      bankName: p.bankName,
      branchName: p.branchName,
      referenceNo: p.referenceNo,
    }));

  return {
    db: {
      ...db,
      bills: updatedBills,
      readings: updatedReadings,
      payments: [...otherPayments, ...nextPayments],
    },
  };
}

export function approveBlocksInDb(
  db: BillingDatabase,
  input: {
    cycleId: string;
    blocks: BlockType[];
    allowSkipMissing?: boolean;
    notes?: string;
  }
): { db: BillingDatabase; error?: string } {
  const cycle = db.cycles.find((c) => c.id === input.cycleId);
  if (!cycle) return { db, error: "Billing cycle not found." };

  const unitMap = new Map(db.units.map((u) => [u.id, u]));
  const now = new Date().toISOString();

  // Validate first
  for (const block of input.blocks) {
    const bills = db.bills.filter(
      (b) =>
        b.cycleId === input.cycleId && unitMap.get(b.unitId)?.block === block
    );
    const missingUnits: string[] = [];
    const negativeUnits: string[] = [];

    for (const bill of bills) {
      const unit = unitMap.get(bill.unitId);
      if (!unit) continue;
      for (const r of db.readings.filter((rd) => rd.billId === bill.id)) {
        const calc = calculateMeterReading({
          previousReading: r.previousReading,
          currentReading: r.currentReading,
          isMeterReset: r.isMeterReset,
          rate: r.rate,
        });
        if (calc.status === "NEGATIVE_ERROR") {
          negativeUnits.push(unit.unitNumber);
        } else if (calc.status === "PENDING") {
          missingUnits.push(unit.unitNumber);
        }
      }
    }

    if (negativeUnits.length > 0) {
      return {
        db,
        error: `Cannot approve ${BLOCK_META[block].labelEn}: negative reading error on ${[...new Set(negativeUnits)].join(", ")}.`,
      };
    }
    if (missingUnits.length > 0 && !input.allowSkipMissing) {
      return {
        db,
        error: `Cannot approve ${BLOCK_META[block].labelEn}: missing readings on ${[...new Set(missingUnits)].join(", ")}. Check the skip box to approve anyway.`,
      };
    }
    if (missingUnits.length > 0 && input.allowSkipMissing && !(input.notes?.trim())) {
      return {
        db,
        error: "Please add an approval remark when skipping missing readings.",
      };
    }
  }

  let nextApprovals = [...db.approvals];
  let nextBills = [...db.bills];
  let nextReceipts = [...db.receipts];
  const nextLogs = [...db.auditLogs];

  for (const block of input.blocks) {
    const prefix = formatReceiptBatchPrefix(
      db.settings.receiptPrefixFormat,
      cycle.year,
      cycle.month,
      BLOCK_META[block].shortCode
    );

    const existingApprIdx = nextApprovals.findIndex(
      (a) => a.cycleId === input.cycleId && a.block === block
    );
    const updatedAppr = {
      id: existingApprIdx >= 0 ? nextApprovals[existingApprIdx].id : uid("appr"),
      cycleId: input.cycleId,
      block,
      status: "APPROVED" as ApprovalStatus,
      approvedAt: now,
      approvedBy: "Society Admin",
      notes: input.notes?.trim() || null,
      receiptBatchPrefix: prefix,
    };
    if (existingApprIdx >= 0) {
      nextApprovals[existingApprIdx] = updatedAppr;
    } else {
      nextApprovals.push(updatedAppr);
    }

    const blockBills = nextBills
      .filter(
        (b) =>
          b.cycleId === input.cycleId && unitMap.get(b.unitId)?.block === block
      )
      .sort(
        (a, b) =>
          (unitMap.get(a.unitId)?.srNo ?? 0) -
          (unitMap.get(b.unitId)?.srNo ?? 0)
      );

    const blockBillIdSet = new Set(blockBills.map((b) => b.id));
    nextBills = nextBills.map((b) =>
      blockBillIdSet.has(b.id)
        ? { ...b, status: "APPROVED", updatedAt: now }
        : b
    );
    nextReceipts = nextReceipts.filter((r) => !blockBillIdSet.has(r.billId));

    blockBills.forEach((b, idx) => {
      nextReceipts.push({
        id: uid("rcpt"),
        billId: b.id,
        receiptNo: `${prefix}-${String(idx + 1).padStart(3, "0")}`,
        receiptDate: cycle.billingDate,
        monthLabelGu: cycle.monthCodeGu,
        generatedAt: now,
      });
    });

    nextLogs.unshift({
      id: uid("log"),
      action: "APPROVE_BLOCK",
      entityType: "BlockApproval",
      entityId: updatedAppr.id,
      cycleId: input.cycleId,
      block,
      details: input.notes?.trim() || `Approved ${BLOCK_META[block].labelEn} (${blockBills.length} receipts)`,
      createdAt: now,
    });
  }

  return {
    db: {
      ...db,
      approvals: nextApprovals,
      bills: nextBills,
      receipts: nextReceipts,
      auditLogs: nextLogs.slice(0, 200),
    },
  };
}

export function unlockBlockInDb(
  db: BillingDatabase,
  input: { cycleId: string; block: BlockType; reason: string }
): BillingDatabase {
  const now = new Date().toISOString();
  const unitMap = new Map(db.units.map((u) => [u.id, u]));

  const nextApprovals = db.approvals.map((a) =>
    a.cycleId === input.cycleId && a.block === input.block
      ? { ...a, status: "DRAFT" as ApprovalStatus, notes: input.reason }
      : a
  );

  const nextBills = db.bills.map((b) => {
    if (
      b.cycleId !== input.cycleId ||
      unitMap.get(b.unitId)?.block !== input.block
    ) {
      return b;
    }
    const unit = unitMap.get(b.unitId)!;
    const rd = db.readings.filter((r) => r.billId === b.id);
    const missing = unit.hasWaterMeter && rd.some((r) => r.currentReading === null);
    return {
      ...b,
      status: (missing ? "INCOMPLETE" : "READY") as "INCOMPLETE" | "READY",
      updatedAt: now,
    };
  });

  return {
    ...db,
    approvals: nextApprovals,
    bills: nextBills,
    auditLogs: [
      {
        id: uid("log"),
        action: "UNLOCK_BLOCK",
        entityType: "BlockApproval",
        entityId: null,
        cycleId: input.cycleId,
        block: input.block,
        details: input.reason,
        createdAt: now,
      },
      ...db.auditLogs,
    ].slice(0, 200),
  };
}

export function createUnitInDb(
  db: BillingDatabase,
  input: {
    block: BlockType;
    srNo: number;
    unitNumber: string;
    ownerName: string;
    phone: string | null;
    hasWaterMeter: boolean;
    defaultMaintenance: number;
    meterCount: number;
  }
): { db: BillingDatabase; unit?: UnitItemDTO; error?: string } {
  const trimmedUnit = input.unitNumber.trim();
  const dup = db.units.find(
    (u) =>
      u.block === input.block &&
      u.unitNumber.toLowerCase() === trimmedUnit.toLowerCase()
  );
  if (dup) {
    return {
      db,
      error: `${BLOCK_META[input.block].labelEn} ${trimmedUnit} already exists.`,
    };
  }

  const now = new Date().toISOString();
  const unitId = uid("unit");
  const newUnit = {
    id: unitId,
    block: input.block,
    srNo: Math.max(1, Math.round(input.srNo)),
    unitNumber: trimmedUnit,
    ownerName: input.ownerName.trim(),
    phone: input.phone?.trim() || null,
    hasWaterMeter: input.hasWaterMeter,
    defaultMaintenance: Math.max(0, Math.round(input.defaultMaintenance)),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  const meterCount = input.hasWaterMeter ? Math.max(1, input.meterCount) : 0;
  const newMeters = Array.from({ length: meterCount }, (_, idx) => ({
    id: uid("meter"),
    unitId,
    meterLabel: `Meter ${idx + 1}`,
    sortOrder: idx + 1,
  }));

  // Also add draft bill to open (non-approved) cycles
  const newBills = [...db.bills];
  const newReadings = [...db.readings];
  for (const cycle of db.cycles) {
    const appr = db.approvals.find(
      (a) => a.cycleId === cycle.id && a.block === input.block
    );
    if (appr?.status === "APPROVED") continue;
    const billId = uid("bill");
    newBills.push({
      id: billId,
      cycleId: cycle.id,
      unitId,
      maintenanceAmount: newUnit.defaultMaintenance,
      shareContribution: 0,
      transferFee: 0,
      meterServiceCharge: 0,
      penalty: 0,
      shareTransferFee: 0,
      otherCharge: 0,
      totalWaterUnits: 0,
      waterAmount: 0,
      totalAmount: newUnit.defaultMaintenance,
      remarks: null,
      reviewFlag: false,
      status: newUnit.hasWaterMeter ? "INCOMPLETE" : "READY",
      updatedAt: now,
    });
    for (const m of newMeters) {
      newReadings.push({
        id: uid("rd"),
        billId,
        meterId: m.id,
        previousReading: 0,
        currentReading: null,
        isMeterReset: false,
        unitsUsed: null,
        rate: cycle.waterRate,
        amount: 0,
      });
    }
  }

  return {
    unit: {
      ...newUnit,
      meters: newMeters.map((m) => ({
        id: m.id,
        meterLabel: m.meterLabel,
        sortOrder: m.sortOrder,
      })),
    },
    db: {
      ...db,
      units: [...db.units, newUnit],
      meters: [...db.meters, ...newMeters],
      bills: newBills,
      readings: newReadings,
    },
  };
}

export function updateUnitInDb(
  db: BillingDatabase,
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
): { db: BillingDatabase; unit?: UnitItemDTO; error?: string } {
  const existing = db.units.find((u) => u.id === unitId);
  if (!existing) return { db, error: "Unit not found." };

  const now = new Date().toISOString();
  const updatedUnit = {
    ...existing,
    srNo: patch.srNo !== undefined ? Math.max(1, Math.round(patch.srNo)) : existing.srNo,
    unitNumber: patch.unitNumber?.trim() || existing.unitNumber,
    ownerName: patch.ownerName?.trim() || existing.ownerName,
    phone: patch.phone !== undefined ? patch.phone?.trim() || null : existing.phone,
    defaultMaintenance:
      patch.defaultMaintenance !== undefined
        ? Math.max(0, Math.round(patch.defaultMaintenance))
        : existing.defaultMaintenance,
    isActive: patch.isActive !== undefined ? patch.isActive : existing.isActive,
    updatedAt: now,
  };

  let nextMeters = [...db.meters];
  let nextReadings = [...db.readings];

  if (patch.addMeterLabel) {
    const unitMeters = nextMeters.filter((m) => m.unitId === unitId);
    const maxSort =
      unitMeters.length > 0
        ? Math.max(...unitMeters.map((m) => m.sortOrder))
        : 0;
    const newMeter = {
      id: uid("meter"),
      unitId,
      meterLabel: patch.addMeterLabel.trim(),
      sortOrder: maxSort + 1,
    };
    nextMeters.push(newMeter);
    // Add blank reading to existing open bills for this unit
    for (const bill of db.bills.filter((b) => b.unitId === unitId)) {
      const appr = db.approvals.find(
        (a) => a.cycleId === bill.cycleId && a.block === existing.block
      );
      if (appr?.status === "APPROVED") continue;
      const cycle = db.cycles.find((c) => c.id === bill.cycleId);
      nextReadings.push({
        id: uid("rd"),
        billId: bill.id,
        meterId: newMeter.id,
        previousReading: 0,
        currentReading: null,
        isMeterReset: false,
        unitsUsed: null,
        rate: cycle?.waterRate ?? db.settings.defaultWaterRate,
        amount: 0,
      });
    }
  }

  if (patch.removeMeterId) {
    const unitMeters = nextMeters.filter((m) => m.unitId === unitId);
    if (unitMeters.length <= 1) {
      return { db, error: "A metered unit must keep at least 1 water meter." };
    }
    nextMeters = nextMeters.filter((m) => m.id !== patch.removeMeterId);
    nextReadings = nextReadings.filter((r) => r.meterId !== patch.removeMeterId);
  }

  const finalUnitMeters = nextMeters
    .filter((m) => m.unitId === unitId)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return {
    unit: {
      id: updatedUnit.id,
      block: updatedUnit.block,
      srNo: updatedUnit.srNo,
      unitNumber: updatedUnit.unitNumber,
      ownerName: updatedUnit.ownerName,
      phone: updatedUnit.phone,
      hasWaterMeter: updatedUnit.hasWaterMeter,
      defaultMaintenance: updatedUnit.defaultMaintenance,
      isActive: updatedUnit.isActive,
      meters: finalUnitMeters.map((m) => ({
        id: m.id,
        meterLabel: m.meterLabel,
        sortOrder: m.sortOrder,
      })),
    },
    db: {
      ...db,
      units: db.units.map((u) => (u.id === unitId ? updatedUnit : u)),
      meters: nextMeters,
      readings: nextReadings,
    },
  };
}

export function updateSettingsInDb(
  db: BillingDatabase,
  settings: SocietySettingsDTO
): BillingDatabase {
  return { ...db, settings: { ...settings, id: 1 } };
}

export interface PdfReadingApplyRow {
  block: BlockType;
  unitNumber: string;
  meterLabel: string;
  previousReadingFromPdf: number; // becomes previousReading in target cycle
}

/**
 * Applies water meter readings fetched from a previous month's PDF as the
 * `previousReading` for every matched unit/meter in the selected billing cycle.
 * Recalculates water units & bill totals safely without losing current entries.
 */
export function applyPreviousReadingsInDb(
  db: BillingDatabase,
  cycleId: string,
  rows: PdfReadingApplyRow[]
): { db: BillingDatabase; updatedCount: number; skippedLockedCount: number } {
  const unitMap = new Map(db.units.map((u) => [u.id, u]));
  const unitLookup = new Map(
    db.units.map((u) => [`${u.block}::${u.unitNumber.toUpperCase()}`, u])
  );
  const meterMap = new Map(db.meters.map((m) => [m.id, m]));
  const now = new Date().toISOString();

  let updatedCount = 0;
  let skippedLockedCount = 0;
  const touchedBillIds = new Set<string>();
  const nextReadings = [...db.readings];

  for (const row of rows) {
    const unit = unitLookup.get(
      `${row.block}::${row.unitNumber.trim().toUpperCase()}`
    );
    if (!unit) continue;

    const appr = db.approvals.find(
      (a) => a.cycleId === cycleId && a.block === unit.block
    );
    if (appr?.status === "APPROVED") {
      skippedLockedCount++;
      continue;
    }

    const bill = db.bills.find(
      (b) => b.cycleId === cycleId && b.unitId === unit.id
    );
    if (!bill) continue;

    const billReadingIndices = nextReadings
      .map((rd, idx) => ({ rd, idx }))
      .filter(({ rd }) => rd.billId === bill.id);

    const exact = billReadingIndices.find(
      ({ rd }) =>
        meterMap.get(rd.meterId)?.meterLabel.toLowerCase() ===
        row.meterLabel.trim().toLowerCase()
    );
    const target = exact ?? billReadingIndices[0];
    if (!target) continue;

    const rd = nextReadings[target.idx];
    const calc = calculateMeterReading({
      previousReading: Math.max(0, Math.round(row.previousReadingFromPdf)),
      currentReading: rd.currentReading,
      isMeterReset: rd.isMeterReset,
      rate: rd.rate,
    });

    nextReadings[target.idx] = {
      ...rd,
      previousReading: Math.max(0, Math.round(row.previousReadingFromPdf)),
      unitsUsed: calc.unitsUsed,
      amount: calc.amount,
    };
    touchedBillIds.add(bill.id);
    updatedCount++;
  }

  const nextBills = db.bills.map((b) => {
    if (!touchedBillIds.has(b.id)) return b;
    const unit = unitMap.get(b.unitId);
    if (!unit) return b;
    const bReadings = nextReadings.filter((r) => r.billId === b.id);
    const bPayments = db.payments.filter((p) => p.billId === b.id);
    const calc = calculateMonthlyBill({
      hasWaterMeter: unit.hasWaterMeter,
      meters: bReadings.map((r) => ({
        previousReading: r.previousReading,
        currentReading: r.currentReading,
        isMeterReset: r.isMeterReset,
        rate: r.rate,
      })),
      fees: b,
      payments: bPayments.map((p) => ({ mode: p.mode, amount: p.amount })),
      isApproved: false,
    });
    return {
      ...b,
      totalWaterUnits: calc.totalWaterUnits,
      waterAmount: calc.waterAmount,
      totalAmount: calc.totalAmount,
      status: calc.status,
      updatedAt: now,
    };
  });

  return {
    db: {
      ...db,
      bills: nextBills,
      readings: nextReadings,
    },
    updatedCount,
    skippedLockedCount,
  };
}

export function applySpreadsheetRowsInDb(
  db: BillingDatabase,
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
): { db: BillingDatabase; updatedCount: number; skippedLockedCount: number } {
  const unitMap = new Map(db.units.map((u) => [u.id, u]));
  const unitLookup = new Map(
    db.units.map((u) => [`${u.block}::${u.unitNumber.toUpperCase()}`, u])
  );
  const meterMap = new Map(db.meters.map((m) => [m.id, m]));
  const now = new Date().toISOString();

  let updatedCount = 0;
  let skippedLockedCount = 0;
  const touchedBillIds = new Set<string>();
  const nextReadings = [...db.readings];
  const nextBills = [...db.bills];

  for (const row of rows) {
    const unit = unitLookup.get(
      `${row.block}::${row.unitNumber.trim().toUpperCase()}`
    );
    if (!unit) continue;

    const appr = db.approvals.find(
      (a) => a.cycleId === cycleId && a.block === unit.block
    );
    if (appr?.status === "APPROVED") {
      skippedLockedCount++;
      continue;
    }

    const billIdx = nextBills.findIndex(
      (b) => b.cycleId === cycleId && b.unitId === unit.id
    );
    if (billIdx < 0) continue;
    const bill = nextBills[billIdx];

    if (row.maintenanceAmount !== null && row.maintenanceAmount !== undefined) {
      nextBills[billIdx] = {
        ...nextBills[billIdx],
        maintenanceAmount: Math.max(0, Math.round(row.maintenanceAmount)),
      };
    }
    if (row.remarks !== null && row.remarks !== undefined && row.remarks.trim()) {
      nextBills[billIdx] = {
        ...nextBills[billIdx],
        remarks: row.remarks.trim(),
      };
    }

    if (unit.hasWaterMeter && (row.currentReading !== null || row.previousReading !== null)) {
      const billReadings = nextReadings
        .map((rd, idx) => ({ rd, idx }))
        .filter(({ rd }) => rd.billId === bill.id);
      const exact = billReadings.find(
        ({ rd }) =>
          meterMap.get(rd.meterId)?.meterLabel.toLowerCase() ===
          row.meterLabel.trim().toLowerCase()
      );
      const target = exact ?? billReadings[0];
      if (target) {
        const rd = nextReadings[target.idx];
        const nextPrev =
          row.previousReading !== null && row.previousReading !== undefined
            ? Math.max(0, Math.round(row.previousReading))
            : rd.previousReading;
        const nextCur =
          row.currentReading !== null && row.currentReading !== undefined
            ? Math.max(0, Math.round(row.currentReading))
            : rd.currentReading;
        const calc = calculateMeterReading({
          previousReading: nextPrev,
          currentReading: nextCur,
          isMeterReset: rd.isMeterReset,
          rate: rd.rate,
        });
        nextReadings[target.idx] = {
          ...rd,
          previousReading: nextPrev,
          currentReading: nextCur,
          unitsUsed: calc.unitsUsed,
          amount: calc.amount,
        };
      }
    }

    touchedBillIds.add(bill.id);
    updatedCount++;
  }

  const finalBills = nextBills.map((b) => {
    if (!touchedBillIds.has(b.id)) return b;
    const unit = unitMap.get(b.unitId);
    if (!unit) return b;
    const bReadings = nextReadings.filter((r) => r.billId === b.id);
    const bPayments = db.payments.filter((p) => p.billId === b.id);
    const calc = calculateMonthlyBill({
      hasWaterMeter: unit.hasWaterMeter,
      meters: bReadings.map((r) => ({
        previousReading: r.previousReading,
        currentReading: r.currentReading,
        isMeterReset: r.isMeterReset,
        rate: r.rate,
      })),
      fees: b,
      payments: bPayments.map((p) => ({ mode: p.mode, amount: p.amount })),
      isApproved: false,
    });
    return {
      ...b,
      totalWaterUnits: calc.totalWaterUnits,
      waterAmount: calc.waterAmount,
      totalAmount: calc.totalAmount,
      status: calc.status,
      updatedAt: now,
    };
  });

  return {
    db: {
      ...db,
      bills: finalBills,
      readings: nextReadings,
    },
    updatedCount,
    skippedLockedCount,
  };
}
