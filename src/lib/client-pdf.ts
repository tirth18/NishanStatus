"use client";

import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import type { PdfEmbeddedPayload } from "./types";
import { appendPayloadToPdfBytes } from "./pdf-parser";

/**
 * Captures rendered DOM elements with html2canvas (preserving exact Gujarati ligatures
 * and Noto Sans Gujarati webfont glyphs) and embeds them cleanly into an A4 jsPDF file.
 *
 * When `embeddedPayload` is provided, the exact closing water meter readings are
 * embedded losslessly into the PDF so uploading that PDF next month automatically
 * fetches every unit's previous reading — zero database required!
 */
export async function downloadElementsAsPdf(
  elements: HTMLElement[],
  filename: string,
  perPage: 1 | 2 | 4 = 4,
  embeddedPayload?: PdfEmbeddedPayload
): Promise<void> {
  if (elements.length === 0) return;

  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  if (embeddedPayload) {
    pdf.setProperties({
      title: `Nishan Status Receipts - ${embeddedPayload.cycleLabel}`,
      subject: `Society Maintenance & Water Billing (${embeddedPayload.cycleLabel})`,
      creator: "Nishan Status Billing Software",
    });
  }

  const pageWidth = 210;
  const pageHeight = 297;
  const cols = perPage === 4 ? 2 : 1;
  const rows = perPage === 4 ? 2 : perPage === 2 ? 2 : 1;
  const marginX = perPage === 4 ? 4 : 10;
  const marginY = perPage === 4 ? 4 : 10;
  const colGap = perPage === 4 ? 4 : 0;
  const rowGap = perPage === 4 ? 4 : 6;
  const usableWidth = pageWidth - marginX * 2;
  const usableHeight = pageHeight - marginY * 2;
  const slotWidth = (usableWidth - colGap * (cols - 1)) / cols;
  const slotHeight = (usableHeight - rowGap * (rows - 1)) / rows;

  const drawCutGuides = () => {
    if (perPage !== 4) return;
    pdf.setDrawColor(160, 160, 160);
    pdf.setLineWidth(0.2);
    pdf.setLineDashPattern([2, 2], 0);
    pdf.line(pageWidth / 2, 2, pageWidth / 2, pageHeight - 2);
    pdf.line(2, pageHeight / 2, pageWidth - 2, pageHeight / 2);
    pdf.setLineDashPattern([], 0);
  };

  drawCutGuides();

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const slotIdx = i % perPage;
    if (i > 0 && slotIdx === 0) {
      pdf.addPage();
      drawCutGuides();
    }

    const colIdx = slotIdx % cols;
    const rowIdx = Math.floor(slotIdx / cols);

    const canvas = await html2canvas(el, {
      scale: perPage === 4 ? 3 : 2,
      backgroundColor: "#ffffff",
      useCORS: true,
      logging: false,
    });

    const imgData = canvas.toDataURL("image/png");
    const imgRatio = canvas.width / canvas.height;
    let drawW = slotWidth;
    let drawH = drawW / imgRatio;

    if (drawH > slotHeight) {
      drawH = slotHeight;
      drawW = drawH * imgRatio;
    }

    const x = marginX + colIdx * (slotWidth + colGap) + (slotWidth - drawW) / 2;
    const y = marginY + rowIdx * (slotHeight + rowGap) + (slotHeight - drawH) / 2;

    pdf.addImage(imgData, "PNG", x, y, drawW, drawH, undefined, "FAST");
  }

  if (embeddedPayload) {
    const rawBuffer = pdf.output("arraybuffer");
    const withData = appendPayloadToPdfBytes(
      new Uint8Array(rawBuffer),
      embeddedPayload
    );
    const blob = new Blob([withData as unknown as BlobPart], {
      type: "application/pdf",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  pdf.save(filename);
}
