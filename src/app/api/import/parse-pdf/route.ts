import { NextRequest, NextResponse } from "next/server";
import { extractTextItems, getDocumentProxy, inspectPages } from "unpdf";
import type { BlockType } from "@/lib/types";
import {
  extractEmbeddedPayload,
  parseReadingsFromText,
  type ParsedPdfReadingEntry,
} from "@/lib/pdf-parser";
import {
  detectBlockFromHint,
  extractReadingsFromPositionedPage,
  normalizeDigits,
} from "@/lib/pdf-table-parser";
import { parseBlockParam } from "@/lib/constants";
import { createSeedDatabase } from "@/lib/seed-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildDefaultUnitsByBlock(): Record<BlockType, string[]> {
  const seed = createSeedDatabase();
  const map: Record<BlockType, string[]> = {
    BLOCK_A: [],
    BLOCK_B: [],
    BLOCK_C: [],
    SHOP_NISHAN: [],
  };
  for (const u of seed.units) {
    map[u.block].push(u.unitNumber);
  }
  return map;
}

/**
 * Stateless, Vercel-safe PDF water-reading extractor (ZERO database).
 * 1. Checks embedded Nishan Billing lossless payload first.
 * 2. Uses `unpdf` (serverless PDF.js) to decode real Excel / Google Sheets /
 *    Gujarati CID/ToUnicode font PDFs with exact (x, y) row coordinates.
 * 3. Detects scanned image-only PDFs cleanly and returns raw text preview for debugging.
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const blockOverrideRaw = String(formData.get("block") ?? "").trim();
    const blockOverride = blockOverrideRaw
      ? parseBlockParam(blockOverrideRaw)
      : null;
    const knownUnitsJsonRaw = String(formData.get("knownUnitsJson") ?? "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please upload a PDF file." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    // 1. Lossless embedded Nishan Billing payload
    const embedded = extractEmbeddedPayload(bytes);
    if (embedded) {
      const entries: ParsedPdfReadingEntry[] = [];
      for (const item of embedded.items) {
        for (const m of item.meters) {
          const closing = m.currentReading ?? m.previousReading;
          entries.push({
            block: item.block,
            unitNumber: item.unitNumber,
            ownerName: item.ownerName,
            meterLabel: m.meterLabel,
            previousReadingFromPdf: Math.max(0, Math.round(closing)),
            sourceCurrentReading: m.currentReading,
            sourcePreviousReading: m.previousReading,
            confidence: "EXACT",
          });
        }
      }
      return NextResponse.json({
        sourceType: "EMBEDDED_NISHAN_PDF",
        cycleLabel: embedded.cycleLabel,
        detectedBlock: null,
        entries,
        warnings: entries.some((e) => e.sourceCurrentReading === null)
          ? [
              "Some units had blank current readings in that PDF, so their previous reading was carried forward instead. Please double-check them below.",
            ]
          : [],
        sampleText: [],
      });
    }

    // 2. Parse with unpdf (serverless PDF.js — decodes CID / ToUnicode / Gujarati)
    const pdf = await getDocumentProxy(bytes.slice());
    const inspection = await inspectPages(pdf);
    const { items: pageItems } = await extractTextItems(pdf);

    const allTextRaw = pageItems
      .flat()
      .map((i) => normalizeDigits(i.str))
      .join(" ");

    const fileBlockHint = detectBlockFromHint(
      file.name,
      allTextRaw,
      blockOverride
    );

    let knownUnitsByBlock = buildDefaultUnitsByBlock();
    if (knownUnitsJsonRaw) {
      try {
        const parsedUnits = JSON.parse(knownUnitsJsonRaw) as Partial<
          Record<BlockType, string[]>
        >;
        if (parsedUnits && typeof parsedUnits === "object") {
          knownUnitsByBlock = {
            BLOCK_A: Array.isArray(parsedUnits.BLOCK_A)
              ? parsedUnits.BLOCK_A
              : knownUnitsByBlock.BLOCK_A,
            BLOCK_B: Array.isArray(parsedUnits.BLOCK_B)
              ? parsedUnits.BLOCK_B
              : knownUnitsByBlock.BLOCK_B,
            BLOCK_C: Array.isArray(parsedUnits.BLOCK_C)
              ? parsedUnits.BLOCK_C
              : knownUnitsByBlock.BLOCK_C,
            SHOP_NISHAN: Array.isArray(parsedUnits.SHOP_NISHAN)
              ? parsedUnits.SHOP_NISHAN
              : knownUnitsByBlock.SHOP_NISHAN,
          };
        }
      } catch {
        // fallback to default unit list
      }
    }
    const allEntries: ParsedPdfReadingEntry[] = [];
    const sampleLines: string[] = [];

    for (const tokens of pageItems) {
      const pageRes = extractReadingsFromPositionedPage(tokens, {
        blockHint: blockOverride ?? fileBlockHint,
        knownUnitsByBlock,
      });
      allEntries.push(...pageRes.entries);
      for (const line of pageRes.rowTexts) {
        if (sampleLines.length < 40 && line.trim()) {
          sampleLines.push(line);
        }
      }
    }

    // Also try line-based receipt parser if positioned table returned nothing
    if (allEntries.length === 0 && sampleLines.length > 0) {
      const fallbackEntries = parseReadingsFromText(sampleLines.join("\n"));
      allEntries.push(...fallbackEntries);
    }

    if (allEntries.length > 0) {
      // Deduplicate identical (block, unit, meterLabel) while preserving dual meters
      const dedup = new Map<string, ParsedPdfReadingEntry>();
      for (const e of allEntries) {
        dedup.set(`${e.block}::${e.unitNumber}::${e.meterLabel}`, e);
      }
      const entries = [...dedup.values()];

      return NextResponse.json({
        sourceType: "TEXT_PDF",
        cycleLabel: null,
        detectedBlock: blockOverride ?? fileBlockHint,
        entries,
        warnings: [
          `Extracted ${entries.length} reading(s) from PDF table${
            blockOverride ?? fileBlockHint
              ? ` (${(blockOverride ?? fileBlockHint)!.replace("_", " ")})`
              : ""
          }. Please review every number carefully before applying.`,
        ],
        sampleText: sampleLines,
      });
    }

    // Check whether this PDF is a scanned photo / image-only PDF
    const likelyScanned = inspection.pages.every(
      (p) => p.imageCount > 0 && p.textLength < 25
    );

    return NextResponse.json({
      sourceType: "NO_READINGS_FOUND",
      cycleLabel: null,
      detectedBlock: blockOverride ?? fileBlockHint,
      entries: [],
      warnings: [
        likelyScanned
          ? "This PDF appears to be a scanned photo / image-only PDF with no selectable text inside. Please export it as Excel (.xlsx) / CSV or enter readings once in this software (PDFs downloaded from this app embed exact readings for next month)."
          : "Text was found in this PDF, but no unit reading rows matched automatically. Expand 'Show extracted PDF text' below or select the Block (A / B / C) and retry.",
      ],
      sampleText: sampleLines,
    });
  } catch (err) {
    console.error("PDF parse API error:", err);
    return NextResponse.json(
      {
        error:
          "Failed to parse PDF on server. Please verify the file is a valid, unencrypted PDF.",
      },
      { status: 500 }
    );
  }
}
