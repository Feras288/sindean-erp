import {
  DEFAULT_STATION_CONFIGS,
  PRODUCTION_STATIONS_ORDER,
  QUEUE_TARGET_LABEL_AR,
} from "@/domain/production-board/config";
import type {
  ProductionLocationKind,
  ProductionOperationRecord,
  ProductionStationCode,
} from "@/domain/production-board/types";
import {
  DEFAULT_ALERT_COOLDOWN_MINUTES,
  DEFAULT_STALE_THRESHOLD_HOURS,
  NO_SCAN_FALLBACK_NOTICE_AR,
  RIYADH_WEEKDAYS_AR,
  SEVERITY_META,
} from "./config";
import type {
  AlertCooldownCheck,
  AlertRecipientSuggestion,
  DelayCenterConfigDto,
  DelayDoorRecordDto,
  DelayFollowUpAlertDto,
  DelayFollowUpNoteDto,
  DelayKpiSummary,
  DelayOverrunIncidentDto,
  DelayScanEventDto,
  DelaySeverityLevel,
  DelayStaleIncidentDto,
  DelaysFilterState,
  DelaysRoleKey,
  DelaysWorkspaceResponse,
  DelayTabKey,
  EvaluatedOverrunCase,
  EvaluatedStaleCase,
  FollowUpStatusKey,
  HeatmapCell,
  HeatmapDayColumn,
  HeatmapStationRow,
  HeatmapWeekAnalytics,
  ScanBasisKind,
  SeverityEvaluation,
} from "./types";

const RIYADH_OFFSET_MS = 3 * 3_600_000; // Asia/Riyadh is permanently UTC+03:00 (no DST)
const DAY_MS = 86_400_000;

/**
 * Converts an epoch ms or ISO timestamp into an exact `YYYY-MM-DD` key in `Asia/Riyadh`.
 * Deterministic across all OS/ICU/browser locales.
 */
export function getRiyadhDateKey(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === "number" ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ms)) return "1970-01-01";
  const d = new Date(ms + RIYADH_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getRiyadhWeekdayIndex(isoOrMs: string | number): number {
  const ms = typeof isoOrMs === "number" ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ms)) return 0;
  return new Date(ms + RIYADH_OFFSET_MS).getUTCDay(); // 0=Sunday .. 6=Saturday
}

const ARABIC_MONTHS_SHORT = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
] as const;

export function formatRiyadhShortDate(dayKey: string): string {
  const parts = dayKey.split("-");
  const monthIdx = Number(parts[1]) - 1;
  const dayNum = Number(parts[2]);
  if (!Number.isFinite(monthIdx) || !Number.isFinite(dayNum)) return dayKey;
  return `${dayNum} ${ARABIC_MONTHS_SHORT[monthIdx] ?? parts[1]}`;
}

export function formatRiyadhDateTimeCompact(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const d = new Date(ms + RIYADH_OFFSET_MS);
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${day}/${month} · ${hh}:${mm}`;
}

/**
 * Formats duration strictly in bidi-safe LTR mono format (`HH:MM:SS` or `Xd HH:MM`),
 * NEVER mixing Arabic characters inside numeric LTR spans!
 */
export function formatMonoDuration(ms: number): string {
  const safeSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(safeSec / 86400);
  const hours = Math.floor((safeSec % 86400) / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days >= 1) {
    return `${days}d ${pad(hours)}:${pad(mins)}`;
  }
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

export function formatDurationAr(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  if (totalMin < 1) return "أقل من دقيقة";
  if (totalMin < 60) return `${totalMin} دقيقة`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours < 24) {
    return mins > 0 ? `${hours} س و${mins} د` : `${hours} ساعة`;
  }
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH > 0 ? `${days} يوم و${remH} س` : `${days} يوم`;
}

/**
 * Builds 7 consecutive Riyadh week days (Sunday → Saturday) for `weekOffset` (0 = current week, -1 = previous week).
 */
export function buildRiyadhWeekDays(
  nowMs: number,
  weekOffset: number
): {
  days: HeatmapDayColumn[];
  weekStartKey: string;
  weekEndKey: string;
  weekRangeLabelAr: string;
} {
  const todayKey = getRiyadhDateKey(nowMs);
  const shiftedNow = nowMs + RIYADH_OFFSET_MS;
  const todayUtcMidnight =
    Math.floor(shiftedNow / DAY_MS) * DAY_MS;
  const todayWeekday = new Date(todayUtcMidnight).getUTCDay(); // 0=Sun..6=Sat
  const sundayUtcMidnight =
    todayUtcMidnight - todayWeekday * DAY_MS + weekOffset * 7 * DAY_MS;

  const days: HeatmapDayColumn[] = [];
  for (let i = 0; i < 7; i += 1) {
    const dayMs = sundayUtcMidnight + i * DAY_MS;
    const d = new Date(dayMs);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const dayKey = `${y}-${m}-${dd}`;
    days.push({
      dayKey,
      weekdayIndex: i,
      weekdayLabelAr: RIYADH_WEEKDAYS_AR[i] ?? "الأحد",
      shortDateLabelAr: formatRiyadhShortDate(dayKey),
      isToday: dayKey === todayKey,
    });
  }

  const weekStartKey = days[0]!.dayKey;
  const weekEndKey = days[6]!.dayKey;
  const startYear = weekStartKey.slice(0, 4);
  const endYear = weekEndKey.slice(0, 4);
  const weekRangeLabelAr =
    startYear === endYear
      ? `${formatRiyadhShortDate(weekStartKey)} – ${formatRiyadhShortDate(weekEndKey)} ${endYear}`
      : `${formatRiyadhShortDate(weekStartKey)} ${startYear} – ${formatRiyadhShortDate(weekEndKey)} ${endYear}`;

  return { days, weekStartKey, weekEndKey, weekRangeLabelAr };
}

/**
 * Computes exact Active Processing Duration (ms) for an operation.
 * STRICT INVARIANT (Section 6): Pause/stop intervals NEVER accumulate active processing time!
 */
export function computeActiveOperationDurationMs(
  op: ProductionOperationRecord | null,
  isStopped: boolean,
  nowMs: number
): number {
  if (!op) return 0;
  const baseAccum = Math.max(0, op.accumulatedActiveMs || 0);
  if (op.state === "RUNNING" && !isStopped && op.activeStartedAt) {
    const segStart = Date.parse(op.activeStartedAt);
    const delta = Number.isFinite(segStart) ? Math.max(0, nowMs - segStart) : 0;
    return baseAccum + delta;
  }
  return baseAccum;
}

/**
 * Exact Overrun Formula (Section 6):
 * overrunMs = max(0, activeProcessingMs - expectedDurationMs)
 */
export function computeOverrunDurationMs(
  activeProcessingMs: number,
  expectedDurationMs: number
): number {
  if (expectedDurationMs <= 0) return 0;
  return Math.max(0, activeProcessingMs - expectedDurationMs);
}

export function computeOverrunPercentage(
  overrunMs: number,
  expectedDurationMs: number
): number {
  if (overrunMs <= 0 || expectedDurationMs <= 0) return 0;
  return Number(((overrunMs / expectedDurationMs) * 100).toFixed(1));
}

/**
 * Derives the exact ISO timestamp when an operation crossed its expected duration,
 * strictly from active running intervals (excluding pause durations!).
 */
export function computeOverrunCrossedAtIso(
  op: ProductionOperationRecord,
  isStopped: boolean,
  nowMs: number
): string {
  const expected = Math.max(0, op.expectedDurationMs || 0);
  const accum = Math.max(0, op.accumulatedActiveMs || 0);

  if (op.state === "RUNNING" && !isStopped && op.activeStartedAt) {
    const segStart = Date.parse(op.activeStartedAt);
    if (Number.isFinite(segStart)) {
      if (accum >= expected) {
        // Crossed during an earlier segment before pause/resume
        const startedMs = Date.parse(op.startedAt);
        return new Date(
          Number.isFinite(startedMs) ? startedMs + expected : segStart
        ).toISOString();
      }
      const remainingBeforeCross = Math.max(0, expected - accum);
      return new Date(segStart + remainingBeforeCross).toISOString();
    }
  }

  // Already stopped or completed after overrun
  const startedMs = Date.parse(op.startedAt);
  if (Number.isFinite(startedMs)) {
    return new Date(Math.min(nowMs, startedMs + expected)).toISOString();
  }
  return new Date(nowMs).toISOString();
}

export function describeDoorLocationAr(door: {
  locationKind: ProductionLocationKind;
  locationStation: ProductionStationCode | null;
}): string {
  if (door.locationKind === "station" && door.locationStation) {
    return `محطة ${DEFAULT_STATION_CONFIGS[door.locationStation].nameAr}`;
  }
  if (door.locationKind === "interstation_queue") {
    return door.locationStation
      ? QUEUE_TARGET_LABEL_AR[door.locationStation]
      : "طابور بين محطتين";
  }
  if (door.locationKind === "quality_queue") return "بانتظار فحص الجودة النهائي";
  if (door.locationKind === "quality_hold") return "حجز جودة — بانتظار القرار";
  if (door.locationKind === "preproduction_queue") return "بانتظار بدء الإنتاج";
  return "جاهز (مكتمل الجودة)";
}

/**
 * Resolves the authoritative scan basis for a door (Section 9):
 * - Uses real `lastScanAt` from `door.lastScanAt` or latest `DelayScanEvent` if present (`ACTUAL_SCAN`).
 * - NEVER fabricates a scan date if none exists — transparently declares `ENTERED_LOCATION_FALLBACK`
 *   using `door.enteredLocationAt` with `NO_SCAN_FALLBACK_NOTICE_AR`.
 */
export function resolveDoorScanBasis(
  door: DelayDoorRecordDto,
  doorScanEvents: DelayScanEventDto[]
): {
  lastScanAt: string | null;
  basisTimestamp: string;
  basisKind: ScanBasisKind;
  noticeAr: string | null;
  lastScanOperatorName: string | null;
} {
  let latestMs = -Infinity;
  let latestIso: string | null = null;
  let latestOperator: string | null = null;

  if (door.lastScanAt) {
    const parsed = Date.parse(door.lastScanAt);
    if (Number.isFinite(parsed)) {
      latestMs = parsed;
      latestIso = door.lastScanAt;
    }
  }

  for (const ev of doorScanEvents) {
    if (ev.doorCode !== door.doorCode) continue;
    const parsed = Date.parse(ev.scannedAt);
    if (Number.isFinite(parsed) && parsed >= latestMs) {
      latestMs = parsed;
      latestIso = ev.scannedAt;
      latestOperator = ev.operatorName;
    }
  }

  if (latestIso) {
    return {
      lastScanAt: latestIso,
      basisTimestamp: latestIso,
      basisKind: "ACTUAL_SCAN",
      noticeAr: null,
      lastScanOperatorName: latestOperator,
    };
  }

  return {
    lastScanAt: null,
    basisTimestamp: door.enteredLocationAt,
    basisKind: "ENTERED_LOCATION_FALLBACK",
    noticeAr: NO_SCAN_FALLBACK_NOTICE_AR,
    lastScanOperatorName: null,
  };
}

export function resolveDoorOperatorName(
  door: DelayDoorRecordDto,
  lastScanOperator: string | null
): string {
  if (door.currentOperation?.operatorNames?.length) {
    return door.currentOperation.operatorNames[0]!;
  }
  if (door.activeStop?.recordedBy) {
    return door.activeStop.recordedBy;
  }
  if (lastScanOperator) {
    return lastScanOperator;
  }
  const lastEvt = door.events[door.events.length - 1];
  if (lastEvt?.actorName) {
    return lastEvt.actorName;
  }
  if (door.locationStation) {
    return DEFAULT_STATION_CONFIGS[door.locationStation].leadWorkerAr;
  }
  return "غير محدد";
}

/**
 * Transparent Overrun Severity Rule (Section 15):
 * Prioritizes relative overrun percentage (e.g., +200% on a 10m op > +33% on a 60m op),
 * then absolute overrun minutes, stopped penalty, and urgent order priority.
 */
export function evaluateOverrunSeverity(params: {
  overrunMs: number;
  overrunPct: number;
  isStopped: boolean;
  priority: DelayDoorRecordDto["priority"];
  config: DelayCenterConfigDto;
}): SeverityEvaluation {
  const rules = params.config.overrunSeverityRules;
  const overrunMin = params.overrunMs / 60_000;

  let level: DelaySeverityLevel = "watch";
  const reasons: string[] = [];

  if (
    params.overrunPct >= rules.criticalPct ||
    overrunMin >= rules.criticalMinutes
  ) {
    level = "critical";
    reasons.push(`نسبة تجاوز ${params.overrunPct}% (+${Math.ceil(overrunMin)} د)`);
  } else if (
    params.overrunPct >= rules.highPct ||
    overrunMin >= rules.highMinutes
  ) {
    level = "high";
    reasons.push(`تجاوز ${params.overrunPct}% (+${Math.ceil(overrunMin)} د)`);
  } else {
    level = "watch";
    reasons.push(`تجاوز أولي ${params.overrunPct}% (+${Math.ceil(overrunMin)} د)`);
  }

  if (params.isStopped && rules.stoppedEscalationBoost) {
    if (level === "watch") level = "high";
    else if (level === "high") level = "critical";
    reasons.push("مع توقف تشغيلي مفتوح");
  }

  if (params.priority === "urgent" && level === "watch") {
    level = "high";
    reasons.push("طلب بأولوية عاجلة");
  }

  // Deterministic composite score for strict severity-first ordering
  const score =
    SEVERITY_META[level].rank * 10_000 +
    Math.round(params.overrunPct * 10) +
    Math.round(overrunMin * 5) +
    (params.isStopped ? 600 : 0) +
    (params.priority === "urgent" ? 250 : params.priority === "high" ? 100 : 0);

  return {
    level,
    score,
    labelAr: SEVERITY_META[level].shortLabelAr,
    reasonAr: reasons.join(" · "),
  };
}

/**
 * Transparent Stale Severity Rule (Section 15):
 * Primarily driven by duration past the stale threshold (exceededByMs),
 * with optional boost for stopped/held units or urgent orders.
 */
export function evaluateStaleSeverity(params: {
  exceededByMs: number;
  isStopped: boolean;
  priority: DelayDoorRecordDto["priority"];
  config: DelayCenterConfigDto;
}): SeverityEvaluation {
  const rules = params.config.staleSeverityRules;
  const exceededHours = params.exceededByMs / 3_600_000;

  let level: DelaySeverityLevel = "watch";
  const reasons: string[] = [];

  if (exceededHours >= rules.criticalOverThresholdHours) {
    level = "critical";
    reasons.push(`تجاوز عتبة الركود بـ ${formatDurationAr(params.exceededByMs)}`);
  } else if (exceededHours >= rules.highOverThresholdHours) {
    level = "high";
    reasons.push(`تجاوز عتبة الركود بـ ${formatDurationAr(params.exceededByMs)}`);
  } else {
    level = "watch";
    reasons.push(`تجاوز أولي للعتبة (${formatDurationAr(params.exceededByMs)})`);
  }

  if (params.isStopped && rules.stoppedEscalationBoost) {
    if (level === "watch") level = "high";
    else if (level === "high") level = "critical";
    reasons.push("مرتبط بتوقف أو حجز");
  }

  if (params.priority === "urgent" && level === "watch") {
    level = "high";
    reasons.push("طلب عاجل");
  }

  const score =
    SEVERITY_META[level].rank * 10_000 +
    Math.round(exceededHours * 100) +
    (params.isStopped ? 500 : 0) +
    (params.priority === "urgent" ? 200 : params.priority === "high" ? 80 : 0);

  return {
    level,
    score,
    labelAr: SEVERITY_META[level].shortLabelAr,
    reasonAr: reasons.join(" · "),
  };
}

function evaluateDeliveryLateness(
  door: DelayDoorRecordDto,
  nowMs: number
): { isDeliveryLate: boolean; deliveryLateHours: number } {
  if (door.locationKind === "ready" || door.delivered || !door.plannedDeliveryAt) {
    return { isDeliveryLate: false, deliveryLateHours: 0 };
  }
  const dueMs = Date.parse(door.plannedDeliveryAt);
  if (!Number.isFinite(dueMs) || nowMs <= dueMs) {
    return { isDeliveryLate: false, deliveryLateHours: 0 };
  }
  return {
    isDeliveryLate: true,
    deliveryLateHours: Math.max(1, Math.round((nowMs - dueMs) / 3_600_000)),
  };
}

/**
 * SINGLE-SOURCE-OF-TRUTH EVALUATION FOR BOTH TABS & KPIs (Sections 5–15, 29, 32):
 * - Ready & Delivered doors are strictly excluded from active Overrun and Stale lists.
 * - Each door appears at most ONCE in `overrunCases` and at most ONCE in `staleCases`.
 * - A door satisfying BOTH rules legitimately appears in BOTH tabs AND is counted ONCE in unique KPI totals!
 * - Delivery lateness (`isDeliveryLate`) is kept strictly separate from operational station overrun!
 */
export function evaluateDelayExceptions(params: {
  doors: DelayDoorRecordDto[];
  scanEvents: DelayScanEventDto[];
  overrunIncidents: DelayOverrunIncidentDto[];
  staleIncidents: DelayStaleIncidentDto[];
  alerts: DelayFollowUpAlertDto[];
  notes: DelayFollowUpNoteDto[];
  config: DelayCenterConfigDto;
  nowMs: number;
}): {
  overrunCases: EvaluatedOverrunCase[];
  staleCases: EvaluatedStaleCase[];
  kpis: DelayKpiSummary;
} {
  const {
    doors,
    scanEvents,
    overrunIncidents,
    staleIncidents,
    alerts,
    notes,
    config,
    nowMs,
  } = params;

  const thresholdHours = Math.max(
    1,
    config.staleThresholdHours || DEFAULT_STALE_THRESHOLD_HOURS
  );
  const thresholdMs = thresholdHours * 3_600_000;

  // Group supporting records by doorCode for O(N) lookup
  const scansByDoor = new Map<string, DelayScanEventDto[]>();
  for (const s of scanEvents) {
    const arr = scansByDoor.get(s.doorCode) ?? [];
    arr.push(s);
    scansByDoor.set(s.doorCode, arr);
  }

  const alertsByDoor = new Map<string, DelayFollowUpAlertDto[]>();
  for (const a of alerts) {
    const arr = alertsByDoor.get(a.doorCode) ?? [];
    arr.push(a);
    alertsByDoor.set(a.doorCode, arr);
  }
  for (const arr of alertsByDoor.values()) {
    arr.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  const notesByDoor = new Map<string, DelayFollowUpNoteDto[]>();
  for (const n of notes) {
    const arr = notesByDoor.get(n.doorCode) ?? [];
    arr.push(n);
    notesByDoor.set(n.doorCode, arr);
  }
  for (const arr of notesByDoor.values()) {
    arr.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  const openOverrunByOpId = new Map<string, DelayOverrunIncidentDto>();
  for (const inc of overrunIncidents) {
    if (inc.status !== "CLOSED") {
      openOverrunByOpId.set(inc.operationId, inc);
    }
  }

  const openStaleByDoor = new Map<string, DelayStaleIncidentDto>();
  for (const inc of staleIncidents) {
    if (inc.status === "OPEN") {
      openStaleByDoor.set(inc.doorCode, inc);
    }
  }

  // Deduplicate input doors safely
  const seenDoors = new Set<string>();
  const eligibleDoors: DelayDoorRecordDto[] = [];
  for (const door of doors) {
    if (seenDoors.has(door.doorCode)) continue;
    seenDoors.add(door.doorCode);
    // CRITICAL INVARIANT: Ready or Delivered doors are NEVER operationally overrun or stale!
    if (door.delivered || door.locationKind === "ready") continue;
    eligibleDoors.push(door);
  }

  // Pre-compute stale door set & overrun door set to cross-link dual cases cleanly
  const staleCheckMap = new Map<
    string,
    {
      isStale: boolean;
      inactivityMs: number;
      exceededByMs: number;
      scanInfo: ReturnType<typeof resolveDoorScanBasis>;
    }
  >();

  for (const door of eligibleDoors) {
    const scanInfo = resolveDoorScanBasis(door, scansByDoor.get(door.doorCode) ?? []);
    const basisMs = Date.parse(scanInfo.basisTimestamp);
    const inactivityMs = Number.isFinite(basisMs) ? Math.max(0, nowMs - basisMs) : 0;
    const exceededByMs = Math.max(0, inactivityMs - thresholdMs);
    staleCheckMap.set(door.doorCode, {
      isStale: exceededByMs > 0,
      inactivityMs,
      exceededByMs,
      scanInfo,
    });
  }

  const overrunDoorCodes = new Set<string>();
  const overrunCases: EvaluatedOverrunCase[] = [];

  for (const door of eligibleDoors) {
    // STRICT RULE (Section 6): Only active/stopped operations inside one of the 5 stations!
    // Never interstation_queue, never quality_queue, never quality_hold without active op!
    if (door.locationKind !== "station" || !door.locationStation || !door.currentOperation) {
      continue;
    }
    const op = door.currentOperation;
    if (op.state === "COMPLETED") continue;

    const activeProcessingMs = computeActiveOperationDurationMs(op, door.isStopped, nowMs);
    // Uses saved operation expectedDurationMs (never rewrites active op retroactively!)
    const expectedDurationMs =
      op.expectedDurationMs > 0
        ? op.expectedDurationMs
        : (config.stationExpectedDurations[door.locationStation] ?? 15) * 60_000;
    const overrunMs = computeOverrunDurationMs(activeProcessingMs, expectedDurationMs);
    if (overrunMs <= 0) continue;

    overrunDoorCodes.add(door.doorCode);
    const overrunPct = computeOverrunPercentage(overrunMs, expectedDurationMs);

    let stopDurationMs = 0;
    if (door.isStopped && door.activeStop) {
      const sStart = Date.parse(door.activeStop.startedAt);
      const sEnd = door.activeStop.endedAt ? Date.parse(door.activeStop.endedAt) : nowMs;
      if (Number.isFinite(sStart) && Number.isFinite(sEnd)) {
        stopDurationMs = Math.max(0, sEnd - sStart);
      }
    }

    const scanCheck = staleCheckMap.get(door.doorCode)!;
    const operatorName = resolveDoorOperatorName(door, scanCheck.scanInfo.lastScanOperatorName);
    const severity = evaluateOverrunSeverity({
      overrunMs,
      overrunPct,
      isStopped: door.isStopped,
      priority: door.priority,
      config,
    });
    const { isDeliveryLate, deliveryLateHours } = evaluateDeliveryLateness(door, nowMs);
    const doorAlerts = alertsByDoor.get(door.doorCode) ?? [];
    const doorNotes = notesByDoor.get(door.doorCode) ?? [];
    const openIncident = openOverrunByOpId.get(op.operationId) ?? null;

    const doorStateTag: EvaluatedOverrunCase["doorStateTag"] = door.isStopped
      ? "STOPPED"
      : door.isRework
        ? "REWORK"
        : "RUNNING";
    const doorStateLabelAr = door.isStopped
      ? "متوقف بعد التجاوز"
      : door.isRework
        ? "إعادة عمل (متجاوز)"
        : "قيد التشغيل";

    const followUpStatus: FollowUpStatusKey =
      openIncident?.followUpStatus ??
      (doorNotes[0]?.followUpStatusAfter ??
        (doorAlerts.length > 0 ? "AWAITING_STATION" : "NEW"));

    overrunCases.push({
      door,
      operationId: op.operationId,
      stationCode: door.locationStation,
      stationNameAr: DEFAULT_STATION_CONFIGS[door.locationStation].nameAr,
      locationLabelAr: describeDoorLocationAr(door),
      startedAt: op.startedAt,
      expectedDurationMs,
      activeProcessingMs,
      overrunMs,
      overrunMinutes: Math.max(1, Math.ceil(overrunMs / 60_000)),
      overrunPct,
      stopDurationMs,
      isStopped: door.isStopped,
      isRework: door.isRework,
      doorStateTag,
      doorStateLabelAr,
      operatorName,
      lastScanAt: scanCheck.scanInfo.lastScanAt,
      scanBasis: scanCheck.scanInfo.basisKind,
      scanBasisTimestamp: scanCheck.scanInfo.basisTimestamp,
      lastProgressAt: door.lastProgressAt,
      severity,
      isAlsoStale: scanCheck.isStale,
      isDeliveryLate,
      deliveryLateHours,
      openIncident,
      followUpStatus,
      alertsCount: doorAlerts.length,
      latestAlert: doorAlerts[0] ?? null,
      notesCount: doorNotes.length,
      latestNote: doorNotes[0] ?? null,
      hasAlertBeenSent: doorAlerts.length > 0,
    });
  }

  const staleCases: EvaluatedStaleCase[] = [];

  for (const door of eligibleDoors) {
    const scanCheck = staleCheckMap.get(door.doorCode)!;
    if (!scanCheck.isStale) continue;

    let stopDurationMs = 0;
    if (door.isStopped && door.activeStop) {
      const sStart = Date.parse(door.activeStop.startedAt);
      const sEnd = door.activeStop.endedAt ? Date.parse(door.activeStop.endedAt) : nowMs;
      if (Number.isFinite(sStart) && Number.isFinite(sEnd)) {
        stopDurationMs = Math.max(0, sEnd - sStart);
      }
    }

    const operatorName = resolveDoorOperatorName(door, scanCheck.scanInfo.lastScanOperatorName);
    const severity = evaluateStaleSeverity({
      exceededByMs: scanCheck.exceededByMs,
      isStopped: door.isStopped || door.locationKind === "quality_hold",
      priority: door.priority,
      config,
    });
    const { isDeliveryLate, deliveryLateHours } = evaluateDeliveryLateness(door, nowMs);
    const doorAlerts = alertsByDoor.get(door.doorCode) ?? [];
    const doorNotes = notesByDoor.get(door.doorCode) ?? [];
    const openIncident = openStaleByDoor.get(door.doorCode) ?? null;

    let doorStateTag: EvaluatedStaleCase["doorStateTag"] = "QUEUED";
    let doorStateLabelAr = "منتظر";
    if (door.locationKind === "quality_queue") {
      doorStateTag = "QUALITY_WAIT";
      doorStateLabelAr = "بانتظار فحص الجودة";
    } else if (door.locationKind === "quality_hold") {
      doorStateTag = "STOPPED";
      doorStateLabelAr = "حجز جودة";
    } else if (door.isStopped) {
      doorStateTag = "STOPPED";
      doorStateLabelAr = "متوقف";
    } else if (door.isRework) {
      doorStateTag = "REWORK";
      doorStateLabelAr = "إعادة عمل";
    } else if (door.locationKind === "station") {
      doorStateTag = "RUNNING";
      doorStateLabelAr = "داخل محطة";
    } else {
      doorStateTag = "QUEUED";
      doorStateLabelAr = "في طابور انتظار";
    }

    const progressMs = Date.parse(door.lastProgressAt);
    const basisMs = Date.parse(scanCheck.scanInfo.basisTimestamp);
    const hasDistinctProgress =
      Number.isFinite(progressMs) &&
      Number.isFinite(basisMs) &&
      Math.abs(progressMs - basisMs) >= 120_000;

    const followUpStatus: FollowUpStatusKey =
      openIncident?.followUpStatus ??
      (doorNotes[0]?.followUpStatusAfter ??
        (doorAlerts.length > 0 ? "AWAITING_STATION" : "NEW"));

    staleCases.push({
      door,
      stationCode: door.locationStation,
      locationKind: door.locationKind,
      locationLabelAr: describeDoorLocationAr(door),
      lastScanAt: scanCheck.scanInfo.lastScanAt,
      scanBasis: scanCheck.scanInfo.basisKind,
      scanBasisTimestamp: scanCheck.scanInfo.basisTimestamp,
      scanBasisNoticeAr: scanCheck.scanInfo.noticeAr,
      lastProgressAt: door.lastProgressAt,
      hasDistinctProgress,
      inactivityMs: scanCheck.inactivityMs,
      thresholdMs,
      exceededByMs: scanCheck.exceededByMs,
      isStopped: door.isStopped || door.locationKind === "quality_hold",
      stopDurationMs,
      isRework: door.isRework,
      doorStateTag,
      doorStateLabelAr,
      operatorName,
      severity,
      isAlsoOverrun: overrunDoorCodes.has(door.doorCode),
      isDeliveryLate,
      deliveryLateHours,
      openIncident,
      followUpStatus,
      alertsCount: doorAlerts.length,
      latestAlert: doorAlerts[0] ?? null,
      notesCount: doorNotes.length,
      latestNote: doorNotes[0] ?? null,
      hasAlertBeenSent: doorAlerts.length > 0,
    });
  }

  // Default order: Highest severity first!
  overrunCases.sort((a, b) => b.severity.score - a.severity.score);
  staleCases.sort((a, b) => b.severity.score - a.severity.score);

  // KPIs strictly deduplicated by doorCode!
  const uniqueExceptionDoors = new Set<string>();
  const criticalDoorCodes = new Set<string>();
  let dualCount = 0;

  for (const c of overrunCases) {
    uniqueExceptionDoors.add(c.door.doorCode);
    if (c.severity.level === "critical") criticalDoorCodes.add(c.door.doorCode);
    if (c.isAlsoStale) dualCount += 1;
  }
  for (const c of staleCases) {
    uniqueExceptionDoors.add(c.door.doorCode);
    if (c.severity.level === "critical") criticalDoorCodes.add(c.door.doorCode);
  }

  // Oldest open exception case across both types
  let oldestOpenCase: DelayKpiSummary["oldestOpenCase"] = null;
  for (const c of staleCases) {
    if (!oldestOpenCase || c.inactivityMs > oldestOpenCase.elapsedMs) {
      oldestOpenCase = {
        doorCode: c.door.doorCode,
        orderCode: c.door.orderCode,
        kind: "STALE",
        elapsedMs: c.inactivityMs,
        labelAr: `راكد منذ ${formatDurationAr(c.inactivityMs)}`,
      };
    }
  }
  for (const c of overrunCases) {
    if (!oldestOpenCase || c.overrunMs > oldestOpenCase.elapsedMs) {
      oldestOpenCase = {
        doorCode: c.door.doorCode,
        orderCode: c.door.orderCode,
        kind: "OVERRUN",
        elapsedMs: c.overrunMs,
        labelAr: `تجاوز تشغيل +${formatDurationAr(c.overrunMs)}`,
      };
    }
  }

  return {
    overrunCases,
    staleCases,
    kpis: {
      overrunDoorsCount: overrunCases.length,
      staleDoorsCount: staleCases.length,
      criticalCasesCount: criticalDoorCodes.size,
      dualExceptionDoorsCount: dualCount,
      totalUniqueExceptionDoorsCount: uniqueExceptionDoors.size,
      oldestOpenCase,
    },
  };
}

/**
 * Multi-criteria filtering & sorting for Overrun cases (Section 17).
 * Never mutates original door data!
 */
export function filterAndSortOverrunCases(
  cases: EvaluatedOverrunCase[],
  filters: DelaysFilterState
): EvaluatedOverrunCase[] {
  const q = filters.searchQuery.trim().toLowerCase();

  const filtered = cases.filter((c) => {
    if (filters.stationFilter !== "ALL" && c.stationCode !== filters.stationFilter) {
      return false;
    }
    if (
      filters.locationKindFilter !== "ALL" &&
      c.door.locationKind !== filters.locationKindFilter
    ) {
      return false;
    }
    if (filters.modelFilter !== "ALL" && c.door.modelCode !== filters.modelFilter) {
      return false;
    }
    if (filters.doorStateFilter !== "ALL" && c.doorStateTag !== filters.doorStateFilter) {
      return false;
    }
    if (
      filters.severityFilter !== "ALL" &&
      c.severity.level !== filters.severityFilter
    ) {
      return false;
    }
    if (filters.operatorFilter !== "ALL" && c.operatorName !== filters.operatorFilter) {
      return false;
    }
    if (filters.orderFilter !== "ALL" && c.door.orderCode !== filters.orderFilter) {
      return false;
    }
    if (filters.problemTypeFilter === "STALE_ONLY") return false;
    if (filters.problemTypeFilter === "OVERRUN_ONLY" && c.isAlsoStale) return false;
    if (filters.problemTypeFilter === "BOTH" && !c.isAlsoStale) return false;
    if (filters.unalertedOnly && c.hasAlertBeenSent) return false;

    if (q) {
      const hay =
        `${c.door.doorCode} ${c.door.orderCode} ${c.door.customerName} ${c.operatorName} ${c.stationNameAr} ${c.door.modelCode}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case "exceeded":
        return b.overrunMs - a.overrunMs;
      case "oldest_scan":
        return Date.parse(a.scanBasisTimestamp) - Date.parse(b.scanBasisTimestamp);
      case "order":
        return a.door.orderCode.localeCompare(b.door.orderCode) || a.door.doorCode.localeCompare(b.door.doorCode);
      case "station":
        return (
          PRODUCTION_STATIONS_ORDER.indexOf(a.stationCode) -
          PRODUCTION_STATIONS_ORDER.indexOf(b.stationCode)
        );
      case "severity":
      default:
        return b.severity.score - a.severity.score;
    }
  });
}

/**
 * Multi-criteria filtering & sorting for Stale cases (Section 17).
 */
export function filterAndSortStaleCases(
  cases: EvaluatedStaleCase[],
  filters: DelaysFilterState
): EvaluatedStaleCase[] {
  const q = filters.searchQuery.trim().toLowerCase();

  const filtered = cases.filter((c) => {
    if (filters.stationFilter !== "ALL" && c.stationCode !== filters.stationFilter) {
      return false;
    }
    if (
      filters.locationKindFilter !== "ALL" &&
      c.locationKind !== filters.locationKindFilter
    ) {
      return false;
    }
    if (filters.modelFilter !== "ALL" && c.door.modelCode !== filters.modelFilter) {
      return false;
    }
    if (filters.doorStateFilter !== "ALL" && c.doorStateTag !== filters.doorStateFilter) {
      return false;
    }
    if (
      filters.severityFilter !== "ALL" &&
      c.severity.level !== filters.severityFilter
    ) {
      return false;
    }
    if (filters.operatorFilter !== "ALL" && c.operatorName !== filters.operatorFilter) {
      return false;
    }
    if (filters.orderFilter !== "ALL" && c.door.orderCode !== filters.orderFilter) {
      return false;
    }
    if (filters.problemTypeFilter === "OVERRUN_ONLY") return false;
    if (filters.problemTypeFilter === "STALE_ONLY" && c.isAlsoOverrun) return false;
    if (filters.problemTypeFilter === "BOTH" && !c.isAlsoOverrun) return false;
    if (filters.unalertedOnly && c.hasAlertBeenSent) return false;

    if (q) {
      const hay =
        `${c.door.doorCode} ${c.door.orderCode} ${c.door.customerName} ${c.operatorName} ${c.locationLabelAr} ${c.door.modelCode}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case "exceeded":
        return b.exceededByMs - a.exceededByMs;
      case "oldest_scan":
        return Date.parse(a.scanBasisTimestamp) - Date.parse(b.scanBasisTimestamp);
      case "order":
        return a.door.orderCode.localeCompare(b.door.orderCode) || a.door.doorCode.localeCompare(b.door.doorCode);
      case "station": {
        const ai = a.stationCode ? PRODUCTION_STATIONS_ORDER.indexOf(a.stationCode) : 99;
        const bi = b.stationCode ? PRODUCTION_STATIONS_ORDER.indexOf(b.stationCode) : 99;
        return ai - bi;
      }
      case "severity":
      default:
        return b.severity.score - a.severity.score;
    }
  });
}

/**
 * Builds up to 14 consecutive Riyadh days for a custom `startKey..endKey` window (`YYYY-MM-DD`).
 */
export function buildRiyadhCustomRangeDays(
  startKey: string,
  endKey: string,
  nowMs: number
): {
  days: HeatmapDayColumn[];
  weekStartKey: string;
  weekEndKey: string;
  weekRangeLabelAr: string;
} | null {
  const parseUtcMidnight = (key: string): number => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
    if (!m) return NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const sMs = parseUtcMidnight(startKey);
  const eMs = parseUtcMidnight(endKey);
  if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs < sMs) return null;

  const spanDays = Math.min(14, Math.floor((eMs - sMs) / DAY_MS) + 1);
  const todayKey = getRiyadhDateKey(nowMs);
  const days: HeatmapDayColumn[] = [];

  for (let i = 0; i < spanDays; i += 1) {
    const dayMs = sMs + i * DAY_MS;
    const d = new Date(dayMs);
    const y = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const dayKey = `${y}-${mm}-${dd}`;
    const wIdx = d.getUTCDay();
    days.push({
      dayKey,
      weekdayIndex: wIdx,
      weekdayLabelAr: RIYADH_WEEKDAYS_AR[wIdx] ?? "الأحد",
      shortDateLabelAr: formatRiyadhShortDate(dayKey),
      isToday: dayKey === todayKey,
    });
  }

  const weekStartKey = days[0]!.dayKey;
  const weekEndKey = days[days.length - 1]!.dayKey;
  const startYear = weekStartKey.slice(0, 4);
  const endYear = weekEndKey.slice(0, 4);
  const weekRangeLabelAr =
    startYear === endYear
      ? `${formatRiyadhShortDate(weekStartKey)} – ${formatRiyadhShortDate(weekEndKey)} ${endYear}`
      : `${formatRiyadhShortDate(weekStartKey)} ${startYear} – ${formatRiyadhShortDate(weekEndKey)} ${endYear}`;

  return { days, weekStartKey, weekEndKey, weekRangeLabelAr };
}

/**
 * Computes the 5-Station × 7-Day (Sunday..Saturday, Asia/Riyadh) Overrun Heatmap (Sections 23–27),
 * with optional custom date range AND deterministic previous-period comparative counts!
 * STRICT INVARIANTS:
 * - Each `DelayOverrunIncident` (unique `operationId`) is counted ONCE on its `startedAt` Riyadh date.
 * - Timer ticks NEVER create new incidents or inflate counts!
 * - Closed historical incidents remain permanently preserved in their week even after completion.
 */
export function buildOverrunHeatmapWeek(params: {
  incidents: DelayOverrunIncidentDto[];
  alerts: DelayFollowUpAlertDto[];
  staleCases: EvaluatedStaleCase[];
  nowMs: number;
  weekOffset: number;
  customRange?: { startKey: string; endKey: string } | null;
}): HeatmapWeekAnalytics {
  const { incidents, alerts, staleCases, nowMs, weekOffset, customRange } = params;
  const customBuilt =
    customRange && customRange.startKey && customRange.endKey
      ? buildRiyadhCustomRangeDays(customRange.startKey, customRange.endKey, nowMs)
      : null;

  const isCustomRange = Boolean(customBuilt);
  const { days, weekStartKey, weekEndKey, weekRangeLabelAr } =
    customBuilt ?? buildRiyadhWeekDays(nowMs, weekOffset);
  const validDaySet = new Set(days.map((d) => d.dayKey));

  // Build aligned previous-period day keys for comparative analytics (Section 25)
  const shiftDayKey = (dayKey: string, deltaDays: number): string => {
    const [y, m, d] = dayKey.split("-").map(Number);
    const shifted = new Date(Date.UTC(y!, (m! || 1) - 1, d! || 1) + deltaDays * DAY_MS);
    return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
  };
  const compareDeltaDays = isCustomRange ? -days.length : -7;
  const prevDayKeyByCurrent = new Map<string, string>();
  const validPrevDaySet = new Set<string>();
  for (const d of days) {
    const prevKey = shiftDayKey(d.dayKey, compareDeltaDays);
    prevDayKeyByCurrent.set(d.dayKey, prevKey);
    validPrevDaySet.add(prevKey);
  }

  // Deduplicate strictly by operationId so an operation is NEVER double-counted!
  const seenOps = new Set<string>();
  const buckets = new Map<string, DelayOverrunIncidentDto[]>();
  const prevCounts = new Map<string, number>();
  const weekIncidents: DelayOverrunIncidentDto[] = [];
  let previousWeekTotalIncidents = 0;

  for (const inc of incidents) {
    if (seenOps.has(inc.operationId)) continue;
    seenOps.add(inc.operationId);

    const dayKey = getRiyadhDateKey(inc.startedAt);
    if (validDaySet.has(dayKey)) {
      weekIncidents.push(inc);
      const key = `${inc.stationCode}::${dayKey}`;
      const list = buckets.get(key) ?? [];
      list.push(inc);
      buckets.set(key, list);
    }
    if (validPrevDaySet.has(dayKey)) {
      previousWeekTotalIncidents += 1;
      const prevBucketKey = `${inc.stationCode}::${dayKey}`;
      prevCounts.set(prevBucketKey, (prevCounts.get(prevBucketKey) ?? 0) + 1);
    }
  }

  let maxCellCount = 0;
  for (const list of buckets.values()) {
    if (list.length > maxCellCount) maxCellCount = list.length;
  }

  const rows: HeatmapStationRow[] = PRODUCTION_STATIONS_ORDER.map((stationCode) => {
    const cfg = DEFAULT_STATION_CONFIGS[stationCode];
    let stationTotal = 0;

    const cells: HeatmapCell[] = days.map((day) => {
      const cellIncidents = [...(buckets.get(`${stationCode}::${day.dayKey}`) ?? [])].sort(
        (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)
      );
      const count = cellIncidents.length;
      const prevKey = prevDayKeyByCurrent.get(day.dayKey) ?? day.dayKey;
      const previousWeekCount = prevCounts.get(`${stationCode}::${prevKey}`) ?? 0;
      const deltaFromPrevWeek = count - previousWeekCount;

      stationTotal += count;
      const openCount = cellIncidents.filter((i) => i.status !== "CLOSED").length;
      const closedCount = count - openCount;

      let intensityLevel: HeatmapCell["intensityLevel"] = 0;
      if (count === 1) intensityLevel = 1;
      else if (count === 2) intensityLevel = 2;
      else if (count === 3) intensityLevel = 3;
      else if (count >= 4) intensityLevel = 4;

      return {
        stationCode,
        stationNameAr: cfg.nameAr,
        dayKey: day.dayKey,
        weekdayLabelAr: day.weekdayLabelAr,
        shortDateLabelAr: day.shortDateLabelAr,
        count,
        previousWeekCount,
        deltaFromPrevWeek,
        openCount,
        closedCount,
        intensityLevel,
        incidents: cellIncidents,
      };
    });

    return {
      stationCode,
      stationNameAr: cfg.nameAr,
      stepOrder: cfg.stepOrder,
      totalCount: stationTotal,
      cells,
    };
  });

  const sortedStations = [...rows].sort((a, b) => b.totalCount - a.totalCount);
  const topStation =
    sortedStations[0] && sortedStations[0].totalCount > 0
      ? {
          stationCode: sortedStations[0].stationCode,
          stationNameAr: sortedStations[0].stationNameAr,
          count: sortedStations[0].totalCount,
        }
      : null;

  const completedInWeek = weekIncidents.filter(
    (i) => i.status === "CLOSED" && typeof i.finalOverrunMs === "number" && i.finalOverrunMs > 0
  );
  const avgCompletedOverrunMinutes =
    completedInWeek.length > 0
      ? Number(
          (
            completedInWeek.reduce((sum, i) => sum + (i.finalOverrunMs ?? 0) / 60_000, 0) /
            completedInWeek.length
          ).toFixed(1)
        )
      : null;

  const openIncidentsCount = incidents.filter((i) => i.status !== "CLOSED").length;
  const staleOver8HoursCount = staleCases.filter(
    (s) => s.inactivityMs >= 8 * 3_600_000
  ).length;

  return {
    weekOffset,
    isCustomRange,
    weekStartKey,
    weekEndKey,
    weekRangeLabelAr,
    days,
    rows,
    totalWeekIncidents: weekIncidents.length,
    previousWeekTotalIncidents,
    maxCellCount,
    topStation,
    avgCompletedOverrunMinutes,
    completedWeekIncidentsCount: completedInWeek.length,
    openIncidentsCount,
    alertsLoggedCount: alerts.length,
    staleOver8HoursCount,
  };
}

/**
 * Determines the appropriate target recipient for a simulated station alert (Section 19).
 * Never invents a fake person when no responsible operator/station exists!
 */
export function suggestAlertRecipient(door: DelayDoorRecordDto): AlertRecipientSuggestion {
  const fallbackOptions: AlertRecipientSuggestion["fallbackOptions"] = [
    ...PRODUCTION_STATIONS_ORDER.map((st) => ({
      stationCode: st as ProductionStationCode,
      labelAr: `${DEFAULT_STATION_CONFIGS[st].responsibleTeamAr} — ${DEFAULT_STATION_CONFIGS[st].leadWorkerAr}`,
    })),
    {
      stationCode: "QUALITY_CHECK",
      labelAr: "فريق فحص الجودة النهائي — م. ناصر العتيبي",
    },
    {
      stationCode: null,
      labelAr: "مكتب متابعة الإنتاج (جهة تنسيق تجريبية)",
    },
  ];

  if (door.locationKind === "station" && door.locationStation) {
    const cfg = DEFAULT_STATION_CONFIGS[door.locationStation];
    const opName = door.currentOperation?.operatorNames?.[0] ?? door.activeStop?.recordedBy;
    return {
      targetStationCode: door.locationStation,
      targetRecipientLabelAr: opName
        ? `${cfg.nameAr} — ${opName} (${cfg.responsibleTeamAr})`
        : `${cfg.responsibleTeamAr} — ${cfg.leadWorkerAr}`,
      recipientAvailable: true,
      explanationAr: `الباب حالياً داخل محطة ${cfg.nameAr} — المستلم المقترح هو العامل/الفريق المسؤول عن المحطة.`,
      fallbackOptions,
    };
  }

  if (door.locationKind === "interstation_queue" && door.locationStation) {
    const cfg = DEFAULT_STATION_CONFIGS[door.locationStation];
    return {
      targetStationCode: door.locationStation,
      targetRecipientLabelAr: `مسؤول طابور ${cfg.nameAr} — ${cfg.leadWorkerAr}`,
      recipientAvailable: true,
      explanationAr: `الباب في طابور انتظار بين محطتين — المستلم المقترح هو المحطة التالية (${cfg.nameAr}).`,
      fallbackOptions,
    };
  }

  if (door.locationKind === "quality_queue" || door.locationKind === "quality_hold") {
    return {
      targetStationCode: "QUALITY_CHECK",
      targetRecipientLabelAr: "فريق فحص الجودة النهائي — م. ناصر العتيبي",
      recipientAvailable: true,
      explanationAr: "الباب بانتظار بوابة فحص الجودة النهائي — المستلم المقترح هو فريق الجودة.",
      fallbackOptions,
    };
  }

  return {
    targetStationCode: null,
    targetRecipientLabelAr: "لم يتوفر مستلم محطة محدد — اختر جهة متابعة تجريبية",
    recipientAvailable: false,
    explanationAr:
      "لم يُحدد مسؤول محطة فعلي لهذا الموقع؛ يمكنك اختيار جهة تجريبية من القائمة لإتمام محاكاة التنبيه.",
    fallbackOptions,
  };
}

export function buildSuggestedAlertMessage(params: {
  door: DelayDoorRecordDto;
  kind: "OVERRUN" | "STALE" | "BOTH";
  thresholdHours: number;
}): string {
  const { door, kind, thresholdHours } = params;
  const loc = describeDoorLocationAr(door);

  if (kind === "BOTH") {
    return `تنبيه متابعة عاجل: الباب ${door.doorCode} (${door.orderCode}) تجاوز المدة المرجعية في ${loc} ولم يُسجل له مسح منذ أكثر من ${thresholdHours} ساعات. يرجى التحقق من موقعه وتحديث سجل التشغيل.`;
  }
  if (kind === "OVERRUN") {
    return `تنبيه متابعة: الباب ${door.doorCode} تجاوز المدة المرجعية لعملية ${loc}. يرجى مراجعة حالته وتحديث سجل التشغيل.`;
  }
  return `تنبيه متابعة: لم يُسجل مسح للباب ${door.doorCode} منذ أكثر من ${thresholdHours} ساعات (${loc}). يرجى التحقق من موقعه وحالته.`;
}

/**
 * Checks whether a recent alert was already logged for the same door within the cooldown window (Section 19 & Scenario 10).
 */
export function checkAlertCooldown(params: {
  alerts: DelayFollowUpAlertDto[];
  doorCode: string;
  cooldownMinutes?: number;
  nowMs: number;
}): AlertCooldownCheck {
  const cooldownMinutes = Math.max(
    1,
    params.cooldownMinutes ?? DEFAULT_ALERT_COOLDOWN_MINUTES
  );
  const matching = params.alerts
    .filter((a) => a.doorCode === params.doorCode)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const lastAlert = matching[0] ?? null;
  if (!lastAlert) {
    return {
      inCooldown: false,
      cooldownMinutes,
      lastAlert: null,
      minutesSinceLast: null,
      remainingMinutes: 0,
    };
  }

  const lastMs = Date.parse(lastAlert.createdAt);
  if (!Number.isFinite(lastMs)) {
    return {
      inCooldown: false,
      cooldownMinutes,
      lastAlert,
      minutesSinceLast: null,
      remainingMinutes: 0,
    };
  }

  const diffMinutes = Math.max(0, Math.floor((params.nowMs - lastMs) / 60_000));
  const inCooldown = diffMinutes < cooldownMinutes;
  return {
    inCooldown,
    cooldownMinutes,
    lastAlert,
    minutesSinceLast: diffMinutes,
    remainingMinutes: inCooldown ? Math.max(1, cooldownMinutes - diffMinutes) : 0,
  };
}

/**
 * Canonical relative deep link into Screen 06 Order 360° Detail (Section 21).
 */
export function buildOrderDetailDeepLink(params: {
  orderCode: string;
  doorCode?: string;
  role?: DelaysRoleKey;
}): string {
  const sp = new URLSearchParams();
  if (params.doorCode) sp.set("doorId", params.doorCode);
  sp.set("tab", "doors");
  if (params.role) sp.set("role", params.role);
  return `/orders/${encodeURIComponent(params.orderCode)}?${sp.toString()}`;
}

export function buildDelaysExportPayload(
  workspace: DelaysWorkspaceResponse,
  nowMs: number
) {
  const { overrunCases, staleCases, kpis } = evaluateDelayExceptions({
    doors: workspace.doors,
    scanEvents: workspace.scanEvents,
    overrunIncidents: workspace.overrunIncidents,
    staleIncidents: workspace.staleIncidents,
    alerts: workspace.alerts,
    notes: workspace.notes,
    config: workspace.config,
    nowMs,
  });

  return {
    schemaVersion: workspace.schemaVersion,
    exportedAt: new Date(nowMs).toISOString(),
    sourceScreen: "13-delays",
    currentSettings: workspace.config,
    kpiSummary: kpis,
    openOverrunIncidents: overrunCases.map((c) => ({
      incidentCode: c.openIncident?.incidentCode ?? `LIVE-OVR-${c.operationId}`,
      doorCode: c.door.doorCode,
      orderCode: c.door.orderCode,
      customerName: c.door.customerName,
      operationId: c.operationId,
      stationCode: c.stationCode,
      expectedDurationMs: c.expectedDurationMs,
      activeProcessingMs: c.activeProcessingMs,
      overrunMs: c.overrunMs,
      overrunPct: c.overrunPct,
      isStopped: c.isStopped,
      severity: c.severity.level,
      followUpStatus: c.followUpStatus,
    })),
    openStaleIncidents: staleCases.map((c) => ({
      incidentCode: c.openIncident?.incidentCode ?? `LIVE-STL-${c.door.doorCode}`,
      doorCode: c.door.doorCode,
      orderCode: c.door.orderCode,
      customerName: c.door.customerName,
      locationKind: c.locationKind,
      locationLabelAr: c.locationLabelAr,
      lastScanAt: c.lastScanAt,
      scanBasis: c.scanBasis,
      inactivityMs: c.inactivityMs,
      exceededByMs: c.exceededByMs,
      severity: c.severity.level,
      followUpStatus: c.followUpStatus,
    })),
    historicalIncidents: workspace.overrunIncidents,
    followUpAlerts: workspace.alerts,
    notes: workspace.notes,
    scanEvents: workspace.scanEvents,
  };
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildFilteredDelaysCsv(
  tab: DelayTabKey,
  overrunCases: EvaluatedOverrunCase[],
  staleCases: EvaluatedStaleCase[]
): string {
  const bom = "\uFEFF";
  if (tab === "overrun") {
    const headers = [
      "رقم الباب",
      "رقم الطلب",
      "العميل",
      "المحطة",
      "التشغيل الفعلي (د)",
      "المرجعي (د)",
      "مدة التجاوز (د)",
      "نسبة التجاوز %",
      "حالة الباب",
      "العامل",
      "الخطورة",
      "حالة المتابعة",
    ];
    const rows = overrunCases.map((c) =>
      [
        c.door.doorCode,
        c.door.orderCode,
        c.door.customerName,
        c.stationNameAr,
        Math.round(c.activeProcessingMs / 60_000),
        Math.round(c.expectedDurationMs / 60_000),
        c.overrunMinutes,
        `${c.overrunPct}%`,
        c.doorStateLabelAr,
        c.operatorName,
        c.severity.labelAr,
        c.followUpStatus,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    return bom + [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
  }

  const headers = [
    "رقم الباب",
    "رقم الطلب",
    "العميل",
    "الموقع الحالي",
    "مدة عدم المسح",
    "مدة تجاوز العتبة",
    "أساس الحساب",
    "آخر مسح",
    "العامل",
    "الخطورة",
    "حالة المتابعة",
  ];
  const rows = staleCases.map((c) =>
    [
      c.door.doorCode,
      c.door.orderCode,
      c.door.customerName,
      c.locationLabelAr,
      formatDurationAr(c.inactivityMs),
      formatDurationAr(c.exceededByMs),
      c.scanBasis === "ACTUAL_SCAN" ? "آخر مسح فعلي" : "منذ دخول الموقع (بدون مسح)",
      c.lastScanAt ? formatRiyadhDateTimeCompact(c.lastScanAt) : "لم يُسجل مسح",
      c.operatorName,
      c.severity.labelAr,
      c.followUpStatus,
    ]
      .map(escapeCsvCell)
      .join(",")
  );
  return bom + [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
}

export interface ParsedDelaysImport {
  staleThresholdHours?: number;
  historicalIncidents: Array<{
    incidentCode: string;
    doorCode: string;
    orderCode: string;
    customerName: string;
    operationId: string;
    stationCode: ProductionStationCode;
    operatorName: string | null;
    isReworkOperation: boolean;
    expectedDurationMs: number;
    startedAt: string;
    closedAt: string | null;
    finalOverrunMs: number | null;
    status: "OPEN" | "OPEN_STOPPED" | "CLOSED";
  }>;
  scanEvents: Array<{
    scanCode: string;
    doorCode: string;
    orderCode: string;
    stationCode: ProductionStationCode | "QUALITY_CHECK" | null;
    locationLabelAr: string;
    operatorName: string;
    scanType: string;
    scannedAt: string;
  }>;
  rawDoorsJson: string | null;
}

const VALID_STATIONS_SET = new Set<ProductionStationCode>(PRODUCTION_STATIONS_ORDER);

/**
 * Validates imported JSON from Screens 10 / 11 / 06 / 12 / 13 (Section 36).
 * Strictly rejects malformed JSON or invalid schemas WITHOUT mutating existing data!
 */
export function validateDelaysImportJson(
  rawJson: string
): { ok: true; data: ParsedDelaysImport } | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      errorAr: "صيغة ملف JSON غير صالحة — تعذر قراءة الملف ولم يتم تعديل البيانات الحالية.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      errorAr: "يجب أن يحتوي الملف المستورد على كائن JSON صالح.",
    };
  }

  const obj = parsed as Record<string, unknown>;
  const hasDoors =
    Array.isArray(obj.doors) ||
    Array.isArray(obj.doorUnits) ||
    Array.isArray(obj.generatedDoors);
  const hasIncidents = Array.isArray(obj.historicalIncidents);
  const hasScans = Array.isArray(obj.scanEvents);
  const hasSettings =
    obj.currentSettings && typeof obj.currentSettings === "object";

  if (!hasDoors && !hasIncidents && !hasScans && !hasSettings) {
    return {
      ok: false,
      errorAr:
        "الملف لا يحتوي على بيانات إنتاج متوافقة (doors / doorUnits / historicalIncidents / scanEvents / currentSettings).",
    };
  }

  let staleThresholdHours: number | undefined;
  if (hasSettings) {
    const s = obj.currentSettings as Record<string, unknown>;
    if (typeof s.staleThresholdHours === "number") {
      if (s.staleThresholdHours < 1 || s.staleThresholdHours > 72) {
        return {
          ok: false,
          errorAr: "عتبة الركود في الملف المستورد خارج النطاق المسموح (1–72 ساعة).",
        };
      }
      staleThresholdHours = Math.round(s.staleThresholdHours);
    }
  }

  const historicalIncidents: ParsedDelaysImport["historicalIncidents"] = [];
  if (Array.isArray(obj.historicalIncidents)) {
    for (const raw of obj.historicalIncidents) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>;
      const doorCode = typeof r.doorCode === "string" ? r.doorCode.trim() : "";
      const orderCode = typeof r.orderCode === "string" ? r.orderCode.trim() : "";
      const operationId = typeof r.operationId === "string" ? r.operationId.trim() : "";
      const stationCode = r.stationCode as ProductionStationCode;
      const startedAt = typeof r.startedAt === "string" ? r.startedAt : "";
      if (!doorCode || !orderCode || !operationId || !VALID_STATIONS_SET.has(stationCode) || !Number.isFinite(Date.parse(startedAt))) {
        return {
          ok: false,
          errorAr: "أحد سجلات حوادث التجاوز التاريخية يفتقد معرف الباب أو العملية أو المحطة الصالحة أو التاريخ.",
        };
      }
      historicalIncidents.push({
        incidentCode:
          typeof r.incidentCode === "string" && r.incidentCode.trim()
            ? r.incidentCode.trim()
            : `IMP-OVR-${operationId}`,
        doorCode,
        orderCode,
        customerName:
          typeof r.customerName === "string" ? r.customerName : "عميل مستورد",
        operationId,
        stationCode,
        operatorName: typeof r.operatorName === "string" ? r.operatorName : null,
        isReworkOperation: Boolean(r.isReworkOperation),
        expectedDurationMs:
          typeof r.expectedDurationMs === "number" && r.expectedDurationMs > 0
            ? Math.round(r.expectedDurationMs)
            : DEFAULT_STATION_CONFIGS[stationCode].referenceMinutes * 60_000,
        startedAt,
        closedAt:
          typeof r.closedAt === "string" && Number.isFinite(Date.parse(r.closedAt))
            ? r.closedAt
            : null,
        finalOverrunMs:
          typeof r.finalOverrunMs === "number" && r.finalOverrunMs >= 0
            ? Math.round(r.finalOverrunMs)
            : null,
        status:
          r.status === "OPEN" || r.status === "OPEN_STOPPED" || r.status === "CLOSED"
            ? r.status
            : "CLOSED",
      });
    }
  }

  const scanEvents: ParsedDelaysImport["scanEvents"] = [];
  if (Array.isArray(obj.scanEvents)) {
    for (const raw of obj.scanEvents) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>;
      const doorCode = typeof r.doorCode === "string" ? r.doorCode.trim() : "";
      const scannedAt = typeof r.scannedAt === "string" ? r.scannedAt : "";
      if (!doorCode || !Number.isFinite(Date.parse(scannedAt))) {
        return {
          ok: false,
          errorAr: "أحد سجلات المسح المستوردة غير صالح (مفقود doorCode أو scannedAt).",
        };
      }
      const rawSt = r.stationCode;
      const stationCode: ProductionStationCode | "QUALITY_CHECK" | null =
        rawSt === "QUALITY_CHECK" || VALID_STATIONS_SET.has(rawSt as ProductionStationCode)
          ? (rawSt as ProductionStationCode | "QUALITY_CHECK")
          : null;
      scanEvents.push({
        scanCode:
          typeof r.scanCode === "string" && r.scanCode.trim()
            ? r.scanCode.trim()
            : `IMP-SCN-${doorCode}-${Date.parse(scannedAt)}`,
        doorCode,
        orderCode: typeof r.orderCode === "string" ? r.orderCode : "ORD-IMPORTED",
        stationCode,
        locationLabelAr:
          typeof r.locationLabelAr === "string" ? r.locationLabelAr : "موقع مستورد",
        operatorName:
          typeof r.operatorName === "string" ? r.operatorName : "مشغل مستورد",
        scanType:
          typeof r.scanType === "string" ? r.scanType : "LOCATION_VERIFY",
        scannedAt,
      });
    }
  }

  return {
    ok: true,
    data: {
      staleThresholdHours,
      historicalIncidents,
      scanEvents,
      rawDoorsJson: hasDoors ? rawJson : null,
    },
  };
}
