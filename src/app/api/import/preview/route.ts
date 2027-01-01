import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import type { BlockType } from "@/lib/types";
import { parseBlockParam } from "@/lib/constants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type StatelessParsedSpreadsheetRow = {
  block: BlockType;
  unitNumber: string;
  meterLabel: string;
  previousReading: number | null;
  currentReading: number | null;
  maintenanceAmount: number | null;
  remarks: string | null;
};

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function parseNullableInt(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim().replace(/,/g, "");
  if (!str) return null;
  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  return Math.round(num);
}

/**
 * Stateless in-memory spreadsheet parser (.xlsx / .csv).
 * Zero database — returns parsed rows so the browser matches & saves them locally.
 */
export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const file = formData.get("file");
  const defaultBlockRaw = String(formData.get("block") ?? "BLOCK_A");
  const defaultBlock = parseBlockParam(defaultBlockRaw) ?? "BLOCK_A";

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Please upload an .xlsx or .csv file." },
      { status: 400 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const fileName = file.name.toLowerCase();
  const rawRows: StatelessParsedSpreadsheetRow[] = [];

  if (fileName.endsWith(".csv")) {
    const text = new TextDecoder("utf-8").decode(arrayBuffer).replace(/^\uFEFF/, "");
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      return NextResponse.json({ error: "CSV file has no data rows." }, { status: 400 });
    }
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    const findIdx = (terms: string[]) =>
      headers.findIndex((h) => terms.some((t) => h.includes(t)));

    const unitIdx = findIdx(["unit", "flat", "shop", "ઘર", "દુકાન"]);
    const blockIdx = findIdx(["block", "section"]);
    const meterIdx = findIdx(["meter", "મીટર"]);
    const prevIdx = findIdx(["prev", "previous", "અગાઉનું", "આગાઉનું"]);
    const curIdx = findIdx(["current", "cur", "હાલનું"]);
    const maintIdx = findIdx(["maint", "amount", "મેન્ટેનન્સ"]);
    const remarkIdx = findIdx(["remark", "note", "નોંધ"]);

    if (unitIdx === -1) {
      return NextResponse.json(
        { error: "CSV must contain a unit/flat/shop column (e.g. unitNumber or ઘર નં)." },
        { status: 400 }
      );
    }

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const unitNumber = cols[unitIdx]?.trim();
      if (!unitNumber) continue;
      const b =
        blockIdx >= 0 && cols[blockIdx]
          ? parseBlockParam(cols[blockIdx]) ?? defaultBlock
          : defaultBlock;
      rawRows.push({
        block: b,
        unitNumber,
        meterLabel: meterIdx >= 0 && cols[meterIdx] ? cols[meterIdx] : "Meter 1",
        previousReading: prevIdx >= 0 ? parseNullableInt(cols[prevIdx]) : null,
        currentReading: curIdx >= 0 ? parseNullableInt(cols[curIdx]) : null,
        maintenanceAmount: maintIdx >= 0 ? parseNullableInt(cols[maintIdx]) : null,
        remarks: remarkIdx >= 0 && cols[remarkIdx] ? cols[remarkIdx] : null,
      });
    }
  } else if (fileName.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) {
      return NextResponse.json({ error: "Excel workbook has no sheets." }, { status: 400 });
    }

    let headerRowIdx = 1;
    let headers: string[] = [];
    for (let r = 1; r <= Math.min(5, ws.rowCount); r++) {
      const vals = (ws.getRow(r).values as Array<unknown>)
        .slice(1)
        .map((v) => String(v ?? "").toLowerCase().trim());
      if (
        vals.some((h) =>
          ["unit", "flat", "shop", "ઘર", "દુકાન"].some((t) => h.includes(t))
        )
      ) {
        headerRowIdx = r;
        headers = vals;
        break;
      }
    }

    const findIdx = (terms: string[]) =>
      headers.findIndex((h) => terms.some((t) => h.includes(t)));
    const unitIdx = findIdx(["unit", "flat", "shop", "ઘર", "દુકાન"]);
    const blockIdx = findIdx(["block", "section"]);
    const meterIdx = findIdx(["meter", "મીટર"]);
    const prevIdx = findIdx(["prev", "previous", "અગાઉનું", "આગાઉનું"]);
    const curIdx = findIdx(["current", "cur", "હાલનું"]);
    const maintIdx = findIdx(["maint", "amount", "મેન્ટેનન્સ"]);
    const remarkIdx = findIdx(["remark", "note", "નોંધ"]);

    if (unitIdx === -1) {
      return NextResponse.json(
        { error: "Excel sheet must include a unit/flat/shop column header." },
        { status: 400 }
      );
    }

    for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const getVal = (idx: number) => {
        if (idx < 0) return null;
        const cellVal = row.getCell(idx + 1).value;
        if (cellVal && typeof cellVal === "object" && "result" in cellVal) {
          return (cellVal as { result?: unknown }).result ?? null;
        }
        return cellVal;
      };
      const unitNumber = String(getVal(unitIdx) ?? "").trim();
      if (!unitNumber) continue;
      const b =
        blockIdx >= 0 && getVal(blockIdx)
          ? parseBlockParam(String(getVal(blockIdx))) ?? defaultBlock
          : defaultBlock;
      rawRows.push({
        block: b,
        unitNumber,
        meterLabel:
          meterIdx >= 0 && getVal(meterIdx)
            ? String(getVal(meterIdx)).trim()
            : "Meter 1",
        previousReading: prevIdx >= 0 ? parseNullableInt(getVal(prevIdx)) : null,
        currentReading: curIdx >= 0 ? parseNullableInt(getVal(curIdx)) : null,
        maintenanceAmount: maintIdx >= 0 ? parseNullableInt(getVal(maintIdx)) : null,
        remarks:
          remarkIdx >= 0 && getVal(remarkIdx)
            ? String(getVal(remarkIdx)).trim()
            : null,
      });
    }
  } else {
    return NextResponse.json(
      { error: "Unsupported file format. Upload .xlsx or .csv." },
      { status: 400 }
    );
  }

  return NextResponse.json({
    totalRows: rawRows.length,
    rows: rawRows,
  });
}
