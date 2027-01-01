import type { BlockType, ApprovalStatus, BillStatus, PaymentMode } from "./types";

export const BLOCK_ORDER: BlockType[] = [
  "BLOCK_A",
  "BLOCK_B",
  "BLOCK_C",
  "SHOP_NISHAN",
];

export const BLOCK_META: Record<
  BlockType,
  {
    key: BlockType;
    slug: string;
    labelEn: string;
    labelGu: string;
    shortCode: string;
    sheetName: string;
    hasWaterMeter: boolean;
    unitLabelGu: string;
  }
> = {
  BLOCK_A: {
    key: "BLOCK_A",
    slug: "BLOCK_A",
    labelEn: "Block A",
    labelGu: "બ્લોક A",
    shortCode: "A",
    sheetName: "BLOCK_A",
    hasWaterMeter: true,
    unitLabelGu: "ઘર નં",
  },
  BLOCK_B: {
    key: "BLOCK_B",
    slug: "BLOCK_B",
    labelEn: "Block B",
    labelGu: "બ્લોક B",
    shortCode: "B",
    sheetName: "BLOCK_B",
    hasWaterMeter: true,
    unitLabelGu: "ઘર નં",
  },
  BLOCK_C: {
    key: "BLOCK_C",
    slug: "BLOCK_C",
    labelEn: "Block C",
    labelGu: "બ્લોક C",
    shortCode: "C",
    sheetName: "BLOCK_C",
    hasWaterMeter: true,
    unitLabelGu: "ઘર નં",
  },
  SHOP_NISHAN: {
    key: "SHOP_NISHAN",
    slug: "SHOP_NISHAN",
    labelEn: "Shop Nishan",
    labelGu: "દુકાન (Shop Nishan)",
    shortCode: "S",
    sheetName: "SHOP_NISHAN",
    hasWaterMeter: false,
    unitLabelGu: "દુકાન નં",
  },
};

export function parseBlockParam(value: string): BlockType | null {
  const upper = value.toUpperCase();
  if (upper === "BLOCK_A" || upper === "A") return "BLOCK_A";
  if (upper === "BLOCK_B" || upper === "B") return "BLOCK_B";
  if (upper === "BLOCK_C" || upper === "C") return "BLOCK_C";
  if (upper === "SHOP_NISHAN" || upper === "SHOP" || upper === "S")
    return "SHOP_NISHAN";
  return null;
}

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; badgeClass: string }
> = {
  DRAFT: {
    label: "Draft",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
  },
  PENDING_REVIEW: {
    label: "Pending Review",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
  },
  APPROVED: {
    label: "Approved",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-300",
  },
};

export const BILL_STATUS_META: Record<
  BillStatus,
  { label: string; badgeClass: string }
> = {
  INCOMPLETE: {
    label: "Pending",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
  },
  READY: {
    label: "Ready",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-300",
  },
  APPROVED: {
    label: "Approved",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-300",
  },
};

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  UPI: "UPI / Online",
  CASH: "Cash (રોકડા)",
  CHEQUE: "Cheque (ચેક)",
};

export const DEFAULT_SOCIETY_SETTINGS = {
  societyNameGu: "નિશાન સ્ટેટસ (રાણીપ) સર્વીસ કો.ઓ.હા.સો.લી",
  addressGu: "નિશાન સ્ટેટસ,આનંદ પાર્ટી પ્લોટ પાસે,ન્યુ રાણીપ,અમદાવાદ.",
  regNoGu: "રજી. નં નઘણ/એ.એચ.એમ/સા(હા) ૭૨૮૬ સને ૨૦૧૨",
  footerNoteGu: "ચેક સ્વીકારેલ નાણાં જમા થશે તે શરતે પહોંચ આપેલ",
  signatoryTitleGu: "ચેરમેન/સેક્રેટરી",
  defaultWaterRate: 15,
  receiptPrefixFormat: "MMYYYY",
};

export const USAGE_SPIKE_THRESHOLD = 40;
export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
