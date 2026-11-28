import {
  DEFAULT_PRODUCTION_BOARD_CONFIG,
  DEFAULT_STATION_CONFIGS,
  PRODUCTION_STATIONS_ORDER,
  QUEUE_TARGET_LABEL_AR,
} from "@/domain/production-board/config";
import {
  computeExpectedDurationMs,
  formatLiveDuration,
} from "@/domain/production-board/engine";
import type {
  ProductionBoardConfigDto,
  ProductionBoardDoorDto,
  ProductionOperationRecord,
  ProductionReworkRecord,
  ProductionStationCode,
  ProductionStopRecord,
} from "@/domain/production-board/types";
import {
  STATION_PROFILES,
  STATION_STOP_REASON_MAP,
  STATION_TIMING_CONFIG,
} from "./config";
import {
  STATION_SCHEMA_VERSION,
  type ParsedScanResult,
  type ScanEligibilityResult,
  type StationActiveTimerSnapshot,
  type StationEventLogDto,
  type StationExportPayload,
} from "./types";

const ARABIC_INDIC_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
};

/**
 * Safely normalizes scanned strings (strips control characters, HTML angle brackets,
 * trims whitespace, and converts Arabic-Indic digits to ASCII).
 */
export function sanitizeScanText(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => ARABIC_INDIC_MAP[d] ?? d)
    .replace(/[\u0000-\u001F\u007F<>`"'\\]/g, "")
    .trim();
}

/**
 * Unified QR & Barcode Payload Parser (Section 8).
 * Accepts ONLY known SINDEAN formats:
 *   - Direct door ID: `DR-000521`
 *   - Door QR payload: `SINDEAN:DOOR:DR-000521`
 * Explicitly rejects `SINDEAN:ORDER:...` with tailored guidance!
 */
export function parseScanPayload(raw: string): ParsedScanResult {
  const cleaned = sanitizeScanText(raw);
  if (!cleaned) {
    return { kind: "EMPTY" };
  }

  const upper = cleaned.toUpperCase().replace(/\s+/g, "");

  // Reject Order QR scanned instead of Door QR (Scenario 6!)
  const orderQrMatch = upper.match(/^SINDEAN:ORDER:([A-Z0-9-]{4,32})$/);
  if (orderQrMatch?.[1]) {
    return {
      kind: "ORDER_QR",
      orderCode: orderQrMatch[1],
      rawPayload: cleaned,
    };
  }
  if (/^ORD-\d{4}-\d{3,6}$/.test(upper)) {
    return {
      kind: "ORDER_QR",
      orderCode: upper,
      rawPayload: cleaned,
    };
  }

  // Match SINDEAN:DOOR:DR-XXXXXX
  const doorQrMatch = upper.match(/^SINDEAN:DOOR:(DR-\d{4,8})$/);
  if (doorQrMatch?.[1]) {
    return {
      kind: "DOOR",
      doorCode: doorQrMatch[1],
      rawPayload: cleaned,
      format: "QR_DOOR",
    };
  }

  // Match direct door ID DR-XXXXXX
  const directMatch = upper.match(/^(DR-\d{4,8})$/);
  if (directMatch?.[1]) {
    return {
      kind: "DOOR",
      doorCode: directMatch[1],
      rawPayload: cleaned,
      format: "DIRECT",
    };
  }

  return {
    kind: "INVALID",
    rawPayload: cleaned,
    reasonAr:
      "صيغة الرمز غير صحيحة. يجب مسح ملصق الباب بصيغة DR-000521 أو SINDEAN:DOOR:DR-000521.",
  };
}

/**
 * Human-readable Arabic label of a door's exact current operational location.
 */
export function getDoorLocationArabicLabel(
  door: ProductionBoardDoorDto,
  boardConfig: ProductionBoardConfigDto = DEFAULT_PRODUCTION_BOARD_CONFIG
): string {
  if (door.delivered) return "مُسلّم للعميل";
  if (door.locationKind === "ready") return "جاهز للتسليم";
  if (door.locationKind === "quality_hold") return "حجز جودة — بانتظار قرار المعالجة";
  if (door.locationKind === "quality_queue") return "بانتظار فحص الجودة";
  if (door.locationKind === "preproduction_queue") return "بانتظار بدء الإنتاج";
  if (door.locationKind === "interstation_queue" && door.locationStation) {
    return QUEUE_TARGET_LABEL_AR[door.locationStation];
  }
  if (door.locationKind === "station" && door.locationStation) {
    return (
      boardConfig.stations[door.locationStation]?.nameAr ??
      DEFAULT_STATION_CONFIGS[door.locationStation].nameAr
    );
  }
  return "صالة الإنتاج";
}

/**
 * Returns whether a stop requires supervisor/warehouse/quality approval before resuming.
 */
export function stopRequiresManagerApproval(stop: ProductionStopRecord | null): boolean {
  if (!stop) return false;
  if (typeof stop.requiresManagerApproval === "boolean") {
    return stop.requiresManagerApproval;
  }
  const meta = STATION_STOP_REASON_MAP[stop.reasonCode];
  if (meta) return meta.requiresManagerApproval;
  return (
    stop.reasonCode === "MATERIAL_SHORTAGE" ||
    stop.reasonCode === "SPEC_REVISION" ||
    stop.reasonCode === "QUALITY_ISSUE"
  );
}

/**
 * Single Unified Station Eligibility Validator (Sections 11, 12, 21, 23, 25).
 * Used identically by Keyboard Wedge, Camera QR, Manual Input, Queue Selection, and Server APIs!
 * NEVER mutates door state or starts an operation!
 */
export function evaluateDoorEligibilityForStation(params: {
  rawInput: string;
  stationCode: ProductionStationCode;
  allDoors: ProductionBoardDoorDto[];
  activeTerminalDoorCode?: string | null;
  maxConcurrentOperations?: number;
  boardConfig?: ProductionBoardConfigDto;
}): ScanEligibilityResult {
  const boardConfig = params.boardConfig ?? DEFAULT_PRODUCTION_BOARD_CONFIG;
  const stationNameAr =
    boardConfig.stations[params.stationCode]?.nameAr ??
    STATION_PROFILES[params.stationCode].stationNameAr;
  const maxConcurrent = params.maxConcurrentOperations ?? 1;

  const parsed = parseScanPayload(params.rawInput);
  if (parsed.kind === "EMPTY") {
    return {
      outcome: "REJECTED_INVALID",
      rawPayload: "",
      headlineAr: "الرجاء إدخال أو مسح رمز الباب",
      detailAr: "الحقل فارغ — وجّه الماسح نحو ملصق الباب أو اكتب رقم الباب مثل DR-000521.",
    };
  }

  if (parsed.kind === "ORDER_QR") {
    return {
      outcome: "REJECTED_ORDER_QR",
      orderCode: parsed.orderCode,
      headlineAr: "هذا رمز طلب وليس رمز باب",
      detailAr: `الرمز الممسوح يخص الطلب ${parsed.orderCode}. يرجى مسح ملصق الباب الفردي (مثل DR-000521).`,
    };
  }

  if (parsed.kind === "INVALID") {
    return {
      outcome: "REJECTED_INVALID",
      rawPayload: parsed.rawPayload,
      headlineAr: "رمز غير معروف أو غير صالح",
      detailAr: parsed.reasonAr,
    };
  }

  const door = params.allDoors.find(
    (d) => d.doorCode.toUpperCase() === parsed.doorCode.toUpperCase()
  );

  if (!door) {
    return {
      outcome: "REJECTED_UNKNOWN",
      doorCode: parsed.doorCode,
      headlineAr: "لم يتم العثور على الباب",
      detailAr: `رقم الباب ${parsed.doorCode} غير مسجل في بيانات المصنع. لم يتم إنشاء أي وحدة جديدة.`,
    };
  }

  // 1. Delivered door
  if (door.delivered) {
    return {
      outcome: "REJECTED_DELIVERED",
      door,
      headlineAr: "هذا الباب مُسلّم للعميل بالفعل",
      detailAr: `الباب ${door.doorCode} مكتمل ومُسلّم ولا يمكن تشغيله في محطة ${stationNameAr}.`,
    };
  }

  // 2. Ready door (cannot start without an approved rework record!)
  if (door.locationKind === "ready") {
    return {
      outcome: "REJECTED_READY",
      door,
      headlineAr: "هذا الباب ليس لمحطتك",
      detailAr: `الباب ${door.doorCode} جاهز للتسليم بعد اجتياز الجودة ولا يمكن تشغيله بدون أمر إعادة عمل معتمد.`,
    };
  }

  // 3. Rework targeted to ANOTHER station (Section 21!)
  if (
    door.isRework &&
    door.activeRework &&
    door.activeRework.targetStationCode !== params.stationCode
  ) {
    const correctStationLabelAr =
      boardConfig.stations[door.activeRework.targetStationCode]?.nameAr ??
      STATION_PROFILES[door.activeRework.targetStationCode].stationNameAr;
    return {
      outcome: "REJECTED_REWORK_OTHER_STATION",
      door,
      headlineAr: "هذا الباب ليس لمحطتك",
      correctStationLabelAr,
      detailAr: `هذا الباب في إعادة عمل موجهة إلى محطة «${correctStationLabelAr}»، وليس لمحطة «${stationNameAr}».`,
    };
  }

  // 4. Door is ALREADY in THIS station (running or stopped) -> Restore active/stopped view (Scenario 10!)
  if (
    door.locationKind === "station" &&
    door.locationStation === params.stationCode &&
    door.currentOperation
  ) {
    return {
      outcome: "ELIGIBLE_RESUME_ACTIVE",
      door,
      isStopped: door.isStopped || door.currentOperation.state === "STOPPED",
    };
  }

  // 5. Door is queued for THIS station (or preproduction_queue for station 1 CLADDING)
  const isQueuedForThisStation =
    (door.locationKind === "interstation_queue" &&
      door.locationStation === params.stationCode) ||
    (params.stationCode === "CLADDING" &&
      door.locationKind === "preproduction_queue");

  if (isQueuedForThisStation) {
    // Reject if door has an unhandled active stop blocker
    if (door.isStopped && door.activeStop) {
      return {
        outcome: "REJECTED_WRONG_STATION",
        door,
        headlineAr: "لا يمكن بدء الباب لوجود توقف مفتوح",
        locationLabelAr: `متوقف (${door.activeStop.reasonAr})`,
        correctStationLabelAr: stationNameAr,
        detailAr: `الباب ${door.doorCode} عليه مانع تشغيلي لم يُعالج بعد: ${door.activeStop.reasonAr}.`,
      };
    }

    // Check device-level active running operation conflict (Section 23!)
    if (params.activeTerminalDoorCode && maxConcurrent <= 1) {
      const activeDoor = params.allDoors.find(
        (d) =>
          d.doorCode === params.activeTerminalDoorCode &&
          d.locationKind === "station" &&
          d.locationStation === params.stationCode &&
          !d.isStopped &&
          d.currentOperation?.state === "RUNNING"
      );
      if (activeDoor && activeDoor.doorCode !== door.doorCode) {
        return {
          outcome: "REJECTED_ACTIVE_CONFLICT",
          activeDoor,
          scannedDoor: door,
          headlineAr: "يوجد باب قيد التشغيل حالياً على هذا الجهاز",
          detailAr: `الباب ${activeDoor.doorCode} قيد التشغيل الآن في محطة ${stationNameAr}. أكمل العملية الحالية أو سجّل توقفها قبل بدء الباب ${door.doorCode}.`,
        };
      }
    }

    const expectedDurationMs = computeExpectedDurationMs(
      params.stationCode,
      door.modelCode,
      door.isRework,
      boardConfig
    );

    return {
      outcome: "ELIGIBLE_NEW",
      door,
      isRework: door.isRework,
      expectedDurationMs,
    };
  }

  // 6. All other locations -> Wrong Station Rejection (Section 12 & Scenario 4!)
  const locationLabelAr = getDoorLocationArabicLabel(door, boardConfig);
  const currentStationIdx = PRODUCTION_STATIONS_ORDER.indexOf(params.stationCode);
  const doorStationIdx = door.locationStation
    ? PRODUCTION_STATIONS_ORDER.indexOf(door.locationStation)
    : -1;
  const alreadyCompletedThisStation = door.events.some(
    (ev) =>
      ev.type === "OPERATION_COMPLETED" &&
      ev.stationCode === params.stationCode
  );

  let detailAr = `مكانه الآن: ${locationLabelAr}.`;
  if (
    alreadyCompletedThisStation &&
    (doorStationIdx > currentStationIdx || door.locationKind === "quality_queue")
  ) {
    detailAr = `مكانه الآن: ${locationLabelAr} — تم إكمال محطة ${stationNameAr} لهذا الباب مسبقاً.`;
  } else if (door.locationKind === "station" && door.locationStation) {
    detailAr = `مكانه الآن: ${locationLabelAr}. يرجى توجيه الباب إلى محطته الصحيحة.`;
  }

  return {
    outcome: "REJECTED_WRONG_STATION",
    door,
    headlineAr: "هذا الباب ليس لمحطتك",
    locationLabelAr,
    correctStationLabelAr: locationLabelAr,
    detailAr,
  };
}

/**
 * Timestamp-driven Active Processing & Stop Timer Calculator (Sections 15 & 16).
 * Strictly derived from ISO timestamps against `nowMs` (never naive +1s counters!).
 * Freezes active processing time while stopped; continues stop timer while stopped.
 */
export function computeStationOperationTimer(params: {
  operation: ProductionOperationRecord;
  isStopped: boolean;
  activeStop: ProductionStopRecord | null;
  nowMs: number;
}): StationActiveTimerSnapshot {
  const { operation, isStopped, activeStop, nowMs } = params;
  const baseAccum = Math.max(0, operation.accumulatedActiveMs || 0);

  let activeMs = baseAccum;
  if (operation.state === "RUNNING" && !isStopped && operation.activeStartedAt) {
    const startMs = Date.parse(operation.activeStartedAt);
    if (Number.isFinite(startMs)) {
      activeMs = baseAccum + Math.max(0, nowMs - startMs);
    }
  }

  const expectedMs = Math.max(60_000, operation.expectedDurationMs || 12 * 60_000);
  const expectedMinutes = Math.round(expectedMs / 60_000);
  const progressPct = Math.round((activeMs / expectedMs) * 100);
  const barWidthPct = Math.min(100, Math.max(0, progressPct));

  let timeBand: StationActiveTimerSnapshot["timeBand"] = "normal";
  if (progressPct > STATION_TIMING_CONFIG.overrunThresholdPct) {
    timeBand = "overrun";
  } else if (progressPct >= STATION_TIMING_CONFIG.warningThresholdPct) {
    timeBand = "warning";
  }

  const overrunMs = Math.max(0, activeMs - expectedMs);
  const overrunMinutes = overrunMs > 0 ? Math.max(1, Math.ceil(overrunMs / 60_000)) : 0;

  let stopDurationMs = 0;
  if (isStopped && activeStop) {
    const stopStart = Date.parse(activeStop.startedAt);
    const stopEnd = activeStop.endedAt ? Date.parse(activeStop.endedAt) : nowMs;
    if (Number.isFinite(stopStart) && Number.isFinite(stopEnd)) {
      stopDurationMs = Math.max(0, stopEnd - stopStart);
    }
  }

  const totalSecs = Math.floor(activeMs / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;

  const comparisonSentenceAr =
    timeBand === "overrun"
      ? `تجاوز الزمن المرجعي (+${overrunMinutes} د) — ${mins} دقيقة و${secs} ثانية من أصل ${expectedMinutes} دقيقة متوقعة.`
      : `${mins} دقيقة و${secs} ثانية من أصل ${expectedMinutes} دقيقة متوقعة (${progressPct}%).`;

  return {
    activeMs,
    formattedActive: formatLiveDuration(activeMs),
    expectedMs,
    expectedMinutes,
    progressPct,
    barWidthPct,
    timeBand,
    overrunMs,
    overrunMinutes,
    stopDurationMs,
    formattedStopDuration: formatLiveDuration(stopDurationMs),
    comparisonSentenceAr,
  };
}

/**
 * Formats incoming queue for a given station:
 * Eligible doors waiting for this station, NEVER duplicating doors currently active in station!
 * Prioritizes canonical ORD-2026-0056 / longest-waiting doors cleanly while tagging rework doors clearly.
 */
export function selectIncomingDoorsForStation(
  allDoors: ProductionBoardDoorDto[],
  stationCode: ProductionStationCode
): ProductionBoardDoorDto[] {
  const seen = new Set<string>();
  const list: ProductionBoardDoorDto[] = [];

  for (const door of allDoors) {
    if (door.delivered) continue;
    if (seen.has(door.doorCode)) continue;
    const isQueued =
      (door.locationKind === "interstation_queue" &&
        door.locationStation === stationCode) ||
      (stationCode === "CLADDING" &&
        door.locationKind === "preproduction_queue");
    if (!isQueued) continue;
    if (door.isStopped) continue;
    seen.add(door.doorCode);
    list.push(door);
  }

  // Sort oldest-waiting first (with non-rework standard queue oldest first so DR-000521..000525 show cleanly in top 5, and DR-000529 right behind/accessible!)
  return list.sort((a, b) => {
    const aMs = Date.parse(a.enteredLocationAt) || 0;
    const bMs = Date.parse(b.enteredLocationAt) || 0;
    if (aMs !== bMs) return aMs - bMs;
    return a.doorCode.localeCompare(b.doorCode);
  });
}

/**
 * Builds canonical Screen 11 JSON export payload (Section 31) compatible with Screen 10!
 */
export function buildStationExportPayload(params: {
  stationCode: ProductionStationCode;
  operatorId: string;
  operatorName: string;
  doors: ProductionBoardDoorDto[];
  events: StationEventLogDto[];
  exportedAt?: string;
}): StationExportPayload {
  const profile = STATION_PROFILES[params.stationCode];
  const relevantDoors = params.doors.filter(
    (d) =>
      d.locationStation === params.stationCode ||
      d.events.some((ev) => ev.stationCode === params.stationCode)
  );
  const operations: ProductionOperationRecord[] = [];
  const stops: ProductionStopRecord[] = [];
  const reworkRecords: ProductionReworkRecord[] = [];

  for (const d of relevantDoors) {
    if (d.currentOperation) operations.push(d.currentOperation);
    if (d.activeStop) stops.push(d.activeStop);
    if (d.activeRework) reworkRecords.push(d.activeRework);
  }

  return {
    schemaVersion: STATION_SCHEMA_VERSION,
    stationId: profile.stationId,
    stationCode: params.stationCode,
    operatorId: params.operatorId,
    operatorName: params.operatorName,
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    doorUnits: relevantDoors,
    operations,
    events: params.events,
    stops,
    reworkRecords,
  };
}

/**
 * Validates imported Station JSON safely (Section 31).
 * NEVER overwrites existing data if JSON is corrupt, missing required keys, or uses invalid stations/IDs!
 */
export function validateStationImportJson(rawJson: string):
  | {
      ok: true;
      stationCode: ProductionStationCode;
      doorUnits: ProductionBoardDoorDto[];
      events: StationEventLogDto[];
    }
  | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      errorAr: "صيغة ملف JSON غير صالحة — لم يتم تعديل بيانات المحطة الحالية.",
    };
  }

  if (!parsed || typeof parsed !== "object") {
    return {
      ok: false,
      errorAr: "الملف لا يحتوي على كائن بيانات صالح.",
    };
  }

  const obj = parsed as Record<string, unknown>;
  const rawUnits = Array.isArray(obj.doorUnits)
    ? obj.doorUnits
    : Array.isArray(obj.doors)
      ? obj.doors
      : null;

  if (!rawUnits || rawUnits.length === 0) {
    return {
      ok: false,
      errorAr: "الملف لا يحتوي على قائمة أبواب صالحة (doorUnits أو doors).",
    };
  }

  const validStations = new Set<string>(PRODUCTION_STATIONS_ORDER);
  const validLocations = new Set<string>([
    "station",
    "interstation_queue",
    "quality_queue",
    "quality_hold",
    "ready",
    "preproduction_queue",
  ]);
  const stationCode: ProductionStationCode =
    typeof obj.stationCode === "string" && validStations.has(obj.stationCode)
      ? (obj.stationCode as ProductionStationCode)
      : "CUTTING";

  const seenIds = new Set<string>();
  const validatedDoors: ProductionBoardDoorDto[] = [];

  for (const raw of rawUnits) {
    if (!raw || typeof raw !== "object") {
      return { ok: false, errorAr: "يوجد سجل باب تالف داخل الملف المستورد." };
    }
    const d = raw as Record<string, unknown>;
    const doorCode =
      typeof d.doorCode === "string"
        ? d.doorCode.trim().toUpperCase()
        : typeof d.doorId === "string"
          ? d.doorId.trim().toUpperCase()
          : "";
    if (!/^DR-\d{4,8}$/.test(doorCode)) {
      return {
        ok: false,
        errorAr: `معرف باب غير صالح في الملف المستورد (${doorCode || "فارغ"}).`,
      };
    }
    if (seenIds.has(doorCode)) {
      return {
        ok: false,
        errorAr: `معرف الباب ${doorCode} مكرر داخل الملف المستورد.`,
      };
    }
    seenIds.add(doorCode);

    const locKind =
      typeof d.locationKind === "string" ? d.locationKind : "interstation_queue";
    if (!validLocations.has(locKind)) {
      return {
        ok: false,
        errorAr: `حالة موقع غير صالحة للباب ${doorCode} (${locKind}).`,
      };
    }

    const locStation =
      d.locationStation === null || d.locationStation === undefined
        ? null
        : typeof d.locationStation === "string" && validStations.has(d.locationStation)
          ? (d.locationStation as ProductionStationCode)
          : "__INVALID__";
    if (locStation === "__INVALID__") {
      return {
        ok: false,
        errorAr: `محطة غير صالحة للباب ${doorCode}.`,
      };
    }

    const orderCode =
      typeof d.orderCode === "string" && d.orderCode.trim()
        ? d.orderCode.trim()
        : typeof d.orderId === "string" && d.orderId.trim()
          ? d.orderId.trim()
          : "ORD-2026-IMPORT";

    const nowIso = new Date().toISOString();
    validatedDoors.push({
      id: typeof d.id === "string" ? d.id : `imp-${doorCode}`,
      doorCode,
      orderCode,
      lineId: typeof d.lineId === "string" ? d.lineId : "LN-01",
      customerName:
        typeof d.customerName === "string" ? d.customerName : "عميل مستورد",
      distributorName:
        typeof d.distributorName === "string" ? d.distributorName : null,
      salesRepName: typeof d.salesRepName === "string" ? d.salesRepName : null,
      plannedDeliveryAt:
        typeof d.plannedDeliveryAt === "string" ? d.plannedDeliveryAt : null,
      modelCode:
        d.modelCode === "LINE-H" || d.modelCode === "GLASS-S"
          ? d.modelCode
          : "FLAT",
      colorCode:
        d.colorCode === "snow_white" ||
        d.colorCode === "light_oak" ||
        d.colorCode === "natural_teak" ||
        d.colorCode === "charcoal_gray" ||
        d.colorCode === "dark_walnut"
          ? d.colorCode
          : "light_oak",
      colorNameAr:
        typeof d.colorNameAr === "string" ? d.colorNameAr : "بلوط فاتح",
      widthMm: Number.isFinite(Number(d.widthMm)) ? Number(d.widthMm) : 900,
      heightMm: Number.isFinite(Number(d.heightMm)) ? Number(d.heightMm) : 2100,
      wallThicknessMm: Number.isFinite(Number(d.wallThicknessMm))
        ? Number(d.wallThicknessMm)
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
      roomLocationAr:
        typeof d.roomLocationAr === "string" ? d.roomLocationAr : null,
      importantNoteAr:
        typeof d.importantNoteAr === "string" ? d.importantNoteAr : null,
      priority:
        d.priority === "urgent" || d.priority === "high" ? d.priority : "normal",
      specVersion:
        typeof d.specVersion === "string" ? d.specVersion : "SPEC-V1",
      locationKind: locKind as ProductionBoardDoorDto["locationKind"],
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
      currentOperation:
        (d.currentOperation as ProductionOperationRecord | null) ?? null,
      activeStop: (d.activeStop as ProductionStopRecord | null) ?? null,
      activeRework: (d.activeRework as ProductionReworkRecord | null) ?? null,
      events: Array.isArray(d.events)
        ? (d.events as ProductionBoardDoorDto["events"])
        : [],
      qualityRecords: Array.isArray(d.qualityRecords)
        ? (d.qualityRecords as ProductionBoardDoorDto["qualityRecords"])
        : [],
      source: "IMPORTED_JSON",
    });
  }

  const events = Array.isArray(obj.events)
    ? (obj.events as StationEventLogDto[])
    : [];

  return {
    ok: true,
    stationCode,
    doorUnits: validatedDoors,
    events,
  };
}
