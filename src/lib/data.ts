import type { ApprovalStatus, BillStatus, BlockType, PaymentMode } from "@prisma/client";
import { prisma } from "./prisma";
import {
  BLOCK_ORDER,
  DEFAULT_SOCIETY_SETTINGS,
  USAGE_SPIKE_THRESHOLD,
} from "./constants";
import { calculateMeterReading, sumOtherFees } from "./billing";

export type SocietySettingsDTO = {
  id: number;
  societyNameGu: string;
  addressGu: string;
  regNoGu: string;
  footerNoteGu: string;
  signatoryTitleGu: string;
  defaultWaterRate: number;
  receiptPrefixFormat: string;
};

export type BlockSummaryRow = {
  block: BlockType;
  unitCount: number;
  enteredReadings: number;
  totalMeters: number;
  missingReadings: number;
  negativeErrors: number;
  spikeWarnings: number;
  zeroMaintCount: number;
  waterUnits: number;
  waterAmount: number;
  maintenanceAmount: number;
  otherFees: number;
  totalBilled: number;
  upiPaid: number;
  cashPaid: number;
  chequePaid: number;
  totalCollected: number;
  pendingBalance: number;
  status: ApprovalStatus;
  approvedAt: string | null;
  approvedBy: string | null;
  notes: string | null;
};

export type AlertItem = {
  severity: "error" | "warning" | "info";
  block: BlockType;
  unitNumber: string;
  message: string;
};

export async function getSocietySettings(): Promise<SocietySettingsDTO> {
  const settings = await prisma.societySettings.findUnique({ where: { id: 1 } });
  if (settings) {
    return {
      id: settings.id,
      societyNameGu: settings.societyNameGu,
      addressGu: settings.addressGu,
      regNoGu: settings.regNoGu,
      footerNoteGu: settings.footerNoteGu,
      signatoryTitleGu: settings.signatoryTitleGu,
      defaultWaterRate: settings.defaultWaterRate,
      receiptPrefixFormat: settings.receiptPrefixFormat,
    };
  }
  return { id: 1, ...DEFAULT_SOCIETY_SETTINGS };
}

export async function getBillingCycles() {
  return prisma.billingCycle.findMany({
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });
}

export async function resolveActiveCycle(requestedCycleId?: string | null) {
  const cycles = await getBillingCycles();
  if (cycles.length === 0) return { cycles: [], activeCycle: null };
  if (requestedCycleId) {
    const found = cycles.find((c) => c.id === requestedCycleId);
    if (found) return { cycles, activeCycle: found };
  }
  const dec26 = cycles.find((c) => c.label === "December-26");
  return { cycles, activeCycle: dec26 ?? cycles[0] };
}

export async function getCycleDashboardData(cycleId: string) {
  const cycle = await prisma.billingCycle.findUnique({
    where: { id: cycleId },
    include: {
      approvals: true,
      bills: {
        include: {
          unit: true,
          readings: { include: { meter: true }, orderBy: { meter: { sortOrder: "asc" } } },
          payments: true,
          receipt: true,
        },
        orderBy: [{ unit: { block: "asc" } }, { unit: { srNo: "asc" } }],
      },
    },
  });

  if (!cycle) return null;

  const summaries: BlockSummaryRow[] = [];
  const alerts: AlertItem[] = [];

  for (const block of BLOCK_ORDER) {
    const approval = cycle.approvals.find((a) => a.block === block);
    const bills = cycle.bills.filter((b) => b.unit.block === block);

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
          unitNumber: bill.unit.unitNumber,
          message: `Maintenance overridden to ₹0${bill.remarks ? ` (${bill.remarks})` : ""}.`,
        });
      }

      if (bill.reviewFlag) {
        alerts.push({
          severity: "warning",
          block,
          unitNumber: bill.unit.unitNumber,
          message: bill.remarks || "Flagged for admin review before approval.",
        });
      }

      for (const r of bill.readings) {
        totalMeters++;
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
            unitNumber: bill.unit.unitNumber,
            message: `${r.meter.meterLabel}: ${calc.errorMessage}`,
          });
        } else {
          enteredReadings++;
          if (calc.status === "SPIKE_WARNING" && (calc.unitsUsed ?? 0) > USAGE_SPIKE_THRESHOLD) {
            spikeWarnings++;
            alerts.push({
              severity: "warning",
              block,
              unitNumber: bill.unit.unitNumber,
              message: `${r.meter.meterLabel}: High usage (${calc.unitsUsed} units).`,
            });
          }
        }
      }

      for (const p of bill.payments) {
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
      approvedAt: approval?.approvedAt ? approval.approvedAt.toISOString() : null,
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

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      label: cycle.label,
      monthCodeGu: cycle.monthCodeGu,
      billingDate: cycle.billingDate.toISOString(),
      waterRate: cycle.waterRate,
    },
    summaries,
    grandTotal,
    alerts,
  };
}

export type BillingGridRowDTO = {
  billId: string;
  unitId: string;
  srNo: number;
  unitNumber: string;
  ownerName: string;
  phone: string | null;
  hasWaterMeter: boolean;
  defaultMaintenance: number;
  maintenanceAmount: number;
  shareContribution: number;
  transferFee: number;
  meterServiceCharge: number;
  penalty: number;
  shareTransferFee: number;
  otherCharge: number;
  totalWaterUnits: number;
  waterAmount: number;
  totalAmount: number;
  remarks: string | null;
  reviewFlag: boolean;
  status: BillStatus;
  receiptNo: string | null;
  readings: Array<{
    readingId: string;
    meterId: string;
    meterLabel: string;
    sortOrder: number;
    previousReading: number;
    currentReading: number | null;
    isMeterReset: boolean;
    unitsUsed: number | null;
    rate: number;
    amount: number;
    priorMonthUnits: number | null;
  }>;
  payments: Array<{
    id: string;
    mode: PaymentMode;
    amount: number;
    paidDate: string | null;
    chequeNo: string | null;
    bankName: string | null;
    branchName: string | null;
    referenceNo: string | null;
  }>;
};

export async function getBlockBillingData(cycleId: string, block: BlockType) {
  const cycle = await prisma.billingCycle.findUnique({
    where: { id: cycleId },
  });
  if (!cycle) return null;

  const approval = await prisma.blockApproval.findUnique({
    where: { cycleId_block: { cycleId, block } },
  });

  // Look up prior month cycle for spike detection comparison
  const prevMonth = cycle.month === 1 ? 12 : cycle.month - 1;
  const prevYear = cycle.month === 1 ? cycle.year - 1 : cycle.year;
  const priorCycle = await prisma.billingCycle.findUnique({
    where: { year_month: { year: prevYear, month: prevMonth } },
  });

  const priorUnitsByMeterId = new Map<string, number | null>();
  if (priorCycle) {
    const priorBills = await prisma.monthlyBill.findMany({
      where: { cycleId: priorCycle.id, unit: { block } },
      include: { readings: true },
    });
    for (const pb of priorBills) {
      for (const pr of pb.readings) {
        priorUnitsByMeterId.set(pr.meterId, pr.unitsUsed);
      }
    }
  }

  const bills = await prisma.monthlyBill.findMany({
    where: {
      cycleId,
      unit: { block },
    },
    include: {
      unit: true,
      readings: {
        include: { meter: true },
        orderBy: { meter: { sortOrder: "asc" } },
      },
      payments: { orderBy: { createdAt: "asc" } },
      receipt: true,
    },
    orderBy: [{ unit: { srNo: "asc" } }, { unit: { unitNumber: "asc" } }],
  });

  const rows: BillingGridRowDTO[] = bills.map((b) => ({
    billId: b.id,
    unitId: b.unitId,
    srNo: b.unit.srNo,
    unitNumber: b.unit.unitNumber,
    ownerName: b.unit.ownerName,
    phone: b.unit.phone,
    hasWaterMeter: b.unit.hasWaterMeter,
    defaultMaintenance: b.unit.defaultMaintenance,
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
    receiptNo: b.receipt?.receiptNo ?? null,
    readings: b.readings.map((r) => ({
      readingId: r.id,
      meterId: r.meterId,
      meterLabel: r.meter.meterLabel,
      sortOrder: r.meter.sortOrder,
      previousReading: r.previousReading,
      currentReading: r.currentReading,
      isMeterReset: r.isMeterReset,
      unitsUsed: r.unitsUsed,
      rate: r.rate,
      amount: r.amount,
      priorMonthUnits: priorUnitsByMeterId.get(r.meterId) ?? null,
    })),
    payments: b.payments.map((p) => ({
      id: p.id,
      mode: p.mode,
      amount: p.amount,
      paidDate: p.paidDate ? p.paidDate.toISOString() : null,
      chequeNo: p.chequeNo,
      bankName: p.bankName,
      branchName: p.branchName,
      referenceNo: p.referenceNo,
    })),
  }));

  return {
    cycle: {
      id: cycle.id,
      year: cycle.year,
      month: cycle.month,
      label: cycle.label,
      monthCodeGu: cycle.monthCodeGu,
      billingDate: cycle.billingDate.toISOString(),
      waterRate: cycle.waterRate,
    },
    block,
    approval: {
      status: approval?.status ?? ("DRAFT" as ApprovalStatus),
      approvedAt: approval?.approvedAt ? approval.approvedAt.toISOString() : null,
      approvedBy: approval?.approvedBy ?? null,
      notes: approval?.notes ?? null,
      receiptBatchPrefix: approval?.receiptBatchPrefix ?? null,
    },
    priorCycleLabel: priorCycle?.label ?? null,
    rows,
  };
}

export type ReceiptViewDTO = {
  billId: string;
  block: BlockType;
  srNo: number;
  unitNumber: string;
  ownerName: string;
  phone: string | null;
  hasWaterMeter: boolean;
  isApproved: boolean;
  receiptNo: string;
  receiptDate: string;
  monthLabelGu: string;
  shareContribution: number;
  transferFee: number;
  maintenanceAmount: number;
  waterAmount: number;
  meterServiceCharge: number;
  penalty: number;
  shareTransferFee: number;
  otherCharge: number;
  totalWaterUnits: number;
  waterRate: number;
  totalAmount: number;
  remarks: string | null;
  meters: Array<{
    meterLabel: string;
    previousReading: number;
    currentReading: number | null;
    unitsUsed: number | null;
    isMeterReset: boolean;
  }>;
  payments: Array<{
    mode: PaymentMode;
    amount: number;
    chequeNo: string | null;
    bankName: string | null;
    branchName: string | null;
    referenceNo: string | null;
  }>;
  totalPaid: number;
};

export async function getCycleReceiptsData(cycleId: string) {
  const settings = await getSocietySettings();
  const cycle = await prisma.billingCycle.findUnique({
    where: { id: cycleId },
    include: {
      approvals: true,
      bills: {
        include: {
          unit: true,
          readings: { include: { meter: true }, orderBy: { meter: { sortOrder: "asc" } } },
          payments: true,
          receipt: true,
        },
        orderBy: [{ unit: { block: "asc" } }, { unit: { srNo: "asc" } }],
      },
    },
  });

  if (!cycle) return null;

  const approvalMap = new Map<BlockType, ApprovalStatus>();
  for (const a of cycle.approvals) {
    approvalMap.set(a.block, a.status);
  }

  const receipts: ReceiptViewDTO[] = cycle.bills.map((bill) => {
    const isApproved = approvalMap.get(bill.unit.block) === "APPROVED" && Boolean(bill.receipt);
    const totalPaid = bill.payments.reduce((sum, p) => sum + p.amount, 0);

    return {
      billId: bill.id,
      block: bill.unit.block,
      srNo: bill.unit.srNo,
      unitNumber: bill.unit.unitNumber,
      ownerName: bill.unit.ownerName,
      phone: bill.unit.phone,
      hasWaterMeter: bill.unit.hasWaterMeter,
      isApproved,
      receiptNo: bill.receipt?.receiptNo ?? "DRAFT",
      receiptDate: (bill.receipt?.receiptDate ?? cycle.billingDate).toISOString(),
      monthLabelGu: bill.receipt?.monthLabelGu ?? cycle.monthCodeGu,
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
      meters: bill.readings.map((r) => ({
        meterLabel: r.meter.meterLabel,
        previousReading: r.previousReading,
        currentReading: r.currentReading,
        unitsUsed: r.unitsUsed,
        isMeterReset: r.isMeterReset,
      })),
      payments: bill.payments.map((p) => ({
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
    settings,
    cycle: {
      id: cycle.id,
      label: cycle.label,
      monthCodeGu: cycle.monthCodeGu,
      billingDate: cycle.billingDate.toISOString(),
      waterRate: cycle.waterRate,
    },
    approvals: Object.fromEntries(
      BLOCK_ORDER.map((b) => [b, approvalMap.get(b) ?? "DRAFT"])
    ) as Record<BlockType, ApprovalStatus>,
    receipts,
  };
}
