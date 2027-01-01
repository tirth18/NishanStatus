import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/server-auth";
import { getSocietySettings } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const settingsSchema = z.object({
  societyNameGu: z.string().trim().min(2).max(200),
  addressGu: z.string().trim().min(2).max(300),
  regNoGu: z.string().trim().min(2).max(160),
  footerNoteGu: z.string().trim().min(2).max(300),
  signatoryTitleGu: z.string().trim().min(2).max(100),
  defaultWaterRate: z.number().int().min(0).max(500),
  receiptPrefixFormat: z.string().trim().min(2).max(40),
});

export async function GET() {
  const { errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  const settings = await getSocietySettings();
  return NextResponse.json({ settings });
}

export async function PATCH(request: NextRequest) {
  const { session, errorResponse } = await requireApiAuth();
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid settings values.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.societySettings.upsert({
      where: { id: 1 },
      update: parsed.data,
      create: { id: 1, ...parsed.data },
    });

    await tx.auditLog.create({
      data: {
        action: "UPDATE_SETTINGS",
        entityType: "SocietySettings",
        entityId: "1",
        actorEmail: session.email,
        detailsJson: parsed.data,
      },
    });

    return row;
  });

  return NextResponse.json({ settings: updated });
}
