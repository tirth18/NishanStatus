"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Upload,
} from "lucide-react";
import type { BlockType } from "@/lib/types";
import { BLOCK_META, MONTH_NAMES } from "@/lib/constants";
import type {
  ParsedPdfReadingEntry,
  ParsedPdfResult,
} from "@/lib/pdf-parser";
import { useBillingStore } from "./billing-store-provider";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Modal } from "./ui/dialog";

interface PdfReadingUploadModalProps {
  open: boolean;
  onClose: () => void;
  targetCycleId: string;
  defaultBlock?: BlockType;
  onApplied?: (message: string) => void;
}

export function PdfReadingUploadModal({
  open,
  onClose,
  targetCycleId,
  defaultBlock,
  onApplied,
}: PdfReadingUploadModalProps) {
  const router = useRouter();
  const { db, createCycle, applyPreviousReadingsFromPdf } = useBillingStore();

  const [mode, setMode] = React.useState<"APPLY_EXISTING" | "CREATE_NEW">(
    db.cycles.length === 0 ? "CREATE_NEW" : "APPLY_EXISTING"
  );
  const [selectedCycleId, setSelectedCycleId] = React.useState(targetCycleId);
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

  const [parsing, setParsing] = React.useState(false);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [blockOverride, setBlockOverride] = React.useState<"" | BlockType>(
    defaultBlock && defaultBlock !== "SHOP_NISHAN" ? defaultBlock : ""
  );
  const [onlySelectedBlock, setOnlySelectedBlock] = React.useState(
    Boolean(defaultBlock && defaultBlock !== "SHOP_NISHAN")
  );
  const [columnSource, setColumnSource] = React.useState<"CURRENT" | "PREVIOUS">(
    "CURRENT"
  );
  const [sampleText, setSampleText] = React.useState<string[]>([]);
  const [showSample, setShowSample] = React.useState(false);
  const [result, setResult] = React.useState<ParsedPdfResult | null>(null);
  const [rows, setRows] = React.useState<ParsedPdfReadingEntry[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setSelectedCycleId(targetCycleId);
      setMode(db.cycles.length === 0 ? "CREATE_NEW" : "APPLY_EXISTING");
      const validDefault =
        defaultBlock && defaultBlock !== "SHOP_NISHAN" ? defaultBlock : "";
      setBlockOverride(validDefault);
      setOnlySelectedBlock(Boolean(validDefault));
      setColumnSource("CURRENT");
      setError(null);
      setSuccessMsg(null);
    }
  }, [open, targetCycleId, defaultBlock, db.cycles.length]);

  const unitLookup = React.useMemo(() => {
    return new Map(
      db.units.map((u) => [`${u.block}::${u.unitNumber.toUpperCase()}`, u])
    );
  }, [db.units]);

  const knownUnitsByBlock = React.useMemo(() => {
    const map: Record<BlockType, string[]> = {
      BLOCK_A: [],
      BLOCK_B: [],
      BLOCK_C: [],
      SHOP_NISHAN: [],
    };
    for (const u of db.units) {
      map[u.block].push(u.unitNumber);
    }
    return map;
  }, [db.units]);

  const hasPreviousColumnValues = React.useMemo(
    () => rows.some((r) => r.sourcePreviousReading !== null),
    [rows]
  );

  const visibleRows = React.useMemo(() => {
    if (onlySelectedBlock && defaultBlock && defaultBlock !== "SHOP_NISHAN") {
      return rows.filter((r) => r.block === defaultBlock);
    }
    return rows;
  }, [rows, onlySelectedBlock, defaultBlock]);

  function applyColumnChoice(source: "CURRENT" | "PREVIOUS") {
    setColumnSource(source);
    setRows((prev) =>
      prev.map((item) => {
        const picked =
          source === "PREVIOUS"
            ? item.sourcePreviousReading ?? item.sourceCurrentReading ?? item.previousReadingFromPdf
            : item.sourceCurrentReading ?? item.sourcePreviousReading ?? item.previousReadingFromPdf;
        return {
          ...item,
          previousReadingFromPdf: Math.max(0, Math.round(picked)),
        };
      })
    );
  }

  async function parseFile(file: File, blockHint: "" | BlockType) {
    setError(null);
    setSuccessMsg(null);
    setParsing(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (blockHint) fd.append("block", blockHint);
      fd.append("knownUnitsJson", JSON.stringify(knownUnitsByBlock));
      const res = await fetch("/api/import/parse-pdf", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not read this PDF file.");
        setResult(null);
        setRows([]);
        return;
      }
      setResult({
        sourceType: json.sourceType,
        cycleLabel: json.cycleLabel ?? null,
        entries: json.entries ?? [],
        warnings: json.warnings ?? [],
      });
      setRows(json.entries ?? []);
      setSampleText(json.sampleText ?? []);
      setColumnSource("CURRENT");
    } catch {
      setError("Could not read this PDF file. Please make sure it is a valid PDF.");
    } finally {
      setParsing(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setFileName(file.name);
    await parseFile(file, blockOverride);
  }

  function handleApply() {
    if (visibleRows.length === 0) return;
    setError(null);
    setSuccessMsg(null);

    let destCycleId = selectedCycleId;
    if (mode === "CREATE_NEW") {
      const created = createCycle({
        year: Number(newYear),
        month: Number(newMonth),
        waterRate: Number(waterRate),
      });
      if (!created.ok || !created.cycleId) {
        setError(created.error ?? "Could not create billing month.");
        return;
      }
      destCycleId = created.cycleId;
    }

    const res = applyPreviousReadingsFromPdf(
      destCycleId,
      visibleRows.map((r) => ({
        block: r.block,
        unitNumber: r.unitNumber,
        meterLabel: r.meterLabel,
        previousReadingFromPdf: r.previousReadingFromPdf,
      }))
    );

    const destLabel =
      mode === "CREATE_NEW"
        ? `${MONTH_NAMES[newMonth - 1]}-${String(newYear).slice(-2)}`
        : db.cycles.find((c) => c.id === destCycleId)?.label ?? "selected cycle";

    const blockText =
      onlySelectedBlock && defaultBlock
        ? ` (${BLOCK_META[defaultBlock].labelEn})`
        : "";
    const msg = `Filled ${res.updatedCount} reading(s) into આગાઉનું વાંચન for ${destLabel}${blockText}${
      res.skippedLockedCount > 0
        ? ` (${res.skippedLockedCount} skipped because block is locked)`
        : ""
    }.`;

    setSuccessMsg(msg);

    if (mode === "CREATE_NEW") {
      router.push(`/?cycleId=${destCycleId}`);
      onClose();
      return;
    }

    if (onApplied) {
      onApplied(msg);
      onClose();
    }
  }

  const activeBlockLabel =
    defaultBlock && defaultBlock !== "SHOP_NISHAN"
      ? BLOCK_META[defaultBlock].labelEn
      : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        activeBlockLabel
          ? `Upload Previous Month PDF — ${activeBlockLabel}`
          : "Upload Previous Month PDF (Auto-Fetch Readings)"
      }
      description="Fetches water meter readings from last month's PDF and fills them directly into the આગાઉનું વાંચન column."
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Upload Dropzone */}
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-4 py-6 text-center transition hover:bg-blue-50">
          {parsing ? (
            <Loader2 className="h-8 w-8 animate-spin text-blue-700" />
          ) : (
            <FileText className="h-8 w-8 text-blue-700" />
          )}
          <span className="mt-2 text-sm font-semibold text-blue-950">
            {fileName
              ? `Selected: ${fileName}`
              : activeBlockLabel
              ? `Click to choose Previous Month ${activeBlockLabel} PDF (.pdf)`
              : "Click to choose Previous Month Receipt PDF (.pdf)"}
          </span>
          <span className="mt-1 text-xs text-slate-600">
            Auto-fills the <strong className="font-gu">આગાઉનું વાંચન</strong> column (supports both Excel/Google Sheets table PDFs and PDFs downloaded from this software, including dual-meter flats B-502 & B-503).
          </span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {/* Block hint selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <span className="font-medium text-slate-700">
            PDF Block Hint (for sheets listing flat numbers like 102, 103):
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={blockOverride}
              onChange={(e) => {
                const next = e.target.value as "" | BlockType;
                setBlockOverride(next);
                if (selectedFile) {
                  void parseFile(selectedFile, next);
                }
              }}
              className="h-8 rounded border border-slate-300 bg-white px-2.5 text-xs font-medium"
            >
              <option value="">Auto-detect from filename / text</option>
              <option value="BLOCK_A">Block A</option>
              <option value="BLOCK_B">Block B</option>
              <option value="BLOCK_C">Block C</option>
            </select>

            {activeBlockLabel && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={onlySelectedBlock}
                  onChange={(e) => setOnlySelectedBlock(e.target.checked)}
                />
                Apply to {activeBlockLabel} only
              </label>
            )}
          </div>
        </div>

        {/* Warnings */}
        {result?.warnings.map((w, idx) => (
          <div
            key={idx}
            className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>{w}</span>
          </div>
        ))}

        {/* Optional raw text viewer when debugging an external PDF */}
        {sampleText.length > 0 && rows.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
            <button
              type="button"
              onClick={() => setShowSample((v) => !v)}
              className="font-semibold text-blue-800 underline"
            >
              {showSample ? "Hide extracted PDF text" : "Show extracted PDF text"}
            </button>
            {showSample && (
              <pre className="mt-2 max-h-48 overflow-auto rounded bg-slate-900 p-2 font-mono text-[10.5px] text-slate-100">
                {sampleText.join("\n")}
              </pre>
            )}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-900">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              {successMsg}
            </span>
            <Button size="sm" variant="outline" onClick={onClose}>
              Done
            </Button>
          </div>
        )}

        {/* Preview Table & Target Selector */}
        {visibleRows.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge
                  className={
                    result?.sourceType === "EMBEDDED_NISHAN_PDF"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-blue-300 bg-blue-50 text-blue-800"
                  }
                >
                  {result?.sourceType === "EMBEDDED_NISHAN_PDF"
                    ? `Exact Match (${result.cycleLabel ?? "PDF"})`
                    : "Extracted from PDF Table"}
                </Badge>
                <span className="text-xs font-medium text-slate-700">
                  {visibleRows.length} meter reading(s) ready for{" "}
                  <strong className="font-gu">આગાઉનું વાંચન</strong>
                </span>
              </div>

              {hasPreviousColumnValues && (
                <div className="flex rounded-md border border-slate-300 bg-white p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => applyColumnChoice("CURRENT")}
                    className={`rounded px-2 py-1 font-medium ${
                      columnSource === "CURRENT"
                        ? "bg-blue-900 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    Use <span className="font-gu">હાલનું વાંચન</span> (closing)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyColumnChoice("PREVIOUS")}
                    className={`rounded px-2 py-1 font-medium ${
                      columnSource === "PREVIOUS"
                        ? "bg-blue-900 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    Use <span className="font-gu">આગાઉનું વાંચન</span> column
                  </button>
                </div>
              )}
            </div>

            {/* Destination options (only show when user isn't inside a specific block page, or allow switching) */}
            {!onApplied && (
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-xs ${
                    mode === "APPLY_EXISTING"
                      ? "border-blue-600 bg-white"
                      : "border-transparent"
                  }`}
                >
                  <input
                    type="radio"
                    checked={mode === "APPLY_EXISTING"}
                    onChange={() => setMode("APPLY_EXISTING")}
                    className="mt-0.5"
                  />
                  <div className="w-full space-y-1.5">
                    <span className="font-semibold text-slate-900">
                      Update existing month&apos;s <span className="font-gu">આગાઉનું વાંચન</span>
                    </span>
                    <select
                      value={selectedCycleId}
                      onChange={(e) => setSelectedCycleId(e.target.value)}
                      disabled={mode !== "APPLY_EXISTING" || db.cycles.length === 0}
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
                    mode === "CREATE_NEW"
                      ? "border-blue-600 bg-white"
                      : "border-transparent"
                  }`}
                >
                  <input
                    type="radio"
                    checked={mode === "CREATE_NEW"}
                    onChange={() => setMode("CREATE_NEW")}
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
                        disabled={mode !== "CREATE_NEW"}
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
                        disabled={mode !== "CREATE_NEW"}
                        className="h-8 rounded border border-slate-300 bg-white px-1.5 text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={waterRate}
                        onChange={(e) => setWaterRate(Number(e.target.value))}
                        disabled={mode !== "CREATE_NEW"}
                        placeholder="₹/u"
                        className="h-8 rounded border border-slate-300 bg-white px-1.5 text-xs"
                      />
                    </div>
                  </div>
                </label>
              </div>
            )}

            {/* Editable Reading Preview */}
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
                  <tr>
                    <th className="px-3 py-2">Unit</th>
                    <th className="px-3 py-2">Owner</th>
                    <th className="px-3 py-2">Meter</th>
                    <th className="px-3 py-2 text-right font-gu">
                      આગાઉનું વાંચન (Editable)
                    </th>
                    <th className="px-3 py-2 text-center">Match</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {visibleRows.map((r, idx) => {
                    const matched = unitLookup.get(
                      `${r.block}::${r.unitNumber.toUpperCase()}`
                    );
                    const realIdx = rows.indexOf(r);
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
                              setRows((prev) =>
                                prev.map((item, i) =>
                                  i === realIdx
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

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="success" onClick={handleApply}>
                {mode === "CREATE_NEW" ? (
                  <>
                    <Plus className="h-4 w-4" />
                    Create Month & Apply Readings
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Fill {visibleRows.length} into આગાઉનું વાંચન
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
