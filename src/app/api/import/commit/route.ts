import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BillStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/server-auth";
import { calculateMonthlyBill } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const commitRowSchema = z.object({
  block: z.enum(["BLOCK_A", "BLOCK_B", "BLOCK_C", "SHOP_NISHAN"]),
  matchedUnitId: z.string().min(1),
  meterLabel: z.string().optional(),
  currentReading: z.number().int().min(0).nullable().optional(),
  maintenanceAmount: z.number().int().min(0).nullable().optional(),
  remarks: z.string().max(500).nullable().optional(),
});

const commitSchema = z.object({
  cycleId: z.string().min(1),
  rows: z.array(commitRowSchema).min(1),
});

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = commitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid import commit payload." },
      { status: 400 }
    );
  }

  const { cycleId, rows } = parsed.data;
  const approvals = await prisma.blockApproval.findMany({ where: { cycleId } });
  const lockedBlocks = new Set(
    approvals.filter((a) => a.status === "APPROVED").map((a) => a.block)
  );

  let updatedCount = 0;
  let skippedLockedCount = 0;

  await prisma.$transaction(async (tx) => {
    for (const row of rows) {
      if (lockedBlocks.has(row.block)) {
        skippedLockedCount++;
        continue;
      }

      const bill = await tx.monthlyBill.findUnique({
        where: { cycleId_unitId: { cycleId, unitId: row.matchedUnitId } },
        include: {
          unit: true,
          readings: { include: { meter: true }, orderBy: { meter: { sortOrder: "asc" } } },
          payments: true,
        },
      });
      if (!bill) continue;

      const updatedReadings = bill.readings.map((mr, idx) => {
        const isTargetMeter =
          row.meterLabel
            ? mr.meter.meterLabel.toLowerCase() === row.meterLabel.toLowerCase()
            : idx === 0;
        const nextCur =
          isTargetMeter && row.currentReading !== undefined && row.currentReading !== null
            ? row.currentReading
            : mr.currentReading;
        return {
          ...mr,
          currentReading: nextCur,
        };
      });

      const nextMaint =
        row.maintenanceAmount !== undefined && row.maintenanceAmount !== null
          ? row.maintenanceAmount
          : bill.maintenanceAmount;

      const calc = calculateMonthlyBill({
        hasWaterMeter: bill.unit.hasWaterMeter,
        meters: updatedReadings.map((r) => ({
          previousReading: r.previousReading,
          currentReading: r.currentReading,
          isMeterReset: r.isMeterReset,
          rate: r.rate,
        })),
        fees: {
          maintenanceAmount: nextMaint,
          shareContribution: bill.shareContribution,
          transferFee: bill.transferFee,
          meterServiceCharge: bill.meterServiceCharge,
          penalty: bill.penalty,
          shareTransferFee: bill.shareTransferFee,
          otherCharge: bill.otherCharge,
        },
        payments: bill.payments.map((p) => ({ mode: p.mode, amount: p.amount })),
      });

      for (let i = 0; i < updatedReadings.length; i++) {
        await tx.meterReading.update({
          where: { id: updatedReadings[i].id },
          data: {
            currentReading: updatedReadings[i].currentReading,
            unitsUsed: calc.meterResults[i].unitsUsed,
            amount: calc.meterResults[i].amount,
          },
        });
      }

      await tx.monthlyBill.update({
        where: { id: bill.id },
        data: {
          maintenanceAmount: nextMaint,
          totalWaterUnits: calc.totalWaterUnits,
          waterAmount: calc.waterAmount,
          totalAmount: calc.totalAmount,
          remarks: row.remarks !== undefined && row.remarks !== null ? row.remarks : bill.remarks,
          status: calc.status as BillStatus,
        },
      });
      updatedCount++;
    }

    await tx.auditLog.create({
      data: {
        action: "IMPORT_COMMIT",
        entityType: "MonthlyBill",
        cycleId,
        actorEmail: session.email,
        detailsJson: { updatedCount, skippedLockedCount },
      },
    });
  });

  return NextResponse.json({ ok: true, updatedCount, skippedLockedCount });
}
