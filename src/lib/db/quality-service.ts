import {
  Prisma,
  type QualityAuditEvent,
  type QualityDefectRecord,
  type QualityInspectionRecord,
  type QualityReworkPlan,
} from "@prisma/client";
import { seedProductionBoardData } from "../../../prisma/seed-production-board";
import { seedQualityData } from "../../../prisma/seed-quality";
import { PRODUCTION_STATIONS_ORDER } from "@/domain/production-board/config";
import type {
  DoorColorCode,
  DoorModelCode,
  ProductionBoardDoorDto,
  ProductionEventRecord,
  ProductionQualityRecord,
  ProductionReworkRecord,
  ProductionStationCode,
} from "@/domain/production-board/types";
import {
  DEFECT_REASON_CATALOG,
  DEFECT_REASON_MAP,
  QUALITY_EVENT_LABELS_AR,
  QUALITY_ROLES,
  STATION_NAME_AR,
} from "@/domain/quality/config";
import { mergePublishedDefectReasonsForQuality } from "@/domain/rules-studio/published-rules-bridge";
import { getPublishedRulesForConsumers } from "./rules-studio-service";
import {
  buildReworkRouteSteps,
  computeRecommendedReworkPlan,
  createInitialChecklistForDoor,
  evaluateDoorQualityEligibility,
  validateQualityImportJson,
  validateReworkTargetAgainstDefects,
} from "@/domain/quality/engine";
import {
  QUALITY_SCHEMA_VERSION,
  type DefectPhotoMetadata,
  type QualityAuditEventDto,
  type QualityAuditEventType,
  type QualityChecklistItem,
  type QualityChecklistType,
  type QualityDefectDraftInput,
  type QualityDefectDto,
  type QualityInspectionDto,
  type QualityInspectionStatus,
  type QualityInspectionType,
  type QualityReworkPlanDto,
  type QualityReworkPlanStatus,
  type QualityRoleKey,
  type QualityWorkspaceResponse,
  type ReworkRouteStepCode,
} from "@/domain/quality/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import { runLifecycleJobs } from "./lifecycle-outbox";
import { emitLiveBusinessNotification } from "./notifications-event-bridge";
import { getProductionBoardWorkspace } from "./production-board-service";
import {
  casUpdateBoardDoor,
  claimBoardDoorVersion,
  ConcurrentDoorModificationError,
} from "./board-door-cas";
import { syncQualityPassToPortal } from "./portal-finance-orders-bridge";

export class QualityServiceError extends Error {
  statusCode: number;
  code?: string;
  constructor(message: string, statusCode = 400, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type QualityActionPayload =
  | {
      action: "START_INSPECTION";
      role: QualityRoleKey;
      doorCode: string;
      inspectorName?: string;
    }
  | {
      action: "SAVE_CHECKLIST_PROGRESS";
      role: QualityRoleKey;
      inspectionCode: string;
      checklist: QualityChecklistItem[];
      summaryNoteAr?: string | null;
      changedItemType?: QualityChecklistType;
    }
  | {
      action: "PASS_INSPECTION";
      role: QualityRoleKey;
      inspectionCode: string;
      checklist: QualityChecklistItem[];
      summaryNoteAr?: string | null;
      inspectorName?: string;
    }
  | {
      action: "FAIL_INSPECTION";
      role: QualityRoleKey;
      inspectionCode: string;
      checklist: QualityChecklistItem[];
      defects: QualityDefectDraftInput[];
      resolutionMode: "APPROVE_AND_ROUTE_REWORK" | "HOLD_PENDING_DECISION";
      targetStation: ProductionStationCode;
      reworkReasonAr: string;
      overrideWarningAccepted?: boolean;
      summaryNoteAr?: string | null;
      inspectorName?: string;
    }
  | {
      action: "APPROVE_HOLD_REWORK_PLAN";
      role: QualityRoleKey;
      reworkPlanCode: string;
      targetStation?: ProductionStationCode;
      reasonAr?: string;
      overrideWarningAccepted?: boolean;
    }
  | {
      action: "CANCEL_INSPECTION";
      role: QualityRoleKey;
      inspectionCode: string;
      cancelReasonAr: string;
    }
  | {
      action: "SIM_COMPLETE_REWORK_TO_REINSPECTION";
      role: QualityRoleKey;
      doorCode: string;
    }
  | {
      action: "IMPORT_JSON";
      role: QualityRoleKey;
      rawJson: string;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: QualityRoleKey;
    };

let activeQualitySeedPromise: Promise<void> | null = null;

async function ensureQualitySeededSafe(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeQualitySeedPromise) {
    await activeQualitySeedPromise;
    return;
  }
  const count = await prisma.qualityInspectionRecord.count();
  if (count > 0) return;

  activeQualitySeedPromise = seedQualityData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeQualitySeedPromise = null;
    });
  await activeQualitySeedPromise;
}

function makeCode(prefix: string): string {
  const rnd = Math.floor(Math.random() * 9000 + 1000);
  return `${prefix}-${Date.now().toString().slice(-6)}-${rnd}`;
}

function mapDefectRow(row: QualityDefectRecord): QualityDefectDto {
  return {
    id: row.id,
    defectCode: row.defectCode,
    inspectionCode: row.inspectionCode,
    doorCode: row.doorCode,
    orderCode: row.orderCode,
    modelCode: (row.modelCode === "LINE-H" || row.modelCode === "GLASS-S"
      ? row.modelCode
      : "FLAT") as DoorModelCode,
    colorCode: row.colorCode as DoorColorCode,
    checkType: row.checkType as QualityChecklistType,
    reasonCode: row.reasonCode,
    reasonDescriptionAr: row.reasonDescriptionAr,
    suggestedResponsibleStation:
      row.suggestedResponsibleStation as ProductionStationCode,
    responsibleStation: row.responsibleStation as ProductionStationCode,
    attributionOverrideReason: row.attributionOverrideReason,
    suggestedReturnStation: row.suggestedReturnStation as ProductionStationCode,
    returnStation: row.returnStation as ProductionStationCode,
    requiresEngineeringRevision: row.requiresEngineeringRevision,
    photoMetadata: row.photoMetadataJson
      ? (row.photoMetadataJson as unknown as DefectPhotoMetadata)
      : null,
    notesAr: row.notesAr,
    source: row.source as QualityDefectDto["source"],
    createdAt: row.createdAt.toISOString(),
  };
}

function mapInspectionRow(
  row: QualityInspectionRecord & { defects?: QualityDefectRecord[] }
): QualityInspectionDto {
  return {
    id: row.id,
    inspectionCode: row.inspectionCode,
    doorCode: row.doorCode,
    orderCode: row.orderCode,
    customerName: row.customerName,
    modelCode: (row.modelCode === "LINE-H" || row.modelCode === "GLASS-S"
      ? row.modelCode
      : "FLAT") as DoorModelCode,
    colorCode: row.colorCode as DoorColorCode,
    colorNameAr: row.colorNameAr,
    attemptNumber: row.attemptNumber,
    inspectionType: row.inspectionType as QualityInspectionType,
    status: row.status as QualityInspectionStatus,
    inspectorId: row.inspectorId,
    inspectorName: row.inspectorName,
    specVersion: row.specVersion,
    queueEnteredAt: row.queueEnteredAt.toISOString(),
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    result:
      row.result === "PASSED" || row.result === "FAILED" ? row.result : null,
    checklist: Array.isArray(row.checklistJson)
      ? (row.checklistJson as unknown as QualityChecklistItem[])
      : [],
    defects: (row.defects ?? []).map(mapDefectRow),
    summaryNoteAr: row.summaryNoteAr,
    linkedReworkPlanCode: row.linkedReworkPlanCode,
    source: row.source as QualityInspectionDto["source"],
  };
}

function mapReworkPlanRow(row: QualityReworkPlan): QualityReworkPlanDto {
  return {
    id: row.id,
    reworkPlanCode: row.reworkPlanCode,
    doorCode: row.doorCode,
    orderCode: row.orderCode,
    sourceInspectionCode: row.sourceInspectionCode,
    status: row.status as QualityReworkPlanStatus,
    targetStation: row.targetStation as ProductionStationCode,
    requiredOperations: Array.isArray(row.requiredOperationsJson)
      ? (row.requiredOperationsJson as unknown as ReworkRouteStepCode[])
      : buildReworkRouteSteps(row.targetStation as ProductionStationCode),
    completedOperations: Array.isArray(row.completedOperationsJson)
      ? (row.completedOperationsJson as unknown as ProductionStationCode[])
      : [],
    affectedDefectCodes: Array.isArray(row.affectedDefectCodesJson)
      ? (row.affectedDefectCodesJson as unknown as string[])
      : [],
    responsibleStations: Array.isArray(row.responsibleStationsJson)
      ? (row.responsibleStationsJson as unknown as ProductionStationCode[])
      : [],
    reasonAr: row.reasonAr,
    overrideWarningAccepted: row.overrideWarningAccepted,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    source: row.source as QualityReworkPlanDto["source"],
    createdAt: row.createdAt.toISOString(),
  };
}

function mapAuditEventRow(row: QualityAuditEvent): QualityAuditEventDto {
  const evtType = row.eventType as QualityAuditEventType;
  return {
    id: row.id,
    eventCode: row.eventCode,
    doorCode: row.doorCode,
    orderCode: row.orderCode,
    inspectionCode: row.inspectionCode,
    reworkPlanCode: row.reworkPlanCode,
    eventType: evtType,
    eventLabelAr: QUALITY_EVENT_LABELS_AR[evtType] ?? row.eventType,
    actorId: row.actorId,
    actorName: row.actorName,
    actorRole: row.actorRole,
    beforeState: row.beforeState,
    afterState: row.afterState,
    details:
      row.detailsJson && typeof row.detailsJson === "object"
        ? (row.detailsJson as Record<string, unknown>)
        : null,
    occurredAt: row.occurredAt.toISOString(),
  };
}

async function recordAuditEvent(params: {
  doorCode: string;
  orderCode?: string | null;
  inspectionId?: string | null;
  inspectionCode?: string | null;
  reworkPlanCode?: string | null;
  eventType: QualityAuditEventType;
  actorId: string;
  actorName: string;
  actorRole: string;
  beforeState?: string | null;
  afterState?: string | null;
  details?: Record<string, unknown> | null;
}) {
  await prisma.qualityAuditEvent.create({
    data: {
      eventCode: makeCode("QEVT"),
      doorCode: params.doorCode,
      orderCode: params.orderCode ?? null,
      inspectionId: params.inspectionId ?? null,
      inspectionCode: params.inspectionCode ?? null,
      reworkPlanCode: params.reworkPlanCode ?? null,
      eventType: params.eventType,
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      beforeState: params.beforeState ?? null,
      afterState: params.afterState ?? null,
      detailsJson: params.details
        ? (params.details as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      source: "LIVE_QUALITY",
    },
  });
}

/**
 * P0-4: takes the door's version lease before any QC satellite rows are written, so a
 * concurrent station scan / board action can never interleave with this decision.
 */
async function leaseBoardDoor(door: ProductionBoardDoorDto): Promise<void> {
  try {
    door.version = await claimBoardDoorVersion(door.doorCode, door.version);
  } catch (err) {
    if (err instanceof ConcurrentDoorModificationError) {
      throw new QualityServiceError(err.message, 409, err.code);
    }
    throw err;
  }
}

async function persistBoardDoor(door: ProductionBoardDoorDto): Promise<void> {
  try {
    door.version = await casUpdateBoardDoor(door.doorCode, door.version, {
      locationKind: door.locationKind,
      locationStation: door.locationStation,
      enteredLocationAt: new Date(door.enteredLocationAt),
      lastProgressAt: new Date(door.lastProgressAt),
      lastScanAt: new Date(door.lastProgressAt),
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
      qualityRecordsJson:
        door.qualityRecords as unknown as Prisma.InputJsonValue,
    });
  } catch (err) {
    if (err instanceof ConcurrentDoorModificationError) {
      throw new QualityServiceError(err.message, 409, err.code);
    }
    throw err;
  }
}

/**
 * Mirrors real-time quality decisions to Screen 24 `WorkOrderUnit` without altering commercial order status!
 */
async function mirrorQualityDecisionToWorkOrderUnit(params: {
  doorCode: string;
  decision: "PASSED" | "REWORK" | "HOLD";
  targetStation?: ProductionStationCode;
  reworkReason?: string | null;
}): Promise<void> {
  if (params.decision === "PASSED") {
    await prisma.workOrderUnit
      .updateMany({
        where: { doorCode: params.doorCode },
        data: {
          currentStation: "FINISHED",
          productionState: "COMPLETED",
          qualityState: "PASSED",
          isHeld: false,
          holdReason: null,
          isRework: false,
          readyAt: new Date(),
          lastEventAt: new Date(),
        },
      })
      .catch(() => undefined);
    return;
  }

  if (params.decision === "REWORK") {
    await prisma.workOrderUnit
      .updateMany({
        where: { doorCode: params.doorCode },
        data: {
          currentStation: params.targetStation ?? "CUTTING",
          productionState: "QUEUED",
          qualityState: "REWORK_REQUIRED",
          isHeld: false,
          holdReason: null,
          isRework: true,
          reworkReason: params.reworkReason ?? "إعادة عمل بقرار الجودة",
          lastEventAt: new Date(),
        },
      })
      .catch(() => undefined);
    return;
  }

  await prisma.workOrderUnit
    .updateMany({
      where: { doorCode: params.doorCode },
      data: {
        currentStation: "QUALITY_CHECK",
        qualityState: "REWORK_REQUIRED",
        isHeld: true,
        holdReason: params.reworkReason ?? "حجز جودة بانتظار اعتماد المعالجة",
        lastEventAt: new Date(),
      },
    })
    .catch(() => undefined);
}

async function loadPublishedQualityDefectCatalog() {
  try {
    const published = await getPublishedRulesForConsumers(true);
    const merged = mergePublishedDefectReasonsForQuality(
      published.defectReasons ?? null
    );
    return {
      rulesVersion: published.rulesVersion,
      activeCatalog: merged.activeCatalog,
      allReasonsMap: merged.allReasonsMap,
    };
  } catch {
    return {
      rulesVersion: null,
      activeCatalog: [...DEFECT_REASON_CATALOG],
      allReasonsMap: { ...DEFECT_REASON_MAP },
    };
  }
}

export async function getQualityWorkspace(
  role: QualityRoleKey
): Promise<QualityWorkspaceResponse> {
  const roleMeta = QUALITY_ROLES[role] ?? QUALITY_ROLES.production_manager;

  // Ensure shared production board + quality tables are auto-seeded
  const boardWs = await getProductionBoardWorkspace("production_manager");
  await ensureQualitySeededSafe();

  // STRICT SERVER-SIDE RBAC: External roles (distributor / customer) receive ZERO internal quality data!
  if (!roleMeta.canAccessQuality) {
    return {
      schemaVersion: QUALITY_SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      role: roleMeta.key,
      restrictedExternalRole: true,
      publishedRulesVersion: null,
      defectReasonCatalog: [],
      doors: [],
      inspections: [],
      defects: [],
      reworkPlans: [],
      events: [],
    };
  }

  const [inspectionRows, defectRows, reworkRows, eventRows, defectCatalogMeta] =
    await Promise.all([
      prisma.qualityInspectionRecord.findMany({
        include: { defects: { orderBy: { createdAt: "asc" } } },
        orderBy: [{ startedAt: "desc" }],
      }),
      prisma.qualityDefectRecord.findMany({
        orderBy: { createdAt: "desc" },
      }),
      prisma.qualityReworkPlan.findMany({
        orderBy: { createdAt: "desc" },
      }),
      prisma.qualityAuditEvent.findMany({
        orderBy: { occurredAt: "desc" },
        take: 150,
      }),
      loadPublishedQualityDefectCatalog(),
    ]);

  return {
    schemaVersion: QUALITY_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    role: roleMeta.key,
    restrictedExternalRole: false,
    publishedRulesVersion: defectCatalogMeta.rulesVersion,
    defectReasonCatalog: defectCatalogMeta.activeCatalog,
    doors: boardWs.doors,
    inspections: inspectionRows.map(mapInspectionRow),
    defects: defectRows.map(mapDefectRow),
    reworkPlans: reworkRows.map(mapReworkPlanRow),
    events: eventRows.map(mapAuditEventRow),
  };
}

export async function executeQualityAction(
  payload: QualityActionPayload
): Promise<{
  workspace: QualityWorkspaceResponse;
  messageAr: string;
  inspection?: QualityInspectionDto;
  reworkPlan?: QualityReworkPlanDto;
  alreadyInProgress?: boolean;
  passSummary?: {
    doorCode: string;
    orderCode: string;
    inspectionCode: string;
    inspectorName: string;
    completedAt: string;
    attemptNumber: number;
  };
}> {
  const roleMeta = QUALITY_ROLES[payload.role];
  if (!roleMeta) {
    throw new QualityServiceError("دور المستخدم غير معروف.", 400);
  }
  if (!roleMeta.canAccessQuality) {
    throw new QualityServiceError(
      "غير مصرح للأدوار الخارجية بتنفيذ أي إجراءات داخل نظام الجودة.",
      403,
      "FORBIDDEN_ROLE"
    );
  }

  // 1. RESET DEMO DATA
  if (payload.action === "RESET_DEMO_DATA") {
    if (!roleMeta.canUseDemoTools) {
      throw new QualityServiceError(
        "إعادة ضبط بيانات العرض متاحة لمدير الإنتاج أو مسؤول الجودة أو مدير المصنع فقط.",
        403
      );
    }
    await seedProductionBoardData(prisma, true);
    await seedQualityData(prisma, true);
    const workspace = await getQualityWorkspace(payload.role);
    return {
      workspace,
      messageAr:
        "تمت استعادة بيانات الجودة وإعادة العمل ولوحة الإنتاج الافتراضية بنجاح (مع الحفاظ على أوامر التشغيل الحية).",
    };
  }

  // 2. IMPORT JSON
  if (payload.action === "IMPORT_JSON") {
    if (!roleMeta.canImportJson) {
      throw new QualityServiceError(
        "استيراد ملفات JSON متاح لمدير الإنتاج أو مدير المصنع فقط.",
        403
      );
    }
    const validated = validateQualityImportJson(payload.rawJson);
    if (!validated.ok) {
      throw new QualityServiceError(validated.errorAr, 400, "INVALID_JSON");
    }

    let importedDoors = 0;
    let skippedDoors = 0;
    for (const d of validated.doorsToImport) {
      const existing = await prisma.productionBoardDoor.findUnique({
        where: { doorCode: d.doorCode },
        select: { doorCode: true },
      });
      if (existing) {
        skippedDoors += 1;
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
          frameSpecAr: d.frameSpecAr ?? null,
          lockSpecAr: d.lockSpecAr ?? null,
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
          currentOperationJson: Prisma.JsonNull,
          activeStopJson: Prisma.JsonNull,
          activeReworkJson: Prisma.JsonNull,
          eventsJson: d.events as unknown as Prisma.InputJsonValue,
          qualityRecordsJson:
            d.qualityRecords as unknown as Prisma.InputJsonValue,
          source: "IMPORTED_JSON",
        },
      });
      importedDoors += 1;
    }

    await recordAuditEvent({
      doorCode: validated.doorsToImport[0]?.doorCode ?? "IMPORT",
      orderCode: validated.doorsToImport[0]?.orderCode ?? null,
      eventType: "JSON_IMPORTED",
      actorId: roleMeta.actorId,
      actorName: roleMeta.actorName,
      actorRole: roleMeta.key,
      details: { importedDoors, skippedDoors },
    });

    const workspace = await getQualityWorkspace(payload.role);
    return {
      workspace,
      messageAr: `تم التحقق من ملف JSON واستيراد ${importedDoors} وحدة باب بنجاح${
        skippedDoors > 0 ? ` (وتجاوز ${skippedDoors} وحدة موجودة مسبقاً)` : ""
      }.`,
    };
  }

  // All remaining operational mutations require inspection/decision authority (blocks station_worker with 403!)
  if (!roleMeta.canInspectAndDecide) {
    throw new QualityServiceError(
      "هذا الإجراء مخصص لمدير الإنتاج أو مسؤول الفحص والجودة فقط.",
      403,
      "FORBIDDEN_ACTION"
    );
  }

  const currentWs = await getQualityWorkspace(payload.role);
  const now = new Date();
  const nowIso = now.toISOString();

  // 3. START_INSPECTION
  if (payload.action === "START_INSPECTION") {
    const door = currentWs.doors.find(
      (d) => d.doorCode.toUpperCase() === payload.doorCode.trim().toUpperCase()
    );
    const doorInspections = currentWs.inspections.filter(
      (i) => i.doorCode === door?.doorCode
    );
    const eligibility = evaluateDoorQualityEligibility(door, doorInspections);

    if (!eligibility.eligible || !door) {
      throw new QualityServiceError(
        `${eligibility.headlineAr} — ${eligibility.detailAr}`,
        409,
        eligibility.eligible ? "INELIGIBLE" : eligibility.reasonCode
      );
    }

    // Prevent duplicate active inspection on the same door (Section 9)
    if (
      eligibility.mode === "RESUME_IN_PROGRESS" &&
      eligibility.activeInspectionCode
    ) {
      const activeInsp = doorInspections.find(
        (i) => i.inspectionCode === eligibility.activeInspectionCode
      )!;
      return {
        workspace: currentWs,
        inspection: activeInsp,
        alreadyInProgress: true,
        messageAr: `تمت استعادة الفحص الجاري (${activeInsp.inspectionCode}) للباب ${door.doorCode} دون إنشاء سجل مكرر.`,
      };
    }

    const inspectionCode = makeCode("QINSP");
    const inspectorName = payload.inspectorName?.trim() || roleMeta.actorName;
    const checklist = createInitialChecklistForDoor(door, inspectionCode);
    const inspectionType: QualityInspectionType =
      eligibility.mode === "REINSPECTION" ? "REINSPECTION" : "INITIAL";

    const created = await prisma.qualityInspectionRecord.create({
      data: {
        inspectionCode,
        doorCode: door.doorCode,
        orderCode: door.orderCode,
        customerName: door.customerName,
        modelCode: door.modelCode,
        colorCode: door.colorCode,
        colorNameAr: door.colorNameAr,
        attemptNumber: eligibility.attemptNumber,
        inspectionType,
        status: "IN_PROGRESS",
        inspectorId: roleMeta.actorId,
        inspectorName,
        specVersion: door.specVersion,
        queueEnteredAt: new Date(door.enteredLocationAt),
        startedAt: now,
        completedAt: null,
        result: null,
        checklistJson: checklist as unknown as Prisma.InputJsonValue,
        summaryNoteAr: null,
        linkedReworkPlanCode: null,
        source: "LIVE_QUALITY",
      },
      include: { defects: true },
    });

    await recordAuditEvent({
      doorCode: door.doorCode,
      orderCode: door.orderCode,
      inspectionId: created.id,
      inspectionCode,
      eventType: "INSPECTION_STARTED",
      actorId: roleMeta.actorId,
      actorName: inspectorName,
      actorRole: roleMeta.key,
      beforeState: "queued",
      afterState: "in_progress",
      details: {
        attemptNumber: eligibility.attemptNumber,
        inspectionType,
        specVersion: door.specVersion,
      },
    });

    const workspace = await getQualityWorkspace(payload.role);
    return {
      workspace,
      inspection: mapInspectionRow(created),
      messageAr:
        inspectionType === "REINSPECTION"
          ? `تم بدء إعادة الفحص (${inspectionCode} — المحاولة ${eligibility.attemptNumber}) للباب ${door.doorCode}.`
          : `تم بدء فحص الجودة (${inspectionCode}) للباب ${door.doorCode}.`,
    };
  }

  // 4. SAVE_CHECKLIST_PROGRESS (persists partial results so inspector never loses work!)
  if (payload.action === "SAVE_CHECKLIST_PROGRESS") {
    const row = await prisma.qualityInspectionRecord.findUnique({
      where: { inspectionCode: payload.inspectionCode },
      include: { defects: true },
    });
    if (!row) {
      throw new QualityServiceError("سجل الفحص غير موجود.", 404);
    }
    if (row.status !== "IN_PROGRESS") {
      throw new QualityServiceError(
        "لا يمكن تعديل نتائج فحص مغلق أو معتمد مسبقاً.",
        409,
        "INSPECTION_CLOSED"
      );
    }

    const prevChecklist = (
      Array.isArray(row.checklistJson) ? row.checklistJson : []
    ) as unknown as QualityChecklistItem[];
    const prevChanged = payload.changedItemType
      ? prevChecklist.find((c) => c.checkType === payload.changedItemType)
      : undefined;
    const nextChanged = payload.changedItemType
      ? payload.checklist.find((c) => c.checkType === payload.changedItemType)
      : undefined;

    const updated = await prisma.qualityInspectionRecord.update({
      where: { id: row.id },
      data: {
        checklistJson: payload.checklist as unknown as Prisma.InputJsonValue,
        summaryNoteAr: payload.summaryNoteAr ?? row.summaryNoteAr,
      },
      include: { defects: true },
    });

    if (payload.changedItemType && nextChanged) {
      const wasPreviouslyEvaluated =
        prevChanged && prevChanged.status !== "UNCHECKED";
      await recordAuditEvent({
        doorCode: row.doorCode,
        orderCode: row.orderCode,
        inspectionId: row.id,
        inspectionCode: row.inspectionCode,
        eventType: wasPreviouslyEvaluated
          ? "CHECKLIST_ITEM_UPDATED"
          : "CHECKLIST_ITEM_RECORDED",
        actorId: roleMeta.actorId,
        actorName: roleMeta.actorName,
        actorRole: roleMeta.key,
        beforeState: prevChanged?.status ?? "UNCHECKED",
        afterState: nextChanged.status,
        details: {
          checkType: nextChanged.checkType,
          labelAr: nextChanged.labelAr,
          measuredWidthMm: nextChanged.measuredWidthMm ?? null,
          measuredHeightMm: nextChanged.measuredHeightMm ?? null,
        },
      });
    }

    const workspace = await getQualityWorkspace(payload.role);
    return {
      workspace,
      inspection: mapInspectionRow(updated),
      messageAr: "تم حفظ تقدم قائمة فحص الجودة بنجاح.",
    };
  }

  // 5. PASS_INSPECTION (Scenarios 1, 2, 9, 15!)
  if (payload.action === "PASS_INSPECTION") {
    const row = await prisma.qualityInspectionRecord.findUnique({
      where: { inspectionCode: payload.inspectionCode },
      include: { defects: true },
    });
    if (!row) {
      throw new QualityServiceError("سجل الفحص غير موجود.", 404);
    }
    // Scenario 15: Prevent duplicate Pass decision!
    if (row.status !== "IN_PROGRESS") {
      throw new QualityServiceError(
        `تم حسم قرار الفحص ${row.inspectionCode} مسبقاً (${row.status === "PASSED" ? "مقبول" : row.status}) ولا يمكن تكرار القرار.`,
        409,
        "ALREADY_DECIDED"
      );
    }

    const door = currentWs.doors.find((d) => d.doorCode === row.doorCode);
    if (!door || door.locationKind !== "quality_queue") {
      throw new QualityServiceError(
        "لا يمكن اعتماد قبول الفحص لأن الباب لم يعد في طابور انتظار الجودة.",
        409,
        "DOOR_NOT_IN_QUALITY_QUEUE"
      );
    }

    // Scenario 2: Block incomplete checklist!
    if (!Array.isArray(payload.checklist) || payload.checklist.length !== 6) {
      throw new QualityServiceError(
        "يجب استكمال جميع بنود الفحص الستة الإلزامية قبل اعتماد القرار.",
        400,
        "INCOMPLETE_CHECKLIST"
      );
    }
    const unchecked = payload.checklist.filter((c) => c.status === "UNCHECKED");
    if (unchecked.length > 0) {
      throw new QualityServiceError(
        `لا يمكن قبول فحص ناقص — البنود غير المفحوصة: ${unchecked
          .map((u) => u.labelAr)
          .join("، ")}.`,
        400,
        "INCOMPLETE_CHECKLIST"
      );
    }

    // Block PASS if ANY item is FAIL!
    const failedItems = payload.checklist.filter((c) => c.status === "FAIL");
    if (failedItems.length > 0) {
      throw new QualityServiceError(
        `لا يمكن قبول الباب لوجود بنود غير مطابقة: ${failedItems
          .map((f) => f.labelAr)
          .join("، ")}. يجب تسجيل عدم المطابقة وخطة المعالجة.`,
        409,
        "HAS_FAILED_ITEMS"
      );
    }

    const inspectorName = payload.inspectorName?.trim() || row.inspectorName;
    const summaryNoteAr =
      payload.summaryNoteAr?.trim() ||
      `اجتاز جميع البنود الستة بنجاح وفق المواصفات المعتمدة (${door.specVersion}).`;

    await leaseBoardDoor(door);

    const updatedInsp = await prisma.qualityInspectionRecord.update({
      where: { id: row.id },
      data: {
        status: "PASSED",
        result: "PASSED",
        inspectorName,
        completedAt: now,
        checklistJson: payload.checklist as unknown as Prisma.InputJsonValue,
        summaryNoteAr,
      },
      include: { defects: true },
    });

    // Update ProductionBoardDoor -> READY (preserving ALL prior failed QC records & manufacturing history!)
    const newQcRec: ProductionQualityRecord = {
      qualityId: row.inspectionCode,
      doorCode: door.doorCode,
      inspectedAt: nowIso,
      inspectorName,
      result: "PASSED",
      findingsAr: summaryNoteAr,
      linkedReworkId: null,
    };

    const actualMin = Math.max(
      1,
      Math.round((now.getTime() - row.startedAt.getTime()) / 60_000)
    );
    const passEvents: ProductionEventRecord[] = [
      {
        eventId: makeCode("EVT-QCPASS"),
        doorCode: door.doorCode,
        type: "QUALITY_PASSED",
        typeLabelAr:
          row.attemptNumber > 1
            ? `اجتياز إعادة فحص الجودة (المحاولة ${row.attemptNumber})`
            : "قبول فحص الجودة النهائي",
        stationCode: "QUALITY_CHECK",
        stationLabelAr: "فحص الجودة النهائي",
        actorName: inspectorName,
        timestamp: nowIso,
        startedAt: row.startedAt.toISOString(),
        endedAt: nowIso,
        actualMinutes: actualMin,
        referenceMinutes: 8,
        varianceMinutes: actualMin - 8,
        resultAr: "مقبول",
        notesAr: summaryNoteAr,
      },
      {
        eventId: makeCode("EVT-READY"),
        doorCode: door.doorCode,
        type: "READY_RECORDED",
        typeLabelAr: "تحويل الباب إلى جاهز بعد الجودة",
        stationCode: null,
        stationLabelAr: "مخزون الجاهز",
        actorName: inspectorName,
        timestamp: nowIso,
        startedAt: null,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: "جاهز (غير مسلّم)",
        notesAr: `تم تحويل الباب ${door.doorCode} إلى منطقة الجاهز بعد اعتماد الفحص ${row.inspectionCode}.`,
      },
    ];

    const updatedDoor: ProductionBoardDoorDto = {
      ...door,
      locationKind: "ready",
      locationStation: null,
      enteredLocationAt: nowIso,
      lastProgressAt: nowIso,
      isStopped: false,
      isRework: false,
      qualityStatus: "PASSED",
      activeStop: null,
      activeRework: null,
      currentOperation: null,
      // Strictly APPEND — NEVER overwrite prior history!
      events: [...door.events, ...passEvents],
      qualityRecords: [...door.qualityRecords, newQcRec],
    };

    await persistBoardDoor(updatedDoor);
    await mirrorQualityDecisionToWorkOrderUnit({
      doorCode: door.doorCode,
      decision: "PASSED",
    });
    await runLifecycleJobs([{ kind: "WF_SHOP_FLOOR_DOOR_EVENT", payload: {
      orderCode: door.orderCode,
      doorCode: door.doorCode,
      eventKind: "QUALITY_PASSED",
      stationCode: "QUALITY_CHECK",
      actorName: inspectorName,
      actorRole: "quality_inspector",
      actorRoleLabelAr: roleMeta.titleAr,
      noteAr: summaryNoteAr,
    } }]);
    await syncQualityPassToPortal({
      orderCode: door.orderCode,
      doorCode: door.doorCode,
    });

    await recordAuditEvent({
      doorCode: door.doorCode,
      orderCode: door.orderCode,
      inspectionId: row.id,
      inspectionCode: row.inspectionCode,
      eventType:
        row.attemptNumber > 1 ? "REINSPECTION_PASSED" : "INSPECTION_PASSED",
      actorId: roleMeta.actorId,
      actorName: inspectorName,
      actorRole: roleMeta.key,
      beforeState: "quality_queue",
      afterState: "ready",
      details: {
        attemptNumber: row.attemptNumber,
        specVersion: door.specVersion,
        summaryNoteAr,
      },
    });

    const workspace = await getQualityWorkspace(payload.role);
    return {
      workspace,
      inspection: mapInspectionRow(updatedInsp),
      passSummary: {
        doorCode: door.doorCode,
        orderCode: door.orderCode,
        inspectionCode: row.inspectionCode,
        inspectorName,
        completedAt: nowIso,
        attemptNumber: row.attemptNumber,
      },
      messageAr: `اجتاز الباب ${door.doorCode} فحص الجودة وتم تحويله إلى «جاهز».`,
    };
  }

  // 6. FAIL_INSPECTION (Scenarios 3, 4, 5, 6, 7, 8, 10!)
  if (payload.action === "FAIL_INSPECTION") {
    const row = await prisma.qualityInspectionRecord.findUnique({
      where: { inspectionCode: payload.inspectionCode },
      include: { defects: true },
    });
    if (!row) {
      throw new QualityServiceError("سجل الفحص غير موجود.", 404);
    }
    if (row.status !== "IN_PROGRESS") {
      throw new QualityServiceError(
        `تم حسم الفحص ${row.inspectionCode} مسبقاً ولا يمكن إعادة إغلاقه.`,
        409,
        "ALREADY_DECIDED"
      );
    }

    const door = currentWs.doors.find((d) => d.doorCode === row.doorCode);
    if (!door || door.locationKind !== "quality_queue") {
      throw new QualityServiceError(
        "الباب غير متاح حالياً في طابور الجودة.",
        409
      );
    }

    // Must complete all 6 checklist items and have >= 1 FAIL item
    if (!Array.isArray(payload.checklist) || payload.checklist.length !== 6) {
      throw new QualityServiceError(
        "يجب تقييم جميع بنود الفحص الستة قبل تسجيل عدم المطابقة.",
        400
      );
    }
    const unchecked = payload.checklist.filter((c) => c.status === "UNCHECKED");
    if (unchecked.length > 0) {
      throw new QualityServiceError(
        `يرجى استكمال تقييم البنود المتبقية قبل إغلاق الفحص: ${unchecked
          .map((u) => u.labelAr)
          .join("، ")}.`,
        400,
        "INCOMPLETE_CHECKLIST"
      );
    }

    const failedCheckTypes = new Set(
      payload.checklist
        .filter((c) => c.status === "FAIL")
        .map((c) => c.checkType)
    );
    if (failedCheckTypes.size === 0) {
      throw new QualityServiceError(
        "لا يمكن رفض الفحص دون وجود بند واحد على الأقل بحالة «غير مطابق».",
        400
      );
    }

    if (!Array.isArray(payload.defects) || payload.defects.length === 0) {
      throw new QualityServiceError(
        "يجب تسجيل تفاصيل سبب عيب واحد على الأقل قبل إغلاق الفحص بالرفض.",
        400,
        "MISSING_DEFECTS"
      );
    }

    // Ensure EVERY failed checklist item has at least one documented defect!
    for (const checkType of failedCheckTypes) {
      if (!payload.defects.some((d) => d.checkType === checkType)) {
        const label =
          payload.checklist.find((c) => c.checkType === checkType)?.labelAr ??
          checkType;
        throw new QualityServiceError(
          `يرجى اختيار سبب العيب وتفاصيله للبند غير المطابق «${label}».`,
          400,
          "MISSING_ITEM_DEFECT"
        );
      }
    }

    // Validate each defect's reason, mandatory "other" notes, and station override justification
    // against live published Screen 17 Defect Reasons Catalog (merged with canonical defaults)!
    const liveDefectCatalog = await loadPublishedQualityDefectCatalog();
    const liveReasonsMap = liveDefectCatalog.allReasonsMap;
    const validStations = new Set<ProductionStationCode>(
      PRODUCTION_STATIONS_ORDER
    );
    for (const d of payload.defects) {
      const defMeta = liveReasonsMap[d.reasonCode] ?? DEFECT_REASON_MAP[d.reasonCode];
      if (!defMeta || defMeta.checkType !== d.checkType) {
        throw new QualityServiceError(
          `سبب العيب «${d.reasonCode}» غير مطابق لبند الفحص المحدد.`,
          400
        );
      }
      if (defMeta.requiresNote && !d.notesAr?.trim()) {
        throw new QualityServiceError(
          `الملاحظة النصية إلزامية عند اختيار «${defMeta.labelAr}».`,
          400,
          "NOTE_REQUIRED"
        );
      }
      if (
        !validStations.has(d.responsibleStation) ||
        !validStations.has(d.returnStation)
      ) {
        throw new QualityServiceError(
          "المحطة المسؤولة أو محطة العودة يجب أن تكون ضمن المحطات الخمس المعتمدة.",
          400
        );
      }
      if (
        d.responsibleStation !== defMeta.suggestedResponsibleStation &&
        !d.attributionOverrideReason?.trim()
      ) {
        throw new QualityServiceError(
          `عند تغيير المحطة المسؤولة المقترحة («${STATION_NAME_AR[defMeta.suggestedResponsibleStation]}» ← «${STATION_NAME_AR[d.responsibleStation]}») يجب إدخال سبب مختصر للتعديل.`,
          400,
          "OVERRIDE_REASON_REQUIRED"
        );
      }
    }

    if (!validStations.has(payload.targetStation)) {
      throw new QualityServiceError(
        "يجب تحديد محطة بدء إعادة العمل من المحطات الخمس.",
        400
      );
    }

    // Validate targetStation does not silently skip an earlier required defect!
    const targetValidation = validateReworkTargetAgainstDefects(
      payload.targetStation,
      payload.defects
    );
    if (
      targetValidation.hasSkippedEarlierDefects &&
      !payload.overrideWarningAccepted
    ) {
      throw new QualityServiceError(
        targetValidation.warningMessageAr ??
          "محطة العودة المختارة تتجاوز عيباً يتطلب محطة أقدم.",
        409,
        "REWORK_TARGET_SKIPS_DEFECT"
      );
    }

    const inspectorName = payload.inspectorName?.trim() || row.inspectorName;
    const reworkPlanCode = makeCode("RWKP");
    const recPlan = computeRecommendedReworkPlan(payload.defects);
    const routeSteps = buildReworkRouteSteps(payload.targetStation);
    const createdDefectCodes: string[] = [];

    await leaseBoardDoor(door);

    for (const d of payload.defects) {
      const defMeta = (liveReasonsMap[d.reasonCode] ?? DEFECT_REASON_MAP[d.reasonCode])!;
      const defectCode = makeCode("DEF");
      createdDefectCodes.push(defectCode);

      await prisma.qualityDefectRecord.create({
        data: {
          defectCode,
          inspectionId: row.id,
          inspectionCode: row.inspectionCode,
          doorCode: door.doorCode,
          orderCode: door.orderCode,
          modelCode: door.modelCode,
          colorCode: door.colorCode,
          checkType: d.checkType,
          reasonCode: d.reasonCode,
          reasonDescriptionAr: defMeta.labelAr,
          suggestedResponsibleStation: defMeta.suggestedResponsibleStation,
          responsibleStation: d.responsibleStation,
          attributionOverrideReason:
            d.responsibleStation !== defMeta.suggestedResponsibleStation
              ? d.attributionOverrideReason?.trim() ?? null
              : null,
          suggestedReturnStation: defMeta.suggestedReturnStation,
          returnStation: d.returnStation,
          requiresEngineeringRevision: Boolean(d.requiresEngineeringRevision),
          photoMetadataJson: d.photoMetadata
            ? (d.photoMetadata as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          notesAr: d.notesAr?.trim() || null,
          source: "LIVE_QUALITY",
        },
      });

      await recordAuditEvent({
        doorCode: door.doorCode,
        orderCode: door.orderCode,
        inspectionId: row.id,
        inspectionCode: row.inspectionCode,
        reworkPlanCode,
        eventType: "DEFECT_RECORDED",
        actorId: roleMeta.actorId,
        actorName: inspectorName,
        actorRole: roleMeta.key,
        details: {
          defectCode,
          reasonCode: d.reasonCode,
          reasonLabelAr: defMeta.labelAr,
          responsibleStation: d.responsibleStation,
          returnStation: d.returnStation,
        },
      });

      if (d.responsibleStation !== defMeta.suggestedResponsibleStation) {
        await recordAuditEvent({
          doorCode: door.doorCode,
          orderCode: door.orderCode,
          inspectionId: row.id,
          inspectionCode: row.inspectionCode,
          reworkPlanCode,
          eventType: "STATION_ATTRIBUTION_OVERRIDDEN",
          actorId: roleMeta.actorId,
          actorName: inspectorName,
          actorRole: roleMeta.key,
          beforeState: defMeta.suggestedResponsibleStation,
          afterState: d.responsibleStation,
          details: {
            defectCode,
            overrideReason: d.attributionOverrideReason?.trim(),
          },
        });
      }
    }

    const isApprovedNow = payload.resolutionMode === "APPROVE_AND_ROUTE_REWORK";
    const planReasonAr =
      payload.reworkReasonAr.trim() ||
      `معالجة ${payload.defects.length} عيب مسجل بدءاً من محطة ${STATION_NAME_AR[payload.targetStation]}.`;

    const createdPlan = await prisma.qualityReworkPlan.create({
      data: {
        reworkPlanCode,
        doorCode: door.doorCode,
        orderCode: door.orderCode,
        sourceInspectionId: row.id,
        sourceInspectionCode: row.inspectionCode,
        status: isApprovedNow ? "APPROVED" : "PROPOSED",
        targetStation: payload.targetStation,
        requiredOperationsJson: routeSteps as unknown as Prisma.InputJsonValue,
        // STRICT RULE (Section 22 & 23): Future rework steps are NEVER pre-marked as completed!
        completedOperationsJson: [] as unknown as Prisma.InputJsonValue,
        affectedDefectCodesJson:
          createdDefectCodes as unknown as Prisma.InputJsonValue,
        responsibleStationsJson:
          recPlan.distinctResponsibleStations as unknown as Prisma.InputJsonValue,
        reasonAr: planReasonAr,
        overrideWarningAccepted: Boolean(payload.overrideWarningAccepted),
        approvedBy: isApprovedNow ? inspectorName : null,
        approvedAt: isApprovedNow ? now : null,
        startedAt: null,
        completedAt: null,
        source: "LIVE_QUALITY",
      },
    });

    const defectSummaryText = payload.defects
      .map(
        (d) =>
          liveReasonsMap[d.reasonCode]?.labelAr ??
          DEFECT_REASON_MAP[d.reasonCode]?.labelAr ??
          d.reasonCode
      )
      .join(" + ");
    const summaryNoteAr =
      payload.summaryNoteAr?.trim() ||
      `عدم مطابقة (${payload.defects.length} عيب): ${defectSummaryText}.`;

    const updatedInsp = await prisma.qualityInspectionRecord.update({
      where: { id: row.id },
      data: {
        status: "FAILED",
        result: "FAILED",
        inspectorName,
        completedAt: now,
        checklistJson: payload.checklist as unknown as Prisma.InputJsonValue,
        summaryNoteAr,
        linkedReworkPlanCode: reworkPlanCode,
      },
      include: { defects: true },
    });

    // Update ProductionBoardDoor cleanly (NEVER marks Ready; NEVER alters commercial order to REJECTED; NEVER wipes prior history!)
    const qcFailRec: ProductionQualityRecord = {
      qualityId: row.inspectionCode,
      doorCode: door.doorCode,
      inspectedAt: nowIso,
      inspectorName,
      result: "FAILED_REWORK",
      findingsAr: summaryNoteAr,
      linkedReworkId: reworkPlanCode,
    };

    const actualMin = Math.max(
      1,
      Math.round((now.getTime() - row.startedAt.getTime()) / 60_000)
    );

    const newBoardEvents: ProductionEventRecord[] = [
      {
        eventId: makeCode("EVT-QCFAIL"),
        doorCode: door.doorCode,
        type: "QUALITY_FAILED",
        typeLabelAr:
          row.attemptNumber > 1
            ? `رفض إعادة فحص الجودة (المحاولة ${row.attemptNumber})`
            : "رفض فحص الجودة — تسجيل عدم مطابقة",
        stationCode: "QUALITY_CHECK",
        stationLabelAr: "فحص الجودة النهائي",
        actorName: inspectorName,
        timestamp: nowIso,
        startedAt: row.startedAt.toISOString(),
        endedAt: nowIso,
        actualMinutes: actualMin,
        referenceMinutes: 8,
        varianceMinutes: actualMin - 8,
        resultAr: isApprovedNow
          ? `إعادة عمل — بانتظار ${STATION_NAME_AR[payload.targetStation]}`
          : "حجز جودة — بانتظار قرار المعالجة",
        notesAr: summaryNoteAr,
      },
    ];

    let updatedDoor: ProductionBoardDoorDto;
    if (isApprovedNow) {
      const reworkRecord: ProductionReworkRecord = {
        reworkId: reworkPlanCode,
        doorCode: door.doorCode,
        sourceEventId: newBoardEvents[0]!.eventId,
        sourceStationOrGateAr: "فحص الجودة النهائي",
        reasonAr: summaryNoteAr,
        targetStationCode: payload.targetStation,
        decisionAr: planReasonAr,
        startedAt: nowIso,
        completedAt: null,
        resultAr: null,
        linkedQualityId: row.inspectionCode,
        linkedRevisionCode: door.specVersion,
      };

      newBoardEvents.push({
        eventId: makeCode("EVT-RWKQ"),
        doorCode: door.doorCode,
        type: "REWORK_ASSIGNED",
        typeLabelAr: `إحالة إعادة عمل إلى طابور ${STATION_NAME_AR[payload.targetStation]}`,
        stationCode: payload.targetStation,
        stationLabelAr: STATION_NAME_AR[payload.targetStation],
        actorName: inspectorName,
        timestamp: nowIso,
        startedAt: null,
        endedAt: null,
        actualMinutes: null,
        referenceMinutes: null,
        varianceMinutes: null,
        resultAr: `بانتظار إعادة عمل (${STATION_NAME_AR[payload.targetStation]})`,
        notesAr: `${planReasonAr} — خطة ${reworkPlanCode} (بانتظار تنفيذ المحطة عبر شاشة 11).`,
      });

      // Route to interstation_queue of targetStation (NEVER active inside station before worker starts it — Section 24 & 25!)
      updatedDoor = {
        ...door,
        locationKind: "interstation_queue",
        locationStation: payload.targetStation,
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: false,
        isRework: true,
        qualityStatus: "FAILED_REWORK",
        currentOperation: null,
        activeStop: null,
        activeRework: reworkRecord,
        events: [...door.events, ...newBoardEvents],
        qualityRecords: [...door.qualityRecords, qcFailRec],
      };

      await persistBoardDoor(updatedDoor);
      await mirrorQualityDecisionToWorkOrderUnit({
        doorCode: door.doorCode,
        decision: "REWORK",
        targetStation: payload.targetStation,
        reworkReason: summaryNoteAr,
      });
      await runLifecycleJobs([{ kind: "WF_SHOP_FLOOR_DOOR_EVENT", payload: {
        orderCode: door.orderCode,
        doorCode: door.doorCode,
        eventKind: "QUALITY_FAILED",
        stationCode: payload.targetStation,
        actorName: inspectorName,
        actorRole: "quality_inspector",
        actorRoleLabelAr: roleMeta.titleAr,
        noteAr: summaryNoteAr,
      } }]);
      await emitLiveBusinessNotification({
        dedupeSlug: `qc_rw_${row.inspectionCode}`,
        eventType: "production.rework",
        entityType: "QUALITY",
        entityId: row.inspectionCode,
        orderCode: door.orderCode,
        doorCode: door.doorCode,
        category: "quality",
        severity: "urgent",
        titleAr: `فتح إعادة عمل للباب ${door.doorCode} (${door.orderCode})`,
        messageAr: `عدم مطابقة في فحص الجودة: ${summaryNoteAr} — أُحيل إلى محطة ${STATION_NAME_AR[payload.targetStation]}.`,
        sourceLabelAr: "الجودة وإعادة العمل (12)",
        actionType: "OPEN_QUALITY",
        actionLabelAr: "فتح شاشة الجودة (12)",
        actionTarget: `/quality?orderId=${encodeURIComponent(door.orderCode)}&doorId=${encodeURIComponent(door.doorCode)}`,
        actorId: roleMeta.actorId,
        actorName: inspectorName,
        actorRole: roleMeta.titleAr,
        recipients: [
          { recipientUserId: "USR-PM-001", recipientRole: "production_manager" },
          { recipientUserId: "USR-FM-001", recipientRole: "factory_manager" },
        ],
      });
    } else {
      // Quality Hold: removed from normal quality_queue, NOT in ready, NOT in production station yet!
      updatedDoor = {
        ...door,
        locationKind: "quality_hold",
        locationStation: null,
        enteredLocationAt: nowIso,
        lastProgressAt: nowIso,
        isStopped: true,
        isRework: false,
        qualityStatus: "FAILED_REWORK",
        currentOperation: null,
        activeStop: {
          stopId: makeCode("STP-QH"),
          doorCode: door.doorCode,
          stationCode: "PACKAGING",
          reasonCode: "QUALITY_ISSUE",
          reasonAr: `حجز جودة — بانتظار اعتماد خطة المعالجة (${reworkPlanCode}): ${defectSummaryText}`,
          startedAt: nowIso,
          endedAt: null,
          recordedBy: inspectorName,
          resolvedBy: null,
          resolutionNoteAr: null,
          requiresManagerApproval: true,
          escalatedAt: null,
        },
        activeRework: null,
        events: [...door.events, ...newBoardEvents],
        qualityRecords: [...door.qualityRecords, qcFailRec],
      };

      await persistBoardDoor(updatedDoor);
      await mirrorQualityDecisionToWorkOrderUnit({
        doorCode: door.doorCode,
        decision: "HOLD",
        reworkReason: summaryNoteAr,
      });
      await runLifecycleJobs([{ kind: "WF_SHOP_FLOOR_DOOR_EVENT", payload: {
        orderCode: door.orderCode,
        doorCode: door.doorCode,
        eventKind: "QUALITY_HOLD",
        stationCode: "QUALITY_CHECK",
        actorName: inspectorName,
        actorRole: "quality_inspector",
        actorRoleLabelAr: roleMeta.titleAr,
        noteAr: summaryNoteAr,
      } }]);
    }

    await recordAuditEvent({
      doorCode: door.doorCode,
      orderCode: door.orderCode,
      inspectionId: row.id,
      inspectionCode: row.inspectionCode,
      reworkPlanCode,
      eventType:
        row.attemptNumber > 1 ? "REINSPECTION_FAILED" : "INSPECTION_FAILED",
      actorId: roleMeta.actorId,
      actorName: inspectorName,
      actorRole: roleMeta.key,
      beforeState: "quality_queue",
      afterState: isApprovedNow
        ? `rework_queue:${payload.targetStation}`
        : "quality_hold",
      details: {
        attemptNumber: row.attemptNumber,
        defectCount: createdDefectCodes.length,
        targetStation: payload.targetStation,
        resolutionMode: payload.resolutionMode,
      },
    });

    await recordAuditEvent({
      doorCode: door.doorCode,
      orderCode: door.orderCode,
      inspectionId: row.id,
      inspectionCode: row.inspectionCode,
      reworkPlanCode,
      eventType: isApprovedNow
        ? "DOOR_ROUTED_TO_REWORK"
        : "DOOR_PLACED_ON_QUALITY_HOLD",
      actorId: roleMeta.actorId,
      actorName: inspectorName,
      actorRole: roleMeta.key,
      beforeState: "quality_queue",
      afterState: isApprovedNow
        ? `interstation_queue:${payload.targetStation}`
        : "quality_hold",
      details: {
        targetStation: payload.targetStation,
        requiredOperations: routeSteps,
        planReasonAr,
      },
    });

    const workspace = await getQualityWorkspace(payload.role);
    return {
      workspace,
      inspection: mapInspectionRow(updatedInsp),
      reworkPlan: mapReworkPlanRow(createdPlan),
      messageAr: isApprovedNow
        ? `تم تسجيل عدم المطابقة للباب ${door.doorCode} واعتماد خطة إعادة العمل (${reworkPlanCode}) — أُحيل إلى طابور «${STATION_NAME_AR[payload.targetStation]}».`
        : `تم تسجيل عدم المطابقة وحجز الباب ${door.doorCode} بانتظار اعتماد خطة المعالجة (${reworkPlanCode}).`,
    };
  }

  // 7. APPROVE_HOLD_REWORK_PLAN (approves a PROPOSED plan on a quality_hold door like DR-000565 and routes it!)
  if (payload.action === "APPROVE_HOLD_REWORK_PLAN") {
    if (!roleMeta.canApproveReworkPlan) {
      throw new QualityServiceError(
        "اعتماد خطة إعادة العمل متاح لمدير الإنتاج أو مسؤول الجودة المخول فقط.",
        403
      );
    }

    const planRow = await prisma.qualityReworkPlan.findUnique({
      where: { reworkPlanCode: payload.reworkPlanCode },
    });
    if (!planRow) {
      throw new QualityServiceError("خطة إعادة العمل غير موجودة.", 404);
    }
    if (planRow.status !== "PROPOSED" && planRow.status !== "PENDING_REVIEW") {
      throw new QualityServiceError(
        "هذه الخطة معتمدة أو مكتملة بالفعل.",
        409
      );
    }

    const door = currentWs.doors.find((d) => d.doorCode === planRow.doorCode);
    if (!door) {
      throw new QualityServiceError("الباب المرتبط بالخطة غير موجود.", 404);
    }

    const targetStation = (payload.targetStation ??
      planRow.targetStation) as ProductionStationCode;
    const planDefects = currentWs.defects.filter(
      (d) => d.inspectionCode === planRow.sourceInspectionCode
    );
    const targetValidation = validateReworkTargetAgainstDefects(
      targetStation,
      planDefects
    );
    if (
      targetValidation.hasSkippedEarlierDefects &&
      !payload.overrideWarningAccepted
    ) {
      throw new QualityServiceError(
        targetValidation.warningMessageAr ??
          "محطة العودة المختارة تتجاوز عيباً أقدم.",
        409,
        "REWORK_TARGET_SKIPS_DEFECT"
      );
    }

    const routeSteps = buildReworkRouteSteps(targetStation);
    const finalReason = payload.reasonAr?.trim() || planRow.reasonAr;

    await leaseBoardDoor(door);

    const updatedPlan = await prisma.qualityReworkPlan.update({
      where: { id: planRow.id },
      data: {
        status: "APPROVED",
        targetStation,
        requiredOperationsJson: routeSteps as unknown as Prisma.InputJsonValue,
        reasonAr: finalReason,
        overrideWarningAccepted: Boolean(payload.overrideWarningAccepted),
        approvedBy: roleMeta.actorName,
        approvedAt: now,
      },
    });

    const routeEvt: ProductionEventRecord = {
      eventId: makeCode("EVT-RWKAPP"),
      doorCode: door.doorCode,
      type: "REWORK_ASSIGNED",
      typeLabelAr: `اعتماد خطة إعادة العمل وإحالتها إلى ${STATION_NAME_AR[targetStation]}`,
      stationCode: targetStation,
      stationLabelAr: STATION_NAME_AR[targetStation],
      actorName: roleMeta.actorName,
      timestamp: nowIso,
      startedAt: null,
      endedAt: null,
      actualMinutes: null,
      referenceMinutes: null,
      varianceMinutes: null,
      resultAr: `بانتظار إعادة العمل (${STATION_NAME_AR[targetStation]})`,
      notesAr: `${finalReason} (${planRow.reworkPlanCode}).`,
    };

    const updatedDoor: ProductionBoardDoorDto = {
      ...door,
      locationKind: "interstation_queue",
      locationStation: targetStation,
      enteredLocationAt: nowIso,
      lastProgressAt: nowIso,
      isStopped: false,
      isRework: true,
      qualityStatus: "FAILED_REWORK",
      activeStop: null,
      activeRework: {
        reworkId: planRow.reworkPlanCode,
        doorCode: door.doorCode,
        sourceEventId: routeEvt.eventId,
        sourceStationOrGateAr: "حجز الجودة",
        reasonAr: finalReason,
        targetStationCode: targetStation,
        decisionAr: finalReason,
        startedAt: nowIso,
        completedAt: null,
        resultAr: null,
        linkedQualityId: planRow.sourceInspectionCode,
        linkedRevisionCode: door.specVersion,
      },
      events: [...door.events, routeEvt],
    };

    await persistBoardDoor(updatedDoor);
    await mirrorQualityDecisionToWorkOrderUnit({
      doorCode: door.doorCode,
      decision: "REWORK",
      targetStation,
      reworkReason: finalReason,
    });

    await recordAuditEvent({
      doorCode: door.doorCode,
      orderCode: door.orderCode,
      inspectionId: planRow.sourceInspectionId,
      inspectionCode: planRow.sourceInspectionCode,
      reworkPlanCode: planRow.reworkPlanCode,
      eventType: "REWORK_PLAN_APPROVED",
      actorId: roleMeta.actorId,
      actorName: roleMeta.actorName,
      actorRole: roleMeta.key,
      beforeState: "quality_hold",
      afterState: `interstation_queue:${targetStation}`,
      details: { targetStation, requiredOperations: routeSteps },
    });

    const workspace = await getQualityWorkspace(payload.role);
    return {
      workspace,
      reworkPlan: mapReworkPlanRow(updatedPlan),
      messageAr: `تم اعتماد خطة إعادة العمل (${planRow.reworkPlanCode}) وإحالة الباب ${door.doorCode} إلى طابور «${STATION_NAME_AR[targetStation]}».`,
    };
  }

  // 8. CANCEL_INSPECTION
  if (payload.action === "CANCEL_INSPECTION") {
    const row = await prisma.qualityInspectionRecord.findUnique({
      where: { inspectionCode: payload.inspectionCode },
      include: { defects: true },
    });
    if (!row || row.status !== "IN_PROGRESS") {
      throw new QualityServiceError("لا يوجد فحص جارٍ للإلغاء.", 409);
    }
    const reason = payload.cancelReasonAr.trim();
    if (reason.length < 3) {
      throw new QualityServiceError(
        "يجب توثيق سبب إلغاء الفحص الجاري.",
        400
      );
    }

    const updated = await prisma.qualityInspectionRecord.update({
      where: { id: row.id },
      data: {
        status: "CANCELLED",
        completedAt: now,
        summaryNoteAr: `ملغى: ${reason}`,
      },
      include: { defects: true },
    });

    await recordAuditEvent({
      doorCode: row.doorCode,
      orderCode: row.orderCode,
      inspectionId: row.id,
      inspectionCode: row.inspectionCode,
      eventType: "INSPECTION_CANCELLED",
      actorId: roleMeta.actorId,
      actorName: roleMeta.actorName,
      actorRole: roleMeta.key,
      beforeState: "in_progress",
      afterState: "cancelled",
      details: { cancelReasonAr: reason },
    });

    const workspace = await getQualityWorkspace(payload.role);
    return {
      workspace,
      inspection: mapInspectionRow(updated),
      messageAr: `تم إلغاء الفحص الجاري (${row.inspectionCode}) وإعادة الباب ${row.doorCode} لطابور الفحص.`,
    };
  }

  // 9. SIM_COMPLETE_REWORK_TO_REINSPECTION (Explicit Demo Simulation ONLY — Section 39!)
  if (payload.action === "SIM_COMPLETE_REWORK_TO_REINSPECTION") {
    if (!roleMeta.canUseDemoTools) {
      throw new QualityServiceError(
        "أداة محاكاة اكتمال إعادة العمل مخصصة لأدوار الإدارة والجودة فقط.",
        403
      );
    }
    const door = currentWs.doors.find(
      (d) => d.doorCode.toUpperCase() === payload.doorCode.trim().toUpperCase()
    );
    if (!door || !door.isRework) {
      throw new QualityServiceError(
        "هذا الباب ليس في حالة إعادة عمل نشطة لمحاكاة عودته لإعادة الفحص.",
        409
      );
    }

    const planRow = await prisma.qualityReworkPlan.findFirst({
      where: {
        doorCode: door.doorCode,
        status: { in: ["APPROVED", "IN_PROGRESS"] },
      },
      orderBy: { createdAt: "desc" },
    });

    const targetSt = (planRow?.targetStation ??
      door.activeRework?.targetStationCode ??
      door.locationStation ??
      "CUTTING") as ProductionStationCode;
    const stationsToComplete = PRODUCTION_STATIONS_ORDER.slice(
      Math.max(0, PRODUCTION_STATIONS_ORDER.indexOf(targetSt))
    );

    const simEvents: ProductionEventRecord[] = stationsToComplete.map((st) => ({
      eventId: makeCode(`EVT-SIMRWK-${st}`),
      doorCode: door.doorCode,
      type: "OPERATION_COMPLETED",
      typeLabelAr: `إكمال عملية إعادة العمل في ${STATION_NAME_AR[st]} (محاكاة)`,
      stationCode: st,
      stationLabelAr: STATION_NAME_AR[st],
      actorName: "محاكاة تشغيل المحطة (الشاشة 11)",
      timestamp: nowIso,
      startedAt: new Date(now.getTime() - 12 * 60_000).toISOString(),
      endedAt: nowIso,
      actualMinutes: 12,
      referenceMinutes: 12,
      varianceMinutes: 0,
      resultAr: "مكتملة (إعادة عمل)",
      notesAr: `تم تنفيذ ${STATION_NAME_AR[st]} ضمن خطة إعادة العمل ${planRow?.reworkPlanCode ?? ""} (محاكاة صريحة).`,
    }));

    simEvents.push({
      eventId: makeCode("EVT-REINSPQ"),
      doorCode: door.doorCode,
      type: "QUALITY_QUEUED",
      typeLabelAr: "عودة الباب لطابور إعادة الفحص بعد اكتمال المعالجة",
      stationCode: "QUALITY_CHECK",
      stationLabelAr: "بانتظار إعادة فحص الجودة",
      actorName: "فني طارق الشمري",
      timestamp: nowIso,
      startedAt: null,
      endedAt: null,
      actualMinutes: null,
      referenceMinutes: null,
      varianceMinutes: null,
      resultAr: "بانتظار إعادة الفحص",
      notesAr: `اكتملت عمليات إعادة العمل وعاد الباب ${door.doorCode} لإنشاء محاولة فحص جديدة مستقلة.`,
    });

    await leaseBoardDoor(door);

    if (planRow) {
      await prisma.qualityReworkPlan.update({
        where: { id: planRow.id },
        data: {
          status: "COMPLETED",
          completedOperationsJson:
            stationsToComplete as unknown as Prisma.InputJsonValue,
          startedAt: planRow.startedAt ?? new Date(now.getTime() - 45 * 60_000),
          completedAt: now,
        },
      });
    }

    const updatedDoor: ProductionBoardDoorDto = {
      ...door,
      locationKind: "quality_queue",
      locationStation: null,
      enteredLocationAt: nowIso,
      lastProgressAt: nowIso,
      isStopped: false,
      isRework: false,
      qualityStatus: "FAILED_REWORK",
      currentOperation: null,
      activeStop: null,
      activeRework: null,
      // Preserve ALL prior ops and prior failed QC records!
      events: [...door.events, ...simEvents],
    };

    await persistBoardDoor(updatedDoor);
    await recordAuditEvent({
      doorCode: door.doorCode,
      orderCode: door.orderCode,
      inspectionId: planRow?.sourceInspectionId ?? null,
      inspectionCode: planRow?.sourceInspectionCode ?? null,
      reworkPlanCode: planRow?.reworkPlanCode ?? null,
      eventType: "REWORK_COMPLETED_SIMULATED",
      actorId: roleMeta.actorId,
      actorName: roleMeta.actorName,
      actorRole: roleMeta.key,
      beforeState: `rework:${targetSt}`,
      afterState: "quality_queue",
      details: { completedOperations: stationsToComplete },
    });

    const workspace = await getQualityWorkspace(payload.role);
    return {
      workspace,
      messageAr: `اكتملت عمليات إعادة العمل للباب ${door.doorCode} (محاكاة تشغيل) وعاد إلى طابور انتظار إعادة الفحص.`,
    };
  }

  throw new QualityServiceError("إجراء غير معروف.", 400);
}
