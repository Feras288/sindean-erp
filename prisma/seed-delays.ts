import { Prisma, type PrismaClient } from "@prisma/client";
import {
  DEFAULT_ALERT_COOLDOWN_MINUTES,
  DEFAULT_DELAY_STATION_DURATIONS,
  DEFAULT_OVERRUN_SEVERITY_RULES,
  DEFAULT_STALE_SEVERITY_RULES,
  DEFAULT_STALE_THRESHOLD_HOURS,
} from "../src/domain/delays/config";
import { buildRiyadhWeekDays } from "../src/domain/delays/engine";
import { DEFAULT_STATION_CONFIGS } from "../src/domain/production-board/config";
import type { ProductionStationCode } from "../src/domain/production-board/types";

const RIYADH_OFFSET_MS = 3 * 3_600_000;

function minAgo(nowMs: number, minutes: number): Date {
  return new Date(nowMs - minutes * 60_000);
}

function hoursAgo(nowMs: number, hours: number): Date {
  return new Date(nowMs - hours * 3_600_000);
}

/**
 * Produces an exact UTC Date corresponding to a Riyadh local calendar day (`YYYY-MM-DD`) + Riyadh hour/minute.
 */
function riyadhDayTime(dayKey: string, riyadhHour: number, riyadhMinute: number): Date {
  const [y, m, d] = dayKey.split("-").map(Number);
  const utcMs =
    Date.UTC(y!, (m! || 1) - 1, d! || 1, riyadhHour, riyadhMinute, 0) -
    RIYADH_OFFSET_MS;
  return new Date(utcMs);
}

interface HistoricalOverrunSpec {
  weekOffset: number; // 0 = current week, -1 = previous week, -2 = two weeks ago
  weekdayIdx: number; // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  hour: number;
  minute: number;
  stationCode: ProductionStationCode;
  doorCode: string;
  orderCode: string;
  customerName: string;
  operatorName: string;
  overrunMin: number;
  isRework?: boolean;
}

/**
 * Deterministic 3-week historical overrun incidents (zero Math.random()!).
 * Carefully covers all 5 stations & multiple days, with rich Monday CUTTING data (Scenario 13!).
 */
const HISTORICAL_OVERRUN_SPECS: HistoricalOverrunSpec[] = [
  // ================= CURRENT WEEK (weekOffset: 0) =================
  // Sunday (0)
  { weekOffset: 0, weekdayIdx: 0, hour: 9, minute: 20, stationCode: "CLADDING", doorCode: "DR-000481", orderCode: "ORD-2026-0042", customerName: "مؤسسة الريان للمقاولات", operatorName: "م. فهد العنزي", overrunMin: 6 },
  { weekOffset: 0, weekdayIdx: 0, hour: 11, minute: 45, stationCode: "AUTO_LINE", doorCode: "DR-000482", orderCode: "ORD-2026-0042", customerName: "مؤسسة الريان للمقاولات", operatorName: "فني ماجد القحطاني", overrunMin: 9 },
  { weekOffset: 0, weekdayIdx: 0, hour: 14, minute: 10, stationCode: "CUTTING", doorCode: "DR-000483", orderCode: "ORD-2026-0042", customerName: "مؤسسة الريان للمقاولات", operatorName: "أ. سالم الدوسري", overrunMin: 5 },
  // Monday (1) — Scenario 13 target: 3 CUTTING overruns + AUTO_LINE + FRAMES
  { weekOffset: 0, weekdayIdx: 1, hour: 8, minute: 50, stationCode: "CUTTING", doorCode: "DR-000486", orderCode: "ORD-2026-0042", customerName: "مؤسسة الريان للمقاولات", operatorName: "أ. سالم الدوسري", overrunMin: 7 },
  { weekOffset: 0, weekdayIdx: 1, hour: 10, minute: 30, stationCode: "CUTTING", doorCode: "DR-000511", orderCode: "ORD-2026-0047", customerName: "شركة دار العمران للتطوير", operatorName: "أحمد الحربي", overrunMin: 11 },
  { weekOffset: 0, weekdayIdx: 1, hour: 13, minute: 15, stationCode: "CUTTING", doorCode: "DR-000564", orderCode: "ORD-2026-0057", customerName: "مجموعة الواحة العقارية", operatorName: "أحمد الحربي", overrunMin: 8, isRework: true },
  { weekOffset: 0, weekdayIdx: 1, hour: 11, minute: 10, stationCode: "AUTO_LINE", doorCode: "DR-000487", orderCode: "ORD-2026-0042", customerName: "مؤسسة الريان للمقاولات", operatorName: "فني ماجد القحطاني", overrunMin: 12 },
  { weekOffset: 0, weekdayIdx: 1, hour: 14, minute: 40, stationCode: "AUTO_LINE", doorCode: "DR-000535", orderCode: "ORD-2026-0051", customerName: "مشاريع النخبة السكنية", operatorName: "فني ماجد القحطاني", overrunMin: 6 },
  { weekOffset: 0, weekdayIdx: 1, hour: 15, minute: 25, stationCode: "FRAMES", doorCode: "DR-000540", orderCode: "ORD-2026-0052", customerName: "شركة فنادق الدرعية للضيافة", operatorName: "فني سلطان الحربي", overrunMin: 5 },
  // Tuesday (2)
  { weekOffset: 0, weekdayIdx: 2, hour: 9, minute: 15, stationCode: "CLADDING", doorCode: "DR-000492", orderCode: "ORD-2026-0042", customerName: "مؤسسة الريان للمقاولات", operatorName: "م. فهد العنزي", overrunMin: 4 },
  { weekOffset: 0, weekdayIdx: 2, hour: 10, minute: 50, stationCode: "AUTO_LINE", doorCode: "DR-000536", orderCode: "ORD-2026-0051", customerName: "مشاريع النخبة السكنية", operatorName: "فني ماجد القحطاني", overrunMin: 7 },
  { weekOffset: 0, weekdayIdx: 2, hour: 12, minute: 30, stationCode: "PACKAGING", doorCode: "DR-000541", orderCode: "ORD-2026-0052", customerName: "شركة فنادق الدرعية للضيافة", operatorName: "فني طارق الشمري", overrunMin: 4 },
  // Wednesday (3)
  { weekOffset: 0, weekdayIdx: 3, hour: 9, minute: 40, stationCode: "FRAMES", doorCode: "DR-000542", orderCode: "ORD-2026-0052", customerName: "شركة فنادق الدرعية للضيافة", operatorName: "فني سلطان الحربي", overrunMin: 8 },
  { weekOffset: 0, weekdayIdx: 3, hour: 13, minute: 5, stationCode: "CUTTING", doorCode: "DR-000512", orderCode: "ORD-2026-0047", customerName: "شركة دار العمران للتطوير", operatorName: "أ. سالم الدوسري", overrunMin: 6 },
  // Thursday (4)
  { weekOffset: 0, weekdayIdx: 4, hour: 10, minute: 20, stationCode: "AUTO_LINE", doorCode: "DR-000543", orderCode: "ORD-2026-0052", customerName: "شركة فنادق الدرعية للضيافة", operatorName: "فني ماجد القحطاني", overrunMin: 9 },
  { weekOffset: 0, weekdayIdx: 4, hour: 11, minute: 55, stationCode: "PACKAGING", doorCode: "DR-000562", orderCode: "ORD-2026-0057", customerName: "مجموعة الواحة العقارية", operatorName: "فني طارق الشمري", overrunMin: 3 },

  // ================= PREVIOUS WEEK (weekOffset: -1) =================
  { weekOffset: -1, weekdayIdx: 0, hour: 9, minute: 10, stationCode: "CLADDING", doorCode: "DR-000461", orderCode: "ORD-2026-0039", customerName: "مجموعة المدار الهندسية", operatorName: "م. فهد العنزي", overrunMin: 7 },
  { weekOffset: -1, weekdayIdx: 0, hour: 11, minute: 25, stationCode: "AUTO_LINE", doorCode: "DR-000462", orderCode: "ORD-2026-0039", customerName: "مجموعة المدار الهندسية", operatorName: "فني ماجد القحطاني", overrunMin: 14 },
  { weekOffset: -1, weekdayIdx: 0, hour: 14, minute: 0, stationCode: "AUTO_LINE", doorCode: "DR-000463", orderCode: "ORD-2026-0039", customerName: "مجموعة المدار الهندسية", operatorName: "فني ماجد القحطاني", overrunMin: 10 },
  { weekOffset: -1, weekdayIdx: 1, hour: 8, minute: 45, stationCode: "CUTTING", doorCode: "DR-000464", orderCode: "ORD-2026-0039", customerName: "مجموعة المدار الهندسية", operatorName: "أحمد الحربي", overrunMin: 9 },
  { weekOffset: -1, weekdayIdx: 1, hour: 10, minute: 15, stationCode: "CUTTING", doorCode: "DR-000465", orderCode: "ORD-2026-0039", customerName: "مجموعة المدار الهندسية", operatorName: "أ. سالم الدوسري", overrunMin: 6 },
  { weekOffset: -1, weekdayIdx: 1, hour: 13, minute: 20, stationCode: "CUTTING", doorCode: "DR-000466", orderCode: "ORD-2026-0040", customerName: "شركة نجد للإنشاءات", operatorName: "أحمد الحربي", overrunMin: 12 },
  { weekOffset: -1, weekdayIdx: 1, hour: 15, minute: 10, stationCode: "FRAMES", doorCode: "DR-000467", orderCode: "ORD-2026-0040", customerName: "شركة نجد للإنشاءات", operatorName: "فني سلطان الحربي", overrunMin: 11 },
  { weekOffset: -1, weekdayIdx: 2, hour: 9, minute: 35, stationCode: "AUTO_LINE", doorCode: "DR-000468", orderCode: "ORD-2026-0040", customerName: "شركة نجد للإنشاءات", operatorName: "فني ماجد القحطاني", overrunMin: 16 },
  { weekOffset: -1, weekdayIdx: 2, hour: 12, minute: 5, stationCode: "AUTO_LINE", doorCode: "DR-000469", orderCode: "ORD-2026-0040", customerName: "شركة نجد للإنشاءات", operatorName: "فني نواف السبيعي", overrunMin: 8 },
  { weekOffset: -1, weekdayIdx: 2, hour: 14, minute: 40, stationCode: "PACKAGING", doorCode: "DR-000470", orderCode: "ORD-2026-0040", customerName: "شركة نجد للإنشاءات", operatorName: "فني طارق الشمري", overrunMin: 5 },
  { weekOffset: -1, weekdayIdx: 3, hour: 10, minute: 0, stationCode: "CLADDING", doorCode: "DR-000471", orderCode: "ORD-2026-0041", customerName: "فلل الروضة الحديثة", operatorName: "م. فهد العنزي", overrunMin: 8 },
  { weekOffset: -1, weekdayIdx: 3, hour: 11, minute: 40, stationCode: "FRAMES", doorCode: "DR-000472", orderCode: "ORD-2026-0041", customerName: "فلل الروضة الحديثة", operatorName: "فني سلطان الحربي", overrunMin: 7 },
  { weekOffset: -1, weekdayIdx: 3, hour: 13, minute: 50, stationCode: "FRAMES", doorCode: "DR-000473", orderCode: "ORD-2026-0041", customerName: "فلل الروضة الحديثة", operatorName: "فني سلطان الحربي", overrunMin: 13 },
  { weekOffset: -1, weekdayIdx: 4, hour: 9, minute: 30, stationCode: "CUTTING", doorCode: "DR-000474", orderCode: "ORD-2026-0041", customerName: "فلل الروضة الحديثة", operatorName: "أ. سالم الدوسري", overrunMin: 5 },
  { weekOffset: -1, weekdayIdx: 4, hour: 12, minute: 15, stationCode: "AUTO_LINE", doorCode: "DR-000475", orderCode: "ORD-2026-0041", customerName: "فلل الروضة الحديثة", operatorName: "فني ماجد القحطاني", overrunMin: 11 },
  { weekOffset: -1, weekdayIdx: 4, hour: 15, minute: 0, stationCode: "PACKAGING", doorCode: "DR-000476", orderCode: "ORD-2026-0041", customerName: "فلل الروضة الحديثة", operatorName: "فني طارق الشمري", overrunMin: 4 },
  { weekOffset: -1, weekdayIdx: 6, hour: 10, minute: 30, stationCode: "CLADDING", doorCode: "DR-000477", orderCode: "ORD-2026-0041", customerName: "فلل الروضة الحديثة", operatorName: "م. فهد العنزي", overrunMin: 6 },

  // ================= TWO WEEKS AGO (weekOffset: -2) =================
  { weekOffset: -2, weekdayIdx: 0, hour: 9, minute: 50, stationCode: "CUTTING", doorCode: "DR-000441", orderCode: "ORD-2026-0036", customerName: "أبراج العليا التجارية", operatorName: "أحمد الحربي", overrunMin: 7 },
  { weekOffset: -2, weekdayIdx: 1, hour: 10, minute: 20, stationCode: "AUTO_LINE", doorCode: "DR-000442", orderCode: "ORD-2026-0036", customerName: "أبراج العليا التجارية", operatorName: "فني ماجد القحطاني", overrunMin: 15 },
  { weekOffset: -2, weekdayIdx: 1, hour: 13, minute: 45, stationCode: "AUTO_LINE", doorCode: "DR-000443", orderCode: "ORD-2026-0036", customerName: "أبراج العليا التجارية", operatorName: "فني ماجد القحطاني", overrunMin: 9 },
  { weekOffset: -2, weekdayIdx: 2, hour: 11, minute: 10, stationCode: "FRAMES", doorCode: "DR-000444", orderCode: "ORD-2026-0037", customerName: "شركة روافد العقارية", operatorName: "فني سلطان الحربي", overrunMin: 6 },
  { weekOffset: -2, weekdayIdx: 3, hour: 14, minute: 0, stationCode: "CLADDING", doorCode: "DR-000445", orderCode: "ORD-2026-0037", customerName: "شركة روافد العقارية", operatorName: "م. فهد العنزي", overrunMin: 10 },
  { weekOffset: -2, weekdayIdx: 4, hour: 12, minute: 30, stationCode: "PACKAGING", doorCode: "DR-000446", orderCode: "ORD-2026-0037", customerName: "شركة روافد العقارية", operatorName: "فني طارق الشمري", overrunMin: 4 },
];

export async function seedDelaysData(
  prisma: PrismaClient,
  forceReset = false,
  now: Date = new Date()
): Promise<void> {
  const nowMs = now.getTime();

  if (forceReset) {
    // STRICT RULE 3.5: Preserve delay records belonging to live user-created `WORK_ORDER_LIVE` doors!
    const liveWorkOrderDoors = await prisma.productionBoardDoor.findMany({
      where: { source: "WORK_ORDER_LIVE" },
      select: { doorCode: true },
    });
    const protectedDoorCodes = liveWorkOrderDoors.map((d) => d.doorCode);
    const doorFilter =
      protectedDoorCodes.length > 0
        ? { doorCode: { notIn: protectedDoorCodes } }
        : {};

    await prisma.delayFollowUpAlert.deleteMany({
      where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] }, ...doorFilter },
    });
    await prisma.delayFollowUpNote.deleteMany({
      where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] }, ...doorFilter },
    });
    await prisma.delayAuditEvent.deleteMany({
      where: {
        source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] },
        ...(protectedDoorCodes.length > 0
          ? {
              OR: [
                { doorCode: null },
                { doorCode: { notIn: protectedDoorCodes } },
              ],
            }
          : {}),
      },
    });
    await prisma.delayOverrunIncident.deleteMany({
      where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] }, ...doorFilter },
    });
    await prisma.delayStaleIncident.deleteMany({
      where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] }, ...doorFilter },
    });
    await prisma.delayScanEvent.deleteMany({
      where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] }, ...doorFilter },
    });
  }

  // 1. Seed DelayCenterConfig singleton (default 4 hours continuous!)
  await prisma.delayCenterConfig.upsert({
    where: { id: "singleton" },
    update: forceReset
      ? {
          staleThresholdHours: DEFAULT_STALE_THRESHOLD_HOURS,
          alertCooldownMinutes: DEFAULT_ALERT_COOLDOWN_MINUTES,
          shiftPolicyMode: "CONTINUOUS_24H",
          overrunSeverityRulesJson:
            DEFAULT_OVERRUN_SEVERITY_RULES as unknown as Prisma.InputJsonValue,
          staleSeverityRulesJson:
            DEFAULT_STALE_SEVERITY_RULES as unknown as Prisma.InputJsonValue,
          stationExpectedDurationsJson:
            DEFAULT_DELAY_STATION_DURATIONS as unknown as Prisma.InputJsonValue,
        }
      : {},
    create: {
      id: "singleton",
      staleThresholdHours: DEFAULT_STALE_THRESHOLD_HOURS,
      alertCooldownMinutes: DEFAULT_ALERT_COOLDOWN_MINUTES,
      shiftPolicyMode: "CONTINUOUS_24H",
      overrunSeverityRulesJson:
        DEFAULT_OVERRUN_SEVERITY_RULES as unknown as Prisma.InputJsonValue,
      staleSeverityRulesJson:
        DEFAULT_STALE_SEVERITY_RULES as unknown as Prisma.InputJsonValue,
      stationExpectedDurationsJson:
        DEFAULT_DELAY_STATION_DURATIONS as unknown as Prisma.InputJsonValue,
    },
  });

  // 2. Seed authentic Scan Events (lastScanAt history — explicitly omits DR-000578 for Section 9 fallback!)
  const scanSpecs: Array<{
    scanCode: string;
    doorCode: string;
    orderCode: string;
    stationCode: string | null;
    locationLabelAr: string;
    operatorName: string;
    scanType: string;
    sourceScreen: string;
    scannedAt: Date;
    notesAr: string;
  }> = [
    {
      scanCode: "SCN-SEED-0488",
      doorCode: "DR-000488",
      orderCode: "ORD-2026-0042",
      stationCode: "AUTO_LINE",
      locationLabelAr: "محطة الخط الآلي",
      operatorName: "فني ماجد القحطاني",
      scanType: "OPERATION_START",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 24),
      notesAr: "مسح ملصق الباب عند بدء تشكيل الخطوط الأفقية CNC.",
    },
    {
      scanCode: "SCN-SEED-0489",
      doorCode: "DR-000489",
      orderCode: "ORD-2026-0042",
      stationCode: "FRAMES",
      locationLabelAr: "محطة الحلوق والبراويز",
      operatorName: "فني سلطان الحربي",
      scanType: "OPERATION_START",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 13),
      notesAr: "مسح بدء تجهيز الحلق 180 مم.",
    },
    {
      scanCode: "SCN-SEED-0490",
      doorCode: "DR-000490",
      orderCode: "ORD-2026-0042",
      stationCode: "CUTTING",
      locationLabelAr: "بانتظار الخط الآلي",
      operatorName: "أ. سالم الدوسري",
      scanType: "HANDOVER_MOVE",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 134),
      notesAr: "مسح إكمال القص ونقل الباب إلى طابور الخط الآلي.",
    },
    {
      scanCode: "SCN-SEED-0491",
      doorCode: "DR-000491",
      orderCode: "ORD-2026-0042",
      stationCode: "CUTTING",
      locationLabelAr: "محطة القص",
      operatorName: "أ. سالم الدوسري",
      scanType: "OPERATION_START",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 267),
      notesAr: "آخر مسح عند بدء القص قبل تسجيل توقف نقص الزجاج المصنفر.",
    },
    {
      scanCode: "SCN-SEED-0492",
      doorCode: "DR-000492",
      orderCode: "ORD-2026-0042",
      stationCode: "CLADDING",
      locationLabelAr: "محطة التلبيس",
      operatorName: "م. فهد العنزي",
      scanType: "OPERATION_START",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 11),
      notesAr: "مسح استلام إعادة العمل في محطة التلبيس.",
    },
    {
      scanCode: "SCN-SEED-0511",
      doorCode: "DR-000511",
      orderCode: "ORD-2026-0047",
      stationCode: "CUTTING",
      locationLabelAr: "بانتظار الخط الآلي",
      operatorName: "أ. سالم الدوسري",
      scanType: "HANDOVER_MOVE",
      sourceScreen: "11-station",
      scannedAt: hoursAgo(nowMs, 56),
      notesAr: "آخر مسح عند إكمال القص ونقل الباب لطابور الخط الآلي (راكد 56 ساعة).",
    },
    {
      scanCode: "SCN-SEED-0512",
      doorCode: "DR-000512",
      orderCode: "ORD-2026-0047",
      stationCode: "CUTTING",
      locationLabelAr: "بانتظار الخط الآلي",
      operatorName: "أ. سالم الدوسري",
      scanType: "HANDOVER_MOVE",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 280),
      notesAr: "مسح إكمال القص ونقل إلى طابور الخط الآلي.",
    },
    {
      scanCode: "SCN-SEED-0571",
      doorCode: "DR-000571",
      orderCode: "ORD-2026-0058",
      stationCode: "CUTTING",
      locationLabelAr: "محطة القص",
      operatorName: "أحمد الحربي",
      scanType: "OPERATION_START",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 20),
      notesAr: "مسح بدء القص — المدة المرجعية 12 دقيقة (سيناريو 1: تجاوز +8 دقائق).",
    },
    {
      scanCode: "SCN-SEED-0572",
      doorCode: "DR-000572",
      orderCode: "ORD-2026-0058",
      stationCode: "PACKAGING",
      locationLabelAr: "محطة التغليف",
      operatorName: "فني طارق الشمري",
      scanType: "OPERATION_START",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 31),
      notesAr: "مسح بدء التغليف — تجاوز نسبة +210% عن المرجعي (10 د).",
    },
    {
      scanCode: "SCN-SEED-0573",
      doorCode: "DR-000573",
      orderCode: "ORD-2026-0058",
      stationCode: "FRAMES",
      locationLabelAr: "محطة الحلوق والبراويز",
      operatorName: "فني سلطان الحربي",
      scanType: "OPERATION_START",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 119),
      notesAr: "مسح بدء تركيب الحلق قبل التجاوز ثم التوقف بسبب عطل مكبس البرواز.",
    },
    {
      scanCode: "SCN-SEED-0574",
      doorCode: "DR-000574",
      orderCode: "ORD-2026-0058",
      stationCode: "CLADDING",
      locationLabelAr: "محطة التلبيس",
      operatorName: "م. فهد العنزي",
      scanType: "STATION_CHECKIN",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 380), // 6h 20m ago!
      notesAr: "آخر مسح قبل إيقاف الباب لمراجعة هندسية (سيناريو 4: راكد داخل المحطة 6 س 20 د).",
    },
    {
      scanCode: "SCN-SEED-0575",
      doorCode: "DR-000575",
      orderCode: "ORD-2026-0059",
      stationCode: "AUTO_LINE",
      locationLabelAr: "بانتظار الحلوق",
      operatorName: "فني ماجد القحطاني",
      scanType: "HANDOVER_MOVE",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 315), // 5h 15m ago!
      notesAr: "مسح خروج من الخط الآلي إلى طابور الحلوق (سيناريو 5: راكد بين محطتين).",
    },
    {
      scanCode: "SCN-SEED-0576",
      doorCode: "DR-000576",
      orderCode: "ORD-2026-0059",
      stationCode: "PACKAGING",
      locationLabelAr: "بانتظار فحص الجودة النهائي",
      operatorName: "فني طارق الشمري",
      scanType: "STATION_CHECKIN",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 325), // 5h 25m ago!
      notesAr: "آخر مسح فعلي عند استلام التغليف قبل تحويله لبوابة الجودة (سيناريو 6).",
    },
    {
      scanCode: "SCN-SEED-0577",
      doorCode: "DR-000577",
      orderCode: "ORD-2026-0059",
      stationCode: "AUTO_LINE",
      locationLabelAr: "محطة الخط الآلي",
      operatorName: "فني ماجد القحطاني",
      scanType: "STATION_CHECKIN",
      sourceScreen: "11-station",
      scannedAt: minAgo(nowMs, 310), // 5h 10m ago!
      notesAr: "آخر مسح فعلي عند إدخال الباب إلى ساحة الخط الآلي (سيناريو 7: متأخر وراكد معاً).",
    },
  ];

  for (const s of scanSpecs) {
    await prisma.delayScanEvent.upsert({
      where: { scanCode: s.scanCode },
      update: forceReset ? { scannedAt: s.scannedAt } : {},
      create: {
        scanCode: s.scanCode,
        doorCode: s.doorCode,
        orderCode: s.orderCode,
        stationCode: s.stationCode,
        locationLabelAr: s.locationLabelAr,
        operatorId: null,
        operatorName: s.operatorName,
        scanType: s.scanType,
        sourceScreen: s.sourceScreen,
        notesAr: s.notesAr,
        scannedAt: s.scannedAt,
        source: "SEEDED",
      },
    });
  }

  // 3. Seed Historical Closed Overrun Incidents across 3 Riyadh weeks (Heatmap foundation!)
  const weekCache = new Map<number, ReturnType<typeof buildRiyadhWeekDays>>();
  const getWeek = (offset: number) => {
    let w = weekCache.get(offset);
    if (!w) {
      w = buildRiyadhWeekDays(nowMs, offset);
      weekCache.set(offset, w);
    }
    return w;
  };

  for (let idx = 0; idx < HISTORICAL_OVERRUN_SPECS.length; idx += 1) {
    const spec = HISTORICAL_OVERRUN_SPECS[idx]!;
    const week = getWeek(spec.weekOffset);
    const day = week.days[spec.weekdayIdx]!;
    const startedAt = riyadhDayTime(day.dayKey, spec.hour, spec.minute);
    // Avoid creating "future" closed incidents later than nowMs in current week!
    if (startedAt.getTime() > nowMs - 15 * 60_000) {
      continue;
    }
    const closedAt = new Date(startedAt.getTime() + spec.overrunMin * 60_000);
    const expectedMs =
      DEFAULT_STATION_CONFIGS[spec.stationCode].referenceMinutes * 60_000;
    const opId = `OP-HIST-${Math.abs(spec.weekOffset)}-${spec.weekdayIdx}-${String(idx + 1).padStart(2, "0")}`;
    const incCode = `OVR-HIST-${String(idx + 1).padStart(4, "0")}`;

    await prisma.delayOverrunIncident.upsert({
      where: { operationId: opId },
      update: forceReset
        ? {
            startedAt,
            closedAt,
            finalOverrunMs: spec.overrunMin * 60_000,
            status: "CLOSED",
          }
        : {},
      create: {
        incidentCode: incCode,
        doorCode: spec.doorCode,
        orderCode: spec.orderCode,
        customerName: spec.customerName,
        operationId: opId,
        stationCode: spec.stationCode,
        operatorName: spec.operatorName,
        isReworkOperation: Boolean(spec.isRework),
        expectedDurationMs: expectedMs,
        startedAt,
        closedAt,
        finalOverrunMs: spec.overrunMin * 60_000,
        status: "CLOSED",
        followUpStatus: "FOLLOWED_UP",
        source: "SEEDED",
      },
    });
  }

  // 4. Seed Open Overrun Incidents 1:1 with currently overrun seeded operations!
  const openOverrunSpecs = [
    {
      incidentCode: "OVR-LIVE-0488",
      doorCode: "DR-000488",
      orderCode: "ORD-2026-0042",
      customerName: "مؤسسة الريان للمقاولات",
      operationId: "OP-DR-000488-AUTO_LINE",
      stationCode: "AUTO_LINE",
      operatorName: "فني ماجد القحطاني",
      expectedDurationMs: 18 * 60_000,
      startedAt: minAgo(nowMs, 6),
      finalOverrunMs: null as number | null,
      status: "OPEN",
      followUpStatus: "NEW",
    },
    {
      incidentCode: "OVR-LIVE-0571",
      doorCode: "DR-000571",
      orderCode: "ORD-2026-0058",
      customerName: "شركة مدار البناء للمقاولات",
      operationId: "OP-DR-000571-CUTTING",
      stationCode: "CUTTING",
      operatorName: "أحمد الحربي",
      expectedDurationMs: 12 * 60_000,
      startedAt: minAgo(nowMs, 8),
      finalOverrunMs: null as number | null,
      status: "OPEN",
      followUpStatus: "NEW",
    },
    {
      incidentCode: "OVR-LIVE-0572",
      doorCode: "DR-000572",
      orderCode: "ORD-2026-0058",
      customerName: "شركة مدار البناء للمقاولات",
      operationId: "OP-DR-000572-PACKAGING",
      stationCode: "PACKAGING",
      operatorName: "فني طارق الشمري",
      expectedDurationMs: 10 * 60_000,
      startedAt: minAgo(nowMs, 21),
      finalOverrunMs: null as number | null,
      status: "OPEN",
      followUpStatus: "NEEDS_ESCALATION",
    },
    {
      incidentCode: "OVR-LIVE-0573",
      doorCode: "DR-000573",
      orderCode: "ORD-2026-0058",
      customerName: "شركة مدار البناء للمقاولات",
      operationId: "OP-DR-000573-FRAMES",
      stationCode: "FRAMES",
      operatorName: "فني سلطان الحربي",
      expectedDurationMs: 15 * 60_000,
      startedAt: minAgo(nowMs, 104), // Crossed 15m before stopping 95m ago!
      finalOverrunMs: 9 * 60_000, // Frozen at +9m while stopped!
      status: "OPEN_STOPPED",
      followUpStatus: "AWAITING_STATION",
    },
    {
      incidentCode: "OVR-LIVE-0577",
      doorCode: "DR-000577",
      orderCode: "ORD-2026-0059",
      customerName: "مجمع سما الطبي",
      operationId: "OP-DR-000577-AUTO_LINE",
      stationCode: "AUTO_LINE",
      operatorName: "فني ماجد القحطاني",
      expectedDurationMs: 18 * 60_000,
      startedAt: minAgo(nowMs, 14),
      finalOverrunMs: null as number | null,
      status: "OPEN",
      followUpStatus: "NEW",
    },
  ];

  for (const inc of openOverrunSpecs) {
    await prisma.delayOverrunIncident.upsert({
      where: { operationId: inc.operationId },
      update: forceReset
        ? {
            startedAt: inc.startedAt,
            closedAt: null,
            finalOverrunMs: inc.finalOverrunMs,
            status: inc.status,
            followUpStatus: inc.followUpStatus,
          }
        : {},
      create: {
        ...inc,
        isReworkOperation: false,
        closedAt: null,
        source: "SEEDED",
      },
    });
  }

  // 5. Seed Stale Incidents (Open + 1 Historical Closed episode!)
  const staleSpecs = [
    {
      incidentCode: "STL-LIVE-0511",
      doorCode: "DR-000511",
      orderCode: "ORD-2026-0047",
      locationKind: "interstation_queue",
      locationStation: "AUTO_LINE",
      locationLabelAr: "بانتظار الخط الآلي",
      lastScanAt: hoursAgo(nowMs, 56),
      basisKind: "ACTUAL_SCAN",
      thresholdHoursAtCreation: 4,
      startedAt: hoursAgo(nowMs, 52),
      closedAt: null as Date | null,
      closedReasonAr: null as string | null,
      status: "OPEN",
      followUpStatus: "AWAITING_STATION",
    },
    {
      incidentCode: "STL-LIVE-0574",
      doorCode: "DR-000574",
      orderCode: "ORD-2026-0058",
      locationKind: "station",
      locationStation: "CLADDING",
      locationLabelAr: "محطة التلبيس",
      lastScanAt: minAgo(nowMs, 380),
      basisKind: "ACTUAL_SCAN",
      thresholdHoursAtCreation: 4,
      startedAt: minAgo(nowMs, 140),
      closedAt: null as Date | null,
      closedReasonAr: null as string | null,
      status: "OPEN",
      followUpStatus: "NEW",
    },
    {
      incidentCode: "STL-LIVE-0576",
      doorCode: "DR-000576",
      orderCode: "ORD-2026-0059",
      locationKind: "quality_queue",
      locationStation: null,
      locationLabelAr: "بانتظار فحص الجودة النهائي",
      lastScanAt: minAgo(nowMs, 325),
      basisKind: "ACTUAL_SCAN",
      thresholdHoursAtCreation: 4,
      startedAt: minAgo(nowMs, 85),
      closedAt: null as Date | null,
      closedReasonAr: null as string | null,
      status: "OPEN",
      followUpStatus: "NEW",
    },
    {
      incidentCode: "STL-HIST-0486",
      doorCode: "DR-000486",
      orderCode: "ORD-2026-0042",
      locationKind: "interstation_queue",
      locationStation: "FRAMES",
      locationLabelAr: "بانتظار الحلوق",
      lastScanAt: hoursAgo(nowMs, 16),
      basisKind: "ACTUAL_SCAN",
      thresholdHoursAtCreation: 4,
      startedAt: hoursAgo(nowMs, 12),
      closedAt: hoursAgo(nowMs, 9),
      closedReasonAr: "أُغلق الركود تلقائياً بتسجيل مسح استلام فعلي في محطة الحلوق والبراويز.",
      status: "CLOSED",
      followUpStatus: "FOLLOWED_UP",
    },
  ];

  for (const st of staleSpecs) {
    await prisma.delayStaleIncident.upsert({
      where: { incidentCode: st.incidentCode },
      update: forceReset
        ? {
            lastScanAt: st.lastScanAt,
            startedAt: st.startedAt,
            closedAt: st.closedAt,
            status: st.status,
            followUpStatus: st.followUpStatus,
          }
        : {},
      create: {
        ...st,
        source: "SEEDED",
      },
    });
  }

  // 6. Seed 2 historical Follow-Up Alerts (leaving most doors UNALERTED for filter & Scenarios 9-10!)
  const seededAlerts = [
    {
      alertCode: "ALT-SEED-001",
      incidentCode: "STL-LIVE-0511",
      incidentKind: "STALE",
      doorCode: "DR-000511",
      orderCode: "ORD-2026-0047",
      targetStationCode: "AUTO_LINE",
      targetRecipientLabelAr: "مسؤول طابور الخط الآلي — فني ماجد القحطاني",
      recipientAvailable: true,
      messageAr:
        "تنبيه متابعة: لم يُسجل مسح للباب DR-000511 منذ أكثر من 4 ساعات في طابور الخط الآلي. يرجى تأكيد موقعه وجدولته.",
      createdByName: "م. راشد القحطاني",
      createdByRole: "production_manager",
      createdAt: hoursAgo(nowMs, 3),
    },
    {
      alertCode: "ALT-SEED-002",
      incidentCode: "OVR-LIVE-0573",
      incidentKind: "OVERRUN",
      doorCode: "DR-000573",
      orderCode: "ORD-2026-0058",
      targetStationCode: "FRAMES",
      targetRecipientLabelAr: "الحلوق والبراويز — فني سلطان الحربي (وحدة الحلوق والبراويز)",
      recipientAvailable: true,
      messageAr:
        "تنبيه متابعة: الباب DR-000573 متوقف بعد تجاوز المدة المرجعية في محطة الحلوق والبراويز. يرجى تحديث حالة الصيانة.",
      createdByName: "م. راشد القحطاني",
      createdByRole: "production_manager",
      createdAt: minAgo(nowMs, 65),
    },
  ];

  for (const a of seededAlerts) {
    await prisma.delayFollowUpAlert.upsert({
      where: { alertCode: a.alertCode },
      update: forceReset ? { createdAt: a.createdAt } : {},
      create: {
        ...a,
        deliveryMode: "SIMULATED_PROTOTYPE",
        status: "SIMULATED_SENT",
        cooldownOverrideConfirmed: false,
        source: "SEEDED",
      },
    });
  }

  // 7. Seed 2 Follow-Up Notes
  const seededNotes = [
    {
      noteCode: "NOTE-SEED-001",
      incidentCode: "OVR-LIVE-0573",
      incidentKind: "OVERRUN",
      doorCode: "DR-000573",
      orderCode: "ORD-2026-0058",
      categoryCode: "MACHINE_MAINTENANCE",
      categoryLabelAr: "صيانة ماكينة",
      textAr: "الماكينة تحت الصيانة — فني الصيانة يستبدل حساس ضغط مكبس البرواز والمتوقع استئناف التشغيل خلال 20 دقيقة.",
      authorName: "م. راشد القحطاني",
      authorRole: "production_manager",
      followUpStatusAfter: "AWAITING_STATION",
      createdAt: minAgo(nowMs, 55),
    },
    {
      noteCode: "NOTE-SEED-002",
      incidentCode: "STL-LIVE-0511",
      incidentKind: "STALE",
      doorCode: "DR-000511",
      orderCode: "ORD-2026-0047",
      categoryCode: "LOCATION_VERIFIED",
      categoryLabelAr: "تم التحقق من الموقع",
      textAr: "تم التحقق من موقع الباب في منطقة انتظار الخط الآلي بانتظار إتاحة دور CNC (الملاحظة لا تُعد مسحاً فعلياً).",
      authorName: "م. عبدالكريم السديري",
      authorRole: "factory_manager",
      followUpStatusAfter: "FOLLOWED_UP",
      createdAt: hoursAgo(nowMs, 2),
    },
  ];

  for (const n of seededNotes) {
    await prisma.delayFollowUpNote.upsert({
      where: { noteCode: n.noteCode },
      update: forceReset ? { createdAt: n.createdAt } : {},
      create: {
        ...n,
        source: "SEEDED",
      },
    });
  }

  // 8. Seed initial Audit Trail entries
  const auditSpecs = [
    {
      eventCode: "DAUD-SEED-001",
      eventType: "CONFIG_INITIALIZED",
      doorCode: null,
      orderCode: null,
      incidentCode: null,
      titleAr: "تفعيل سياسة الركود الافتراضية (4 ساعات متصلة)",
      descriptionAr:
        "تم ضبط عتبة الركود التشغيلي عند 4 ساعات دون مسح فعلي وفترة التهدئة بين التنبيهات عند 30 دقيقة.",
      actorName: "م. راشد القحطاني",
      actorRole: "production_manager",
      occurredAt: hoursAgo(nowMs, 8),
    },
    {
      eventCode: "DAUD-SEED-002",
      eventType: "ALERT_SIMULATED",
      doorCode: "DR-000511",
      orderCode: "ORD-2026-0047",
      incidentCode: "STL-LIVE-0511",
      titleAr: "محاكاة إرسال تنبيه لركود الباب DR-000511",
      descriptionAr: "توجيه تنبيه متابعة إلى مسؤول طابور الخط الآلي دون تعديل حالة الباب التشغيلية.",
      actorName: "م. راشد القحطاني",
      actorRole: "production_manager",
      occurredAt: hoursAgo(nowMs, 3),
    },
    {
      eventCode: "DAUD-SEED-003",
      eventType: "NOTE_ADDED",
      doorCode: "DR-000573",
      orderCode: "ORD-2026-0058",
      incidentCode: "OVR-LIVE-0573",
      titleAr: "إضافة ملاحظة صيانة للباب المتوقف DR-000573",
      descriptionAr: "توثيق حالة عطل مكبس البرواز مع بقاء زمن التشغيل الفعلي مجمداً عند 24 دقيقة.",
      actorName: "م. راشد القحطاني",
      actorRole: "production_manager",
      occurredAt: minAgo(nowMs, 55),
    },
  ];

  for (const ev of auditSpecs) {
    await prisma.delayAuditEvent.upsert({
      where: { eventCode: ev.eventCode },
      update: forceReset ? { occurredAt: ev.occurredAt } : {},
      create: {
        ...ev,
        detailsJson: Prisma.JsonNull,
        source: "SEEDED",
      },
    });
  }
}
