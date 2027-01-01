import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BillStatus, BlockType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createUnitSchema = z.object({
  block: z.enum(["BLOCK_A", "BLOCK_B", "BLOCK_C", "SHOP_NISHAN"]),
  srNo: z.number().int().min(1).max(9999),
  unitNumber: z.string().trim().min(1).max(60),
  ownerName: z.string().trim().min(1).max(160),
  phone: z.string().trim().max(30).nullable().optional(),
  hasWaterMeter: z.boolean().optional(),
  defaultMaintenance: z.number().int().min(0).max(100000),
  meterCount: z.number().int().min(0).max(4).optional(),
});

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  const blockParam = request.nextUrl.searchParams.get("block");
  const units = await prisma.unit.findMany({
    where:
      blockParam && ["BLOCK_A", "BLOCK_B", "BLOCK_C", "SHOP_NISHAN"].includes(blockParam)
        ? { block: blockParam as BlockType }
        : undefined,
    include: { meters: { orderBy: { sortOrder: "asc" } } },
    orderBy: [{ block: "asc" }, { srNo: "asc" }, { unitNumber: "asc" }],
  });

  return NextResponse.json({ units });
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

  const parsed = createUnitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid unit data.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const block = d.block as BlockType;
  const hasWaterMeter =
    block === BlockType.SHOP_NISHAN ? false : d.hasWaterMeter ?? true;
  const meterCount = hasWaterMeter ? Math.max(1, d.meterCount ?? 1) : 0;

  const existing = await prisma.unit.findUnique({
    where: { block_unitNumber: { block, unitNumber: d.unitNumber } },
  });
  if (existing) {
    return NextResponse.json(
      { error: `Unit "${d.unitNumber}" already exists in ${block}.` },
      { status: 409 }
    );
  }

  const unit = await prisma.$transaction(async (tx) => {
    const createdUnit = await tx.unit.create({
      data: {
        block,
        srNo: d.srNo,
        unitNumber: d.unitNumber,
        ownerName: d.ownerName,
        phone: d.phone || null,
        hasWaterMeter,
        defaultMaintenance: d.defaultMaintenance,
        isActive: true,
      },
    });

    const meters = [];
    for (let i = 1; i <= meterCount; i++) {
      const m = await tx.waterMeter.create({
        data: {
          unitId: createdUnit.id,
          meterLabel: `Meter ${i}`,
          sortOrder: i,
        },
      });
      meters.push(m);
    }

    // Add to latest DRAFT billing cycle(s) for this block so it appears immediately
    const draftApprovals = await tx.blockApproval.findMany({
      where: { block, status: { not: "APPROVED" } },
      include: { cycle: true },
    });

    for (const da of draftApprovals) {
      const bill = await tx.monthlyBill.create({
        data: {
          cycleId: da.cycleId,
          unitId: createdUnit.id,
          maintenanceAmount: d.defaultMaintenance,
          totalAmount: d.defaultMaintenance,
          status: hasWaterMeter ? BillStatus.INCOMPLETE : BillStatus.READY,
        },
      });
      if (meters.length > 0) {
        await tx.meterReading.createMany({
          data: meters.map((m) => ({
            billId: bill.id,
            meterId: m.id,
            previousReading: 0,
            currentReading: null,
            isMeterReset: false,
            unitsUsed: null,
            rate: da.cycle.waterRate,
            amount: 0,
          })),
        });
      }
    }

    await tx.auditLog.create({
      data: {
        action: "CREATE_UNIT",
        entityType: "Unit",
        entityId: createdUnit.id,
        block,
        actorEmail: session.email,
        detailsJson: { unitNumber: d.unitNumber, ownerName: d.ownerName, meterCount },
      },
    });

    return tx.unit.findUnique({
      where: { id: createdUnit.id },
      include: { meters: { orderBy: { sortOrder: "asc" } } },
    });
  });

  return NextResponse.json({ unit }, { status: 201 });
}
