"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ApprovalStatus, BlockType, ReceiptViewDTO, SocietySettingsDTO } from "@/lib/types";
import { buildPdfEmbeddedPayload } from "@/lib/local-store";
import { useBillingStore } from "./billing-store-provider";
import {
  Calendar,
  Download,
  Eye,
  Loader2,
  MessageCircle,
  Printer,
  Search,
} from "lucide-react";
import {
  APPROVAL_STATUS_META,
  BLOCK_META,
  BLOCK_ORDER,
} from "@/lib/constants";
import { buildWhatsAppUrl, formatINR } from "@/lib/format";
import { sumOtherFees } from "@/lib/billing";
import { downloadElementsAsPdf } from "@/lib/client-pdf";
import { GujaratiReceipt } from "./gujarati-receipt";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Modal } from "./ui/dialog";

interface InvoicesClientProps {
  cycles: Array<{ id: string; label: string }>;
  activeCycle: { id: string; label: string; billingDate: string };
  settings: SocietySettingsDTO;
  approvals: Record<BlockType, ApprovalStatus>;
  receipts: ReceiptViewDTO[];
  initialBlock?: BlockType;
}

export function InvoicesClient({
  cycles,
  activeCycle,
  settings,
  approvals,
  receipts,
  initialBlock = "BLOCK_A",
}: InvoicesClientProps) {
  const router = useRouter();
  const { db } = useBillingStore();
  const [selectedBlock, setSelectedBlock] = React.useState<BlockType | "ALL">(
    initialBlock
  );
  const [search, setSearch] = React.useState("");
  const [paymentFilter, setPaymentFilter] = React.useState<"ALL" | "PAID" | "UNPAID">("ALL");
  const [perPage, setPerPage] = React.useState<1 | 2 | 4>(4);
  const [previewReceipt, setPreviewReceipt] = React.useState<ReceiptViewDTO | null>(null);
  const [printMode, setPrintMode] = React.useState<"SINGLE" | "BATCH">("BATCH");
  const [downloadingPdf, setDownloadingPdf] = React.useState(false);

  const printRefs = React.useRef<Record<string, HTMLDivElement | null>>({});

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return receipts.filter((r) => {
      if (selectedBlock !== "ALL" && r.block !== selectedBlock) return false;
      if (paymentFilter === "PAID" && r.totalPaid < r.totalAmount) return false;
      if (paymentFilter === "UNPAID" && r.totalPaid >= r.totalAmount) return false;
      if (q) {
        return (
          r.unitNumber.toLowerCase().includes(q) ||
          r.ownerName.toLowerCase().includes(q) ||
          r.receiptNo.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [receipts, selectedBlock, search, paymentFilter]);

  async function handleDownloadSinglePdf(r: ReceiptViewDTO) {
    setPreviewReceipt(r);
    setDownloadingPdf(true);
    // Allow modal DOM to mount
    await new Promise((res) => setTimeout(res, 180));
    try {
      const el = document.getElementById(`modal-receipt-${r.billId}`);
      if (el) {
        const payload = buildPdfEmbeddedPayload(db, activeCycle.id, receipts);
        await downloadElementsAsPdf(
          [el],
          `Receipt_${BLOCK_META[r.block].shortCode}-${r.unitNumber.replace(/\s+/g, "_")}_${activeCycle.label}.pdf`,
          1,
          payload
        );
      }
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleDownloadBatchPdf() {
    if (filtered.length === 0) return;
    setDownloadingPdf(true);
    await new Promise((res) => setTimeout(res, 120));
    try {
      const els = filtered
        .map((r) => printRefs.current[r.billId])
        .filter((el): el is HTMLDivElement => Boolean(el));
      const scope = selectedBlock === "ALL" ? "ALL_BLOCKS" : selectedBlock;
      const payload = buildPdfEmbeddedPayload(db, activeCycle.id, receipts);
      await downloadElementsAsPdf(
        els,
        `Receipts_${scope}_${activeCycle.label}.pdf`,
        perPage,
        payload
      );
    } finally {
      setDownloadingPdf(false);
    }
  }

  function handlePrintBatch() {
    setPrintMode("BATCH");
    setTimeout(() => window.print(), 100);
  }

  function handlePrintSingle(r: ReceiptViewDTO) {
    setPreviewReceipt(r);
    setPrintMode("SINGLE");
    setTimeout(() => window.print(), 120);
  }

  // Group receipts into print pages (1 or 2 per page)
  const pagedReceipts = React.useMemo(() => {
    const pages: ReceiptViewDTO[][] = [];
    for (let i = 0; i < filtered.length; i += perPage) {
      pages.push(filtered.slice(i, i + perPage));
    }
    return pages;
  }, [filtered, perPage]);

  return (
    <div className="space-y-5">
      {/* Header & Controls (hidden when printing) */}
      <div className="no-print space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Invoices & Gujarati Receipts
            </h1>
            <p className="font-gu mt-0.5 text-sm text-slate-600">
              {settings.societyNameGu} — {activeCycle.label}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
              <Calendar className="h-4 w-4 text-slate-500" />
              <select
                value={activeCycle.id}
                onChange={(e) => router.push(`/invoices/${e.target.value}`)}
                className="bg-transparent text-sm font-semibold text-slate-900 outline-none"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex rounded-md border border-slate-300 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPerPage(1)}
                className={`rounded px-2.5 py-1 font-medium ${
                  perPage === 1
                    ? "bg-blue-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                1 / Page
              </button>
              <button
                type="button"
                onClick={() => setPerPage(2)}
                className={`rounded px-2.5 py-1 font-medium ${
                  perPage === 2
                    ? "bg-blue-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                2 / Page
              </button>
              <button
                type="button"
                onClick={() => setPerPage(4)}
                className={`rounded px-2.5 py-1 font-medium ${
                  perPage === 4
                    ? "bg-blue-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                4 / Page
              </button>
            </div>

            <Button variant="outline" size="sm" onClick={handlePrintBatch}>
              <Printer className="h-3.5 w-3.5" />
              Print {selectedBlock === "ALL" ? "All Blocks" : BLOCK_META[selectedBlock].labelEn}
            </Button>

            <Button
              size="sm"
              onClick={handleDownloadBatchPdf}
              disabled={downloadingPdf || filtered.length === 0}
            >
              {downloadingPdf ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Building PDF...
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  Download PDF ({filtered.length})
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Block Tabs & Search */}
        <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {BLOCK_ORDER.map((b) => {
              const active = selectedBlock === b;
              const status = approvals[b];
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => setSelectedBlock(b)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-blue-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <span>{BLOCK_META[b].labelEn}</span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      status === "APPROVED" ? "bg-emerald-400" : "bg-amber-400"
                    }`}
                    title={APPROVAL_STATUS_META[status].label}
                  />
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedBlock("ALL")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                selectedBlock === "ALL"
                  ? "bg-blue-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              All Blocks ({receipts.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search flat, owner, receipt..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 w-56 rounded-md border border-slate-300 pl-8 pr-2.5 text-xs outline-none focus:border-blue-600"
              />
            </div>
            <select
              value={paymentFilter}
              onChange={(e) =>
                setPaymentFilter(e.target.value as "ALL" | "PAID" | "UNPAID")
              }
              className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="PAID">Paid</option>
              <option value="UNPAID">Unpaid / Pending</option>
            </select>
          </div>
        </div>

        {/* Receipt List Table */}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
                <tr>
                  <th className="px-3 py-2.5">Receipt No</th>
                  <th className="px-3 py-2.5">Block / Unit</th>
                  <th className="px-3 py-2.5">Member Name</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5 text-center">Approval</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((r) => {
                  const other = sumOtherFees(r);
                  const waUrl = buildWhatsAppUrl({
                    phone: r.phone,
                    societyName: settings.societyNameGu,
                    ownerName: r.ownerName,
                    unitLabel: `${BLOCK_META[r.block].labelEn} ${r.unitNumber}`,
                    monthLabel: activeCycle.label,
                    waterAmount: r.waterAmount,
                    maintenanceAmount: r.maintenanceAmount,
                    otherFees: other,
                    totalAmount: r.totalAmount,
                    receiptNo: r.isApproved ? r.receiptNo : null,
                  });

                  return (
                    <tr key={r.billId} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-mono text-[11px] font-semibold text-slate-800">
                        {r.receiptNo}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {BLOCK_META[r.block].shortCode}-{r.unitNumber}
                      </td>
                      <td className="font-gu px-3 py-2.5 text-slate-800">
                        {r.ownerName}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                        {formatINR(r.totalAmount)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <Badge
                          className={
                            r.isApproved
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                              : "border-amber-300 bg-amber-50 text-amber-800"
                          }
                        >
                          {r.isApproved ? "Approved" : "Draft"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPreviewReceipt(r)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handlePrintSingle(r)}
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={downloadingPdf}
                            onClick={() => handleDownloadSinglePdf(r)}
                            title="Download single receipt PDF"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Share bill summary on WhatsApp"
                          >
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-emerald-700 hover:bg-emerald-50"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </Button>
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-sm text-slate-500"
                    >
                      No receipts match your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Live Preview & Print Container */}
      <div className={printMode === "BATCH" ? "space-y-6" : "no-print hidden"}>
        {printMode === "BATCH" && (
          <div className="no-print border-t border-slate-200 pt-4">
            <h2 className="text-sm font-semibold text-slate-700">
              Print Preview ({filtered.length} receipts • {perPage} per A4 page)
            </h2>
          </div>
        )}
        {pagedReceipts.map((pageGroup, pIdx) => (
          <div
            key={pIdx}
            className={
              perPage === 4
                ? "print-page-break grid grid-cols-1 place-items-center gap-4 md:grid-cols-2 print:grid-cols-2 print:gap-2"
                : "print-page-break space-y-4 print:space-y-3"
            }
          >
            {pageGroup.map((r) => (
              <div
                key={r.billId}
                className={perPage === 4 ? "w-fit" : undefined}
                ref={(el) => {
                  printRefs.current[r.billId] = el;
                }}
              >
                <GujaratiReceipt
                  receipt={r}
                  settings={settings}
                  compact={perPage === 2}
                  quad={perPage === 4}
                />
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* Single-receipt Print Mode Container */}
      {printMode === "SINGLE" && previewReceipt && (
        <div className="print-only hidden">
          <GujaratiReceipt receipt={previewReceipt} settings={settings} />
        </div>
      )}

      {/* Single Preview Modal */}
      <Modal
        open={Boolean(previewReceipt)}
        onClose={() => setPreviewReceipt(null)}
        title={
          previewReceipt
            ? `Receipt Preview — ${BLOCK_META[previewReceipt.block].shortCode}-${previewReceipt.unitNumber}`
            : ""
        }
        maxWidthClass="max-w-3xl"
      >
        {previewReceipt && (
          <div className="space-y-4">
            <GujaratiReceipt
              id={`modal-receipt-${previewReceipt.billId}`}
              receipt={previewReceipt}
              settings={settings}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePrintSingle(previewReceipt)}
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </Button>
              <Button
                size="sm"
                disabled={downloadingPdf}
                onClick={() => handleDownloadSinglePdf(previewReceipt)}
              >
                {downloadingPdf ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Downloading...
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" />
                    Download PDF
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
