import ExcelJS from "exceljs";
import type { BlockType, SocietySettingsDTO, BillingGridRowDTO, ApprovalStatus } from "./types";
import { BLOCK_META } from "./constants";
import { formatDateDDMMYYYY } from "./format";

export type StatelessExcelBlockInput = {
  cycle: {
    label: string;
    billingDate: string;
    waterRate: number;
  };
  block: BlockType;
  approval: {
    status: ApprovalStatus;
  };
  rows: BillingGridRowDTO[];
};

function styleHeaderRow(row: ExcelJS.Row, fillHex = "1E3A8A") {
  row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10, name: "Noto Sans Gujarati" };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${fillHex}` } };
  row.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  row.height = 28;
  row.eachCell((cell) => {
    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" },
    };
  });
}

function applyThinBorders(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };
  });
}

export async function generateCycleExcelBufferFromData(input: {
  settings: SocietySettingsDTO;
  blocks: StatelessExcelBlockInput[];
}): Promise<{
  buffer: Buffer;
  filename: string;
}> {
  const { settings, blocks } = input;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Nishan Status Billing Software";
  workbook.created = new Date();

  const sheetMeta: Array<{
    block: BlockType;
    sheetName: string;
    totalRowIndex: number;
    waterCol?: string;
    maintCol: string;
    otherCol: string;
    totalCol: string;
    upiCol: string;
    cashCol: string;
    chequeCol: string;
    unitCount: number;
    status: string;
  }> = [];

  let cycleLabel = "Billing";

  for (const data of blocks) {
    const block = data.block;
    cycleLabel = data.cycle.label;

    const meta = BLOCK_META[block];
    const ws = workbook.addWorksheet(meta.sheetName, {
      views: [{ state: "frozen", ySplit: 3 }],
    });

    // Title Banner
    const isShop = !meta.hasWaterMeter;
    const totalCols = isShop ? 10 : 15;
    ws.mergeCells(1, 1, 1, totalCols);
    const titleCell = ws.getCell(1, 1);
    titleCell.value = `${settings.societyNameGu} — ${meta.labelEn} (${data.cycle.label}) | Billing Date: ${formatDateDDMMYYYY(data.cycle.billingDate)}`;
    titleCell.font = { bold: true, size: 12, color: { argb: "FF0F172A" } };
    titleCell.alignment = { vertical: "middle", horizontal: "center" };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    ws.getRow(1).height = 24;

    ws.getRow(2).height = 8;

    if (!isShop) {
      const headerRow = ws.getRow(3);
      headerRow.values = [
        "ક્રમ",
        "નામ",
        "ઘર નં",
        "હાલનું વાંચન",
        "આગાઉનું વાંચન",
        "વપરાયેલ યુનિટ",
        "ભાવ",
        "પાણીની રકમ",
        "મેન્ટેનન્સની રકમ",
        "અન્ય ફી",
        "કુલ રકમ",
        "યુપીઆઈ",
        "રોકડા",
        "ચેક",
        "નોંધ / સ્થિતિ",
      ];
      styleHeaderRow(headerRow);

      ws.columns = [
        { width: 7 },
        { width: 28 },
        { width: 12 },
        { width: 14 },
        { width: 14 },
        { width: 13 },
        { width: 9 },
        { width: 13 },
        { width: 15 },
        { width: 12 },
        { width: 13 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 26 },
      ];

      let rowIdx = 4;
      const startRow = 4;
      for (const row of data.rows) {
        const upiPaid = row.payments
          .filter((p) => p.mode === "UPI")
          .reduce((s, p) => s + p.amount, 0);
        const cashPaid = row.payments
          .filter((p) => p.mode === "CASH")
          .reduce((s, p) => s + p.amount, 0);
        const chequePaid = row.payments
          .filter((p) => p.mode === "CHEQUE")
          .reduce((s, p) => s + p.amount, 0);
        const otherFees =
          row.shareContribution +
          row.transferFee +
          row.meterServiceCharge +
          row.penalty +
          row.shareTransferFee +
          row.otherCharge;

        const meterCount = row.readings.length;
        if (meterCount <= 1) {
          const r = row.readings[0];
          const curVal = r?.currentReading ?? null;
          const prevVal = r?.previousReading ?? 0;
          const rateVal = r?.rate ?? data.cycle.waterRate;
          const excelRow = ws.getRow(rowIdx);

          excelRow.getCell(1).value = row.srNo;
          excelRow.getCell(2).value = row.ownerName;
          excelRow.getCell(3).value = row.unitNumber;
          excelRow.getCell(4).value = curVal; // null -> blank cell
          excelRow.getCell(5).value = prevVal;
          // Guarded Excel formula so blank readings NEVER become negative!
          excelRow.getCell(6).value = r?.isMeterReset
            ? { formula: `IF(ISBLANK(D${rowIdx}),"",D${rowIdx})` }
            : { formula: `IF(ISBLANK(D${rowIdx}),"",IF(D${rowIdx}<E${rowIdx},"ERR",D${rowIdx}-E${rowIdx}))` };
          excelRow.getCell(7).value = rateVal;
          excelRow.getCell(8).value = {
            formula: `IF(ISNUMBER(F${rowIdx}),F${rowIdx}*G${rowIdx},0)`,
          };
          excelRow.getCell(9).value = row.maintenanceAmount;
          excelRow.getCell(10).value = otherFees;
          excelRow.getCell(11).value = {
            formula: `H${rowIdx}+I${rowIdx}+J${rowIdx}`,
          };
          excelRow.getCell(12).value = upiPaid;
          excelRow.getCell(13).value = cashPaid;
          excelRow.getCell(14).value = chequePaid;
          excelRow.getCell(15).value =
            row.remarks ?? (curVal === null ? "Pending Reading" : row.status);
          applyThinBorders(excelRow);
          excelRow.alignment = { vertical: "middle" };
          rowIdx++;
        } else {
          // Dual-meter grouped rows inside the Excel sheet
          const firstMeterRow = rowIdx;
          const lastMeterRow = rowIdx + meterCount - 1;
          for (let mIdx = 0; mIdx < meterCount; mIdx++) {
            const r = row.readings[mIdx];
            const excelRow = ws.getRow(rowIdx);
            if (mIdx === 0) {
              excelRow.getCell(1).value = row.srNo;
              excelRow.getCell(2).value = row.ownerName;
              excelRow.getCell(3).value = row.unitNumber;
            } else {
              excelRow.getCell(1).value = "";
              excelRow.getCell(2).value = `↳ ${r.meterLabel}`;
              excelRow.getCell(3).value = `${row.unitNumber} (${r.meterLabel})`;
            }
            excelRow.getCell(4).value = r.currentReading ?? null;
            excelRow.getCell(5).value = r.previousReading;
            excelRow.getCell(6).value = r.isMeterReset
              ? { formula: `IF(ISBLANK(D${rowIdx}),"",D${rowIdx})` }
              : { formula: `IF(ISBLANK(D${rowIdx}),"",IF(D${rowIdx}<E${rowIdx},"ERR",D${rowIdx}-E${rowIdx}))` };
            excelRow.getCell(7).value = r.rate;
            excelRow.getCell(8).value = {
              formula: `IF(ISNUMBER(F${rowIdx}),F${rowIdx}*G${rowIdx},0)`,
            };
            if (mIdx === 0) {
              excelRow.getCell(9).value = row.maintenanceAmount;
              excelRow.getCell(10).value = otherFees;
              excelRow.getCell(11).value = {
                formula: `SUM(H${firstMeterRow}:H${lastMeterRow})+I${firstMeterRow}+J${firstMeterRow}`,
              };
              excelRow.getCell(12).value = upiPaid;
              excelRow.getCell(13).value = cashPaid;
              excelRow.getCell(14).value = chequePaid;
              excelRow.getCell(15).value = row.remarks ?? `${meterCount} Meters`;
            } else {
              excelRow.getCell(9).value = 0;
              excelRow.getCell(10).value = 0;
              excelRow.getCell(11).value = 0;
              excelRow.getCell(12).value = 0;
              excelRow.getCell(13).value = 0;
              excelRow.getCell(14).value = 0;
              excelRow.getCell(15).value = "";
            }
            applyThinBorders(excelRow);
            rowIdx++;
          }
        }
      }

      const endRow = Math.max(startRow, rowIdx - 1);
      const totalRow = ws.getRow(rowIdx);
      totalRow.getCell(2).value = "કુલ (TOTAL)";
      totalRow.getCell(6).value = { formula: `SUM(F${startRow}:F${endRow})` };
      totalRow.getCell(8).value = { formula: `SUM(H${startRow}:H${endRow})` };
      totalRow.getCell(9).value = { formula: `SUM(I${startRow}:I${endRow})` };
      totalRow.getCell(10).value = { formula: `SUM(J${startRow}:J${endRow})` };
      totalRow.getCell(11).value = { formula: `SUM(K${startRow}:K${endRow})` };
      totalRow.getCell(12).value = { formula: `SUM(L${startRow}:L${endRow})` };
      totalRow.getCell(13).value = { formula: `SUM(M${startRow}:M${endRow})` };
      totalRow.getCell(14).value = { formula: `SUM(N${startRow}:N${endRow})` };
      totalRow.font = { bold: true };
      totalRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      applyThinBorders(totalRow);

      // Currency formats
      for (const col of [8, 9, 10, 11, 12, 13, 14]) {
        ws.getColumn(col).numFmt = "#,##0";
      }

      sheetMeta.push({
        block,
        sheetName: meta.sheetName,
        totalRowIndex: rowIdx,
        waterCol: "H",
        maintCol: "I",
        otherCol: "J",
        totalCol: "K",
        upiCol: "L",
        cashCol: "M",
        chequeCol: "N",
        unitCount: data.rows.length,
        status: data.approval.status,
      });
    } else {
      // SHOP_NISHAN sheet
      const headerRow = ws.getRow(3);
      headerRow.values = [
        "NO.",
        "SHOP NO.",
        "NAME",
        "MAINTENANCE",
        "OTHER FEES",
        "TOTAL",
        "UPI",
        "CASH",
        "CHEQUE",
        "REMARK / STATUS",
      ];
      styleHeaderRow(headerRow);
      ws.columns = [
        { width: 7 },
        { width: 24 },
        { width: 30 },
        { width: 15 },
        { width: 13 },
        { width: 14 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 24 },
      ];

      let rowIdx = 4;
      const startRow = 4;
      for (const row of data.rows) {
        const upiPaid = row.payments
          .filter((p) => p.mode === "UPI")
          .reduce((s, p) => s + p.amount, 0);
        const cashPaid = row.payments
          .filter((p) => p.mode === "CASH")
          .reduce((s, p) => s + p.amount, 0);
        const chequePaid = row.payments
          .filter((p) => p.mode === "CHEQUE")
          .reduce((s, p) => s + p.amount, 0);
        const otherFees =
          row.shareContribution +
          row.transferFee +
          row.meterServiceCharge +
          row.penalty +
          row.shareTransferFee +
          row.otherCharge;

        const excelRow = ws.getRow(rowIdx);
        excelRow.getCell(1).value = row.srNo;
        excelRow.getCell(2).value = row.unitNumber;
        excelRow.getCell(3).value = row.ownerName;
        excelRow.getCell(4).value = row.maintenanceAmount;
        excelRow.getCell(5).value = otherFees;
        excelRow.getCell(6).value = { formula: `D${rowIdx}+E${rowIdx}` };
        excelRow.getCell(7).value = upiPaid;
        excelRow.getCell(8).value = cashPaid;
        excelRow.getCell(9).value = chequePaid;
        excelRow.getCell(10).value = row.remarks ?? row.status;
        applyThinBorders(excelRow);
        rowIdx++;
      }

      const endRow = Math.max(startRow, rowIdx - 1);
      const totalRow = ws.getRow(rowIdx);
      totalRow.getCell(3).value = "TOTAL";
      totalRow.getCell(4).value = { formula: `SUM(D${startRow}:D${endRow})` };
      totalRow.getCell(5).value = { formula: `SUM(E${startRow}:E${endRow})` };
      totalRow.getCell(6).value = { formula: `SUM(F${startRow}:F${endRow})` };
      totalRow.getCell(7).value = { formula: `SUM(G${startRow}:G${endRow})` };
      totalRow.getCell(8).value = { formula: `SUM(H${startRow}:H${endRow})` };
      totalRow.getCell(9).value = { formula: `SUM(I${startRow}:I${endRow})` };
      totalRow.font = { bold: true };
      totalRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      applyThinBorders(totalRow);

      for (const col of [4, 5, 6, 7, 8, 9]) {
        ws.getColumn(col).numFmt = "#,##0";
      }

      sheetMeta.push({
        block,
        sheetName: meta.sheetName,
        totalRowIndex: rowIdx,
        maintCol: "D",
        otherCol: "E",
        totalCol: "F",
        upiCol: "G",
        cashCol: "H",
        chequeCol: "I",
        unitCount: data.rows.length,
        status: data.approval.status,
      });
    }
  }

  // MASTER_SUMMARY Sheet with cross-sheet LIVE Excel references
  const summaryWs = workbook.addWorksheet("MASTER_SUMMARY");
  summaryWs.mergeCells(1, 1, 1, 11);
  const st = summaryWs.getCell(1, 1);
  st.value = `${settings.societyNameGu} — MASTER SUMMARY (${cycleLabel})`;
  st.font = { bold: true, size: 13 };
  st.alignment = { vertical: "middle", horizontal: "center" };
  st.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBEAFE" } };
  summaryWs.getRow(1).height = 28;

  const sh = summaryWs.getRow(3);
  sh.values = [
    "Section",
    "Units",
    "Water (₹)",
    "Maintenance (₹)",
    "Other Fees (₹)",
    "Total Billed (₹)",
    "UPI / Online (₹)",
    "Cash (₹)",
    "Cheque (₹)",
    "Pending (₹)",
    "Status",
  ];
  styleHeaderRow(sh, "0F172A");

  summaryWs.columns = [
    { width: 20 },
    { width: 10 },
    { width: 14 },
    { width: 16 },
    { width: 15 },
    { width: 16 },
    { width: 15 },
    { width: 13 },
    { width: 13 },
    { width: 15 },
    { width: 16 },
  ];

  let sr = 4;
  for (const sm of sheetMeta) {
    const r = summaryWs.getRow(sr);
    r.getCell(1).value = BLOCK_META[sm.block].labelEn;
    r.getCell(2).value = sm.unitCount;
    r.getCell(3).value = sm.waterCol
      ? { formula: `'${sm.sheetName}'!${sm.waterCol}${sm.totalRowIndex}` }
      : 0;
    r.getCell(4).value = { formula: `'${sm.sheetName}'!${sm.maintCol}${sm.totalRowIndex}` };
    r.getCell(5).value = { formula: `'${sm.sheetName}'!${sm.otherCol}${sm.totalRowIndex}` };
    r.getCell(6).value = { formula: `'${sm.sheetName}'!${sm.totalCol}${sm.totalRowIndex}` };
    r.getCell(7).value = { formula: `'${sm.sheetName}'!${sm.upiCol}${sm.totalRowIndex}` };
    r.getCell(8).value = { formula: `'${sm.sheetName}'!${sm.cashCol}${sm.totalRowIndex}` };
    r.getCell(9).value = { formula: `'${sm.sheetName}'!${sm.chequeCol}${sm.totalRowIndex}` };
    r.getCell(10).value = { formula: `F${sr}-(G${sr}+H${sr}+I${sr})` };
    r.getCell(11).value = sm.status;
    applyThinBorders(r);
    sr++;
  }

  const gRow = summaryWs.getRow(sr);
  gRow.getCell(1).value = "GRAND TOTAL";
  for (const col of [2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const letter = String.fromCharCode(64 + col);
    gRow.getCell(col).value = { formula: `SUM(${letter}4:${letter}${sr - 1})` };
  }
  gRow.font = { bold: true };
  gRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
  applyThinBorders(gRow);

  for (const col of [3, 4, 5, 6, 7, 8, 9, 10]) {
    summaryWs.getColumn(col).numFmt = "#,##0";
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  const safeLabel = cycleLabel.replace(/[^a-zA-Z0-9_-]/g, "_");
  return {
    buffer: Buffer.from(arrayBuffer),
    filename: `Nishan_Status_${safeLabel}.xlsx`,
  };
}
