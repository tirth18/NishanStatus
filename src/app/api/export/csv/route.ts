import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/server-auth";
import { getBlockBillingData } from "@/lib/data";
import { BLOCK_META, BLOCK_ORDER, parseBlockParam } from "@/lib/constants";
import { escapeCsvCell } from "@/lib/format";
import { formatDualMeterReadingLine, formatDualMeterUnitsLine, sumOtherFees } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  const cycleId = request.nextUrl.searchParams.get("cycleId");
  const blockParam = request.nextUrl.searchParams.get("block");
  if (!cycleId) {
    return NextResponse.json({ error: "cycleId is required." }, { status: 400 });
  }

  const parsedBlock = blockParam ? parseBlockParam(blockParam) : null;
  const blocksToExport = parsedBlock ? [parsedBlock] : BLOCK_ORDER;

  const lines: string[] = [];
  let cycleLabel = "Billing";

  for (const block of blocksToExport) {
    const data = await getBlockBillingData(cycleId, block);
    if (!data) continue;
    cycleLabel = data.cycle.label;
    const meta = BLOCK_META[block];

    lines.push(escapeCsvCell(`${meta.labelEn} - ${data.cycle.label}`));
    if (meta.hasWaterMeter) {
      lines.push(
        [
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
          "નોંધ",
          "Status",
        ]
          .map(escapeCsvCell)
          .join(",")
      );

      for (const r of data.rows) {
        const upi = r.payments.filter((p) => p.mode === "UPI").reduce((s, p) => s + p.amount, 0);
        const cash = r.payments.filter((p) => p.mode === "CASH").reduce((s, p) => s + p.amount, 0);
        const cheque = r.payments.filter((p) => p.mode === "CHEQUE").reduce((s, p) => s + p.amount, 0);
        const other = sumOtherFees(r);

        lines.push(
          [
            r.srNo,
            r.ownerName,
            r.unitNumber,
            formatDualMeterReadingLine(
              r.readings.map((m) => ({ meterLabel: m.meterLabel, value: m.currentReading }))
            ),
            formatDualMeterReadingLine(
              r.readings.map((m) => ({ meterLabel: m.meterLabel, value: m.previousReading }))
            ),
            formatDualMeterUnitsLine(r.readings.map((m) => m.unitsUsed)),
            data.cycle.waterRate,
            r.waterAmount,
            r.maintenanceAmount,
            other,
            r.totalAmount,
            upi,
            cash,
            cheque,
            r.remarks ?? "",
            r.status,
          ]
            .map(escapeCsvCell)
            .join(",")
        );
      }
    } else {
      lines.push(
        [
          "NO.",
          "SHOP NO.",
          "NAME",
          "MAINTENANCE",
          "OTHER FEES",
          "TOTAL",
          "UPI",
          "CASH",
          "CHEQUE",
          "REMARKS",
          "STATUS",
        ]
          .map(escapeCsvCell)
          .join(",")
      );

      for (const r of data.rows) {
        const upi = r.payments.filter((p) => p.mode === "UPI").reduce((s, p) => s + p.amount, 0);
        const cash = r.payments.filter((p) => p.mode === "CASH").reduce((s, p) => s + p.amount, 0);
        const cheque = r.payments.filter((p) => p.mode === "CHEQUE").reduce((s, p) => s + p.amount, 0);
        const other = sumOtherFees(r);
        lines.push(
          [
            r.srNo,
            r.unitNumber,
            r.ownerName,
            r.maintenanceAmount,
            other,
            r.totalAmount,
            upi,
            cash,
            cheque,
            r.remarks ?? "",
            r.status,
          ]
            .map(escapeCsvCell)
            .join(",")
        );
      }
    }
    lines.push("");
  }

  // UTF-8 BOM ensures Microsoft Excel opens Gujarati characters cleanly
  const csvWithBom = "\uFEFF" + lines.join("\r\n");
  const safeLabel = cycleLabel.replace(/[^a-zA-Z0-9_-]/g, "_");
  const suffix = parsedBlock ? `_${parsedBlock}` : "_ALL";

  return new NextResponse(csvWithBom, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="Nishan_Status_${safeLabel}${suffix}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
