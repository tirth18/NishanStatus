import type { BlockType } from "./types";
import type { ParsedPdfReadingEntry } from "./pdf-parser";

export interface PositionedToken {
  str: string;
  x: number;
  y: number;
  width?: number;
}

const GUJARATI_DIGITS = "૦૧૨૩૪૫૬૭૮૯";

/** Converts Gujarati digits (૦-૯) to ASCII digits (0-9) and strips commas. */
export function normalizeDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const idx = GUJARATI_DIGITS.indexOf(ch);
    out += idx >= 0 ? String(idx) : ch;
  }
  return out;
}

export function detectBlockFromHint(
  fileName: string,
  fullText: string,
  fallback: BlockType | null = null
): BlockType | null {
  const fn = fileName.toUpperCase().replace(/[_\-.]+/g, " ");
  if (/\bBLOCK\s*A\b/.test(fn) || /\bA\s*BLOCK\b/.test(fn)) return "BLOCK_A";
  if (/\bBLOCK\s*B\b/.test(fn) || /\bB\s*BLOCK\b/.test(fn)) return "BLOCK_B";
  if (/\bBLOCK\s*C\b/.test(fn) || /\bC\s*BLOCK\b/.test(fn)) return "BLOCK_C";

  const head = fullText.slice(0, 1200).toUpperCase().replace(/[_\-]+/g, " ");
  if (/\bBLOCK\s*A\b/.test(head) || head.includes("બ્લોક A") || head.includes("બ્લોક-A"))
    return "BLOCK_A";
  if (/\bBLOCK\s*B\b/.test(head) || head.includes("બ્લોક B") || head.includes("બ્લોક-B"))
    return "BLOCK_B";
  if (/\bBLOCK\s*C\b/.test(head) || head.includes("બ્લોક C") || head.includes("બ્લોક-C"))
    return "BLOCK_C";

  return fallback;
}

interface TextRow {
  y: number;
  tokens: PositionedToken[];
  text: string;
}

/**
 * Groups positioned PDF text items into visual horizontal rows sorted top-to-bottom,
 * with tokens inside each row sorted left-to-right.
 */
export function groupTokensIntoRows(
  tokens: PositionedToken[],
  yTolerance = 4
): TextRow[] {
  const clean = tokens
    .map((t) => ({ ...t, str: normalizeDigits(t.str).trim() }))
    .filter((t) => t.str.length > 0);

  // Sort top-to-bottom (higher Y first in PDF space)
  clean.sort((a, b) => (Math.abs(b.y - a.y) > yTolerance ? b.y - a.y : a.x - b.x));

  const rows: TextRow[] = [];
  for (const tok of clean) {
    const existing = rows.find((r) => Math.abs(r.y - tok.y) <= yTolerance);
    if (existing) {
      existing.tokens.push(tok);
    } else {
      rows.push({ y: tok.y, tokens: [tok], text: "" });
    }
  }

  for (const row of rows) {
    row.tokens.sort((a, b) => a.x - b.x);
    row.text = row.tokens.map((t) => t.str).join(" ").replace(/\s+/g, " ").trim();
  }

  return rows;
}

function parseIntegerToken(raw: string): number | null {
  const cleaned = normalizeDigits(raw)
    .replace(/₹|rs\.?|inr/gi, "")
    .replace(/,/g, "")
    .replace(/\.00$/, "")
    .trim();
  if (!/^\d{1,6}$/.test(cleaned)) return null;
  return Number(cleaned);
}

/**
 * Extracts readings from structured PDF table rows (like Google Sheets / Excel PDF
 * exports: "BLOCK_A_WATER_READING - November26.pdf").
 *
 * Uses three layered strategies:
 *  1. Column header X-position matching (when English/Gujarati headers are readable)
 *  2. Exact mathematical invariant (`cur - prev === used`, allowing 0 usage too)
 *  3. Positional fallback for the first valid reading column after the unit number
 */
export function extractReadingsFromPositionedPage(
  tokens: PositionedToken[],
  options: {
    blockHint: BlockType | null;
    knownUnitsByBlock: Record<BlockType, string[]>;
  }
): {
  entries: ParsedPdfReadingEntry[];
  detectedBlock: BlockType | null;
  rowTexts: string[];
} {
  const rows = groupTokensIntoRows(tokens, 4.5);
  const fullText = rows.map((r) => r.text).join("\n");
  const detectedBlock = detectBlockFromHint("", fullText, options.blockHint);

  const entries: ParsedPdfReadingEntry[] = [];
  const rowTexts = rows.map((r) => r.text);

  // Build known unit number set for fast accurate row detection
  const candidateBlocks: BlockType[] = detectedBlock
    ? [detectedBlock]
    : ["BLOCK_A", "BLOCK_B", "BLOCK_C"];

  const unitSetByBlock = new Map<BlockType, Set<string>>();
  for (const b of ["BLOCK_A", "BLOCK_B", "BLOCK_C"] as BlockType[]) {
    unitSetByBlock.set(
      b,
      new Set((options.knownUnitsByBlock[b] ?? []).map((u) => u.toUpperCase()))
    );
  }

  // Step 1: Detect column X centers from header row (if readable)
  let unitColX: number | null = null;
  let curColX: number | null = null;
  let prevColX: number | null = null;

  for (const row of rows.slice(0, 12)) {
    for (const tok of row.tokens) {
      const low = tok.str.toLowerCase();
      if (
        unitColX === null &&
        (low.includes("ઘર") ||
          low.includes("flat") ||
          low.includes("unit") ||
          low.includes("room") ||
          low.includes("house"))
      ) {
        unitColX = tok.x;
      }
      if (
        curColX === null &&
        (low.includes("હાલ") ||
          low.includes("current") ||
          low.includes("closing") ||
          low === "cur" ||
          low === "new" ||
          low.includes("નવું") ||
          low.includes("નવુ"))
      ) {
        curColX = tok.x;
      }
      if (
        prevColX === null &&
        (low.includes("અગાઉ") ||
          low.includes("આગાઉ") ||
          low.includes("prev") ||
          low.includes("opening") ||
          low === "old" ||
          low.includes("જુનું") ||
          low.includes("જુનુ"))
      ) {
        prevColX = tok.x;
      }
    }
  }

  // Track how many readings we've attached per unit (for dual-meter flats B-502 & B-503)
  const meterCountByUnit = new Map<string, number>();

  for (const row of rows) {
    // Skip obvious total/header rows
    const lowLine = row.text.toLowerCase();
    if (
      lowLine.includes("grand total") ||
      lowLine.startsWith("total") ||
      lowLine.startsWith("કુલ") ||
      lowLine.includes("master summary")
    ) {
      continue;
    }

    // Check explicit block-unit prefix like "A-102" or "B-502"
    let matchedBlock: BlockType | null = null;
    let matchedUnit: string | null = null;
    let unitTokenX = -1;

    for (const tok of row.tokens) {
      const explicit = tok.str.match(/^([ABC])\s*-\s*(\d{3})$/i);
      if (explicit) {
        const letter = explicit[1].toUpperCase();
        matchedBlock =
          letter === "A" ? "BLOCK_A" : letter === "B" ? "BLOCK_B" : "BLOCK_C";
        matchedUnit = explicit[2];
        unitTokenX = tok.x;
        break;
      }
    }

    // Otherwise look for a bare 3-digit flat number (e.g. "102", "203", "502")
    if (!matchedUnit) {
      for (const tok of row.tokens) {
        if (!/^\d{3}$/.test(tok.str)) continue;
        // Prefer tokens near unitColX if header was detected
        if (unitColX !== null && Math.abs(tok.x - unitColX) > 65) continue;

        for (const b of candidateBlocks) {
          if (unitSetByBlock.get(b)?.has(tok.str)) {
            matchedBlock = b;
            matchedUnit = tok.str;
            unitTokenX = tok.x;
            break;
          }
        }
        if (matchedUnit) break;
      }
    }

    if (!matchedUnit || !matchedBlock) continue;

    // Also handle dual-meter text on the same row: "M1: 1555 / M2: 863"
    const dualMatch = row.text.match(
      /M1\s*[:=]?\s*(\d{1,6})\s*[/,|]\s*M2\s*[:=]?\s*(\d{1,6})/i
    );
    if (dualMatch) {
      const m1 = Number(dualMatch[1]);
      const m2 = Number(dualMatch[2]);
      entries.push({
        block: matchedBlock,
        unitNumber: matchedUnit,
        ownerName: "",
        meterLabel: "Meter 1",
        previousReadingFromPdf: m1,
        sourceCurrentReading: m1,
        sourcePreviousReading: null,
        confidence: "TEXT",
      });
      entries.push({
        block: matchedBlock,
        unitNumber: matchedUnit,
        ownerName: "",
        meterLabel: "Meter 2",
        previousReadingFromPdf: m2,
        sourceCurrentReading: m2,
        sourcePreviousReading: null,
        confidence: "TEXT",
      });
      meterCountByUnit.set(`${matchedBlock}::${matchedUnit}`, 2);
      continue;
    }

    // Gather numeric tokens to the right of the unit number (excluding Sr No / unit No)
    const numericTokens = row.tokens
      .filter((t) => t.x > unitTokenX + 5)
      .map((t) => ({ x: t.x, val: parseIntegerToken(t.str), raw: t.str }))
      .filter((t): t is { x: number; val: number; raw: string } => t.val !== null);

    if (numericTokens.length === 0) continue;

    let chosenCur: number | null = null;
    let chosenPrev: number | null = null;

    // Strategy A: Match by detected column X header coordinates
    if (curColX !== null) {
      const nearestCur = [...numericTokens].sort(
        (a, b) => Math.abs(a.x - curColX!) - Math.abs(b.x - curColX!)
      )[0];
      if (nearestCur && Math.abs(nearestCur.x - curColX) <= 55) {
        chosenCur = nearestCur.val;
      }
      if (prevColX !== null) {
        const nearestPrev = [...numericTokens].sort(
          (a, b) => Math.abs(a.x - prevColX!) - Math.abs(b.x - prevColX!)
        )[0];
        if (nearestPrev && Math.abs(nearestPrev.x - prevColX) <= 55) {
          chosenPrev = nearestPrev.val;
        }
      }
    }

    // Strategy B: Exact math invariant — look for (a, b, c) where a - b === c (cur, prev, used)
    // Common society sheet layout: [Cur, Prev, Used, Rate, WaterAmt, Maint, Total...]
    if (chosenCur === null && numericTokens.length >= 3) {
      for (let i = 0; i < Math.min(numericTokens.length - 2, 4); i++) {
        const a = numericTokens[i].val;
        const b = numericTokens[i + 1].val;
        const c = numericTokens[i + 2].val;
        if (a >= b && a - b === c && b >= 0 && c <= 2000) {
          // Verify against optional Rate*Used = WaterAmt if present
          chosenCur = a;
          chosenPrev = b;
          break;
        }
        // Alternate column order: [Prev, Cur, Used]
        if (b >= a && b - a === c && a >= 0 && c <= 2000) {
          chosenCur = b;
          chosenPrev = a;
          break;
        }
      }
    }

    // Strategy C: Positional fallback (first reading-sized integer right after unit)
    if (chosenCur === null) {
      const plausible = numericTokens.find(
        (n) => n.val >= 0 && n.val <= 99999 && n.val !== 15
      );
      if (plausible) {
        chosenCur = plausible.val;
      }
    }

    if (chosenCur === null) continue;

    const uKey = `${matchedBlock}::${matchedUnit}`;
    const prevCount = meterCountByUnit.get(uKey) ?? 0;
    const meterLabel = `Meter ${prevCount + 1}`;
    meterCountByUnit.set(uKey, prevCount + 1);

    entries.push({
      block: matchedBlock,
      unitNumber: matchedUnit,
      ownerName: "",
      meterLabel,
      previousReadingFromPdf: Math.max(0, Math.round(chosenCur)),
      sourceCurrentReading: chosenCur,
      sourcePreviousReading: chosenPrev,
      confidence: "TEXT",
    });
  }

  return { entries, detectedBlock, rowTexts };
}
