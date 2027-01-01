import type {
  ApprovalStatus,
  BillStatus,
  BillingDatabase,
  BlockApprovalRecord,
  BlockType,
  InvoiceReceiptRecord,
  MeterReadingRecord,
  MonthlyBillRecord,
  UnitRecord,
  WaterMeterRecord,
} from "./types";

const WATER_RATE = 15;

interface SeedMeter {
  label: string;
  sortOrder: number;
  novPrev: number;
  novCur: number;
  decCur?: number | null;
}

interface SeedUnit {
  srNo: number;
  block: BlockType;
  unitNumber: string;
  ownerName: string;
  hasWaterMeter: boolean;
  defaultMaintenance: number;
  novMaintenance?: number;
  novRemarks?: string;
  decReviewFlag?: boolean;
  decRemarks?: string;
  meters: SeedMeter[];
}

const BLOCK_A_UNITS: SeedUnit[] = [
  { srNo: 1, block: "BLOCK_A", unitNumber: "102", ownerName: "રાવલ અરુણકુમાર બી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1946, novCur: 1946, decCur: 1978 }] },
  { srNo: 2, block: "BLOCK_A", unitNumber: "103", ownerName: "પટેલ કાંતાબેન એ.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1118, novCur: 1118, decCur: 1133 }] },
  { srNo: 3, block: "BLOCK_A", unitNumber: "201", ownerName: "પટેલ રસિકભાઇ બી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1706, novCur: 1706, decCur: 1721 }] },
  { srNo: 4, block: "BLOCK_A", unitNumber: "202", ownerName: "પટેલ આશાબેન એમ.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 791, novCur: 791, decCur: 807 }] },
  { srNo: 5, block: "BLOCK_A", unitNumber: "203", ownerName: "પટેલ અલ્કાબેન પી.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1105, novCur: 1105, decCur: null }] },
  { srNo: 6, block: "BLOCK_A", unitNumber: "204", ownerName: "પટેલ સવિતાબેન બી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 371, novCur: 371, decCur: null }] },
  { srNo: 7, block: "BLOCK_A", unitNumber: "301", ownerName: "પટેલ સવિતાબેન બી.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1383, novCur: 1383, decCur: null }] },
  { srNo: 8, block: "BLOCK_A", unitNumber: "302", ownerName: "પટેલ અંકિતબભાઇ કે.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1359, novCur: 1359, decCur: 1378 }] },
  { srNo: 9, block: "BLOCK_A", unitNumber: "303", ownerName: "પટેલ કિરીટભાઇ આઇ.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1381, novCur: 1381, decCur: null }] },
  { srNo: 10, block: "BLOCK_A", unitNumber: "304", ownerName: "પટેલ અવનિબેન એ.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1605, novCur: 1605, decCur: null }] },
  { srNo: 11, block: "BLOCK_A", unitNumber: "401", ownerName: "પટેલ દિપકભાઇ એન.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1402, novCur: 1402, decCur: null }] },
  { srNo: 12, block: "BLOCK_A", unitNumber: "402", ownerName: "પટેલ આશાબેન ડી.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1363, novCur: 1363, decCur: 1380 }] },
  { srNo: 13, block: "BLOCK_A", unitNumber: "403", ownerName: "પટેલ રાકેશભાઇ પી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1292, novCur: 1292, decCur: null }] },
  { srNo: 14, block: "BLOCK_A", unitNumber: "404", ownerName: "પટેલ જીગીશાબેન પી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 920, novCur: 920, decCur: null }] },
  { srNo: 15, block: "BLOCK_A", unitNumber: "502", ownerName: "મોદી શાલીન એ.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1461, novCur: 1461, decCur: 1489 }] },
  { srNo: 16, block: "BLOCK_A", unitNumber: "503", ownerName: "શાહ બીરેનભાઇ સી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1450, novCur: 1450, decCur: null }] },
];

const BLOCK_B_UNITS: SeedUnit[] = [
  { srNo: 1, block: "BLOCK_B", unitNumber: "102", ownerName: "પટેલ ગીતાબેન એચ", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1413, novCur: 1428, decCur: null }] },
  { srNo: 2, block: "BLOCK_B", unitNumber: "103", ownerName: "પટેલ કનુભાઇ જે", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 310, novCur: 330, decCur: null }] },
  { srNo: 3, block: "BLOCK_B", unitNumber: "201", ownerName: "પટેલ હર્ષદભાઇ કે", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 678, novCur: 688, decCur: null }] },
  { srNo: 4, block: "BLOCK_B", unitNumber: "202", ownerName: "પટેલ દિક્ષિતભાઇ વી", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 255, novCur: 263, decCur: null }] },
  { srNo: 5, block: "BLOCK_B", unitNumber: "203", ownerName: "પ્રીતેશ એન સાધુ", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 360, novCur: 384, decCur: null }] },
  { srNo: 6, block: "BLOCK_B", unitNumber: "204", ownerName: "મકવાણા ધર્મેન્દ્રભાઇ એન", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1042, novCur: 1065, decCur: null }] },
  { srNo: 7, block: "BLOCK_B", unitNumber: "205", ownerName: "પટેલ મંજુલાબેન સી", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 850, novCur: 867, decCur: null }] },
  { srNo: 8, block: "BLOCK_B", unitNumber: "301", ownerName: "પટેલ કમલેશભાઇ ડી", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 168, novCur: 178, decCur: null }] },
  { srNo: 9, block: "BLOCK_B", unitNumber: "302", ownerName: "પટેલ વિષ્ણુભાઇ એસ", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1471, novCur: 1487, decCur: null }] },
  { srNo: 10, block: "BLOCK_B", unitNumber: "303", ownerName: "પટેલ ગણપતભાઇ એમ", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 953, novCur: 953, decCur: null }] },
  { srNo: 11, block: "BLOCK_B", unitNumber: "304", ownerName: "પટેલ મહેન્દ્રભાઇ એમ", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1106, novCur: 1106, decCur: null }] },
  { srNo: 12, block: "BLOCK_B", unitNumber: "305", ownerName: "પટેલ કૈલાશબેન ડી", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 13, novCur: 13, decCur: null }] },
  { srNo: 13, block: "BLOCK_B", unitNumber: "401", ownerName: "કૃણાલભાઇ ભરતભાઇ રાવલ", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 470, novCur: 477, decCur: null }] },
  { srNo: 14, block: "BLOCK_B", unitNumber: "402", ownerName: "દરજી જેનીશબેન આર", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 795, novCur: 810, decCur: null }] },
  { srNo: 15, block: "BLOCK_B", unitNumber: "403", ownerName: "ચૌધરી વિજયભાઇ એમ", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1364, novCur: 1390, decCur: null }] },
  { srNo: 16, block: "BLOCK_B", unitNumber: "404", ownerName: "પારુપલા દજુભાઇ બી", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1161, novCur: 1174, decCur: null }] },
  { srNo: 17, block: "BLOCK_B", unitNumber: "405", ownerName: "પટેલ હરેશભાઇ સી", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 559, novCur: 569, decCur: null }] },
  {
    srNo: 18,
    block: "BLOCK_B",
    unitNumber: "502",
    ownerName: "વ્યાસ પિયુષભાઇ જે",
    hasWaterMeter: true,
    defaultMaintenance: 800,
    meters: [
      { label: "Meter 1", sortOrder: 1, novPrev: 1540, novCur: 1555, decCur: null },
      { label: "Meter 2", sortOrder: 2, novPrev: 855, novCur: 863, decCur: null },
    ],
  },
  {
    srNo: 19,
    block: "BLOCK_B",
    unitNumber: "503",
    ownerName: "પટેલ રાકેશભાઇ આર",
    hasWaterMeter: true,
    defaultMaintenance: 800,
    meters: [
      { label: "Meter 1", sortOrder: 1, novPrev: 487, novCur: 498, decCur: null },
      { label: "Meter 2", sortOrder: 2, novPrev: 178, novCur: 196, decCur: null },
    ],
  },
];

const BLOCK_C_UNITS: SeedUnit[] = [
  { srNo: 1, block: "BLOCK_C", unitNumber: "101", ownerName: "પંચાલ દશરથભાઇ ભીખાભાઇ", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1200, novCur: 1215, decCur: null }] },
  { srNo: 2, block: "BLOCK_C", unitNumber: "102", ownerName: "પટેલ સંગીતાબેન આર.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 679, novCur: 684, decCur: null }] },
  { srNo: 3, block: "BLOCK_C", unitNumber: "103", ownerName: "પ્રજાપતિ નિતાબેન પી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 254, novCur: 277, decCur: null }] },
  { srNo: 4, block: "BLOCK_C", unitNumber: "104", ownerName: "દરજી મનીષભાઇ એમ.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 2616, novCur: 2648, decCur: null }] },
  { srNo: 5, block: "BLOCK_C", unitNumber: "105", ownerName: "પટેલ તારાબેન એમ.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 650, novCur: 659, decCur: null }] },
  { srNo: 6, block: "BLOCK_C", unitNumber: "201", ownerName: "પટેલ સોનલબને બી.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 566, novCur: 576, decCur: null }] },
  { srNo: 7, block: "BLOCK_C", unitNumber: "202", ownerName: "ત્રિવેદી હાર્દિક કે.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1070, novCur: 1085, decCur: null }] },
  { srNo: 8, block: "BLOCK_C", unitNumber: "203", ownerName: "પટેલ કેતનભાઇ જે.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 198, novCur: 215, decCur: null }] },
  { srNo: 9, block: "BLOCK_C", unitNumber: "204", ownerName: "પટેલ રેખાબેન જી.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 154, novCur: 169, decCur: null }] },
  { srNo: 10, block: "BLOCK_C", unitNumber: "205", ownerName: "પટેલ કાજલબને જી.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 939, novCur: 955, decCur: null }] },
  { srNo: 11, block: "BLOCK_C", unitNumber: "301", ownerName: "પટેલ અલ્પેશ આર.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 2230, novCur: 2253, decCur: null }] },
  { srNo: 12, block: "BLOCK_C", unitNumber: "302", ownerName: "પટેલ સૂર્યાબેન સી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 333, novCur: 340, decCur: null }] },
  { srNo: 13, block: "BLOCK_C", unitNumber: "303", ownerName: "પટેલ રમિલબેન જી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1011, novCur: 1025, decCur: null }] },
  { srNo: 14, block: "BLOCK_C", unitNumber: "304", ownerName: "પટેલ અમૃતભાઇ વી.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 933, novCur: 945, decCur: null }] },
  { srNo: 15, block: "BLOCK_C", unitNumber: "305", ownerName: "પટેલ યશ બી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1688, novCur: 1712, decCur: null }] },
  { srNo: 16, block: "BLOCK_C", unitNumber: "401", ownerName: "પટેલ દિપકભાઇ બી.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1085, novCur: 1100, decCur: null }] },
  {
    srNo: 17,
    block: "BLOCK_C",
    unitNumber: "402",
    ownerName: "પટેલ નગીનભાઇ બી.",
    hasWaterMeter: true,
    defaultMaintenance: 800,
    novMaintenance: 0,
    novRemarks: "May26-Nov26 advance paid",
    decReviewFlag: true,
    decRemarks: "Confirm maintenance (May26-Nov26 advance ended in Nov-26)",
    meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 127, novCur: 152, decCur: null }],
  },
  { srNo: 18, block: "BLOCK_C", unitNumber: "403", ownerName: "પટેલ પ્રકાશભાઇ આર.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1109, novCur: 1122, decCur: null }] },
  { srNo: 19, block: "BLOCK_C", unitNumber: "404", ownerName: "પટેલ નાગરભાઇ સી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 2393, novCur: 2415, decCur: null }] },
  { srNo: 20, block: "BLOCK_C", unitNumber: "405", ownerName: "પટેલ રીનાબેન એ.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 765, novCur: 765, decCur: null }] },
  { srNo: 21, block: "BLOCK_C", unitNumber: "501", ownerName: "પટેલ કમલેશભાઇ જે.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 170, novCur: 183, decCur: null }] },
  { srNo: 22, block: "BLOCK_C", unitNumber: "502", ownerName: "ભગત નરેન્દ્રભાઇ એચ.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 506, novCur: 522, decCur: null }] },
  { srNo: 23, block: "BLOCK_C", unitNumber: "503", ownerName: "પટેલ નરેશભાઇ વી.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1220, novCur: 1235, decCur: null }] },
  { srNo: 24, block: "BLOCK_C", unitNumber: "504", ownerName: "લાલકિયા વિનોદરાય આર.", hasWaterMeter: true, defaultMaintenance: 800, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 972, novCur: 987, decCur: null }] },
  { srNo: 25, block: "BLOCK_C", unitNumber: "505", ownerName: "ચૌધરી નરેન્દ્રભાઇ પી.", hasWaterMeter: true, defaultMaintenance: 1000, meters: [{ label: "Meter 1", sortOrder: 1, novPrev: 1035, novCur: 1050, decCur: null }] },
];

const SHOP_UNITS: SeedUnit[] = [
  { srNo: 1, block: "SHOP_NISHAN", unitNumber: "GF 1", ownerName: "PANCHAL HITESHBHAI D", hasWaterMeter: false, defaultMaintenance: 1200, meters: [] },
  { srNo: 2, block: "SHOP_NISHAN", unitNumber: "GF 2", ownerName: "PATEL HANSABEN M", hasWaterMeter: false, defaultMaintenance: 600, meters: [] },
  { srNo: 3, block: "SHOP_NISHAN", unitNumber: "GF 3", ownerName: "DEVILAL LAKSHMANJI LOHAR", hasWaterMeter: false, defaultMaintenance: 1200, meters: [] },
  { srNo: 4, block: "SHOP_NISHAN", unitNumber: "GF 4", ownerName: "CHAUDHRI GISIBEN K", hasWaterMeter: false, defaultMaintenance: 600, meters: [] },
  { srNo: 5, block: "SHOP_NISHAN", unitNumber: "GF 5 AND GF 6", ownerName: "PATEL ARTIBEN V", hasWaterMeter: false, defaultMaintenance: 1200, meters: [] },
  { srNo: 6, block: "SHOP_NISHAN", unitNumber: "GF 7", ownerName: "PATEL ASHWINBHAI B", hasWaterMeter: false, defaultMaintenance: 600, meters: [] },
  { srNo: 7, block: "SHOP_NISHAN", unitNumber: "GF 8", ownerName: "PATEL MAHENDRAKUMAR B", hasWaterMeter: false, defaultMaintenance: 600, meters: [] },
  { srNo: 8, block: "SHOP_NISHAN", unitNumber: "GF 9", ownerName: "MODI MANISHABEN R", hasWaterMeter: false, defaultMaintenance: 600, meters: [] },
  { srNo: 9, block: "SHOP_NISHAN", unitNumber: "GF 10 AND FF 7 TO 10", ownerName: "DAVE VIRALBHAI R", hasWaterMeter: false, defaultMaintenance: 3000, meters: [] },
  { srNo: 10, block: "SHOP_NISHAN", unitNumber: "GF 11", ownerName: "PATEL CHANCHALBEN K", hasWaterMeter: false, defaultMaintenance: 1200, meters: [] },
  { srNo: 11, block: "SHOP_NISHAN", unitNumber: "FF 1 TO FF 4", ownerName: "PATEL RAKESH N", hasWaterMeter: false, defaultMaintenance: 2400, meters: [] },
  { srNo: 12, block: "SHOP_NISHAN", unitNumber: "FF 5", ownerName: "PATEL ARVINDBHAI M", hasWaterMeter: false, defaultMaintenance: 600, meters: [] },
  { srNo: 13, block: "SHOP_NISHAN", unitNumber: "FF 6", ownerName: "PATEL ARVINDBHAI M", hasWaterMeter: false, defaultMaintenance: 600, meters: [] },
];

const ALL_UNITS: SeedUnit[] = [
  ...BLOCK_A_UNITS,
  ...BLOCK_B_UNITS,
  ...BLOCK_C_UNITS,
  ...SHOP_UNITS,
];

const BLOCK_CODE_MAP: Record<BlockType, string> = {
  BLOCK_A: "A",
  BLOCK_B: "B",
  BLOCK_C: "C",
  SHOP_NISHAN: "S",
};

const ALL_BLOCKS: BlockType[] = ["BLOCK_A", "BLOCK_B", "BLOCK_C", "SHOP_NISHAN"];

export function createSeedDatabase(): BillingDatabase {
  const now = "2026-12-01T09:00:00.000Z";
  const novCycleId = "cycle-2026-11";
  const decCycleId = "cycle-2026-12";

  const novApprovedBlocks = new Set<BlockType>([
    "BLOCK_B",
    "BLOCK_C",
    "SHOP_NISHAN",
  ]);

  const approvals: BlockApprovalRecord[] = [];
  for (const block of ALL_BLOCKS) {
    const isNovApproved = novApprovedBlocks.has(block);
    approvals.push({
      id: `appr-nov-${block}`,
      cycleId: novCycleId,
      block,
      status: (isNovApproved ? "APPROVED" : "DRAFT") as ApprovalStatus,
      approvedAt: isNovApproved ? now : null,
      approvedBy: isNovApproved ? "Society Admin" : null,
      notes: isNovApproved
        ? "Initial November-26 approved register"
        : "Baseline closing readings for Block A carry-forward",
      receiptBatchPrefix: `112026-${BLOCK_CODE_MAP[block]}`,
    });
    approvals.push({
      id: `appr-dec-${block}`,
      cycleId: decCycleId,
      block,
      status: "DRAFT",
      approvedAt: null,
      approvedBy: null,
      notes: null,
      receiptBatchPrefix: `122026-${BLOCK_CODE_MAP[block]}`,
    });
  }

  const units: UnitRecord[] = [];
  const meters: WaterMeterRecord[] = [];
  const bills: MonthlyBillRecord[] = [];
  const readings: MeterReadingRecord[] = [];
  const receipts: InvoiceReceiptRecord[] = [];

  const seqCounters: Record<BlockType, number> = {
    BLOCK_A: 1,
    BLOCK_B: 1,
    BLOCK_C: 1,
    SHOP_NISHAN: 1,
  };

  for (const u of ALL_UNITS) {
    const unitSlug = `${u.block}-${u.unitNumber}`.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase();
    const unitId = `unit-${unitSlug}`;
    units.push({
      id: unitId,
      block: u.block,
      srNo: u.srNo,
      unitNumber: u.unitNumber,
      ownerName: u.ownerName,
      phone: null,
      hasWaterMeter: u.hasWaterMeter,
      defaultMaintenance: u.defaultMaintenance,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    const unitMeters: Array<{ meter: WaterMeterRecord; seed: SeedMeter }> = [];
    for (const m of u.meters) {
      const meter: WaterMeterRecord = {
        id: `meter-${unitSlug}-${m.sortOrder}`,
        unitId,
        meterLabel: m.label,
        sortOrder: m.sortOrder,
      };
      meters.push(meter);
      unitMeters.push({ meter, seed: m });
    }

    // November-26 bill
    const novTotalUnits = unitMeters.reduce(
      (sum, item) => sum + (item.seed.novCur - item.seed.novPrev),
      0
    );
    const novWaterAmount = novTotalUnits * WATER_RATE;
    const novMaint = u.novMaintenance ?? u.defaultMaintenance;
    const novTotal = novWaterAmount + novMaint;
    const isNovApproved = novApprovedBlocks.has(u.block);
    const novBillId = `bill-nov-${unitSlug}`;

    bills.push({
      id: novBillId,
      cycleId: novCycleId,
      unitId,
      maintenanceAmount: novMaint,
      shareContribution: 0,
      transferFee: 0,
      meterServiceCharge: 0,
      penalty: 0,
      shareTransferFee: 0,
      otherCharge: 0,
      totalWaterUnits: novTotalUnits,
      waterAmount: novWaterAmount,
      totalAmount: novTotal,
      remarks:
        u.novRemarks ??
        (u.block === "BLOCK_A" ? "Baseline Nov-26 closing reading" : null),
      reviewFlag: false,
      status: (isNovApproved ? "APPROVED" : "READY") as BillStatus,
      updatedAt: now,
    });

    for (const { meter, seed } of unitMeters) {
      const used = seed.novCur - seed.novPrev;
      readings.push({
        id: `rd-nov-${unitSlug}-${meter.sortOrder}`,
        billId: novBillId,
        meterId: meter.id,
        previousReading: seed.novPrev,
        currentReading: seed.novCur,
        isMeterReset: false,
        unitsUsed: used,
        rate: WATER_RATE,
        amount: used * WATER_RATE,
      });
    }

    if (isNovApproved) {
      const seq = seqCounters[u.block]++;
      const receiptNo = `112026-${BLOCK_CODE_MAP[u.block]}-${String(seq).padStart(3, "0")}`;
      receipts.push({
        id: `rcpt-nov-${unitSlug}`,
        billId: novBillId,
        receiptNo,
        receiptDate: "2026-12-01T00:00:00.000Z",
        monthLabelGu: "November26",
        generatedAt: now,
      });
    }

    // December-26 bill
    let decTotalUnits = 0;
    let decAllEntered = true;
    for (const { seed } of unitMeters) {
      if (seed.decCur === null || seed.decCur === undefined) {
        decAllEntered = false;
      } else {
        decTotalUnits += seed.decCur - seed.novCur;
      }
    }
    const decWaterAmount = decTotalUnits * WATER_RATE;
    const decMaint = u.defaultMaintenance;
    const decTotal = decWaterAmount + decMaint;
    const decStatus: BillStatus = !u.hasWaterMeter
      ? "READY"
      : decAllEntered
      ? "READY"
      : "INCOMPLETE";
    const decBillId = `bill-dec-${unitSlug}`;

    bills.push({
      id: decBillId,
      cycleId: decCycleId,
      unitId,
      maintenanceAmount: decMaint,
      shareContribution: 0,
      transferFee: 0,
      meterServiceCharge: 0,
      penalty: 0,
      shareTransferFee: 0,
      otherCharge: 0,
      totalWaterUnits: decTotalUnits,
      waterAmount: decWaterAmount,
      totalAmount: decTotal,
      remarks: u.decRemarks ?? null,
      reviewFlag: Boolean(u.decReviewFlag),
      status: decStatus,
      updatedAt: now,
    });

    for (const { meter, seed } of unitMeters) {
      const cur = seed.decCur ?? null;
      const used = cur === null ? null : cur - seed.novCur;
      readings.push({
        id: `rd-dec-${unitSlug}-${meter.sortOrder}`,
        billId: decBillId,
        meterId: meter.id,
        previousReading: seed.novCur,
        currentReading: cur,
        isMeterReset: false,
        unitsUsed: used,
        rate: WATER_RATE,
        amount: used === null ? 0 : used * WATER_RATE,
      });
    }
  }

  return {
    version: 1,
    settings: {
      id: 1,
      societyNameGu: "નિશાન સ્ટેટસ (રાણીપ) સર્વીસ કો.ઓ.હા.સો.લી",
      addressGu: "નિશાન સ્ટેટસ,આનંદ પાર્ટી પ્લોટ પાસે,ન્યુ રાણીપ,અમદાવાદ.",
      regNoGu: "રજી. નં નઘણ/એ.એચ.એમ/સા(હા) ૭૨૮૬ સને ૨૦૧૨",
      footerNoteGu: "ચેક સ્વીકારેલ નાણાં જમા થશે તે શરતે પહોંચ આપેલ",
      signatoryTitleGu: "ચેરમેન/સેક્રેટરી",
      defaultWaterRate: WATER_RATE,
      receiptPrefixFormat: "MMYYYY",
    },
    units,
    meters,
    cycles: [
      {
        id: novCycleId,
        year: 2026,
        month: 11,
        label: "November-26",
        monthCodeGu: "November26",
        billingDate: "2026-12-01T00:00:00.000Z",
        waterRate: WATER_RATE,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: decCycleId,
        year: 2026,
        month: 12,
        label: "December-26",
        monthCodeGu: "December26",
        billingDate: "2027-01-01T00:00:00.000Z",
        waterRate: WATER_RATE,
        createdAt: now,
        updatedAt: now,
      },
    ],
    approvals,
    bills,
    readings,
    payments: [],
    receipts,
    auditLogs: [],
  };
}

/**
 * Clean slate for fresh monthly billing: keeps Nishan Status Society header
 * settings and the 73 units/meters directory, with ZERO billing cycles, ZERO
 * readings, ZERO bills, ZERO payments, and ZERO receipts.
 */
export function createCleanDatabase(): BillingDatabase {
  const full = createSeedDatabase();
  return {
    version: 1,
    settings: full.settings,
    units: full.units,
    meters: full.meters,
    cycles: [],
    approvals: [],
    bills: [],
    readings: [],
    payments: [],
    receipts: [],
    auditLogs: [],
  };
}

/**
 * Completely empty database (no units, no meters, no cycles, no bills).
 */
export function createEmptyDatabase(): BillingDatabase {
  const full = createSeedDatabase();
  return {
    version: 1,
    settings: full.settings,
    units: [],
    meters: [],
    cycles: [],
    approvals: [],
    bills: [],
    readings: [],
    payments: [],
    receipts: [],
    auditLogs: [],
  };
}
