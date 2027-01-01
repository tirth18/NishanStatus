"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Loader2,
  Plus,
  Upload,
} from "lucide-react";
import type { BillingDatabase, BlockType } from "@/lib/types";
import { BLOCK_META, BLOCK_ORDER, MONTH_NAMES } from "@/lib/constants";
import type {
  ParsedPdfReadingEntry,
  ParsedPdfResult,
} from "@/lib/pdf-parser";
import { downloadFullJsonBackup } from "@/lib/csv-export";
import type { StatelessParsedSpreadsheetRow } from "@/app/api/import/preview/route";
import { useBillingStore } from "./billing-store-provider";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";

interface ImportClientProps {
  defaultCycleId: string;
}

type ImportTab = "PDF" | "EXCEL" | "BACKUP";

export function ImportClient({ defaultCycleId }: ImportClientProps) {
  const router = useRouter();
  const {
    db,
    createCycle,
    applyPreviousReadingsFromPdf,
    applySpreadsheetRows,
    importFullBackup,
  } = useBillingStore();

  const [tab, setTab] = React.useState<ImportTab>("PDF");
  const [cycleId, setCycleId] = React.useState(defaultCycleId);

  React.useEffect(() => {
    if (defaultCycleId) setCycleId(defaultCycleId);
  }, [defaultCycleId]);

  // --- PDF tab state ---
  const [pdfMode, setPdfMode] = React.useState<"APPLY_EXISTING" | "CREATE_NEW">(
    db.cycles.length === 0 ? "CREATE_NEW" : "APPLY_EXISTING"
  );
  const [newMonth, setNewMonth] = React.useState(() => {
    const newest = [...db.cycles].sort((a, b) =>
      a.year !== b.year ? b.year - a.year : b.month - a.month
    )[0];
    if (!newest) return 12;
    return newest.month === 12 ? 1 : newest.month + 1;
  });
  const [newYear, setNewYear] = React.useState(() => {
    const newest = [...db.cycles].sort((a, b) =>
      a.year !== b.year ? b.year - a.year : b.month - a.month
    )[0];
    if (!newest) return 2026;
    return newest.month === 12 ? newest.year + 1 : newest.year;
  });
  const [waterRate, setWaterRate] = React.useState(db.settings.defaultWaterRate);
  const [pdfParsing, setPdfParsing] = React.useState(false);
  const [pdfFile, setPdfFile] = React.useState<File | null>(null);
  const [pdfFileName, setPdfFileName] = React.useState<string | null>(null);
  const [pdfBlockOverride, setPdfBlockOverride] = React.useState<"" | BlockType>("");
  const [pdfSampleText, setPdfSampleText] = React.useState<string[]>([]);
  const [showPdfSample, setShowPdfSample] = React.useState(false);
  const [pdfResult, setPdfResult] = React.useState<ParsedPdfResult | null>(null);
  const [pdfRows, setPdfRows] = React.useState<ParsedPdfReadingEntry[]>([]);
  const [pdfError, setPdfError] = React.useState<string | null>(null);
  const [pdfSuccess, setPdfSuccess] = React.useState<string | null>(null);

  // --- Excel / CSV tab state ---
  const [defaultBlock, setDefaultBlock] = React.useState<BlockType>("BLOCK_A");
  const [sheetFile, setSheetFile] = React.useState<File | null>(null);
  const [sheetLoading, setSheetLoading] = React.useState(false);
  const [sheetError, setSheetError] = React.useState<string | null>(null);
  const [sheetPreview, setSheetPreview] = React.useState<
    Array<
      StatelessParsedSpreadsheetRow & {
        matchedOwnerName: string | null;
        action: "UPDATE" | "UNMATCHED";
      }
    > | null
  >(null);
  const [sheetResult, setSheetResult] = React.useState<string | null>(null);

  // --- Backup tab state ---
  const [backupError, setBackupError] = React.useState<string | null>(null);
  const [backupSuccess, setBackupSuccess] = React.useState<string | null>(null);

  const unitLookup = React.useMemo(
    () =>
      new Map(
        db.units.map((u) => [`${u.block}::${u.unitNumber.toUpperCase()}`, u])
      ),
    [db.units]
  );

  async function parsePdfFile(file: File, blockHint: "" | BlockType) {
    setPdfError(null);
    setPdfSuccess(null);
    setPdfParsing(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (blockHint) fd.append("block", blockHint);
      const res = await fetch("/api/import/parse-pdf", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setPdfError(json.error ?? "Could not read this PDF file.");
        setPdfResult(null);
        setPdfRows([]);
        return;
      }
      setPdfResult({
        sourceType: json.sourceType,
        cycleLabel: json.cycleLabel ?? null,
        entries: json.entries ?? [],
        warnings: json.warnings ?? [],
      });
      setPdfRows(json.entries ?? []);
      setPdfSampleText(json.sampleText ?? []);
    } catch {
      setPdfError("Could not read this PDF file. Please verify it is a valid PDF.");
    } finally {
      setPdfParsing(false);
    }
  }

  async function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfFile(file);
    setPdfFileName(file.name);
    await parsePdfFile(file, pdfBlockOverride);
  }

  function handleApplyPdf() {
    if (pdfRows.length === 0) return;
    setPdfError(null);
    setPdfSuccess(null);

    let destCycleId = cycleId;
    if (pdfMode === "CREATE_NEW") {
      const created = createCycle({
        year: Number(newYear),
        month: Number(newMonth),
        waterRate: Number(waterRate),
      });
      if (!created.ok || !created.cycleId) {
        setPdfError(created.error ?? "Could not create billing month.");
        return;
      }
      destCycleId = created.cycleId;
    }

    const res = applyPreviousReadingsFromPdf(
      destCycleId,
      pdfRows.map((r) => ({
        block: r.block,
        unitNumber: r.unitNumber,
        meterLabel: r.meterLabel,
        previousReadingFromPdf: r.previousReadingFromPdf,
      }))
    );

    const destLabel =
      pdfMode === "CREATE_NEW"
        ? `${MONTH_NAMES[newMonth - 1]}-${String(newYear).slice(-2)}`
        : db.cycles.find((c) => c.id === destCycleId)?.label ?? "selected cycle";

    setPdfSuccess(
      `Applied ${res.updatedCount} previous meter reading(s) to ${destLabel}${
        res.skippedLockedCount > 0
          ? ` (${res.skippedLockedCount} skipped because block is locked)`
          : ""
      }.`
    );

    if (pdfMode === "CREATE_NEW") {
      router.push(`/?cycleId=${destCycleId}`);
    }
  }

  async function handleSheetPreview(e: React.FormEvent) {
    e.preventDefault();
    if (!sheetFile) return;
    setSheetError(null);
    setSheetResult(null);
    setSheetLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", sheetFile);
      fd.append("block", defaultBlock);
      const res = await fetch("/api/import/preview", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setSheetError(json.error ?? "Could not parse uploaded file.");
        setSheetLoading(false);
        return;
      }
      const rows = (json.rows as StatelessParsedSpreadsheetRow[]).map((r) => {
        const matched = unitLookup.get(
          `${r.block}::${r.unitNumber.toUpperCase()}`
        );
        return {
          ...r,
          matchedOwnerName: matched?.ownerName ?? null,
          action: (matched ? "UPDATE" : "UNMATCHED") as "UPDATE" | "UNMATCHED",
        };
      });
      setSheetPreview(rows);
    } catch {
      setSheetError("Network error while parsing file.");
    } finally {
      setSheetLoading(false);
    }
  }

  function handleCommitSheet() {
    if (!sheetPreview) return;
    const matched = sheetPreview.filter((p) => p.action === "UPDATE");
    const res = applySpreadsheetRows(cycleId, matched);
    setSheetResult(
      `Updated ${res.updatedCount} row(s)${
        res.skippedLockedCount > 0
          ? ` (${res.skippedLockedCount} skipped because block is locked)`
          : ""
      }.`
    );
    setSheetPreview(null);
  }

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupError(null);
    setBackupSuccess(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BillingDatabase;
      const res = importFullBackup(parsed);
      if (!res.ok) {
        setBackupError(res.error ?? "Invalid backup file.");
        return;
      }
      setBackupSuccess(
        `Restored ${parsed.units.length} units across ${parsed.cycles.length} billing cycle(s).`
      );
    } catch {
      setBackupError("Could not parse JSON backup file.");
    }
  }

  const matchedSheetCount =
    sheetPreview?.filter((p) => p.action === "UPDATE").length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Upload Previous Month PDF / Import Data
        </h1>
        <p className="mt-0.5 text-sm text-slate-600">
          No database required — upload last month&apos;s receipt PDF to auto-fetch every flat&apos;s previous water meter readings, or import Excel/CSV and backups.
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-white p-1.5">
        <button
          type="button"
          onClick={() => setTab("PDF")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition ${
            tab === "PDF"
              ? "bg-blue-900 text-white"
              : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <FileText className="h-4 w-4" />
          Previous Month PDF (Fetch Readings)
        </button>
        <button
          type="button"
          onClick={() => setTab("EXCEL")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition ${
            tab === "EXCEL"
              ? "bg-blue-900 text-white"
              : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          Excel / CSV Import
        </button>
        <button
          type="button"
          onClick={() => setTab("BACKUP")}
          className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition ${
            tab === "BACKUP"
              ? "bg-blue-900 text-white"
              : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          <HardDrive className="h-4 w-4" />
          Full Backup / Restore (.json)
        </button>
      </div>

      {/* TAB 1: Previous Month PDF */}
      {tab === "PDF" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-blue-800" />
              Auto-Fetch Previous Month Water Readings from PDF
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-4 py-8 text-center transition hover:bg-blue-50">
              {pdfParsing ? (
                <Loader2 className="h-9 w-9 animate-spin text-blue-700" />
              ) : (
                <FileText className="h-9 w-9 text-blue-700" />
              )}
              <span className="mt-2.5 text-sm font-semibold text-blue-950">
                {pdfFileName
                  ? `Uploaded: ${pdfFileName}`
                  : "Click to upload Previous Month Receipt PDF (.pdf)"}
              </span>
              <span className="mt-1 max-w-xl text-xs text-slate-600">
                Every PDF downloaded from this software embeds exact closing water meter readings (including dual-meter flats <strong>B-502</strong> and <strong>B-503</strong>). Also supports text-based external PDFs.
              </span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={handlePdfUpload}
                className="hidden"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <span className="font-medium text-slate-700">
                PDF Block Hint (for single-block sheets like BLOCK_A_WATER_READING.pdf):
              </span>
              <select
                value={pdfBlockOverride}
                onChange={(e) => {
                  const next = e.target.value as "" | BlockType;
                  setPdfBlockOverride(next);
                  if (pdfFile) {
                    void parsePdfFile(pdfFile, next);
                  }
                }}
                className="h-8 rounded border border-slate-300 bg-white px-2.5 text-xs font-medium"
              >
                <option value="">Auto-detect from filename / text</option>
                <option value="BLOCK_A">Block A</option>
                <option value="BLOCK_B">Block B</option>
                <option value="BLOCK_C">Block C</option>
              </select>
            </div>

            {pdfResult?.warnings.map((w, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>{w}</span>
              </div>
            ))}

            {pdfSampleText.length > 0 && pdfRows.length === 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShowPdfSample((v) => !v)}
                  className="font-semibold text-blue-800 underline"
                >
                  {showPdfSample ? "Hide extracted PDF text" : "Show extracted PDF text"}
                </button>
                {showPdfSample && (
                  <pre className="mt-2 max-h-48 overflow-auto rounded bg-slate-900 p-2 font-mono text-[10.5px] text-slate-100">
                    {pdfSampleText.join("\n")}
                  </pre>
                )}
              </div>
            )}

            {pdfError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {pdfError}
              </div>
            )}

            {pdfSuccess && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-900">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  {pdfSuccess}
                </span>
                <Link href={`/?cycleId=${cycleId}`} className="underline">
                  Go to Dashboard →
                </Link>
              </div>
            )}

            {pdfRows.length > 0 && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge
                      className={
                        pdfResult?.sourceType === "EMBEDDED_NISHAN_PDF"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-blue-300 bg-blue-50 text-blue-800"
                      }
                    >
                      {pdfResult?.sourceType === "EMBEDDED_NISHAN_PDF"
                        ? `Exact Match (${pdfResult.cycleLabel ?? "PDF"})`
                        : "Extracted from PDF Text"}
                    </Badge>
                    <span className="text-xs font-medium text-slate-700">
                      {pdfRows.length} meter reading(s) ready
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-2">
                  <label
                    className={`flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-xs ${
                      pdfMode === "APPLY_EXISTING"
                        ? "border-blue-600 bg-white"
                        : "border-transparent"
                    }`}
                  >
                    <input
                      type="radio"
                      checked={pdfMode === "APPLY_EXISTING"}
                      onChange={() => setPdfMode("APPLY_EXISTING")}
                      className="mt-0.5"
                    />
                    <div className="w-full space-y-1.5">
                      <span className="font-semibold text-slate-900">
                        Update existing month&apos;s Previous Readings
                      </span>
                      <select
                        value={cycleId}
                        onChange={(e) => setCycleId(e.target.value)}
                        disabled={pdfMode !== "APPLY_EXISTING"}
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs"
                      >
                        {db.cycles.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </label>

                  <label
                    className={`flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-xs ${
                      pdfMode === "CREATE_NEW"
                        ? "border-blue-600 bg-white"
                        : "border-transparent"
                    }`}
                  >
                    <input
                      type="radio"
                      checked={pdfMode === "CREATE_NEW"}
                      onChange={() => setPdfMode("CREATE_NEW")}
                      className="mt-0.5"
                    />
                    <div className="w-full space-y-1.5">
                      <span className="font-semibold text-slate-900">
                        Create new month with these readings
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        <select
                          value={newMonth}
                          onChange={(e) => setNewMonth(Number(e.target.value))}
                          disabled={pdfMode !== "CREATE_NEW"}
                          className="h-8 rounded border border-slate-300 bg-white px-1.5 text-xs"
                        >
                          {MONTH_NAMES.map((m, i) => (
                            <option key={m} value={i + 1}>
                              {m.slice(0, 3)}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={2024}
                          max={2099}
                          value={newYear}
                          onChange={(e) => setNewYear(Number(e.target.value))}
                          disabled={pdfMode !== "CREATE_NEW"}
                          className="h-8 rounded border border-slate-300 bg-white px-1.5 text-xs"
                        />
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={waterRate}
                          onChange={(e) => setWaterRate(Number(e.target.value))}
                          disabled={pdfMode !== "CREATE_NEW"}
                          className="h-8 rounded border border-slate-300 bg-white px-1.5 text-xs"
                        />
                      </div>
                    </div>
                  </label>
                </div>

                <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-slate-200 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
                      <tr>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">Owner</th>
                        <th className="px-3 py-2">Meter</th>
                        <th className="px-3 py-2 text-right">
                          New Previous Reading
                        </th>
                        <th className="px-3 py-2 text-center">Match</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {pdfRows.map((r, idx) => {
                        const matched = unitLookup.get(
                          `${r.block}::${r.unitNumber.toUpperCase()}`
                        );
                        return (
                          <tr key={idx}>
                            <td className="px-3 py-1.5 font-semibold text-slate-900">
                              {BLOCK_META[r.block].shortCode}-{r.unitNumber}
                            </td>
                            <td className="font-gu px-3 py-1.5 text-slate-700">
                              {matched?.ownerName || r.ownerName || "—"}
                            </td>
                            <td className="px-3 py-1.5 text-slate-600">
                              {r.meterLabel}
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              <input
                                type="number"
                                min={0}
                                value={r.previousReadingFromPdf}
                                onChange={(e) => {
                                  const val = Math.max(
                                    0,
                                    Math.round(Number(e.target.value) || 0)
                                  );
                                  setPdfRows((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, previousReadingFromPdf: val }
                                        : item
                                    )
                                  );
                                }}
                                className="no-spinner h-7 w-24 rounded border border-slate-300 px-2 text-right font-semibold tabular-nums"
                              />
                            </td>
                            <td className="px-3 py-1.5 text-center">
                              <Badge
                                className={
                                  matched
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                    : "border-amber-300 bg-amber-50 text-amber-800"
                                }
                              >
                                {matched ? "Matched" : "Unknown"}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <Button variant="success" onClick={handleApplyPdf}>
                    {pdfMode === "CREATE_NEW" ? (
                      <>
                        <Plus className="h-4 w-4" />
                        Create Month & Apply Readings
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" />
                        Apply {pdfRows.length} Previous Reading(s)
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 2: Excel / CSV */}
      {tab === "EXCEL" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileSpreadsheet className="h-4 w-4 text-blue-800" />
                Upload Excel (.xlsx) or CSV
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSheetPreview} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Target Billing Cycle
                    </label>
                    <select
                      value={cycleId}
                      onChange={(e) => setCycleId(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm"
                    >
                      {db.cycles.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Default Block (if sheet has no Block column)
                    </label>
                    <select
                      value={defaultBlock}
                      onChange={(e) =>
                        setDefaultBlock(e.target.value as BlockType)
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm"
                    >
                      {BLOCK_ORDER.map((b) => (
                        <option key={b} value={b}>
                          {BLOCK_META[b].labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      File (.xlsx or .csv)
                    </label>
                    <input
                      type="file"
                      accept=".xlsx,.csv"
                      required
                      onChange={(e) => setSheetFile(e.target.files?.[0] ?? null)}
                      className="block h-9 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    />
                  </div>
                </div>

                {sheetError && (
                  <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {sheetError}
                  </div>
                )}

                {sheetResult && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-900">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                      {sheetResult}
                    </span>
                    <Link
                      href={`/billing/${cycleId}/${defaultBlock}`}
                      className="underline"
                    >
                      Open Billing Grid →
                    </Link>
                  </div>
                )}

                <Button type="submit" disabled={sheetLoading || !sheetFile}>
                  {sheetLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Parsing...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      Parse & Preview Import
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          {sheetPreview && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <CardTitle className="text-base">
                  Preview ({matchedSheetCount} matched / {sheetPreview.length - matchedSheetCount} unmatched)
                </CardTitle>
                <Button
                  variant="success"
                  onClick={handleCommitSheet}
                  disabled={matchedSheetCount === 0}
                >
                  Confirm & Apply {matchedSheetCount} Row(s)
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-slate-200 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
                      <tr>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">Matched Owner</th>
                        <th className="px-3 py-2 text-center">Prev</th>
                        <th className="px-3 py-2 text-center">Cur</th>
                        <th className="px-3 py-2 text-right">Maint</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sheetPreview.map((r, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2">
                            <Badge
                              className={
                                r.action === "UPDATE"
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                  : "border-red-300 bg-red-50 text-red-700"
                              }
                            >
                              {r.action}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 font-medium">
                            {BLOCK_META[r.block].shortCode}-{r.unitNumber}
                          </td>
                          <td className="font-gu px-3 py-2">
                            {r.matchedOwnerName ?? "—"}
                          </td>
                          <td className="px-3 py-2 text-center tabular-nums">
                            {r.previousReading ?? "—"}
                          </td>
                          <td className="px-3 py-2 text-center font-semibold tabular-nums">
                            {r.currentReading ?? "—"}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {r.maintenanceAmount ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* TAB 3: JSON Backup / Restore */}
      {tab === "BACKUP" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Download Full Backup</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-slate-600">
              <p>
                Saves ALL units, water meters, billing cycles, readings, payments, receipts, and society settings into a single <strong>.json</strong> file you can keep on Google Drive, WhatsApp, or your PC.
              </p>
              <Button onClick={() => downloadFullJsonBackup(db)}>
                <Download className="h-4 w-4" />
                Download Backup (.json)
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Restore from Backup</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-slate-600">
              <p>
                Load a previously saved backup JSON file to continue working on any new browser or computer — zero database needed.
              </p>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreBackup}
                className="block w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs"
              />
              {backupError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {backupError}
                </div>
              )}
              {backupSuccess && (
                <div className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 font-medium text-emerald-900">
                  {backupSuccess}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
