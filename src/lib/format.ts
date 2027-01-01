import { MONTH_NAMES } from "./constants";

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN").format(safe);
}

export function formatDateDDMMYYYY(input: Date | string | null | undefined): string {
  if (!input) return "";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function getCycleLabels(year: number, month: number): {
  label: string;
  monthCodeGu: string;
  billingDate: Date;
} {
  const monthName = MONTH_NAMES[month - 1] ?? "January";
  const shortYear = String(year).slice(-2);
  // Billing date is the 1st of the following month
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const billingDate = new Date(Date.UTC(nextYear, nextMonth - 1, 1));
  return {
    label: `${monthName}-${shortYear}`,
    monthCodeGu: `${monthName}${shortYear}`,
    billingDate,
  };
}

export function formatReceiptBatchPrefix(
  format: string,
  year: number,
  month: number,
  blockShortCode: string
): string {
  const mm = String(month).padStart(2, "0");
  const yyyy = String(year);
  const yy = yyyy.slice(-2);
  const resolved = (format || "MMYYYY")
    .replaceAll("YYYY", yyyy)
    .replaceAll("YY", yy)
    .replaceAll("MM", mm);
  return `${resolved}-${blockShortCode}`;
}

export function buildWhatsAppUrl(params: {
  phone: string | null | undefined;
  societyName: string;
  ownerName: string;
  unitLabel: string;
  monthLabel: string;
  waterAmount: number;
  maintenanceAmount: number;
  otherFees: number;
  totalAmount: number;
  receiptNo?: string | null;
}): string {
  const lines = [
    params.societyName,
    `Bill Summary - ${params.monthLabel}`,
    `Member: ${params.ownerName} (${params.unitLabel})`,
    params.receiptNo ? `Receipt No: ${params.receiptNo}` : null,
    `Maintenance: Rs. ${params.maintenanceAmount}`,
    params.waterAmount > 0 ? `Water Charge: Rs. ${params.waterAmount}` : null,
    params.otherFees > 0 ? `Other Fees: Rs. ${params.otherFees}` : null,
    `Total Payable: Rs. ${params.totalAmount}`,
    "Thank you.",
  ].filter(Boolean);

  const digits = (params.phone ?? "").replace(/\D/g, "");
  const formattedPhone =
    digits.length === 10 ? `91${digits}` : digits.length > 0 ? digits : "";
  const encoded = encodeURIComponent(lines.join("\n"));
  return formattedPhone
    ? `https://wa.me/${formattedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}
