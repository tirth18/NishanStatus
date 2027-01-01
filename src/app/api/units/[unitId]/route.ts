import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchUnitSchema = z.object({
  srNo: z.number().int().min(1).max(9999).optional(),
  unitNumber: z.string().trim().min(1).max(60).optional(),
  ownerName: z.string().trim().min(1).max(160).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  defaultMaintenance: z.number().int().min(0).max(100000).optional(),
  isActive: z.boolean().optional(),
  addMeterLabel: z.string().trim().min(1).max(40).optional(),
  removeMeterId: z.string().min(1).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ unitId: string }> }
) {
  const { session, errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  const { unitId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = patchUnitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid unit update payload.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const existing = await prisma.unit.findUnique({
    where: { id: unitId },
    include: { meters: { orderBy: { sortOrder: "asc" } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "Unit not found." }, { status: 404 });
  }

  const d = parsed.data;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.unit.update({
      where: { id: unitId },
      data: {
        srNo: d.srNo ?? existing.srNo,
        unitNumber: d.unitNumber ?? existing.unitNumber,
        ownerName: d.ownerName ?? existing.ownerName,
        phone: d.phone !== undefined ? d.phone || null : existing.phone,
        defaultMaintenance: d.defaultMaintenance ?? existing.defaultMaintenance,
        isActive: d.isActive ?? existing.isActive,
      },
    });

    if (d.addMeterLabel && existing.hasWaterMeter) {
      const nextSort =
        existing.meters.length > 0
          ? Math.max(...existing.meters.map((m) => m.sortOrder)) + 1
          : 1;
      const newMeter = await tx.waterMeter.create({
        data: {
          unitId,
          meterLabel: d.addMeterLabel,
          sortOrder: nextSort,
        },
      });

      // Add meter reading slot to unapproved cycles
      const draftBills = await tx.monthlyBill.findMany({
        where: {
          unitId,
          status: { not: "APPROVED" },
        },
        include: { cycle: true },
      });
      for (const bill of draftBills) {
        await tx.meterReading.create({
          data: {
            billId: bill.id,
            meterId: newMeter.id,
            previousReading: 0,
            currentReading: null,
            isMeterReset: false,
            unitsUsed: null,
            rate: bill.cycle.waterRate,
            amount: 0,
          },
        });
      }
    }

    if (d.removeMeterId) {
      if (existing.meters.length <= 1 && existing.hasWaterMeter) {
        throw new Error("A metered unit must keep at least one water meter.");
      }
      await tx.waterMeter.delete({ where: { id: d.removeMeterId } });
    }

    await tx.auditLog.create({
      data: {
        action: "UPDATE_UNIT",
        entityType: "Unit",
        entityId: unitId,
        block: existing.block,
        actorEmail: session.email,
        detailsJson: d,
      },
    });

    return tx.unit.findUnique({
      where: { id: unitId },
      include: { meters: { orderBy: { sortOrder: "asc" } } },
    });
  });

  return NextResponse.json({ unit: updated });
}
