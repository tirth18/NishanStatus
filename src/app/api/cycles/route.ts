import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApprovalStatus, BillStatus, BlockType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/server-auth";
import { BLOCK_META, BLOCK_ORDER } from "@/lib/constants";
import { formatReceiptBatchPrefix, getCycleLabels } from "@/lib/format";
import { getSocietySettings } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createCycleSchema = z.object({
  year: z.number().int().min(2020).max(2099),
  month: z.number().int().min(1).max(12),
  waterRate: z.number().int().min(0).max(500).optional(),
});

export async function GET() {
  const { errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  const cycles = await prisma.billingCycle.findMany({
    orderBy: [{ year: "desc" }, { month: "desc" }],
    include: { approvals: true },
  });
  return NextResponse.json({ cycles });
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createCycleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid month/year parameters.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { year, month } = parsed.data;
  const existing = await prisma.billingCycle.findUnique({
    where: { year_month: { year, month } },
  });
  if (existing) {
    return NextResponse.json(
      { error: `Billing cycle ${existing.label} already exists.`, cycle: existing },
      { status: 409 }
    );
  }

  const settings = await getSocietySettings();
  const waterRate = parsed.data.waterRate ?? settings.defaultWaterRate;
  const { label, monthCodeGu, billingDate } = getCycleLabels(year, month);

  // Find immediately preceding cycle (or most recent prior cycle) to carry forward closing readings
  const priorCycle = await prisma.billingCycle.findFirst({
    where: {
      OR: [{ year: { lt: year } }, { year, month: { lt: month } }],
    },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });

  const carryForwardMap = new Map<string, number>();
  if (priorCycle) {
    const priorReadings = await prisma.meterReading.findMany({
      where: { bill: { cycleId: priorCycle.id } },
    });
    for (const pr of priorReadings) {
      carryForwardMap.set(
        pr.meterId,
        pr.currentReading !== null ? pr.currentReading : pr.previousReading
      );
    }
  }

  const activeUnits = await prisma.unit.findMany({
    where: { isActive: true },
    include: { meters: { orderBy: { sortOrder: "asc" } } },
    orderBy: [{ block: "asc" }, { srNo: "asc" }],
  });

  const created = await prisma.$transaction(async (tx) => {
    const cycle = await tx.billingCycle.create({
      data: {
        year,
        month,
        label,
        monthCodeGu,
        billingDate,
        waterRate,
      },
    });

    for (const block of BLOCK_ORDER) {
      await tx.blockApproval.create({
        data: {
          cycleId: cycle.id,
          block: block as BlockType,
          status: ApprovalStatus.DRAFT,
          receiptBatchPrefix: formatReceiptBatchPrefix(
            settings.receiptPrefixFormat,
            year,
            month,
            BLOCK_META[block].shortCode
          ),
        },
      });
    }

    for (const unit of activeUnits) {
      const bill = await tx.monthlyBill.create({
        data: {
          cycleId: cycle.id,
          unitId: unit.id,
          maintenanceAmount: unit.defaultMaintenance,
          totalWaterUnits: 0,
          waterAmount: 0,
          totalAmount: unit.defaultMaintenance,
          status: unit.hasWaterMeter ? BillStatus.INCOMPLETE : BillStatus.READY,
        },
      });

      if (unit.hasWaterMeter && unit.meters.length > 0) {
        await tx.meterReading.createMany({
          data: unit.meters.map((m) => ({
            billId: bill.id,
            meterId: m.id,
            previousReading: carryForwardMap.get(m.id) ?? 0,
            currentReading: null,
            isMeterReset: false,
            unitsUsed: null,
            rate: waterRate,
            amount: 0,
          })),
        });
      }
    }

    await tx.auditLog.create({
      data: {
        action: "CREATE_CYCLE",
        entityType: "BillingCycle",
        entityId: cycle.id,
        cycleId: cycle.id,
        actorEmail: session.email,
        detailsJson: {
          label,
          waterRate,
          unitCount: activeUnits.length,
          carriedFromCycle: priorCycle?.label ?? null,
        },
      },
    });

    return cycle;
  });

  return NextResponse.json({ cycle: created }, { status: 201 });
}
