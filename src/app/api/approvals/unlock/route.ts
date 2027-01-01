import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApprovalStatus, BillStatus, BlockType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const unlockSchema = z.object({
  cycleId: z.string().min(1),
  block: z.enum(["BLOCK_A", "BLOCK_B", "BLOCK_C", "SHOP_NISHAN"]),
  reason: z.string().trim().min(3, "Please provide a reason for unlocking."),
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

  const parsed = unlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid unlock request." },
      { status: 400 }
    );
  }

  const { cycleId, reason } = parsed.data;
  const block = parsed.data.block as BlockType;

  await prisma.$transaction(async (tx) => {
    await tx.blockApproval.upsert({
      where: { cycleId_block: { cycleId, block } },
      update: {
        status: ApprovalStatus.DRAFT,
        notes: `Reopened: ${reason}`,
      },
      create: {
        cycleId,
        block,
        status: ApprovalStatus.DRAFT,
        notes: `Reopened: ${reason}`,
      },
    });

    const bills = await tx.monthlyBill.findMany({
      where: { cycleId, unit: { block } },
      include: { unit: true, readings: true },
    });

    for (const bill of bills) {
      const hasMissing =
        bill.unit.hasWaterMeter &&
        bill.readings.some((r) => r.currentReading === null);
      await tx.monthlyBill.update({
        where: { id: bill.id },
        data: { status: hasMissing ? BillStatus.INCOMPLETE : BillStatus.READY },
      });
    }

    await tx.auditLog.create({
      data: {
        action: "UNLOCK_BLOCK",
        entityType: "BlockApproval",
        cycleId,
        block,
        actorEmail: session.email,
        detailsJson: { reason },
      },
    });
  });

  return NextResponse.json({ ok: true });
}
