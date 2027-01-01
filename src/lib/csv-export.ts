import type { BillingDatabase } from "./types";
import { BLOCK_META, BLOCK_ORDER } from "./constants";
import { computeBlockBillingData } from "./local-store";
import { escapeCsvCell } from "./format";
import { sumOtherFees } from "./billing";

/**
 * Generates a UTF-8 with BOM CSV file client-side (zero server/DB needed)
 * so Microsoft Excel opens Gujarati text correctly.
 */
export function downloadCycleCsv(db: BillingDatabase, cycleId: string): void {
  const header = [
    "Block",
    "Sr",
    "Unit No",
    "Owner Name",
    "Meter",
    "Previous Reading",
    "Current Reading",
    "Units Used",
    "Rate",
    "Water Amount",
    "Maintenance",
    "Other Fees",
    "Total Amount",
    "UPI",
    "Cash",
    "Cheque",
    "Status",
    "Remarks",
  ];

  const lines: string[] = [header.map(escapeCsvCell).join(",")];
  let cycleLabel = "Billing";

  for (const block of BLOCK_ORDER) {
    const data = computeBlockBillingData(db, cycleId, block);
    if (!data) continue;
    cycleLabel = data.cycle.label;

    for (const row of data.rows) {
      const upi = row.payments
        .filter((p) => p.mode === "UPI")
        .reduce((s, p) => s + p.amount, 0);
      const cash = row.payments
        .filter((p) => p.mode === "CASH")
        .reduce((s, p) => s + p.amount, 0);
      const cheque = row.payments
        .filter((p) => p.mode === "CHEQUE")
        .reduce((s, p) => s + p.amount, 0);
      const otherFees = sumOtherFees(row);

      if (row.readings.length === 0) {
        lines.push(
          [
            BLOCK_META[block].labelEn,
            row.srNo,
            row.unitNumber,
            row.ownerName,
            "—",
            "",
            "",
            "",
            "",
            0,
            row.maintenanceAmount,
            otherFees,
            row.totalAmount,
            upi,
            cash,
            cheque,
            row.status,
            row.remarks ?? "",
          ]
            .map(escapeCsvCell)
            .join(",")
        );
      } else {
        row.readings.forEach((m, idx) => {
          lines.push(
            [
              BLOCK_META[block].labelEn,
              idx === 0 ? row.srNo : "",
              row.unitNumber,
              idx === 0 ? row.ownerName : `${row.ownerName} (${m.meterLabel})`,
              m.meterLabel,
              m.previousReading,
              m.currentReading ?? "",
              m.unitsUsed ?? "",
              m.rate,
              m.amount,
              idx === 0 ? row.maintenanceAmount : 0,
              idx === 0 ? otherFees : 0,
              idx === 0 ? row.totalAmount : 0,
              idx === 0 ? upi : 0,
              idx === 0 ? cash : 0,
              idx === 0 ? cheque : 0,
              row.status,
              idx === 0 ? row.remarks ?? "" : "",
            ]
              .map(escapeCsvCell)
              .join(",")
          );
        });
      }
    }
  }

  const csvContent = "\uFEFF" + lines.join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Nishan_Status_${cycleLabel.replace(/[^a-zA-Z0-9_-]/g, "_")}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Triggers the stateless server-side exceljs workbook generator (NO database).
 */
export async function downloadCycleExcel(
  db: BillingDatabase,
  cycleId: string
): Promise<void> {
  const blocks = BLOCK_ORDER.map((block) =>
    computeBlockBillingData(db, cycleId, block)
  ).filter(Boolean);
  if (blocks.length === 0) return;

  const res = await fetch("/api/export/excel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      settings: db.settings,
      blocks,
    }),
  });

  if (!res.ok) {
    throw new Error("Could not generate Excel workbook.");
  }

  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const match = cd.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? "Nishan_Status_Billing.xlsx";

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadFullJsonBackup(db: BillingDatabase): void {
  const json = JSON.stringify(db, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const dateStr = new Date().toISOString().slice(0, 10);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Nishan_Status_Backup_${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
