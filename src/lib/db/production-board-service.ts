import { Prisma, type ProductionBoardDoor } from "@prisma/client";
import { seedProductionBoardData } from "../../../prisma/seed-production-board";
import {
  COLOR_SWATCH_META,
  DEFAULT_PRODUCTION_BOARD_CONFIG,
  DEFAULT_STATION_CONFIGS,
  getNextStationCode,
  PRODUCTION_BOARD_ROLES,
  PRODUCTION_STATIONS_ORDER,
  QUEUE_TARGET_LABEL_AR,
} from "@/domain/production-board/config";
import {
  computeExpectedDurationMs,
  parseImportedProductionJson,
} from "@/domain/production-board/engine";
import {
  PRODUCTION_BOARD_SCHEMA_VERSION,
  type DoorColorCode,
  type DoorModelCode,
  type DoorQualityStatus,
  type ProductionBoardConfigDto,
  type ProductionBoardDoorDto,
  type ProductionBoardRoleKey,
  type ProductionBoardWorkspaceResponse,
  type ProductionEventRecord,
  type ProductionLocationKind,
  type ProductionOperationRecord,
  type ProductionQualityRecord,
  type ProductionReworkRecord,
  type ProductionStationCode,
  type ProductionStopRecord,
  type StationConfigEntry,
} from "@/domain/production-board/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import {
  casUpdateBoardDoor,
  ConcurrentDoorModificationError,
} from "./board-door-cas";

export class ProductionBoardError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export type ProductionBoardActionPayload =
  | {
      action: "SIM_START_OPERATION";
      role: ProductionBoardRoleKey;
      doorCode: string;
      operatorName?: string;
    }
  | {
      action: "SIM_COMPLETE_OPERATION";
      role: ProductionBoardRoleKey;
      doorCode: string;
      operatorName?: string;
    }
  | {
      action: "SIM_STOP_DOOR";
      role: ProductionBoardRoleKey;
      doorCode: string;
      reasonCode: ProductionStopRecord["reasonCode"];
      reasonAr: string;
    }
  | {
      action: "SIM_RESUME_DOOR";
      role: ProductionBoardRoleKey;
      doorCode: string;
      resolutionNoteAr?: string;
    }
  | {
      action: "SIM_SEND_TO_REWORK";
      role: ProductionBoardRoleKey;
      doorCode: string;
      targetStationCode: ProductionStationCode;
      reasonAr: string;
    }
  | {
      action: "SIM_QC_PASS";
      role: ProductionBoardRoleKey;
      doorCode: string;
      findingsAr?: string;
    }
  | {
      action: "SIM_QC_FAIL_REWORK";
      role: ProductionBoardRoleKey;
      doorCode: string;
      targetStationCode: ProductionStationCode;
      findingsAr: string;
    }
  | {
      action: "SIM_AUTO_TICK";
      role: ProductionBoardRoleKey;
    }
  | {
      action: "IMPORT_JSON";
      role: ProductionBoardRoleKey;
      rawJson: string;
    }
  | {
      action: "UPDATE_CONFIG";
      role: ProductionBoardRoleKey;
      staleThresholdHours: number;
      stationsPatch?: Partial<
        Record<
          ProductionStationCode,
          { referenceMinutes?: number; referenceCapacity?: number }
        >
      >;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: ProductionBoardRoleKey;
    };

function mapDoorRow(row: ProductionBoardDoor): ProductionBoardDoorDto {
  return {
    id: row.id,
    doorCode: row.doorCode,
    orderCode: row.orderCode,
    lineId: row.lineId,
    customerName: row.customerName,
    distributorName: row.distributorName,
    salesRepName: row.salesRepName,
    plannedDeliveryAt: row.plannedDeliveryAt
      ? row.plannedDeliveryAt.toISOString()
      : null,
    modelCode: (row.modelCode === "LINE-H" || row.modelCode === "GLASS-S"
      ? row.modelCode
      : "FLAT") as DoorModelCode,
    colorCode: (row.colorCode in COLOR_SWATCH_META
      ? row.colorCode
      : "light_oak") as DoorColorCode,
    colorNameAr: row.colorNameAr,
    widthMm: row.widthMm,
    heightMm: row.heightMm,
    wallThicknessMm: row.wallThicknessMm,
    openingDirectionCode: (row.openingDirectionCode === "right_pull" ||
    row.openingDirectionCode === "left_push" ||
    row.openingDirectionCode === "left_pull"
      ? row.openingDirectionCode
      : "right_push") as ProductionBoardDoorDto["openingDirectionCode"],
    openingDirectionAr: row.openingDirectionAr || "يمين دفع",
    frameSpecAr: row.frameSpecAr ?? null,
    lockSpecAr: row.lockSpecAr ?? null,
    roomLocationAr: row.roomLocationAr ?? null,
    importantNoteAr: row.importantNoteAr ?? null,
    priority: (row.priority === "urgent" || row.priority === "high"
      ? row.priority
      : "normal") as ProductionBoardDoorDto["priority"],
    specVersion: row.specVersion,
    locationKind: row.locationKind as ProductionLocationKind,
    locationStation: row.locationStation as ProductionStationCode | null,
    enteredLocationAt: row.enteredLocationAt.toISOString(),
    lastProgressAt: row.lastProgressAt.toISOString(),
    lastScanAt: row.lastScanAt ? row.lastScanAt.toISOString() : null,
    isStopped: row.isStopped,
    isRework: row.isRework,
    qualityStatus: row.qualityStatus as DoorQualityStatus,
    delivered: row.delivered,
    version: row.version,
    currentOperation: row.currentOperationJson
      ? (row.currentOperationJson as unknown as ProductionOperationRecord)
      : null,
    activeStop: row.activeStopJson
      ? (row.activeStopJson as unknown as ProductionStopRecord)
      : null,
    activeRework: row.activeReworkJson
      ? (row.activeReworkJson as unknown as ProductionReworkRecord)
      : null,
    events: Array.isArray(row.eventsJson)
      ? (row.eventsJson as unknown as ProductionEventRecord[])
      : [],
    qualityRecords: Array.isArray(row.qualityRecordsJson)
      ? (row.qualityRecordsJson as unknown as ProductionQualityRecord[])
      : [],
    source: row.source as ProductionBoardDoorDto["source"],
  };
}

let activeSeedPromise: Promise<void> | null = null;

async function ensureSeededSafe(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeSeedPromise) {
    await activeSeedPromise;
    return;
  }
  const count = await prisma.productionBoardDoor.count();
  if (count > 0) return;

  activeSeedPromise = seedProductionBoardData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeSeedPromise = null;
    });
  await activeSeedPromise;
}

/**
 * LIVE CROSS-SCREEN SYNC (Screen 24 Work Orders -> Screen 10 Production Board):
 * Automatically materializes any released live user WorkOrder units (not already on the board)
 * into `ProductionBoardDoor` so brand-new orders created & released by the user appear LIVE!
 */
export async function reconcileReleasedWorkOrdersToBoard(): Promise<void> {
  const releasedWorkOrders = await prisma.workOrder.findMany({
    where: {
      status: { in: ["RELEASED", "IN_PROGRESS", "PRODUCTION_COMPLETE"] },
      commercialOrderCode: {
        notIn: [
          "ORD-2026-0042",
          "ORD-2026-0047",
          "ORD-2026-0051",
          "ORD-2026-0052",
          "ORD-2026-0056",
          "ORD-2026-0057",
          "ORD-2026-0058",
          "ORD-2026-0059",
          "ORD-2026-0039",
        ],
      },
    },
    include: { units: true },
    orderBy: { createdAt: "desc" },
    take: 15,
  });

  if (releasedWorkOrders.length === 0) return;

  const candidateCodes = releasedWorkOrders.flatMap((w) =>
    w.units.map((u) => u.doorCode)
  );
  if (candidateCodes.length === 0) return;

  const existing = await prisma.productionBoardDoor.findMany({
    where: { doorCode: { in: candidateCodes } },
    select: { doorCode: true },
  });
  const existingSet = new Set(existing.map((e) => e.doorCode));

  for (const wo of releasedWorkOrders) {
    for (const unit of wo.units) {
      if (existingSet.has(unit.doorCode)) continue;
      if (unit.releaseStatus !== "RELEASED") continue;

      const station: ProductionStationCode =
        unit.currentStation === "CUTTING" ||
        unit.currentStation === "AUTO_LINE" ||
        unit.currentStation === "FRAMES" ||
        unit.currentStation === "PACKAGING"
          ? unit.currentStation
          : "CLADDING";
      const locationKind: ProductionLocationKind =
        unit.qualityState === "PASSED" && unit.productionState === "COMPLETED"
          ? "ready"
          : unit.currentStation === "QUALITY_CHECK"
            ? "quality_queue"
            : "station";

      const nowIso = (wo.releasedAt ?? wo.updatedAt).toISOString();
      const modelCode: DoorModelCode =
        unit.modelCode === "LINE-H" || unit.modelCode === "GLASS-S"
          ? unit.modelCode
          : "FLAT";
      const colorCode: DoorColorCode =
        unit.colorCode in COLOR_SWATCH_META
          ? (unit.colorCode as DoorColorCode)
          : "light_oak";

      const op: ProductionOperationRecord | null =
        locationKind === "station"
          ? {
              operationId: `OP-LIVE-${unit.doorCode}-${station}`,
              doorCode: unit.doorCode,
              stationCode: station,
              state: unit.isHeld ? "STOPPED" : "RUNNING",
              enteredAt: nowIso,
              startedAt: nowIso,
              completedAt: null,
              expectedDurationMs:
                DEFAULT_STATION_CONFIGS[station].referenceMinutes * 60_000,
              accumulatedActiveMs: 0,
              activeStartedAt: unit.isHeld ? null : nowIso,
              operatorNames: [DEFAULT_STATION_CONFIGS[station].leadWorkerAr],
            }
          : null;

      const initialEvent: ProductionEventRecord = {
        eventId: `EVT-LIVE-${unit.doorCode}-REL`,
        doorCode: unit.doorCode,
        type: "OPERATION_STARTED",
        typeLabelAr: `إطلاق من أمر التشغيل ${wo.workOrderNumber}`,
        stationCode: locationKind === "station" ? station : null,
        stationLabelAr:
          locationKind === "station"
            ? DEFAULT_STATION_CONFIGS[station].nameAr
            : "صالة الإنتاج",
        actorName: wo.productionManagerName,
        timestamp: nowIso,
        startedAt: nowIso,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: DEFAULT_STATION_CONFIGS[station].referenceMinutes,
        varianceMinutes: null,
        resultAr: "مُطلق للتصنيع الحي",
        notesAr: `وحدة باب حية واردة من أمر التشغيل ${wo.workOrderNumber} للطلب ${wo.commercialOrderCode}.`,
      };

      await prisma.productionBoardDoor
        .create({
          data: {
            doorCode: unit.doorCode,
            orderCode: wo.commercialOrderCode,
            lineId: "LN-01",
            customerName: wo.customerName,
            distributorName: null,
            salesRepName: null,
            plannedDeliveryAt: wo.plannedCompletionAt,
            modelCode,
            colorCode,
            colorNameAr: unit.colorNameAr,
            widthMm: unit.widthMm,
            heightMm: unit.heightMm,
            wallThicknessMm: unit.wallThicknessMm,
            specVersion: unit.approvedSpecRevision || "SPEC-V1",
            locationKind,
            locationStation: locationKind === "station" ? station : null,
            enteredLocationAt: new Date(nowIso),
            lastProgressAt: new Date(nowIso),
            isStopped: unit.isHeld,
            isRework: unit.isRework,
            qualityStatus:
              unit.qualityState === "PASSED"
                ? "PASSED"
                : unit.qualityState === "REWORK_REQUIRED"
                  ? "FAILED_REWORK"
                  : "PENDING",
            delivered: false,
            currentOperationJson: op
              ? (op as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            activeStopJson: Prisma.JsonNull,
            activeReworkJson: Prisma.JsonNull,
            eventsJson: [initialEvent] as unknown as Prisma.InputJsonValue,
            qualityRecordsJson: [] as unknown as Prisma.InputJsonValue,
            source: "WORK_ORDER_LIVE",
          },
        })
        .catch(() => undefined);
    }
  }
}

async function loadBoardConfig(): Promise<ProductionBoardConfigDto> {
  const row = await prisma.productionBoardConfig.findUnique({
    where: { id: "singleton" },
  });
  if (!row) return DEFAULT_PRODUCTION_BOARD_CONFIG;

  const rawStations = (row.referenceDurationsJson ?? {}) as Partial<
    Record<ProductionStationCode, Partial<StationConfigEntry>>
  >;
  const mergedStations = { ...DEFAULT_STATION_CONFIGS };
  for (const code of PRODUCTION_STATIONS_ORDER) {
    const patch = rawStations[code];
    if (patch && typeof patch === "object") {
      mergedStations[code] = {
        ...DEFAULT_STATION_CONFIGS[code],
        ...patch,
        stationCode: code,
      };
    }
  }

  return {
    staleThresholdHours: Math.max(1, row.staleThresholdHours || 48),
    stations: mergedStations,
  };
}

export async function getProductionBoardWorkspace(
  role: ProductionBoardRoleKey
): Promise<ProductionBoardWorkspaceResponse> {
  await ensureSeededSafe();
  await reconcileReleasedWorkOrdersToBoard();

  const roleMeta = PRODUCTION_BOARD_ROLES[role] ?? PRODUCTION_BOARD_ROLES.production_manager;
  const config = await loadBoardConfig();

  // STRICT SERVER-SIDE ROLE ISOLATION (Section 36): External roles NEVER receive internal shop-floor data!
  if (!roleMeta.canViewInternalBoard) {
    return {
      schemaVersion: PRODUCTION_BOARD_SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      role: roleMeta.key,
      restrictedExternalRole: true,
      config,
      doors: [],
      availableOrders: [],
    };
  }

  const rows = await prisma.productionBoardDoor.findMany({
    where: { delivered: false },
    orderBy: [{ orderCode: "asc" }, { doorCode: "asc" }],
  });

  const doors = rows.map(mapDoorRow);

  const orderMap = new Map<
    string,
    {
      orderCode: string;
      customerName: string;
      totalDoors: number;
      readyDoors: number;
      plannedDeliveryAt: string | null;
    }
  >();

  for (const d of doors) {
    const entry = orderMap.get(d.orderCode) ?? {
      orderCode: d.orderCode,
      customerName: d.customerName,
      totalDoors: 0,
      readyDoors: 0,
      plannedDeliveryAt: d.plannedDeliveryAt,
    };
    entry.totalDoors += 1;
    if (d.locationKind === "ready") entry.readyDoors += 1;
    orderMap.set(d.orderCode, entry);
  }

  return {
    schemaVersion: PRODUCTION_BOARD_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    role: roleMeta.key,
    restrictedExternalRole: false,
    config,
    doors,
    availableOrders: Array.from(orderMap.values()).sort((a, b) =>
      a.orderCode.localeCompare(b.orderCode)
    ),
  };
}

/** P0-4: compare-and-swap persist — never overwrites a concurrent station / QC mutation. */
async function persistDoorUpdate(door: ProductionBoardDoorDto): Promise<void> {
  try {
    door.version = await casUpdateBoardDoor(door.doorCode, door.version, {
      locationKind: door.locationKind,
      locationStation: door.locationStation,
      enteredLocationAt: new Date(door.enteredLocationAt),
      lastProgressAt: new Date(door.lastProgressAt),
      isStopped: door.isStopped,
      isRework: door.isRework,
      qualityStatus: door.qualityStatus,
      delivered: door.delivered,
      currentOperationJson: door.currentOperation
        ? (door.currentOperation as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      activeStopJson: door.activeStop
        ? (door.activeStop as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      activeReworkJson: door.activeRework
        ? (door.activeRework as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      eventsJson: door.events as unknown as Prisma.InputJsonValue,
      qualityRecordsJson: door.qualityRecords as unknown as Prisma.InputJsonValue,
    });
  } catch (err) {
    if (err instanceof ConcurrentDoorModificationError) {
      throw new ProductionBoardError(err.message, 409);
    }
    throw err;
  }
}

export async function executeProductionBoardAction(
  payload: ProductionBoardActionPayload
): Promise<{
  workspace: ProductionBoardWorkspaceResponse;
  affectedDoorCode?: string;
  messageAr: string;
}> {
  await ensureSeededSafe();
  const roleMeta = PRODUCTION_BOARD_ROLES[payload.role];
  if (!roleMeta) {
    throw new ProductionBoardError("دور المستخدم غير صالح.", 400);
  }

  if (payload.action === "RESET_DEMO_DATA") {
    if (!roleMeta.canUseSimulationTools) {
      throw new ProductionBoardError("إعادة ضبط بيانات العرض متاحة لمدير الإنتاج أو مدير المصنع فقط.", 403);
    }
    await seedProductionBoardData(prisma, true);
    const workspace = await getProductionBoardWorkspace(payload.role);
    return {
      workspace,
      messageAr: "تمت استعادة بيانات العرض الأصلية لمصنع سنديان بنجاح (مع الحفاظ على أوامر التشغيل الحية).",
    };
  }

  if (payload.action === "UPDATE_CONFIG") {
    if (!roleMeta.canEditConfig) {
      throw new ProductionBoardError("تعديل المدد المرجعية وعتبات الركود مخصص لمدير الإنتاج أو مدير المصنع.", 403);
    }
    const current = await loadBoardConfig();
    const nextStale = Math.max(1, Math.min(240, Math.round(payload.staleThresholdHours || 48)));
    const nextStations = { ...current.stations };

    if (payload.stationsPatch) {
      for (const code of PRODUCTION_STATIONS_ORDER) {
        const patch = payload.stationsPatch[code];
        if (!patch) continue;
        nextStations[code] = {
          ...nextStations[code],
          referenceMinutes:
            typeof patch.referenceMinutes === "number" && patch.referenceMinutes >= 3
              ? Math.round(patch.referenceMinutes)
              : nextStations[code].referenceMinutes,
          referenceCapacity:
            typeof patch.referenceCapacity === "number" && patch.referenceCapacity >= 1
              ? Math.round(patch.referenceCapacity)
              : nextStations[code].referenceCapacity,
        };
      }
    }

    await prisma.productionBoardConfig.upsert({
      where: { id: "singleton" },
      update: {
        staleThresholdHours: nextStale,
        referenceDurationsJson: nextStations as unknown as Prisma.InputJsonValue,
        stationCapacitiesJson: nextStations as unknown as Prisma.InputJsonValue,
      },
      create: {
        id: "singleton",
        staleThresholdHours: nextStale,
        referenceDurationsJson: nextStations as unknown as Prisma.InputJsonValue,
        stationCapacitiesJson: nextStations as unknown as Prisma.InputJsonValue,
      },
    });

    const workspace = await getProductionBoardWorkspace(payload.role);
    return {
      workspace,
      messageAr: `تم تحديث إعدادات المحاكاة المركزية (عتبة الركود: ${nextStale} ساعة، والمدد والقدرات المرجعية).`,
    };
  }

  if (payload.action === "IMPORT_JSON") {
    if (!roleMeta.canImportJson) {
      throw new ProductionBoardError("استيراد بيانات الإنتاج JSON متاح لمدير الإنتاج أو مدير المصنع فقط.", 403);
    }
    const existingRows = await prisma.productionBoardDoor.findMany({
      select: { doorCode: true },
    });
    const existingSet = new Set(existingRows.map((r) => r.doorCode));
    const parsed = parseImportedProductionJson(payload.rawJson, existingSet);
    if (!parsed.ok) {
      throw new ProductionBoardError(parsed.errorAr, 400);
    }

    for (const d of parsed.doors) {
      await prisma.productionBoardDoor.create({
        data: {
          doorCode: d.doorCode,
          orderCode: d.orderCode,
          lineId: d.lineId,
          customerName: d.customerName,
          distributorName: d.distributorName,
          salesRepName: d.salesRepName,
          plannedDeliveryAt: d.plannedDeliveryAt ? new Date(d.plannedDeliveryAt) : null,
          modelCode: d.modelCode,
          colorCode: d.colorCode,
          colorNameAr: d.colorNameAr,
          widthMm: d.widthMm,
          heightMm: d.heightMm,
          wallThicknessMm: d.wallThicknessMm,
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
          qualityRecordsJson: d.qualityRecords as unknown as Prisma.InputJsonValue,
          source: "IMPORTED_JSON",
        },
      });
    }

    const workspace = await getProductionBoardWorkspace(payload.role);
    const commNote =
      parsed.commercialOnlyCount > 0
        ? ` (أُدرجت ${parsed.commercialOnlyCount} وحدة تجارية فقط في «بانتظار بدء الإنتاج» دون اختلاق تاريخ تصنيع).`
        : "";
    return {
      workspace,
      messageAr: `تم استيراد ${parsed.doors.length} وحدة باب بنجاح وتجاوز ${parsed.skippedDuplicates.length} مكررة.${commNote}`,
    };
  }

  // All simulation mutations require authorized management role (never external or read-only station_worker!)
  if (!roleMeta.canUseSimulationTools) {
    throw new ProductionBoardError(
      "أدوات محاكاة أحداث التشغيل غير مفعّلة لهذا الدور — تسجيل العمليات الفعلي يتم من شاشة المحطة (11-station).",
      403
    );
  }

  const config = await loadBoardConfig();
  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const evtId = (suffix: string) => `EVT-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}-${suffix}`;

  // Auto-simulation tick picks ONE valid transition strictly following state-machine rules!
  if (payload.action === "SIM_AUTO_TICK") {
    const allRows = await prisma.productionBoardDoor.findMany({
      where: { delivered: false },
      orderBy: { enteredLocationAt: "asc" },
    });
    const allDoors = allRows.map(mapDoorRow);

    // Priority 1: Start oldest non-stale door in an interstation queue
    const queuedDoor = allDoors.find(
      (d) =>
        d.locationKind === "interstation_queue" &&
        d.locationStation &&
        d.doorCode !== "DR-000511" // Keep canonical Scenario 7 stale/late fixture stable during auto-ticks
    );
    if (queuedDoor) {
      return executeProductionBoardAction({
        action: "SIM_START_OPERATION",
        role: payload.role,
        doorCode: queuedDoor.doorCode,
      });
    }

    // Priority 2: Complete a running non-stopped door (preserving DR-000488 overrun fixture)
    const runningDoor = allDoors.find(
      (d) =>
        d.locationKind === "station" &&
        !d.isStopped &&
        d.currentOperation?.state === "RUNNING" &&
        d.doorCode !== "DR-000488"
    );
    if (runningDoor) {
      return executeProductionBoardAction({
        action: "SIM_COMPLETE_OPERATION",
        role: payload.role,
        doorCode: runningDoor.doorCode,
      });
    }

    // Priority 3: Pass oldest door in quality_queue
    const qcDoor = allDoors.find((d) => d.locationKind === "quality_queue");
    if (qcDoor) {
      return executeProductionBoardAction({
        action: "SIM_QC_PASS",
        role: payload.role,
        doorCode: qcDoor.doorCode,
      });
    }

    const workspace = await getProductionBoardWorkspace(payload.role);
    return {
      workspace,
      messageAr: "لا توجد حركات محاكاة إضافية متاحة حالياً — جميع الأبواب القابلة للتقدم قد اكتملت.",
    };
  }

  const row = await prisma.productionBoardDoor.findUnique({
    where: { doorCode: payload.doorCode },
  });
  if (!row) {
    throw new ProductionBoardError(`الباب ${payload.doorCode} غير موجود في لوحة الإنتاج.`, 404);
  }
  const door = mapDoorRow(row);

  switch (payload.action) {
    case "SIM_START_OPERATION": {
      if (
        door.locationKind !== "interstation_queue" &&
        door.locationKind !== "preproduction_queue"
      ) {
        throw new ProductionBoardError(
          `لا يمكن بدء عملية جديدة للباب ${door.doorCode} من موقعه الحالي (${door.locationKind}).`,
          409
        );
      }
      const targetStation: ProductionStationCode = door.locationStation ?? "CLADDING";
      const stCfg = config.stations[targetStation];
      const actor = payload.operatorName?.trim() || stCfg.leadWorkerAr;
      const expectedMs = computeExpectedDurationMs(
        targetStation,
        door.modelCode,
        door.isRework,
        config
      );

      const newOp: ProductionOperationRecord = {
        operationId: `OP-${door.doorCode}-${targetStation}-${Date.now().toString().slice(-4)}`,
        doorCode: door.doorCode,
        stationCode: targetStation,
        state: "RUNNING",
        enteredAt: nowIso,
        startedAt: nowIso,
        completedAt: null,
        expectedDurationMs: expectedMs,
        accumulatedActiveMs: 0,
        activeStartedAt: nowIso,
        operatorNames: [actor],
      };

      const startEvt: ProductionEventRecord = {
        eventId: evtId("START"),
        doorCode: door.doorCode,
        type: "OPERATION_STARTED",
        typeLabelAr: "بدء العمل بالمحطة (حدث محاكاة)",
        stationCode: targetStation,
        stationLabelAr: stCfg.nameAr,
        actorName: actor,
        timestamp: nowIso,
        startedAt: nowIso,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: Math.round(expectedMs / 60_000),
        varianceMinutes: null,
        resultAr: "قيد التشغيل",
        notesAr: `دخول وبدء تشغيل الباب في محطة ${stCfg.nameAr}.`,
      };

      const updated: ProductionBoardDoorDto = {
        ...door,
        locationKind: "station",
        locationStation: targetStation,
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: false,
        activeStop: null,
        currentOperation: newOp,
        events: [...door.events, startEvt],
      };

      await persistDoorUpdate(updated);
      const workspace = await getProductionBoardWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: door.doorCode,
        messageAr: `تم بدء تشغيل الباب ${door.doorCode} في محطة «${stCfg.nameAr}» (حدث محاكاة تجريبي).`,
      };
    }

    case "SIM_COMPLETE_OPERATION": {
      if (door.locationKind !== "station" || !door.locationStation || !door.currentOperation) {
        throw new ProductionBoardError(
          `لا يمكن إكمال عملية للباب ${door.doorCode} لأنه لا يوجد ضمن عملية نشطة داخل محطة.`,
          409
        );
      }
      // STRICT RULE (Section 31): Cannot complete a stopped operation without resuming first!
      if (door.isStopped || door.currentOperation.state === "STOPPED") {
        throw new ProductionBoardError(
          `لا يمكن إكمال عملية الباب ${door.doorCode} وهو متوقف — يجب استئناف العمل ومعالجة سبب التوقف أولاً.`,
          409
        );
      }

      const curStation = door.locationStation;
      const stCfg = config.stations[curStation];
      const op = door.currentOperation;
      const segStartMs = op.activeStartedAt ? Date.parse(op.activeStartedAt) : nowMs;
      const activeMs =
        op.accumulatedActiveMs +
        (Number.isFinite(segStartMs) ? Math.max(0, nowMs - segStartMs) : 0);
      const actualMin = Math.max(1, Math.round(activeMs / 60_000));
      const refMin = Math.max(1, Math.round(op.expectedDurationMs / 60_000));
      const actor = payload.operatorName?.trim() || op.operatorNames[0] || stCfg.leadWorkerAr;

      const completeEvt: ProductionEventRecord = {
        eventId: evtId("DONE"),
        doorCode: door.doorCode,
        type: "OPERATION_COMPLETED",
        typeLabelAr: "إكمال عملية المحطة (حدث محاكاة)",
        stationCode: curStation,
        stationLabelAr: stCfg.nameAr,
        actorName: actor,
        timestamp: nowIso,
        startedAt: op.startedAt,
        endedAt: nowIso,
        actualMinutes: actualMin,
        referenceMinutes: refMin,
        varianceMinutes: actualMin - refMin,
        resultAr: "مكتملة",
        notesAr: door.isRework
          ? `اكتملت إعادة العمل في محطة ${stCfg.nameAr} بنجاح.`
          : `اكتملت عملية ${stCfg.nameAr} خلال ${actualMin} دقيقة (المرجعي ${refMin} دقيقة).`,
      };

      const nextStation = getNextStationCode(curStation);
      const nextLocationKind: ProductionLocationKind = nextStation
        ? "interstation_queue"
        : "quality_queue";
      const transitionEvt: ProductionEventRecord = nextStation
        ? {
            eventId: evtId("QUEUE"),
            doorCode: door.doorCode,
            type: "QUEUED_FOR_NEXT",
            typeLabelAr: "انتقال إلى طابور المحطة التالية",
            stationCode: nextStation,
            stationLabelAr: QUEUE_TARGET_LABEL_AR[nextStation],
            actorName: actor,
            timestamp: nowIso,
            startedAt: null,
            endedAt: null,
            actualMinutes: null,
            referenceMinutes: null,
            varianceMinutes: null,
            resultAr: QUEUE_TARGET_LABEL_AR[nextStation],
            notesAr: `خرج من ${stCfg.nameAr} ودخل طابور «${QUEUE_TARGET_LABEL_AR[nextStation]}».`,
          }
        : {
            eventId: evtId("QCQ"),
            doorCode: door.doorCode,
            type: "QUALITY_QUEUED",
            typeLabelAr: "إحالة إلى بوابة فحص الجودة النهائي",
            stationCode: "QUALITY_CHECK",
            stationLabelAr: "بانتظار فحص الجودة",
            actorName: actor,
            timestamp: nowIso,
            startedAt: null,
            endedAt: null,
            actualMinutes: null,
            referenceMinutes: null,
            varianceMinutes: null,
            resultAr: "بانتظار فحص الجودة",
            notesAr: "اكتمل التغليف النهائي — ينتظر قرار مفتش الجودة قبل الجاهزية.",
          };

      const completedRework: ProductionReworkRecord | null =
        door.isRework && door.activeRework
          ? {
              ...door.activeRework,
              completedAt: nowIso,
              resultAr: `اكتملت إعادة العمل في ${stCfg.nameAr} وأُحيل للمرحلة التالية.`,
            }
          : null;

      const updated: ProductionBoardDoorDto = {
        ...door,
        locationKind: nextLocationKind,
        locationStation: nextStation,
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: false,
        // Rework flag clears only once rework station finishes & returns to normal downstream flow (still preserving full history!)
        isRework: false,
        currentOperation: null,
        activeStop: null,
        activeRework: completedRework,
        events: [...door.events, completeEvt, transitionEvt],
      };

      await persistDoorUpdate(updated);
      const workspace = await getProductionBoardWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: door.doorCode,
        messageAr: nextStation
          ? `تم إكمال ${stCfg.nameAr} للباب ${door.doorCode} ونقله إلى «${QUEUE_TARGET_LABEL_AR[nextStation]}».`
          : `اكتمل التغليف للباب ${door.doorCode} وأُحيل إلى «بانتظار فحص الجودة» (ولن يصبح جاهزاً قبل اجتياز الفحص).`,
      };
    }

    case "SIM_STOP_DOOR": {
      if (door.locationKind !== "station" || !door.locationStation) {
        throw new ProductionBoardError(
          "يمكن تسجيل التوقف التشغيلي للأبواب الموجودة داخل محطة إنتاج فقط.",
          409
        );
      }
      if (door.isStopped) {
        throw new ProductionBoardError(`الباب ${door.doorCode} متوقف بالفعل.`, 409);
      }
      const reasonAr = payload.reasonAr.trim();
      if (reasonAr.length < 4) {
        throw new ProductionBoardError("يرجى إدخال سبب واضح للتوقف التشغيلي.", 400);
      }

      const stCfg = config.stations[door.locationStation];
      let frozenOp = door.currentOperation;
      if (frozenOp && frozenOp.state === "RUNNING") {
        const segStart = frozenOp.activeStartedAt
          ? Date.parse(frozenOp.activeStartedAt)
          : nowMs;
        const delta = Number.isFinite(segStart) ? Math.max(0, nowMs - segStart) : 0;
        frozenOp = {
          ...frozenOp,
          state: "STOPPED",
          accumulatedActiveMs: frozenOp.accumulatedActiveMs + delta,
          activeStartedAt: null,
        };
      }

      const stopRec: ProductionStopRecord = {
        stopId: `STP-${door.doorCode}-${Date.now().toString().slice(-4)}`,
        doorCode: door.doorCode,
        stationCode: door.locationStation,
        reasonCode: payload.reasonCode,
        reasonAr,
        startedAt: nowIso,
        endedAt: null,
        recordedBy: roleMeta.actorName,
        resolvedBy: null,
        resolutionNoteAr: null,
      };

      const stopEvt: ProductionEventRecord = {
        eventId: evtId("STOP"),
        doorCode: door.doorCode,
        type: "OPERATION_STOPPED",
        typeLabelAr: "تسجيل توقف تشغيلي",
        stationCode: door.locationStation,
        stationLabelAr: stCfg.nameAr,
        actorName: roleMeta.actorName,
        timestamp: nowIso,
        startedAt: nowIso,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "متوقف",
        notesAr: reasonAr,
      };

      const updated: ProductionBoardDoorDto = {
        ...door,
        isStopped: true,
        currentOperation: frozenOp,
        activeStop: stopRec,
        events: [...door.events, stopEvt],
      };

      await persistDoorUpdate(updated);
      const workspace = await getProductionBoardWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: door.doorCode,
        messageAr: `تم تسجيل توقف للباب ${door.doorCode} في محطة «${stCfg.nameAr}» وتجميد عداد التشغيل الفعلي.`,
      };
    }

    case "SIM_RESUME_DOOR": {
      if (!door.isStopped || !door.locationStation) {
        throw new ProductionBoardError(`الباب ${door.doorCode} ليس في حالة توقف حالياً.`, 409);
      }
      const stCfg = config.stations[door.locationStation];
      const resNote = payload.resolutionNoteAr?.trim() || "زوال سبب التوقف واستئناف التشغيل في المحطة.";
      const resumedOp: ProductionOperationRecord | null = door.currentOperation
        ? {
            ...door.currentOperation,
            state: "RUNNING",
            activeStartedAt: nowIso,
          }
        : null;

      const resumeEvt: ProductionEventRecord = {
        eventId: evtId("RES"),
        doorCode: door.doorCode,
        type: "OPERATION_RESUMED",
        typeLabelAr: "استئناف التشغيل بعد التوقف",
        stationCode: door.locationStation,
        stationLabelAr: stCfg.nameAr,
        actorName: roleMeta.actorName,
        timestamp: nowIso,
        startedAt: door.activeStop?.startedAt ?? null,
        endedAt: nowIso,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "تم الاستئناف",
        notesAr: resNote,
      };

      const updated: ProductionBoardDoorDto = {
        ...door,
        isStopped: false,
        lastProgressAt: nowIso,
        currentOperation: resumedOp,
        activeStop: null,
        events: [...door.events, resumeEvt],
      };

      await persistDoorUpdate(updated);
      const workspace = await getProductionBoardWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: door.doorCode,
        messageAr: `تم استئناف تشغيل الباب ${door.doorCode} في محطة «${stCfg.nameAr}» مع حفظ سجل التوقف السابق.`,
      };
    }

    case "SIM_SEND_TO_REWORK": {
      if (door.locationKind === "ready" || door.delivered) {
        throw new ProductionBoardError("لا يمكن إحالة باب جاهز/مسلم من هذا الإجراء.", 409);
      }
      const reasonAr = payload.reasonAr.trim();
      if (reasonAr.length < 4) {
        throw new ProductionBoardError("يرجى توثيق سبب إعادة العمل بوضوح.", 400);
      }
      const targetCfg = config.stations[payload.targetStationCode];
      const expectedMs = computeExpectedDurationMs(
        payload.targetStationCode,
        door.modelCode,
        true,
        config
      );

      const reworkEvtId = evtId("RWK");
      const reworkRec: ProductionReworkRecord = {
        reworkId: `RWK-${door.doorCode}-${Date.now().toString().slice(-4)}`,
        doorCode: door.doorCode,
        sourceEventId: reworkEvtId,
        sourceStationOrGateAr: door.locationStation
          ? config.stations[door.locationStation].nameAr
          : "مراقبة الإنتاج",
        reasonAr,
        targetStationCode: payload.targetStationCode,
        decisionAr: `إحالة إلى محطة ${targetCfg.nameAr} لإعادة المعالجة مع الاحتفاظ بسجل العمليات السابقة.`,
        startedAt: nowIso,
        completedAt: null,
        resultAr: null,
        linkedQualityId: null,
        linkedRevisionCode: null,
      };

      const newOp: ProductionOperationRecord = {
        operationId: `OP-RWK-${door.doorCode}-${payload.targetStationCode}`,
        doorCode: door.doorCode,
        stationCode: payload.targetStationCode,
        state: "RUNNING",
        enteredAt: nowIso,
        startedAt: nowIso,
        completedAt: null,
        expectedDurationMs: expectedMs,
        accumulatedActiveMs: 0,
        activeStartedAt: nowIso,
        operatorNames: [targetCfg.leadWorkerAr],
      };

      const reworkEvt: ProductionEventRecord = {
        eventId: reworkEvtId,
        doorCode: door.doorCode,
        type: "REWORK_ASSIGNED",
        typeLabelAr: "إحالة إلى إعادة العمل (مع حفظ السجل)",
        stationCode: payload.targetStationCode,
        stationLabelAr: targetCfg.nameAr,
        actorName: roleMeta.actorName,
        timestamp: nowIso,
        startedAt: nowIso,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: Math.round(expectedMs / 60_000),
        varianceMinutes: null,
        resultAr: "إعادة عمل",
        notesAr: reasonAr,
      };

      const updated: ProductionBoardDoorDto = {
        ...door,
        locationKind: "station",
        locationStation: payload.targetStationCode,
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: false,
        isRework: true,
        activeStop: null,
        activeRework: reworkRec,
        currentOperation: newOp,
        events: [...door.events, reworkEvt],
      };

      await persistDoorUpdate(updated);
      const workspace = await getProductionBoardWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: door.doorCode,
        messageAr: `تمت إحالة الباب ${door.doorCode} لإعادة العمل في محطة «${targetCfg.nameAr}» دون محو أي عملية سابقة.`,
      };
    }

    case "SIM_QC_PASS": {
      // STRICT RULE (Section 20 & Scenario 15): Only doors in `quality_queue` can pass QC and become Ready!
      if (door.locationKind !== "quality_queue") {
        throw new ProductionBoardError(
          `لا يمكن اعتماد جودة الباب ${door.doorCode} قبل وصوله إلى «بانتظار فحص الجودة» وإتمام المحطات الخمس.`,
          409
        );
      }
      const findings =
        payload.findingsAr?.trim() ||
        "اجتاز فحص الأبعاد والتشطيب والمفصلات وبوابة الجودة النهائية بنجاح.";
      const qcRec: ProductionQualityRecord = {
        qualityId: `QC-${door.doorCode}-${Date.now().toString().slice(-4)}`,
        doorCode: door.doorCode,
        inspectedAt: nowIso,
        inspectorName: "م. ناصر العتيبي (فحص الجودة)",
        result: "PASSED",
        findingsAr: findings,
        linkedReworkId: null,
      };
      const qcEvt: ProductionEventRecord = {
        eventId: evtId("QCP"),
        doorCode: door.doorCode,
        type: "QUALITY_PASSED",
        typeLabelAr: "قبول فحص الجودة النهائي (حدث محاكاة)",
        stationCode: "QUALITY_CHECK",
        stationLabelAr: "فحص الجودة النهائي",
        actorName: qcRec.inspectorName,
        timestamp: nowIso,
        startedAt: nowIso,
        endedAt: nowIso,
        actualMinutes: 6,
        referenceMinutes: 8,
        varianceMinutes: -2,
        resultAr: "مقبول — جاهز",
        notesAr: findings,
      };
      const readyEvt: ProductionEventRecord = {
        eventId: evtId("RDY"),
        doorCode: door.doorCode,
        type: "READY_RECORDED",
        typeLabelAr: "تسجيل الجاهزية بعد الجودة",
        stationCode: null,
        stationLabelAr: "جاهز (غير مسلّم)",
        actorName: qcRec.inspectorName,
        timestamp: nowIso,
        startedAt: null,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "جاهز",
        notesAr: "غادر طابور الفحص وأصبح جاهزاً للتسليم بعد اجتياز الجودة.",
      };

      const updated: ProductionBoardDoorDto = {
        ...door,
        locationKind: "ready",
        locationStation: null,
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: false,
        isRework: false,
        qualityStatus: "PASSED",
        currentOperation: null,
        activeStop: null,
        events: [...door.events, qcEvt, readyEvt],
        qualityRecords: [...door.qualityRecords, qcRec],
      };

      await persistDoorUpdate(updated);
      const workspace = await getProductionBoardWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: door.doorCode,
        messageAr: `اجتاز الباب ${door.doorCode} فحص الجودة النهائي وانتقل إلى عمود «جاهز» مع توثيق سجل الجودة.`,
      };
    }

    case "SIM_QC_FAIL_REWORK": {
      if (door.locationKind !== "quality_queue") {
        throw new ProductionBoardError(
          `الباب ${door.doorCode} ليس في طابور «بانتظار فحص الجودة» حالياً.`,
          409
        );
      }
      const findings = payload.findingsAr.trim();
      if (findings.length < 4) {
        throw new ProductionBoardError("يرجى توثيق ملاحظة فشل الجودة وسبب إعادة العمل.", 400);
      }

      const targetCfg = config.stations[payload.targetStationCode];
      const expectedMs = computeExpectedDurationMs(
        payload.targetStationCode,
        door.modelCode,
        true,
        config
      );
      const qcId = `QC-${door.doorCode}-${Date.now().toString().slice(-4)}`;
      const rwkId = `RWK-${door.doorCode}-${Date.now().toString().slice(-4)}`;
      const failEvtId = evtId("QCF");

      const qcRec: ProductionQualityRecord = {
        qualityId: qcId,
        doorCode: door.doorCode,
        inspectedAt: nowIso,
        inspectorName: "م. ناصر العتيبي (فحص الجودة)",
        result: "FAILED_REWORK",
        findingsAr: findings,
        linkedReworkId: rwkId,
      };
      const reworkRec: ProductionReworkRecord = {
        reworkId: rwkId,
        doorCode: door.doorCode,
        sourceEventId: failEvtId,
        sourceStationOrGateAr: "فحص الجودة النهائي",
        reasonAr: findings,
        targetStationCode: payload.targetStationCode,
        decisionAr: `إعادة إلى محطة ${targetCfg.nameAr} بعد فشل الفحص النهائي مع حفظ سجل الجودة المرفوض.`,
        startedAt: nowIso,
        completedAt: null,
        resultAr: null,
        linkedQualityId: qcId,
        linkedRevisionCode: null,
      };
      const newOp: ProductionOperationRecord = {
        operationId: `OP-RWK-${door.doorCode}-${payload.targetStationCode}`,
        doorCode: door.doorCode,
        stationCode: payload.targetStationCode,
        state: "RUNNING",
        enteredAt: nowIso,
        startedAt: nowIso,
        completedAt: null,
        expectedDurationMs: expectedMs,
        accumulatedActiveMs: 0,
        activeStartedAt: nowIso,
        operatorNames: [targetCfg.leadWorkerAr],
      };

      const failEvt: ProductionEventRecord = {
        eventId: failEvtId,
        doorCode: door.doorCode,
        type: "QUALITY_FAILED",
        typeLabelAr: "رفض فحص الجودة — إحالة لإعادة العمل",
        stationCode: "QUALITY_CHECK",
        stationLabelAr: "فحص الجودة النهائي",
        actorName: qcRec.inspectorName,
        timestamp: nowIso,
        startedAt: nowIso,
        endedAt: nowIso,
        actualMinutes: 5,
        referenceMinutes: 8,
        varianceMinutes: -3,
        resultAr: "مرفوض — إعادة عمل",
        notesAr: findings,
      };
      const rwkEvt: ProductionEventRecord = {
        eventId: evtId("RWK"),
        doorCode: door.doorCode,
        type: "REWORK_ASSIGNED",
        typeLabelAr: `بدء إعادة العمل في ${targetCfg.nameAr}`,
        stationCode: payload.targetStationCode,
        stationLabelAr: targetCfg.nameAr,
        actorName: targetCfg.leadWorkerAr,
        timestamp: nowIso,
        startedAt: nowIso,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: Math.round(expectedMs / 60_000),
        varianceMinutes: null,
        resultAr: "إعادة عمل",
        notesAr: reworkRec.decisionAr,
      };

      const updated: ProductionBoardDoorDto = {
        ...door,
        locationKind: "station",
        locationStation: payload.targetStationCode,
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: false,
        isRework: true,
        qualityStatus: "FAILED_REWORK",
        activeStop: null,
        activeRework: reworkRec,
        currentOperation: newOp,
        events: [...door.events, failEvt, rwkEvt],
        qualityRecords: [...door.qualityRecords, qcRec],
      };

      await persistDoorUpdate(updated);
      const workspace = await getProductionBoardWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: door.doorCode,
        messageAr: `تم رفض جودة الباب ${door.doorCode} وإعادته لإعادة العمل في «${targetCfg.nameAr}» مع الاحتفاظ بسجل الفحص الفاشل.`,
      };
    }
  }
}
