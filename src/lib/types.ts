export type BlockType = "BLOCK_A" | "BLOCK_B" | "BLOCK_C" | "SHOP_NISHAN";

export type ApprovalStatus = "DRAFT" | "PENDING_REVIEW" | "APPROVED";

export type BillStatus = "INCOMPLETE" | "READY" | "APPROVED";

export type PaymentMode = "UPI" | "CASH" | "CHEQUE";

export interface SocietySettingsDTO {
  id: number;
  societyNameGu: string;
  addressGu: string;
  regNoGu: string;
  footerNoteGu: string;
  signatoryTitleGu: string;
  defaultWaterRate: number;
  receiptPrefixFormat: string;
}

export interface WaterMeterRecord {
  id: string;
  unitId: string;
  meterLabel: string;
  sortOrder: number;
}

export interface UnitRecord {
  id: string;
  block: BlockType;
  srNo: number;
  unitNumber: string;
  ownerName: string;
  phone: string | null;
  hasWaterMeter: boolean;
  defaultMaintenance: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BillingCycleRecord {
  id: string;
  year: number;
  month: number;
  label: string;
  monthCodeGu: string;
  billingDate: string; // ISO string
  waterRate: number;
  createdAt: string;
  updatedAt: string;
}

export interface BlockApprovalRecord {
  id: string;
  cycleId: string;
  block: BlockType;
  status: ApprovalStatus;
  approvedAt: string | null;
  approvedBy: string | null;
  notes: string | null;
  receiptBatchPrefix: string | null;
}

export interface MonthlyBillRecord {
  id: string;
  cycleId: string;
  unitId: string;
  maintenanceAmount: number;
  shareContribution: number;
  transferFee: number;
  meterServiceCharge: number;
  penalty: number;
  shareTransferFee: number;
  otherCharge: number;
  totalWaterUnits: number;
  waterAmount: number;
  totalAmount: number;
  remarks: string | null;
  reviewFlag: boolean;
  status: BillStatus;
  updatedAt: string;
}

export interface MeterReadingRecord {
  id: string;
  billId: string;
  meterId: string;
  previousReading: number;
  currentReading: number | null;
  isMeterReset: boolean;
  unitsUsed: number | null;
  rate: number;
  amount: number;
}

export interface PaymentRecord {
  id: string;
  billId: string;
  mode: PaymentMode;
  amount: number;
  paidDate: string | null;
  chequeNo: string | null;
  bankName: string | null;
  branchName: string | null;
  referenceNo: string | null;
}

export interface InvoiceReceiptRecord {
  id: string;
  billId: string;
  receiptNo: string;
  receiptDate: string;
  monthLabelGu: string;
  generatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  cycleId: string | null;
  block: BlockType | null;
  details: string;
  createdAt: string;
}

export interface BillingDatabase {
  version: 1;
  settings: SocietySettingsDTO;
  units: UnitRecord[];
  meters: WaterMeterRecord[];
  cycles: BillingCycleRecord[];
  approvals: BlockApprovalRecord[];
  bills: MonthlyBillRecord[];
  readings: MeterReadingRecord[];
  payments: PaymentRecord[];
  receipts: InvoiceReceiptRecord[];
  auditLogs: AuditLogRecord[];
}

export interface BlockSummaryRow {
  block: BlockType;
  unitCount: number;
  enteredReadings: number;
  totalMeters: number;
  missingReadings: number;
  negativeErrors: number;
  spikeWarnings: number;
  zeroMaintCount: number;
  waterUnits: number;
  waterAmount: number;
  maintenanceAmount: number;
  otherFees: number;
  totalBilled: number;
  upiPaid: number;
  cashPaid: number;
  chequePaid: number;
  totalCollected: number;
  pendingBalance: number;
  status: ApprovalStatus;
  approvedAt: string | null;
  approvedBy: string | null;
  notes: string | null;
}

export interface AlertItem {
  severity: "error" | "warning" | "info";
  block: BlockType;
  unitNumber: string;
  message: string;
}

export interface BillingGridRowDTO {
  billId: string;
  unitId: string;
  srNo: number;
  unitNumber: string;
  ownerName: string;
  phone: string | null;
  hasWaterMeter: boolean;
  defaultMaintenance: number;
  maintenanceAmount: number;
  shareContribution: number;
  transferFee: number;
  meterServiceCharge: number;
  penalty: number;
  shareTransferFee: number;
  otherCharge: number;
  totalWaterUnits: number;
  waterAmount: number;
  totalAmount: number;
  remarks: string | null;
  reviewFlag: boolean;
  status: BillStatus;
  receiptNo: string | null;
  readings: Array<{
    readingId: string;
    meterId: string;
    meterLabel: string;
    sortOrder: number;
    previousReading: number;
    currentReading: number | null;
    isMeterReset: boolean;
    unitsUsed: number | null;
    rate: number;
    amount: number;
    priorMonthUnits: number | null;
  }>;
  payments: Array<{
    id: string;
    mode: PaymentMode;
    amount: number;
    paidDate: string | null;
    chequeNo: string | null;
    bankName: string | null;
    branchName: string | null;
    referenceNo: string | null;
  }>;
}

export interface ReceiptViewDTO {
  billId: string;
  block: BlockType;
  srNo: number;
  unitNumber: string;
  ownerName: string;
  phone: string | null;
  hasWaterMeter: boolean;
  isApproved: boolean;
  receiptNo: string;
  receiptDate: string;
  monthLabelGu: string;
  shareContribution: number;
  transferFee: number;
  maintenanceAmount: number;
  waterAmount: number;
  meterServiceCharge: number;
  penalty: number;
  shareTransferFee: number;
  otherCharge: number;
  totalWaterUnits: number;
  waterRate: number;
  totalAmount: number;
  remarks: string | null;
  meters: Array<{
    meterLabel: string;
    previousReading: number;
    currentReading: number | null;
    unitsUsed: number | null;
    isMeterReset: boolean;
  }>;
  payments: Array<{
    mode: PaymentMode;
    amount: number;
    chequeNo: string | null;
    bankName: string | null;
    branchName: string | null;
    referenceNo: string | null;
  }>;
  totalPaid: number;
}

export interface UnitItemDTO {
  id: string;
  block: BlockType;
  srNo: number;
  unitNumber: string;
  ownerName: string;
  phone: string | null;
  hasWaterMeter: boolean;
  defaultMaintenance: number;
  isActive: boolean;
  meters: Array<{ id: string; meterLabel: string; sortOrder: number }>;
}

/**
 * Embedded lossless payload written into every PDF downloaded by this app,
 * so uploading last month's receipt PDF extracts exact closing readings for
 * every flat (including dual-meter flats B-502 & B-503) with zero database.
 */
export interface PdfReadingSnapshotItem {
  block: BlockType;
  unitNumber: string;
  ownerName: string;
  meters: Array<{
    meterLabel: string;
    previousReading: number;
    currentReading: number | null;
  }>;
}

export interface PdfEmbeddedPayload {
  v: 1;
  cycleLabel: string;
  billingDate: string;
  waterRate: number;
  exportedAt: string;
  items: PdfReadingSnapshotItem[];
}
