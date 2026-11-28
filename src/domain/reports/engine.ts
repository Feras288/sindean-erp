import {
  ANTI_DUPLICATION_SALES_NOTICE_AR,
  DOOR_FINISHES_META,
  DOOR_MODELS_META,
  INSUFFICIENT_ACTUAL_WASTE_DATA_AR,
  MATERIAL_CATEGORY_LABELS,
  MATERIAL_UNITS_ORDER,
  ORDER_STATUS_META,
  PRODUCT_SPEC_BASIS_META,
  QUALITY_REASON_CATALOG,
  STATIONS_5_META,
  STATIONS_5_ORDER,
} from "./config";
import {
  REPORTS_SCHEMA_VERSION,
  type AnalyticsDoorUnitDto,
  AnalyticsMaterialConsumptionDto,
  AnalyticsMaterialMovementDto,
  AnalyticsOrderDto,
  AnalyticsPartyDto,
  AnalyticsQualityInspectionDto,
  AnalyticsStationOperationDto,
  CommercialPartyPerformanceRow,
  ComparisonDateWindow,
  ComputedReportsBundle,
  CycleTimeOrderRow,
  CycleTimeReportModel,
  DatePeriodPreset,
  DoorFinishCode,
  DoorModelCode,
  ExecutiveOverviewModel,
  JsonImportValidationIssue,
  JsonImportValidationResult,
  MaterialCategoryKey,
  MaterialConsumptionRow,
  MaterialsReportModel,
  MaterialUnitKey,
  MetricComparisonResult,
  MetricPolarity,
  OpenInProgressOrderRow,
  OrderLifecycleStatus,
  OrdersReportModel,
  PerformanceTone,
  ProductFinishRow,
  ProductHeatmapCell,
  ProductModelRow,
  ProductSpecBasis,
  ProductsReportModel,
  QualityParetoRow,
  QualityReportModel,
  QualityStationDistributionRow,
  ReportsLocalFilters,
  ReportsWorkspaceResponse,
  ResolvedDateWindow,
  SalesReportModel,
  StationCode5,
  StationPerformanceReportModel,
  StationPerformanceRow,
  TimeBucketPoint,
  VatDisplayMode,
} from "./types";

const RIYADH_OFFSET_MS = 3 * 3_600_000; // Asia/Riyadh is fixed UTC+3 (no DST)
const DAY_MS = 86_400_000;

// ============================================================================
// 1. RIYADH CALENDAR & DATE RANGE ENGINE (Asia/Riyadh)
// ============================================================================

export function roundNum(value: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function getRiyadhDatePartsFromMs(ms: number): {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  dateKey: string; // YYYY-MM-DD
} {
  const shifted = new Date(ms + RIYADH_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return {
    year,
    month,
    day,
    dateKey: `${year}-${pad2(month)}-${pad2(day)}`,
  };
}

export function parseDateKeyStrict(
  dateKey: string
): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [yStr, mStr, dStr] = dateKey.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function riyadhStartOfDayMs(dateKey: string): number {
  const parts = parseDateKeyStrict(dateKey);
  if (!parts) return NaN;
  return (
    Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0) -
    RIYADH_OFFSET_MS
  );
}

export function riyadhEndOfDayMs(dateKey: string): number {
  const parts = parseDateKeyStrict(dateKey);
  if (!parts) return NaN;
  return (
    Date.UTC(parts.year, parts.month - 1, parts.day, 23, 59, 59, 999) -
    RIYADH_OFFSET_MS
  );
}

export function shiftDateKeyDays(dateKey: string, deltaDays: number): string {
  const start = riyadhStartOfDayMs(dateKey);
  return getRiyadhDatePartsFromMs(start + deltaDays * DAY_MS).dateKey;
}

export function countInclusiveDays(startKey: string, endKey: string): number {
  const s = riyadhStartOfDayMs(startKey);
  const e = riyadhStartOfDayMs(endKey);
  return Math.round((e - s) / DAY_MS) + 1;
}

export function formatRiyadhShortDate(dateKeyOrIso: string): string {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(dateKeyOrIso)
    ? riyadhStartOfDayMs(dateKeyOrIso) + 12 * 3_600_000
    : Date.parse(dateKeyOrIso);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Riyadh",
  });
}

export function formatRiyadhDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Date(ms).toLocaleString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  });
}

export function formatSarAmount(sar: number, decimals = 0): string {
  const abs = Math.abs(sar);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sar < 0 ? "-" : ""}${formatted} ر.س`;
}

export function convertMinorForVatMode(
  inclVatMinor: number,
  vatRateBps: number,
  vatMode: VatDisplayMode
): number {
  if (vatMode === "INCL_VAT") return inclVatMinor;
  const divisor = 10_000 + (vatRateBps > 0 ? vatRateBps : 1500);
  return Math.round((inclVatMinor * 10_000) / divisor);
}

export function minorToSar(minor: number): number {
  return Math.round(minor) / 100;
}

export function resolveDateWindow(params: {
  preset: DatePeriodPreset;
  customStart?: string | null;
  customEnd?: string | null;
  nowIso: string;
}): { window: ResolvedDateWindow | null; errorAr: string | null } {
  const nowMs = Date.parse(params.nowIso);
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const today = getRiyadhDatePartsFromMs(safeNowMs);

  let startDateKey = today.dateKey;
  let endDateKey = today.dateKey;
  let labelAr = "اليوم";
  let isOngoingPartial = false;

  switch (params.preset) {
    case "today": {
      startDateKey = today.dateKey;
      endDateKey = today.dateKey;
      labelAr = "اليوم";
      break;
    }
    case "last_7d": {
      startDateKey = shiftDateKeyDays(today.dateKey, -6);
      endDateKey = today.dateKey;
      labelAr = "آخر 7 أيام";
      break;
    }
    case "last_30d": {
      startDateKey = shiftDateKeyDays(today.dateKey, -29);
      endDateKey = today.dateKey;
      labelAr = "آخر 30 يوماً";
      break;
    }
    case "this_month": {
      startDateKey = `${today.year}-${pad2(today.month)}-01`;
      endDateKey = today.dateKey;
      const monthDays = daysInCalendarMonth(today.year, today.month);
      isOngoingPartial = today.day < monthDays;
      labelAr = "هذا الشهر";
      break;
    }
    case "last_month": {
      const prevYear = today.month === 1 ? today.year - 1 : today.year;
      const prevMonth = today.month === 1 ? 12 : today.month - 1;
      const prevLastDay = daysInCalendarMonth(prevYear, prevMonth);
      startDateKey = `${prevYear}-${pad2(prevMonth)}-01`;
      endDateKey = `${prevYear}-${pad2(prevMonth)}-${pad2(prevLastDay)}`;
      labelAr = "الشهر السابق";
      break;
    }
    case "this_quarter": {
      const qStartMonth = Math.floor((today.month - 1) / 3) * 3 + 1;
      const qEndMonth = qStartMonth + 2;
      const qEndLastDay = daysInCalendarMonth(today.year, qEndMonth);
      startDateKey = `${today.year}-${pad2(qStartMonth)}-01`;
      endDateKey = today.dateKey;
      isOngoingPartial =
        today.month < qEndMonth || today.day < qEndLastDay;
      labelAr = "هذا الربع";
      break;
    }
    case "this_year": {
      startDateKey = `${today.year}-01-01`;
      endDateKey = today.dateKey;
      isOngoingPartial = today.month < 12 || today.day < 31;
      labelAr = "هذا العام";
      break;
    }
    case "custom": {
      const cs = (params.customStart ?? "").trim();
      const ce = (params.customEnd ?? "").trim();
      if (!parseDateKeyStrict(cs) || !parseDateKeyStrict(ce)) {
        return {
          window: null,
          errorAr: "يرجى إدخال تاريخ بداية وتاريخ نهاية صحيحين بصيغة YYYY-MM-DD.",
        };
      }
      if (riyadhStartOfDayMs(ce) < riyadhStartOfDayMs(cs)) {
        return {
          window: null,
          errorAr: "لا يمكن أن يكون تاريخ النهاية قبل تاريخ البداية.",
        };
      }
      startDateKey = cs;
      endDateKey = ce;
      labelAr = `فترة مخصصة (${cs} إلى ${ce})`;
      break;
    }
  }

  const startMs = riyadhStartOfDayMs(startDateKey);
  const endMs = riyadhEndOfDayMs(endDateKey);
  const dayCount = countInclusiveDays(startDateKey, endDateKey);

  return {
    window: {
      preset: params.preset,
      startDateKey,
      endDateKey,
      startMs,
      endMs,
      dayCount,
      labelAr,
      isOngoingPartial,
    },
    errorAr: null,
  };
}

export function getPreviousPeriod(
  window: ResolvedDateWindow
): ComparisonDateWindow {
  const startParts = parseDateKeyStrict(window.startDateKey)!;
  const endParts = parseDateKeyStrict(window.endDateKey)!;

  if (window.preset === "this_month") {
    const prevYear = startParts.month === 1 ? startParts.year - 1 : startParts.year;
    const prevMonth = startParts.month === 1 ? 12 : startParts.month - 1;
    const prevMonthMaxDays = daysInCalendarMonth(prevYear, prevMonth);
    const targetEndDay = window.isOngoingPartial
      ? Math.min(endParts.day, prevMonthMaxDays)
      : prevMonthMaxDays;
    const pStartKey = `${prevYear}-${pad2(prevMonth)}-01`;
    const pEndKey = `${prevYear}-${pad2(prevMonth)}-${pad2(targetEndDay)}`;
    const pDayCount = countInclusiveDays(pStartKey, pEndKey);
    const dayDiffNote =
      pDayCount !== window.dayCount
        ? `ملاحظة تقويمية: الفترة الحالية ${window.dayCount} يوماً مقابل ${pDayCount} يوماً في الفترة المقارنة.`
        : null;

    return {
      startDateKey: pStartKey,
      endDateKey: pEndKey,
      startMs: riyadhStartOfDayMs(pStartKey),
      endMs: riyadhEndOfDayMs(pEndKey),
      dayCount: pDayCount,
      labelAr: window.isOngoingPartial
        ? "نفس الجزء المنقضي من الشهر السابق"
        : "الشهر التقويمي السابق",
      methodNoteAr: window.isOngoingPartial
        ? `مقارنة عادلة بنفس الجزء المنقضي من الشهر السابق (${pStartKey} إلى ${pEndKey}) لتجنب مقارنة شهر جزئي بشهر كامل.`
        : `مقارنة بالشهر التقويمي السابق الكامل (${pStartKey} إلى ${pEndKey}).`,
      dayCountDifferenceNoteAr: dayDiffNote,
    };
  }

  if (window.preset === "last_month") {
    const prevYear = startParts.month === 1 ? startParts.year - 1 : startParts.year;
    const prevMonth = startParts.month === 1 ? 12 : startParts.month - 1;
    const prevMaxDays = daysInCalendarMonth(prevYear, prevMonth);
    const pStartKey = `${prevYear}-${pad2(prevMonth)}-01`;
    const pEndKey = `${prevYear}-${pad2(prevMonth)}-${pad2(prevMaxDays)}`;
    const pDayCount = countInclusiveDays(pStartKey, pEndKey);
    const dayDiffNote =
      pDayCount !== window.dayCount
        ? `اختلاف عدد أيام التقويم: الفترة الحالية ${window.dayCount} يوماً مقابل ${pDayCount} يوماً في الشهر الأسبق.`
        : null;

    return {
      startDateKey: pStartKey,
      endDateKey: pEndKey,
      startMs: riyadhStartOfDayMs(pStartKey),
      endMs: riyadhEndOfDayMs(pEndKey),
      dayCount: pDayCount,
      labelAr: "الشهر التقويمي الأسبق",
      methodNoteAr: `مقارنة بالشهر التقويمي الأسبق (${pStartKey} إلى ${pEndKey}).`,
      dayCountDifferenceNoteAr: dayDiffNote,
    };
  }

  if (window.preset === "this_quarter") {
    const qMonth = startParts.month; // 1, 4, 7, 10
    const prevQYear = qMonth === 1 ? startParts.year - 1 : startParts.year;
    const prevQStartMonth = qMonth === 1 ? 10 : qMonth - 3;
    const pStartKey = `${prevQYear}-${pad2(prevQStartMonth)}-01`;
    const pEndKey = shiftDateKeyDays(pStartKey, window.dayCount - 1);
    return {
      startDateKey: pStartKey,
      endDateKey: pEndKey,
      startMs: riyadhStartOfDayMs(pStartKey),
      endMs: riyadhEndOfDayMs(pEndKey),
      dayCount: window.dayCount,
      labelAr: window.isOngoingPartial
        ? "نفس الجزء المنقضي من الربع السابق"
        : "الربع السابق",
      methodNoteAr: `مقارنة عادلة بنفس عدد الأيام المنقضية (${window.dayCount} يوماً) من الربع السابق (${pStartKey} إلى ${pEndKey}).`,
      dayCountDifferenceNoteAr: null,
    };
  }

  if (window.preset === "this_year") {
    const prevYear = startParts.year - 1;
    const pStartKey = `${prevYear}-01-01`;
    const pEndKey = shiftDateKeyDays(pStartKey, window.dayCount - 1);
    return {
      startDateKey: pStartKey,
      endDateKey: pEndKey,
      startMs: riyadhStartOfDayMs(pStartKey),
      endMs: riyadhEndOfDayMs(pEndKey),
      dayCount: window.dayCount,
      labelAr: window.isOngoingPartial
        ? "نفس الجزء المنقضي من العام السابق"
        : "العام السابق",
      methodNoteAr: `مقارنة بنفس الفترة المنقضية من العام السابق (${pStartKey} إلى ${pEndKey}).`,
      dayCountDifferenceNoteAr: null,
    };
  }

  // Rolling & custom windows: immediately preceding contiguous window of exact dayCount
  const pEndKey = shiftDateKeyDays(window.startDateKey, -1);
  const pStartKey = shiftDateKeyDays(pEndKey, -(window.dayCount - 1));

  return {
    startDateKey: pStartKey,
    endDateKey: pEndKey,
    startMs: riyadhStartOfDayMs(pStartKey),
    endMs: riyadhEndOfDayMs(pEndKey),
    dayCount: window.dayCount,
    labelAr: `الفترة السابقة المماثلة (${window.dayCount} ${window.dayCount === 1 ? "يوم" : "أيام"})`,
    methodNoteAr: `مقارنة مباشرة بالفترة السابقة المماثلة في الطول (${pStartKey} إلى ${pEndKey}).`,
    dayCountDifferenceNoteAr: null,
  };
}

export function isTimestampInWindow(
  iso: string | null | undefined,
  startMs: number,
  endMs: number
): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return false;
  return ms >= startMs && ms <= endMs;
}

export function filterByPeriod<T>(
  items: T[],
  getTimestamp: (item: T) => string | null | undefined,
  window: { startMs: number; endMs: number }
): T[] {
  return items.filter((item) =>
    isTimestampInWindow(getTimestamp(item), window.startMs, window.endMs)
  );
}

// ============================================================================
// 2. FAIR PERIOD COMPARISON & DIRECTIONAL INTERPRETATION
// ============================================================================

export function calculatePeriodComparison(params: {
  current: number | null;
  previous: number | null;
  polarity: MetricPolarity;
  metricLabelAr: string;
  unitAr: string;
  decimals?: number;
}): MetricComparisonResult {
  const { current, previous, polarity, metricLabelAr, unitAr } = params;
  const decimals = params.decimals ?? 1;

  if (current === null || !Number.isFinite(current)) {
    return {
      current: null,
      previous: previous !== null && Number.isFinite(previous) ? roundNum(previous, decimals) : null,
      delta: null,
      percentChange: null,
      isPreviousZero: false,
      zeroPreviousNoteAr: null,
      polarity,
      tone: "neutral",
      direction: "na",
      interpretationAr: "لا تتوفر بيانات كافية لحساب هذا المؤشر في الفترة المحددة.",
    };
  }

  const curRounded = roundNum(current, decimals);

  if (previous === null || !Number.isFinite(previous)) {
    return {
      current: curRounded,
      previous: null,
      delta: null,
      percentChange: null,
      isPreviousZero: false,
      zeroPreviousNoteAr: null,
      polarity,
      tone: "neutral",
      direction: "na",
      interpretationAr: "لا تتوفر بيانات مقارنة في الفترة السابقة.",
    };
  }

  const prevRounded = roundNum(previous, decimals);
  const delta = roundNum(current - previous, decimals);
  const direction: "up" | "down" | "flat" =
    delta > 0 ? "up" : delta < 0 ? "down" : "flat";

  let tone: PerformanceTone = "neutral";
  if (polarity === "higher_is_better") {
    tone = delta > 0 ? "positive" : delta < 0 ? "negative" : "neutral";
  } else if (polarity === "lower_is_better") {
    tone = delta > 0 ? "negative" : delta < 0 ? "positive" : "neutral";
  } else {
    tone = "neutral";
  }

  if (previous === 0) {
    const zeroNote =
      "لا يمكن حساب نسبة تغير مئوية لأن قيمة الفترة السابقة تساوي صفراً.";
    const deltaSign = delta > 0 ? `+${delta}` : `${delta}`;
    return {
      current: curRounded,
      previous: 0,
      delta,
      percentChange: null,
      isPreviousZero: true,
      zeroPreviousNoteAr: zeroNote,
      polarity,
      tone,
      direction,
      interpretationAr:
        delta === 0
          ? `ثبات ${metricLabelAr} عند الصفر في الفترتين.`
          : `فارق عددي (${deltaSign} ${unitAr}) — ${zeroNote}`,
    };
  }

  const pct = roundNum(((current - previous) / previous) * 100, 1);
  const absPct = Math.abs(pct);

  let interpretationAr: string;
  if (direction === "flat") {
    interpretationAr = `استقر ${metricLabelAr} عند نفس مستوى الفترة السابقة.`;
  } else if (direction === "up") {
    if (polarity === "higher_is_better") {
      interpretationAr = `ارتفع ${metricLabelAr} بنسبة ${absPct}% مقارنة بالفترة السابقة (تحسن إيجابي).`;
    } else if (polarity === "lower_is_better") {
      interpretationAr = `ارتفع ${metricLabelAr} بنسبة ${absPct}% مقارنة بالفترة السابقة (تراجع تشغيلي يستدعي المتابعة).`;
    } else {
      interpretationAr = `ارتفع ${metricLabelAr} بنسبة ${absPct}% مقارنة بالفترة السابقة (يُقرأ مقترناً بحجم الإنتاج).`;
    }
  } else {
    if (polarity === "higher_is_better") {
      interpretationAr = `تراجع ${metricLabelAr} بنسبة ${absPct}% مقارنة بالفترة السابقة.`;
    } else if (polarity === "lower_is_better") {
      interpretationAr = `انخفض ${metricLabelAr} بنسبة ${absPct}% مقارنة بالفترة السابقة (تحسن تشغيلي ملحوظ).`;
    } else {
      interpretationAr = `انخفض ${metricLabelAr} بنسبة ${absPct}% مقارنة بالفترة السابقة (يُقرأ مقترناً بحجم الإنتاج).`;
    }
  }

  return {
    current: curRounded,
    previous: prevRounded,
    delta,
    percentChange: pct,
    isPreviousZero: false,
    zeroPreviousNoteAr: null,
    polarity,
    tone,
    direction,
    interpretationAr,
  };
}

// ============================================================================
// 3. TIME BUCKETING HELPER (Daily / Weekly / Monthly based on window length)
// ============================================================================

interface DateBucketDef {
  key: string;
  labelAr: string;
  startMs: number;
  endMs: number;
}

function buildTimeBuckets(window: {
  startDateKey: string;
  endDateKey: string;
  dayCount: number;
}): DateBucketDef[] {
  const buckets: DateBucketDef[] = [];
  if (window.dayCount <= 14) {
    // Daily buckets
    for (let i = 0; i < window.dayCount; i++) {
      const dk = shiftDateKeyDays(window.startDateKey, i);
      const parts = parseDateKeyStrict(dk)!;
      buckets.push({
        key: dk,
        labelAr: `${parts.day}/${parts.month}`,
        startMs: riyadhStartOfDayMs(dk),
        endMs: riyadhEndOfDayMs(dk),
      });
    }
    return buckets;
  }

  if (window.dayCount <= 95) {
    // Weekly buckets (7-day chunks)
    let cursor = window.startDateKey;
    let idx = 1;
    const endMs = riyadhStartOfDayMs(window.endDateKey);
    while (riyadhStartOfDayMs(cursor) <= endMs) {
      const tentativeEnd = shiftDateKeyDays(cursor, 6);
      const bucketEnd =
        riyadhStartOfDayMs(tentativeEnd) > endMs
          ? window.endDateKey
          : tentativeEnd;
      const pStart = parseDateKeyStrict(cursor)!;
      buckets.push({
        key: `W${idx}-${cursor}`,
        labelAr: `أ${idx} (${pStart.day}/${pStart.month})`,
        startMs: riyadhStartOfDayMs(cursor),
        endMs: riyadhEndOfDayMs(bucketEnd),
      });
      cursor = shiftDateKeyDays(bucketEnd, 1);
      idx += 1;
    }
    return buckets;
  }

  // Monthly buckets for > 95 days (e.g. this_year)
  const startParts = parseDateKeyStrict(window.startDateKey)!;
  const endParts = parseDateKeyStrict(window.endDateKey)!;
  let y = startParts.year;
  let m = startParts.month;
  while (y < endParts.year || (y === endParts.year && m <= endParts.month)) {
    const firstKey = `${y}-${pad2(m)}-01`;
    const lastDay = daysInCalendarMonth(y, m);
    const lastKey = `${y}-${pad2(m)}-${pad2(lastDay)}`;
    const clampedStart =
      riyadhStartOfDayMs(firstKey) < riyadhStartOfDayMs(window.startDateKey)
        ? window.startDateKey
        : firstKey;
    const clampedEnd =
      riyadhStartOfDayMs(lastKey) > riyadhStartOfDayMs(window.endDateKey)
        ? window.endDateKey
        : lastKey;
    buckets.push({
      key: `${y}-${pad2(m)}`,
      labelAr: `${pad2(m)}/${String(y).slice(-2)}`,
      startMs: riyadhStartOfDayMs(clampedStart),
      endMs: riyadhEndOfDayMs(clampedEnd),
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return buckets;
}

// ============================================================================
// 4. REPORT 1: ORDERS & COMMERCIAL VALUE
// ============================================================================

export function calculateOrdersReport(params: {
  orders: AnalyticsOrderDto[];
  window: ResolvedDateWindow;
  previousWindow: ComparisonDateWindow;
  localFilters: ReportsLocalFilters["orders"];
  vatMode: VatDisplayMode;
  canViewCommercialValues: boolean;
}): OrdersReportModel {
  const {
    orders,
    window,
    previousWindow,
    localFilters,
    vatMode,
    canViewCommercialValues,
  } = params;

  // Apply local filters
  const scopedOrders = orders.filter((o) => {
    if (localFilters.status !== "ALL" && o.status !== localFilters.status) {
      return false;
    }
    if (localFilters.distributorId !== "ALL") {
      if (localFilters.distributorId === "UNASSIGNED") {
        if (o.distributorId !== null) return false;
      } else if (o.distributorId !== localFilters.distributorId) {
        return false;
      }
    }
    if (localFilters.salesRepId !== "ALL") {
      if (localFilters.salesRepId === "UNASSIGNED") {
        if (o.salesRepresentativeId !== null) return false;
      } else if (o.salesRepresentativeId !== localFilters.salesRepId) {
        return false;
      }
    }
    return true;
  });

  // Event-specific filtering (Section 6)
  const createdCur = filterByPeriod(scopedOrders, (o) => o.createdAt, window);
  const createdPrev = filterByPeriod(
    scopedOrders,
    (o) => o.createdAt,
    previousWindow
  );

  const approvedCur = filterByPeriod(scopedOrders, (o) => o.approvedAt, window);
  const approvedPrev = filterByPeriod(
    scopedOrders,
    (o) => o.approvedAt,
    previousWindow
  );

  const readyCur = filterByPeriod(scopedOrders, (o) => o.readyAt, window);
  const readyPrev = filterByPeriod(
    scopedOrders,
    (o) => o.readyAt,
    previousWindow
  );

  const doorsRequestedCur = createdCur.reduce((s, o) => s + o.doorCount, 0);
  const doorsRequestedPrev = createdPrev.reduce((s, o) => s + o.doorCount, 0);

  const correctionOrdersCount = createdCur.filter(
    (o) => o.status === "CORRECTION_REQUIRED"
  ).length;
  const rejectedOrdersCount = createdCur.filter(
    (o) => o.status === "REJECTED"
  ).length;

  // Approved revisions in period (NEVER double-counting the order as a new order!)
  const extractApprovedRevsInWindow = (
    list: AnalyticsOrderDto[],
    w: { startMs: number; endMs: number }
  ) => {
    const out: Array<{
      revisionId: string;
      orderId: string;
      revisionCode: string;
      approvedAt: string;
      deltaMinor: number;
      vatRateBps: number;
      summaryAr: string;
    }> = [];
    for (const o of list) {
      for (const rev of o.revisions) {
        if (
          rev.status === "APPROVED" &&
          isTimestampInWindow(rev.approvedAt, w.startMs, w.endMs)
        ) {
          out.push({
            revisionId: rev.revisionId,
            orderId: o.orderId,
            revisionCode: rev.revisionCode,
            approvedAt: rev.approvedAt,
            deltaMinor: rev.commercialDeltaMinor,
            vatRateBps: o.vatRateBps,
            summaryAr: rev.summaryAr,
          });
        }
      }
    }
    return out;
  };

  const periodRevsCur = extractApprovedRevsInWindow(scopedOrders, window);
  const periodRevsPrev = extractApprovedRevsInWindow(
    scopedOrders,
    previousWindow
  );

  let approvedOrdersValueSar: MetricComparisonResult | null = null;
  let initialApprovedValueSar: number | null = null;
  let periodApprovedRevisionsDeltaSar: number | null = null;
  let currentApprovedCommercialValueSar: number | null = null;
  let averageApprovedOrderValueSar: MetricComparisonResult | null = null;
  let confirmedCollectionsSar: MetricComparisonResult | null = null;

  if (canViewCommercialValues) {
    const sumMinorToSar = (
      list: AnalyticsOrderDto[],
      pick: (o: AnalyticsOrderDto) => number | null
    ) => {
      let totalMinor = 0;
      for (const o of list) {
        const raw = pick(o);
        if (raw !== null) {
          totalMinor += convertMinorForVatMode(raw, o.vatRateBps, vatMode);
        }
      }
      return minorToSar(totalMinor);
    };

    const initialCurSar = sumMinorToSar(
      approvedCur,
      (o) => o.baseApprovedTotalMinor
    );
    const initialPrevSar = sumMinorToSar(
      approvedPrev,
      (o) => o.baseApprovedTotalMinor
    );

    const revDeltaCurSar = minorToSar(
      periodRevsCur.reduce(
        (s, r) =>
          s + convertMinorForVatMode(r.deltaMinor, r.vatRateBps, vatMode),
        0
      )
    );
    const revDeltaPrevSar = minorToSar(
      periodRevsPrev.reduce(
        (s, r) =>
          s + convertMinorForVatMode(r.deltaMinor, r.vatRateBps, vatMode),
        0
      )
    );

    // Commercial activity recognized on approval dates (initial approvals + period approved revision deltas)
    const netApprovedActivityCurSar = roundNum(
      initialCurSar + revDeltaCurSar,
      2
    );
    const netApprovedActivityPrevSar = roundNum(
      initialPrevSar + revDeltaPrevSar,
      2
    );

    initialApprovedValueSar = roundNum(initialCurSar, 2);
    periodApprovedRevisionsDeltaSar = roundNum(revDeltaCurSar, 2);
    currentApprovedCommercialValueSar = roundNum(
      sumMinorToSar(approvedCur, (o) => o.approvedTotalMinor),
      2
    );

    approvedOrdersValueSar = calculatePeriodComparison({
      current: netApprovedActivityCurSar,
      previous: netApprovedActivityPrevSar,
      polarity: "higher_is_better",
      metricLabelAr: "قيمة الطلبات المعتمدة",
      unitAr: "ر.س",
      decimals: 2,
    });

    const avgCur =
      approvedCur.length > 0
        ? roundNum(currentApprovedCommercialValueSar / approvedCur.length, 2)
        : null;
    const prevApprovedTotal = sumMinorToSar(
      approvedPrev,
      (o) => o.approvedTotalMinor
    );
    const avgPrev =
      approvedPrev.length > 0
        ? roundNum(prevApprovedTotal / approvedPrev.length, 2)
        : null;

    averageApprovedOrderValueSar = calculatePeriodComparison({
      current: avgCur,
      previous: avgPrev,
      polarity: "higher_is_better",
      metricLabelAr: "متوسط قيمة الطلب المعتمد",
      unitAr: "ر.س",
      decimals: 2,
    });

    const collectionsCur = sumMinorToSar(
      approvedCur,
      (o) => o.confirmedPaidMinor
    );
    const collectionsPrev = sumMinorToSar(
      approvedPrev,
      (o) => o.confirmedPaidMinor
    );

    confirmedCollectionsSar = calculatePeriodComparison({
      current: collectionsCur,
      previous: collectionsPrev,
      polarity: "higher_is_better",
      metricLabelAr: "التحصيلات المؤكدة للطلبات المعتمدة",
      unitAr: "ر.س",
      decimals: 2,
    });
  }

  // Time trend charts (current vs aligned previous buckets)
  const curBuckets = buildTimeBuckets(window);
  const prevBuckets = buildTimeBuckets(previousWindow);

  const trendOrdersCount: TimeBucketPoint[] = curBuckets.map((b, idx) => {
    const curCnt = createdCur.filter((o) =>
      isTimestampInWindow(o.createdAt, b.startMs, b.endMs)
    ).length;
    const pb = prevBuckets[idx];
    const prevCnt = pb
      ? createdPrev.filter((o) =>
          isTimestampInWindow(o.createdAt, pb.startMs, pb.endMs)
        ).length
      : 0;
    const approvedCnt = approvedCur.filter((o) =>
      isTimestampInWindow(o.approvedAt, b.startMs, b.endMs)
    ).length;
    return {
      key: b.key,
      labelAr: b.labelAr,
      currentValue: curCnt,
      previousValue: prevCnt,
      secondaryValue: approvedCnt,
      metaAr: `جديد: ${curCnt} | معتمد: ${approvedCnt}`,
    };
  });

  const trendApprovedValueSar: TimeBucketPoint[] = curBuckets.map((b, idx) => {
    let curVal = 0;
    let prevVal = 0;
    if (canViewCommercialValues) {
      const curOrdersVal = approvedCur
        .filter((o) => isTimestampInWindow(o.approvedAt, b.startMs, b.endMs))
        .reduce(
          (s, o) =>
            s +
            convertMinorForVatMode(
              o.baseApprovedTotalMinor ?? 0,
              o.vatRateBps,
              vatMode
            ),
          0
        );
      const curRevVal = periodRevsCur
        .filter((r) => isTimestampInWindow(r.approvedAt, b.startMs, b.endMs))
        .reduce(
          (s, r) =>
            s + convertMinorForVatMode(r.deltaMinor, r.vatRateBps, vatMode),
          0
        );
      curVal = roundNum(minorToSar(curOrdersVal + curRevVal), 2);

      const pb = prevBuckets[idx];
      if (pb) {
        const prevOrdersVal = approvedPrev
          .filter((o) =>
            isTimestampInWindow(o.approvedAt, pb.startMs, pb.endMs)
          )
          .reduce(
            (s, o) =>
              s +
              convertMinorForVatMode(
                o.baseApprovedTotalMinor ?? 0,
                o.vatRateBps,
                vatMode
              ),
            0
          );
        const prevRevVal = periodRevsPrev
          .filter((r) =>
            isTimestampInWindow(r.approvedAt, pb.startMs, pb.endMs)
          )
          .reduce(
            (s, r) =>
              s + convertMinorForVatMode(r.deltaMinor, r.vatRateBps, vatMode),
            0
          );
        prevVal = roundNum(minorToSar(prevOrdersVal + prevRevVal), 2);
      }
    }
    return {
      key: b.key,
      labelAr: b.labelAr,
      currentValue: curVal,
      previousValue: prevVal,
    };
  });

  // Status distribution STRICTLY for orders created during the selected period (Section 11)
  const statusMap = new Map<OrderLifecycleStatus, number>();
  for (const o of createdCur) {
    statusMap.set(o.status, (statusMap.get(o.status) ?? 0) + 1);
  }
  const statusDistributionCreatedInPeriod = Array.from(statusMap.entries())
    .map(([status, count]) => ({
      status,
      labelAr: ORDER_STATUS_META[status]?.labelAr ?? status,
      count,
      sharePct:
        createdCur.length > 0 ? roundNum((count / createdCur.length) * 100, 1) : 0,
      colorHex: ORDER_STATUS_META[status]?.colorHex ?? "#64748B",
    }))
    .sort((a, b) => b.count - a.count);

  const vatNoticeAr =
    vatMode === "INCL_VAT"
      ? "جميع القيم التجارية المعروضة تشمل ضريبة القيمة المضافة (15%) بصورة موحدة."
      : "جميع القيم التجارية المعروضة قبل ضريبة القيمة المضافة (دون VAT 15%) بصورة موحدة.";

  return {
    recordCount: createdCur.length,
    newOrdersCount: calculatePeriodComparison({
      current: createdCur.length,
      previous: createdPrev.length,
      polarity: "higher_is_better",
      metricLabelAr: "عدد الطلبات الجديدة",
      unitAr: "طلب",
      decimals: 0,
    }),
    approvedOrdersCount: calculatePeriodComparison({
      current: approvedCur.length,
      previous: approvedPrev.length,
      polarity: "higher_is_better",
      metricLabelAr: "عدد الطلبات المعتمدة",
      unitAr: "طلب",
      decimals: 0,
    }),
    correctionOrdersCount,
    rejectedOrdersCount,
    completedReadyOrdersCount: calculatePeriodComparison({
      current: readyCur.length,
      previous: readyPrev.length,
      polarity: "higher_is_better",
      metricLabelAr: "الطلبات المكتملة جاهزيتها",
      unitAr: "طلب",
      decimals: 0,
    }),
    requestedDoorsCount: calculatePeriodComparison({
      current: doorsRequestedCur,
      previous: doorsRequestedPrev,
      polarity: "higher_is_better",
      metricLabelAr: "عدد الأبواب المطلوبة",
      unitAr: "باب",
      decimals: 0,
    }),
    approvedOrdersValueSar,
    initialApprovedValueSar,
    periodApprovedRevisionsDeltaSar,
    currentApprovedCommercialValueSar,
    averageApprovedOrderValueSar,
    confirmedCollectionsSar,
    vatMode,
    vatNoticeAr,
    trendOrdersCount,
    trendApprovedValueSar,
    statusDistributionCreatedInPeriod,
    ordersInPeriod: createdCur,
    approvedOrdersInPeriod: approvedCur,
    periodRevisions: periodRevsCur.map((r) => ({
      revisionId: r.revisionId,
      orderId: r.orderId,
      revisionCode: r.revisionCode,
      approvedAt: r.approvedAt,
      deltaSar: canViewCommercialValues
        ? roundNum(
            minorToSar(
              convertMinorForVatMode(r.deltaMinor, r.vatRateBps, vatMode)
            ),
            2
          )
        : null,
      summaryAr: r.summaryAr,
    })),
  };
}

// ============================================================================
// 5. REPORT 2: ORDER CYCLE TIME (Approved -> Full Readiness after QC)
// ============================================================================

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function calculateCycleTimeReport(params: {
  orders: AnalyticsOrderDto[];
  operations: AnalyticsStationOperationDto[];
  window: ResolvedDateWindow;
  previousWindow: ComparisonDateWindow;
  localFilters: ReportsLocalFilters["cycleTime"];
  nowIso: string;
}): CycleTimeReportModel {
  const { orders, operations, window, previousWindow, localFilters, nowIso } =
    params;
  const nowMs = Date.parse(nowIso);

  const matchesLocal = (o: AnalyticsOrderDto): boolean => {
    if (localFilters.modelId !== "ALL") {
      if (!o.doors.some((d) => d.modelId === localFilters.modelId)) {
        return false;
      }
    }
    if (localFilters.orderSize === "SMALL_1_5" && o.doorCount > 5) return false;
    if (
      localFilters.orderSize === "MEDIUM_6_15" &&
      (o.doorCount < 6 || o.doorCount > 15)
    ) {
      return false;
    }
    if (localFilters.orderSize === "LARGE_16_PLUS" && o.doorCount < 16) {
      return false;
    }
    if (localFilters.reworkFilter === "WITH_REWORK" && !o.hasRework) {
      return false;
    }
    if (localFilters.reworkFilter === "WITHOUT_REWORK" && o.hasRework) {
      return false;
    }
    return true;
  };

  // Precompute rework active hours per order
  const reworkMsByOrder = new Map<string, number>();
  for (const op of operations) {
    if (op.isRework && op.status === "COMPLETED") {
      reworkMsByOrder.set(
        op.orderId,
        (reworkMsByOrder.get(op.orderId) ?? 0) + op.activeDurationMs
      );
    }
  }

  const buildCompletedRows = (w: {
    startMs: number;
    endMs: number;
  }): CycleTimeOrderRow[] => {
    const rows: CycleTimeOrderRow[] = [];
    for (const o of orders) {
      if (!matchesLocal(o)) continue;
      // STRICT RULE (Sections 13 & 44): Must have valid approvedAt AND readyAt (all doors QC passed).
      // NEVER use deliveredAt; NEVER include incomplete orders like ORD-2026-0042!
      if (!o.approvedAt || !o.readyAt) continue;
      if (!isTimestampInWindow(o.readyAt, w.startMs, w.endMs)) continue;

      const appMs = Date.parse(o.approvedAt);
      const rdyMs = Date.parse(o.readyAt);
      if (!Number.isFinite(appMs) || !Number.isFinite(rdyMs) || rdyMs < appMs) {
        continue;
      }

      const cycleHours = roundNum((rdyMs - appMs) / 3_600_000, 1);
      const cycleDays = roundNum(cycleHours / 24, 2);
      const uniqueModels = Array.from(new Set(o.doors.map((d) => d.modelId)));

      rows.push({
        orderId: o.orderId,
        customerName: o.customerName,
        approvedAt: o.approvedAt,
        readyAt: o.readyAt,
        deliveredAt: o.deliveredAt,
        cycleHours,
        cycleDays,
        doorCount: o.doorCount,
        hasRework: o.hasRework,
        reworkExtraHoursEstimate: roundNum(
          (reworkMsByOrder.get(o.orderId) ?? 0) / 3_600_000,
          2
        ),
        modelsSummaryAr:
          uniqueModels.length > 0 ? uniqueModels.join(" + ") : "—",
        status: o.status,
      });
    }
    return rows.sort((a, b) => Date.parse(b.readyAt) - Date.parse(a.readyAt));
  };

  const curRows = buildCompletedRows(window);
  const prevRows = buildCompletedRows(previousWindow);

  // Open In-Progress Orders (STRICTLY separated from completed average!)
  const openInProgressRows: OpenInProgressOrderRow[] = orders
    .filter(
      (o) =>
        matchesLocal(o) &&
        o.approvedAt !== null &&
        o.readyAt === null &&
        o.status !== "CANCELLED" &&
        o.status !== "REJECTED" &&
        o.status !== "CORRECTION_REQUIRED"
    )
    .map((o) => {
      const appMs = Date.parse(o.approvedAt!);
      const elapsedHours = Math.max(0, roundNum((nowMs - appMs) / 3_600_000, 1));
      const readyDoorsCount = o.doors.filter(
        (d) => d.readyAt !== null || d.qualityStatus === "PASSED"
      ).length;
      return {
        orderId: o.orderId,
        customerName: o.customerName,
        approvedAt: o.approvedAt!,
        elapsedHours,
        elapsedDays: roundNum(elapsedHours / 24, 2),
        readyDoorsCount,
        totalDoorsCount: o.doorCount,
        hasRework: o.hasRework,
        status: o.status,
      };
    })
    .sort((a, b) => b.elapsedHours - a.elapsedHours);

  const curDays = curRows.map((r) => r.cycleDays);
  const prevDays = prevRows.map((r) => r.cycleDays);

  const avgCur =
    curDays.length > 0
      ? roundNum(curDays.reduce((s, v) => s + v, 0) / curDays.length, 2)
      : null;
  const avgPrev =
    prevDays.length > 0
      ? roundNum(prevDays.reduce((s, v) => s + v, 0) / prevDays.length, 2)
      : null;

  const medCur = computeMedian(curDays);
  const medPrev = computeMedian(prevDays);

  const sortedByDuration = [...curRows].sort(
    (a, b) => a.cycleHours - b.cycleHours
  );
  const fastestOrder = sortedByDuration[0] ?? null;
  const slowestOrder = sortedByDuration[sortedByDuration.length - 1] ?? null;

  // Trend buckets
  const curBuckets = buildTimeBuckets(window);
  const prevBuckets = buildTimeBuckets(previousWindow);
  const weeklyTrendDays: TimeBucketPoint[] = curBuckets.map((b, idx) => {
    const inBucket = curRows.filter((r) =>
      isTimestampInWindow(r.readyAt, b.startMs, b.endMs)
    );
    const val =
      inBucket.length > 0
        ? roundNum(
            inBucket.reduce((s, r) => s + r.cycleDays, 0) / inBucket.length,
            2
          )
        : 0;
    const pb = prevBuckets[idx];
    const prevInBucket = pb
      ? prevRows.filter((r) =>
          isTimestampInWindow(r.readyAt, pb.startMs, pb.endMs)
        )
      : [];
    const prevVal =
      prevInBucket.length > 0
        ? roundNum(
            prevInBucket.reduce((s, r) => s + r.cycleDays, 0) /
              prevInBucket.length,
            2
          )
        : 0;
    return {
      key: b.key,
      labelAr: b.labelAr,
      currentValue: val,
      previousValue: prevVal,
      secondaryValue: inBucket.length,
      metaAr: `${inBucket.length} طلب مكتمل`,
    };
  });

  // Distribution buckets (<2d, 2-4d, 4-7d, >7d)
  const distDefs = [
    { key: "LT_2D", labelAr: "أقل من يومين", match: (d: number) => d < 2 },
    { key: "D2_4", labelAr: "2 – 4 أيام", match: (d: number) => d >= 2 && d < 4 },
    { key: "D4_7", labelAr: "4 – 7 أيام", match: (d: number) => d >= 4 && d <= 7 },
    { key: "GT_7D", labelAr: "أكثر من 7 أيام", match: (d: number) => d > 7 },
  ];

  const distributionBuckets = distDefs.map((def) => {
    const matched = curRows.filter((r) => def.match(r.cycleDays));
    return {
      key: def.key,
      labelAr: def.labelAr,
      count: matched.length,
      sharePct:
        curRows.length > 0
          ? roundNum((matched.length / curRows.length) * 100, 1)
          : 0,
      orderIds: matched.map((r) => r.orderId),
    };
  });

  return {
    completedCount: curRows.length,
    openInProgressCount: openInProgressRows.length,
    avgCycleDays: calculatePeriodComparison({
      current: avgCur,
      previous: avgPrev,
      polarity: "lower_is_better",
      metricLabelAr: "متوسط زمن دورة الطلب",
      unitAr: "يوم",
      decimals: 2,
    }),
    medianCycleDays: calculatePeriodComparison({
      current: medCur !== null ? roundNum(medCur, 2) : null,
      previous: medPrev !== null ? roundNum(medPrev, 2) : null,
      polarity: "lower_is_better",
      metricLabelAr: "الوسيط لزمن الدورة",
      unitAr: "يوم",
      decimals: 2,
    }),
    fastestOrder,
    slowestOrder,
    weeklyTrendDays,
    distributionBuckets,
    completedRows: curRows,
    openInProgressRows,
  };
}

// ============================================================================
// 6. REPORT 3: STATION PERFORMANCE (Strict 5 Stations, Active != Paused)
// ============================================================================

export function calculateStationPerformanceReport(params: {
  operations: AnalyticsStationOperationDto[];
  window: ResolvedDateWindow;
  previousWindow: ComparisonDateWindow;
  localFilters: ReportsLocalFilters["stations"];
}): StationPerformanceReportModel {
  const { operations, window, previousWindow, localFilters } = params;

  const filterPass = (op: AnalyticsStationOperationDto): boolean => {
    if (localFilters.stationId !== "ALL" && op.stationId !== localFilters.stationId) {
      return false;
    }
    if (localFilters.passType === "FIRST_PASS" && op.isRework) return false;
    if (localFilters.passType === "REWORK_ONLY" && !op.isRework) return false;
    return true;
  };

  const getValidCompletedInWindow = (w: { startMs: number; endMs: number }) =>
    operations.filter(
      (op) =>
        filterPass(op) &&
        op.status === "COMPLETED" &&
        op.activeDurationMs > 0 &&
        op.expectedDurationMs > 0 &&
        isTimestampInWindow(op.completedAt, w.startMs, w.endMs)
    );

  const curCompleted = getValidCompletedInWindow(window);
  const prevCompleted = getValidCompletedInWindow(previousWindow);

  // Active/paused & failed/cancelled in period (tracked strictly separately!)
  const curActiveOrPaused = operations.filter(
    (op) =>
      filterPass(op) &&
      (op.status === "ACTIVE" || op.status === "PAUSED") &&
      isTimestampInWindow(op.startedAt, window.startMs, window.endMs)
  );
  const curFailedOrCancelled = operations.filter(
    (op) =>
      filterPass(op) &&
      (op.status === "FAILED" || op.status === "CANCELLED") &&
      isTimestampInWindow(
        op.completedAt ?? op.startedAt,
        window.startMs,
        window.endMs
      )
  );

  const stationsToRender =
    localFilters.stationId === "ALL"
      ? STATIONS_5_ORDER
      : [localFilters.stationId];

  const stations: StationPerformanceRow[] = stationsToRender.map((code) => {
    const meta = STATIONS_5_META[code];
    const ops = curCompleted.filter((o) => o.stationId === code);
    const firstPassOps = ops.filter((o) => !o.isRework);
    const reworkOps = ops.filter((o) => o.isRework);
    const activeCnt = curActiveOrPaused.filter(
      (o) => o.stationId === code
    ).length;
    const failedCnt = curFailedOrCancelled.filter(
      (o) => o.stationId === code
    ).length;

    const totalActiveMs = ops.reduce((s, o) => s + o.activeDurationMs, 0);
    const totalExpectedMs = ops.reduce((s, o) => s + o.expectedDurationMs, 0);
    const totalPausedMs = ops.reduce((s, o) => s + o.pausedDurationMs, 0);
    const totalQueueMs = ops.reduce((s, o) => s + o.queueDurationMs, 0);

    const overrunCount = ops.filter(
      (o) => o.activeDurationMs > o.expectedDurationMs
    ).length;

    const avgActiveMinutes =
      ops.length > 0 ? roundNum(totalActiveMs / ops.length / 60_000, 1) : null;
    const avgExpectedMinutes =
      ops.length > 0 ? roundNum(totalExpectedMs / ops.length / 60_000, 1) : null;
    const deviationPct =
      ops.length > 0 && totalExpectedMs > 0
        ? roundNum(((totalActiveMs - totalExpectedMs) / totalExpectedMs) * 100, 1)
        : null;
    const overrunRatePct =
      ops.length > 0 ? roundNum((overrunCount / ops.length) * 100, 1) : null;
    const avgQueueMinutes =
      ops.length > 0 ? roundNum(totalQueueMs / ops.length / 60_000, 1) : null;
    const avgResidenceMinutes =
      ops.length > 0
        ? roundNum(
            (totalActiveMs + totalPausedMs + totalQueueMs) /
              ops.length /
              60_000,
            1
          )
        : null;

    return {
      stationId: code,
      stationNameAr: meta.nameAr,
      stepOrder: meta.step,
      completedCount: ops.length,
      firstPassCompletedCount: firstPassOps.length,
      reworkCompletedCount: reworkOps.length,
      activeNonCompletedCount: activeCnt,
      failedOrCancelledCount: failedCnt,
      totalActiveMinutes: roundNum(totalActiveMs / 60_000, 1),
      totalExpectedMinutes: roundNum(totalExpectedMs / 60_000, 1),
      avgActiveMinutes,
      avgExpectedMinutes,
      deviationPct,
      overrunCount,
      overrunRatePct,
      totalPausedMinutes: roundNum(totalPausedMs / 60_000, 1),
      avgQueueMinutes,
      avgResidenceMinutes,
      operations: ops,
    };
  });

  const computeOverallMetrics = (ops: AnalyticsStationOperationDto[]) => {
    if (ops.length === 0) {
      return { overrunRate: null as number | null, deviation: null as number | null };
    }
    const overruns = ops.filter(
      (o) => o.activeDurationMs > o.expectedDurationMs
    ).length;
    const sumAct = ops.reduce((s, o) => s + o.activeDurationMs, 0);
    const sumExp = ops.reduce((s, o) => s + o.expectedDurationMs, 0);
    return {
      overrunRate: roundNum((overruns / ops.length) * 100, 1),
      deviation:
        sumExp > 0 ? roundNum(((sumAct - sumExp) / sumExp) * 100, 1) : null,
    };
  };

  const curOverall = computeOverallMetrics(curCompleted);
  const prevOverall = computeOverallMetrics(prevCompleted);

  const totalPausedMinutes = roundNum(
    curCompleted.reduce((s, o) => s + o.pausedDurationMs, 0) / 60_000,
    1
  );
  const avgQueueMinutes =
    curCompleted.length > 0
      ? roundNum(
          curCompleted.reduce((s, o) => s + o.queueDurationMs, 0) /
            curCompleted.length /
            60_000,
          1
        )
      : null;

  return {
    totalCompletedOps: curCompleted.length,
    totalFirstPassOps: curCompleted.filter((o) => !o.isRework).length,
    totalReworkOps: curCompleted.filter((o) => o.isRework).length,
    totalActiveNonCompletedOps: curActiveOrPaused.length,
    overallOverrunRatePct: calculatePeriodComparison({
      current: curOverall.overrunRate,
      previous: prevOverall.overrunRate,
      polarity: "lower_is_better",
      metricLabelAr: "نسبة العمليات المتجاوزة للمرجع",
      unitAr: "%",
      decimals: 1,
    }),
    overallAvgDeviationPct: calculatePeriodComparison({
      current: curOverall.deviation,
      previous: prevOverall.deviation,
      polarity: "lower_is_better",
      metricLabelAr: "متوسط انحراف زمن المحطات",
      unitAr: "%",
      decimals: 1,
    }),
    totalPausedMinutes,
    avgQueueMinutes,
    stations,
  };
}

// ============================================================================
// 7. REPORT 4: QUALITY & REWORK ANALYTICS (Pareto + Unique Doors + Attribution)
// ============================================================================

export function calculateQualityReport(params: {
  inspections: AnalyticsQualityInspectionDto[];
  window: ResolvedDateWindow;
  previousWindow: ComparisonDateWindow;
  localFilters: ReportsLocalFilters["quality"];
}): QualityReportModel {
  const { inspections, window, previousWindow, localFilters } = params;

  const matchesLocal = (ins: AnalyticsQualityInspectionDto): boolean => {
    if (
      localFilters.modelId !== "ALL" &&
      ins.modelId !== localFilters.modelId
    ) {
      return false;
    }
    if (
      localFilters.responsibleStationId !== "ALL" &&
      ins.responsibleStationId !== localFilters.responsibleStationId
    ) {
      return false;
    }
    if (
      localFilters.reasonId !== "ALL" &&
      !ins.rejectionReasonIds.includes(localFilters.reasonId)
    ) {
      return false;
    }
    return true;
  };

  const curIns = filterByPeriod(
    inspections.filter(matchesLocal),
    (i) => i.inspectedAt,
    window
  );
  const prevIns = filterByPeriod(
    inspections.filter(matchesLocal),
    (i) => i.inspectedAt,
    previousWindow
  );

  const summarize = (list: AnalyticsQualityInspectionDto[]) => {
    const passed = list.filter((i) => i.result === "PASSED");
    const failed = list.filter((i) => i.result === "FAILED");

    // Distinct door tracking (Scenario 12: 1 door rejected twice => 2 failed inspections, 1 affected door!)
    const failCountsByDoor = new Map<string, number>();
    for (const f of failed) {
      failCountsByDoor.set(f.doorId, (failCountsByDoor.get(f.doorId) ?? 0) + 1);
    }
    const uniqueAffectedDoors = failCountsByDoor.size;
    const multiRejectedDoors = Array.from(failCountsByDoor.values()).filter(
      (c) => c >= 2
    ).length;

    const firstAttemptList = list.filter((i) => i.attemptNumber === 1);
    const firstPassCount = firstAttemptList.filter(
      (i) => i.result === "PASSED"
    ).length;
    const firstPassYieldPct =
      firstAttemptList.length > 0
        ? roundNum((firstPassCount / firstAttemptList.length) * 100, 1)
        : null;

    const rejectionRatePct =
      list.length > 0 ? roundNum((failed.length / list.length) * 100, 1) : null;

    const avgAttemptsPerAffectedDoor =
      uniqueAffectedDoors > 0
        ? roundNum(failed.length / uniqueAffectedDoors, 2)
        : null;

    const passedAfterReworkCount = passed.filter(
      (i) => i.passedAfterRework || i.attemptNumber > 1
    ).length;

    return {
      total: list.length,
      passedCount: passed.length,
      failedCount: failed.length,
      uniqueAffectedDoors,
      multiRejectedDoors,
      firstPassYieldPct,
      rejectionRatePct,
      avgAttemptsPerAffectedDoor,
      passedAfterReworkCount,
      failed,
    };
  };

  const cur = summarize(curIns);
  const prev = summarize(prevIns);

  // Dynamic Pareto sorted descending (Section 21)
  const reasonMap = new Map<
    string,
    { count: number; doors: Set<string>; orders: Set<string> }
  >();
  let totalReasonOccurrences = 0;
  for (const f of cur.failed) {
    for (const rid of f.rejectionReasonIds) {
      totalReasonOccurrences += 1;
      const entry = reasonMap.get(rid) ?? {
        count: 0,
        doors: new Set<string>(),
        orders: new Set<string>(),
      };
      entry.count += 1;
      entry.doors.add(f.doorId);
      entry.orders.add(f.orderId);
      reasonMap.set(rid, entry);
    }
  }

  const sortedReasons = Array.from(reasonMap.entries()).sort(
    (a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0])
  );
  let cumulativeAcc = 0;
  const paretoReasons: QualityParetoRow[] = sortedReasons.map(
    ([reasonId, info], idx) => {
      cumulativeAcc += info.count;
      const sharePct =
        totalReasonOccurrences > 0
          ? roundNum((info.count / totalReasonOccurrences) * 100, 1)
          : 0;
      const cumulativePct =
        totalReasonOccurrences > 0
          ? idx === sortedReasons.length - 1
            ? 100
            : roundNum((cumulativeAcc / totalReasonOccurrences) * 100, 1)
          : 0;
      return {
        reasonId,
        labelAr: QUALITY_REASON_CATALOG[reasonId]?.labelAr ?? reasonId,
        count: info.count,
        sharePct,
        cumulativePct,
        affectedDoorIds: Array.from(info.doors),
        affectedOrderIds: Array.from(info.orders),
      };
    }
  );

  // Station distribution (Section 22: Responsible Station vs Rework Start Station!)
  const mode = localFilters.stationAttributionMode;
  const stationCounts = new Map<
    StationCode5,
    { count: number; doors: Set<string> }
  >();
  for (const st of STATIONS_5_ORDER) {
    stationCounts.set(st, { count: 0, doors: new Set<string>() });
  }
  let stationTotal = 0;
  for (const f of cur.failed) {
    const st =
      mode === "RESPONSIBLE" ? f.responsibleStationId : f.reworkStartStationId;
    if (st && stationCounts.has(st)) {
      const entry = stationCounts.get(st)!;
      entry.count += 1;
      entry.doors.add(f.doorId);
      stationTotal += 1;
    }
  }

  const stationDistribution: QualityStationDistributionRow[] =
    STATIONS_5_ORDER.map((st) => {
      const entry = stationCounts.get(st)!;
      return {
        stationId: st,
        stationNameAr: STATIONS_5_META[st].nameAr,
        count: entry.count,
        sharePct:
          stationTotal > 0 ? roundNum((entry.count / stationTotal) * 100, 1) : 0,
        affectedDoorIds: Array.from(entry.doors),
      };
    });

  // Weekly / Period trend
  const curBuckets = buildTimeBuckets(window);
  const weeklyTrend = curBuckets.map((b) => {
    const inB = curIns.filter((i) =>
      isTimestampInWindow(i.inspectedAt, b.startMs, b.endMs)
    );
    const failedB = inB.filter((i) => i.result === "FAILED");
    const firstAtt = inB.filter((i) => i.attemptNumber === 1);
    const fpy =
      firstAtt.length > 0
        ? roundNum(
            (firstAtt.filter((i) => i.result === "PASSED").length /
              firstAtt.length) *
              100,
            1
          )
        : null;
    return {
      key: b.key,
      labelAr: b.labelAr,
      totalInspections: inB.length,
      failedCount: failedB.length,
      reworkCount: new Set(failedB.map((f) => f.doorId)).size,
      firstPassYieldPct: fpy,
    };
  });

  return {
    totalInspections: calculatePeriodComparison({
      current: cur.total,
      previous: prev.total,
      polarity: "neutral_volume",
      metricLabelAr: "عدد فحوص الجودة",
      unitAr: "فحص",
      decimals: 0,
    }),
    passedCount: cur.passedCount,
    failedInspectionsCount: calculatePeriodComparison({
      current: cur.failedCount,
      previous: prev.failedCount,
      polarity: "lower_is_better",
      metricLabelAr: "عدد حالات رفض الفحص",
      unitAr: "حالة",
      decimals: 0,
    }),
    uniqueAffectedDoorsCount: calculatePeriodComparison({
      current: cur.uniqueAffectedDoors,
      previous: prev.uniqueAffectedDoors,
      polarity: "lower_is_better",
      metricLabelAr: "الأبواب المتأثرة بإعادة العمل",
      unitAr: "باب",
      decimals: 0,
    }),
    multiRejectedDoorsCount: cur.multiRejectedDoors,
    rejectionRatePct: calculatePeriodComparison({
      current: cur.rejectionRatePct,
      previous: prev.rejectionRatePct,
      polarity: "lower_is_better",
      metricLabelAr: "معدل الرفض",
      unitAr: "%",
      decimals: 1,
    }),
    firstPassYieldPct: calculatePeriodComparison({
      current: cur.firstPassYieldPct,
      previous: prev.firstPassYieldPct,
      polarity: "higher_is_better",
      metricLabelAr: "معدل النجاح من الفحص الأول",
      unitAr: "%",
      decimals: 1,
    }),
    avgReworkAttemptsPerAffectedDoor: cur.avgAttemptsPerAffectedDoor,
    passedAfterReworkCount: cur.passedAfterReworkCount,
    paretoReasons,
    stationDistribution,
    stationAttributionMode: mode,
    weeklyTrend,
    inspectionsInPeriod: curIns,
  };
}

// ============================================================================
// 8. REPORT 5: DEALERS & SALES REPS (Anti-Duplication Guaranteed)
// ============================================================================

export function calculateSalesReport(params: {
  orders: AnalyticsOrderDto[];
  window: ResolvedDateWindow;
  previousWindow: ComparisonDateWindow;
  localFilters: ReportsLocalFilters["sales"];
  vatMode: VatDisplayMode;
  canViewCommercialValues: boolean;
}): SalesReportModel {
  const {
    orders,
    window,
    previousWindow,
    localFilters,
    vatMode,
    canViewCommercialValues,
  } = params;

  const matchesLocal = (o: AnalyticsOrderDto): boolean => {
    if (localFilters.distributorId !== "ALL") {
      if (localFilters.distributorId === "UNASSIGNED") {
        if (o.distributorId !== null) return false;
      } else if (o.distributorId !== localFilters.distributorId) {
        return false;
      }
    }
    if (localFilters.salesRepId !== "ALL") {
      if (localFilters.salesRepId === "UNASSIGNED") {
        if (o.salesRepresentativeId !== null) return false;
      } else if (o.salesRepresentativeId !== localFilters.salesRepId) {
        return false;
      }
    }
    return true;
  };

  // Commercial activity window: orders created OR approved inside period (deduplicated by orderId!)
  const getCommercialSet = (w: { startMs: number; endMs: number }) => {
    const seen = new Set<string>();
    const list: AnalyticsOrderDto[] = [];
    for (const o of orders) {
      if (!matchesLocal(o)) continue;
      const inCreated = isTimestampInWindow(o.createdAt, w.startMs, w.endMs);
      const inApproved = isTimestampInWindow(o.approvedAt, w.startMs, w.endMs);
      if ((inCreated || inApproved) && !seen.has(o.orderId)) {
        seen.add(o.orderId);
        list.push(o);
      }
    }
    return list;
  };

  const curOrders = getCommercialSet(window);
  const prevOrders = getCommercialSet(previousWindow);

  const orderValueSar = (o: AnalyticsOrderDto): number => {
    if (!canViewCommercialValues || o.approvedTotalMinor === null || !o.approvedAt) {
      return 0;
    }
    return minorToSar(
      convertMinorForVatMode(o.approvedTotalMinor, o.vatRateBps, vatMode)
    );
  };

  // Factory-wide UNIQUE totals (NEVER summing distributor + sales rep tables!)
  const factoryUniqueApprovedOrders = curOrders.filter(
    (o) => o.approvedAt !== null
  );
  const factoryUniqueOrdersCount = curOrders.length;
  const factoryUniqueApprovedOrdersCount = factoryUniqueApprovedOrders.length;
  const factoryUniqueDoorsCount = curOrders.reduce((s, o) => s + o.doorCount, 0);
  const factoryUniqueApprovedValueSar = canViewCommercialValues
    ? roundNum(
        factoryUniqueApprovedOrders.reduce((s, o) => s + orderValueSar(o), 0),
        2
      )
    : null;

  const groupByParty = (
    dimension: "DISTRIBUTOR" | "SALES_REP"
  ): CommercialPartyPerformanceRow[] => {
    const curMap = new Map<
      string,
      { displayName: string; isUnassigned: boolean; orders: AnalyticsOrderDto[] }
    >();
    const prevMap = new Map<string, AnalyticsOrderDto[]>();

    const pickKey = (o: AnalyticsOrderDto) => {
      if (dimension === "DISTRIBUTOR") {
        return {
          id: o.distributorId ?? "UNASSIGNED",
          name: o.distributorName ?? "غير منسوب",
          unassigned: !o.distributorId,
        };
      }
      return {
        id: o.salesRepresentativeId ?? "UNASSIGNED",
        name: o.salesRepresentativeName ?? "غير منسوب",
        unassigned: !o.salesRepresentativeId,
      };
    };

    for (const o of curOrders) {
      const k = pickKey(o);
      const existing = curMap.get(k.id) ?? {
        displayName: k.name,
        isUnassigned: k.unassigned,
        orders: [],
      };
      existing.orders.push(o);
      curMap.set(k.id, existing);
    }

    for (const o of prevOrders) {
      const k = pickKey(o);
      const arr = prevMap.get(k.id) ?? [];
      arr.push(o);
      prevMap.set(k.id, arr);
    }

    const rows: CommercialPartyPerformanceRow[] = [];
    for (const [partyId, entry] of curMap.entries()) {
      const approved = entry.orders.filter((o) => o.approvedAt !== null);
      const unapproved = entry.orders.filter((o) => o.approvedAt === null);
      const ready = entry.orders.filter((o) => o.readyAt !== null);
      const correction = entry.orders.filter(
        (o) => o.status === "CORRECTION_REQUIRED"
      );
      const doorsCount = entry.orders.reduce((s, o) => s + o.doorCount, 0);

      const prevList = prevMap.get(partyId) ?? [];
      const prevApproved = prevList.filter((o) => o.approvedAt !== null);

      const approvedVal = canViewCommercialValues
        ? roundNum(
            approved.reduce((s, o) => s + orderValueSar(o), 0),
            2
          )
        : null;
      const prevApprovedVal = canViewCommercialValues
        ? roundNum(
            prevApproved.reduce((s, o) => s + orderValueSar(o), 0),
            2
          )
        : null;
      const avgOrderVal =
        canViewCommercialValues && approved.length > 0 && approvedVal !== null
          ? roundNum(approvedVal / approved.length, 2)
          : null;

      rows.push({
        partyId,
        displayName: entry.displayName,
        isUnassigned: entry.isUnassigned,
        ordersCount: entry.orders.length,
        approvedOrdersCount: approved.length,
        unapprovedOrPendingCount: unapproved.length,
        completedReadyCount: ready.length,
        correctionRequiredCount: correction.length,
        doorsCount,
        approvedValueSar: approvedVal,
        avgOrderValueSar: avgOrderVal,
        previousApprovedValueSar: prevApprovedVal,
        previousOrdersCount: prevList.length,
        ordersComparison: calculatePeriodComparison({
          current: entry.orders.length,
          previous: prevList.length,
          polarity: "higher_is_better",
          metricLabelAr: `طلبات ${entry.displayName}`,
          unitAr: "طلب",
          decimals: 0,
        }),
        valueComparison: canViewCommercialValues
          ? calculatePeriodComparison({
              current: approvedVal,
              previous: prevApprovedVal,
              polarity: "higher_is_better",
              metricLabelAr: `القيمة المعتمدة — ${entry.displayName}`,
              unitAr: "ر.س",
              decimals: 2,
            })
          : null,
        orderIds: entry.orders.map((o) => o.orderId),
      });
    }

    return rows.sort((a, b) => {
      // Keep UNASSIGNED at bottom unless it's the only one
      if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
      if (localFilters.metric === "doors") return b.doorsCount - a.doorsCount;
      if (localFilters.metric === "orders") return b.ordersCount - a.ordersCount;
      return (b.approvedValueSar ?? 0) - (a.approvedValueSar ?? 0);
    });
  };

  // Activity trend across time buckets
  const curBuckets = buildTimeBuckets(window);
  const prevBuckets = buildTimeBuckets(previousWindow);
  const activityTrend: TimeBucketPoint[] = curBuckets.map((b, idx) => {
    const inCur = curOrders.filter((o) =>
      isTimestampInWindow(o.approvedAt ?? o.createdAt, b.startMs, b.endMs)
    );
    const pb = prevBuckets[idx];
    const inPrev = pb
      ? prevOrders.filter((o) =>
          isTimestampInWindow(
            o.approvedAt ?? o.createdAt,
            pb.startMs,
            pb.endMs
          )
        )
      : [];

    const metricVal = (arr: AnalyticsOrderDto[]) => {
      if (localFilters.metric === "doors") {
        return arr.reduce((s, o) => s + o.doorCount, 0);
      }
      if (localFilters.metric === "value" && canViewCommercialValues) {
        return roundNum(
          arr.reduce((s, o) => s + orderValueSar(o), 0),
          2
        );
      }
      return arr.length;
    };

    return {
      key: b.key,
      labelAr: b.labelAr,
      currentValue: metricVal(inCur),
      previousValue: metricVal(inPrev),
    };
  });

  return {
    factoryUniqueOrdersCount,
    factoryUniqueApprovedOrdersCount,
    factoryUniqueDoorsCount,
    factoryUniqueApprovedValueSar,
    antiDuplicationNoticeAr: ANTI_DUPLICATION_SALES_NOTICE_AR,
    distributors: groupByParty("DISTRIBUTOR"),
    representatives: groupByParty("SALES_REP"),
    activityTrend,
    filteredOrders: curOrders,
  };
}

// ============================================================================
// 9. REPORT 6: MATERIALS & WASTE (Unit Isolation + No Fake Waste + No Reservations)
// ============================================================================

export function calculateMaterialsReport(params: {
  movements: AnalyticsMaterialMovementDto[];
  consumptions: AnalyticsMaterialConsumptionDto[];
  orders: AnalyticsOrderDto[];
  window: ResolvedDateWindow;
  previousWindow: ComparisonDateWindow;
  localFilters: ReportsLocalFilters["materials"];
}): MaterialsReportModel {
  const {
    movements,
    consumptions,
    orders,
    window,
    previousWindow,
    localFilters,
  } = params;

  const matchesCategoryAndMaterial = (item: {
    category: MaterialCategoryKey;
    materialId: string;
  }) => {
    if (
      localFilters.category !== "ALL" &&
      item.category !== localFilters.category
    ) {
      return false;
    }
    if (
      localFilters.materialId !== "ALL" &&
      item.materialId !== localFilters.materialId
    ) {
      return false;
    }
    return true;
  };

  const curMovementsAll = filterByPeriod(
    movements.filter(matchesCategoryAndMaterial),
    (m) => m.occurredAt,
    window
  );
  const prevMovementsAll = filterByPeriod(
    movements.filter(matchesCategoryAndMaterial),
    (m) => m.occurredAt,
    previousWindow
  );

  const curConsAll = filterByPeriod(
    consumptions.filter(matchesCategoryAndMaterial),
    (c) => c.recordedAt,
    window
  );

  // Completed doors in period (for consumption per completed door context)
  let completedDoorsInPeriod = 0;
  for (const o of orders) {
    for (const d of o.doors) {
      if (isTimestampInWindow(d.readyAt, window.startMs, window.endMs)) {
        completedDoorsInPeriod += 1;
      }
    }
  }

  // Group ALL materials strictly within their own unit — NEVER sum across incompatible units!
  const matRegistry = new Map<
    string,
    {
      materialId: string;
      materialCode: string;
      materialNameAr: string;
      category: MaterialCategoryKey;
      unit: MaterialUnitKey;
    }
  >();
  for (const m of curMovementsAll) {
    if (!matRegistry.has(m.materialId)) {
      matRegistry.set(m.materialId, {
        materialId: m.materialId,
        materialCode: m.materialCode,
        materialNameAr: m.materialNameAr,
        category: m.category,
        unit: m.unit,
      });
    }
  }
  for (const c of curConsAll) {
    if (!matRegistry.has(c.materialId)) {
      matRegistry.set(c.materialId, {
        materialId: c.materialId,
        materialCode: c.materialCode,
        materialNameAr: c.materialNameAr,
        category: c.category,
        unit: c.unit,
      });
    }
  }

  const allMaterialRows: MaterialConsumptionRow[] = [];
  for (const meta of matRegistry.values()) {
    const movs = curMovementsAll.filter((m) => m.materialId === meta.materialId);
    const cons = curConsAll.filter((c) => c.materialId === meta.materialId);

    // STRICT RULE (Section 27): RESERVATION_ONLY NEVER enters issuedQty or netConsumedQty!
    const issuedQty = roundNum(
      movs
        .filter((m) => m.movementType === "PRODUCTION_ISSUE")
        .reduce((s, m) => s + m.quantity, 0),
      2
    );
    const returnedQty = roundNum(
      movs
        .filter((m) => m.movementType === "MATERIAL_RETURN")
        .reduce((s, m) => s + m.quantity, 0),
      2
    );
    const reservedQtyExcluded = roundNum(
      movs
        .filter((m) => m.movementType === "RESERVATION_ONLY")
        .reduce((s, m) => s + m.quantity, 0),
      2
    );
    const netConsumedQty = roundNum(Math.max(0, issuedQty - returnedQty), 2);

    const bomStandardQty =
      cons.length > 0
        ? roundNum(
            cons.reduce((s, c) => s + c.bomStandardQuantity, 0),
            2
          )
        : null;
    const bomStandardWastePct =
      cons.length > 0
        ? roundNum(
            (cons.reduce((s, c) => s + c.bomStandardWasteRate, 0) /
              cons.length) *
              100,
            1
          )
        : null;

    // STRICT RULE (Section 28): Actual waste requires documented measurements (hasMeasuredWaste === true)
    const measuredRecords = cons.filter(
      (c) => c.hasMeasuredWaste && c.measuredWasteQuantity !== null
    );
    const hasMeasuredWasteData = measuredRecords.length > 0;
    const measuredWasteQty = hasMeasuredWasteData
      ? roundNum(
          measuredRecords.reduce(
            (s, c) => s + (c.measuredWasteQuantity ?? 0),
            0
          ),
          2
        )
      : null;

    const measuredBaseUsed = measuredRecords.reduce(
      (s, c) => s + c.actualUsedQuantity,
      0
    );
    const actualWastePct =
      hasMeasuredWasteData && measuredBaseUsed > 0 && measuredWasteQty !== null
        ? roundNum((measuredWasteQty / measuredBaseUsed) * 100, 1)
        : null;

    const wasteVariancePctPoints =
      actualWastePct !== null && bomStandardWastePct !== null
        ? roundNum(actualWastePct - bomStandardWastePct, 1)
        : null;

    const consumptionPerCompletedDoor =
      completedDoorsInPeriod > 0 && netConsumedQty > 0
        ? roundNum(netConsumedQty / completedDoorsInPeriod, 2)
        : null;

    allMaterialRows.push({
      materialId: meta.materialId,
      materialCode: meta.materialCode,
      materialNameAr: meta.materialNameAr,
      category: meta.category,
      categoryLabelAr: MATERIAL_CATEGORY_LABELS[meta.category] ?? meta.category,
      unit: meta.unit,
      issuedQty,
      returnedQty,
      netConsumedQty,
      reservedQtyExcluded,
      bomStandardQty,
      bomStandardWastePct,
      hasMeasuredWasteData,
      measuredWasteQty,
      actualWastePct,
      wasteVariancePctPoints,
      consumptionPerCompletedDoor,
      unmeasuredNoticeAr: hasMeasuredWasteData
        ? null
        : INSUFFICIENT_ACTUAL_WASTE_DATA_AR,
      movementIds: movs.map((m) => m.movementId),
    });
  }

  const allMaterialsByUnitSummary = MATERIAL_UNITS_ORDER.map((unit) => {
    const unitRows = allMaterialRows.filter((r) => r.unit === unit);
    return {
      unit,
      materialsCount: unitRows.length,
      netConsumedQty: roundNum(
        unitRows.reduce((s, r) => s + r.netConsumedQty, 0),
        2
      ),
      reservedExcludedQty: roundNum(
        unitRows.reduce((s, r) => s + r.reservedQtyExcluded, 0),
        2
      ),
    };
  });

  const selectedUnit = localFilters.unit;
  const materialsInSelectedUnit = allMaterialRows
    .filter((r) => r.unit === selectedUnit)
    .sort((a, b) => b.netConsumedQty - a.netConsumedQty);

  const calcUnitMovTotals = (list: AnalyticsMaterialMovementDto[]) => {
    const uList = list.filter((m) => m.unit === selectedUnit);
    const issued = roundNum(
      uList
        .filter((m) => m.movementType === "PRODUCTION_ISSUE")
        .reduce((s, m) => s + m.quantity, 0),
      2
    );
    const returned = roundNum(
      uList
        .filter((m) => m.movementType === "MATERIAL_RETURN")
        .reduce((s, m) => s + m.quantity, 0),
      2
    );
    const reserved = roundNum(
      uList
        .filter((m) => m.movementType === "RESERVATION_ONLY")
        .reduce((s, m) => s + m.quantity, 0),
      2
    );
    return {
      issued,
      returned,
      net: roundNum(Math.max(0, issued - returned), 2),
      reserved,
    };
  };

  const curUnitTotals = calcUnitMovTotals(curMovementsAll);
  const prevUnitTotals = calcUnitMovTotals(prevMovementsAll);

  // Highest measured waste across ALL units (by actualWastePct)
  const measuredRowsAll = allMaterialRows
    .filter((r) => r.hasMeasuredWasteData && r.actualWastePct !== null)
    .sort((a, b) => (b.actualWastePct ?? 0) - (a.actualWastePct ?? 0));
  const highestWasteMaterial = measuredRowsAll[0] ?? null;

  // Waste trend in selected unit
  const curBuckets = buildTimeBuckets(window);
  const unitConsCur = curConsAll.filter((c) => c.unit === selectedUnit);
  const wasteTrend = curBuckets.map((b) => {
    const inB = unitConsCur.filter(
      (c) =>
        c.hasMeasuredWaste &&
        c.measuredWasteQuantity !== null &&
        isTimestampInWindow(c.recordedAt, b.startMs, b.endMs)
    );
    if (inB.length === 0) {
      return {
        key: b.key,
        labelAr: b.labelAr,
        measuredWasteQty: null,
        actualWastePct: null,
        standardWastePct: null,
        hasData: false,
      };
    }
    const wasteSum = roundNum(
      inB.reduce((s, c) => s + (c.measuredWasteQuantity ?? 0), 0),
      2
    );
    const usedSum = inB.reduce((s, c) => s + c.actualUsedQuantity, 0);
    const actualPct = usedSum > 0 ? roundNum((wasteSum / usedSum) * 100, 1) : 0;
    const stdPct = roundNum(
      (inB.reduce((s, c) => s + c.bomStandardWasteRate, 0) / inB.length) * 100,
      1
    );
    return {
      key: b.key,
      labelAr: b.labelAr,
      measuredWasteQty: wasteSum,
      actualWastePct: actualPct,
      standardWastePct: stdPct,
      hasData: true,
    };
  });

  return {
    selectedUnit,
    availableUnits: MATERIAL_UNITS_ORDER,
    totalIssuedInSelectedUnit: calculatePeriodComparison({
      current: curUnitTotals.issued,
      previous: prevUnitTotals.issued,
      polarity: "neutral_volume",
      metricLabelAr: `الكميات المصروفة (${selectedUnit})`,
      unitAr: selectedUnit,
      decimals: 2,
    }),
    totalReturnedInSelectedUnit: curUnitTotals.returned,
    totalNetConsumedInSelectedUnit: calculatePeriodComparison({
      current: curUnitTotals.net,
      previous: prevUnitTotals.net,
      polarity: "neutral_volume",
      metricLabelAr: `صافي الاستهلاك الفعلي (${selectedUnit})`,
      unitAr: selectedUnit,
      decimals: 2,
    }),
    totalReservedExcludedInSelectedUnit: curUnitTotals.reserved,
    completedDoorsInPeriod,
    measuredWasteMaterialsCount: allMaterialRows.filter(
      (r) => r.hasMeasuredWasteData
    ).length,
    unmeasuredWasteMaterialsCount: allMaterialRows.filter(
      (r) => !r.hasMeasuredWasteData
    ).length,
    highestWasteMaterial,
    materialsInSelectedUnit,
    allMaterialsByUnitSummary,
    wasteTrend,
    movementsInPeriod: curMovementsAll.filter((m) => m.unit === selectedUnit),
  };
}

// ============================================================================
// 10. REPORT 7: POPULAR MODELS & FINISHES (Ranked Strictly by Door Units)
// ============================================================================

function resolveDoorSpecForBasis(
  door: AnalyticsDoorUnitDto,
  basis: ProductSpecBasis
): { modelId: DoorModelCode; finishId: DoorFinishCode } | null {
  if (basis === "APPROVED_CURRENT") {
    return { modelId: door.modelId, finishId: door.finishId };
  }
  if (basis === "AT_CREATION") {
    return { modelId: door.createdModelId, finishId: door.createdFinishId };
  }
  // MANUFACTURED: strictly doors that have actually been manufactured
  if (door.manufacturedModelId && door.manufacturedFinishId) {
    return {
      modelId: door.manufacturedModelId,
      finishId: door.manufacturedFinishId,
    };
  }
  return null;
}

export function calculateProductsReport(params: {
  orders: AnalyticsOrderDto[];
  window: ResolvedDateWindow;
  previousWindow: ComparisonDateWindow;
  localFilters: ReportsLocalFilters["products"];
}): ProductsReportModel {
  const { orders, window, previousWindow, localFilters } = params;
  const basis = localFilters.specBasis;

  const extractDoors = (w: { startMs: number; endMs: number }) => {
    const matchedDoors: Array<{
      orderId: string;
      doorId: string;
      modelId: DoorModelCode;
      finishId: DoorFinishCode;
    }> = [];
    const matchedOrders = new Set<string>();

    for (const o of orders) {
      // Only commercially approved orders (or created if AT_CREATION, or ready/manufactured if MANUFACTURED)
      const dateRef =
        basis === "AT_CREATION"
          ? o.createdAt
          : basis === "MANUFACTURED"
            ? o.readyAt ?? o.approvedAt
            : o.approvedAt;
      if (!isTimestampInWindow(dateRef, w.startMs, w.endMs)) continue;
      if (basis === "APPROVED_CURRENT" && !o.approvedAt) continue;

      for (const d of o.doors) {
        const spec = resolveDoorSpecForBasis(d, basis);
        if (!spec) continue;
        matchedDoors.push({
          orderId: o.orderId,
          doorId: d.doorId,
          modelId: spec.modelId,
          finishId: spec.finishId,
        });
        matchedOrders.add(o.orderId);
      }
    }
    return { matchedDoors, matchedOrders };
  };

  const curAll = extractDoors(window);
  const prevAll = extractDoors(previousWindow);

  // Filter for finish/model cross-filtering
  const curFilteredForModels =
    localFilters.finishId === "ALL"
      ? curAll.matchedDoors
      : curAll.matchedDoors.filter((d) => d.finishId === localFilters.finishId);
  const prevFilteredForModels =
    localFilters.finishId === "ALL"
      ? prevAll.matchedDoors
      : prevAll.matchedDoors.filter(
          (d) => d.finishId === localFilters.finishId
        );

  const curFilteredForFinishes =
    localFilters.modelId === "ALL"
      ? curAll.matchedDoors
      : curAll.matchedDoors.filter((d) => d.modelId === localFilters.modelId);
  const prevFilteredForFinishes =
    localFilters.modelId === "ALL"
      ? prevAll.matchedDoors
      : prevAll.matchedDoors.filter((d) => d.modelId === localFilters.modelId);

  const curFullyFiltered = curAll.matchedDoors.filter((d) => {
    if (localFilters.modelId !== "ALL" && d.modelId !== localFilters.modelId) {
      return false;
    }
    if (
      localFilters.finishId !== "ALL" &&
      d.finishId !== localFilters.finishId
    ) {
      return false;
    }
    return true;
  });

  const modelCodes: DoorModelCode[] = ["FLAT", "LINE-H", "GLASS-S"];
  const totalModelDoors = curFilteredForModels.length;

  const models: ProductModelRow[] = modelCodes
    .map((modelId) => {
      const curList = curFilteredForModels.filter((d) => d.modelId === modelId);
      const prevList = prevFilteredForModels.filter(
        (d) => d.modelId === modelId
      );
      const uniqueOrders = Array.from(new Set(curList.map((d) => d.orderId)));
      return {
        modelId,
        labelAr: DOOR_MODELS_META[modelId].labelAr,
        doorsCount: curList.length,
        ordersCount: uniqueOrders.length,
        sharePct:
          totalModelDoors > 0
            ? roundNum((curList.length / totalModelDoors) * 100, 1)
            : 0,
        previousDoorsCount: prevList.length,
        comparison: calculatePeriodComparison({
          current: curList.length,
          previous: prevList.length,
          polarity: "higher_is_better",
          metricLabelAr: `أبواب موديل ${modelId}`,
          unitAr: "باب",
          decimals: 0,
        }),
        orderIds: uniqueOrders,
      };
    })
    // STRICT RULE (Section 30 & Scenario 19): Rank strictly by door units descending!
    .sort((a, b) => b.doorsCount - a.doorsCount);

  const finishCodes: DoorFinishCode[] = [
    "snow_white",
    "light_oak",
    "natural_teak",
    "charcoal_gray",
    "dark_walnut",
  ];
  const totalFinishDoors = curFilteredForFinishes.length;

  const finishes: ProductFinishRow[] = finishCodes
    .map((finishId) => {
      const curList = curFilteredForFinishes.filter(
        (d) => d.finishId === finishId
      );
      const prevList = prevFilteredForFinishes.filter(
        (d) => d.finishId === finishId
      );
      const uniqueOrders = Array.from(new Set(curList.map((d) => d.orderId)));
      return {
        finishId,
        labelAr: DOOR_FINISHES_META[finishId].labelAr,
        swatchHex: DOOR_FINISHES_META[finishId].swatchHex,
        doorsCount: curList.length,
        sharePct:
          totalFinishDoors > 0
            ? roundNum((curList.length / totalFinishDoors) * 100, 1)
            : 0,
        previousDoorsCount: prevList.length,
        comparison: calculatePeriodComparison({
          current: curList.length,
          previous: prevList.length,
          polarity: "higher_is_better",
          metricLabelAr: `أبواب لون ${DOOR_FINISHES_META[finishId].labelAr}`,
          unitAr: "باب",
          decimals: 0,
        }),
        orderIds: uniqueOrders,
      };
    })
    .sort((a, b) => b.doorsCount - a.doorsCount);

  // Model × Finish Heatmap
  const totalAllDoors = curAll.matchedDoors.length;
  const heatmap: ProductHeatmapCell[] = [];
  for (const m of modelCodes) {
    const mDoors = curAll.matchedDoors.filter((d) => d.modelId === m);
    for (const f of finishCodes) {
      const cellDoors = mDoors.filter((d) => d.finishId === f);
      heatmap.push({
        modelId: m,
        modelLabelAr: DOOR_MODELS_META[m].shortAr,
        finishId: f,
        finishLabelAr: DOOR_FINISHES_META[f].labelAr,
        doorsCount: cellDoors.length,
        shareOfModelPct:
          mDoors.length > 0
            ? roundNum((cellDoors.length / mDoors.length) * 100, 1)
            : 0,
        shareOfTotalPct:
          totalAllDoors > 0
            ? roundNum((cellDoors.length / totalAllDoors) * 100, 1)
            : 0,
        orderIds: Array.from(new Set(cellDoors.map((d) => d.orderId))),
      });
    }
  }

  const matchingOrderIds = new Set(curFullyFiltered.map((d) => d.orderId));
  const matchingOrders = orders.filter((o) => matchingOrderIds.has(o.orderId));

  return {
    specBasis: basis,
    specBasisLabelAr: PRODUCT_SPEC_BASIS_META[basis].labelAr,
    specBasisDescriptionAr: PRODUCT_SPEC_BASIS_META[basis].descriptionAr,
    totalDoorsRanked: curFullyFiltered.length,
    totalOrdersCovered: matchingOrders.length,
    models,
    finishes,
    heatmap,
    matchingOrders,
  };
}

// ============================================================================
// 11. UNIFIED MASTER ANALYTICS ENGINE (Single Source of Truth for ALL Reports)
// ============================================================================

export function computeAnalyticsBundle(params: {
  workspace: ReportsWorkspaceResponse;
  dateWindow: ResolvedDateWindow;
  comparisonEnabled: boolean;
  vatMode: VatDisplayMode;
  localFilters: ReportsLocalFilters;
}): ComputedReportsBundle {
  const { workspace, dateWindow, comparisonEnabled, vatMode, localFilters } =
    params;
  const previousWindow = getPreviousPeriod(dateWindow);

  const ordersReport = calculateOrdersReport({
    orders: workspace.orders,
    window: dateWindow,
    previousWindow,
    localFilters: localFilters.orders,
    vatMode,
    canViewCommercialValues: workspace.permissions.canViewCommercialValues,
  });

  const cycleTimeReport = calculateCycleTimeReport({
    orders: workspace.orders,
    operations: workspace.operations,
    window: dateWindow,
    previousWindow,
    localFilters: localFilters.cycleTime,
    nowIso: workspace.generatedAt,
  });

  const stationsReport = calculateStationPerformanceReport({
    operations: workspace.operations,
    window: dateWindow,
    previousWindow,
    localFilters: localFilters.stations,
  });

  const qualityReport = calculateQualityReport({
    inspections: workspace.inspections,
    window: dateWindow,
    previousWindow,
    localFilters: localFilters.quality,
  });

  const salesReport = calculateSalesReport({
    orders: workspace.orders,
    window: dateWindow,
    previousWindow,
    localFilters: localFilters.sales,
    vatMode,
    canViewCommercialValues: workspace.permissions.canViewCommercialValues,
  });

  const materialsReport = calculateMaterialsReport({
    movements: workspace.materialMovements,
    consumptions: workspace.materialConsumptions,
    orders: workspace.orders,
    window: dateWindow,
    previousWindow,
    localFilters: localFilters.materials,
  });

  const productsReport = calculateProductsReport({
    orders: workspace.orders,
    window: dateWindow,
    previousWindow,
    localFilters: localFilters.products,
  });

  // Ready doors during period (for Overview card — derived strictly from the exact same dataset!)
  const countReadyDoorsInWindow = (w: { startMs: number; endMs: number }) => {
    let count = 0;
    for (const o of workspace.orders) {
      for (const d of o.doors) {
        if (isTimestampInWindow(d.readyAt, w.startMs, w.endMs)) {
          count += 1;
        }
      }
    }
    return count;
  };

  const readyDoorsCur = countReadyDoorsInWindow(dateWindow);
  const readyDoorsPrev = countReadyDoorsInWindow(previousWindow);

  const readyDoorsCount = calculatePeriodComparison({
    current: readyDoorsCur,
    previous: readyDoorsPrev,
    polarity: "higher_is_better",
    metricLabelAr: "الأبواب الجاهزة خلال الفترة",
    unitAr: "باب",
    decimals: 0,
  });

  // Build Overview strictly from the exact same computed report metrics (Section 9 rule: ZERO discrepancies!)
  const highlightsAr: string[] = [];
  if (
    ordersReport.newOrdersCount.current !== null &&
    ordersReport.newOrdersCount.current > 0
  ) {
    highlightsAr.push(ordersReport.newOrdersCount.interpretationAr);
  }
  if (cycleTimeReport.avgCycleDays.current !== null) {
    highlightsAr.push(cycleTimeReport.avgCycleDays.interpretationAr);
  }
  const worstStation = [...stationsReport.stations]
    .filter((s) => s.deviationPct !== null)
    .sort((a, b) => (b.deviationPct ?? -999) - (a.deviationPct ?? -999))[0];
  if (worstStation && (worstStation.deviationPct ?? 0) > 0) {
    highlightsAr.push(
      `أعلى انحراف زمني مسجل في محطة «${worstStation.stationNameAr}» بنسبة +${worstStation.deviationPct}% عن المدة المرجعية.`
    );
  }
  if (qualityReport.paretoReasons[0]) {
    highlightsAr.push(
      `السبب الأول لإعادة العمل خلال الفترة هو «${qualityReport.paretoReasons[0].labelAr}» بنسبة ${qualityReport.paretoReasons[0].sharePct}% من حالات الرفض.`
    );
  }
  if (
    materialsReport.highestWasteMaterial &&
    materialsReport.highestWasteMaterial.actualWastePct !== null
  ) {
    const hw = materialsReport.highestWasteMaterial;
    highlightsAr.push(
      `أعلى فاقد فعلي موثق سُجل في «${hw.materialNameAr}» بنسبة ${hw.actualWastePct}%${hw.bomStandardWastePct !== null ? ` (مقابل معياري ${hw.bomStandardWastePct}%)` : ""}.`
    );
  }

  const overview: ExecutiveOverviewModel = {
    newOrders: ordersReport.newOrdersCount,
    approvedOrdersValueSar: ordersReport.approvedOrdersValueSar,
    completedReadyOrders: ordersReport.completedReadyOrdersCount,
    avgCycleDays: cycleTimeReport.avgCycleDays,
    stationOverrunRatePct: stationsReport.overallOverrunRatePct,
    reworkRejectionRatePct: qualityReport.rejectionRatePct,
    readyDoorsCount,
    highestWasteMaterial:
      materialsReport.highestWasteMaterial &&
      materialsReport.highestWasteMaterial.actualWastePct !== null &&
      materialsReport.highestWasteMaterial.measuredWasteQty !== null
        ? {
            materialNameAr: materialsReport.highestWasteMaterial.materialNameAr,
            unit: materialsReport.highestWasteMaterial.unit,
            actualWastePct: materialsReport.highestWasteMaterial.actualWastePct,
            standardWastePct:
              materialsReport.highestWasteMaterial.bomStandardWastePct,
            measuredWasteQty:
              materialsReport.highestWasteMaterial.measuredWasteQty,
          }
        : null,
    highlightsAr,
  };

  return {
    dateWindow,
    previousWindow,
    comparisonEnabled,
    overview,
    orders: ordersReport,
    cycleTime: cycleTimeReport,
    stations: stationsReport,
    quality: qualityReport,
    sales: salesReport,
    materials: materialsReport,
    products: productsReport,
  };
}

// ============================================================================
// 12. STRICT JSON IMPORT VALIDATOR (Section 52 — Conflict Report & Anti-Duplicate)
// ============================================================================

const VALID_STATIONS_SET = new Set<string>(STATIONS_5_ORDER);
const VALID_UNITS_SET = new Set<string>(MATERIAL_UNITS_ORDER);
const VALID_STATUSES_SET = new Set<string>(Object.keys(ORDER_STATUS_META));
const VALID_MOVEMENT_TYPES_SET = new Set<string>([
  "PRODUCTION_ISSUE",
  "MATERIAL_RETURN",
  "RESERVATION_ONLY",
  "SUPPLY_RECEIPT",
]);

function isValidIsoString(val: unknown): val is string {
  return typeof val === "string" && Number.isFinite(Date.parse(val));
}

export function validateAnalyticsImportJson(
  rawJson: string,
  existingIds: {
    orderIds: Set<string>;
    operationIds: Set<string>;
    inspectionIds: Set<string>;
    movementIds: Set<string>;
    consumptionIds: Set<string>;
  }
): JsonImportValidationResult {
  const issues: JsonImportValidationIssue[] = [];
  const emptyCounts = {
    orders: 0,
    operations: 0,
    inspections: 0,
    movements: 0,
    consumptions: 0,
    parties: 0,
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      valid: false,
      schemaVersion: null,
      counts: emptyCounts,
      issues: [
        {
          severity: "error",
          code: "INVALID_JSON",
          messageAr: "ملف JSON غير صالح نحوياً — تعذر قراءة البنية.",
          affectedCount: 1,
          affectedIds: [],
        },
      ],
      parsedPayload: null,
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      valid: false,
      schemaVersion: null,
      counts: emptyCounts,
      issues: [
        {
          severity: "error",
          code: "INVALID_ROOT",
          messageAr: "يجب أن يكون جذر الملف كائن JSON يحتوي على schemaVersion ومجموعات البيانات.",
          affectedCount: 1,
          affectedIds: [],
        },
      ],
      parsedPayload: null,
    };
  }

  const obj = parsed as Record<string, unknown>;
  const schemaVersion =
    typeof obj.schemaVersion === "string" ? obj.schemaVersion.trim() : null;
  if (!schemaVersion || !schemaVersion.startsWith("22.")) {
    issues.push({
      severity: "error",
      code: "UNSUPPORTED_SCHEMA",
      messageAr: `إصدار المخطط غير مدعوم (${schemaVersion ?? "غير محدد"}) — المتوقع ${REPORTS_SCHEMA_VERSION} أو 22.x.`,
      affectedCount: 1,
      affectedIds: [],
    });
  }

  const parties = Array.isArray(obj.parties)
    ? (obj.parties as AnalyticsPartyDto[])
    : [];
  const orders = Array.isArray(obj.orders)
    ? (obj.orders as AnalyticsOrderDto[])
    : [];
  const operations = Array.isArray(obj.operations)
    ? (obj.operations as AnalyticsStationOperationDto[])
    : [];
  const inspections = Array.isArray(obj.inspections)
    ? (obj.inspections as AnalyticsQualityInspectionDto[])
    : [];
  const materialMovements = Array.isArray(obj.materialMovements)
    ? (obj.materialMovements as AnalyticsMaterialMovementDto[])
    : [];
  const materialConsumptions = Array.isArray(obj.materialConsumptions)
    ? (obj.materialConsumptions as AnalyticsMaterialConsumptionDto[])
    : [];

  const totalCount =
    parties.length +
    orders.length +
    operations.length +
    inspections.length +
    materialMovements.length +
    materialConsumptions.length;

  if (totalCount === 0) {
    issues.push({
      severity: "error",
      code: "EMPTY_PAYLOAD",
      messageAr: "لم يتم العثور على أي سجلات تحليلية للاستيراد.",
      affectedCount: 0,
      affectedIds: [],
    });
  }

  // Validate Orders & collect door IDs + duplicate checks
  const seenOrderIds = new Set<string>();
  const dupOrdersInFile: string[] = [];
  const dupOrdersExisting: string[] = [];
  const badOrderDates: string[] = [];
  const badOrderStatus: string[] = [];
  const badDoorRelations: string[] = [];

  for (const o of orders) {
    if (!o || typeof o.orderId !== "string" || !o.orderId.trim()) {
      badOrderStatus.push("(بدون معرف)");
      continue;
    }
    if (seenOrderIds.has(o.orderId)) dupOrdersInFile.push(o.orderId);
    seenOrderIds.add(o.orderId);
    if (existingIds.orderIds.has(o.orderId)) dupOrdersExisting.push(o.orderId);
    if (!VALID_STATUSES_SET.has(o.status)) badOrderStatus.push(o.orderId);
    if (!isValidIsoString(o.createdAt)) badOrderDates.push(o.orderId);
    if (o.approvedAt && !isValidIsoString(o.approvedAt)) {
      badOrderDates.push(o.orderId);
    }
    if (o.readyAt && !isValidIsoString(o.readyAt)) {
      badOrderDates.push(o.orderId);
    }
    if (
      o.approvedAt &&
      o.readyAt &&
      Date.parse(o.readyAt) < Date.parse(o.approvedAt)
    ) {
      badOrderDates.push(`${o.orderId} (تاريخ الجاهزية قبل الاعتماد)`);
    }
    if (Array.isArray(o.doors)) {
      for (const d of o.doors) {
        if (d.orderId !== o.orderId) {
          badDoorRelations.push(`${d.doorId}→${o.orderId}`);
        }
      }
    }
  }

  if (dupOrdersInFile.length > 0) {
    issues.push({
      severity: "error",
      code: "DUPLICATE_ORDER_IN_FILE",
      messageAr: "معرفات طلبات مكررة داخل ملف الاستيراد.",
      affectedCount: dupOrdersInFile.length,
      affectedIds: dupOrdersInFile,
    });
  }
  if (dupOrdersExisting.length > 0) {
    issues.push({
      severity: "error",
      code: "DUPLICATE_ORDER_EXISTING",
      messageAr:
        "طلبات موجودة مسبقاً في قاعدة البيانات — لا يُسمح بتكرار السجلات بالاستيراد الصامت.",
      affectedCount: dupOrdersExisting.length,
      affectedIds: dupOrdersExisting,
    });
  }
  if (badOrderDates.length > 0) {
    issues.push({
      severity: "error",
      code: "INVALID_ORDER_DATES",
      messageAr: "تواريخ طلبات غير صالحة أو غير متسقة منطقياً.",
      affectedCount: badOrderDates.length,
      affectedIds: badOrderDates,
    });
  }
  if (badOrderStatus.length > 0) {
    issues.push({
      severity: "error",
      code: "INVALID_ORDER_STATUS",
      messageAr: "حالة طلب غير معتمدة في منظومة سنديان.",
      affectedCount: badOrderStatus.length,
      affectedIds: badOrderStatus,
    });
  }
  if (badDoorRelations.length > 0) {
    issues.push({
      severity: "error",
      code: "BROKEN_DOOR_ORDER_LINK",
      messageAr: "عدم تطابق ربط الباب مع معرف الطلب الخاص به.",
      affectedCount: badDoorRelations.length,
      affectedIds: badDoorRelations,
    });
  }

  // Validate Operations
  const seenOpIds = new Set<string>();
  const dupOps: string[] = [];
  const badOpsDuration: string[] = [];
  const badOpsStation: string[] = [];
  for (const op of operations) {
    if (!op || !op.operationId) continue;
    if (seenOpIds.has(op.operationId) || existingIds.operationIds.has(op.operationId)) {
      dupOps.push(op.operationId);
    }
    seenOpIds.add(op.operationId);
    if (!VALID_STATIONS_SET.has(op.stationId)) {
      badOpsStation.push(op.operationId);
    }
    if (
      typeof op.activeDurationMs !== "number" ||
      op.activeDurationMs < 0 ||
      typeof op.pausedDurationMs !== "number" ||
      op.pausedDurationMs < 0 ||
      typeof op.expectedDurationMs !== "number" ||
      op.expectedDurationMs <= 0
    ) {
      badOpsDuration.push(op.operationId);
    }
  }
  if (dupOps.length > 0) {
    issues.push({
      severity: "error",
      code: "DUPLICATE_OPERATION",
      messageAr: "معرفات عمليات محطات مكررة أو موجودة مسبقاً.",
      affectedCount: dupOps.length,
      affectedIds: dupOps,
    });
  }
  if (badOpsDuration.length > 0) {
    issues.push({
      severity: "error",
      code: "NEGATIVE_OR_INVALID_DURATION",
      messageAr: "أزمنة تشغيل سالبة أو مدة مرجعية غير صالحة في عمليات المحطات.",
      affectedCount: badOpsDuration.length,
      affectedIds: badOpsDuration,
    });
  }
  if (badOpsStation.length > 0) {
    issues.push({
      severity: "error",
      code: "INVALID_STATION_CODE",
      messageAr: "رمز محطة خارج المحطات الخمس المعتمدة.",
      affectedCount: badOpsStation.length,
      affectedIds: badOpsStation,
    });
  }

  // Validate Inspections
  const seenInsIds = new Set<string>();
  const dupIns: string[] = [];
  const badInsDate: string[] = [];
  for (const ins of inspections) {
    if (!ins || !ins.inspectionId) continue;
    if (
      seenInsIds.has(ins.inspectionId) ||
      existingIds.inspectionIds.has(ins.inspectionId)
    ) {
      dupIns.push(ins.inspectionId);
    }
    seenInsIds.add(ins.inspectionId);
    if (!isValidIsoString(ins.inspectedAt)) badInsDate.push(ins.inspectionId);
  }
  if (dupIns.length > 0) {
    issues.push({
      severity: "error",
      code: "DUPLICATE_INSPECTION",
      messageAr: "سجلات فحص جودة مكررة أو موجودة مسبقاً.",
      affectedCount: dupIns.length,
      affectedIds: dupIns,
    });
  }
  if (badInsDate.length > 0) {
    issues.push({
      severity: "error",
      code: "INVALID_INSPECTION_DATE",
      messageAr: "تواريخ فحص جودة غير صالحة.",
      affectedCount: badInsDate.length,
      affectedIds: badInsDate,
    });
  }

  // Validate Material Movements & Consumptions
  const seenMovIds = new Set<string>();
  const dupMovs: string[] = [];
  const badUnits: string[] = [];
  const badMovType: string[] = [];
  for (const m of materialMovements) {
    if (!m || !m.movementId) continue;
    if (seenMovIds.has(m.movementId) || existingIds.movementIds.has(m.movementId)) {
      dupMovs.push(m.movementId);
    }
    seenMovIds.add(m.movementId);
    if (!VALID_UNITS_SET.has(m.unit)) badUnits.push(m.movementId);
    if (!VALID_MOVEMENT_TYPES_SET.has(m.movementType)) {
      badMovType.push(m.movementId);
    }
  }
  const seenConsIds = new Set<string>();
  const dupCons: string[] = [];
  for (const c of materialConsumptions) {
    if (!c || !c.consumptionId) continue;
    if (
      seenConsIds.has(c.consumptionId) ||
      existingIds.consumptionIds.has(c.consumptionId)
    ) {
      dupCons.push(c.consumptionId);
    }
    seenConsIds.add(c.consumptionId);
    if (!VALID_UNITS_SET.has(c.unit)) badUnits.push(c.consumptionId);
  }

  if (dupMovs.length > 0 || dupCons.length > 0) {
    issues.push({
      severity: "error",
      code: "DUPLICATE_MATERIAL_EVENT",
      messageAr: "حركات مخزون أو سجلات استهلاك مكررة أو موجودة مسبقاً.",
      affectedCount: dupMovs.length + dupCons.length,
      affectedIds: [...dupMovs, ...dupCons],
    });
  }
  if (badUnits.length > 0) {
    issues.push({
      severity: "error",
      code: "INVALID_UNIT",
      messageAr: "وحدة قياس غير معتمدة (الوحدات المعتمدة: قطعة، متر، متر مربع).",
      affectedCount: badUnits.length,
      affectedIds: badUnits,
    });
  }
  if (badMovType.length > 0) {
    issues.push({
      severity: "error",
      code: "INVALID_MOVEMENT_TYPE",
      messageAr: "نوع حركة مخزنية غير صالح.",
      affectedCount: badMovType.length,
      affectedIds: badMovType,
    });
  }

  const hasErrors = issues.some((i) => i.severity === "error");

  return {
    valid: !hasErrors,
    schemaVersion,
    counts: {
      orders: orders.length,
      operations: operations.length,
      inspections: inspections.length,
      movements: materialMovements.length,
      consumptions: materialConsumptions.length,
      parties: parties.length,
    },
    issues,
    parsedPayload: hasErrors
      ? null
      : {
          parties,
          orders,
          operations,
          inspections,
          materialMovements,
          materialConsumptions,
        },
  };
}
