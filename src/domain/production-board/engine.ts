import {
  COLOR_SWATCH_META,
  INTERSTATION_QUEUE_TARGETS,
  MODEL_DURATION_BONUS_MIN,
  PRODUCTION_STATIONS_ORDER,
  QUEUE_TARGET_LABEL_AR,
} from "./config";
import type {
  DoorColorCode,
  DoorFlagsEvaluation,
  DoorModelCode,
  DoorTimersEvaluation,
  EnrichedProductionDoor,
  ProductionAlertItem,
  ProductionBoardConfigDto,
  ProductionBoardDoorDto,
  ProductionBoardFilterState,
  ProductionOverviewSummary,
  ProductionStationCode,
  QueueMetricsSummary,
  StationMetricsSummary,
} from "./types";

/**
 * Formats a duration in ms cleanly as HH:MM:SS or "Xd HH:MM" when >= 24h.
 */
export function formatLiveDuration(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days >= 1) {
    return `${days}d ${pad(hours)}:${pad(mins)}`;
  }
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

export function formatShortMinutesAr(ms: number): string {
  const totalMins = Math.max(0, Math.round(ms / 60_000));
  if (totalMins < 60) return `${totalMins} د`;
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours < 24) return mins > 0 ? `${hours} س ${mins} د` : `${hours} س`;
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH > 0 ? `${days} ي ${remH} س` : `${days} ي`;
}

export function formatRiyadhClock(nowMs: number): {
  timeAr: string;
  dateAr: string;
} {
  const d = new Date(nowMs);
  return {
    timeAr: new Intl.DateTimeFormat("ar-SA", {
      timeZone: "Asia/Riyadh",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(d),
    dateAr: new Intl.DateTimeFormat("ar-SA", {
      timeZone: "Asia/Riyadh",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(d),
  };
}

export function computeExpectedDurationMs(
  stationCode: ProductionStationCode,
  modelCode: DoorModelCode,
  isRework: boolean,
  config: ProductionBoardConfigDto
): number {
  const baseMin = config.stations[stationCode]?.referenceMinutes ?? 15;
  const modelBonus = MODEL_DURATION_BONUS_MIN[modelCode] ?? 0;
  const reworkMult = isRework ? 1.2 : 1;
  return Math.round((baseMin + modelBonus) * reworkMult * 60_000);
}

/**
 * SINGLE SOURCE OF TRUTH FOR ALL DOOR TIMERS (Section 9 & 29).
 * Strictly derived from real ISO timestamps against `nowMs` — accurate even after tab sleep!
 * - Station Residence Time continues ticking during stops.
 * - Active Processing Time FREEZES when stopped (`isStopped === true`).
 * - Queue Wait Time is NEVER compared against next station's reference processing duration!
 */
export function computeDoorTimers(
  door: ProductionBoardDoorDto,
  nowMs: number,
  config: ProductionBoardConfigDto
): DoorTimersEvaluation {
  const enteredMs = Date.parse(door.enteredLocationAt);
  const lastProgressMs = Date.parse(door.lastProgressAt);

  const residenceMs = Number.isFinite(enteredMs)
    ? Math.max(0, nowMs - enteredMs)
    : 0;
  const staleDurationMs = Number.isFinite(lastProgressMs)
    ? Math.max(0, nowMs - lastProgressMs)
    : 0;

  const waitDurationMs =
    door.locationKind === "interstation_queue" ||
    door.locationKind === "quality_queue" ||
    door.locationKind === "quality_hold" ||
    door.locationKind === "preproduction_queue"
      ? residenceMs
      : 0;

  let stopDurationMs = 0;
  if (door.isStopped && door.activeStop) {
    const stopStart = Date.parse(door.activeStop.startedAt);
    const stopEnd = door.activeStop.endedAt
      ? Date.parse(door.activeStop.endedAt)
      : nowMs;
    if (Number.isFinite(stopStart) && Number.isFinite(stopEnd)) {
      stopDurationMs = Math.max(0, stopEnd - stopStart);
    }
  }

  let activeProcessingMs = 0;
  let expectedDurationMs = 0;

  if (door.locationKind === "station" && door.locationStation) {
    const op = door.currentOperation;
    expectedDurationMs =
      op?.expectedDurationMs ??
      computeExpectedDurationMs(
        door.locationStation,
        door.modelCode,
        door.isRework,
        config
      );

    if (op) {
      const baseAccum = Math.max(0, op.accumulatedActiveMs || 0);
      // CRITICAL INVARIANT: Stopped operations DO NOT accumulate active processing time!
      if (op.state === "RUNNING" && !door.isStopped && op.activeStartedAt) {
        const segStart = Date.parse(op.activeStartedAt);
        const liveDelta = Number.isFinite(segStart)
          ? Math.max(0, nowMs - segStart)
          : 0;
        activeProcessingMs = baseAccum + liveDelta;
      } else {
        activeProcessingMs = baseAccum;
      }
    }
  }

  let progressPct = 0;
  let displayBarPct = 0;
  let timeBand: DoorTimersEvaluation["timeBand"] = "idle";
  let overrunMinutes = 0;

  if (door.locationKind === "station" && expectedDurationMs > 0 && door.currentOperation) {
    progressPct = Math.round((activeProcessingMs / expectedDurationMs) * 100);
    // Bar NEVER exceeds 100% visually to avoid breaking card layout
    displayBarPct = Math.min(100, Math.max(0, progressPct));
    if (progressPct > 100) {
      timeBand = "overrun";
      overrunMinutes = Math.max(
        1,
        Math.ceil((activeProcessingMs - expectedDurationMs) / 60_000)
      );
    } else if (progressPct >= 80) {
      timeBand = "warning";
    } else {
      timeBand = "normal";
    }
  }

  return {
    residenceMs,
    activeProcessingMs,
    expectedDurationMs,
    progressPct,
    displayBarPct,
    timeBand,
    overrunMinutes,
    waitDurationMs,
    stopDurationMs,
    staleDurationMs,
  };
}

/**
 * STRICT INDEPENDENT EXCEPTION EVALUATION (Sections 11, 12, 13).
 * - `isLate` depends ONLY on plannedDeliveryAt vs nowMs on undelivered non-ready doors!
 *   NEVER conflated with station processing overrun!
 * - `isStale` depends ONLY on lastProgressAt vs staleThresholdHours on active non-ready doors!
 *   Can coexist with `isLate`!
 */
export function computeDoorFlags(
  door: ProductionBoardDoorDto,
  timers: DoorTimersEvaluation,
  nowMs: number,
  config: ProductionBoardConfigDto
): DoorFlagsEvaluation {
  const isTerminalForProgress =
    door.locationKind === "ready" ||
    door.locationKind === "delivered" ||
    door.delivered;

  // 1. Late Rule (plannedDeliveryAt strictly required — never fabricated!)
  let isLate = false;
  let lateHours = 0;
  let lateExplanationAr: string | null = null;
  if (!isTerminalForProgress && door.plannedDeliveryAt) {
    const dueMs = Date.parse(door.plannedDeliveryAt);
    if (Number.isFinite(dueMs) && nowMs > dueMs) {
      isLate = true;
      lateHours = Math.max(1, Math.round((nowMs - dueMs) / 3_600_000));
      lateExplanationAr = `تجاوز الموعد المخطط لتسليم الطلب بمقدار ${
        lateHours >= 24
          ? `${Math.floor(lateHours / 24)} يوم و${lateHours % 24} ساعة`
          : `${lateHours} ساعة`
      } ولم تتحقق الجاهزية بعد.`;
    }
  }

  // 2. Stale Rule (independent from Late; never applies to Ready/Delivered)
  const thresholdHours = Math.max(1, config.staleThresholdHours || 48);
  const staleHours = Math.floor(timers.staleDurationMs / 3_600_000);
  const isStale = !isTerminalForProgress && staleHours >= thresholdHours;
  const staleExplanationAr = isStale
    ? `مضى ${staleHours} ساعة منذ آخر تقدم تشغيلي مؤثر (العتبة المرجعية ${thresholdHours} ساعة).`
    : null;

  const isTimeOverrun = timers.timeBand === "overrun";
  const hasProblem =
    isLate ||
    isStale ||
    door.isStopped ||
    door.isRework ||
    door.locationKind === "quality_hold" ||
    door.qualityStatus === "FAILED_REWORK" ||
    isTimeOverrun;

  let operationalStatusLabelAr = "في محطة";
  if (door.locationKind === "delivered" || door.delivered)
    operationalStatusLabelAr = "تم التسليم";
  else if (door.locationKind === "ready") operationalStatusLabelAr = "جاهز";
  else if (door.locationKind === "quality_hold")
    operationalStatusLabelAr = "حجز جودة — بانتظار قرار المعالجة";
  else if (door.locationKind === "quality_queue")
    operationalStatusLabelAr = "بانتظار فحص الجودة";
  else if (door.locationKind === "interstation_queue")
    operationalStatusLabelAr = door.locationStation
      ? QUEUE_TARGET_LABEL_AR[door.locationStation]
      : "منتظر";
  else if (door.locationKind === "preproduction_queue")
    operationalStatusLabelAr = "بانتظار بدء الإنتاج";
  else if (door.isStopped) operationalStatusLabelAr = "متوقف";
  else if (door.isRework) operationalStatusLabelAr = "إعادة عمل";
  else operationalStatusLabelAr = "قيد التشغيل";

  return {
    isLate,
    lateHours,
    lateExplanationAr,
    isStale,
    staleHours,
    staleExplanationAr,
    isStopped: door.isStopped,
    isRework: door.isRework,
    isTimeOverrun,
    hasProblem,
    operationalStatusLabelAr,
  };
}

export function enrichProductionDoors(
  doors: ProductionBoardDoorDto[],
  nowMs: number,
  config: ProductionBoardConfigDto
): EnrichedProductionDoor[] {
  // STRICT: Exclude already-delivered doors from active production board scope!
  // Also enforce unique doorCode guard so a door can NEVER appear twice!
  const seen = new Set<string>();
  const enriched: EnrichedProductionDoor[] = [];

  for (const door of doors) {
    if (door.delivered) continue;
    if (seen.has(door.doorCode)) continue;
    seen.add(door.doorCode);

    const timers = computeDoorTimers(door, nowMs, config);
    const flags = computeDoorFlags(door, timers, nowMs, config);
    enriched.push({ door, timers, flags });
  }

  return enriched;
}

export function filterProductionDoors(
  enrichedDoors: EnrichedProductionDoor[],
  filters: ProductionBoardFilterState
): EnrichedProductionDoor[] {
  const q = filters.searchQuery.trim().toLowerCase();

  return enrichedDoors.filter(({ door, flags }) => {
    if (filters.orderCode !== "ALL" && door.orderCode !== filters.orderCode) {
      return false;
    }
    if (filters.modelCode !== "ALL" && door.modelCode !== filters.modelCode) {
      return false;
    }
    if (filters.colorCode !== "ALL" && door.colorCode !== filters.colorCode) {
      return false;
    }
    if (filters.problemsOnly && !flags.hasProblem) {
      return false;
    }
    if (q) {
      const hay =
        `${door.doorCode} ${door.orderCode} ${door.modelCode} ${door.colorNameAr} ${door.customerName} ${door.lineId}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Computes per-station operational metrics + data-driven Bottleneck score (Sections 14 & 16).
 * Strictly aggregates ONLY completed operation events for average duration (never ongoing ops or residence time!).
 */
export function computeAllStationMetrics(
  allDoors: EnrichedProductionDoor[],
  config: ProductionBoardConfigDto
): StationMetricsSummary[] {
  return PRODUCTION_STATIONS_ORDER.map((stationCode) => {
    const stCfg = config.stations[stationCode];
    const present = allDoors.filter(
      (e) =>
        e.door.locationKind === "station" &&
        e.door.locationStation === stationCode
    );
    const queuedBefore = allDoors.filter(
      (e) =>
        e.door.locationKind === "interstation_queue" &&
        e.door.locationStation === stationCode
    );

    const runningCount = present.filter(
      (e) => !e.door.isStopped && e.door.currentOperation?.state === "RUNNING"
    ).length;
    const stoppedCount = present.filter((e) => e.door.isStopped).length;
    const reworkCount = present.filter((e) => e.door.isRework).length;
    const overrunCount = present.filter((e) => e.flags.isTimeOverrun).length;

    // Average duration STRICTLY from completed operation events across ALL doors for this station!
    const completedSamples: number[] = [];
    for (const item of allDoors) {
      for (const ev of item.door.events) {
        if (
          ev.type === "OPERATION_COMPLETED" &&
          ev.stationCode === stationCode &&
          typeof ev.actualMinutes === "number" &&
          ev.actualMinutes > 0
        ) {
          completedSamples.push(ev.actualMinutes);
        }
      }
    }

    const avgCompletedMinutes =
      completedSamples.length >= 2
        ? Number(
            (
              completedSamples.reduce((s, n) => s + n, 0) /
              completedSamples.length
            ).toFixed(1)
          )
        : null;

    const variancePct =
      avgCompletedMinutes !== null && stCfg.referenceMinutes > 0
        ? Math.round(
            ((avgCompletedMinutes - stCfg.referenceMinutes) /
              stCfg.referenceMinutes) *
              100
          )
        : null;

    const oldestQueueWaitMs = queuedBefore.reduce(
      (max, e) => Math.max(max, e.timers.waitDurationMs),
      0
    );

    // Multi-factor Bottleneck Pressure Formula (NOT naive max-door count!):
    // Combines queue accumulation + active load vs capacity + stopped penalties + avg duration overrun + long wait.
    const cap = Math.max(1, stCfg.referenceCapacity);
    const loadRatio =
      (queuedBefore.length * 1.15 + present.length * 0.6 + stoppedCount * 0.9) /
      cap;
    const waitFactor = oldestQueueWaitMs >= 4 * 3_600_000 ? 0.35 : oldestQueueWaitMs >= 2 * 3_600_000 ? 0.15 : 0;
    const overrunFactor = variancePct !== null && variancePct >= 15 ? 0.25 : overrunCount > 0 ? 0.15 : 0;
    const pressureScore = Number((loadRatio + waitFactor + overrunFactor).toFixed(2));

    let pressureLevel: StationMetricsSummary["pressureLevel"] = "normal";
    let bottleneckReasonAr: string | null = null;
    if (pressureScore >= 1.25 && (queuedBefore.length >= 2 || stoppedCount >= 1 || overrunCount >= 1)) {
      pressureLevel = "bottleneck";
      bottleneckReasonAr = `تراكم الأعمال المنتظرة (${queuedBefore.length} باب) مع ${present.length} في المحطة يتجاوز القدرة المرجعية للمحاكاة (${cap} وحدة)${
        variancePct && variancePct > 0 ? ` بمتوسط +${variancePct}% عن المرجعي` : ""
      }.`;
    } else if (pressureScore >= 0.85) {
      pressureLevel = "elevated";
      bottleneckReasonAr = `ضغط تشغيلي مرتفع نسبياً (${queuedBefore.length} منتظر · ${present.length} بالمحطة مقابل قدرة مرجعية ${cap}).`;
    }

    return {
      stationCode,
      config: stCfg,
      presentCount: present.length,
      runningCount,
      stoppedCount,
      reworkCount,
      overrunCount,
      completedSampleCount: completedSamples.length,
      avgCompletedMinutes,
      variancePct,
      queuedBeforeCount: queuedBefore.length,
      oldestQueueWaitMs,
      pressureScore,
      pressureLevel,
      bottleneckReasonAr,
    };
  });
}

export function computeInterstationQueueMetrics(
  allDoors: EnrichedProductionDoor[],
  config: ProductionBoardConfigDto
): QueueMetricsSummary[] {
  return INTERSTATION_QUEUE_TARGETS.map((target) => {
    const items = allDoors
      .filter(
        (e) =>
          e.door.locationKind === "interstation_queue" &&
          e.door.locationStation === target
      )
      .sort(
        (a, b) =>
          Date.parse(a.door.enteredLocationAt) -
          Date.parse(b.door.enteredLocationAt)
      );

    const oldestWaitMs = items[0]?.timers.waitDurationMs ?? 0;
    const avgWaitMs =
      items.length > 0
        ? Math.round(
            items.reduce((s, e) => s + e.timers.waitDurationMs, 0) /
              items.length
          )
        : null;
    const staleCount = items.filter((e) => e.flags.isStale).length;
    const lateCount = items.filter((e) => e.flags.isLate).length;
    const cap = config.stations[target]?.referenceCapacity ?? 4;

    return {
      targetStationCode: target,
      titleAr: QUEUE_TARGET_LABEL_AR[target],
      count: items.length,
      oldestWaitMs,
      avgWaitMs,
      staleCount,
      lateCount,
      isHighPressure: items.length >= cap || staleCount > 0,
    };
  });
}

/**
 * SINGLE SOURCE OF TRUTH OVERVIEW COUNTERS (Section 5).
 * Strictly distinguishes mutually exclusive primary locations vs overlapping exception flags!
 */
export function computeProductionOverview(
  allDoors: EnrichedProductionDoor[],
  stationMetrics: StationMetricsSummary[]
): ProductionOverviewSummary {
  const totalActiveDoors = allDoors.length;
  const runningDoors = allDoors.filter(
    (e) =>
      e.door.locationKind === "station" &&
      !e.door.isStopped &&
      e.door.currentOperation?.state === "RUNNING"
  ).length;
  const waitingBetweenStations = allDoors.filter(
    (e) => e.door.locationKind === "interstation_queue"
  ).length;
  const waitingQualityCheck = allDoors.filter(
    (e) =>
      e.door.locationKind === "quality_queue" ||
      e.door.locationKind === "quality_hold"
  ).length;
  const readyUndelivered = allDoors.filter(
    (e) => e.door.locationKind === "ready" && !e.door.delivered
  ).length;
  const preproductionDoors = allDoors.filter(
    (e) => e.door.locationKind === "preproduction_queue"
  ).length;

  // Overlapping exception flags (NEVER added again to totalActiveDoors!)
  const stoppedDoors = allDoors.filter((e) => e.flags.isStopped).length;
  const reworkDoors = allDoors.filter((e) => e.flags.isRework).length;
  const lateDoors = allDoors.filter((e) => e.flags.isLate).length;
  const staleDoors = allDoors.filter((e) => e.flags.isStale).length;
  const overrunDoors = allDoors.filter((e) => e.flags.isTimeOverrun).length;

  const topBottleneck =
    [...stationMetrics]
      .filter((s) => s.pressureLevel === "bottleneck" || s.pressureLevel === "elevated")
      .sort((a, b) => b.pressureScore - a.pressureScore)[0] ?? null;

  return {
    totalActiveDoors,
    runningDoors,
    waitingBetweenStations,
    waitingQualityCheck,
    readyUndelivered,
    preproductionDoors,
    stoppedDoors,
    reworkDoors,
    lateDoors,
    staleDoors,
    overrunDoors,
    topBottleneck,
  };
}

/**
 * Data-driven live alerts (Section 30 — NEVER decorative!).
 */
export function computeProductionAlerts(
  allDoors: EnrichedProductionDoor[],
  stationMetrics: StationMetricsSummary[]
): ProductionAlertItem[] {
  const alerts: ProductionAlertItem[] = [];

  for (const st of stationMetrics) {
    if (st.pressureLevel === "bottleneck") {
      alerts.push({
        alertId: `ALT-BN-${st.stationCode}`,
        severity: "critical",
        titleAr: `احتمال اختناق في محطة ${st.config.nameAr}`,
        descriptionAr: st.bottleneckReasonAr ?? `ارتفاع الضغط التشغيلي قبل محطة ${st.config.nameAr}.`,
        targetDoorCode: null,
        targetOrderCode: null,
        targetStationCode: st.stationCode,
      });
    }
  }

  for (const item of allDoors) {
    if (item.flags.isStopped && item.door.activeStop) {
      alerts.push({
        alertId: `ALT-STOP-${item.door.doorCode}`,
        severity: "critical",
        titleAr: `باب متوقف: ${item.door.doorCode} (${item.door.orderCode})`,
        descriptionAr: `${item.door.activeStop.reasonAr} — متوقف منذ ${formatShortMinutesAr(item.timers.stopDurationMs)}.`,
        targetDoorCode: item.door.doorCode,
        targetOrderCode: item.door.orderCode,
        targetStationCode: item.door.locationStation,
      });
    }
    if (item.flags.isLate && item.flags.isStale) {
      alerts.push({
        alertId: `ALT-LS-${item.door.doorCode}`,
        severity: "critical",
        titleAr: `باب متأخر وراكد: ${item.door.doorCode}`,
        descriptionAr: `تأخر عن موعد التسليم (${item.flags.lateHours} س) وركود منذ ${item.flags.staleHours} س بدون تقدم تشغيلي.`,
        targetDoorCode: item.door.doorCode,
        targetOrderCode: item.door.orderCode,
        targetStationCode: item.door.locationStation,
      });
    } else if (item.flags.isTimeOverrun) {
      alerts.push({
        alertId: `ALT-OVR-${item.door.doorCode}`,
        severity: "warning",
        titleAr: `تجاوز الزمن المرجعي: ${item.door.doorCode}`,
        descriptionAr: `تجاوز زمن التشغيل الفعلي المدة المرجعية بـ +${item.timers.overrunMinutes} دقيقة.`,
        targetDoorCode: item.door.doorCode,
        targetOrderCode: item.door.orderCode,
        targetStationCode: item.door.locationStation,
      });
    }
  }

  const qcWaiting = allDoors.filter((e) => e.door.locationKind === "quality_queue");
  if (qcWaiting.length >= 3) {
    alerts.push({
      alertId: "ALT-QC-ACCUM",
      severity: "warning",
      titleAr: `تراكم ${qcWaiting.length} أبواب بانتظار فحص الجودة`,
      descriptionAr: "توجد عدة أبواب أتمت التغليف وبانتظار قرار الجودة النهائي لإتاحتها للجاهزية.",
      targetDoorCode: qcWaiting[0]?.door.doorCode ?? null,
      targetOrderCode: null,
      targetStationCode: "QUALITY_CHECK",
    });
  }

  return alerts.slice(0, 12);
}

/**
 * Validates and normalizes imported JSON from Screen 06 / 07 / 08 / 10 (Section 27).
 * - Never replaces existing data on invalid JSON.
 * - Rejects duplicate door IDs.
 * - Places commercial-only approved orders cleanly into `preproduction_queue` WITHOUT fabricating shop-floor history!
 */
export function parseImportedProductionJson(
  rawJson: string,
  existingDoorCodes: Set<string>,
  nowIso: string = new Date().toISOString()
):
  | {
      ok: true;
      doors: ProductionBoardDoorDto[];
      skippedDuplicates: string[];
      commercialOnlyCount: number;
    }
  | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, errorAr: "صيغة ملف JSON غير صالحة — تعذر قراءة البيانات." };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, errorAr: "الملف المستورد يجب أن يحتوي على كائن JSON صالح." };
  }

  const obj = parsed as Record<string, unknown>;
  const validModels = new Set<DoorModelCode>(["FLAT", "LINE-H", "GLASS-S"]);
  const validColors = new Set<DoorColorCode>([
    "snow_white",
    "light_oak",
    "natural_teak",
    "charcoal_gray",
    "dark_walnut",
  ]);
  const validStations = new Set<ProductionStationCode>(PRODUCTION_STATIONS_ORDER);

  const imported: ProductionBoardDoorDto[] = [];
  const skippedDuplicates: string[] = [];
  const seenInBatch = new Set<string>();
  let commercialOnlyCount = 0;

  // Format A: Native Screen 10 export `{ schemaVersion, doors: [...] }`
  if (Array.isArray(obj.doors) && obj.doors.length > 0) {
    for (const raw of obj.doors) {
      if (!raw || typeof raw !== "object") continue;
      const d = raw as Record<string, unknown>;
      const doorCode = typeof d.doorCode === "string" ? d.doorCode.trim() : typeof d.doorId === "string" ? d.doorId.trim() : "";
      const orderCode = typeof d.orderCode === "string" ? d.orderCode.trim() : typeof d.orderId === "string" ? d.orderId.trim() : typeof obj.orderCode === "string" ? obj.orderCode.trim() : "";
      if (!doorCode || !orderCode) {
        return {
          ok: false,
          errorAr: "يوجد سجل باب ناقص بدون معرف الباب (doorCode) أو رقم الطلب (orderCode).",
        };
      }
      if (existingDoorCodes.has(doorCode) || seenInBatch.has(doorCode)) {
        skippedDuplicates.push(doorCode);
        continue;
      }
      seenInBatch.add(doorCode);

      const modelCode: DoorModelCode = validModels.has(d.modelCode as DoorModelCode)
        ? (d.modelCode as DoorModelCode)
        : "FLAT";
      const colorCode: DoorColorCode = validColors.has(d.colorCode as DoorColorCode)
        ? (d.colorCode as DoorColorCode)
        : "light_oak";

      const rawLoc = typeof d.locationKind === "string" ? d.locationKind : "preproduction_queue";
      const locationKind: ProductionBoardDoorDto["locationKind"] =
        rawLoc === "station" ||
        rawLoc === "interstation_queue" ||
        rawLoc === "quality_queue" ||
        rawLoc === "quality_hold" ||
        rawLoc === "ready" ||
        rawLoc === "delivered" ||
        rawLoc === "preproduction_queue"
          ? rawLoc
          : "preproduction_queue";
      const locationStation = validStations.has(d.locationStation as ProductionStationCode)
        ? (d.locationStation as ProductionStationCode)
        : locationKind === "station"
          ? "CLADDING"
          : locationKind === "interstation_queue"
            ? "CUTTING"
            : null;

      if (locationKind === "preproduction_queue") commercialOnlyCount += 1;

      imported.push({
        id: `imp-${doorCode}`,
        doorCode,
        orderCode,
        lineId: typeof d.lineId === "string" ? d.lineId : "LN-01",
        customerName:
          typeof d.customerName === "string"
            ? d.customerName
            : typeof obj.customerName === "string"
              ? obj.customerName
              : "عميل مستورد",
        distributorName: typeof d.distributorName === "string" ? d.distributorName : null,
        salesRepName: typeof d.salesRepName === "string" ? d.salesRepName : null,
        plannedDeliveryAt:
          typeof d.plannedDeliveryAt === "string" ? d.plannedDeliveryAt : null,
        modelCode,
        colorCode,
        colorNameAr:
          typeof d.colorNameAr === "string"
            ? d.colorNameAr
            : COLOR_SWATCH_META[colorCode].nameAr,
        widthMm: Number.isFinite(Number(d.widthMm)) ? Number(d.widthMm) : 900,
        heightMm: Number.isFinite(Number(d.heightMm)) ? Number(d.heightMm) : 2100,
        wallThicknessMm: Number.isFinite(Number(d.wallThicknessMm))
          ? Number(d.wallThicknessMm)
          : 150,
        specVersion: typeof d.specVersion === "string" ? d.specVersion : "SPEC-V1",
        locationKind,
        locationStation,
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
        currentOperation: (d.currentOperation as ProductionBoardDoorDto["currentOperation"]) ?? null,
        activeStop: (d.activeStop as ProductionBoardDoorDto["activeStop"]) ?? null,
        activeRework: (d.activeRework as ProductionBoardDoorDto["activeRework"]) ?? null,
        events: Array.isArray(d.events)
          ? (d.events as ProductionBoardDoorDto["events"])
          : [],
        qualityRecords: Array.isArray(d.qualityRecords)
          ? (d.qualityRecords as ProductionBoardDoorDto["qualityRecords"])
          : [],
        source: "IMPORTED_JSON",
      });
    }
  } else {
    // Format B: Screen 06 (`doorUnits`) or Screen 07 (`generatedDoors`) commercial export!
    const rawUnits = Array.isArray(obj.doorUnits)
      ? obj.doorUnits
      : Array.isArray(obj.generatedDoors)
        ? obj.generatedDoors
        : null;
    const orderCode =
      typeof obj.orderCode === "string"
        ? obj.orderCode.trim()
        : typeof obj.orderId === "string"
          ? obj.orderId.trim()
          : "";
    if (!rawUnits || rawUnits.length === 0 || !orderCode) {
      return {
        ok: false,
        errorAr:
          "الملف لا يحتوي على قائمة أبواب صالحة (doors / doorUnits / generatedDoors) مرتبطة برقم طلب.",
      };
    }

    const custObj =
      obj.customer && typeof obj.customer === "object"
        ? (obj.customer as Record<string, unknown>)
        : {};
    const customerName =
      typeof custObj.name === "string" ? custObj.name : "عميل مستورد";

    for (const raw of rawUnits) {
      if (!raw || typeof raw !== "object") continue;
      const u = raw as Record<string, unknown>;
      const doorCode =
        typeof u.doorCode === "string"
          ? u.doorCode.trim()
          : typeof u.doorId === "string"
            ? u.doorId.trim()
            : "";
      if (!doorCode) continue;
      if (existingDoorCodes.has(doorCode) || seenInBatch.has(doorCode)) {
        skippedDuplicates.push(doorCode);
        continue;
      }
      seenInBatch.add(doorCode);

      const modelCode: DoorModelCode = validModels.has(u.modelCode as DoorModelCode)
        ? (u.modelCode as DoorModelCode)
        : "FLAT";
      const colorCode: DoorColorCode = validColors.has(u.colorCode as DoorColorCode)
        ? (u.colorCode as DoorColorCode)
        : "light_oak";

      // Honest rule: commercial-only exports go to `preproduction_queue` with ZERO fabricated shop-floor history!
      commercialOnlyCount += 1;
      imported.push({
        id: `imp-${doorCode}`,
        doorCode,
        orderCode,
        lineId: typeof u.lineId === "string" ? u.lineId : "LN-01",
        customerName,
        distributorName:
          typeof obj.distributorName === "string" ? obj.distributorName : null,
        salesRepName: typeof obj.salesRepName === "string" ? obj.salesRepName : null,
        plannedDeliveryAt:
          typeof obj.plannedDeliveryAt === "string" ? obj.plannedDeliveryAt : null,
        modelCode,
        colorCode,
        colorNameAr:
          typeof u.colorNameAr === "string"
            ? u.colorNameAr
            : COLOR_SWATCH_META[colorCode].nameAr,
        widthMm: Number.isFinite(Number(u.widthMm)) ? Number(u.widthMm) : 900,
        heightMm: Number.isFinite(Number(u.heightMm)) ? Number(u.heightMm) : 2100,
        wallThicknessMm: Number.isFinite(Number(u.wallThicknessMm))
          ? Number(u.wallThicknessMm)
          : 150,
        specVersion:
          typeof u.specVersionId === "string" ? u.specVersionId : "SPEC-V1",
        locationKind: "preproduction_queue",
        locationStation: "CLADDING",
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: false,
        isRework: false,
        qualityStatus: "PENDING",
        delivered: false,
        currentOperation: null,
        activeStop: null,
        activeRework: null,
        events: [],
        qualityRecords: [],
        source: "IMPORTED_JSON",
      });
    }
  }

  if (imported.length === 0 && skippedDuplicates.length === 0) {
    return { ok: false, errorAr: "لم يتم العثور على وحدات أبواب صالحة للاستيراد." };
  }

  return {
    ok: true,
    doors: imported,
    skippedDuplicates,
    commercialOnlyCount,
  };
}
