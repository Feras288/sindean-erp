import { Prisma, type StationTerminalEvent } from "@prisma/client";
import { seedProductionBoardData } from "../../../prisma/seed-production-board";
import {
  getNextStationCode,
  QUEUE_TARGET_LABEL_AR,
} from "@/domain/production-board/config";
import { computeExpectedDurationMs } from "@/domain/production-board/engine";
import type {
  ProductionBoardDoorDto,
  ProductionEventRecord,
  ProductionLocationKind,
  ProductionOperationRecord,
  ProductionReworkRecord,
  ProductionStationCode,
  ProductionStopRecord,
} from "@/domain/production-board/types";
import {
  STATION_EVENT_LABELS_AR,
  STATION_PROFILES,
  STATION_STOP_REASON_MAP,
  STATION_TERMINAL_ROLES,
} from "@/domain/station/config";
import {
  evaluateDoorEligibilityForStation,
  selectIncomingDoorsForStation,
  stopRequiresManagerApproval,
  validateStationImportJson,
} from "@/domain/station/engine";
import {
  STATION_SCHEMA_VERSION,
  type ScanEligibilityResult,
  type StationEventLogDto,
  type StationEventType,
  type StationScanInputMethod,
  type StationStopReasonCode,
  type StationTerminalRoleKey,
  type StationWorkspaceResponse,
} from "@/domain/station/types";
import { prisma } from "./prisma";
import { runLifecycleJobs } from "./lifecycle-outbox";
import { getProductionBoardWorkspace } from "./production-board-service";
import { checkStationWorkerAccessFromDb, IamUsersServiceError } from "./users-service";

export class StationServiceError extends Error {
  statusCode: number;
  code?: string;
  constructor(message: string, statusCode = 400, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type StationActionPayload =
  | {
      action: "SCAN_VERIFY";
      stationCode: ProductionStationCode;
      role: StationTerminalRoleKey;
      rawInput: string;
      inputMethod?: StationScanInputMethod;
      activeTerminalDoorCode?: string | null;
      operatorName?: string;
      operatorUserId?: string;
    }
  | {
      action: "START_OPERATION";
      stationCode: ProductionStationCode;
      role: StationTerminalRoleKey;
      doorCode: string;
      activeTerminalDoorCode?: string | null;
      operatorName?: string;
      operatorUserId?: string;
    }
  | {
      action: "COMPLETE_OPERATION";
      stationCode: ProductionStationCode;
      role: StationTerminalRoleKey;
      doorCode: string;
      operatorName?: string;
      operatorUserId?: string;
    }
  | {
      action: "REPORT_PROBLEM";
      stationCode: ProductionStationCode;
      role: StationTerminalRoleKey;
      doorCode: string;
      reasonCode: StationStopReasonCode;
      noteAr?: string;
      operatorName?: string;
      operatorUserId?: string;
    }
  | {
      action: "RESUME_OPERATION";
      stationCode: ProductionStationCode;
      role: StationTerminalRoleKey;
      doorCode: string;
      resolutionNoteAr: string;
      operatorName?: string;
      operatorUserId?: string;
    }
  | {
      action: "ESCALATE_STOP";
      stationCode: ProductionStationCode;
      role: StationTerminalRoleKey;
      doorCode: string;
      noteAr?: string;
      operatorName?: string;
      operatorUserId?: string;
    }
  | {
      action: "DEMO_TRIGGER_OVERRUN";
      stationCode: ProductionStationCode;
      role: StationTerminalRoleKey;
      doorCode?: string;
      overrunExtraMinutes?: number;
    }
  | {
      action: "IMPORT_JSON";
      stationCode: ProductionStationCode;
      role: StationTerminalRoleKey;
      rawJson: string;
    }
  | {
      action: "RESET_DEMO_DATA";
      stationCode: ProductionStationCode;
      role: StationTerminalRoleKey;
    };

function mapStationEventRow(row: StationTerminalEvent): StationEventLogDto {
  const eventType = row.eventType as StationEventType;
  return {
    eventId: row.eventCode,
    eventType,
    eventLabelAr: STATION_EVENT_LABELS_AR[eventType] ?? row.eventType,
    doorCode: row.doorCode,
    orderCode: row.orderCode,
    stationCode: row.stationCode as ProductionStationCode,
    operatorId: row.operatorId,
    operatorName: row.operatorName,
    timestamp: row.occurredAt.toISOString(),
    relatedOperationId: row.relatedOperationId,
    rawScanPayload: row.rawScanPayload,
    details:
      row.detailsJson && typeof row.detailsJson === "object"
        ? (row.detailsJson as Record<string, unknown>)
        : null,
  };
}

function makeUniqueCode(prefix: string): string {
  const rnd = Math.floor(Math.random() * 9000 + 1000);
  return `${prefix}-${Date.now()}-${rnd}`;
}

async function recordStationEvent(params: {
  stationCode: ProductionStationCode;
  operatorId: string;
  operatorName: string;
  eventType: StationEventType;
  doorCode?: string | null;
  orderCode?: string | null;
  relatedOperationId?: string | null;
  rawScanPayload?: string | null;
  details?: Record<string, unknown> | null;
}): Promise<StationEventLogDto> {
  const row = await prisma.stationTerminalEvent.create({
    data: {
      eventCode: makeUniqueCode("STEVT"),
      stationCode: params.stationCode,
      operatorId: params.operatorId,
      operatorName: params.operatorName,
      eventType: params.eventType,
      doorCode: params.doorCode ?? null,
      orderCode: params.orderCode ?? null,
      relatedOperationId: params.relatedOperationId ?? null,
      rawScanPayload: params.rawScanPayload ?? null,
      detailsJson: params.details
        ? (params.details as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      source: "LIVE_STATION",
    },
  });
  return mapStationEventRow(row);
}

/**
 * Atomically persists a ProductionBoardDoor transition with optimistic concurrency locking
 * (`version` compare-and-swap), mirrors progress to `WorkOrderUnit`, and appends
 * `StationTerminalEvent` inside ONE single PostgreSQL `$transaction` (P1-4 hardening).
 *
 * If two shop-floor scans or transitions race on the same door simultaneously, the loser
 * gets `count === 0` and rolls back cleanly with HTTP `409 CONCURRENT_DOOR_MODIFICATION`
 * without losing events or desyncing WorkOrderUnit.
 */
async function commitDoorTransitionAtomic(params: {
  doorCode: string;
  expectedVersion: number;
  updatedDoor: ProductionBoardDoorDto;
  workOrderMirror?: {
    stationCode: ProductionStationCode | "QUALITY_CHECK";
    productionState: "QUEUED" | "IN_PROGRESS" | "COMPLETED";
    isHeld: boolean;
    holdReason?: string | null;
    isRework?: boolean;
  } | null;
  stationEvent?: {
    stationCode: ProductionStationCode;
    operatorId: string;
    operatorName: string;
    eventType: StationEventType;
    doorCode?: string | null;
    orderCode?: string | null;
    relatedOperationId?: string | null;
    rawScanPayload?: string | null;
    details?: Record<string, unknown> | null;
  } | null;
}): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.productionBoardDoor.updateMany({
      where: {
        doorCode: params.doorCode,
        version: params.expectedVersion,
      },
      data: {
        locationKind: params.updatedDoor.locationKind,
        locationStation: params.updatedDoor.locationStation,
        enteredLocationAt: new Date(params.updatedDoor.enteredLocationAt),
        lastProgressAt: new Date(params.updatedDoor.lastProgressAt),
        lastScanAt: new Date(params.updatedDoor.lastProgressAt),
        isStopped: params.updatedDoor.isStopped,
        isRework: params.updatedDoor.isRework,
        qualityStatus: params.updatedDoor.qualityStatus,
        delivered: params.updatedDoor.delivered,
        currentOperationJson: params.updatedDoor.currentOperation
          ? (params.updatedDoor.currentOperation as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        activeStopJson: params.updatedDoor.activeStop
          ? (params.updatedDoor.activeStop as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        activeReworkJson: params.updatedDoor.activeRework
          ? (params.updatedDoor.activeRework as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        eventsJson: params.updatedDoor.events as unknown as Prisma.InputJsonValue,
        qualityRecordsJson:
          params.updatedDoor.qualityRecords as unknown as Prisma.InputJsonValue,
        version: { increment: 1 },
      },
    });

    if (updated.count !== 1) {
      throw new StationServiceError(
        `تعارض تحديث متزامن للباب ${params.doorCode} — تم تعديل حالة هذا الباب من مسح أو محطة أخرى للتو. يرجى إعادة المسح.`,
        409,
        "CONCURRENT_DOOR_MODIFICATION"
      );
    }

    if (params.workOrderMirror) {
      await tx.workOrderUnit.updateMany({
        where: { doorCode: params.doorCode },
        data: {
          currentStation: params.workOrderMirror.stationCode,
          productionState: params.workOrderMirror.productionState,
          isHeld: params.workOrderMirror.isHeld,
          holdReason: params.workOrderMirror.holdReason ?? null,
          ...(typeof params.workOrderMirror.isRework === "boolean"
            ? { isRework: params.workOrderMirror.isRework }
            : {}),
          lastEventAt: new Date(),
        },
      });
    }

    if (params.stationEvent) {
      await tx.stationTerminalEvent.create({
        data: {
          eventCode: makeUniqueCode("STEVT"),
          stationCode: params.stationEvent.stationCode,
          operatorId: params.stationEvent.operatorId,
          operatorName: params.stationEvent.operatorName,
          eventType: params.stationEvent.eventType,
          doorCode: params.stationEvent.doorCode ?? null,
          orderCode: params.stationEvent.orderCode ?? null,
          relatedOperationId: params.stationEvent.relatedOperationId ?? null,
          rawScanPayload: params.stationEvent.rawScanPayload ?? null,
          detailsJson: params.stationEvent.details
            ? (params.stationEvent.details as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          source: "LIVE_STATION",
        },
      });
    }

    return params.expectedVersion + 1;
  });
}

export async function getStationWorkspace(params: {
  stationCode: ProductionStationCode;
  role: StationTerminalRoleKey;
}): Promise<StationWorkspaceResponse> {
  const roleMeta =
    STATION_TERMINAL_ROLES[params.role] ?? STATION_TERMINAL_ROLES.station_worker;
  const profile = STATION_PROFILES[params.stationCode] ?? STATION_PROFILES.CUTTING;

  // Load shared Production Board database (guarantees auto-seed + WorkOrder reconciliation!)
  const boardWs = await getProductionBoardWorkspace("production_manager");
  const stRefMinutes =
    boardWs.config.stations[params.stationCode]?.referenceMinutes ??
    profile.defaultReferenceMinutes;

  const stationConfig = {
    ...profile,
    defaultReferenceMinutes: stRefMinutes,
    expectedDurationMs: stRefMinutes * 60_000,
    operatorName:
      params.role === "station_worker"
        ? profile.operatorName
        : roleMeta.actorName,
    operatorTitleAr:
      params.role === "station_worker"
        ? profile.operatorTitleAr
        : `${roleMeta.titleAr} — ${profile.stationFullTitleAr}`,
  };

  // STRICT SERVER-SIDE RBAC: External roles (distributor/customer) receive ZERO internal shop-floor data!
  if (!roleMeta.canAccessStation) {
    return {
      schemaVersion: STATION_SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      role: roleMeta.key,
      restrictedExternalRole: true,
      station: stationConfig,
      boardConfig: boardWs.config,
      incomingQueue: [],
      stationDoors: [],
      allDoors: [],
      recentEvents: [],
      stats: {
        queueCount: 0,
        reworkQueueCount: 0,
        activeCount: 0,
        stoppedCount: 0,
        completedCount: 0,
      },
    };
  }

  const incomingQueue = selectIncomingDoorsForStation(
    boardWs.doors,
    params.stationCode
  );
  const stationDoors = boardWs.doors.filter(
    (d) =>
      !d.delivered &&
      d.locationKind === "station" &&
      d.locationStation === params.stationCode
  );

  const eventRows = await prisma.stationTerminalEvent.findMany({
    where: { stationCode: params.stationCode },
    orderBy: { occurredAt: "desc" },
    take: 40,
  });
  const recentEvents = eventRows.map(mapStationEventRow);

  const completedCount = boardWs.doors.reduce((sum, door) => {
    const hits = door.events.filter(
      (ev) =>
        ev.type === "OPERATION_COMPLETED" &&
        ev.stationCode === params.stationCode
    ).length;
    return sum + hits;
  }, 0);

  const authorizedOperators = await prisma.iamUser
    .findMany({
      where: {
        roleId: "station_worker",
        assignedStationCode: params.stationCode,
        status: "active",
      },
      select: {
        userId: true,
        fullName: true,
        assignedStationCode: true,
        status: true,
      },
      orderBy: { userId: "asc" },
    })
    .catch(() => []);

  return {
    schemaVersion: STATION_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    role: roleMeta.key,
    restrictedExternalRole: false,
    station: stationConfig,
    boardConfig: boardWs.config,
    incomingQueue,
    stationDoors,
    allDoors: boardWs.doors,
    recentEvents,
    stats: {
      queueCount: incomingQueue.length,
      reworkQueueCount: incomingQueue.filter((d) => d.isRework).length,
      activeCount: stationDoors.filter(
        (d) => !d.isStopped && d.currentOperation?.state === "RUNNING"
      ).length,
      stoppedCount: stationDoors.filter((d) => d.isStopped).length,
      completedCount,
    },
    authorizedOperators,
  };
}

export async function executeStationAction(
  payload: StationActionPayload
): Promise<{
  workspace: StationWorkspaceResponse;
  messageAr: string;
  scanResult?: ScanEligibilityResult;
  door?: ProductionBoardDoorDto;
  alreadyActive?: boolean;
  completionSummary?: {
    doorCode: string;
    stationNameAr: string;
    nextDestinationAr: string;
    actualMinutes: number;
    actualDurationMs: number;
    referenceMinutes: number;
    wasRework: boolean;
  };
}> {
  const roleMeta = STATION_TERMINAL_ROLES[payload.role];
  if (!roleMeta) {
    throw new StationServiceError("دور المستخدم غير معروف.", 400);
  }
  if (!roleMeta.canOperateStation) {
    throw new StationServiceError(
      "غير مصرح لهذا الدور بتنفيذ عمليات داخل محطة التصنيع.",
      403,
      "FORBIDDEN_ROLE"
    );
  }

  // Live Screen 11 <-> Screen 18 IAM station binding enforcement when operatorUserId is provided
  if (
    payload.role === "station_worker" &&
    "operatorUserId" in payload &&
    payload.operatorUserId?.trim()
  ) {
    try {
      const iamCheck = await checkStationWorkerAccessFromDb({
        workerUserId: payload.operatorUserId.trim(),
        targetStationCode: payload.stationCode,
      });
      if (!iamCheck.allowed) {
        throw new StationServiceError(
          iamCheck.messageAr ||
            "غير مصرح للعامل بالعمل على هذه المحطة وفق سجل الهوية والصلاحيات (18).",
          403,
          "IAM_STATION_ACCESS_DENIED"
        );
      }
    } catch (err) {
      if (err instanceof StationServiceError) throw err;
      if (err instanceof IamUsersServiceError) {
        throw new StationServiceError(err.message, 403, "IAM_STATION_ACCESS_DENIED");
      }
    }
  }

  const profile =
    STATION_PROFILES[payload.stationCode] ?? STATION_PROFILES.CUTTING;
  const actorName =
    ("operatorName" in payload && payload.operatorName?.trim()) ||
    (payload.role === "station_worker"
      ? profile.operatorName
      : roleMeta.actorName);

  // 1. RESET DEMO DATA (strictly preserves WORK_ORDER_LIVE doors!)
  if (payload.action === "RESET_DEMO_DATA") {
    await seedProductionBoardData(prisma, true);
    await prisma.stationTerminalEvent.deleteMany({});
    const workspace = await getStationWorkspace({
      stationCode: payload.stationCode,
      role: payload.role,
    });
    return {
      workspace,
      messageAr:
        "تمت إعادة ضبط بيانات محطة القص ولوحة الإنتاج بنجاح (مع حفظ أوامر التشغيل الحية).",
    };
  }

  // 2. IMPORT JSON (validates strictly BEFORE touching DB — never corrupts existing work!)
  if (payload.action === "IMPORT_JSON") {
    const validated = validateStationImportJson(payload.rawJson);
    if (!validated.ok) {
      throw new StationServiceError(validated.errorAr, 400, "INVALID_JSON");
    }

    let importedCount = 0;
    let skippedCount = 0;

    for (const d of validated.doorUnits) {
      const exists = await prisma.productionBoardDoor.findUnique({
        where: { doorCode: d.doorCode },
        select: { doorCode: true },
      });
      if (exists) {
        skippedCount += 1;
        continue;
      }

      await prisma.productionBoardDoor.create({
        data: {
          doorCode: d.doorCode,
          orderCode: d.orderCode,
          lineId: d.lineId,
          customerName: d.customerName,
          distributorName: d.distributorName,
          salesRepName: d.salesRepName,
          plannedDeliveryAt: d.plannedDeliveryAt
            ? new Date(d.plannedDeliveryAt)
            : null,
          modelCode: d.modelCode,
          colorCode: d.colorCode,
          colorNameAr: d.colorNameAr,
          widthMm: d.widthMm,
          heightMm: d.heightMm,
          wallThicknessMm: d.wallThicknessMm,
          openingDirectionCode: d.openingDirectionCode ?? "right_push",
          openingDirectionAr: d.openingDirectionAr ?? "يمين دفع",
          roomLocationAr: d.roomLocationAr ?? null,
          importantNoteAr: d.importantNoteAr ?? null,
          priority: d.priority ?? "normal",
          specVersion: d.specVersion,
          locationKind: d.locationKind,
          locationStation: d.locationStation,
          enteredLocationAt: new Date(d.enteredLocationAt),
          lastProgressAt: new Date(d.lastProgressAt),
          isStopped: d.isStopped,
          isRework: d.isRework,
          qualityStatus: d.qualityStatus,
          delivered: d.delivered,
          currentOperationJson: d.currentOperation
            ? (d.currentOperation as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          activeStopJson: d.activeStop
            ? (d.activeStop as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          activeReworkJson: d.activeRework
            ? (d.activeRework as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          eventsJson: d.events as unknown as Prisma.InputJsonValue,
          qualityRecordsJson:
            d.qualityRecords as unknown as Prisma.InputJsonValue,
          source: "IMPORTED_JSON",
        },
      });
      importedCount += 1;
    }

    const workspace = await getStationWorkspace({
      stationCode: payload.stationCode,
      role: payload.role,
    });
    return {
      workspace,
      messageAr: `تم التحقق من ملف JSON واستيراد ${importedCount} باب جديد${
        skippedCount > 0 ? ` (وتجاوز ${skippedCount} باب موجود مسبقاً دون استبدال)` : ""
      }.`,
    };
  }

  // Load current shared workspace
  const currentWs = await getStationWorkspace({
    stationCode: payload.stationCode,
    role: payload.role,
  });
  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();

  // 3. SCAN_VERIFY (Unified Verification — NEVER mutates ProductionBoardDoor!)
  if (payload.action === "SCAN_VERIFY") {
    const scanResult = evaluateDoorEligibilityForStation({
      rawInput: payload.rawInput,
      stationCode: payload.stationCode,
      allDoors: currentWs.allDoors,
      activeTerminalDoorCode: payload.activeTerminalDoorCode ?? null,
      maxConcurrentOperations: currentWs.station.maxConcurrentOperations,
      boardConfig: currentWs.boardConfig,
    });

    // Log rejected scans in StationTerminalEvent ONLY (never touch the rejected door's production history!)
    if (scanResult.outcome === "REJECTED_WRONG_STATION") {
      await recordStationEvent({
        stationCode: payload.stationCode,
        operatorId: profile.operatorId,
        operatorName: actorName,
        eventType: "SCAN_REJECTED_WRONG_STATION",
        doorCode: scanResult.door.doorCode,
        orderCode: scanResult.door.orderCode,
        rawScanPayload: payload.rawInput,
        details: {
          inputMethod: payload.inputMethod ?? "manual",
          actualLocationAr: scanResult.locationLabelAr,
          detailAr: scanResult.detailAr,
        },
      });
    } else if (scanResult.outcome === "REJECTED_REWORK_OTHER_STATION") {
      await recordStationEvent({
        stationCode: payload.stationCode,
        operatorId: profile.operatorId,
        operatorName: actorName,
        eventType: "SCAN_REJECTED_WRONG_STATION",
        doorCode: scanResult.door.doorCode,
        orderCode: scanResult.door.orderCode,
        rawScanPayload: payload.rawInput,
        details: {
          inputMethod: payload.inputMethod ?? "manual",
          correctStationLabelAr: scanResult.correctStationLabelAr,
          detailAr: scanResult.detailAr,
        },
      });
    } else if (scanResult.outcome === "REJECTED_UNKNOWN") {
      await recordStationEvent({
        stationCode: payload.stationCode,
        operatorId: profile.operatorId,
        operatorName: actorName,
        eventType: "SCAN_REJECTED_UNKNOWN",
        doorCode: scanResult.doorCode,
        rawScanPayload: payload.rawInput,
        details: {
          inputMethod: payload.inputMethod ?? "manual",
          detailAr: scanResult.detailAr,
        },
      });
    } else if (scanResult.outcome === "REJECTED_ORDER_QR") {
      await recordStationEvent({
        stationCode: payload.stationCode,
        operatorId: profile.operatorId,
        operatorName: actorName,
        eventType: "SCAN_REJECTED_ORDER_QR",
        orderCode: scanResult.orderCode,
        rawScanPayload: payload.rawInput,
        details: {
          inputMethod: payload.inputMethod ?? "manual",
          detailAr: scanResult.detailAr,
        },
      });
    } else if (
      scanResult.outcome === "REJECTED_READY" ||
      scanResult.outcome === "REJECTED_DELIVERED"
    ) {
      await recordStationEvent({
        stationCode: payload.stationCode,
        operatorId: profile.operatorId,
        operatorName: actorName,
        eventType: "SCAN_REJECTED_NOT_ELIGIBLE",
        doorCode: scanResult.door.doorCode,
        orderCode: scanResult.door.orderCode,
        rawScanPayload: payload.rawInput,
        details: {
          inputMethod: payload.inputMethod ?? "manual",
          detailAr: scanResult.detailAr,
        },
      });
    }

    const refreshed = await getStationWorkspace({
      stationCode: payload.stationCode,
      role: payload.role,
    });

    const msg =
      scanResult.outcome === "ELIGIBLE_NEW"
        ? `تم التحقق من الباب ${scanResult.door.doorCode} — جاهز لبدء ${profile.stationNameAr}.`
        : scanResult.outcome === "ELIGIBLE_RESUME_ACTIVE"
          ? `تمت استعادة حالة الباب ${scanResult.door.doorCode} في ${profile.stationFullTitleAr}.`
          : scanResult.headlineAr;

    return {
      workspace: refreshed,
      scanResult,
      messageAr: msg,
    };
  }

  // 4. DEMO_TRIGGER_OVERRUN (Scenario 15: pushes elapsed active time > 100% reference without auto-completing!)
  if (payload.action === "DEMO_TRIGGER_OVERRUN") {
    const targetDoor =
      (payload.doorCode
        ? currentWs.allDoors.find((d) => d.doorCode === payload.doorCode)
        : null) ??
      currentWs.stationDoors.find(
        (d) => !d.isStopped && d.currentOperation?.state === "RUNNING"
      ) ??
      currentWs.incomingQueue[0];

    if (!targetDoor) {
      throw new StationServiceError(
        "لا يوجد باب متاح لتجربة سيناريو تجاوز الزمن المرجعي.",
        409
      );
    }

    const extraMin = Math.max(1, Math.min(30, payload.overrunExtraMinutes ?? 3));
    const expectedMs = computeExpectedDurationMs(
      payload.stationCode,
      targetDoor.modelCode,
      targetDoor.isRework,
      currentWs.boardConfig
    );
    const simulatedElapsedMs = expectedMs + extraMin * 60_000 + 25_000;
    const simulatedStartIso = new Date(nowMs - simulatedElapsedMs).toISOString();

    const updatedOp: ProductionOperationRecord = targetDoor.currentOperation
      ? {
          ...targetDoor.currentOperation,
          state: "RUNNING",
          expectedDurationMs: expectedMs,
          accumulatedActiveMs: simulatedElapsedMs,
          activeStartedAt: nowIso,
        }
      : {
          operationId: makeUniqueCode(`OP-${targetDoor.doorCode}-${payload.stationCode}`),
          doorCode: targetDoor.doorCode,
          stationCode: payload.stationCode,
          state: "RUNNING",
          enteredAt: simulatedStartIso,
          startedAt: simulatedStartIso,
          completedAt: null,
          expectedDurationMs: expectedMs,
          accumulatedActiveMs: simulatedElapsedMs,
          activeStartedAt: nowIso,
          operatorNames: [actorName],
        };

    const updatedDoor: ProductionBoardDoorDto = {
      ...targetDoor,
      locationKind: "station",
      locationStation: payload.stationCode,
      enteredLocationAt: targetDoor.locationKind === "station" ? targetDoor.enteredLocationAt : simulatedStartIso,
      lastProgressAt: nowIso,
      isStopped: false,
      activeStop: null,
      currentOperation: updatedOp,
      events:
        targetDoor.locationKind === "station"
          ? targetDoor.events
          : [
              ...targetDoor.events,
              {
                eventId: makeUniqueCode("EVT-START"),
                doorCode: targetDoor.doorCode,
                type: "OPERATION_STARTED",
                typeLabelAr: `بدء عملية ${profile.stationNameAr}`,
                stationCode: payload.stationCode,
                stationLabelAr: profile.stationNameAr,
                actorName,
                timestamp: simulatedStartIso,
                startedAt: simulatedStartIso,
                endedAt: null,
                actualMinutes: null,
                referenceMinutes: Math.round(expectedMs / 60_000),
                varianceMinutes: null,
                resultAr: "قيد التشغيل",
                notesAr: "تشغيل تجربة تجاوز الزمن المرجعي (السيناريو 15).",
              },
            ],
    };

    const nextVer = await commitDoorTransitionAtomic({
      doorCode: updatedDoor.doorCode,
      expectedVersion: targetDoor.version ?? 1,
      updatedDoor,
    });
    updatedDoor.version = nextVer;
    const workspace = await getStationWorkspace({
      stationCode: payload.stationCode,
      role: payload.role,
    });
    return {
      workspace,
      door: updatedDoor,
      messageAr: `تم تفعيل حالة تجاوز الزمن المرجعي للباب ${updatedDoor.doorCode} (+${extraMin} د) — تبقى العملية نشطة دون إكمال تلقائي.`,
    };
  }

  // Locate target door for door-specific operations
  const door = currentWs.allDoors.find(
    (d) => d.doorCode.toUpperCase() === payload.doorCode.trim().toUpperCase()
  );
  if (!door) {
    throw new StationServiceError(
      `لم يتم العثور على الباب ${payload.doorCode}.`,
      404,
      "DOOR_NOT_FOUND"
    );
  }

  switch (payload.action) {
    case "START_OPERATION": {
      // Idempotency Guard (Section 14 & Scenario 10):
      // If ALREADY running at this station, return existing active operation cleanly without creating a duplicate!
      if (
        door.locationKind === "station" &&
        door.locationStation === payload.stationCode &&
        door.currentOperation
      ) {
        return {
          workspace: currentWs,
          door,
          alreadyActive: true,
          messageAr: `عملية ${profile.stationNameAr} للباب ${door.doorCode} نشطة بالفعل — تمت استعادتها دون تكرار.`,
        };
      }

      // Full unified eligibility validation before creating operation!
      const check = evaluateDoorEligibilityForStation({
        rawInput: door.doorCode,
        stationCode: payload.stationCode,
        allDoors: currentWs.allDoors,
        activeTerminalDoorCode: payload.activeTerminalDoorCode ?? null,
        maxConcurrentOperations: currentWs.station.maxConcurrentOperations,
        boardConfig: currentWs.boardConfig,
      });

      if (check.outcome !== "ELIGIBLE_NEW") {
        const msg =
          check.outcome === "REJECTED_ACTIVE_CONFLICT"
            ? check.detailAr
            : check.outcome === "REJECTED_WRONG_STATION" ||
                check.outcome === "REJECTED_REWORK_OTHER_STATION" ||
                check.outcome === "REJECTED_READY" ||
                check.outcome === "REJECTED_DELIVERED"
              ? `${check.headlineAr} — ${check.detailAr}`
              : "هذا الباب غير مؤهل لبدء العمل في هذه المحطة حالياً.";
        throw new StationServiceError(msg, 409, check.outcome);
      }

      const isReworkOp = door.isRework;
      const expectedMs = check.expectedDurationMs;
      const opId = makeUniqueCode(
        `${isReworkOp ? "OP-RWK" : "OP"}-${door.doorCode}-${payload.stationCode}`
      );

      const newOp: ProductionOperationRecord = {
        operationId: opId,
        doorCode: door.doorCode,
        stationCode: payload.stationCode,
        state: "RUNNING",
        enteredAt: nowIso,
        startedAt: nowIso,
        completedAt: null,
        expectedDurationMs: expectedMs,
        accumulatedActiveMs: 0,
        activeStartedAt: nowIso,
        operatorNames: [actorName],
      };

      const startEvt: ProductionEventRecord = {
        eventId: makeUniqueCode("EVT-ST"),
        doorCode: door.doorCode,
        type: isReworkOp ? "REWORK_ASSIGNED" : "OPERATION_STARTED",
        typeLabelAr: isReworkOp
          ? `بدء إعادة عمل في ${profile.stationFullTitleAr}`
          : `بدء عملية في ${profile.stationFullTitleAr}`,
        stationCode: payload.stationCode,
        stationLabelAr: profile.stationNameAr,
        actorName,
        timestamp: nowIso,
        startedAt: nowIso,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: Math.round(expectedMs / 60_000),
        varianceMinutes: null,
        resultAr: isReworkOp ? "إعادة عمل جارية" : "قيد التشغيل",
        notesAr: isReworkOp
          ? `بدء إعادة العمل (${door.activeRework?.reworkId ?? "RWK"}): ${door.activeRework?.reasonAr ?? "وفق المواصفات المعتمدة"} — مع حفظ السجل السابق بالكامل.`
          : `بدء تشغيل ${profile.stationNameAr} بواسطة ${actorName}.`,
      };

      const updatedRework: ProductionReworkRecord | null = door.activeRework
        ? {
            ...door.activeRework,
            startedAt: door.activeRework.startedAt || nowIso,
          }
        : null;

      const updatedDoor: ProductionBoardDoorDto = {
        ...door,
        locationKind: "station",
        locationStation: payload.stationCode,
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: false,
        activeStop: null,
        activeRework: updatedRework,
        currentOperation: newOp,
        // NEVER overwrite prior events! Always append!
        events: [...door.events, startEvt],
      };

      const nextVersion = await commitDoorTransitionAtomic({
        doorCode: door.doorCode,
        expectedVersion: door.version ?? 1,
        updatedDoor,
        workOrderMirror: {
          stationCode: payload.stationCode,
          productionState: "IN_PROGRESS",
          isHeld: false,
          isRework: isReworkOp,
        },
        stationEvent: {
          stationCode: payload.stationCode,
          operatorId: profile.operatorId,
          operatorName: actorName,
          eventType: isReworkOp ? "REWORK_STARTED" : "OPERATION_STARTED",
          doorCode: door.doorCode,
          orderCode: door.orderCode,
          relatedOperationId: opId,
          details: {
            expectedDurationMs: expectedMs,
            isRework: isReworkOp,
            reworkId: door.activeRework?.reworkId ?? null,
          },
        },
      });
      updatedDoor.version = nextVersion;
      await runLifecycleJobs([{ kind: "WF_SHOP_FLOOR_DOOR_EVENT", payload: {
        orderCode: door.orderCode,
        doorCode: door.doorCode,
        eventKind: "STATION_STARTED",
        stationCode: payload.stationCode,
        actorName,
        actorRole: payload.role === "production_manager" ? "production_manager" : "station_worker",
        actorRoleLabelAr: payload.role === "production_manager" ? "مدير الإنتاج" : "عامل المحطة",
        noteAr: `بدء ${isReworkOp ? "إعادة العمل" : "التشغيل"} للباب ${door.doorCode} في ${profile.stationNameAr}.`,
      } }]);

      const workspace = await getStationWorkspace({
        stationCode: payload.stationCode,
        role: payload.role,
      });

      return {
        workspace,
        door: updatedDoor,
        messageAr: isReworkOp
          ? `تم بدء عملية إعادة العمل للباب ${door.doorCode} في ${profile.stationFullTitleAr}.`
          : `تم بدء تشغيل الباب ${door.doorCode} في ${profile.stationFullTitleAr}.`,
      };
    }

    case "REPORT_PROBLEM": {
      if (
        door.locationKind !== "station" ||
        door.locationStation !== payload.stationCode ||
        !door.currentOperation
      ) {
        throw new StationServiceError(
          `لا توجد عملية نشطة للباب ${door.doorCode} في ${profile.stationFullTitleAr} لتسجيل توقف لها.`,
          409
        );
      }
      if (door.isStopped || door.currentOperation.state === "STOPPED") {
        throw new StationServiceError(
          `الباب ${door.doorCode} متوقف بالفعل — لا يمكن تكرار تسجيل التوقف.`,
          409
        );
      }

      const reasonMeta = STATION_STOP_REASON_MAP[payload.reasonCode];
      if (!reasonMeta) {
        throw new StationServiceError("سبب المشكلة المختار غير صالح.", 400);
      }
      const trimmedNote = payload.noteAr?.trim() ?? "";
      if (reasonMeta.requiresNote && trimmedNote.length < 3) {
        throw new StationServiceError(
          "عند اختيار «سبب آخر» يرجى كتابة ملاحظة مختصرة توضح المشكلة.",
          400
        );
      }

      const reasonText = trimmedNote
        ? `${reasonMeta.labelAr} — ${trimmedNote}`
        : reasonMeta.labelAr;

      // Freeze active processing timer cleanly at exact timestamp!
      const op = door.currentOperation;
      const segStart = op.activeStartedAt ? Date.parse(op.activeStartedAt) : nowMs;
      const liveDelta = Number.isFinite(segStart) ? Math.max(0, nowMs - segStart) : 0;
      const frozenOp: ProductionOperationRecord = {
        ...op,
        state: "STOPPED",
        accumulatedActiveMs: Math.max(0, op.accumulatedActiveMs || 0) + liveDelta,
        activeStartedAt: null,
      };

      const stopId = makeUniqueCode(`STP-${door.doorCode}`);
      const stopRec: ProductionStopRecord = {
        stopId,
        doorCode: door.doorCode,
        stationCode: payload.stationCode,
        reasonCode: payload.reasonCode,
        reasonAr: reasonText,
        startedAt: nowIso,
        endedAt: null,
        recordedBy: actorName,
        resolvedBy: null,
        resolutionNoteAr: null,
        requiresManagerApproval: reasonMeta.requiresManagerApproval,
        escalatedAt: null,
      };

      const stopEvt: ProductionEventRecord = {
        eventId: makeUniqueCode("EVT-STP"),
        doorCode: door.doorCode,
        type: "OPERATION_STOPPED",
        typeLabelAr: "تسجيل توقف بسبب مشكلة بالمحطة",
        stationCode: payload.stationCode,
        stationLabelAr: profile.stationNameAr,
        actorName,
        timestamp: nowIso,
        startedAt: nowIso,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "متوقف",
        notesAr: reasonText,
      };

      // CRITICAL: Stopping NEVER completes the operation and NEVER moves the door to another station!
      const updatedDoor: ProductionBoardDoorDto = {
        ...door,
        isStopped: true,
        currentOperation: frozenOp,
        activeStop: stopRec,
        events: [...door.events, stopEvt],
      };

      const nextVersion = await commitDoorTransitionAtomic({
        doorCode: door.doorCode,
        expectedVersion: door.version ?? 1,
        updatedDoor,
        workOrderMirror: {
          stationCode: payload.stationCode,
          productionState: "IN_PROGRESS",
          isHeld: true,
          holdReason: reasonText,
        },
        stationEvent: {
          stationCode: payload.stationCode,
          operatorId: profile.operatorId,
          operatorName: actorName,
          eventType: "OPERATION_STOPPED",
          doorCode: door.doorCode,
          orderCode: door.orderCode,
          relatedOperationId: frozenOp.operationId,
          details: {
            stopId,
            reasonCode: payload.reasonCode,
            reasonAr: reasonText,
            requiresManagerApproval: reasonMeta.requiresManagerApproval,
            frozenActiveMs: frozenOp.accumulatedActiveMs,
          },
        },
      });
      updatedDoor.version = nextVersion;
      await runLifecycleJobs([{ kind: "WF_SHOP_FLOOR_DOOR_EVENT", payload: {
        orderCode: door.orderCode,
        doorCode: door.doorCode,
        eventKind: "STATION_STOPPED",
        stationCode: payload.stationCode,
        actorName,
        actorRole: payload.role === "production_manager" ? "production_manager" : "station_worker",
        actorRoleLabelAr: payload.role === "production_manager" ? "مدير الإنتاج" : "عامل المحطة",
        noteAr: `توقف الباب ${door.doorCode} في ${profile.stationNameAr}: ${reasonText}`,
      } }]);

      const workspace = await getStationWorkspace({
        stationCode: payload.stationCode,
        role: payload.role,
      });

      return {
        workspace,
        door: updatedDoor,
        messageAr: `تم تسجيل توقف للباب ${door.doorCode} (${reasonMeta.labelAr}) وتجميد عداد التشغيل الفعلي.`,
      };
    }

    case "ESCALATE_STOP": {
      if (!door.isStopped || !door.activeStop) {
        throw new StationServiceError("لا يوجد توقف مفتوح لهذا الباب لإحالته.", 409);
      }

      const escalatedStop: ProductionStopRecord = {
        ...door.activeStop,
        escalatedAt: nowIso,
      };
      const updatedDoor: ProductionBoardDoorDto = {
        ...door,
        activeStop: escalatedStop,
      };
      const nextVersion = await commitDoorTransitionAtomic({
        doorCode: door.doorCode,
        expectedVersion: door.version ?? 1,
        updatedDoor,
        stationEvent: {
          stationCode: payload.stationCode,
          operatorId: profile.operatorId,
          operatorName: actorName,
          eventType: "STOP_ESCALATED",
          doorCode: door.doorCode,
          orderCode: door.orderCode,
          relatedOperationId: door.currentOperation?.operationId ?? null,
          details: {
            stopId: door.activeStop.stopId,
            reasonAr: door.activeStop.reasonAr,
            noteAr:
              payload.noteAr?.trim() || "طلب متابعة عاجلة من المشرف / المستودع",
          },
        },
      });
      updatedDoor.version = nextVersion;

      const workspace = await getStationWorkspace({
        stationCode: payload.stationCode,
        role: payload.role,
      });
      return {
        workspace,
        door: updatedDoor,
        messageAr: `تم إرسال إحالة التوقف للباب ${door.doorCode} إلى المشرف المختص مع بقاء الباب في وضع التوقف الآمن.`,
      };
    }

    case "RESUME_OPERATION": {
      if (
        door.locationKind !== "station" ||
        door.locationStation !== payload.stationCode ||
        !door.isStopped ||
        !door.activeStop ||
        !door.currentOperation
      ) {
        throw new StationServiceError(
          `الباب ${door.doorCode} ليس في حالة توقف قابلة للاستئناف في ${profile.stationFullTitleAr}.`,
          409
        );
      }

      // STRICT GOVERNANCE (Section 20): Workers cannot bypass management/warehouse/engineering holds!
      const needsAdmin = stopRequiresManagerApproval(door.activeStop);
      if (needsAdmin && !roleMeta.canOverrideAdminStops) {
        throw new StationServiceError(
          "لا يمكن استئناف هذا التوقف مباشرة — يتطلب تأكيد المستودع أو اعتماد مدير الإنتاج أولاً.",
          403,
          "REQUIRES_MANAGER_APPROVAL"
        );
      }

      const resolutionNote = payload.resolutionNoteAr.trim();
      if (resolutionNote.length < 3) {
        throw new StationServiceError(
          "يرجى اختيار أو تسجيل إجراء المعالجة المختصر قبل استئناف العمل.",
          400
        );
      }

      const stopStartedMs = Date.parse(door.activeStop.startedAt);
      const stopDurationMin = Number.isFinite(stopStartedMs)
        ? Math.max(0, Math.round((nowMs - stopStartedMs) / 60_000))
        : 0;

      // Preserve prior accumulatedActiveMs — NEVER reset timer!
      const resumedOp: ProductionOperationRecord = {
        ...door.currentOperation,
        state: "RUNNING",
        activeStartedAt: nowIso,
        operatorNames: door.currentOperation.operatorNames.includes(actorName)
          ? door.currentOperation.operatorNames
          : [...door.currentOperation.operatorNames, actorName],
      };

      const resumeEvt: ProductionEventRecord = {
        eventId: makeUniqueCode("EVT-RES"),
        doorCode: door.doorCode,
        type: "OPERATION_RESUMED",
        typeLabelAr: "استئناف العمل بعد معالجة التوقف",
        stationCode: payload.stationCode,
        stationLabelAr: profile.stationNameAr,
        actorName,
        timestamp: nowIso,
        startedAt: door.activeStop.startedAt,
        endedAt: nowIso,
        actualMinutes: stopDurationMin,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "تم الاستئناف",
        notesAr: `${resolutionNote} (سبب التوقف السابق: ${door.activeStop.reasonAr})`,
      };

      // Note: Previous stop event remains permanently in `door.events` and `StationTerminalEvent`!
      const updatedDoor: ProductionBoardDoorDto = {
        ...door,
        isStopped: false,
        lastProgressAt: nowIso,
        currentOperation: resumedOp,
        activeStop: null,
        events: [...door.events, resumeEvt],
      };

      const nextVersion = await commitDoorTransitionAtomic({
        doorCode: door.doorCode,
        expectedVersion: door.version ?? 1,
        updatedDoor,
        workOrderMirror: {
          stationCode: payload.stationCode,
          productionState: "IN_PROGRESS",
          isHeld: false,
          holdReason: null,
        },
        stationEvent: {
          stationCode: payload.stationCode,
          operatorId: profile.operatorId,
          operatorName: actorName,
          eventType: "OPERATION_RESUMED",
          doorCode: door.doorCode,
          orderCode: door.orderCode,
          relatedOperationId: resumedOp.operationId,
          details: {
            closedStopId: door.activeStop.stopId,
            priorReasonAr: door.activeStop.reasonAr,
            resolutionNoteAr: resolutionNote,
            stopDurationMin,
            preservedActiveMs: resumedOp.accumulatedActiveMs,
          },
        },
      });
      updatedDoor.version = nextVersion;
      await runLifecycleJobs([{ kind: "WF_SHOP_FLOOR_DOOR_EVENT", payload: {
        orderCode: door.orderCode,
        doorCode: door.doorCode,
        eventKind: "STATION_RESUMED",
        stationCode: payload.stationCode,
        actorName,
        actorRole: payload.role === "production_manager" ? "production_manager" : "station_worker",
        actorRoleLabelAr: payload.role === "production_manager" ? "مدير الإنتاج" : "عامل المحطة",
        noteAr: `استئناف تشغيل الباب ${door.doorCode} في ${profile.stationNameAr}: ${resolutionNote}`,
      } }]);

      const workspace = await getStationWorkspace({
        stationCode: payload.stationCode,
        role: payload.role,
      });

      return {
        workspace,
        door: updatedDoor,
        messageAr: `تم استئناف تشغيل الباب ${door.doorCode} مع الاحتفاظ بالزمن المتراكم وسجل المشكلة السابقة.`,
      };
    }

    case "COMPLETE_OPERATION": {
      // Duplicate-complete / not-active protection (Section 17 & Scenario 11!)
      if (
        door.locationKind !== "station" ||
        door.locationStation !== payload.stationCode ||
        !door.currentOperation
      ) {
        throw new StationServiceError(
          `لا توجد عملية ${profile.stationNameAr} نشطة للباب ${door.doorCode} — ربما تم تسجيل إكمالها مسبقاً.`,
          409,
          "ALREADY_COMPLETED_OR_INACTIVE"
        );
      }

      // STRICT RULE (Section 17 & 20): Cannot complete while stopped!
      if (door.isStopped || door.currentOperation.state === "STOPPED") {
        throw new StationServiceError(
          `لا يمكن إكمال العملية للباب ${door.doorCode} أثناء وجود توقف مفتوح — يرجى معالجة المشكلة والاستئناف أولاً.`,
          409,
          "CANNOT_COMPLETE_STOPPED"
        );
      }

      const op = door.currentOperation;
      const segStart = op.activeStartedAt ? Date.parse(op.activeStartedAt) : nowMs;
      const liveDelta = Number.isFinite(segStart) ? Math.max(0, nowMs - segStart) : 0;
      const totalActiveMs = Math.max(0, op.accumulatedActiveMs || 0) + liveDelta;
      const actualMin = Math.max(1, Math.round(totalActiveMs / 60_000));
      const refMin = Math.max(1, Math.round(op.expectedDurationMs / 60_000));
      const varianceMin = actualMin - refMin;
      const wasRework = door.isRework;

      const nextStation = getNextStationCode(payload.stationCode);
      // STRICT MANUFACTURING INVARIANT: Completing CUTTING -> "بانتظار الخط الآلي", completing PACKAGING -> "بانتظار فحص الجودة" (NEVER "جاهز"!)
      const nextLocationKind: ProductionLocationKind = nextStation
        ? "interstation_queue"
        : "quality_queue";
      const nextDestinationAr = nextStation
        ? QUEUE_TARGET_LABEL_AR[nextStation]
        : "بانتظار فحص الجودة";

      const completeEvt: ProductionEventRecord = {
        eventId: makeUniqueCode("EVT-DONE"),
        doorCode: door.doorCode,
        type: "OPERATION_COMPLETED",
        typeLabelAr: wasRework
          ? `إكمال إعادة العمل في ${profile.stationFullTitleAr}`
          : `إكمال عملية ${profile.stationNameAr}`,
        stationCode: payload.stationCode,
        stationLabelAr: profile.stationNameAr,
        actorName,
        timestamp: nowIso,
        startedAt: op.startedAt,
        endedAt: nowIso,
        actualMinutes: actualMin,
        referenceMinutes: refMin,
        varianceMinutes: varianceMin,
        resultAr: wasRework ? "اكتملت إعادة العمل" : "مكتملة",
        notesAr: wasRework
          ? `اكتملت إعادة العمل في ${profile.stationFullTitleAr} خلال ${actualMin} د وأُحيل الباب إلى «${nextDestinationAr}» مع الإبقاء على متطلب إعادة الفحص.`
          : `اكتملت عملية ${profile.stationNameAr} خلال ${actualMin} د (المرجعي ${refMin} د).`,
      };

      const transitionEvt: ProductionEventRecord = nextStation
        ? {
            eventId: makeUniqueCode("EVT-QUE"),
            doorCode: door.doorCode,
            type: "QUEUED_FOR_NEXT",
            typeLabelAr: "انتقال إلى طابور المحطة التالية",
            stationCode: nextStation,
            stationLabelAr: nextDestinationAr,
            actorName,
            timestamp: nowIso,
            startedAt: null,
            endedAt: null,
            actualMinutes: null,
            referenceMinutes: null,
            varianceMinutes: null,
            resultAr: nextDestinationAr,
            notesAr: `أتم ${profile.stationNameAr} وانتقل إلى «${nextDestinationAr}».`,
          }
        : {
            eventId: makeUniqueCode("EVT-QCQ"),
            doorCode: door.doorCode,
            type: "QUALITY_QUEUED",
            typeLabelAr: "إحالة إلى بوابة فحص الجودة النهائي",
            stationCode: "QUALITY_CHECK",
            stationLabelAr: "بانتظار فحص الجودة",
            actorName,
            timestamp: nowIso,
            startedAt: null,
            endedAt: null,
            actualMinutes: null,
            referenceMinutes: null,
            varianceMinutes: null,
            resultAr: "بانتظار فحص الجودة",
            notesAr: "اكتمل التغليف وأُحيل الباب إلى فحص الجودة المستقل قبل الجاهزية.",
          };

      const completedRework: ProductionReworkRecord | null =
        wasRework && door.activeRework
          ? {
              ...door.activeRework,
              completedAt: nowIso,
              resultAr: `اكتملت إعادة العمل في ${profile.stationNameAr} وأُحيل إلى «${nextDestinationAr}» بانتظار استكمال المسار وإعادة فحص الجودة.`,
            }
          : door.activeRework;

      const updatedDoor: ProductionBoardDoorDto = {
        ...door,
        locationKind: nextLocationKind,
        locationStation: nextStation,
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: false,
        isRework: false,
        // Re-inspection required downstream — NEVER auto-passes QC!
        qualityStatus: wasRework ? "PENDING" : door.qualityStatus,
        currentOperation: null,
        activeStop: null,
        activeRework: completedRework,
        events: [...door.events, completeEvt, transitionEvt],
      };

      const nextVersion = await commitDoorTransitionAtomic({
        doorCode: door.doorCode,
        expectedVersion: door.version ?? 1,
        updatedDoor,
        workOrderMirror: {
          stationCode: nextStation ?? "QUALITY_CHECK",
          productionState: "QUEUED",
          isHeld: false,
          isRework: false,
        },
        stationEvent: {
          stationCode: payload.stationCode,
          operatorId: profile.operatorId,
          operatorName: actorName,
          eventType: wasRework ? "REWORK_COMPLETED" : "OPERATION_COMPLETED",
          doorCode: door.doorCode,
          orderCode: door.orderCode,
          relatedOperationId: op.operationId,
          details: {
            actualDurationMs: totalActiveMs,
            actualMinutes: actualMin,
            referenceMinutes: refMin,
            varianceMinutes: varianceMin,
            nextDestinationAr,
            wasRework,
          },
        },
      });
      updatedDoor.version = nextVersion;
      await runLifecycleJobs([{ kind: "WF_SHOP_FLOOR_DOOR_EVENT", payload: {
        orderCode: door.orderCode,
        doorCode: door.doorCode,
        eventKind: "STATION_COMPLETED",
        stationCode: nextStation ?? "QUALITY_CHECK",
        actorName,
        actorRole: payload.role === "production_manager" ? "production_manager" : "station_worker",
        actorRoleLabelAr: payload.role === "production_manager" ? "مدير الإنتاج" : "عامل المحطة",
        noteAr: `إكمال ${profile.stationNameAr} للباب ${door.doorCode} ← ${nextDestinationAr}.`,
      } }]);

      const workspace = await getStationWorkspace({
        stationCode: payload.stationCode,
        role: payload.role,
      });

      return {
        workspace,
        door: updatedDoor,
        completionSummary: {
          doorCode: door.doorCode,
          stationNameAr: profile.stationNameAr,
          nextDestinationAr,
          actualMinutes: actualMin,
          actualDurationMs: totalActiveMs,
          referenceMinutes: refMin,
          wasRework,
        },
        messageAr: `تم تسجيل إكمال ${profile.stationNameAr} للباب ${door.doorCode} — ${nextDestinationAr}.`,
      };
    }
  }
}
