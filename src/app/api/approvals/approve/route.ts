import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApprovalStatus, BillStatus, BlockType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/server-auth";
import { calculateMeterReading } from "@/lib/billing";
import { BLOCK_META } from "@/lib/constants";
import { formatReceiptBatchPrefix } from "@/lib/format";
import { getSocietySettings } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const approveSchema = z.object({
  cycleId: z.string().min(1),
  blocks: z
    .array(z.enum(["BLOCK_A", "BLOCK_B", "BLOCK_C", "SHOP_NISHAN"]))
    .min(1),
  allowSkipMissing: z.boolean().optional(),
  notes: z.string().max(500).optional(),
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

  const parsed = approveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid approval payload.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { cycleId, blocks, allowSkipMissing, notes } = parsed.data;
  const cycle = await prisma.billingCycle.findUnique({ where: { id: cycleId } });
  if (!cycle) {
    return NextResponse.json({ error: "Billing cycle not found." }, { status: 404 });
  }

  const settings = await getSocietySettings();
  const approvedResults: Array<{ block: BlockType; receiptCount: number; prefix: string }> = [];

  for (const blockKey of blocks) {
    const block = blockKey as BlockType;
    const bills = await prisma.monthlyBill.findMany({
      where: { cycleId, unit: { block } },
      include: {
        unit: true,
        readings: { include: { meter: true }, orderBy: { meter: { sortOrder: "asc" } } },
        payments: true,
        receipt: true,
      },
      orderBy: [{ unit: { srNo: "asc" } }, { unit: { unitNumber: "asc" } }],
    });

    if (bills.length === 0) {
      return NextResponse.json(
        { error: `No bills found for ${BLOCK_META[block].labelEn} in ${cycle.label}.` },
        { status: 400 }
      );
    }

    const negativeErrors: string[] = [];
    const missingUnits: string[] = [];

    for (const bill of bills) {
      for (const r of bill.readings) {
        const res = calculateMeterReading({
          previousReading: r.previousReading,
          currentReading: r.currentReading,
          isMeterReset: r.isMeterReset,
          rate: r.rate,
        });
        if (res.status === "NEGATIVE_ERROR") {
          negativeErrors.push(`${bill.unit.unitNumber} (${r.meter.meterLabel})`);
        } else if (res.status === "PENDING") {
          missingUnits.push(bill.unit.unitNumber);
        }
      }
    }

    if (negativeErrors.length > 0) {
      return NextResponse.json(
        {
          error: `Cannot approve ${BLOCK_META[block].labelEn}: negative reading error on ${negativeErrors.join(", ")}. Resolve or mark "Meter Reset" first.`,
          block,
          negativeErrors,
        },
        { status: 400 }
      );
    }

    if (missingUnits.length > 0) {
      if (!allowSkipMissing || !notes || notes.trim().length < 5) {
        return NextResponse.json(
          {
            error: `${BLOCK_META[block].labelEn} has ${missingUnits.length} missing meter reading(s): ${missingUnits.join(", ")}. To proceed, explicitly check skip missing readings and enter an admin remark (min 5 chars).`,
            block,
            missingUnits,
          },
          { status: 400 }
        );
      }
    }

    const prefix = formatReceiptBatchPrefix(
      settings.receiptPrefixFormat,
      cycle.year,
      cycle.month,
      BLOCK_META[block].shortCode
    );

    const existingReceipts = await prisma.invoiceReceipt.findMany({
      where: { receiptNo: { startsWith: `${prefix}-` } },
      select: { receiptNo: true },
    });
    let maxSeq = 0;
    for (const er of existingReceipts) {
      const suffix = er.receiptNo.split("-").pop();
      const num = Number.parseInt(suffix ?? "0", 10);
      if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
    }

    const now = new Date();
    let generatedCount = 0;

    await prisma.$transaction(async (tx) => {
      await tx.blockApproval.upsert({
        where: { cycleId_block: { cycleId, block } },
        update: {
          status: ApprovalStatus.APPROVED,
          approvedAt: now,
          approvedBy: session.email,
          notes: notes?.trim() || null,
          receiptBatchPrefix: prefix,
        },
        create: {
          cycleId,
          block,
          status: ApprovalStatus.APPROVED,
          approvedAt: now,
          approvedBy: session.email,
          notes: notes?.trim() || null,
          receiptBatchPrefix: prefix,
        },
      });

      for (const bill of bills) {
        await tx.monthlyBill.update({
          where: { id: bill.id },
          data: { status: BillStatus.APPROVED },
        });

        let receiptNo = bill.receipt?.receiptNo;
        if (!receiptNo) {
          maxSeq++;
          receiptNo = `${prefix}-${String(maxSeq).padStart(3, "0")}`;
        }

        const snapshot = {
          receiptNo,
          receiptDate: cycle.billingDate.toISOString(),
          monthLabelGu: cycle.monthCodeGu,
          block,
          unitNumber: bill.unit.unitNumber,
          ownerName: bill.unit.ownerName,
          hasWaterMeter: bill.unit.hasWaterMeter,
          maintenanceAmount: bill.maintenanceAmount,
          shareContribution: bill.shareContribution,
          transferFee: bill.transferFee,
          meterServiceCharge: bill.meterServiceCharge,
          penalty: bill.penalty,
          shareTransferFee: bill.shareTransferFee,
          otherCharge: bill.otherCharge,
          totalWaterUnits: bill.totalWaterUnits,
          waterRate: cycle.waterRate,
          waterAmount: bill.waterAmount,
          totalAmount: bill.totalAmount,
          remarks: bill.remarks,
          meters: bill.readings.map((r) => ({
            meterLabel: r.meter.meterLabel,
            previousReading: r.previousReading,
            currentReading: r.currentReading,
            unitsUsed: r.unitsUsed,
            isMeterReset: r.isMeterReset,
          })),
          payments: bill.payments.map((p) => ({
            mode: p.mode,
            amount: p.amount,
            chequeNo: p.chequeNo,
            bankName: p.bankName,
            branchName: p.branchName,
            referenceNo: p.referenceNo,
          })),
        };

        await tx.invoiceReceipt.upsert({
          where: { billId: bill.id },
          update: {
            receiptDate: cycle.billingDate,
            monthLabelGu: cycle.monthCodeGu,
            snapshotJson: snapshot,
          },
          create: {
            billId: bill.id,
            receiptNo,
            receiptDate: cycle.billingDate,
            monthLabelGu: cycle.monthCodeGu,
            snapshotJson: snapshot,
          },
        });
        generatedCount++;
      }

      await tx.auditLog.create({
        data: {
          action: "APPROVE_BLOCK",
          entityType: "BlockApproval",
          cycleId,
          block,
          actorEmail: session.email,
          detailsJson: {
            receiptBatchPrefix: prefix,
            generatedCount,
            allowSkipMissing: Boolean(allowSkipMissing),
            missingCount: missingUnits.length,
            notes: notes?.trim() || null,
          },
        },
      });
    });

    approvedResults.push({ block, receiptCount: generatedCount, prefix });
  }

  return NextResponse.json({ ok: true, approved: approvedResults });
}
