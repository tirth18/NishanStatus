import { describe, expect, it } from "vitest";
import {
  calculateMeterReading,
  calculateMonthlyBill,
  formatDualMeterReadingLine,
  formatDualMeterUnitsLine,
  sumOtherFees,
} from "../src/lib/billing";
import { formatReceiptBatchPrefix } from "../src/lib/format";

describe("Society Billing Calculations", () => {
  it("calculates single-meter bill accurately (C-401: 1085 -> 1100)", () => {
    const result = calculateMonthlyBill({
      hasWaterMeter: true,
      meters: [{ previousReading: 1085, currentReading: 1100, rate: 15 }],
      fees: { maintenanceAmount: 1000 },
    });

    expect(result.totalWaterUnits).toBe(15);
    expect(result.waterAmount).toBe(225);
    expect(result.maintenanceAmount).toBe(1000);
    expect(result.totalAmount).toBe(1225);
    expect(result.status).toBe("READY");
    expect(result.hasNegativeError).toBe(false);
    expect(result.hasMissingReading).toBe(false);
  });

  it("calculates dual-meter flat accurately (B-502 & B-503)", () => {
    const b502 = calculateMonthlyBill({
      hasWaterMeter: true,
      meters: [
        { previousReading: 1540, currentReading: 1555, rate: 15 },
        { previousReading: 855, currentReading: 863, rate: 15 },
      ],
      fees: { maintenanceAmount: 800 },
    });

    expect(b502.totalWaterUnits).toBe(23);
    expect(b502.waterAmount).toBe(345);
    expect(b502.totalAmount).toBe(1145);
    expect(
      formatDualMeterReadingLine([
        { meterLabel: "Meter 1", value: 1555 },
        { meterLabel: "Meter 2", value: 863 },
      ])
    ).toBe("M1: 1555 / M2: 863");
    expect(formatDualMeterUnitsLine([15, 8])).toBe("15 + 8 = 23");

    const b503 = calculateMonthlyBill({
      hasWaterMeter: true,
      meters: [
        { previousReading: 487, currentReading: 498, rate: 15 },
        { previousReading: 178, currentReading: 196, rate: 15 },
      ],
      fees: { maintenanceAmount: 800 },
    });

    expect(b503.totalWaterUnits).toBe(29);
    expect(b503.waterAmount).toBe(435);
    expect(b503.totalAmount).toBe(1235);
  });

  it("treats blank/null current reading as Pending and NEVER negative (A-203)", () => {
    const result = calculateMonthlyBill({
      hasWaterMeter: true,
      meters: [{ previousReading: 1105, currentReading: null, rate: 15 }],
      fees: { maintenanceAmount: 1000 },
    });

    expect(result.meterResults[0].status).toBe("PENDING");
    expect(result.meterResults[0].unitsUsed).toBeNull();
    expect(result.totalWaterUnits).toBe(0);
    expect(result.waterAmount).toBe(0);
    expect(result.totalAmount).toBe(1000);
    expect(result.hasMissingReading).toBe(true);
    expect(result.hasNegativeError).toBe(false);
    expect(result.status).toBe("INCOMPLETE");
  });

  it("blocks negative usage when current reading < previous reading without reset", () => {
    const meter = calculateMeterReading({
      previousReading: 1200,
      currentReading: 1180,
      rate: 15,
      isMeterReset: false,
    });

    expect(meter.status).toBe("NEGATIVE_ERROR");
    expect(meter.unitsUsed).toBeNull();
    expect(meter.amount).toBe(0);
    expect(meter.errorMessage).toContain("less than previous reading");

    const bill = calculateMonthlyBill({
      hasWaterMeter: true,
      meters: [{ previousReading: 1200, currentReading: 1180, rate: 15 }],
      fees: { maintenanceAmount: 800 },
    });
    expect(bill.hasNegativeError).toBe(true);
    expect(bill.status).toBe("INCOMPLETE");
    expect(bill.errors.length).toBeGreaterThan(0);
  });

  it("allows meter replacement/rollover when isMeterReset override is true", () => {
    const result = calculateMonthlyBill({
      hasWaterMeter: true,
      meters: [
        {
          previousReading: 9980,
          currentReading: 18,
          rate: 15,
          isMeterReset: true,
        },
      ],
      fees: { maintenanceAmount: 800 },
    });

    expect(result.meterResults[0].status).toBe("RESET_OK");
    expect(result.hasNegativeError).toBe(false);
    expect(result.totalWaterUnits).toBe(18);
    expect(result.waterAmount).toBe(270);
    expect(result.totalAmount).toBe(1070);
    expect(result.status).toBe("READY");
  });

  it("handles zero-maintenance override with warning (C-402 advance payment)", () => {
    const result = calculateMonthlyBill({
      hasWaterMeter: true,
      meters: [{ previousReading: 127, currentReading: 152, rate: 15 }],
      fees: { maintenanceAmount: 0 },
    });

    expect(result.maintenanceAmount).toBe(0);
    expect(result.totalWaterUnits).toBe(25);
    expect(result.waterAmount).toBe(375);
    expect(result.totalAmount).toBe(375);
    expect(result.hasZeroMaintenance).toBe(true);
    expect(result.warnings.some((w) => w.includes("₹0"))).toBe(true);
    expect(result.status).toBe("READY");
  });

  it("calculates Shop Nishan fixed maintenance total accurately (₹14,400)", () => {
    const shopAmounts = [
      1200, 600, 1200, 600, 1200, 600, 600, 600, 3000, 1200, 2400, 600, 600,
    ];
    let grandTotal = 0;
    for (const amt of shopAmounts) {
      const bill = calculateMonthlyBill({
        hasWaterMeter: false,
        meters: [],
        fees: { maintenanceAmount: amt },
      });
      expect(bill.waterAmount).toBe(0);
      expect(bill.status).toBe("READY");
      expect(bill.hasMissingReading).toBe(false);
      grandTotal += bill.totalAmount;
    }
    expect(grandTotal).toBe(14400);
  });

  it("flags usage spikes (> 40 units) and sums additional fee columns and payments", () => {
    const fees = {
      maintenanceAmount: 800,
      shareContribution: 100,
      transferFee: 0,
      meterServiceCharge: 50,
      penalty: 25,
      shareTransferFee: 0,
      otherCharge: 20,
    };
    expect(sumOtherFees(fees)).toBe(195);

    const bill = calculateMonthlyBill({
      hasWaterMeter: true,
      meters: [{ previousReading: 1000, currentReading: 1045, rate: 15 }],
      fees,
      payments: [
        { mode: "UPI", amount: 1000 },
        { mode: "CASH", amount: 500 },
      ],
    });

    expect(bill.hasSpikeWarning).toBe(true);
    expect(bill.waterAmount).toBe(675);
    expect(bill.totalAmount).toBe(1670);
    expect(bill.totalPaid).toBe(1500);
    expect(bill.balanceDue).toBe(170);
  });

  it("formats receipt batch prefix correctly", () => {
    expect(formatReceiptBatchPrefix("MMYYYY", 2026, 12, "A")).toBe("122026-A");
    expect(formatReceiptBatchPrefix("MMYY", 2027, 1, "S")).toBe("0127-S");
  });
});
