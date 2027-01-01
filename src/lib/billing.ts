import { USAGE_SPIKE_THRESHOLD } from "./constants";

export type MeterInput = {
  previousReading: number;
  currentReading: number | null;
  isMeterReset?: boolean;
  rate: number;
  priorMonthUnits?: number | null;
};

export type MeterCalcResult = {
  previousReading: number;
  currentReading: number | null;
  isMeterReset: boolean;
  unitsUsed: number | null;
  rate: number;
  amount: number;
  status: "PENDING" | "VALID" | "NEGATIVE_ERROR" | "SPIKE_WARNING" | "RESET_OK";
  errorMessage: string | null;
  warningMessage: string | null;
};

export function calculateMeterReading(input: MeterInput): MeterCalcResult {
  const prev = Math.max(0, Math.round(Number(input.previousReading) || 0));
  const rate = Math.max(0, Math.round(Number(input.rate) || 0));
  const isMeterReset = Boolean(input.isMeterReset);

  if (
    input.currentReading === null ||
    input.currentReading === undefined ||
    Number.isNaN(input.currentReading)
  ) {
    return {
      previousReading: prev,
      currentReading: null,
      isMeterReset,
      unitsUsed: null,
      rate,
      amount: 0,
      status: "PENDING",
      errorMessage: null,
      warningMessage: null,
    };
  }

  const cur = Math.round(Number(input.currentReading));
  if (cur < 0) {
    return {
      previousReading: prev,
      currentReading: cur,
      isMeterReset,
      unitsUsed: null,
      rate,
      amount: 0,
      status: "NEGATIVE_ERROR",
      errorMessage: "Current reading cannot be negative.",
      warningMessage: null,
    };
  }

  if (cur < prev) {
    if (!isMeterReset) {
      return {
        previousReading: prev,
        currentReading: cur,
        isMeterReset: false,
        unitsUsed: null,
        rate,
        amount: 0,
        status: "NEGATIVE_ERROR",
        errorMessage: `Current reading (${cur}) is less than previous reading (${prev}). Mark "Meter Reset" only if meter was replaced/rolled over.`,
        warningMessage: null,
      };
    }

    // Meter replaced or rolled over: count usage from 0 on new meter
    const used = cur;
    return {
      previousReading: prev,
      currentReading: cur,
      isMeterReset: true,
      unitsUsed: used,
      rate,
      amount: used * rate,
      status: "RESET_OK",
      errorMessage: null,
      warningMessage: `Meter reset override active (${used} units counted from 0).`,
    };
  }

  const used = cur - prev;
  const amount = used * rate;

  let warningMessage: string | null = null;
  if (used > USAGE_SPIKE_THRESHOLD) {
    warningMessage = `High usage spike: ${used} units (> ${USAGE_SPIKE_THRESHOLD}).`;
  } else if (
    input.priorMonthUnits !== null &&
    input.priorMonthUnits !== undefined &&
    input.priorMonthUnits > 5 &&
    used > input.priorMonthUnits * 2
  ) {
    warningMessage = `Usage (${used}) is more than 2× prior month (${input.priorMonthUnits}).`;
  }

  return {
    previousReading: prev,
    currentReading: cur,
    isMeterReset,
    unitsUsed: used,
    rate,
    amount,
    status: warningMessage ? "SPIKE_WARNING" : "VALID",
    errorMessage: null,
    warningMessage,
  };
}

export type BillFeesInput = {
  maintenanceAmount: number;
  shareContribution?: number;
  transferFee?: number;
  meterServiceCharge?: number;
  penalty?: number;
  shareTransferFee?: number;
  otherCharge?: number;
};

export type BillCalculationInput = {
  hasWaterMeter: boolean;
  meters: MeterInput[];
  fees: BillFeesInput;
  payments?: Array<{ mode: "UPI" | "CASH" | "CHEQUE"; amount: number }>;
  isApproved?: boolean;
};

export type BillCalculationResult = {
  meterResults: MeterCalcResult[];
  totalWaterUnits: number;
  waterAmount: number;
  maintenanceAmount: number;
  otherFeesTotal: number;
  totalAmount: number;
  upiPaid: number;
  cashPaid: number;
  chequePaid: number;
  totalPaid: number;
  balanceDue: number;
  hasMissingReading: boolean;
  hasNegativeError: boolean;
  hasSpikeWarning: boolean;
  hasZeroMaintenance: boolean;
  status: "INCOMPLETE" | "READY" | "APPROVED";
  errors: string[];
  warnings: string[];
};

export function sumOtherFees(fees: BillFeesInput): number {
  return (
    Math.round(Number(fees.shareContribution) || 0) +
    Math.round(Number(fees.transferFee) || 0) +
    Math.round(Number(fees.meterServiceCharge) || 0) +
    Math.round(Number(fees.penalty) || 0) +
    Math.round(Number(fees.shareTransferFee) || 0) +
    Math.round(Number(fees.otherCharge) || 0)
  );
}

export function calculateMonthlyBill(input: BillCalculationInput): BillCalculationResult {
  const maintenanceAmount = Math.max(0, Math.round(Number(input.fees.maintenanceAmount) || 0));
  const otherFeesTotal = sumOtherFees(input.fees);

  const meterResults = input.hasWaterMeter
    ? input.meters.map((m) => calculateMeterReading(m))
    : [];

  let totalWaterUnits = 0;
  let waterAmount = 0;
  let hasMissingReading = false;
  let hasNegativeError = false;
  let hasSpikeWarning = false;
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const r of meterResults) {
    if (r.status === "PENDING") {
      hasMissingReading = true;
    } else if (r.status === "NEGATIVE_ERROR") {
      hasNegativeError = true;
      if (r.errorMessage) errors.push(r.errorMessage);
    } else {
      totalWaterUnits += r.unitsUsed ?? 0;
      waterAmount += r.amount;
      if (r.warningMessage) {
        if (r.status === "SPIKE_WARNING") hasSpikeWarning = true;
        warnings.push(r.warningMessage);
      }
    }
  }

  const hasZeroMaintenance = maintenanceAmount === 0;
  if (hasZeroMaintenance) {
    warnings.push("Maintenance amount is ₹0 (verify advance payment or exemption).");
  }

  const totalAmount = waterAmount + maintenanceAmount + otherFeesTotal;

  let upiPaid = 0;
  let cashPaid = 0;
  let chequePaid = 0;
  for (const p of input.payments ?? []) {
    const amt = Math.max(0, Math.round(Number(p.amount) || 0));
    if (p.mode === "UPI") upiPaid += amt;
    else if (p.mode === "CASH") cashPaid += amt;
    else if (p.mode === "CHEQUE") chequePaid += amt;
  }
  const totalPaid = upiPaid + cashPaid + chequePaid;
  const balanceDue = Math.max(0, totalAmount - totalPaid);

  let status: "INCOMPLETE" | "READY" | "APPROVED";
  if (input.isApproved) {
    status = "APPROVED";
  } else if (hasNegativeError || (input.hasWaterMeter && hasMissingReading)) {
    status = "INCOMPLETE";
  } else {
    status = "READY";
  }

  return {
    meterResults,
    totalWaterUnits,
    waterAmount,
    maintenanceAmount,
    otherFeesTotal,
    totalAmount,
    upiPaid,
    cashPaid,
    chequePaid,
    totalPaid,
    balanceDue,
    hasMissingReading,
    hasNegativeError,
    hasSpikeWarning,
    hasZeroMaintenance,
    status,
    errors,
    warnings,
  };
}

export function formatDualMeterReadingLine(
  readings: Array<{ meterLabel?: string; value: number | null }>
): string {
  if (readings.length === 0) return "";
  if (readings.length === 1) {
    const v = readings[0].value;
    return v === null || v === undefined ? "—" : String(v);
  }
  return readings
    .map((r, idx) => {
      const tag = r.meterLabel ? r.meterLabel.replace("Meter ", "M") : `M${idx + 1}`;
      const v = r.value === null || r.value === undefined ? "—" : String(r.value);
      return `${tag}: ${v}`;
    })
    .join(" / ");
}

export function formatDualMeterUnitsLine(
  units: Array<number | null>
): string {
  if (units.length === 0) return "";
  if (units.length === 1) {
    return units[0] === null || units[0] === undefined ? "—" : String(units[0]);
  }
  const valid = units.map((u) => u ?? 0);
  const total = valid.reduce((a, b) => a + b, 0);
  return `${valid.join(" + ")} = ${total}`;
}
