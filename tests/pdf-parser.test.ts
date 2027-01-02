import { describe, expect, it } from "vitest";
import { jsPDF } from "jspdf";
import {
  appendPayloadToPdfBytes,
  parsePreviousReadingsPdfBytes,
  parseReadingsFromText,
} from "../src/lib/pdf-parser";
import { createSeedDatabase } from "../src/lib/seed-data";
import {
  applyPreviousReadingsInDb,
  buildPdfEmbeddedPayload,
  computeBlockBillingData,
  computeCycleReceiptsData,
  createCycleInDb,
  repairZeroMaintenanceInDb,
  updateBillInDb,
} from "../src/lib/local-store";
import {
  detectBlockFromHint,
  extractReadingsFromPositionedPage,
  normalizeDigits,
} from "../src/lib/pdf-table-parser";

describe("PDF Previous Reading Embed & Parser (No-Database Carry Forward)", () => {
  it("embeds and extracts exact readings (including dual-meter B-502 & B-503) from a real jsPDF buffer", async () => {
    const db = createSeedDatabase();
    const novData = computeCycleReceiptsData(db, "cycle-2026-11")!;
    const payload = buildPdfEmbeddedPayload(db, "cycle-2026-11", novData.receipts);

    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    pdf.text("Nishan Status Society Receipt PDF Test", 10, 10);
    const rawBytes = new Uint8Array(pdf.output("arraybuffer"));
    const withEmbedded = appendPayloadToPdfBytes(rawBytes, payload);

    const parsed = await parsePreviousReadingsPdfBytes(withEmbedded);
    expect(parsed.sourceType).toBe("EMBEDDED_NISHAN_PDF");
    expect(parsed.cycleLabel).toBe("November-26");

    // 16 (Block A) + 19 (Block B, with 2 extra meters for 502 & 503) + 25 (Block C) = 62 meter readings
    expect(parsed.entries.length).toBe(62);

    const b502M1 = parsed.entries.find(
      (e) => e.block === "BLOCK_B" && e.unitNumber === "502" && e.meterLabel === "Meter 1"
    );
    const b502M2 = parsed.entries.find(
      (e) => e.block === "BLOCK_B" && e.unitNumber === "502" && e.meterLabel === "Meter 2"
    );
    expect(b502M1?.previousReadingFromPdf).toBe(1555);
    expect(b502M2?.previousReadingFromPdf).toBe(863);
    expect(b502M1?.confidence).toBe("EXACT");

    const c401 = parsed.entries.find(
      (e) => e.block === "BLOCK_C" && e.unitNumber === "401"
    );
    expect(c401?.previousReadingFromPdf).toBe(1100);
  });

  it("extracts single and dual-meter readings from external plain PDF text", () => {
    const sampleText = [
      "Nishan Status Billing",
      "A-102 Current Reading: 1978",
      "B-502 M1: 1555 / M2: 863",
      "C-401 1100 1085 15",
    ].join("\n");

    const entries = parseReadingsFromText(sampleText);
    expect(entries.length).toBe(4);
    expect(entries.find((e) => e.block === "BLOCK_A" && e.unitNumber === "102")?.previousReadingFromPdf).toBe(1978);
    expect(entries.find((e) => e.block === "BLOCK_B" && e.unitNumber === "502" && e.meterLabel === "Meter 1")?.previousReadingFromPdf).toBe(1555);
    expect(entries.find((e) => e.block === "BLOCK_B" && e.unitNumber === "502" && e.meterLabel === "Meter 2")?.previousReadingFromPdf).toBe(863);
    expect(entries.find((e) => e.block === "BLOCK_C" && e.unitNumber === "401")?.previousReadingFromPdf).toBe(1100);
  });

  it("applies fetched PDF readings to a newly created billing cycle accurately", () => {
    const db = createSeedDatabase();
    const created = createCycleInDb(db, { year: 2027, month: 1, waterRate: 15 });
    expect(created.error).toBeUndefined();

    const applied = applyPreviousReadingsInDb(created.db, created.cycle.id, [
      { block: "BLOCK_A", unitNumber: "102", meterLabel: "Meter 1", previousReadingFromPdf: 2010 },
      { block: "BLOCK_B", unitNumber: "502", meterLabel: "Meter 1", previousReadingFromPdf: 1580 },
      { block: "BLOCK_B", unitNumber: "502", meterLabel: "Meter 2", previousReadingFromPdf: 890 },
    ]);

    expect(applied.updatedCount).toBe(3);
    expect(applied.skippedLockedCount).toBe(0);

    const blockA = computeBlockBillingData(applied.db, created.cycle.id, "BLOCK_A")!;
    expect(blockA.rows.find((r) => r.unitNumber === "102")?.readings[0].previousReading).toBe(2010);

    const blockB = computeBlockBillingData(applied.db, created.cycle.id, "BLOCK_B")!;
    const b502 = blockB.rows.find((r) => r.unitNumber === "502")!;
    expect(b502.readings[0].previousReading).toBe(1580);
    expect(b502.readings[1].previousReading).toBe(890);
  });

  it("extracts bare-unit readings from Block A water reading table PDFs (filename hint + cur-prev=used math)", () => {
    const db = createSeedDatabase();
    const known = {
      BLOCK_A: db.units.filter((u) => u.block === "BLOCK_A").map((u) => u.unitNumber),
      BLOCK_B: db.units.filter((u) => u.block === "BLOCK_B").map((u) => u.unitNumber),
      BLOCK_C: db.units.filter((u) => u.block === "BLOCK_C").map((u) => u.unitNumber),
      SHOP_NISHAN: [],
    };

    expect(detectBlockFromHint("BLOCK_A_WATER_READING - November26 (1).pdf", "")).toBe("BLOCK_A");
    expect(normalizeDigits("૧૯૭૮")).toBe("1978");

    const tokens = [
      // Header row (even with Gujarati or unreadable font text)
      { str: "1", x: 30, y: 700 },
      { str: "રાવલ અરુણકુમાર", x: 60, y: 700 },
      { str: "102", x: 200, y: 700 },
      { str: "1978", x: 260, y: 700 },
      { str: "1946", x: 320, y: 700 },
      { str: "32", x: 380, y: 700 },
      { str: "15", x: 430, y: 700 },
      { str: "480", x: 470, y: 700 },
      // Row 2 with Gujarati digits and 0 usage
      { str: "2", x: 30, y: 680 },
      { str: "પટેલ કાંતાબેન", x: 60, y: 680 },
      { str: "103", x: 200, y: 680 },
      { str: "૧૧૩૩", x: 260, y: 680 },
      { str: "૧૧૧૮", x: 320, y: 680 },
      { str: "15", x: 380, y: 680 },
      // Row 3 (Prev, Cur, Used reversed order)
      { str: "3", x: 30, y: 660 },
      { str: "પટેલ રસિકભાઇ", x: 60, y: 660 },
      { str: "201", x: 200, y: 660 },
      { str: "1706", x: 260, y: 660 },
      { str: "1721", x: 320, y: 660 },
      { str: "15", x: 380, y: 660 },
    ];

    const res = extractReadingsFromPositionedPage(tokens, {
      blockHint: "BLOCK_A",
      knownUnitsByBlock: known,
    });
    expect(res.entries.length).toBe(3);
    expect(res.entries.find((e) => e.unitNumber === "102")?.previousReadingFromPdf).toBe(1978);
    expect(res.entries.find((e) => e.unitNumber === "103")?.previousReadingFromPdf).toBe(1133);
    expect(res.entries.find((e) => e.unitNumber === "201")?.previousReadingFromPdf).toBe(1721);
  });

  it("persists Block B single & dual-meter readings across JSON storage round-trip", () => {
    const db = createSeedDatabase();
    const blockB = computeBlockBillingData(db, "cycle-2026-12", "BLOCK_B")!;
    const b102 = blockB.rows.find((r) => r.unitNumber === "102")!;
    const b502 = blockB.rows.find((r) => r.unitNumber === "502")!;

    let next = updateBillInDb(db, b102.billId, {
      maintenanceAmount: b102.maintenanceAmount,
      shareContribution: 0,
      transferFee: 0,
      meterServiceCharge: 0,
      penalty: 0,
      shareTransferFee: 0,
      otherCharge: 0,
      remarks: null,
      reviewFlag: false,
      readings: [
        {
          readingId: b102.readings[0].readingId,
          previousReading: b102.readings[0].previousReading,
          currentReading: 1450,
          isMeterReset: false,
        },
      ],
      payments: [],
    });
    expect(next.error).toBeUndefined();

    next = updateBillInDb(next.db, b502.billId, {
      maintenanceAmount: b502.maintenanceAmount,
      shareContribution: 0,
      transferFee: 0,
      meterServiceCharge: 0,
      penalty: 0,
      shareTransferFee: 0,
      otherCharge: 0,
      remarks: null,
      reviewFlag: false,
      readings: [
        {
          readingId: b502.readings[0].readingId,
          previousReading: b502.readings[0].previousReading,
          currentReading: 1580,
          isMeterReset: false,
        },
        {
          readingId: b502.readings[1].readingId,
          previousReading: b502.readings[1].previousReading,
          currentReading: 880,
          isMeterReset: false,
        },
      ],
      payments: [],
    });
    expect(next.error).toBeUndefined();

    // Simulate localStorage write + read after navigating to Approvals and back
    const reloaded = JSON.parse(JSON.stringify(next.db));
    const afterB = computeBlockBillingData(reloaded, "cycle-2026-12", "BLOCK_B")!;
    const r102 = afterB.rows.find((r) => r.unitNumber === "102")!;
    const r502 = afterB.rows.find((r) => r.unitNumber === "502")!;

    expect(r102.readings[0].currentReading).toBe(1450);
    expect(r102.readings[0].unitsUsed).toBe(22);
    expect(r502.readings[0].currentReading).toBe(1580);
    expect(r502.readings[1].currentReading).toBe(880);
    expect(r502.totalWaterUnits).toBe(25 + 17);
  });

  it("carries forward fixed maintenance amounts across Jan-Dec 2027 (even if prior month had ₹0 advance override)", () => {
    let db = createSeedDatabase();
    // Create Jan-27 through Dec-27 sequentially
    for (let m = 1; m <= 12; m++) {
      const created = createCycleInDb(db, { year: 2027, month: m, waterRate: 15 });
      expect(created.error).toBeUndefined();
      db = created.db;
    }

    const janBlockA = computeBlockBillingData(db, "cycle-2027-01", "BLOCK_A")!;
    const janBlockB = computeBlockBillingData(db, "cycle-2027-01", "BLOCK_B")!;
    const janBlockC = computeBlockBillingData(db, "cycle-2027-01", "BLOCK_C")!;
    const janShops = computeBlockBillingData(db, "cycle-2027-01", "SHOP_NISHAN")!;
    const dec27BlockA = computeBlockBillingData(db, "cycle-2027-12", "BLOCK_A")!;
    const dec27Shops = computeBlockBillingData(db, "cycle-2027-12", "SHOP_NISHAN")!;

    const sumMaint = (rows: Array<{ maintenanceAmount: number }>) =>
      rows.reduce((s, r) => s + r.maintenanceAmount, 0);

    expect(sumMaint(janBlockA.rows)).toBe(14200);
    expect(sumMaint(janBlockB.rows)).toBe(15800);
    expect(sumMaint(janBlockC.rows)).toBe(21400);
    expect(sumMaint(janShops.rows)).toBe(14400);
    expect(sumMaint(dec27BlockA.rows)).toBe(14200);
    expect(sumMaint(dec27Shops.rows)).toBe(14400);

    // Every single 2027 unit keeps its positive fixed maintenance (none dropped to ₹0)
    expect(janBlockC.rows.find((r) => r.unitNumber === "402")?.maintenanceAmount).toBe(800);
  });

  it("repairs existing January-27 and February-27 bills that were saved with ₹0 maintenance without touching December-26", () => {
    let db = createSeedDatabase();
    db = createCycleInDb(db, { year: 2027, month: 1, waterRate: 15 }).db;
    db = createCycleInDb(db, { year: 2027, month: 2, waterRate: 15 }).db;

    // Simulate corrupted ₹0 maintenance saved in localStorage for Jan/Feb-27 AND unit defaults
    const brokenDb = {
      ...db,
      units: db.units.map((u) => ({ ...u, defaultMaintenance: 0 })),
      bills: db.bills.map((b) =>
        b.cycleId === "cycle-2027-01" || b.cycleId === "cycle-2027-02"
          ? { ...b, maintenanceAmount: 0, totalAmount: b.waterAmount }
          : b
      ),
    };

    const repaired = repairZeroMaintenanceInDb(brokenDb);
    expect(repaired.changed).toBe(true);

    const janMaint = repaired.db.bills
      .filter((b) => b.cycleId === "cycle-2027-01")
      .reduce((s, b) => s + b.maintenanceAmount, 0);
    const febMaint = repaired.db.bills
      .filter((b) => b.cycleId === "cycle-2027-02")
      .reduce((s, b) => s + b.maintenanceAmount, 0);
    expect(janMaint).toBe(65800);
    expect(febMaint).toBe(65800);

    // December-26 stays completely untouched
    const decOrig = db.bills.filter((b) => b.cycleId === "cycle-2026-12");
    const decAfter = repaired.db.bills.filter((b) => b.cycleId === "cycle-2026-12");
    expect(decAfter).toEqual(decOrig);
  });
});
