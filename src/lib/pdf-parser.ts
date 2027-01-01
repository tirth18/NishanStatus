import type { BlockType, PdfEmbeddedPayload } from "./types";

export const PDF_EMBED_MARKER_START = "%%NISHAN_BILLING_DATA_V1:";
export const PDF_EMBED_MARKER_END = ":END_NISHAN_BILLING_DATA_V1%%";

function utf8ToBase64(text: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(text, "utf-8").toString("base64");
  }
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(b64, "base64").toString("utf-8");
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

export function encodePdfPayloadComment(payload: PdfEmbeddedPayload): string {
  const json = JSON.stringify(payload);
  return `\n${PDF_EMBED_MARKER_START}${utf8ToBase64(json)}${PDF_EMBED_MARKER_END}\n`;
}

export function appendPayloadToPdfBytes(
  pdfBytes: Uint8Array,
  payload: PdfEmbeddedPayload
): Uint8Array {
  const markerBytes = new TextEncoder().encode(encodePdfPayloadComment(payload));
  const combined = new Uint8Array(pdfBytes.length + markerBytes.length);
  combined.set(pdfBytes, 0);
  combined.set(markerBytes, pdfBytes.length);
  return combined;
}

export type ParsedPdfReadingEntry = {
  block: BlockType;
  unitNumber: string;
  ownerName: string;
  meterLabel: string;
  previousReadingFromPdf: number; // Extracted closing reading -> becomes new previousReading
  sourceCurrentReading: number | null;
  sourcePreviousReading: number | null;
  confidence: "EXACT" | "TEXT";
};

export type ParsedPdfResult = {
  sourceType: "EMBEDDED_NISHAN_PDF" | "TEXT_PDF" | "NO_READINGS_FOUND";
  cycleLabel: string | null;
  entries: ParsedPdfReadingEntry[];
  warnings: string[];
};

/**
 * 1. Checks for lossless embedded Nishan Billing payload (works for every PDF
 *    downloaded from this software, even after WhatsApp sharing or renaming).
 */
export function extractEmbeddedPayload(bytes: Uint8Array): PdfEmbeddedPayload | null {
  const latin1 = new TextDecoder("latin1").decode(bytes);
  const startIdx = latin1.lastIndexOf(PDF_EMBED_MARKER_START);
  if (startIdx >= 0) {
    const dataStart = startIdx + PDF_EMBED_MARKER_START.length;
    const endIdx = latin1.indexOf(PDF_EMBED_MARKER_END, dataStart);
    if (endIdx > dataStart) {
      const b64 = latin1.slice(dataStart, endIdx).replace(/\s+/g, "");
      try {
        const parsed = JSON.parse(base64ToUtf8(b64)) as PdfEmbeddedPayload;
        if (parsed && parsed.v === 1 && Array.isArray(parsed.items)) {
          return parsed;
        }
      } catch {
        // continue to fallback checks
      }
    }
  }

  // Also check /Keywords metadata (in case a PDF tool rewrote trailing comments)
  const kwMatch = latin1.match(/\/Keywords\s*\(([^)]*NISHAN_BILLING_DATA_V1:[^)]+)\)/);
  if (kwMatch) {
    const raw = kwMatch[1];
    const mStart = raw.indexOf("NISHAN_BILLING_DATA_V1:");
    if (mStart >= 0) {
      const b64 = raw.slice(mStart + "NISHAN_BILLING_DATA_V1:".length).replace(/\s+/g, "");
      try {
        const parsed = JSON.parse(base64ToUtf8(b64)) as PdfEmbeddedPayload;
        if (parsed && parsed.v === 1 && Array.isArray(parsed.items)) {
          return parsed;
        }
      } catch {
        // ignore
      }
    }
  }

  return null;
}

/**
 * Pure-TS PDF text extractor (no external worker / zero Vercel build issues).
 * Inflates FlateDecode streams using built-in DecompressionStream when available,
 * then extracts literal strings inside BT...ET blocks.
 */
async function extractPdfTextBestEffort(bytes: Uint8Array): Promise<string> {
  const latin1 = new TextDecoder("latin1").decode(bytes);
  const chunks: string[] = [];

  const collectStringsFromContent = (content: string) => {
    const btBlocks = content.match(/BT[\s\S]*?ET/g);
    const targets = btBlocks && btBlocks.length > 0 ? btBlocks : [content];
    for (const block of targets) {
      // Match (text) Tj or [(text) ...] TJ
      const litMatches = block.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g);
      const lineParts: string[] = [];
      for (const m of litMatches) {
        const unescaped = m[1]
          .replace(/\\n/g, "\n")
          .replace(/\\r/g, " ")
          .replace(/\\t/g, " ")
          .replace(/\\\(/g, "(")
          .replace(/\\\)/g, ")")
          .replace(/\\\\/g, "\\");
        if (unescaped.trim()) lineParts.push(unescaped);
      }
      if (lineParts.length > 0) chunks.push(lineParts.join(" "));
    }
  };

  // Scan stream...endstream blocks
  let pos = 0;
  while (pos < latin1.length) {
    const streamKey = latin1.indexOf("stream", pos);
    if (streamKey < 0) break;

    const dictStart = Math.max(0, streamKey - 300);
    const header = latin1.slice(dictStart, streamKey);
    const isFlate = header.includes("/FlateDecode");

    let dataStart = streamKey + 6;
    if (latin1[dataStart] === "\r" && latin1[dataStart + 1] === "\n") dataStart += 2;
    else if (latin1[dataStart] === "\n" || latin1[dataStart] === "\r") dataStart += 1;

    const endStream = latin1.indexOf("endstream", dataStart);
    if (endStream < 0) break;

    let dataEnd = endStream;
    while (dataEnd > dataStart && (latin1[dataEnd - 1] === "\n" || latin1[dataEnd - 1] === "\r")) {
      dataEnd--;
    }

    if (isFlate && typeof DecompressionStream !== "undefined") {
      try {
        const slice = bytes.slice(dataStart, dataEnd);
        const ds = new DecompressionStream("deflate");
        const writer = ds.writable.getWriter();
        writer.write(slice).catch(() => {});
        writer.close().catch(() => {});
        const resp = new Response(ds.readable);
        const inflated = await resp.text();
        if (inflated.includes("BT") || inflated.includes("Tj") || inflated.includes("TJ")) {
          collectStringsFromContent(inflated);
        }
      } catch {
        // Not a zlib text stream (e.g., image stream); skip safely
      }
    } else if (!isFlate) {
      const raw = latin1.slice(dataStart, dataEnd);
      if (raw.includes("BT") || raw.includes("Tj")) {
        collectStringsFromContent(raw);
      }
    }

    pos = endStream + 9;
  }

  return chunks.join("\n");
}

function parseBlockCode(code: string): BlockType | null {
  const c = code.trim().toUpperCase();
  if (c === "A" || c === "BLOCK_A") return "BLOCK_A";
  if (c === "B" || c === "BLOCK_B") return "BLOCK_B";
  if (c === "C" || c === "BLOCK_C") return "BLOCK_C";
  return null;
}

/**
 * Parses readings out of plain extracted PDF text.
 * Supports patterns like:
 *   - "A-102 ... 1978"
 *   - "B-502 ... M1: 1555 / M2: 863"
 *   - "ઘર નં A-102 ... હાલનું વાંચન 1978"
 */
export function parseReadingsFromText(text: string): ParsedPdfReadingEntry[] {
  const entries: ParsedPdfReadingEntry[] = [];
  const seen = new Set<string>();
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const unitMatch = line.match(/\b([ABC])\s*-\s*(\d{3})\b/i);
    if (!unitMatch) continue;

    const block = parseBlockCode(unitMatch[1]);
    if (!block) continue;
    const unitNumber = unitMatch[2];

    // Look ahead ONLY into continuation lines that do not belong to another unit
    const parts = [line];
    for (let j = i + 1; j <= Math.min(i + 2, lines.length - 1); j++) {
      if (/\b([ABC])\s*-\s*\d{3}\b/i.test(lines[j])) break;
      parts.push(lines[j]);
    }
    const unitScope = parts.join(" ");

    // Check dual-meter pattern: M1: 1555 / M2: 863
    const dualMatch = unitScope.match(/M1\s*[:=]?\s*(\d{1,6})\s*[/,|]\s*M2\s*[:=]?\s*(\d{1,6})/i);
    if (dualMatch) {
      const m1 = Math.round(Number(dualMatch[1]));
      const m2 = Math.round(Number(dualMatch[2]));
      const k1 = `${block}-${unitNumber}-Meter 1`;
      const k2 = `${block}-${unitNumber}-Meter 2`;
      if (!seen.has(k1)) {
        seen.add(k1);
        entries.push({
          block,
          unitNumber,
          ownerName: "",
          meterLabel: "Meter 1",
          previousReadingFromPdf: m1,
          sourceCurrentReading: m1,
          sourcePreviousReading: null,
          confidence: "TEXT",
        });
      }
      if (!seen.has(k2)) {
        seen.add(k2);
        entries.push({
          block,
          unitNumber,
          ownerName: "",
          meterLabel: "Meter 2",
          previousReadingFromPdf: m2,
          sourceCurrentReading: m2,
          sourcePreviousReading: null,
          confidence: "TEXT",
        });
      }
      continue;
    }

    // Single-meter line match (prefer explicit "current" / "હાલનું વાંચન" label)
    const curLabeled = unitScope.match(/(?:હાલનું\s*વાંચન|current\s*reading|cur(?:rent)?)\s*[:=-]?\s*(\d{1,6})/i);
    if (curLabeled) {
      const val = Math.round(Number(curLabeled[1]));
      const key = `${block}-${unitNumber}-Meter 1`;
      if (!seen.has(key)) {
        seen.add(key);
        entries.push({
          block,
          unitNumber,
          ownerName: "",
          meterLabel: "Meter 1",
          previousReadingFromPdf: val,
          sourceCurrentReading: val,
          sourcePreviousReading: null,
          confidence: "TEXT",
        });
      }
      continue;
    }

    // Generic tabular row: "A-102 1978 1946 32" (take first plausible reading after unit)
    const afterUnit = line.slice(
      line.indexOf(unitMatch[0]) + unitMatch[0].length
    );
    const numMatch = afterUnit.match(/\b(\d{2,6})\b/);
    if (numMatch) {
      const val = Math.round(Number(numMatch[1]));
      const key = `${block}-${unitNumber}-Meter 1`;
      if (!seen.has(key)) {
        seen.add(key);
        entries.push({
          block,
          unitNumber,
          ownerName: "",
          meterLabel: "Meter 1",
          previousReadingFromPdf: val,
          sourceCurrentReading: val,
          sourcePreviousReading: null,
          confidence: "TEXT",
        });
      }
    }
  }

  return entries;
}

export async function parsePreviousReadingsPdfBytes(
  bytes: Uint8Array
): Promise<ParsedPdfResult> {
  // 1. Lossless embedded JSON payload (exact match for PDFs generated by this app)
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
    return {
      sourceType: "EMBEDDED_NISHAN_PDF",
      cycleLabel: embedded.cycleLabel,
      entries,
      warnings:
        entries.some((e) => e.sourceCurrentReading === null)
          ? [
              "Some units had blank current readings in that PDF, so their previous reading was carried forward instead. Please double-check them below.",
            ]
          : [],
    };
  }

  // 2. Fallback: extract text streams from external text-based PDFs
  const extractedText = await extractPdfTextBestEffort(bytes);
  if (extractedText.trim().length > 0) {
    const entries = parseReadingsFromText(extractedText);
    if (entries.length > 0) {
      return {
        sourceType: "TEXT_PDF",
        cycleLabel: null,
        entries,
        warnings: [
          "Readings were extracted from text inside an external PDF. Please review every number carefully before applying.",
        ],
      };
    }
  }

  // 3. Scanned image-only PDF without embedded metadata
  return {
    sourceType: "NO_READINGS_FOUND",
    cycleLabel: null,
    entries: [],
    warnings: [
      "Could not find selectable text or Nishan Billing reading data in this PDF (it may be a scanned photo or image-only PDF). PDFs downloaded from this software automatically embed exact water readings for next month — or you can upload an Excel (.xlsx) / CSV file instead.",
    ],
  };
}
