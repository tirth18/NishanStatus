import { NextRequest, NextResponse } from "next/server";
import {
  generateCycleExcelBufferFromData,
  type StatelessExcelBlockInput,
} from "@/lib/excel-export";
import type { SocietySettingsDTO } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      settings: SocietySettingsDTO;
      blocks: StatelessExcelBlockInput[];
    };

    if (!body?.settings || !Array.isArray(body.blocks) || body.blocks.length === 0) {
      return NextResponse.json(
        { error: "settings and blocks array are required." },
        { status: 400 }
      );
    }

    const { buffer, filename } = await generateCycleExcelBufferFromData({
      settings: body.settings,
      blocks: body.blocks,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Stateless Excel export error:", err);
    return NextResponse.json(
      { error: "Failed to generate Excel workbook." },
      { status: 500 }
    );
  }
}
