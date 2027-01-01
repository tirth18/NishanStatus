import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BillStatus, PaymentMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/server-auth";
import { calculateMonthlyBill } from "@/lib/billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const readingUpdateSchema = z.object({
  readingId: z.string().min(1),
  previousReading: z.number().int().min(0).optional(),
  currentReading: z.number().int().min(0).nullable().optional(),
  isMeterReset: z.boolean().optional(),
});

const paymentInputSchema = z.object({
  mode: z.enum(["UPI", "CASH", "CHEQUE"]),
  amount: z.number().int().min(0),
  chequeNo: z.string().max(100).nullable().optional(),
  bankName: z.string().max(120).nullable().optional(),
  branchName: z.string().max(120).nullable().optional(),
  referenceNo: z.string().max(120).nullable().optional(),
  paidDate: z.string().nullable().optional(),
});

const patchBillSchema = z.object({
  maintenanceAmount: z.number().int().min(0).optional(),
  shareContribution: z.number().int().min(0).optional(),
  transferFee: z.number().int().min(0).optional(),
  meterServiceCharge: z.number().int().min(0).optional(),
  penalty: z.number().int().min(0).optional(),
  shareTransferFee: z.number().int().min(0).optional(),
  otherCharge: z.number().int().min(0).optional(),
  remarks: z.string().max(500).nullable().optional(),
  reviewFlag: z.boolean().optional(),
  readings: z.array(readingUpdateSchema).optional(),
  payments: z.array(paymentInputSchema).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ billId: string }> }
) {
  const { session, errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  const { billId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = patchBillSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const existing = await prisma.monthlyBill.findUnique({
    where: { id: billId },
    include: {
      unit: true,
      cycle: true,
      readings: { include: { meter: true }, orderBy: { meter: { sortOrder: "asc" } } },
      payments: true,
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Bill not found." }, { status: 404 });
  }

  const approval = await prisma.blockApproval.findUnique({
    where: {
      cycleId_block: { cycleId: existing.cycleId, block: existing.unit.block },
    },
  });

  if (approval?.status === "APPROVED") {
    return NextResponse.json(
      {
        error:
          "This block is approved and locked. Unlock it from the Approvals page before editing.",
      },
      { status: 423 }
    );
  }

  const data = parsed.data;

  // Build updated meter inputs
  const readingOverrides = new Map(
    (data.readings ?? []).map((r) => [r.readingId, r])
  );
  let prevReadingOverridden = false;

  const nextMeterStates = existing.readings.map((r) => {
    const ov = readingOverrides.get(r.id);
    const nextPrev =
      ov?.previousReading !== undefined ? ov.previousReading : r.previousReading;
    if (nextPrev !== r.previousReading) prevReadingOverridden = true;
    const nextCur =
      ov && "currentReading" in ov ? ov.currentReading ?? null : r.currentReading;
    const nextReset =
      ov?.isMeterReset !== undefined ? ov.isMeterReset : r.isMeterReset;
    return {
      readingId: r.id,
      meterId: r.meterId,
      previousReading: nextPrev,
      currentReading: nextCur,
      isMeterReset: nextReset,
      rate: r.rate,
    };
  });

  const fees = {
    maintenanceAmount: data.maintenanceAmount ?? existing.maintenanceAmount,
    shareContribution: data.shareContribution ?? existing.shareContribution,
    transferFee: data.transferFee ?? existing.transferFee,
    meterServiceCharge: data.meterServiceCharge ?? existing.meterServiceCharge,
    penalty: data.penalty ?? existing.penalty,
    shareTransferFee: data.shareTransferFee ?? existing.shareTransferFee,
    otherCharge: data.otherCharge ?? existing.otherCharge,
  };

  const calc = calculateMonthlyBill({
    hasWaterMeter: existing.unit.hasWaterMeter,
    meters: nextMeterStates,
    fees,
    payments:
      data.payments?.map((p) => ({ mode: p.mode, amount: p.amount })) ??
      existing.payments.map((p) => ({ mode: p.mode, amount: p.amount })),
    isApproved: false,
  });

  const updated = await prisma.$transaction(async (tx) => {
    // Update meter readings
    for (let i = 0; i < nextMeterStates.length; i++) {
      const m = nextMeterStates[i];
      const res = calc.meterResults[i];
      await tx.meterReading.update({
        where: { id: m.readingId },
        data: {
          previousReading: m.previousReading,
          currentReading: m.currentReading,
          isMeterReset: m.isMeterReset,
          unitsUsed: res.unitsUsed,
          amount: res.amount,
        },
      });
    }

    // Replace payments if provided
    if (data.payments !== undefined) {
      await tx.payment.deleteMany({ where: { billId } });
      const nonZero = data.payments.filter((p) => p.amount > 0);
      if (nonZero.length > 0) {
        await tx.payment.createMany({
          data: nonZero.map((p) => ({
            billId,
            mode: p.mode as PaymentMode,
            amount: p.amount,
            paidDate: p.paidDate ? new Date(p.paidDate) : new Date(),
            chequeNo: p.chequeNo ?? null,
            bankName: p.bankName ?? null,
            branchName: p.branchName ?? null,
            referenceNo: p.referenceNo ?? null,
          })),
        });
      }
    }

    const bill = await tx.monthlyBill.update({
      where: { id: billId },
      data: {
        ...fees,
        totalWaterUnits: calc.totalWaterUnits,
        waterAmount: calc.waterAmount,
        totalAmount: calc.totalAmount,
        remarks: data.remarks !== undefined ? data.remarks : existing.remarks,
        reviewFlag:
          data.reviewFlag !== undefined ? data.reviewFlag : existing.reviewFlag,
        status: calc.status as BillStatus,
      },
      include: {
        readings: { include: { meter: true }, orderBy: { meter: { sortOrder: "asc" } } },
        payments: { orderBy: { createdAt: "asc" } },
      },
    });

    if (prevReadingOverridden || (data.maintenanceAmount !== undefined && data.maintenanceAmount !== existing.maintenanceAmount)) {
      await tx.auditLog.create({
        data: {
          action: prevReadingOverridden ? "OVERRIDE_PREV_READING" : "OVERRIDE_MAINTENANCE",
          entityType: "MonthlyBill",
          entityId: billId,
          cycleId: existing.cycleId,
          block: existing.unit.block,
          actorEmail: session.email,
          detailsJson: {
            unitNumber: existing.unit.unitNumber,
            prevReadingOverridden,
            oldMaintenance: existing.maintenanceAmount,
            newMaintenance: fees.maintenanceAmount,
          },
        },
      });
    }

    return bill;
  });

  return NextResponse.json({
    bill: updated,
    calc,
  });
}
