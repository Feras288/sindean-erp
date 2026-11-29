import { Prisma } from "@prisma/client";
import { seedWorkflowData } from "../../../prisma/seed-workflow";
import {
  buildWorkflowTargetHref,
  DEFAULT_WORKFLOW_DEFINITIONS,
  ROLE_PERMISSION_GRANTS,
  WORKFLOW_ROLE_PERMISSIONS,
} from "@/domain/workflow/config";
import {
  applyRoleWorkflowProjection,
  calculateTaskAging,
  calculateWorkflowMetrics,
  checkTaskDependencies,
  computeDeliveryEligibility,
  formatHalalaToSar,
  getNextResponsibleActors,
  getStageProgress,
  validateTaskAssignment,
  validateWorkflowImportJson,
  validateWorkflowTransition,
} from "@/domain/workflow/engine";
import {
  WORKFLOW_SCHEMA_VERSION,
  type WorkflowActorDirectoryItem,
  type WorkflowBlockerCategory,
  type WorkflowBlockerDto,
  type WorkflowBlockerScope,
  type WorkflowBlockerSeverity,
  type WorkflowBlockerStatus,
  type WorkflowCoordinationNote,
  type WorkflowDefinitionDto,
  type WorkflowDepartmentCode,
  type WorkflowDependencyDto,
  type WorkflowDependencyStatus,
  type WorkflowDependencyType,
  type WorkflowDoorSnapshot,
  type WorkflowEntityType,
  type WorkflowEventDto,
  type WorkflowFinancialSnapshot,
  type WorkflowImportValidationReport,
  type WorkflowInstanceDto,
  type WorkflowMajorStageCode,
  type WorkflowMaterialSnapshot,
  type WorkflowOverallOrderStatus,
  type WorkflowPriority,
  type WorkflowRecordSource,
  type WorkflowRevisionSnapshot,
  type WorkflowRoleKey,
  type WorkflowSimulationEventKind,
  type WorkflowStageInstanceDto,
  type WorkflowStageStatus,
  type WorkflowTaskDto,
  type WorkflowTaskStatus,
  type WorkflowTaskType,
  type WorkflowTransitionValidationResult,
  type WorkflowWorkspaceResponse,
} from "@/domain/workflow/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import { drainLifecycleOutbox } from "./lifecycle-outbox";
import { reconcileLiveOrdersIntoWorkflow } from "./workflow-lifecycle-bridge";

export class WorkflowServiceError extends Error {
  statusCode: number;
  code?: string;
  meta?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 400,
    code?: string,
    meta?: Record<string, unknown>
  ) {
    super(message);
    this.name = "WorkflowServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type WorkflowActionPayload =
  | {
      action: "REFRESH_LIVE_SYNC";
      role: WorkflowRoleKey;
    }
  | {
      action: "REASSIGN_TASK";
      role: WorkflowRoleKey;
      taskId: string;
      targetUserId: string;
      dueAt?: string | null;
      reasonAr: string;
    }
  | {
      action: "UPDATE_TASK_SCHEDULE";
      role: WorkflowRoleKey;
      taskId: string;
      dueAt?: string | null;
      priority?: WorkflowPriority;
      reasonAr: string;
    }
  | {
      action: "ADD_COORDINATION_NOTE";
      role: WorkflowRoleKey;
      taskId: string;
      noteText: string;
    }
  | {
      action: "ESCALATE_OR_FOLLOWUP";
      role: WorkflowRoleKey;
      taskId: string;
      mode: "FOLLOWUP" | "ESCALATE";
      recipientUserId?: string;
      messageAr: string;
    }
  | {
      action: "ATTEMPT_CLOSE_TASK_MANUAL";
      role: WorkflowRoleKey;
      taskId: string;
    }
  | {
      action: "VALIDATE_TRANSITION";
      role: WorkflowRoleKey;
      orderCode: string;
      requestedTarget:
        | "APPROVED"
        | "WO_RELEASED"
        | "WO_IN_PROGRESS"
        | "DOOR_READY"
        | "PAYMENT_CONFIRMED"
        | "DELIVERED";
      targetDoorCode?: string;
    }
  | {
      action: "RESOLVE_BLOCKER_VERIFIED";
      role: WorkflowRoleKey;
      blockerId: string;
      resolutionNoteAr: string;
    }
  | {
      action: "SIMULATE_EVENT";
      role: WorkflowRoleKey;
      simulationKind: WorkflowSimulationEventKind;
      orderCode?: string;
      doorCode?: string;
    }
  | {
      action: "IMPORT_JSON";
      role: WorkflowRoleKey;
      rawJson: string;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: WorkflowRoleKey;
    };

export interface WorkflowActionResult {
  ok: boolean;
  messageAr: string;
  workspace: WorkflowWorkspaceResponse;
  transitionValidation?: WorkflowTransitionValidationResult;
  importReport?: WorkflowImportValidationReport;
}

let activeWorkflowSeedPromise: Promise<void> | null = null;

async function ensureWorkflowSeededSafe(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeWorkflowSeedPromise) {
    await activeWorkflowSeedPromise;
    return;
  }
  const count = await prisma.workflowInstance.count();
  if (count > 0) return;

  activeWorkflowSeedPromise = seedWorkflowData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeWorkflowSeedPromise = null;
    });

  await activeWorkflowSeedPromise;
}

// ============================================================================
// CANONICAL INTERNAL ACTOR DIRECTORY (Live IamUser + deterministic fallback)
// ============================================================================

const FALLBACK_ACTORS: WorkflowActorDirectoryItem[] = [
  {
    userId: "USR-FM-001",
    fullName: "م. عبدالكريم السديري",
    roleId: "factory_manager",
    roleNameAr: "مدير المصنع",
    departmentCode: "FACTORY_MANAGEMENT",
    status: "active",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.factory_manager,
  },
  {
    userId: "USR-FM-002",
    fullName: "م. تركي المنصور",
    roleId: "factory_manager",
    roleNameAr: "مدير المصنع",
    departmentCode: "FACTORY_MANAGEMENT",
    status: "disabled",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.factory_manager,
  },
  {
    userId: "USR-PM-001",
    fullName: "م. راشد القحطاني",
    roleId: "production_manager",
    roleNameAr: "مدير الإنتاج",
    departmentCode: "PRODUCTION_WO",
    status: "active",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.production_manager,
  },
  {
    userId: "USR-CO-001",
    fullName: "أ. ريم الشهري",
    roleId: "coordinator",
    roleNameAr: "منسق الطلبات",
    departmentCode: "COORDINATION_REVIEW",
    status: "active",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.coordinator,
  },
  {
    userId: "USR-CO-002",
    fullName: "أ. نواف السبيعي",
    roleId: "coordinator",
    roleNameAr: "منسق الطلبات",
    departmentCode: "COORDINATION_REVIEW",
    status: "active",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.coordinator,
  },
  {
    userId: "USR-SR-001",
    fullName: "خالد العتيبي",
    roleId: "sales_rep",
    roleNameAr: "مندوب المبيعات",
    departmentCode: "SALES_DISTRIBUTOR",
    status: "active",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.sales_rep,
  },
  {
    userId: "USR-SR-002",
    fullName: "عمر الدوسري",
    roleId: "sales_rep",
    roleNameAr: "مندوب المبيعات",
    departmentCode: "SALES_DISTRIBUTOR",
    status: "disabled",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.sales_rep,
  },
  {
    userId: "USR-WO-001",
    fullName: "أ. فهد المطيري",
    roleId: "warehouse_officer",
    roleNameAr: "مسؤول المستودع",
    departmentCode: "WAREHOUSE_MATERIALS",
    status: "active",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.warehouse_officer,
  },
  {
    userId: "USR-FO-001",
    fullName: "أ. سارة العجلان",
    roleId: "finance_officer",
    roleNameAr: "مسؤول المالية",
    departmentCode: "FINANCE_DELIVERY",
    status: "active",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.finance_officer,
  },
  {
    userId: "USR-FO-002",
    fullName: "أ. منيرة الحربي",
    roleId: "finance_officer",
    roleNameAr: "مسؤول المالية",
    departmentCode: "FINANCE_DELIVERY",
    status: "active",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.finance_officer,
  },
  {
    userId: "USR-QI-001",
    fullName: "م. نورة الدوسري",
    roleId: "quality_inspector",
    roleNameAr: "مسؤول الجودة",
    departmentCode: "QUALITY",
    status: "active",
    assignedStationCode: null,
    permissions: ROLE_PERMISSION_GRANTS.quality_inspector,
  },
  {
    userId: "USR-SW-002",
    fullName: "أحمد الحربي",
    roleId: "station_worker",
    roleNameAr: "عامل المحطة",
    departmentCode: "PRODUCTION_WO",
    status: "active",
    assignedStationCode: "CUTTING",
    permissions: ROLE_PERMISSION_GRANTS.station_worker,
  },
];

async function loadWorkflowActorsDirectory(): Promise<WorkflowActorDirectoryItem[]> {
  const byId = new Map<string, WorkflowActorDirectoryItem>(
    FALLBACK_ACTORS.map((a) => [a.userId, a])
  );

  try {
    const iamRows = await prisma.iamUser.findMany({
      where: { accountType: "INTERNAL" },
      orderBy: { userId: "asc" },
    });

    for (const row of iamRows) {
      const roleId = row.roleId as WorkflowRoleKey;
      const roleMeta = WORKFLOW_ROLE_PERMISSIONS[roleId];
      if (!roleMeta) continue;
      byId.set(row.userId, {
        userId: row.userId,
        fullName: row.fullName,
        roleId,
        roleNameAr: roleMeta.titleAr,
        departmentCode: roleMeta.departmentCode ?? "FACTORY_MANAGEMENT",
        status: row.status as "active" | "pending_activation" | "disabled",
        assignedStationCode: row.assignedStationCode,
        permissions: ROLE_PERMISSION_GRANTS[roleId] ?? [],
      });
    }
  } catch {
    // Fallback directory already loaded
  }

  return Array.from(byId.values());
}

// ============================================================================
// CROSS-SCREEN AUDIT BRIDGE (Section 34 -> Screen 23 CentralAuditEvent + Screen 02)
// ============================================================================

async function recordCrossScreenAuditEvent(params: {
  eventId: string;
  eventType: string;
  operation: string;
  entityType: "ORDER" | "DOOR" | "MATERIAL" | "PAYMENT";
  entityId: string;
  entityLabel: string;
  relatedOrderId: string;
  actorRole: WorkflowRoleKey;
  summaryAr: string;
  reasonAr?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  correlationId?: string | null;
  isSimulation?: boolean;
}): Promise<void> {
  const actor = WORKFLOW_ROLE_PERMISSIONS[params.actorRole];
  const now = new Date();
  const dedupeKey = `25-workflow::${params.eventId}`;

  try {
    await prisma.centralAuditEvent.upsert({
      where: { dedupeKey },
      update: {},
      create: {
        eventId: `WF-AUD-${params.eventId}`,
        eventType: params.eventType,
        eventCategory: "ORDERS",
        operationGroup: "UPDATE",
        eventStatus: params.isSimulation ? "SIMULATION" : "SUCCESS",
        occurredAt: now,
        recordedAt: now,
        actorId: actor.defaultActorId,
        actorDisplayNameSnapshot: actor.defaultActorName,
        actorRoleSnapshot: params.actorRole,
        actorRoleLabelArSnapshot: actor.titleAr,
        actorScopeSnapshot: actor.departmentCode ?? "FACTORY",
        entityType: params.entityType,
        entityId: params.entityId,
        entityDisplayLabel: params.entityLabel,
        relatedOrderId: params.relatedOrderId,
        operation: params.operation,
        summary: params.summaryAr,
        reason: params.reasonAr ?? null,
        sourceModule: "25-workflow",
        sourceEventId: params.eventId,
        dedupeKey,
        correlationId: params.correlationId ?? `CORR-${params.relatedOrderId}`,
        causationEventId: null,
        beforeJson: params.before
          ? (params.before as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        afterJson: params.after
          ? (params.after as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        changesJson: Prisma.JsonNull,
        metadataJson: {
          screen: "25-workflow",
          isSimulation: Boolean(params.isSimulation),
        } as unknown as Prisma.InputJsonValue,
        hasFullSnapshot: false,
        isSimulation: Boolean(params.isSimulation),
        isSecuritySensitive: false,
        recordOrigin: params.isSimulation ? "DEMO_SIMULATION" : "LIVE_SYNC",
      },
    });
  } catch {
    // Non-fatal if audit table is unavailable
  }

  try {
    await prisma.factoryActivityLog.create({
      data: {
        eventType: params.eventType,
        titleAr: params.summaryAr,
        descriptionAr: params.reasonAr ?? params.summaryAr,
        actorName: actor.defaultActorName,
        actorRole: actor.titleAr,
        orderCode: params.relatedOrderId,
        doorCode: params.entityType === "DOOR" ? params.entityId : null,
      },
    });
  } catch {
    // Non-fatal cross-screen log
  }
}

// ============================================================================
// WORKSPACE LOADER & LIVE RECONCILIATION
// ============================================================================

function safeArray<T>(val: unknown, fallback: T[] = []): T[] {
  return Array.isArray(val) ? (val as T[]) : fallback;
}

/** Terminal (closed) workflow states whose instances leave the live control tower after retention. */
export const WORKFLOW_TERMINAL_STATUSES = ["DELIVERED", "REJECTED", "CANCELLED"] as const;
export const WORKFLOW_TERMINAL_RETENTION_DAYS = 30;

export interface WorkflowWorkspaceOptions {
  /** Always include this order's instance (deep links), even when closed long ago. */
  focusOrderCode?: string | null;
  terminalRetentionDays?: number;
}

export async function getWorkflowWorkspace(
  role: WorkflowRoleKey,
  options: WorkflowWorkspaceOptions = {}
): Promise<WorkflowWorkspaceResponse> {
  await ensureWorkflowSeededSafe();
  // P1: retry any due lifecycle/workflow projection jobs before rendering the control tower.
  await drainLifecycleOutbox().catch((err: unknown) => {
    console.error(
      JSON.stringify({
        level: "error",
        event: "lifecycle_outbox_drain_failed",
        error: err instanceof Error ? err.message.slice(0, 300) : String(err),
      })
    );
  });
  await reconcileLiveOrdersIntoWorkflow();
  const generatedAt = new Date().toISOString();
  const refMs = Date.parse(generatedAt);

  // P1 scalability: the live control tower holds every OPEN order plus orders closed within
  // the retention window (and any deep-linked order). Long-closed instances — and their
  // stages, tasks, dependencies and blockers — no longer grow the payload forever.
  const retentionDays = Math.max(
    1,
    options.terminalRetentionDays ?? WORKFLOW_TERMINAL_RETENTION_DAYS
  );
  const retentionCutoff = new Date(refMs - retentionDays * 24 * 60 * 60 * 1000);
  const focusOrderCode = options.focusOrderCode?.trim() || null;
  const instanceWhere = {
    OR: [
      { overallStatus: { notIn: [...WORKFLOW_TERMINAL_STATUSES] } },
      { latestEventAt: { gte: retentionCutoff } },
      ...(focusOrderCode ? [{ commercialOrderId: focusOrderCode }] : []),
    ],
  };

  const [rawDefs, rawInstances, actors, archivedClosedCount] = await Promise.all([
    prisma.workflowDefinition.findMany({
      orderBy: { effectiveAt: "desc" },
    }),
    prisma.workflowInstance.findMany({
      where: instanceWhere,
      orderBy: { latestEventAt: "desc" },
    }),
    loadWorkflowActorsDirectory(),
    prisma.workflowInstance.count({ where: { NOT: instanceWhere } }),
  ]);

  const loadedInstanceIds = rawInstances.map((i) => i.workflowInstanceId);
  const loadedOrderCodes = rawInstances.map((i) => i.commercialOrderId);
  const byInstance = { workflowInstanceId: { in: loadedInstanceIds } };

  const [rawStages, rawTasks, rawDeps, rawBlockers, rawEvents] = await Promise.all([
    prisma.workflowStageInstance.findMany({ where: byInstance }),
    prisma.workflowTask.findMany({
      where: byInstance,
      orderBy: { createdAt: "desc" },
    }),
    prisma.workflowDependency.findMany({ where: byInstance }),
    prisma.workflowBlocker.findMany({
      where: byInstance,
      orderBy: { createdAt: "desc" },
    }),
    prisma.workflowEvent.findMany({
      where: { commercialOrderId: { in: loadedOrderCodes } },
      orderBy: [{ occurredAt: "desc" }, { sequenceNo: "desc" }],
      take: 250,
    }),
  ]);

  const definitions: WorkflowDefinitionDto[] =
    rawDefs.length > 0
      ? rawDefs.map((d) => ({
          workflowDefinitionId: d.workflowDefinitionId,
          name: d.name,
          version: d.version,
          status: (d.status as "PUBLISHED" | "DEPRECATED") ?? "PUBLISHED",
          effectiveAt: d.effectiveAt.toISOString(),
          stages: safeArray(d.stagesJson),
          transitionRules: safeArray(d.transitionRulesJson),
          exceptionPaths: safeArray(d.exceptionPathsJson),
          notesAr: d.notesAr,
        }))
      : DEFAULT_WORKFLOW_DEFINITIONS;

  const activeDefinition =
    definitions.find((d) => d.status === "PUBLISHED") ??
    DEFAULT_WORKFLOW_DEFINITIONS[0]!;

  const validInstanceIdSet = new Set(rawInstances.map((i) => i.workflowInstanceId));
  const validTaskIdSet = new Set(rawTasks.map((t) => t.taskId));
  const dependencies: WorkflowDependencyDto[] = rawDeps
    .filter(
      (d) =>
        validInstanceIdSet.has(d.workflowInstanceId) &&
        validTaskIdSet.has(d.predecessorTaskId) &&
        validTaskIdSet.has(d.successorTaskId)
    )
    .map((d) => ({
      dependencyId: d.dependencyId,
      workflowInstanceId: d.workflowInstanceId,
      predecessorTaskId: d.predecessorTaskId,
      successorTaskId: d.successorTaskId,
      dependencyType: d.dependencyType as WorkflowDependencyType,
      conditionAr: d.conditionAr,
      isBlocking: d.isBlocking,
      status: d.status as WorkflowDependencyStatus,
    }));

  // Map blockers
  const blockers: WorkflowBlockerDto[] = rawBlockers.map((b) => {
    const endMs = b.resolvedAt ? b.resolvedAt.getTime() : refMs;
    const ageHours = Number(
      Math.max(0, (endMs - b.createdAt.getTime()) / 3_600_000).toFixed(1)
    );
    return {
      blockerId: b.blockerId,
      workflowInstanceId: b.workflowInstanceId,
      commercialOrderId: b.commercialOrderId,
      scope: b.scope as WorkflowBlockerScope,
      affectedEntityType: b.affectedEntityType as WorkflowEntityType,
      affectedEntityId: b.affectedEntityId,
      affectedUnitsSummaryAr: b.affectedUnitsSummaryAr,
      affectedTaskIds: safeArray<string>(b.affectedTaskIdsJson),
      category: b.category as WorkflowBlockerCategory,
      severity: b.severity as WorkflowBlockerSeverity,
      titleAr: b.titleAr,
      reasonAr: b.reasonAr,
      detectedByRuleAr: b.detectedByRuleAr,
      proposedActionAr: b.proposedActionAr,
      targetScreenCode: b.targetScreenCode,
      targetHref: b.targetHref,
      status: b.status as WorkflowBlockerStatus,
      resolutionNoteAr: b.resolutionNoteAr,
      sourceEventId: b.sourceEventId,
      responsibleRole: b.responsibleRole as WorkflowRoleKey,
      responsibleUserId: b.responsibleUserId,
      responsibleUserName: b.responsibleUserName,
      createdAt: b.createdAt.toISOString(),
      resolvedAt: b.resolvedAt ? b.resolvedAt.toISOString() : null,
      source: b.source as WorkflowRecordSource,
      ageHours,
    };
  });

  // Base tasks list for dependency checks
  const baseTaskSnapshots = rawTasks.map((t) => ({
    taskId: t.taskId,
    title: t.title,
    status: t.status as WorkflowTaskStatus,
  }));

  const tasks: WorkflowTaskDto[] = rawTasks.map((t) => {
    const depCheck = checkTaskDependencies(
      t.taskId,
      baseTaskSnapshots,
      dependencies
    );
    const taskBlockerIds = blockers
      .filter(
        (b) => b.status !== "RESOLVED" && b.affectedTaskIds.includes(t.taskId)
      )
      .map((b) => b.blockerId);

    const aging = calculateTaskAging(
      {
        status: t.status as WorkflowTaskStatus,
        createdAt: t.createdAt.toISOString(),
        startedAt: t.startedAt ? t.startedAt.toISOString() : null,
        dueAt: t.dueAt ? t.dueAt.toISOString() : null,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        slaTargetHours: t.slaTargetHours,
      },
      generatedAt
    );

    return {
      taskId: t.taskId,
      workflowInstanceId: t.workflowInstanceId,
      commercialOrderId: t.commercialOrderId,
      entityType: t.entityType as WorkflowEntityType,
      entityId: t.entityId,
      title: t.title,
      description: t.description,
      taskType: t.taskType as WorkflowTaskType,
      departmentCode: t.departmentCode as WorkflowDepartmentCode,
      requiredPermission: t.requiredPermission,
      requiredStationCode: t.requiredStationCode,
      assignedRole: t.assignedRole as WorkflowRoleKey,
      assignedUserId: t.assignedUserId,
      assignedUserName: t.assignedUserName,
      priority: t.priority as WorkflowPriority,
      status: t.status as WorkflowTaskStatus,
      waitingReasonAr: t.waitingReasonAr,
      actionLabelAr: t.actionLabelAr,
      actionScreenCode: t.actionScreenCode,
      actionHref: t.actionHref,
      coordinationNotes: safeArray<WorkflowCoordinationNote>(
        t.coordinationNotesJson
      ),
      slaTargetHours: t.slaTargetHours,
      createdAt: t.createdAt.toISOString(),
      startedAt: t.startedAt ? t.startedAt.toISOString() : null,
      dueAt: t.dueAt ? t.dueAt.toISOString() : null,
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
      isSimulated: t.isSimulated,
      source: t.source as WorkflowRecordSource,
      dependencyIds: depCheck.predecessorDeps.map((d) => d.dependencyId),
      blockerIds: taskBlockerIds,
      isOverdue: aging.slaState === "OVERDUE",
      isDueSoon: aging.slaState === "DUE_SOON",
      aging,
      canStartNow: depCheck.canStartNow,
      unmetDependencyTitlesAr: depCheck.unmetDependencyTitlesAr,
    };
  });

  // Update dependency derived status from actual predecessor task status
  const taskStatusMap = new Map(tasks.map((t) => [t.taskId, t.status]));
  const enrichedDependencies: WorkflowDependencyDto[] = dependencies.map((d) => {
    const predStatus = taskStatusMap.get(d.predecessorTaskId);
    const derivedStatus: WorkflowDependencyStatus =
      predStatus === "COMPLETED"
        ? "SATISFIED"
        : d.isBlocking
        ? "BLOCKED"
        : "PENDING";
    return { ...d, status: derivedStatus };
  });

  const events: WorkflowEventDto[] = rawEvents.map((e) => ({
    eventId: e.eventId,
    sequenceNo: e.sequenceNo,
    workflowInstanceId: e.workflowInstanceId,
    commercialOrderId: e.commercialOrderId,
    taskId: e.taskId,
    eventType: e.eventType,
    titleAr: e.titleAr,
    actorId: e.actorId,
    actorNameSnapshot: e.actorNameSnapshot,
    actorRoleSnapshot: e.actorRoleSnapshot,
    actorRoleLabelAr: e.actorRoleLabelAr,
    occurredAt: e.occurredAt.toISOString(),
    previousState: e.previousState,
    nextState: e.nextState,
    reasonAr: e.reasonAr,
    sourceModule: e.sourceModule,
    sourceEventId: e.sourceEventId,
    correlationId: e.correlationId,
    beforeJson:
      e.beforeJson && typeof e.beforeJson === "object"
        ? (e.beforeJson as Record<string, unknown>)
        : null,
    afterJson:
      e.afterJson && typeof e.afterJson === "object"
        ? (e.afterJson as Record<string, unknown>)
        : null,
    isSimulation: e.isSimulation,
    source: e.source as WorkflowRecordSource,
  }));

  const stagesByInstance = new Map<string, WorkflowStageInstanceDto[]>();
  for (const s of rawStages) {
    const arr = stagesByInstance.get(s.workflowInstanceId) ?? [];
    arr.push({
      stageInstanceId: s.stageInstanceId,
      workflowInstanceId: s.workflowInstanceId,
      stageCode: s.stageCode as WorkflowMajorStageCode,
      status: s.status as WorkflowStageStatus,
      responsibleRole: s.responsibleRole as WorkflowRoleKey,
      substageSummaryAr: s.substageSummaryAr,
      startedAt: s.startedAt ? s.startedAt.toISOString() : null,
      completedAt: s.completedAt ? s.completedAt.toISOString() : null,
    });
    stagesByInstance.set(s.workflowInstanceId, arr);
  }

  // Build derived WorkflowInstanceDto[]
  const instances: WorkflowInstanceDto[] = rawInstances.map((inst) => {
    const instTasks = tasks.filter(
      (t) => t.workflowInstanceId === inst.workflowInstanceId
    );
    const instBlockers = blockers.filter(
      (b) => b.workflowInstanceId === inst.workflowInstanceId
    );
    const openInstBlockers = instBlockers.filter((b) => b.status !== "RESOLVED");
    const openInstTasks = instTasks.filter(
      (t) => t.status !== "COMPLETED" && t.status !== "CANCELLED"
    );
    const overdueInstTasks = openInstTasks.filter((t) => t.isOverdue);

    const financialSnapshot = inst.financialSnapshotJson as unknown as WorkflowFinancialSnapshot;
    const doorBreakdown = safeArray<WorkflowDoorSnapshot>(inst.doorBreakdownJson);
    const workOrderIds = safeArray<string>(inst.workOrderIdsJson);
    const revisionSnapshot =
      inst.revisionSnapshotJson && typeof inst.revisionSnapshotJson === "object"
        ? (inst.revisionSnapshotJson as unknown as WorkflowRevisionSnapshot)
        : null;
    const materialSnapshot =
      inst.materialSnapshotJson && typeof inst.materialSnapshotJson === "object"
        ? (inst.materialSnapshotJson as unknown as WorkflowMaterialSnapshot)
        : null;

    const derivedStages = getStageProgress(
      {
        workflowInstanceId: inst.workflowInstanceId,
        overallStatus: inst.overallStatus as WorkflowOverallOrderStatus,
        currentMajorStage: inst.currentMajorStage as WorkflowMajorStageCode,
        totalDoors: inst.totalDoors,
        readyDoors: inst.readyDoors,
        inProductionDoors: inst.inProductionDoors,
        inQualityDoors: inst.inQualityDoors,
        reworkDoors: inst.reworkDoors,
        financialSnapshot,
      },
      stagesByInstance.get(inst.workflowInstanceId) ?? [],
      instTasks,
      instBlockers
    );

    const deliveryEligibility = computeDeliveryEligibility(
      {
        totalDoors: inst.totalDoors,
        readyDoors: inst.readyDoors,
        reworkDoors: inst.reworkDoors,
        financialSnapshot,
        overallStatus: inst.overallStatus as WorkflowOverallOrderStatus,
      },
      openInstBlockers
    );

    const needsIntervention =
      openInstBlockers.length > 0 ||
      overdueInstTasks.length > 0 ||
      inst.reworkDoors > 0 ||
      inst.heldDoors > 0 ||
      inst.overallStatus === "CORRECTION_REQUIRED";

    const hoursSinceLastProgress = Number(
      Math.max(0, (refMs - inst.latestEventAt.getTime()) / 3_600_000).toFixed(1)
    );

    return {
      workflowInstanceId: inst.workflowInstanceId,
      workflowDefinitionId: inst.workflowDefinitionId,
      workflowDefinitionVersion: inst.workflowDefinitionVersion,
      commercialOrderId: inst.commercialOrderId,
      customerName: inst.customerName,
      distributorName: inst.distributorName,
      salesRepName: inst.salesRepName,
      city: inst.city,
      priority: inst.priority as WorkflowPriority,
      overallStatus: inst.overallStatus as WorkflowOverallOrderStatus,
      currentMajorStage: inst.currentMajorStage as WorkflowMajorStageCode,
      specVersion: inst.specVersion,
      totalDoors: inst.totalDoors,
      readyDoors: inst.readyDoors,
      inProductionDoors: inst.inProductionDoors,
      inQualityDoors: inst.inQualityDoors,
      reworkDoors: inst.reworkDoors,
      heldDoors: inst.heldDoors,
      workOrderIds,
      doorBreakdown,
      financialSnapshot,
      revisionSnapshot,
      materialSnapshot,
      startedAt: inst.startedAt.toISOString(),
      completedAt: inst.completedAt ? inst.completedAt.toISOString() : null,
      latestEventAt: inst.latestEventAt.toISOString(),
      latestEventSummaryAr: inst.latestEventSummaryAr,
      source: inst.source as WorkflowRecordSource,
      stages: derivedStages,
      activeTaskCount: openInstTasks.length,
      overdueTaskCount: overdueInstTasks.length,
      openBlockerCount: openInstBlockers.length,
      needsIntervention,
      nextResponsibleActors: getNextResponsibleActors(
        inst.workflowInstanceId,
        instTasks,
        instBlockers
      ),
      hoursSinceLastProgress,
      deliveryEligibility,
    };
  });

  const metrics = calculateWorkflowMetrics(
    instances,
    tasks,
    blockers,
    events,
    generatedAt
  );

  // Build simulated internal notifications feed from recent workflow escalations, reassignments, overdue alerts
  const internalNotifications = [
    ...events
      .filter(
        (e) =>
          e.eventType === "TASK_ESCALATED" ||
          e.eventType === "TASK_FOLLOWUP" ||
          e.eventType === "TASK_REASSIGNED" ||
          e.eventType === "MATERIAL_SHORTAGE_DETECTED" ||
          e.eventType === "QUALITY_REWORK_OPENED"
      )
      .slice(0, 8)
      .map((e) => ({
        id: `NOTIF-${e.eventId}`,
        titleAr: e.titleAr,
        messageAr: e.reasonAr ?? e.titleAr,
        orderCode: e.commercialOrderId,
        createdAt: e.occurredAt,
        isSimulated: e.isSimulation,
      })),
  ];

  const fullWorkspace: WorkflowWorkspaceResponse = {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    generatedAt,
    role: "factory_manager",
    actingPermissions: WORKFLOW_ROLE_PERMISSIONS.factory_manager,
    definitions,
    activeDefinition,
    instances,
    tasks,
    dependencies: enrichedDependencies,
    blockers,
    events,
    actors,
    metrics,
    internalNotifications,
    historyWindow: {
      terminalRetentionDays: retentionDays,
      archivedClosedInstances: archivedClosedCount,
      focusOrderCode,
    },
  };

  return applyRoleWorkflowProjection(fullWorkspace, role);
}

// ============================================================================
// SERVER-SIDE ACTION EXECUTOR (RBAC + Audit + Single Source of Truth)
// ============================================================================

export async function executeWorkflowAction(
  payload: WorkflowActionPayload
): Promise<WorkflowActionResult> {
  await ensureWorkflowSeededSafe();
  const role = payload.role;
  const perms = WORKFLOW_ROLE_PERMISSIONS[role];
  if (!perms) {
    throw new WorkflowServiceError("دور المستخدم غير معروف.", 400, "INVALID_ROLE");
  }

  if (!perms.canViewControlCenter) {
    throw new WorkflowServiceError(
      `غير مصرح للدور «${perms.titleAr}» بالوصول إلى إجراءات مركز إدارة سير العمل الداخلي.`,
      403,
      "FORBIDDEN_ROLE"
    );
  }

  // 1. REFRESH LIVE SYNC
  if (payload.action === "REFRESH_LIVE_SYNC") {
    const workspace = await getWorkflowWorkspace(role);
    return {
      ok: true,
      messageAr: "تم تحديث بيانات سير العمل والمؤشرات المشتقة بنجاح.",
      workspace,
    };
  }

  // 2. REASSIGN TASK (Section 16 — Scenarios 15 & 16)
  if (payload.action === "REASSIGN_TASK") {
    if (!payload.reasonAr || payload.reasonAr.trim().length < 4) {
      throw new WorkflowServiceError(
        "يجب تسجيل سبب واضح لإعادة إسناد المهمة (4 أحرف على الأقل).",
        400,
        "REASON_REQUIRED"
      );
    }

    const task = await prisma.workflowTask.findUnique({
      where: { taskId: payload.taskId },
    });
    if (!task) {
      throw new WorkflowServiceError("المهمة المطلوبة غير موجودة.", 404, "TASK_NOT_FOUND");
    }

    const actors = await loadWorkflowActorsDirectory();
    const targetUser = actors.find((a) => a.userId === payload.targetUserId) ?? null;

    const validation = validateTaskAssignment(
      {
        taskId: task.taskId,
        title: task.title,
        taskType: task.taskType as WorkflowTaskType,
        requiredPermission: task.requiredPermission,
        requiredStationCode: task.requiredStationCode,
        status: task.status as WorkflowTaskStatus,
      },
      targetUser,
      role
    );

    if (!validation.valid) {
      throw new WorkflowServiceError(
        validation.errorAr ?? "تعذر إعادة إسناد المهمة.",
        validation.code === "FORBIDDEN_REASSIGN" ||
          validation.code === "INSUFFICIENT_TARGET_PERMISSION" ||
          validation.code === "EXTERNAL_USER_FORBIDDEN"
          ? 403
          : 400,
        validation.code
      );
    }

    const previousUser = task.assignedUserName ?? "غير مسند";
    const previousDue = task.dueAt ? task.dueAt.toISOString() : null;
    const nextDueDate =
      payload.dueAt && !Number.isNaN(Date.parse(payload.dueAt))
        ? new Date(payload.dueAt)
        : task.dueAt;

    const eventId = `WFE-REASSIGN-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
    const nextStatus =
      task.status === "WAITING_DEPENDENCY" || task.status === "BLOCKED"
        ? task.status
        : "REASSIGNED";

    await prisma.$transaction([
      prisma.workflowTask.update({
        where: { taskId: task.taskId },
        data: {
          assignedUserId: targetUser!.userId,
          assignedUserName: targetUser!.fullName,
          assignedRole: targetUser!.roleId,
          departmentCode: targetUser!.departmentCode,
          dueAt: nextDueDate,
          status: nextStatus,
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: task.workflowInstanceId,
          commercialOrderId: task.commercialOrderId,
          taskId: task.taskId,
          eventType: "TASK_REASSIGNED",
          titleAr: `إعادة إسناد المهمة «${task.title}» إلى ${targetUser!.fullName}`,
          actorId: perms.defaultActorId,
          actorNameSnapshot: perms.defaultActorName,
          actorRoleSnapshot: role,
          actorRoleLabelAr: perms.titleAr,
          occurredAt: new Date(),
          previousState: previousUser,
          nextState: targetUser!.fullName,
          reasonAr: payload.reasonAr.trim(),
          sourceModule: "25-workflow",
          sourceEventId: eventId,
          dedupeKey: `25-workflow::${eventId}`,
          correlationId: `CORR-${task.commercialOrderId}`,
          beforeJson: {
            assignedUserId: task.assignedUserId,
            assignedUserName: previousUser,
            dueAt: previousDue,
          } as unknown as Prisma.InputJsonValue,
          afterJson: {
            assignedUserId: targetUser!.userId,
            assignedUserName: targetUser!.fullName,
            dueAt: nextDueDate ? nextDueDate.toISOString() : null,
          } as unknown as Prisma.InputJsonValue,
          isSimulation: false,
          source: "LIVE",
        },
      }),
    ]);

    await recordCrossScreenAuditEvent({
      eventId,
      eventType: "workflow.task_reassigned",
      operation: "REASSIGN_TASK",
      entityType: "ORDER",
      entityId: task.commercialOrderId,
      entityLabel: `${task.commercialOrderId} — ${task.taskId}`,
      relatedOrderId: task.commercialOrderId,
      actorRole: role,
      summaryAr: `إعادة إسناد المهمة ${task.taskId} من «${previousUser}» إلى «${targetUser!.fullName}»`,
      reasonAr: payload.reasonAr.trim(),
      before: { assignedUserName: previousUser, dueAt: previousDue },
      after: {
        assignedUserName: targetUser!.fullName,
        dueAt: nextDueDate ? nextDueDate.toISOString() : null,
      },
    });

    const workspace = await getWorkflowWorkspace(role);
    return {
      ok: true,
      messageAr: `تمت إعادة إسناد المهمة إلى «${targetUser!.fullName}» وتوثيق السبب في سجل الأحداث والتدقيق.`,
      workspace,
    };
  }

  // 3. UPDATE TASK SCHEDULE / PRIORITY (Section 17 — Scenario 18)
  if (payload.action === "UPDATE_TASK_SCHEDULE") {
    if (!perms.canEditSchedules) {
      throw new WorkflowServiceError(
        `الدور «${perms.titleAr}» غير مخول بتعديل مواعيد أو أولويات المهام التنسيقية.`,
        403,
        "FORBIDDEN_SCHEDULE_EDIT"
      );
    }
    if (!payload.reasonAr || payload.reasonAr.trim().length < 4) {
      throw new WorkflowServiceError(
        "يجب تسجيل سبب تعديل موعد أو أولوية المهمة (4 أحرف على الأقل).",
        400,
        "REASON_REQUIRED"
      );
    }

    const task = await prisma.workflowTask.findUnique({
      where: { taskId: payload.taskId },
    });
    if (!task) {
      throw new WorkflowServiceError("المهمة المطلوبة غير موجودة.", 404, "TASK_NOT_FOUND");
    }

    const prevDueIso = task.dueAt ? task.dueAt.toISOString() : null;
    const prevPriority = task.priority;
    const nextDue =
      payload.dueAt !== undefined
        ? payload.dueAt
          ? new Date(payload.dueAt)
          : null
        : task.dueAt;
    if (nextDue && Number.isNaN(nextDue.getTime())) {
      throw new WorkflowServiceError("تاريخ الموعد المستهدف الجديد غير صالح.", 400);
    }
    const nextPriority = payload.priority ?? (task.priority as WorkflowPriority);
    const eventId = `WFE-SCHED-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    await prisma.$transaction([
      prisma.workflowTask.update({
        where: { taskId: task.taskId },
        data: {
          dueAt: nextDue,
          priority: nextPriority,
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: task.workflowInstanceId,
          commercialOrderId: task.commercialOrderId,
          taskId: task.taskId,
          eventType: "TASK_SCHEDULE_UPDATED",
          titleAr: `تعديل الموعد/الأولوية التنسيقية للمهمة ${task.taskId} (دون المساس بموعد تسليم العميل)`,
          actorId: perms.defaultActorId,
          actorNameSnapshot: perms.defaultActorName,
          actorRoleSnapshot: role,
          actorRoleLabelAr: perms.titleAr,
          occurredAt: new Date(),
          previousState: `due=${prevDueIso ?? "none"} | priority=${prevPriority}`,
          nextState: `due=${nextDue ? nextDue.toISOString() : "none"} | priority=${nextPriority}`,
          reasonAr: payload.reasonAr.trim(),
          sourceModule: "25-workflow",
          sourceEventId: eventId,
          dedupeKey: `25-workflow::${eventId}`,
          correlationId: `CORR-${task.commercialOrderId}`,
          beforeJson: { dueAt: prevDueIso, priority: prevPriority } as unknown as Prisma.InputJsonValue,
          afterJson: {
            dueAt: nextDue ? nextDue.toISOString() : null,
            priority: nextPriority,
          } as unknown as Prisma.InputJsonValue,
          isSimulation: false,
          source: "LIVE",
        },
      }),
    ]);

    await recordCrossScreenAuditEvent({
      eventId,
      eventType: "workflow.task_schedule_updated",
      operation: "UPDATE_TASK_SCHEDULE",
      entityType: "ORDER",
      entityId: task.commercialOrderId,
      entityLabel: `${task.commercialOrderId} — ${task.taskId}`,
      relatedOrderId: task.commercialOrderId,
      actorRole: role,
      summaryAr: `تعديل الموعد/الأولوية التنسيقية للمهمة ${task.taskId}`,
      reasonAr: payload.reasonAr.trim(),
      before: { dueAt: prevDueIso, priority: prevPriority },
      after: {
        dueAt: nextDue ? nextDue.toISOString() : null,
        priority: nextPriority,
      },
    });

    const workspace = await getWorkflowWorkspace(role);
    return {
      ok: true,
      messageAr:
        "تم تحديث الموعد/الأولوية التنسيقية مع حفظ التاريخ السابق والسبب في السجل (لم يتغير موعد تسليم العميل أو أزمنة المحطات).",
      workspace,
    };
  }

  // 4. ADD COORDINATION NOTE (Section 15)
  if (payload.action === "ADD_COORDINATION_NOTE") {
    if (!perms.canAddCoordinationNote) {
      throw new WorkflowServiceError("غير مصرح بإضافة ملاحظات تنسيقية.", 403);
    }
    const text = payload.noteText?.trim() ?? "";
    if (text.length < 3) {
      throw new WorkflowServiceError("يرجى كتابة ملاحظة تنسيقية واضحة (3 أحرف على الأقل).", 400);
    }

    const task = await prisma.workflowTask.findUnique({
      where: { taskId: payload.taskId },
    });
    if (!task) {
      throw new WorkflowServiceError("المهمة غير موجودة.", 404);
    }

    const existingNotes = safeArray<WorkflowCoordinationNote>(
      task.coordinationNotesJson
    );
    const newNote: WorkflowCoordinationNote = {
      noteId: `NOTE-${Date.now()}`,
      authorId: perms.defaultActorId,
      authorName: perms.defaultActorName,
      authorRoleAr: perms.titleAr,
      text,
      createdAt: new Date().toISOString(),
    };
    const eventId = `WFE-NOTE-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    await prisma.$transaction([
      prisma.workflowTask.update({
        where: { taskId: task.taskId },
        data: {
          coordinationNotesJson: [
            newNote,
            ...existingNotes,
          ] as unknown as Prisma.InputJsonValue,
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: task.workflowInstanceId,
          commercialOrderId: task.commercialOrderId,
          taskId: task.taskId,
          eventType: "COORDINATION_NOTE_ADDED",
          titleAr: `إضافة ملاحظة تنسيقية على المهمة ${task.taskId}`,
          actorId: perms.defaultActorId,
          actorNameSnapshot: perms.defaultActorName,
          actorRoleSnapshot: role,
          actorRoleLabelAr: perms.titleAr,
          occurredAt: new Date(),
          previousState: task.status,
          nextState: task.status,
          reasonAr: text,
          sourceModule: "25-workflow",
          sourceEventId: eventId,
          dedupeKey: `25-workflow::${eventId}`,
          correlationId: `CORR-${task.commercialOrderId}`,
          beforeJson: Prisma.JsonNull,
          afterJson: Prisma.JsonNull,
          isSimulation: false,
          source: "LIVE",
        },
      }),
    ]);

    const workspace = await getWorkflowWorkspace(role);
    return {
      ok: true,
      messageAr: "تمت إضافة الملاحظة التنسيقية وتوثيقها في سجل المهمة.",
      workspace,
    };
  }

  // 5. ESCALATE OR FOLLOW-UP (Section 24 — internal/simulated only, never claims real WhatsApp/Email)
  if (payload.action === "ESCALATE_OR_FOLLOWUP") {
    if (!perms.canEscalate) {
      throw new WorkflowServiceError(
        `الدور «${perms.titleAr}» غير مخول بتنفيذ التصعيد أو طلب المتابعة.`,
        403,
        "FORBIDDEN_ESCALATION"
      );
    }
    const task = await prisma.workflowTask.findUnique({
      where: { taskId: payload.taskId },
    });
    if (!task) {
      throw new WorkflowServiceError("المهمة غير موجودة.", 404);
    }

    const actors = await loadWorkflowActorsDirectory();
    const recipient = payload.recipientUserId
      ? actors.find((a) => a.userId === payload.recipientUserId && a.status === "active")
      : actors.find((a) => a.userId === (task.assignedUserId ?? "USR-FM-001"));

    const recipientLabel = recipient
      ? `${recipient.fullName} (${recipient.roleNameAr})`
      : task.assignedUserName ?? "مدير المصنع";

    const isEscalate = payload.mode === "ESCALATE";
    const eventId = `WFE-${isEscalate ? "ESC" : "FUP"}-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
    const msg =
      payload.messageAr?.trim() ||
      (isEscalate
        ? `تصعيد تشغيلي للمهمة المتأخرة ${task.taskId} إلى ${recipientLabel}.`
        : `طلب متابعة تنسيقية للمهمة ${task.taskId} مع ${recipientLabel}.`);

    await prisma.workflowEvent.create({
      data: {
        eventId,
        workflowInstanceId: task.workflowInstanceId,
        commercialOrderId: task.commercialOrderId,
        taskId: task.taskId,
        eventType: isEscalate ? "TASK_ESCALATED" : "TASK_FOLLOWUP",
        titleAr: isEscalate
          ? `تصعيد للمسؤول: ${recipientLabel} (إشعار داخلي تجريبي)`
          : `طلب متابعة مع: ${recipientLabel} (إشعار داخلي تجريبي)`,
        actorId: perms.defaultActorId,
        actorNameSnapshot: perms.defaultActorName,
        actorRoleSnapshot: role,
        actorRoleLabelAr: perms.titleAr,
        occurredAt: new Date(),
        previousState: task.status,
        nextState: task.status,
        reasonAr: `${msg} — (إشعار داخلي متوافق مع الشاشة 19 دون إرسال واتساب أو بريد خارجي).`,
        sourceModule: "25-workflow",
        sourceEventId: eventId,
        dedupeKey: `25-workflow::${eventId}`,
        correlationId: `CORR-${task.commercialOrderId}`,
        beforeJson: Prisma.JsonNull,
        afterJson: {
          mode: payload.mode,
          recipient: recipientLabel,
          channel: "INTERNAL_SIMULATED",
        } as unknown as Prisma.InputJsonValue,
        isSimulation: true,
        source: "LIVE",
      },
    });

    await recordCrossScreenAuditEvent({
      eventId,
      eventType: isEscalate ? "workflow.task_escalated" : "workflow.task_followup",
      operation: isEscalate ? "ESCALATE_TASK" : "FOLLOWUP_TASK",
      entityType: "ORDER",
      entityId: task.commercialOrderId,
      entityLabel: `${task.commercialOrderId} — ${task.taskId}`,
      relatedOrderId: task.commercialOrderId,
      actorRole: role,
      summaryAr: `${isEscalate ? "تصعيد" : "طلب متابعة"} للمهمة ${task.taskId} إلى ${recipientLabel}`,
      reasonAr: msg,
      isSimulation: true,
    });

    const workspace = await getWorkflowWorkspace(role);
    return {
      ok: true,
      messageAr: isEscalate
        ? `تم تسجيل التصعيد وإصدار إشعار داخلي تجريبي إلى ${recipientLabel} (دون إرسال واتساب أو بريد إلكتروني خارجي).`
        : `تم تسجيل طلب المتابعة وإصدار إشعار داخلي تجريبي إلى ${recipientLabel}.`,
      workspace,
    };
  }

  // 6. GUARD AGAINST MANUAL BYPASS COMPLETION OF PROTECTED BUSINESS TASKS (Sections 14, 15, 18)
  if (payload.action === "ATTEMPT_CLOSE_TASK_MANUAL") {
    const task = await prisma.workflowTask.findUnique({
      where: { taskId: payload.taskId },
    });
    if (!task) {
      throw new WorkflowServiceError("المهمة غير موجودة.", 404);
    }
    throw new WorkflowServiceError(
      `ممنوع الإغلاق اليدوي: إغلاق المهمة «${task.title}» من مركز سير العمل لا يثبت وقوع العملية التجارية أو الإنتاجية الأصلية. يجب تنفيذ الإجراء الموثق عبر الشاشة المختصة (${task.actionScreenCode}).`,
      403,
      "BUSINESS_EVENT_REQUIRED",
      {
        actionScreenCode: task.actionScreenCode,
        actionHref: task.actionHref,
      }
    );
  }

  // 7. TRANSITION VALIDATOR (Section 31)
  if (payload.action === "VALIDATE_TRANSITION") {
    const workspace = await getWorkflowWorkspace(role);
    const inst = workspace.instances.find(
      (i) => i.commercialOrderId.toUpperCase() === payload.orderCode.trim().toUpperCase()
    );
    if (!inst) {
      throw new WorkflowServiceError("الطلب غير موجود ضمن نطاق صلاحياتك.", 404);
    }
    const instBlockers = workspace.blockers.filter(
      (b) => b.workflowInstanceId === inst.workflowInstanceId
    );
    const result = validateWorkflowTransition(inst, payload.requestedTarget, {
      hasApprovalDecisionEvent: false,
      targetDoorCode: payload.targetDoorCode,
      hasFinanceConfirmationEvent: false,
      hasPodSigned: false,
      openBlockers: instBlockers,
    });

    return {
      ok: true,
      messageAr: result.allowed
        ? "الانتقال مستوفٍ للشروط وفق الحالة الحالية."
        : result.reasonAr,
      workspace,
      transitionValidation: result,
    };
  }

  // 8. VERIFIED BLOCKER RESOLUTION (Sections 22, 26, 29, 40 — Scenarios 13 & 14)
  if (payload.action === "RESOLVE_BLOCKER_VERIFIED") {
    if (!perms.canResolveBlockers) {
      throw new WorkflowServiceError(
        `الدور «${perms.titleAr}» غير مخول بمعالجة وإغلاق الموانع.`,
        403,
        "FORBIDDEN_RESOLVE_BLOCKER"
      );
    }
    const blocker = await prisma.workflowBlocker.findUnique({
      where: { blockerId: payload.blockerId },
    });
    if (!blocker) {
      throw new WorkflowServiceError("المانع غير موجود.", 404);
    }
    if (blocker.status === "RESOLVED") {
      throw new WorkflowServiceError("هذا المانع تمت معالجته وأرشفته مسبقاً.", 400);
    }

    const inst = await prisma.workflowInstance.findUnique({
      where: { workflowInstanceId: blocker.workflowInstanceId },
    });
    if (!inst) {
      throw new WorkflowServiceError("مثيل سير العمل المرتبط بالمانع غير موجود.", 404);
    }

    // Enforce real prerequisite verification before lifting critical blockers!
    if (blocker.category === "MATERIAL_SHORTAGE") {
      const mat = inst.materialSnapshotJson as unknown as WorkflowMaterialSnapshot | null;
      if (mat && mat.shortageQty > 0 && !mat.incomingReceived) {
        throw new WorkflowServiceError(
          `لا يمكن إنهاء مانع نقص المواد (${mat.shortageQty} ${mat.unitAr} ناقصة): وجود توريد مرتقب (${mat.incomingQty} ${mat.unitAr}) لا يعالج المانع قبل تسجيل استلام المواد الفعلي في المستودع (14-inventory) أو استخدام حدث الاستلام التجريبي في لوحة المحاكاة.`,
          409,
          "SHORTAGE_UNVERIFIED"
        );
      }
    }

    if (blocker.category === "PAYMENT_HOLD") {
      const fin = inst.financialSnapshotJson as unknown as WorkflowFinancialSnapshot;
      if (fin && fin.unpaidBalanceHalala > 0) {
        throw new WorkflowServiceError(
          `لا يمكن رفع حجز التسليم المالي ما زال الرصيد غير المسدد ${formatHalalaToSar(fin.unpaidBalanceHalala)} ر.س أكبر من صفر (الدفعات المعلقة لا تُعد سداداً مؤكداً).`,
          409,
          "PAYMENT_BALANCE_REMAINING"
        );
      }
    }

    if (blocker.category === "OPEN_REWORK" && inst.reworkDoors > 0) {
      throw new WorkflowServiceError(
        "لا يمكن إغلاق مانع إعادة العمل قبل اجتياز الباب المتأثر لفحص الجودة اللاحق (12-quality).",
        409,
        "REWORK_NOT_PASSED_QC"
      );
    }

    const reason =
      payload.resolutionNoteAr?.trim() || "تم التحقق من استيفاء الشرط وإنهاء المانع.";
    const eventId = `WFE-BLK-RES-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    await prisma.$transaction([
      prisma.workflowBlocker.update({
        where: { blockerId: blocker.blockerId },
        data: {
          status: "RESOLVED",
          resolutionNoteAr: reason,
          resolvedAt: new Date(),
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: blocker.workflowInstanceId,
          commercialOrderId: blocker.commercialOrderId,
          taskId: null,
          eventType: "BLOCKER_RESOLVED",
          titleAr: `إنهاء المانع ${blocker.blockerId} مع حفظ تاريخه الكامل`,
          actorId: perms.defaultActorId,
          actorNameSnapshot: perms.defaultActorName,
          actorRoleSnapshot: role,
          actorRoleLabelAr: perms.titleAr,
          occurredAt: new Date(),
          previousState: blocker.status,
          nextState: "RESOLVED",
          reasonAr: reason,
          sourceModule: "25-workflow",
          sourceEventId: eventId,
          dedupeKey: `25-workflow::${eventId}`,
          correlationId: `CORR-${blocker.commercialOrderId}`,
          beforeJson: { status: blocker.status } as unknown as Prisma.InputJsonValue,
          afterJson: { status: "RESOLVED", resolutionNoteAr: reason } as unknown as Prisma.InputJsonValue,
          isSimulation: false,
          source: "LIVE",
        },
      }),
    ]);

    const workspace = await getWorkflowWorkspace(role);
    return {
      ok: true,
      messageAr: "تم إنهاء المانع بعد تحقق شروطه، مع حفظ تاريخه الكامل في السجل.",
      workspace,
    };
  }

  // 9. DEMO SCENARIO SIMULATION CONTROLLER (Sections 40 & 43)
  if (payload.action === "SIMULATE_EVENT") {
    if (!perms.canRunDemoSimulation) {
      throw new WorkflowServiceError(
        `الدور «${perms.titleAr}» غير مخول بتشغيل أدوات المحاكاة التجريبية.`,
        403,
        "FORBIDDEN_DEMO"
      );
    }

    const resultMessage = await executeDemoSimulationEvent(
      payload.simulationKind,
      role,
      payload.orderCode,
      payload.doorCode
    );
    const workspace = await getWorkflowWorkspace(role);
    return {
      ok: true,
      messageAr: resultMessage,
      workspace,
    };
  }

  // 10. VALIDATED NON-DUPLICATING JSON IMPORT (Section 44 — Scenario 28)
  if (payload.action === "IMPORT_JSON") {
    if (!perms.canImportExportJson) {
      throw new WorkflowServiceError(
        `الدور «${perms.titleAr}» غير مخول باستيراد ملفات JSON.`,
        403,
        "FORBIDDEN_IMPORT"
      );
    }

    const [instRows, taskRows, depRows, blockerRows, eventRows] =
      await Promise.all([
        prisma.workflowInstance.findMany({
          select: { workflowInstanceId: true, commercialOrderId: true },
        }),
        prisma.workflowTask.findMany({ select: { taskId: true } }),
        prisma.workflowDependency.findMany({ select: { dependencyId: true } }),
        prisma.workflowBlocker.findMany({ select: { blockerId: true } }),
        prisma.workflowEvent.findMany({ select: { eventId: true } }),
      ]);

    const { report, parsed } = validateWorkflowImportJson(payload.rawJson, {
      instanceIds: new Set(instRows.map((r) => r.workflowInstanceId)),
      orderCodes: new Set(instRows.map((r) => r.commercialOrderId)),
      taskIds: new Set(taskRows.map((r) => r.taskId)),
      dependencyIds: new Set(depRows.map((r) => r.dependencyId)),
      blockerIds: new Set(blockerRows.map((r) => r.blockerId)),
      eventIds: new Set(eventRows.map((r) => r.eventId)),
    });

    if (!report.valid || !parsed) {
      const workspace = await getWorkflowWorkspace(role);
      return {
        ok: false,
        messageAr: `تعذر استيراد الملف بسبب ${report.errors.length} أخطاء تحقق. لم يتم تعديل السجلات الحالية.`,
        workspace,
        importReport: report,
      };
    }

    for (const inst of parsed.instances) {
      await prisma.workflowInstance.create({
        data: {
          workflowInstanceId: inst.workflowInstanceId,
          workflowDefinitionId: inst.workflowDefinitionId || "WF-DEF-SINDEAN-V2",
          workflowDefinitionVersion: inst.workflowDefinitionVersion || "2.1.0",
          commercialOrderId: inst.commercialOrderId,
          customerName: inst.customerName,
          distributorName: inst.distributorName ?? null,
          salesRepName: inst.salesRepName || "غير محدد",
          city: inst.city || "الرياض",
          priority: inst.priority || "normal",
          overallStatus: inst.overallStatus,
          currentMajorStage: inst.currentMajorStage,
          specVersion: inst.specVersion || "SPEC-V1",
          totalDoors: inst.totalDoors ?? 0,
          readyDoors: inst.readyDoors ?? 0,
          inProductionDoors: inst.inProductionDoors ?? 0,
          inQualityDoors: inst.inQualityDoors ?? 0,
          reworkDoors: inst.reworkDoors ?? 0,
          heldDoors: inst.heldDoors ?? 0,
          workOrderIdsJson: (inst.workOrderIds ?? []) as unknown as Prisma.InputJsonValue,
          doorBreakdownJson: (inst.doorBreakdown ?? []) as unknown as Prisma.InputJsonValue,
          financialSnapshotJson: (inst.financialSnapshot ?? {
            grandTotalHalala: 0,
            confirmedPaidHalala: 0,
            pendingPaidHalala: 0,
            unpaidBalanceHalala: 0,
            deliveryPaymentSatisfied: true,
            policyNoteAr: "مستورد من JSON",
          }) as unknown as Prisma.InputJsonValue,
          revisionSnapshotJson: inst.revisionSnapshot
            ? (inst.revisionSnapshot as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          materialSnapshotJson: inst.materialSnapshot
            ? (inst.materialSnapshot as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          startedAt: new Date(inst.startedAt || Date.now()),
          completedAt: inst.completedAt ? new Date(inst.completedAt) : null,
          latestEventAt: new Date(inst.latestEventAt || Date.now()),
          latestEventSummaryAr: inst.latestEventSummaryAr || "مستورد من JSON تجريبي",
          source: "IMPORTED_JSON",
        },
      });
    }

    for (const t of parsed.tasks) {
      await prisma.workflowTask.create({
        data: {
          taskId: t.taskId,
          workflowInstanceId: t.workflowInstanceId,
          commercialOrderId: t.commercialOrderId,
          entityType: t.entityType || "ORDER",
          entityId: t.entityId || t.commercialOrderId,
          title: t.title,
          description: t.description || "",
          taskType: t.taskType || "COORDINATION",
          departmentCode: t.departmentCode || "COORDINATION_REVIEW",
          requiredPermission: t.requiredPermission || "workflow.coordinate",
          requiredStationCode: t.requiredStationCode ?? null,
          assignedRole: t.assignedRole,
          assignedUserId: t.assignedUserId ?? null,
          assignedUserName: t.assignedUserName ?? null,
          priority: t.priority || "normal",
          status: t.status,
          waitingReasonAr: t.waitingReasonAr ?? null,
          actionLabelAr: t.actionLabelAr || "فتح التفاصيل",
          actionScreenCode: t.actionScreenCode || "06-order-detail",
          actionHref: t.actionHref || buildWorkflowTargetHref("06-order-detail", t.commercialOrderId),
          coordinationNotesJson: (t.coordinationNotes ?? []) as unknown as Prisma.InputJsonValue,
          slaTargetHours: t.slaTargetHours ?? null,
          createdAt: new Date(t.createdAt || Date.now()),
          startedAt: t.startedAt ? new Date(t.startedAt) : null,
          dueAt: t.dueAt ? new Date(t.dueAt) : null,
          completedAt: t.completedAt ? new Date(t.completedAt) : null,
          isSimulated: Boolean(t.isSimulated),
          source: "IMPORTED_JSON",
        },
      });
    }

    for (const d of parsed.dependencies) {
      await prisma.workflowDependency.create({
        data: {
          dependencyId: d.dependencyId,
          workflowInstanceId: d.workflowInstanceId,
          predecessorTaskId: d.predecessorTaskId,
          successorTaskId: d.successorTaskId,
          dependencyType: d.dependencyType || "FINISH_TO_START",
          conditionAr: d.conditionAr || "اعتماد سابق",
          isBlocking: d.isBlocking ?? true,
          status: d.status || "PENDING",
          source: "IMPORTED_JSON",
        },
      });
    }

    for (const b of parsed.blockers) {
      await prisma.workflowBlocker.create({
        data: {
          blockerId: b.blockerId,
          workflowInstanceId: b.workflowInstanceId,
          commercialOrderId: b.commercialOrderId,
          scope: b.scope || "ORDER",
          affectedEntityType: b.affectedEntityType || "ORDER",
          affectedEntityId: b.affectedEntityId || b.commercialOrderId,
          affectedUnitsSummaryAr: b.affectedUnitsSummaryAr || "",
          affectedTaskIdsJson: (b.affectedTaskIds ?? []) as unknown as Prisma.InputJsonValue,
          category: b.category || "ADMIN_DECISION",
          severity: b.severity || "MEDIUM",
          titleAr: b.titleAr,
          reasonAr: b.reasonAr || "",
          detectedByRuleAr: b.detectedByRuleAr || "مستورد من JSON",
          proposedActionAr: b.proposedActionAr || "مراجعة المانع",
          targetScreenCode: b.targetScreenCode || "06-order-detail",
          targetHref: b.targetHref || buildWorkflowTargetHref("06-order-detail", b.commercialOrderId),
          status: b.status || "OPEN",
          resolutionNoteAr: b.resolutionNoteAr ?? null,
          sourceEventId: b.sourceEventId ?? null,
          responsibleRole: b.responsibleRole || "factory_manager",
          responsibleUserId: b.responsibleUserId ?? null,
          responsibleUserName: b.responsibleUserName ?? null,
          createdAt: new Date(b.createdAt || Date.now()),
          resolvedAt: b.resolvedAt ? new Date(b.resolvedAt) : null,
          source: "IMPORTED_JSON",
        },
      });
    }

    for (const ev of parsed.events) {
      const dedupeKey = `import::${ev.eventId}`;
      await prisma.workflowEvent.upsert({
        where: { dedupeKey },
        update: {},
        create: {
          eventId: ev.eventId,
          workflowInstanceId: ev.workflowInstanceId,
          commercialOrderId: ev.commercialOrderId,
          taskId: ev.taskId ?? null,
          eventType: ev.eventType,
          titleAr: ev.titleAr,
          actorId: ev.actorId || "USR-IMPORT",
          actorNameSnapshot: ev.actorNameSnapshot || "بيانات مستوردة",
          actorRoleSnapshot: ev.actorRoleSnapshot || "coordinator",
          actorRoleLabelAr: ev.actorRoleLabelAr || "منسق الطلبات",
          occurredAt: new Date(ev.occurredAt || Date.now()),
          previousState: ev.previousState ?? null,
          nextState: ev.nextState ?? null,
          reasonAr: ev.reasonAr ?? null,
          sourceModule: ev.sourceModule || "25-workflow-import",
          sourceEventId: ev.sourceEventId || ev.eventId,
          dedupeKey,
          correlationId: ev.correlationId ?? null,
          beforeJson: ev.beforeJson
            ? (ev.beforeJson as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          afterJson: ev.afterJson
            ? (ev.afterJson as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          isSimulation: Boolean(ev.isSimulation),
          source: "IMPORTED_JSON",
        },
      });
    }

    const workspace = await getWorkflowWorkspace(role);
    return {
      ok: true,
      messageAr: `اكتمل التحقق والاستيراد (جديد: ${report.importedInstances} طلبات، ${report.importedTasks} مهام، ${report.importedEvents} أحداث · تخطي مكرر: ${report.skippedDuplicates}) دون تعديل السجل التاريخي.`,
      workspace,
      importReport: report,
    };
  }

  // 11. RESET DEMO DATA (Preserves LIVE user records!)
  if (payload.action === "RESET_DEMO_DATA") {
    if (role !== "factory_manager" && role !== "production_manager") {
      throw new WorkflowServiceError(
        "إعادة ضبط بيانات المحاكاة متاحة لمدير المصنع أو مدير الإنتاج فقط.",
        403
      );
    }
    await seedWorkflowData(prisma, true);
    const workspace = await getWorkflowWorkspace(role);
    return {
      ok: true,
      messageAr: "تمت إعادة ضبط بيانات المحاكاة المرجعية لمركز سير العمل بنجاح.",
      workspace,
    };
  }

  throw new WorkflowServiceError("إجراء غير مدعوم.", 400);
}

// ============================================================================
// DEMO SIMULATION ENGINE (Single Source of Truth — Section 40 & 43)
// ============================================================================

async function executeDemoSimulationEvent(
  kind: WorkflowSimulationEventKind,
  role: WorkflowRoleKey,
  orderCodeParam?: string,
  doorCodeParam?: string
): Promise<string> {
  const actor = WORKFLOW_ROLE_PERMISSIONS[role];
  const now = new Date();
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

  // 1. COMPLETE CORRECTION (ORD-2026-0039): moves back to IN_REVIEW, NEVER auto-approves! (Scenario 9)
  if (kind === "COMPLETE_CORRECTION") {
    const orderCode = orderCodeParam || "ORD-2026-0039";
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) throw new WorkflowServiceError(`الطلب ${orderCode} غير موجود.`, 404);

    const eventId = `WFE-SIM-CORR-${suffix}`;
    await prisma.$transaction([
      prisma.workflowInstance.update({
        where: { workflowInstanceId: inst.workflowInstanceId },
        data: {
          overallStatus: "IN_REVIEW",
          currentMajorStage: "REVIEW", // Explicitly stays in REVIEW, NOT APPROVED!
          latestEventAt: now,
          latestEventSummaryAr:
            "محاكاة: أُعيد إرسال التصحيح للطلب وأصبح «قيد المراجعة» — لا يُعتمد تلقائياً دون قرار اعتماد.",
        },
      }),
      prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: inst.workflowInstanceId,
          taskType: "CORRECTION_FIX",
          status: { not: "COMPLETED" },
        },
        data: {
          status: "COMPLETED",
          completedAt: now,
        },
      }),
      prisma.workflowBlocker.updateMany({
        where: {
          workflowInstanceId: inst.workflowInstanceId,
          category: "CORRECTION_REQUIRED",
          status: { not: "RESOLVED" },
        },
        data: {
          status: "RESOLVED",
          resolutionNoteAr: "محاكاة: تم استكمال التصحيح وإعادة إرسال الطلب للمراجعة (ليس اعتماداً).",
          resolvedAt: now,
        },
      }),
      prisma.workflowTask.upsert({
        where: { taskId: `TSK-${orderCode.slice(-4)}-REV-RECHECK` },
        update: { status: "READY", completedAt: null },
        create: {
          taskId: `TSK-${orderCode.slice(-4)}-REV-RECHECK`,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          entityType: "ORDER",
          entityId: orderCode,
          title: `إعادة مراجعة الطلب ${orderCode} بعد استكمال التصحيح`,
          description:
            "التحقق من التصحيحات قبل إحالة الطلب للاعتماد (استكمال التصحيح لا يعتمده تلقائياً).",
          taskType: "ORDER_REVIEW",
          departmentCode: "COORDINATION_REVIEW",
          requiredPermission: "order.review",
          assignedRole: "coordinator",
          assignedUserId: "USR-CO-001",
          assignedUserName: "أ. ريم الشهري",
          priority: "high",
          status: "READY",
          actionLabelAr: "فتح مراجعة الطلب",
          actionScreenCode: "04-order-review",
          actionHref: buildWorkflowTargetHref("04-order-review", orderCode),
          coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
          slaTargetHours: 8,
          createdAt: now,
          dueAt: new Date(now.getTime() + 8 * 3_600_000),
          isSimulated: true,
          source: "DEMO_SIMULATION",
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          eventType: "CORRECTION_RESUBMITTED",
          titleAr: `محاكاة: استكمال التصحيح وإعادة إرسال ${orderCode} للمراجعة (لم يُعتمد تلقائياً)`,
          actorId: "USR-SR-001",
          actorNameSnapshot: "خالد العتيبي",
          actorRoleSnapshot: "sales_rep",
          actorRoleLabelAr: "مندوب المبيعات",
          occurredAt: now,
          previousState: inst.overallStatus,
          nextState: "IN_REVIEW",
          reasonAr: "إعادة إرسال تجريبية بعد التصحيح — مرحلة الاعتماد ما زالت قادمة بانتظار قرار مخول.",
          sourceModule: "04-order-review",
          sourceEventId: eventId,
          dedupeKey: `sim::${eventId}`,
          correlationId: `CORR-${orderCode}`,
          isSimulation: true,
          source: "DEMO_SIMULATION",
        },
      }),
    ]);

    return `محاكاة (${orderCode}): تم استكمال التصحيح وإعادة الطلب لمرحلة «المراجعة» مع مهمة تدقيق جديدة — لم يُعتمد الطلب تلقائياً.`;
  }

  // 2. RECORD APPROVAL (ORD-2026-0064): approves order & unlocks dependent WO planning task! (Scenario 10)
  if (kind === "RECORD_APPROVAL") {
    const orderCode = orderCodeParam || "ORD-2026-0064";
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) throw new WorkflowServiceError(`الطلب ${orderCode} غير موجود.`, 404);

    const eventId = `WFE-SIM-APR-${suffix}`;
    await prisma.$transaction([
      prisma.workflowInstance.update({
        where: { workflowInstanceId: inst.workflowInstanceId },
        data: {
          overallStatus: "APPROVED",
          currentMajorStage: "PRODUCTION",
          specVersion: "SPEC-V1 / R01 (محاكاة معتمدة)",
          latestEventAt: now,
          latestEventSummaryAr:
            "محاكاة: صدر قرار اعتماد الطلب وتثبيت المواصفات — أصبح التخطيط وإصدار أمر التشغيل متاحاً.",
        },
      }),
      prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: inst.workflowInstanceId,
          taskType: "APPROVAL_DECISION",
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      }),
      prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: inst.workflowInstanceId,
          taskType: "WORK_ORDER_PLAN",
          status: "WAITING_DEPENDENCY",
        },
        data: {
          status: "READY",
          waitingReasonAr: null,
        },
      }),
      prisma.workflowBlocker.updateMany({
        where: {
          workflowInstanceId: inst.workflowInstanceId,
          category: "PENDING_APPROVAL",
          status: { not: "RESOLVED" },
        },
        data: {
          status: "RESOLVED",
          resolutionNoteAr: "محاكاة: صدر حدث الاعتماد المخول وفتح مسار تخطيط أمر التشغيل.",
          resolvedAt: now,
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          eventType: "ORDER_APPROVED",
          titleAr: `محاكاة: تسجيل حدث اعتماد الطلب ${orderCode} وتفعيل أهلية أمر التشغيل`,
          actorId: actor.defaultActorId,
          actorNameSnapshot: actor.defaultActorName,
          actorRoleSnapshot: role,
          actorRoleLabelAr: actor.titleAr,
          occurredAt: now,
          previousState: inst.overallStatus,
          nextState: "APPROVED",
          reasonAr: "حدث اعتماد تجريبي — لا ينشئ اعتماداً تجارياً حقيقياً خارج المحاكاة.",
          sourceModule: "07-approval",
          sourceEventId: eventId,
          dedupeKey: `sim::${eventId}`,
          correlationId: `CORR-${orderCode}`,
          isSimulation: true,
          source: "DEMO_SIMULATION",
        },
      }),
    ]);

    return `محاكاة (${orderCode}): تم تسجيل حدث اعتماد تجريبي، وتحديث مرحلة الاعتماد، وفتح مهمة تخطيط أمر التشغيل.`;
  }

  // 3. CREATE WORK ORDER (never starts doors automatically! Section 40 & Scenario 11)
  if (kind === "CREATE_WORK_ORDER") {
    const orderCode = orderCodeParam || "ORD-2026-0064";
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) throw new WorkflowServiceError(`الطلب ${orderCode} غير موجود.`, 404);
    if (
      inst.overallStatus !== "APPROVED" &&
      inst.overallStatus !== "IN_PRODUCTION"
    ) {
      throw new WorkflowServiceError(
        `لا يمكن محاكاة إنشاء أمر تشغيل للطلب ${orderCode} لأنه غير معتمد بعد (الحالة الحالية: ${inst.overallStatus}).`,
        409
      );
    }

    const existingWos = safeArray<string>(inst.workOrderIdsJson);
    const woNumber = `WO-2026-${orderCode.slice(-4)}-SIM`;
    const nextWos = existingWos.includes(woNumber)
      ? existingWos
      : [...existingWos, woNumber];
    const eventId = `WFE-SIM-WO-${suffix}`;

    await prisma.$transaction([
      prisma.workflowInstance.update({
        where: { workflowInstanceId: inst.workflowInstanceId },
        data: {
          workOrderIdsJson: nextWos as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `محاكاة: إنشاء أمر التشغيل ${woNumber} في حالة تخطيط — لم يبدأ تشغيل أي باب تلقائياً.`,
        },
      }),
      prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: inst.workflowInstanceId,
          taskType: "WORK_ORDER_PLAN",
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      }),
      prisma.workflowTask.upsert({
        where: { taskId: `TSK-${orderCode.slice(-4)}-WO-REL-SIM` },
        update: { status: "READY", completedAt: null },
        create: {
          taskId: `TSK-${orderCode.slice(-4)}-WO-REL-SIM`,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          entityType: "WORK_ORDER",
          entityId: woNumber,
          title: `إطلاق أمر التشغيل ${woNumber} بعد تحقق الجاهزية`,
          description: "أمر تشغيل مُنشأ ومخطط ولم يبدأ تشغيل الأبواب بعد.",
          taskType: "WORK_ORDER_RELEASE",
          departmentCode: "PRODUCTION_WO",
          requiredPermission: "wo.release",
          assignedRole: "production_manager",
          assignedUserId: "USR-PM-001",
          assignedUserName: "م. راشد القحطاني",
          priority: "high",
          status: "READY",
          actionLabelAr: "فتح أمر التشغيل",
          actionScreenCode: "24-work-orders",
          actionHref: buildWorkflowTargetHref("24-work-orders", orderCode),
          coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
          slaTargetHours: 12,
          createdAt: now,
          dueAt: new Date(now.getTime() + 12 * 3_600_000),
          isSimulated: true,
          source: "DEMO_SIMULATION",
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          eventType: "WORK_ORDER_CREATED",
          titleAr: `محاكاة: إنشاء أمر التشغيل ${woNumber} (غير مطلق — 0 أبواب بدأت)`,
          actorId: "USR-PM-001",
          actorNameSnapshot: "م. راشد القحطاني",
          actorRoleSnapshot: "production_manager",
          actorRoleLabelAr: "مدير الإنتاج",
          occurredAt: now,
          previousState: "APPROVED",
          nextState: "PLANNED",
          reasonAr: "إنشاء أمر تشغيل تجريبي — لا يبدأ تشغيل أي باب تلقائياً.",
          sourceModule: "24-work-orders",
          sourceEventId: eventId,
          dedupeKey: `sim::${eventId}`,
          correlationId: `CORR-${orderCode}`,
          isSimulation: true,
          source: "DEMO_SIMULATION",
        },
      }),
    ]);

    return `محاكاة (${orderCode}): تم إنشاء مرجع أمر التشغيل ${woNumber} وتحديث مهام التخطيط دون بدء تشغيل أي باب تلقائياً.`;
  }

  // 4. SIMULATE MATERIAL SHORTAGE (does NOT change real warehouse stock!)
  if (kind === "SIMULATE_MATERIAL_SHORTAGE") {
    const orderCode = orderCodeParam || "ORD-2026-0061";
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) throw new WorkflowServiceError(`الطلب ${orderCode} غير موجود.`, 404);

    const blockerId = `BLK-SIM-MAT-${orderCode.slice(-4)}-${Date.now().toString().slice(-4)}`;
    const eventId = `WFE-SIM-MAT-${suffix}`;
    const matSnap: WorkflowMaterialSnapshot = {
      materialCode: "MAT-LOCK-MAG",
      materialNameAr: "أقفال مغناطيسية إيطالية",
      unitAr: "قطعة",
      requiredQty: 10,
      availableQty: 6,
      shortageQty: 4,
      incomingQty: 12,
      incomingEtaAr: "توريد مرتقب 12 قطعة (غير مستلم بعد)",
      incomingReceived: false,
      partialEligibleDoorsCount: 6,
    };

    await prisma.$transaction([
      prisma.workflowInstance.update({
        where: { workflowInstanceId: inst.workflowInstanceId },
        data: {
          materialSnapshotJson: matSnap as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr:
            "محاكاة: رصد مانع نقص 4 أقفال مغناطيسية (جزئي لـ 4 أبواب) دون تغيير المخزون الفعلي.",
        },
      }),
      prisma.workflowBlocker.create({
        data: {
          blockerId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          scope: "BATCH",
          affectedEntityType: "MATERIAL",
          affectedEntityId: "MAT-LOCK-MAG",
          affectedUnitsSummaryAr: "جزئي — 4 أبواب من أصل 10 (6 أبواب مؤهلة للإطلاق)",
          affectedTaskIdsJson: [] as unknown as Prisma.InputJsonValue,
          category: "MATERIAL_SHORTAGE",
          severity: "HIGH",
          titleAr: `محاكاة: نقص 4 أقفال مغناطيسية للطلب ${orderCode}`,
          reasonAr: "الاحتياج 10 والمتاح 6 — لا يغيّر المخزون الفعلي والتوريد المرتقب لا يرفع المانع.",
          detectedByRuleAr: "بوابة جاهزية المواد التجريبية",
          proposedActionAr: "توثيق استلام المواد أو إطلاق 6 أبواب مؤهلة",
          targetScreenCode: "14-inventory",
          targetHref: buildWorkflowTargetHref("14-inventory", orderCode),
          status: "OPEN",
          responsibleRole: "warehouse_officer",
          responsibleUserId: "USR-WO-001",
          responsibleUserName: "أ. فهد المطيري",
          createdAt: now,
          source: "DEMO_SIMULATION",
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          eventType: "MATERIAL_SHORTAGE_DETECTED",
          titleAr: `محاكاة: ظهور مانع نقص مواد جزئي على ${orderCode} (دون تعديل المخزون)`,
          actorId: "USR-WO-001",
          actorNameSnapshot: "أ. فهد المطيري",
          actorRoleSnapshot: "warehouse_officer",
          actorRoleLabelAr: "مسؤول المستودع",
          occurredAt: now,
          previousState: inst.overallStatus,
          nextState: "PARTIAL_MATERIAL_BLOCKER",
          reasonAr: "نقص تجريبي 4 أقفال — المخزون الفعلي غير متأثر.",
          sourceModule: "14-inventory",
          sourceEventId: eventId,
          dedupeKey: `sim::${eventId}`,
          correlationId: `CORR-${orderCode}`,
          isSimulation: true,
          source: "DEMO_SIMULATION",
        },
      }),
    ]);

    return `محاكاة (${orderCode}): تم تسجيل مانع نقص مواد جزئي (4 قطع) مع نطاق تأثير محدد دون تعديل المخزون الفعلي.`;
  }

  // 5. SIMULATE MATERIAL RECEIPT & RESOLVE BLOCKER (ORD-2026-0051 — Scenario 14!)
  if (kind === "SIMULATE_MATERIAL_RECEIPT_AND_RESOLVE") {
    const orderCode = orderCodeParam || "ORD-2026-0051";
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) throw new WorkflowServiceError(`الطلب ${orderCode} غير موجود.`, 404);

    const existingMat =
      (inst.materialSnapshotJson as unknown as WorkflowMaterialSnapshot | null) ?? {
        materialCode: "MAT-ARCH-WPC",
        materialNameAr: "براويز WPC مطابقة للتشطيب",
        unitAr: "قطعة",
        requiredQty: 108,
        availableQty: 90,
        shortageQty: 18,
        incomingQty: 25,
        incomingEtaAr: null,
        incomingReceived: false,
        partialEligibleDoorsCount: 10,
      };

    const nextMat: WorkflowMaterialSnapshot = {
      ...existingMat,
      availableQty: existingMat.availableQty + existingMat.incomingQty,
      shortageQty: 0,
      incomingReceived: true,
      incomingEtaAr: "محاكاة: تم تسجيل استلام 25 قطعة (سند استلام تجريبي GRN-SIM)",
      partialEligibleDoorsCount: inst.totalDoors,
    };
    const eventId = `WFE-SIM-RCV-${suffix}`;

    await prisma.$transaction([
      prisma.workflowInstance.update({
        where: { workflowInstanceId: inst.workflowInstanceId },
        data: {
          heldDoors: 0,
          materialSnapshotJson: nextMat as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr:
            "محاكاة: استلام 25 قطعة براويز وإنهاء مانع النقص (مع حفظ تاريخه) وإعادة تقييم أهلية الإطلاق.",
        },
      }),
      prisma.workflowBlocker.updateMany({
        where: {
          workflowInstanceId: inst.workflowInstanceId,
          category: "MATERIAL_SHORTAGE",
          status: { not: "RESOLVED" },
        },
        data: {
          status: "RESOLVED",
          resolutionNoteAr:
            "محاكاة: تم توثيق استلام 25 قطعة براويز (المتاح أصبح 115 مقابل الاحتياج 108) — التاريخ محفوظ.",
          resolvedAt: now,
        },
      }),
      prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: inst.workflowInstanceId,
          taskType: "MATERIAL_SHORTAGE",
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      }),
      prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: inst.workflowInstanceId,
          taskType: "WORK_ORDER_RELEASE",
          status: "WAITING_DEPENDENCY",
        },
        data: { status: "READY", waitingReasonAr: null },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          eventType: "MATERIAL_SHORTAGE_RESOLVED",
          titleAr: `محاكاة: توثيق استلام المواد ومعالجة مانع نقص ${orderCode}`,
          actorId: "USR-WO-001",
          actorNameSnapshot: "أ. فهد المطيري",
          actorRoleSnapshot: "warehouse_officer",
          actorRoleLabelAr: "مسؤول المستودع",
          occurredAt: now,
          previousState: "SHORTAGE_18",
          nextState: "MATERIALS_ELIGIBLE",
          reasonAr: "تم استلام التوريد تجريبياً وأُعيد تقييم شروط إطلاق أمر التشغيل مع حفظ تاريخ المانع.",
          sourceModule: "14-inventory",
          sourceEventId: eventId,
          dedupeKey: `sim::${eventId}`,
          correlationId: `CORR-${orderCode}`,
          isSimulation: true,
          source: "DEMO_SIMULATION",
        },
      }),
    ]);

    return `محاكاة (${orderCode}): تم توثيق استلام المواد تجريبياً وإنهاء مانع النقص (مع حفظ تاريخه) وفتح مهمة إطلاق أمر التشغيل.`;
  }

  // 6. SIMULATE QC PASS (updates ready door count; NEVER marks full order ready until ALL doors ready!)
  if (kind === "SIMULATE_QC_PASS") {
    const orderCode = orderCodeParam || "ORD-2026-0042";
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) throw new WorkflowServiceError(`الطلب ${orderCode} غير موجود.`, 404);

    const doors = safeArray<WorkflowDoorSnapshot>(inst.doorBreakdownJson);
    const targetIdx = doorCodeParam
      ? doors.findIndex((d) => d.doorCode === doorCodeParam)
      : doors.findIndex((d) => !d.isReady);
    if (targetIdx < 0) {
      return `جميع أبواب الطلب ${orderCode} جاهزة بالفعل (${inst.readyDoors}/${inst.totalDoors}).`;
    }

    const targetDoor = doors[targetIdx]!;
    const wasRework = targetDoor.isRework;
    doors[targetIdx] = {
      ...targetDoor,
      currentStation: "READY",
      operationalState: "READY",
      isReady: true,
      isRework: false,
      noteAr: "محاكاة: اجتاز بوابة الجودة النهائية (PASSED)",
    };

    const nextReady = doors.filter((d) => d.isReady).length;
    const nextRework = doors.filter((d) => d.isRework).length;
    const nextInProd = doors.filter(
      (d) => !d.isReady && !d.isRework && d.currentStation !== "QUALITY_CHECK" && d.currentStation !== "NOT_RELEASED"
    ).length;
    const nextInQc = doors.filter((d) => d.currentStation === "QUALITY_CHECK").length;
    const allReady = nextReady >= inst.totalDoors && inst.totalDoors > 0;
    const eventId = `WFE-SIM-QC-PASS-${suffix}`;

    await prisma.$transaction([
      prisma.workflowInstance.update({
        where: { workflowInstanceId: inst.workflowInstanceId },
        data: {
          readyDoors: nextReady,
          reworkDoors: nextRework,
          inProductionDoors: nextInProd,
          inQualityDoors: nextInQc,
          overallStatus: allReady ? "READY_FOR_DELIVERY" : inst.overallStatus,
          currentMajorStage: allReady ? "DELIVERY" : inst.currentMajorStage,
          doorBreakdownJson: doors as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `محاكاة: اجتياز الباب ${targetDoor.doorCode} لبوابة الجودة (${nextReady}/${inst.totalDoors} جاهز).`,
        },
      }),
      ...(wasRework
        ? [
            prisma.workflowBlocker.updateMany({
              where: {
                workflowInstanceId: inst.workflowInstanceId,
                affectedEntityId: targetDoor.doorCode,
                category: "OPEN_REWORK",
                status: { not: "RESOLVED" },
              },
              data: {
                status: "RESOLVED",
                resolutionNoteAr: `محاكاة: اجتاز الباب ${targetDoor.doorCode} فحص الجودة بعد إعادة العمل.`,
                resolvedAt: now,
              },
            }),
            prisma.workflowTask.updateMany({
              where: {
                workflowInstanceId: inst.workflowInstanceId,
                entityId: targetDoor.doorCode,
                taskType: "REWORK_FOLLOWUP",
                status: { not: "COMPLETED" },
              },
              data: { status: "COMPLETED", completedAt: now },
            }),
          ]
        : []),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          eventType: "QUALITY_PASSED",
          titleAr: `محاكاة: اجتياز الباب ${targetDoor.doorCode} لفحص الجودة (${nextReady}/${inst.totalDoors})`,
          actorId: "USR-QI-001",
          actorNameSnapshot: "م. نورة الدوسري",
          actorRoleSnapshot: "quality_inspector",
          actorRoleLabelAr: "مسؤول الجودة",
          occurredAt: now,
          previousState: targetDoor.operationalState,
          nextState: "READY",
          reasonAr: allReady
            ? "اكتملت جاهزية 100% من الأبواب وانتقل الطلب لتقييم شروط التسليم."
            : "تحدثت جاهزية الباب فقط — يبقى الطلب قيد الإنتاج حتى تجهز جميع الوحدات.",
          sourceModule: "12-quality",
          sourceEventId: eventId,
          dedupeKey: `sim::${eventId}`,
          correlationId: `CORR-${orderCode}`,
          isSimulation: true,
          source: "DEMO_SIMULATION",
        },
      }),
    ]);

    return `محاكاة (${orderCode}): اجتاز الباب ${targetDoor.doorCode} الجودة (${nextReady}/${inst.totalDoors}) ${allReady ? "وأصبح الطلب جاهزاً إنتاجياً." : "ولا يصبح الطلب جاهزاً كاملاً حتى تجهز جميع أبوابه."}`;
  }

  // 7. SIMULATE QC FAIL / REWORK (opens rework path, NEVER rejects commercial order! Scenario 22)
  if (kind === "SIMULATE_QC_FAIL_REWORK") {
    const orderCode = orderCodeParam || "ORD-2026-0069";
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) throw new WorkflowServiceError(`الطلب ${orderCode} غير موجود.`, 404);

    const doors = safeArray<WorkflowDoorSnapshot>(inst.doorBreakdownJson);
    const idx = doors.findIndex((d) => d.currentStation === "QUALITY_CHECK" || !d.isRework);
    const chosen = idx >= 0 ? doors[idx]! : null;
    if (chosen) {
      doors[idx] = {
        ...chosen,
        currentStation: "CLADDING",
        operationalState: "REWORK",
        isReady: false,
        isRework: true,
        noteAr: "محاكاة: فشل جودة وفتح إعادة عمل (لا يُرفض الطلب التجاري)",
      };
    }

    const doorId = chosen?.doorCode ?? "DR-SIM-RWK";
    const eventId = `WFE-SIM-RWK-${suffix}`;
    const blockerId = `BLK-SIM-RWK-${Date.now().toString().slice(-5)}`;

    await prisma.$transaction([
      prisma.workflowInstance.update({
        where: { workflowInstanceId: inst.workflowInstanceId },
        data: {
          readyDoors: doors.filter((d) => d.isReady).length,
          reworkDoors: doors.filter((d) => d.isRework).length,
          inQualityDoors: doors.filter((d) => d.currentStation === "QUALITY_CHECK").length,
          overallStatus: "IN_PRODUCTION", // NEVER REJECTED!
          currentMajorStage: "PRODUCTION",
          doorBreakdownJson: doors as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `محاكاة: فشل جودة وفتح إعادة عمل للباب ${doorId} — الطلب التجاري يبقى نشطاً غير مرفوض.`,
        },
      }),
      prisma.workflowBlocker.create({
        data: {
          blockerId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          scope: "DOORS",
          affectedEntityType: "DOOR",
          affectedEntityId: doorId,
          affectedUnitsSummaryAr: `جزئي — الباب ${doorId} تحت إعادة العمل فقط`,
          affectedTaskIdsJson: [] as unknown as Prisma.InputJsonValue,
          category: "OPEN_REWORK",
          severity: "HIGH",
          titleAr: `محاكاة: إعادة عمل للباب ${doorId} بعد فشل الجودة`,
          reasonAr: "عدم مطابقة تشطيب — فُتح مسار إعادة عمل موثق مع حفظ محاولة الفحص السابقة دون رفض الطلب التجاري.",
          detectedByRuleAr: "بوابة الجودة النهائية (12-quality)",
          proposedActionAr: "متابعة إعادة العمل وإعادة فحص الباب في شاشة الجودة (12)",
          targetScreenCode: "12-quality",
          targetHref: buildWorkflowTargetHref("12-quality", orderCode, { doorId }),
          status: "OPEN",
          responsibleRole: "quality_inspector",
          responsibleUserId: "USR-QI-001",
          responsibleUserName: "م. نورة الدوسري",
          createdAt: now,
          source: "DEMO_SIMULATION",
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          eventType: "QUALITY_REWORK_OPENED",
          titleAr: `محاكاة: فشل جودة للباب ${doorId} وفتح إعادة عمل (الطلب غير مرفوض)`,
          actorId: "USR-QI-001",
          actorNameSnapshot: "م. نورة الدوسري",
          actorRoleSnapshot: "quality_inspector",
          actorRoleLabelAr: "مسؤول الجودة",
          occurredAt: now,
          previousState: "QUALITY_CHECK",
          nextState: "REWORK",
          reasonAr: "لا يتحول الباب إلى جاهز قبل تنفيذ العمل واجتياز الفحص اللاحق.",
          sourceModule: "12-quality",
          sourceEventId: eventId,
          dedupeKey: `sim::${eventId}`,
          correlationId: `CORR-${orderCode}`,
          isSimulation: true,
          source: "DEMO_SIMULATION",
        },
      }),
    ]);

    return `محاكاة (${orderCode}): تم تسجيل فشل جودة تجريبي وفتح مسار إعادة عمل للباب ${doorId} دون رفض الطلب التجاري.`;
  }

  // 8. SIMULATE PENDING PAYMENT (strictly does NOT reduce unpaidBalance or lift payment hold! Scenario 24)
  if (kind === "SIMULATE_PAYMENT_PENDING") {
    const orderCode = orderCodeParam || "ORD-2026-0058";
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) throw new WorkflowServiceError(`الطلب ${orderCode} غير موجود.`, 404);

    const fin = inst.financialSnapshotJson as unknown as WorkflowFinancialSnapshot;
    const nextFin: WorkflowFinancialSnapshot = {
      ...fin,
      pendingPaidHalala: fin.pendingPaidHalala + 150000, // +1,500 SAR pending
      // unpaidBalanceHalala UNCHANGED until confirmed!
      policyNoteAr:
        "محاكاة: سُجلت دفعة معلقة إضافية (1,500 ر.س) — لا تخفض الرصيد غير المسدد ولا ترفع مانع التسليم قبل التأكيد المالي.",
    };
    const eventId = `WFE-SIM-PAY-PND-${suffix}`;

    await prisma.$transaction([
      prisma.workflowInstance.update({
        where: { workflowInstanceId: inst.workflowInstanceId },
        data: {
          financialSnapshotJson: nextFin as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr:
            "محاكاة: تسجيل دفعة معلقة 1,500 ر.س — الرصيد غير المسدد ومانع التسليم لم يتغيرا قبل التأكيد.",
        },
      }),
      prisma.workflowEvent.create({
        data: {
          eventId,
          workflowInstanceId: inst.workflowInstanceId,
          commercialOrderId: orderCode,
          eventType: "PAYMENT_PENDING_RECORDED",
          titleAr: `محاكاة: تسجيل دفعة معلقة 1,500 ر.س للطلب ${orderCode} (لا ترفع مانع السداد)`,
          actorId: "USR-SR-001",
          actorNameSnapshot: "خالد العتيبي",
          actorRoleSnapshot: "sales_rep",
          actorRoleLabelAr: "مندوب المبيعات",
          occurredAt: now,
          previousState: `UNPAID_${fin.unpaidBalanceHalala}`,
          nextState: `UNPAID_${fin.unpaidBalanceHalala}_PENDING_ADDED`,
          reasonAr: "الدفعة المعلقة لا تُعد سداداً مؤكداً ولا تخفض الرصيد المتبقي.",
          sourceModule: "15-payments",
          sourceEventId: eventId,
          dedupeKey: `sim::${eventId}`,
          correlationId: `CORR-${orderCode}`,
          isSimulation: true,
          source: "DEMO_SIMULATION",
        },
      }),
    ]);

    return `محاكاة (${orderCode}): سُجلت دفعة معلقة 1,500 ر.س — بقي الرصيد غير المسدد (${formatHalalaToSar(fin.unpaidBalanceHalala)} ر.س) ومانع التسليم كما هما دون رفع.`;
  }

  // 9. SIMULATE PAYMENT CONFIRMED (ORD-2026-0058: confirms balance -> re-evaluates delivery hold without auto-delivering! Section 40)
  const orderCode = orderCodeParam || "ORD-2026-0058";
  const inst = await prisma.workflowInstance.findUnique({
    where: { commercialOrderId: orderCode },
  });
  if (!inst) throw new WorkflowServiceError(`الطلب ${orderCode} غير موجود.`, 404);

  const fin = inst.financialSnapshotJson as unknown as WorkflowFinancialSnapshot;
  const nextFin: WorkflowFinancialSnapshot = {
    grandTotalHalala: fin.grandTotalHalala,
    confirmedPaidHalala: fin.grandTotalHalala,
    pendingPaidHalala: 0,
    unpaidBalanceHalala: 0,
    deliveryPaymentSatisfied: true,
    policyNoteAr:
      "محاكاة: تم تأكيد السداد بالكامل (الرصيد 0.00 ر.س) — أصبح الطلب مؤهلاً لإصدار إذن التسليم ولا يُسلم تلقائياً.",
  };
  const eventId = `WFE-SIM-PAY-OK-${suffix}`;

  await prisma.$transaction([
    prisma.workflowInstance.update({
      where: { workflowInstanceId: inst.workflowInstanceId },
      data: {
        financialSnapshotJson: nextFin as unknown as Prisma.InputJsonValue,
        latestEventAt: now,
        latestEventSummaryAr:
          "محاكاة: تأكيد السداد الكامل ورفع مانع السداد — بانتظار إصدار إذن التسليم والتسليم الميداني (لا يُسلم تلقائياً).",
      },
    }),
    prisma.workflowBlocker.updateMany({
      where: {
        workflowInstanceId: inst.workflowInstanceId,
        category: "PAYMENT_HOLD",
        status: { not: "RESOLVED" },
      },
      data: {
        status: "RESOLVED",
        resolutionNoteAr: "محاكاة: تم تأكيد التحصيل المالي بالكامل (الرصيد 0.00 ر.س) ورفع حجز التسليم.",
        resolvedAt: now,
      },
    }),
    prisma.workflowTask.updateMany({
      where: {
        workflowInstanceId: inst.workflowInstanceId,
        taskType: "PAYMENT_CONFIRMATION",
        status: { not: "COMPLETED" },
      },
      data: { status: "COMPLETED", completedAt: now },
    }),
    prisma.workflowTask.updateMany({
      where: {
        workflowInstanceId: inst.workflowInstanceId,
        taskType: "DELIVERY_CLEARANCE",
        status: "WAITING_DEPENDENCY",
      },
      data: { status: "READY", waitingReasonAr: null },
    }),
    prisma.workflowEvent.create({
      data: {
        eventId,
        workflowInstanceId: inst.workflowInstanceId,
        commercialOrderId: orderCode,
        eventType: "PAYMENT_CONFIRMED",
        titleAr: `محاكاة: تأكيد السداد الكامل للطلب ${orderCode} ورفع مانع التسليم المالي`,
        actorId: "USR-FO-001",
        actorNameSnapshot: "أ. سارة العجلان",
        actorRoleSnapshot: "finance_officer",
        actorRoleLabelAr: "مسؤول المالية",
        occurredAt: now,
        previousState: `UNPAID_${fin.unpaidBalanceHalala}`,
        nextState: "PAID_IN_FULL",
        reasonAr: "تأكيد سداد تجريبي — يعيد تقييم أهلية التسليم ولا يسجل تسليماً فعلياً تلقائياً.",
        sourceModule: "15-payments",
        sourceEventId: eventId,
        dedupeKey: `sim::${eventId}`,
        correlationId: `CORR-${orderCode}`,
        isSimulation: true,
        source: "DEMO_SIMULATION",
      },
    }),
  ]);

  return `محاكاة (${orderCode}): تم تأكيد السداد الكامل تجريبياً ورفع حجز التسليم المالي وتفعيل مهمة إصدار إذن التسليم — لم يُسجل التسليم تلقائياً.`;
}
