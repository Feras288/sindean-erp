import {
  COLOR_SWATCH_META,
  PRODUCTION_STATIONS_ORDER,
} from "@/domain/production-board/config";
import type {
  DoorColorCode,
  DoorModelCode,
  ProductionBoardDoorDto,
  ProductionStationCode,
} from "@/domain/production-board/types";
import {
  DEFECT_REASON_MAP,
  deriveDefaultFrameSpecAr,
  deriveDefaultLockSpecAr,
  QUALITY_CHECKLIST_DEFINITIONS,
  STATION_NAME_AR,
} from "./config";
import {
  QUALITY_SCHEMA_VERSION,
  type AnalyticsPeriodKey,
  type DoorQualityEligibilityResult,
  type ParetoBarItem,
  type QualityAnalyticsFilters,
  type QualityAnalyticsSummary,
  type QualityAuditEventDto,
  type QualityChecklistItem,
  type QualityChecklistType,
  type QualityDefectDraftInput,
  type QualityDefectDto,
  type QualityInspectionDto,
  type QualityOperationalSummary,
  type QualityQueueEntry,
  type QualityReworkPlanDto,
  type ReworkRouteStepCode,
  type StationQualityStat,
  type WeeklyQualityPoint,
} from "./types";

const RIYADH_OFFSET_MS = 3 * 3_600_000;

/**
 * Formats an exact wait duration in Arabic from a real timestamp delta (Section 7).
 * Example: "ينتظر منذ ساعة و24 دقيقة"
 */
export function formatQualityWaitAr(waitMs: number): string {
  const totalMins = Math.max(0, Math.floor(waitMs / 60_000));
  if (totalMins < 1) return "أقل من دقيقة";
  if (totalMins < 60) {
    return totalMins === 1
      ? "دقيقة واحدة"
      : totalMins === 2
        ? "دقيقتين"
        : `${totalMins} دقيقة`;
  }
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours < 24) {
    const hLabel =
      hours === 1 ? "ساعة" : hours === 2 ? "ساعتين" : `${hours} ساعات`;
    if (mins === 0) return hLabel;
    return `${hLabel} و${mins} دقيقة`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  const dLabel = days === 1 ? "يوم" : days === 2 ? "يومين" : `${days} أيام`;
  return remHours > 0 ? `${dLabel} و${remHours} ساعة` : dLabel;
}

/**
 * Computes the Riyadh (UTC+3) calendar date key YYYY-MM-DD for an ISO timestamp or ms.
 */
export function getRiyadhDateKey(ms: number): string {
  const shifted = new Date(ms + RIYADH_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Computes the Sunday-to-Saturday week bucket start key (YYYY-MM-DD) in Asia/Riyadh (Section 32).
 */
export function getRiyadhSundayWeekStart(ms: number): {
  weekKey: string;
  weekStartMs: number;
  weekEndMs: number;
  weekLabelAr: string;
} {
  const shifted = new Date(ms + RIYADH_OFFSET_MS);
  const dayOfWeek = shifted.getUTCDay(); // 0 = Sunday .. 6 = Saturday
  const sundayUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() - dayOfWeek,
    0,
    0,
    0,
    0
  );
  const saturdayUtcEnd = sundayUtc + 7 * 86_400_000 - 1;
  const startRealMs = sundayUtc - RIYADH_OFFSET_MS;
  const endRealMs = saturdayUtcEnd - RIYADH_OFFSET_MS;
  const weekKey = getRiyadhDateKey(startRealMs);

  const fmt = new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    day: "numeric",
    month: "short",
  });
  const weekLabelAr = `${fmt.format(new Date(startRealMs))} – ${fmt.format(
    new Date(endRealMs)
  )}`;

  return {
    weekKey,
    weekStartMs: startRealMs,
    weekEndMs: endRealMs,
    weekLabelAr,
  };
}

/**
 * Builds the 6 mandatory initial UNCHECKED checklist items bound to the door's approved specification.
 */
export function createInitialChecklistForDoor(
  door: ProductionBoardDoorDto,
  inspectionCode: string
): QualityChecklistItem[] {
  const frameSpec = deriveDefaultFrameSpecAr(door);
  const lockSpec = deriveDefaultLockSpecAr(door);

  const refByType: Record<QualityChecklistType, string> = {
    dimensions: `${door.widthMm} × ${door.heightMm} مم (سماكة الجدار ${door.wallThicknessMm} مم)`,
    color: `${door.colorNameAr} (${door.colorCode})`,
    opening_direction: door.openingDirectionAr || "يمين دفع",
    finishing: `موديل ${door.modelCode} — ${door.colorNameAr} (${frameSpec})`,
    lock_hinges: lockSpec,
    packaging: `تغليف كامل + حماية حواف + ملصق ${door.doorCode}`,
  };

  return QUALITY_CHECKLIST_DEFINITIONS.map((def) => ({
    checkId: `${inspectionCode}-${def.checkType.toUpperCase()}`,
    checkType: def.checkType,
    labelAr: def.labelAr,
    status: "UNCHECKED",
    referenceValueAr: refByType[def.checkType],
    measuredWidthMm: null,
    measuredHeightMm: null,
    measuredSummaryAr: null,
    notesAr: null,
    updatedAt: null,
  }));
}

/**
 * Checks whether a door has completed Packaging (required final station before independent QC gate).
 */
export function hasCompletedPackaging(door: ProductionBoardDoorDto): boolean {
  return door.events.some(
    (ev) => ev.type === "OPERATION_COMPLETED" && ev.stationCode === "PACKAGING"
  );
}

/**
 * Unified Door Quality Eligibility Engine (Section 8, Section 26 & Scenario 14).
 */
export function evaluateDoorQualityEligibility(
  door: ProductionBoardDoorDto | null | undefined,
  doorInspections: QualityInspectionDto[]
): DoorQualityEligibilityResult {
  if (!door) {
    return {
      eligible: false,
      reasonCode: "UNKNOWN_DOOR",
      headlineAr: "الباب غير موجود في سجل التصنيع",
      detailAr: "لم يتم العثور على معرف الباب ضمن بيانات الإنتاج المعتمدة.",
    };
  }

  if (door.delivered) {
    return {
      eligible: false,
      reasonCode: "DELIVERED",
      headlineAr: "الباب مُسلَّم للعميل بالفعل",
      detailAr: `الباب ${door.doorCode} أُغلق وسُلّم ولا يمكن فتح فحص جودة نهائي جديد له.`,
    };
  }

  if (!door.specVersion || !door.specVersion.trim()) {
    return {
      eligible: false,
      reasonCode: "MISSING_SPEC",
      headlineAr: "لا توجد لقطة مواصفات معتمدة للباب",
      detailAr: "لا يمكن تنفيذ الفحص النهائي دون نسخة مواصفات معتمدة سارية.",
    };
  }

  // Check if an active IN_PROGRESS inspection already exists (prevents duplicates — Section 9!)
  const inProgress = doorInspections.find((i) => i.status === "IN_PROGRESS");
  if (inProgress && door.locationKind === "quality_queue") {
    return {
      eligible: true,
      mode: "RESUME_IN_PROGRESS",
      attemptNumber: inProgress.attemptNumber,
      activeInspectionCode: inProgress.inspectionCode,
      previousFailedInspectionCode:
        doorInspections
          .filter((i) => i.status === "FAILED")
          .sort((a, b) => b.attemptNumber - a.attemptNumber)[0]
          ?.inspectionCode ?? null,
      headlineAr: `فحص جارٍ بالفعل (${inProgress.inspectionCode})`,
      detailAr: `يمكن استكمال الفحص المفتوح للمحاولة رقم ${inProgress.attemptNumber} دون إنشاء سجل مكرر.`,
    };
  }

  if (door.locationKind === "ready" || door.qualityStatus === "PASSED") {
    return {
      eligible: false,
      reasonCode: "ALREADY_READY",
      headlineAr: "اجتاز الباب فحص الجودة مسبقاً وأصبح جاهزاً",
      detailAr: `الباب ${door.doorCode} مسجّل بالفعل في منطقة «جاهز» (النسخة ${door.specVersion}) ولا يمكن تكرار قرار القبول.`,
    };
  }

  if (door.locationKind === "quality_hold") {
    return {
      eligible: false,
      reasonCode: "QUALITY_HOLD",
      headlineAr: "الباب في حجز الجودة بانتظار اعتماد خطة المعالجة",
      detailAr:
        "صدر للباب قرار عدم مطابقة ولم تُعتمد إحالته لمحطة إعادة العمل بعد؛ اعتمد خطة إعادة العمل أولاً.",
    };
  }

  if (door.isRework && door.locationKind !== "quality_queue") {
    const targetName = door.locationStation
      ? STATION_NAME_AR[door.locationStation]
      : "محطة إعادة العمل";
    return {
      eligible: false,
      reasonCode: "IN_REWORK",
      headlineAr: `الباب قيد إعادة العمل في ${targetName} ولم يعد للفحص بعد`,
      detailAr: `يجب استكمال جميع عمليات خطة إعادة العمل عبر محطات الإنتاج حتى يعود الباب إلى طابور انتظار الجودة.`,
    };
  }

  if (door.locationKind !== "quality_queue") {
    const locAr =
      door.locationKind === "station" && door.locationStation
        ? `محطة ${STATION_NAME_AR[door.locationStation]}`
        : door.locationKind === "interstation_queue" && door.locationStation
          ? `طابور انتظار ${STATION_NAME_AR[door.locationStation]}`
          : "قائمة ما قبل الإنتاج";
    return {
      eligible: false,
      reasonCode: "IN_PRODUCTION",
      headlineAr: "هذا الباب لم يكمل التغليف بعد، ولا يمكن إجراء الفحص النهائي",
      detailAr: `الموقع التشغيلي الحالي للباب ${door.doorCode} هو «${locAr}». يجب إكمال المحطات الخمس بما فيها التغليف ودخول طابور الجودة قبل الفحص النهائي.`,
    };
  }

  if (!hasCompletedPackaging(door)) {
    return {
      eligible: false,
      reasonCode: "IN_PRODUCTION",
      headlineAr: "لا يوجد سجل اكتمال للتغليف قبل دخول الجودة",
      detailAr:
        "تشترط قواعد الجودة اكتمال محطة التغليف ضمن سجل العمليات قبل اعتماد الفحص النهائي.",
    };
  }

  const completedAttempts = doorInspections.filter(
    (i) => i.status === "PASSED" || i.status === "FAILED"
  );
  const failedPrior = completedAttempts
    .filter((i) => i.status === "FAILED")
    .sort((a, b) => b.attemptNumber - a.attemptNumber);

  const nextAttempt =
    doorInspections.reduce((max, i) => Math.max(max, i.attemptNumber), 0) + 1;

  if (failedPrior.length > 0) {
    return {
      eligible: true,
      mode: "REINSPECTION",
      attemptNumber: nextAttempt,
      activeInspectionCode: null,
      previousFailedInspectionCode: failedPrior[0]!.inspectionCode,
      headlineAr: `مؤهل لإعادة الفحص — المحاولة رقم ${nextAttempt}`,
      detailAr: `أكمل الباب دورة إعادة العمل بعد الفحص المرفوض ${failedPrior[0]!.inspectionCode} وعاد لبوابة الجودة.`,
    };
  }

  return {
    eligible: true,
    mode: "INITIAL",
    attemptNumber: 1,
    activeInspectionCode: null,
    previousFailedInspectionCode: null,
    headlineAr: "مؤهل لفحص الجودة النهائي (فحص أولي)",
    detailAr: `أكمل الباب جميع المحطات الخمس ودخل طابور الجودة وفق النسخة المعتمدة ${door.specVersion}.`,
  };
}

/**
 * Returns ONLY eligible doors currently in `quality_queue`, sorted strictly FIFO by `enteredLocationAt` (oldest first!).
 */
export function computeQualityQueue(
  doors: ProductionBoardDoorDto[],
  inspections: QualityInspectionDto[],
  nowMs: number
): QualityQueueEntry[] {
  const byDoor = new Map<string, QualityInspectionDto[]>();
  for (const insp of inspections) {
    const arr = byDoor.get(insp.doorCode) ?? [];
    arr.push(insp);
    byDoor.set(insp.doorCode, arr);
  }

  const queue: QualityQueueEntry[] = [];
  for (const door of doors) {
    if (door.delivered || door.locationKind !== "quality_queue") continue;
    const doorInsps = byDoor.get(door.doorCode) ?? [];
    const elig = evaluateDoorQualityEligibility(door, doorInsps);
    if (!elig.eligible) continue;

    const enteredMs = Date.parse(door.enteredLocationAt);
    const waitMs = Number.isFinite(enteredMs)
      ? Math.max(0, nowMs - enteredMs)
      : 0;

    const isReinspection =
      elig.mode === "REINSPECTION" ||
      (elig.mode === "RESUME_IN_PROGRESS" && elig.attemptNumber > 1);

    queue.push({
      door,
      enteredQueueAt: door.enteredLocationAt,
      waitMs,
      waitLabelAr: formatQualityWaitAr(waitMs),
      inspectionType: isReinspection ? "REINSPECTION" : "INITIAL",
      attemptNumber: elig.attemptNumber,
      activeInspectionCode: elig.activeInspectionCode,
      previousFailedInspectionCode: elig.previousFailedInspectionCode,
      priority: door.priority ?? "normal",
    });
  }

  // STRICT FIFO: Oldest queue entry timestamp first!
  return queue.sort(
    (a, b) => Date.parse(a.enteredQueueAt) - Date.parse(b.enteredQueueAt)
  );
}

/**
 * Builds the exact ordered future rework route from a target return station through Packaging + Reinspection (Section 22).
 */
export function buildReworkRouteSteps(
  targetStation: ProductionStationCode
): ReworkRouteStepCode[] {
  const idx = PRODUCTION_STATIONS_ORDER.indexOf(targetStation);
  const safeIdx = idx >= 0 ? idx : 0;
  return [...PRODUCTION_STATIONS_ORDER.slice(safeIdx), "QUALITY_CHECK"];
}

/**
 * Recommends a unified Rework Plan across 1..N defects (Sections 19, 21, 22).
 * Always picks the EARLIEST required return station in the 5-station sequence so no defect is ignored!
 */
export function computeRecommendedReworkPlan(
  defects: Array<
    Pick<
      QualityDefectDraftInput,
      "checkType" | "reasonCode" | "responsibleStation" | "returnStation"
    >
  >
): {
  suggestedTargetStation: ProductionStationCode;
  requiredOperations: ReworkRouteStepCode[];
  distinctResponsibleStations: ProductionStationCode[];
} {
  if (defects.length === 0) {
    return {
      suggestedTargetStation: "PACKAGING",
      requiredOperations: buildReworkRouteSteps("PACKAGING"),
      distinctResponsibleStations: [],
    };
  }

  let earliestIndex = PRODUCTION_STATIONS_ORDER.length - 1;
  const respSet = new Set<ProductionStationCode>();

  for (const d of defects) {
    respSet.add(d.responsibleStation);
    const idx = PRODUCTION_STATIONS_ORDER.indexOf(d.returnStation);
    if (idx >= 0 && idx < earliestIndex) {
      earliestIndex = idx;
    }
  }

  const suggestedTargetStation =
    PRODUCTION_STATIONS_ORDER[earliestIndex] ?? "PACKAGING";
  return {
    suggestedTargetStation,
    requiredOperations: buildReworkRouteSteps(suggestedTargetStation),
    distinctResponsibleStations: PRODUCTION_STATIONS_ORDER.filter((st) =>
      respSet.has(st)
    ),
  };
}

/**
 * Detects whether a manually chosen return station is LATER than any defect's required return station (Section 21).
 */
export function validateReworkTargetAgainstDefects(
  chosenTarget: ProductionStationCode,
  defects: Array<
    Pick<QualityDefectDraftInput, "checkType" | "reasonCode" | "returnStation">
  >
): {
  hasSkippedEarlierDefects: boolean;
  skippedDefects: Array<{
    checkType: QualityChecklistType;
    reasonLabelAr: string;
    requiredReturnStation: ProductionStationCode;
  }>;
  warningMessageAr: string | null;
} {
  const chosenIdx = PRODUCTION_STATIONS_ORDER.indexOf(chosenTarget);
  const skipped: Array<{
    checkType: QualityChecklistType;
    reasonLabelAr: string;
    requiredReturnStation: ProductionStationCode;
  }> = [];

  for (const d of defects) {
    const reqIdx = PRODUCTION_STATIONS_ORDER.indexOf(d.returnStation);
    if (reqIdx >= 0 && chosenIdx > reqIdx) {
      const defMeta = DEFECT_REASON_MAP[d.reasonCode];
      skipped.push({
        checkType: d.checkType,
        reasonLabelAr: defMeta?.labelAr ?? d.reasonCode,
        requiredReturnStation: d.returnStation,
      });
    }
  }

  if (skipped.length === 0) {
    return {
      hasSkippedEarlierDefects: false,
      skippedDefects: [],
      warningMessageAr: null,
    };
  }

  const names = skipped
    .map(
      (s) =>
        `«${s.reasonLabelAr}» (يتطلب العودة إلى ${STATION_NAME_AR[s.requiredReturnStation]})`
    )
    .join("، ");

  return {
    hasSkippedEarlierDefects: true,
    skippedDefects: skipped,
    warningMessageAr: `تنبيه هندسي: اختيار «${STATION_NAME_AR[chosenTarget]}» كمحطة عودة يتجاوز عيباً يتطلب محطة أقدم: ${names}. اختر المحطة الأقدم أو أكّد المبرر التشغيلي بوضوح.`,
  };
}

/**
 * Computes real-time top operational summary indicators strictly from live records (Section 28).
 * Never conflates failed inspection reports with total defects!
 */
export function computeOperationalSummary(
  doors: ProductionBoardDoorDto[],
  inspections: QualityInspectionDto[],
  nowMs: number
): QualityOperationalSummary {
  const todayRiyadh = getRiyadhDateKey(nowMs);
  const queue = computeQualityQueue(doors, inspections, nowMs);

  const inProgressCount = inspections.filter(
    (i) => i.status === "IN_PROGRESS"
  ).length;

  const completedToday = inspections.filter(
    (i) =>
      (i.status === "PASSED" || i.status === "FAILED") &&
      i.completedAt &&
      getRiyadhDateKey(Date.parse(i.completedAt)) === todayRiyadh
  );

  const passedTodayCount = completedToday.filter(
    (i) => i.status === "PASSED"
  ).length;
  const failedToday = completedToday.filter((i) => i.status === "FAILED");
  const failedReportsTodayCount = failedToday.length;
  const defectsRecordedTodayCount = failedToday.reduce(
    (sum, i) => sum + i.defects.length,
    0
  );

  const activeReworkDoorsCount = doors.filter(
    (d) =>
      !d.delivered &&
      d.isRework &&
      d.locationKind !== "ready" &&
      d.locationKind !== "quality_queue"
  ).length;

  const qualityHoldDoorsCount = doors.filter(
    (d) => !d.delivered && d.locationKind === "quality_hold"
  ).length;

  // Average queue wait before starting inspection across currently waiting doors + today's started inspections
  const waitSamplesMin: number[] = [];
  for (const q of queue) {
    waitSamplesMin.push(q.waitMs / 60_000);
  }
  for (const insp of inspections) {
    if (getRiyadhDateKey(Date.parse(insp.startedAt)) === todayRiyadh) {
      const delta = Date.parse(insp.startedAt) - Date.parse(insp.queueEnteredAt);
      if (Number.isFinite(delta) && delta >= 0) {
        waitSamplesMin.push(delta / 60_000);
      }
    }
  }

  const avgWaitMinutes =
    waitSamplesMin.length > 0
      ? Math.round(
          waitSamplesMin.reduce((s, v) => s + v, 0) / waitSamplesMin.length
        )
      : null;

  return {
    waitingInspectionCount: queue.length,
    inProgressCount,
    passedTodayCount,
    failedReportsTodayCount,
    defectsRecordedTodayCount,
    activeReworkDoorsCount,
    qualityHoldDoorsCount,
    avgWaitMinutes,
    periodLabelAr: "اليوم (توقيت الرياض)",
  };
}

export function getPeriodRangeMs(
  period: AnalyticsPeriodKey,
  nowMs: number,
  customFrom: string,
  customTo: string
): { startMs: number | null; endMs: number | null; weeksToPlot: number } {
  const curWeek = getRiyadhSundayWeekStart(nowMs);
  if (period === "this_week") {
    return {
      startMs: curWeek.weekStartMs,
      endMs: curWeek.weekEndMs,
      weeksToPlot: 4,
    };
  }
  if (period === "last_4_weeks") {
    return {
      startMs: curWeek.weekStartMs - 3 * 7 * 86_400_000,
      endMs: curWeek.weekEndMs,
      weeksToPlot: 4,
    };
  }
  if (period === "last_8_weeks") {
    return {
      startMs: curWeek.weekStartMs - 7 * 7 * 86_400_000,
      endMs: curWeek.weekEndMs,
      weeksToPlot: 8,
    };
  }
  if (period === "custom") {
    const startParsed = customFrom
      ? Date.parse(`${customFrom}T00:00:00+03:00`)
      : NaN;
    const endParsed = customTo
      ? Date.parse(`${customTo}T23:59:59+03:00`)
      : NaN;
    return {
      startMs: Number.isFinite(startParsed) ? startParsed : null,
      endMs: Number.isFinite(endParsed) ? endParsed : null,
      weeksToPlot: 8,
    };
  }
  return { startMs: null, endMs: null, weeksToPlot: 8 };
}

/**
 * Full Rework Analytics & Quality Intelligence Engine (Sections 29–35).
 * Every KPI, Pareto bar, cumulative curve, station breakdown, and weekly trend is derived live
 * from the exact filtered records — ZERO static hardcoded chart data!
 */
export function computeQualityAnalytics(params: {
  inspections: QualityInspectionDto[];
  defects: QualityDefectDto[];
  reworkPlans: QualityReworkPlanDto[];
  filters: QualityAnalyticsFilters;
  nowMs: number;
}): QualityAnalyticsSummary {
  const { inspections, defects, reworkPlans, filters, nowMs } = params;
  const { startMs, endMs, weeksToPlot } = getPeriodRangeMs(
    filters.period,
    nowMs,
    filters.customFrom,
    filters.customTo
  );

  // Filter inspections consistently across period, order, model, color, inspectionType, defectReason, responsibleStation
  const filteredInspections = inspections.filter((insp) => {
    // Only completed inspections count in quality analytics (never IN_PROGRESS or CANCELLED!)
    if (insp.status !== "PASSED" && insp.status !== "FAILED") return false;
    const eventMs = Date.parse(insp.completedAt ?? insp.startedAt);
    if (startMs !== null && eventMs < startMs) return false;
    if (endMs !== null && eventMs > endMs) return false;
    if (filters.orderCode !== "ALL" && insp.orderCode !== filters.orderCode)
      return false;
    if (filters.modelCode !== "ALL" && insp.modelCode !== filters.modelCode)
      return false;
    if (filters.colorCode !== "ALL" && insp.colorCode !== filters.colorCode)
      return false;
    if (
      filters.inspectionType !== "ALL" &&
      insp.inspectionType !== filters.inspectionType
    ) {
      return false;
    }

    // If defect-level filter is active, keep inspections that contain a matching defect
    if (filters.reasonCode !== "ALL") {
      if (!insp.defects.some((d) => d.reasonCode === filters.reasonCode)) {
        return false;
      }
    }
    if (filters.responsibleStation !== "ALL") {
      if (
        !insp.defects.some(
          (d) => d.responsibleStation === filters.responsibleStation
        )
      ) {
        return false;
      }
    }
    return true;
  });

  const inspectionCodeSet = new Set(
    filteredInspections.map((i) => i.inspectionCode)
  );

  // Filter defects matching filtered inspections + defect-level filters
  const filteredDefects = defects.filter((d) => {
    if (!inspectionCodeSet.has(d.inspectionCode)) return false;
    if (filters.reasonCode !== "ALL" && d.reasonCode !== filters.reasonCode)
      return false;
    if (
      filters.responsibleStation !== "ALL" &&
      d.responsibleStation !== filters.responsibleStation
    ) {
      return false;
    }
    return true;
  });

  // Filter rework plans matching filtered inspections
  const filteredReworkPlans = reworkPlans.filter((p) => {
    if (p.status === "CANCELLED") return false;
    return inspectionCodeSet.has(p.sourceInspectionCode);
  });

  const totalCompletedInspections = filteredInspections.length;
  const totalPassedInspections = filteredInspections.filter(
    (i) => i.status === "PASSED"
  ).length;
  const totalFailedInspections = filteredInspections.filter(
    (i) => i.status === "FAILED"
  ).length;

  // First Pass Yield (FPY): strictly unique units on Attempt #1!
  const firstAttemptByDoor = new Map<string, QualityInspectionDto>();
  for (const insp of filteredInspections) {
    if (insp.attemptNumber === 1 && !firstAttemptByDoor.has(insp.doorCode)) {
      firstAttemptByDoor.set(insp.doorCode, insp);
    }
  }
  const firstPassDenominator = firstAttemptByDoor.size;
  const firstPassNumerator = Array.from(firstAttemptByDoor.values()).filter(
    (i) => i.status === "PASSED"
  ).length;
  const firstPassYieldPct =
    firstPassDenominator > 0
      ? Number(((firstPassNumerator / firstPassDenominator) * 100).toFixed(1))
      : null;

  // Non-conformance rate: failed inspections ÷ total completed inspections × 100 (NEVER defect count in numerator!)
  const nonConformanceRatePct =
    totalCompletedInspections > 0
      ? Number(
          ((totalFailedInspections / totalCompletedInspections) * 100).toFixed(1)
        )
      : null;

  // Avg inspection queue wait time (startedAt - queueEnteredAt)
  const waitMins: number[] = [];
  for (const insp of filteredInspections) {
    const delta = Date.parse(insp.startedAt) - Date.parse(insp.queueEnteredAt);
    if (Number.isFinite(delta) && delta >= 0) {
      waitMins.push(delta / 60_000);
    }
  }
  const avgInspectionWaitMinutes =
    waitMins.length > 0
      ? Math.round(waitMins.reduce((s, v) => s + v, 0) / waitMins.length)
      : null;

  // 1. PARETO CHART (Section 30): counts DEFECT RECORDS sorted descending, cumulative % ending at 100%
  const reasonGroups = new Map<
    string,
    {
      reasonCode: string;
      labelAr: string;
      checkType: QualityChecklistType;
      count: number;
      stations: Set<ProductionStationCode>;
      defectCodes: string[];
      doorCodes: Set<string>;
    }
  >();

  for (const def of filteredDefects) {
    const entry = reasonGroups.get(def.reasonCode) ?? {
      reasonCode: def.reasonCode,
      labelAr:
        DEFECT_REASON_MAP[def.reasonCode]?.labelAr ?? def.reasonDescriptionAr,
      checkType: def.checkType,
      count: 0,
      stations: new Set<ProductionStationCode>(),
      defectCodes: [],
      doorCodes: new Set<string>(),
    };
    entry.count += 1;
    entry.stations.add(def.responsibleStation);
    entry.defectCodes.push(def.defectCode);
    entry.doorCodes.add(def.doorCode);
    reasonGroups.set(def.reasonCode, entry);
  }

  const sortedReasons = Array.from(reasonGroups.values()).sort(
    (a, b) => b.count - a.count || a.reasonCode.localeCompare(b.reasonCode)
  );
  const totalDefects = filteredDefects.length;
  let runningCount = 0;

  const pareto: ParetoBarItem[] = sortedReasons.map((g, idx) => {
    runningCount += g.count;
    const sharePct =
      totalDefects > 0
        ? Number(((g.count / totalDefects) * 100).toFixed(1))
        : 0;
    const cumulativePct =
      totalDefects > 0
        ? idx === sortedReasons.length - 1
          ? 100
          : Number(((runningCount / totalDefects) * 100).toFixed(1))
        : 0;

    return {
      reasonCode: g.reasonCode,
      labelAr: g.labelAr,
      checkType: g.checkType,
      count: g.count,
      sharePct,
      cumulativePct,
      linkedStations: PRODUCTION_STATIONS_ORDER.filter((st) =>
        g.stations.has(st)
      ),
      defectCodes: g.defectCodes,
      doorCodes: Array.from(g.doorCodes),
    };
  });

  // 2. STATION DISTRIBUTION (Section 31): Strictly distinguishes Responsible Station vs Rework Start Station!
  const stationStats: StationQualityStat[] = PRODUCTION_STATIONS_ORDER.map(
    (stCode) => {
      const attributed = filteredDefects.filter(
        (d) => d.responsibleStation === stCode
      );
      const reworkStarts = filteredReworkPlans.filter(
        (p) => p.targetStation === stCode
      );

      const reasonCounts = new Map<
        string,
        { reasonCode: string; labelAr: string; count: number }
      >();
      const doorSet = new Set<string>();
      for (const d of attributed) {
        doorSet.add(d.doorCode);
        const cur = reasonCounts.get(d.reasonCode) ?? {
          reasonCode: d.reasonCode,
          labelAr:
            DEFECT_REASON_MAP[d.reasonCode]?.labelAr ?? d.reasonDescriptionAr,
          count: 0,
        };
        cur.count += 1;
        reasonCounts.set(d.reasonCode, cur);
      }
      for (const p of reworkStarts) {
        doorSet.add(p.doorCode);
      }

      return {
        stationCode: stCode,
        stationNameAr: STATION_NAME_AR[stCode],
        attributedDefectsCount: attributed.length,
        reworkStartsCount: reworkStarts.length,
        topReasons: Array.from(reasonCounts.values()).sort(
          (a, b) => b.count - a.count
        ),
        affectedDoorCodes: Array.from(doorSet),
        reworkPlanCodes: reworkStarts.map((p) => p.reworkPlanCode),
      };
    }
  );

  // 3. WEEKLY QUALITY TREND (Section 32): Sunday-Saturday weeks in Asia/Riyadh
  const curWeek = getRiyadhSundayWeekStart(nowMs);
  const weekBuckets: WeeklyQualityPoint[] = [];
  const bucketMap = new Map<string, WeeklyQualityPoint>();

  for (let i = weeksToPlot - 1; i >= 0; i -= 1) {
    const bucketInfo = getRiyadhSundayWeekStart(
      curWeek.weekStartMs - i * 7 * 86_400_000 + 12 * 3_600_000
    );
    const point: WeeklyQualityPoint = {
      weekKey: bucketInfo.weekKey,
      weekLabelAr: bucketInfo.weekLabelAr,
      startDateIso: new Date(bucketInfo.weekStartMs).toISOString(),
      endDateIso: new Date(bucketInfo.weekEndMs).toISOString(),
      totalCompleted: 0,
      passedCount: 0,
      failedCount: 0,
      nonConformanceRatePct: null,
    };
    weekBuckets.push(point);
    bucketMap.set(bucketInfo.weekKey, point);
  }

  for (const insp of filteredInspections) {
    const evMs = Date.parse(insp.completedAt ?? insp.startedAt);
    const info = getRiyadhSundayWeekStart(evMs);
    const bucket = bucketMap.get(info.weekKey);
    if (!bucket) continue;
    bucket.totalCompleted += 1;
    if (insp.status === "PASSED") bucket.passedCount += 1;
    if (insp.status === "FAILED") bucket.failedCount += 1;
  }

  for (const b of weekBuckets) {
    b.nonConformanceRatePct =
      b.totalCompleted > 0
        ? Number(((b.failedCount / b.totalCompleted) * 100).toFixed(1))
        : null;
  }

  return {
    totalFilteredInspections: filteredInspections.length,
    totalCompletedInspections,
    totalPassedInspections,
    totalFailedInspections,
    totalFilteredDefects: totalDefects,
    firstPassYieldPct,
    firstPassNumerator,
    firstPassDenominator,
    nonConformanceRatePct,
    reworkCyclesCount: filteredReworkPlans.length,
    avgInspectionWaitMinutes,
    topDefectReason: pareto[0] ?? null,
    pareto,
    stationStats,
    weeklyTrend: weekBuckets,
    filteredInspections,
    filteredDefects,
    filteredReworkPlans,
  };
}

/**
 * Builds canonical Screen 12 JSON Export Payload (Section 41).
 * Explicitly documents photo metadata limits (never pretends local browser previews were uploaded!).
 */
export function buildQualityExportPayload(params: {
  exportedAt: string;
  doors: ProductionBoardDoorDto[];
  inspections: QualityInspectionDto[];
  defects: QualityDefectDto[];
  reworkPlans: QualityReworkPlanDto[];
  events: QualityAuditEventDto[];
}) {
  const checklistResults = params.inspections.flatMap((insp) =>
    insp.checklist.map((item) => ({
      ...item,
      inspectionCode: insp.inspectionCode,
      doorCode: insp.doorCode,
    }))
  );

  return {
    schemaVersion: QUALITY_SCHEMA_VERSION,
    exportedAt: params.exportedAt,
    photoTransferNoticeAr:
      "ملاحظة مرفقات الصور: يتضمن ملف JSON البيانات الوصفية للصور فقط (الاسم والنوع والحجم ووقت الالتقاط) ولا يتضمن ملفات الصور الثنائية المخزنة مؤقتاً في جلسة المتصفح.",
    inspections: params.inspections,
    checklistResults,
    defects: params.defects,
    reworkPlans: params.reworkPlans,
    qualityEvents: params.events,
    updatedDoorUnits: params.doors,
  };
}

/**
 * Validates imported Quality & Production JSON strictly before DB writes (Section 41).
 */
export function validateQualityImportJson(rawJson: string):
  | {
      ok: true;
      doorsToImport: ProductionBoardDoorDto[];
      inspectionsToImport: QualityInspectionDto[];
    }
  | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      errorAr:
        "تعذر قراءة ملف JSON — تأكد من صحة الصيغة ولم يتم تعديل بيانات الجودة الحالية.",
    };
  }

  if (!parsed || typeof parsed !== "object") {
    return {
      ok: false,
      errorAr: "ملف الاستيراد يجب أن يكون كائن JSON صالحاً.",
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (
    obj.schemaVersion !== undefined &&
    typeof obj.schemaVersion !== "string"
  ) {
    return { ok: false, errorAr: "إصدار مخطط البيانات (schemaVersion) غير صالح." };
  }

  const rawDoors = Array.isArray(obj.updatedDoorUnits)
    ? obj.updatedDoorUnits
    : Array.isArray(obj.doors)
      ? obj.doors
      : Array.isArray(obj.doorUnits)
        ? obj.doorUnits
        : [];

  const rawInspections = Array.isArray(obj.inspections) ? obj.inspections : [];

  if (rawDoors.length === 0 && rawInspections.length === 0) {
    return {
      ok: false,
      errorAr:
        "لا يحتوي الملف على وحدات أبواب (updatedDoorUnits / doors) أو سجلات فحص (inspections).",
    };
  }

  const validModels = new Set<DoorModelCode>(["FLAT", "LINE-H", "GLASS-S"]);
  const validColors = new Set<DoorColorCode>([
    "snow_white",
    "light_oak",
    "natural_teak",
    "charcoal_gray",
    "dark_walnut",
  ]);
  const validStations = new Set<ProductionStationCode>(
    PRODUCTION_STATIONS_ORDER
  );
  const validLocations = new Set([
    "station",
    "interstation_queue",
    "quality_queue",
    "quality_hold",
    "ready",
    "preproduction_queue",
  ]);

  const seenDoorCodes = new Set<string>();
  const doorsToImport: ProductionBoardDoorDto[] = [];
  const nowIso = new Date().toISOString();

  for (const item of rawDoors) {
    if (!item || typeof item !== "object") {
      return { ok: false, errorAr: "وحدة باب غير صالحة داخل الملف المستورد." };
    }
    const d = item as Record<string, unknown>;
    const doorCode =
      typeof d.doorCode === "string"
        ? d.doorCode.trim().toUpperCase()
        : typeof d.doorId === "string"
          ? d.doorId.trim().toUpperCase()
          : "";

    if (!/^DR-\d{6}$/.test(doorCode)) {
      return {
        ok: false,
        errorAr: `معرف الباب «${doorCode || "فارغ"}» غير مطابق لصيغة سنديان (DR-XXXXXX).`,
      };
    }
    if (seenDoorCodes.has(doorCode)) {
      return {
        ok: false,
        errorAr: `تعارض معرفات داخل الملف المستورد: الباب ${doorCode} مكرر.`,
      };
    }
    seenDoorCodes.add(doorCode);

    const orderCode =
      typeof d.orderCode === "string" && d.orderCode.trim()
        ? d.orderCode.trim().toUpperCase()
        : "";
    if (!orderCode) {
      return {
        ok: false,
        errorAr: `الباب ${doorCode} غير مرتبط برقم طلب تجاري (orderCode).`,
      };
    }

    const locKind =
      typeof d.locationKind === "string" && validLocations.has(d.locationKind)
        ? (d.locationKind as ProductionBoardDoorDto["locationKind"])
        : "quality_queue";

    const locStation =
      typeof d.locationStation === "string" &&
      validStations.has(d.locationStation as ProductionStationCode)
        ? (d.locationStation as ProductionStationCode)
        : null;

    if (
      (locKind === "station" || locKind === "interstation_queue") &&
      !locStation
    ) {
      return {
        ok: false,
        errorAr: `الباب ${doorCode} يحدد موقعاً بمحطة/طابور دون تحديد محطة صالحة من المحطات الخمس.`,
      };
    }

    const modelCode: DoorModelCode =
      typeof d.modelCode === "string" &&
      validModels.has(d.modelCode as DoorModelCode)
        ? (d.modelCode as DoorModelCode)
        : "FLAT";
    const colorCode: DoorColorCode =
      typeof d.colorCode === "string" &&
      validColors.has(d.colorCode as DoorColorCode)
        ? (d.colorCode as DoorColorCode)
        : "light_oak";

    doorsToImport.push({
      id: `imp-${doorCode}`,
      doorCode,
      orderCode,
      lineId: typeof d.lineId === "string" ? d.lineId : "LN-01",
      customerName:
        typeof d.customerName === "string" && d.customerName.trim()
          ? d.customerName.trim()
          : "عميل مستورد",
      distributorName:
        typeof d.distributorName === "string" ? d.distributorName : null,
      salesRepName: typeof d.salesRepName === "string" ? d.salesRepName : null,
      plannedDeliveryAt:
        typeof d.plannedDeliveryAt === "string" ? d.plannedDeliveryAt : null,
      modelCode,
      colorCode,
      colorNameAr:
        typeof d.colorNameAr === "string" && d.colorNameAr.trim()
          ? d.colorNameAr
          : COLOR_SWATCH_META[colorCode].nameAr,
      widthMm:
        typeof d.widthMm === "number" && d.widthMm >= 600 ? d.widthMm : 900,
      heightMm:
        typeof d.heightMm === "number" && d.heightMm >= 1800 ? d.heightMm : 2100,
      wallThicknessMm:
        typeof d.wallThicknessMm === "number" && d.wallThicknessMm >= 90
          ? d.wallThicknessMm
          : 150,
      openingDirectionCode:
        d.openingDirectionCode === "right_pull" ||
        d.openingDirectionCode === "left_push" ||
        d.openingDirectionCode === "left_pull"
          ? d.openingDirectionCode
          : "right_push",
      openingDirectionAr:
        typeof d.openingDirectionAr === "string"
          ? d.openingDirectionAr
          : "يمين دفع",
      frameSpecAr: typeof d.frameSpecAr === "string" ? d.frameSpecAr : null,
      lockSpecAr: typeof d.lockSpecAr === "string" ? d.lockSpecAr : null,
      roomLocationAr:
        typeof d.roomLocationAr === "string" ? d.roomLocationAr : null,
      importantNoteAr:
        typeof d.importantNoteAr === "string" ? d.importantNoteAr : null,
      priority:
        d.priority === "urgent" || d.priority === "high"
          ? d.priority
          : "normal",
      specVersion:
        typeof d.specVersion === "string" && d.specVersion.trim()
          ? d.specVersion.trim()
          : "SPEC-V1",
      locationKind: locKind,
      locationStation: locStation,
      enteredLocationAt:
        typeof d.enteredLocationAt === "string" ? d.enteredLocationAt : nowIso,
      lastProgressAt:
        typeof d.lastProgressAt === "string" ? d.lastProgressAt : nowIso,
      isStopped: Boolean(d.isStopped),
      isRework: Boolean(d.isRework),
      qualityStatus:
        d.qualityStatus === "PASSED" || d.qualityStatus === "FAILED_REWORK"
          ? d.qualityStatus
          : "PENDING",
      delivered: Boolean(d.delivered),
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      // Honest: NEVER fabricate shop-floor events if not present in the imported file!
      events: Array.isArray(d.events)
        ? (d.events as ProductionBoardDoorDto["events"])
        : [],
      qualityRecords: Array.isArray(d.qualityRecords)
        ? (d.qualityRecords as ProductionBoardDoorDto["qualityRecords"])
        : [],
      source: "IMPORTED_JSON",
    });
  }

  const inspectionsToImport: QualityInspectionDto[] = [];
  const seenInsp = new Set<string>();
  for (const raw of rawInspections) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const code =
      typeof r.inspectionCode === "string" ? r.inspectionCode.trim() : "";
    const doorCode =
      typeof r.doorCode === "string" ? r.doorCode.trim().toUpperCase() : "";
    if (!code || !/^DR-\d{6}$/.test(doorCode)) {
      return {
        ok: false,
        errorAr: "سجل فحص جودة مستورد يفتقد معرف الفحص أو معرف الباب الصالح.",
      };
    }
    if (seenInsp.has(code)) {
      return {
        ok: false,
        errorAr: `تعارض معرفات فحص مكرر داخل الملف المستورد: ${code}.`,
      };
    }
    seenInsp.add(code);
    inspectionsToImport.push(r as unknown as QualityInspectionDto);
  }

  return { ok: true, doorsToImport, inspectionsToImport };
}

/**
 * Generates an Arabic UTF-8 BOM CSV analytics summary for Excel/BI export (Section 41).
 */
export function buildQualityAnalyticsCsv(
  summary: QualityAnalyticsSummary
): string {
  const lines: string[] = [
    "القسم,البند,القيمة,النسبة / التراكمي,تفاصيل إضافية",
    `المؤشرات العامة,إجمالي الفحوص المكتملة,${summary.totalCompletedInspections},100%,مطابق: ${summary.totalPassedInspections} | غير مطابق: ${summary.totalFailedInspections}`,
    `المؤشرات العامة,معدل القبول من أول فحص (FPY),${summary.firstPassYieldPct !== null ? `${summary.firstPassYieldPct}%` : "لا توجد بيانات"},${summary.firstPassNumerator}/${summary.firstPassDenominator},وحدات المحاولة الأولى`,
    `المؤشرات العامة,نسبة عدم المطابقة,${summary.nonConformanceRatePct !== null ? `${summary.nonConformanceRatePct}%` : "لا توجد بيانات"},${summary.totalFailedInspections}/${summary.totalCompletedInspections},تقارير الفحص المرفوضة ÷ إجمالي المكتملة`,
    `المؤشرات العامة,إجمالي العيوب المسجلة,${summary.totalFilteredDefects},—,قد يتضمن الفحص الواحد أكثر من عيب`,
    `المؤشرات العامة,دورات إعادة العمل,${summary.reworkCyclesCount},—,خطط إعادة العمل في النطاق`,
  ];

  for (const p of summary.pareto) {
    lines.push(
      `باريتو أسباب الرفض,"${p.labelAr.replace(/"/g, '""')}",${p.count},${p.sharePct}% (تراكمي ${p.cumulativePct}%),"المحطات: ${p.linkedStations.map((s) => STATION_NAME_AR[s]).join(" / ")}"`
    );
  }

  for (const st of summary.stationStats) {
    lines.push(
      `توزيع المحطات,"${st.stationNameAr}",${st.attributedDefectsCount} عيب منسوب,${st.reworkStartsCount} بدء إعادة عمل,"الأبواب: ${st.affectedDoorCodes.slice(0, 6).join(" ")}"`
    );
  }

  for (const w of summary.weeklyTrend) {
    lines.push(
      `الاتجاه الأسبوعي,"${w.weekLabelAr}",${w.failedCount} غير مطابق من ${w.totalCompleted},${w.nonConformanceRatePct !== null ? `${w.nonConformanceRatePct}%` : "لا توجد بيانات كافية"},مطابق: ${w.passedCount}`
    );
  }

  return `\uFEFF${lines.join("\n")}`;
}
