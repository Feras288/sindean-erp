import { Prisma } from "@prisma/client";
import { CPQ_COLORS } from "@/domain/cpq/config";
import type { ApprovalOrderDto, ApprovalOrderStatus } from "@/domain/approval/types";
import type { SubmittedOrderContract } from "@/domain/order-review/types";
import type { WorkOrderDto } from "@/domain/work-orders/types";
import {
  buildWorkflowTargetHref,
  WORKFLOW_STAGES_ORDER,
} from "@/domain/workflow/config";
import type {
  WorkflowBlockerCategory,
  WorkflowBlockerScope,
  WorkflowBlockerSeverity,
  WorkflowDoorSnapshot,
  WorkflowFinancialSnapshot,
  WorkflowMajorStageCode,
  WorkflowMaterialSnapshot,
  WorkflowOverallOrderStatus,
  WorkflowRevisionSnapshot,
  WorkflowRoleKey,
  WorkflowStageStatus,
} from "@/domain/workflow/types";
import { prisma } from "./prisma";
import { isStrictSyncContext, nextStrictSyncDedupeToken } from "./sync-outbox";

/**
 * End-to-End Live Cross-Department Workflow Materialization Bridge (Screen 25).
 *
 * Strictly enforces SINDEAN domain invariants:
 * - Approval != Work Order creation != Work Order release != Station start != Delivery.
 * - Pending payments NEVER reduce unpaidBalanceHalala or clear PAYMENT_HOLD.
 * - Packaging completion NEVER counts as Ready; ONLY QC PASSED (and not delivered) counts as Ready.
 * - Rework / material shortage / revision blockers preserve prior history and narrow scope accurately.
 * - Seeded canonical reference fixtures (source = 'SEEDED') are NEVER clobbered by read-only reconciliation,
 *   while real live actions update their matching WorkflowInstance cleanly with source = 'LIVE'.
 */

const ACTIVE_WORKFLOW_DEF_ID = "WF-DEF-SINDEAN-V2";
const ACTIVE_WORKFLOW_DEF_VERSION = "2.1.0";

const PROTECTED_SEEDED_READ_RECONCILE_CODES = new Set([
  "ORD-2026-0042",
  "ORD-2026-0039",
  "ORD-2026-0051",
  "ORD-2026-0052",
  "ORD-2026-0058",
  "ORD-2026-0061",
  "ORD-2026-0064",
  "ORD-2026-0067",
  "ORD-2026-0069",
  "ORD-2026-0070",
  "ORD-2026-0072",
]);

function makeLiveId(prefix: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ts}-${rand}`;
}

function safeArray<T>(val: unknown, fallback: T[] = []): T[] {
  return Array.isArray(val) ? (val as T[]) : fallback;
}

function buildWorkflowInstanceId(orderCode: string): string {
  return `WFI-${orderCode}`;
}

function stageResponsibleRole(stageCode: WorkflowMajorStageCode): WorkflowRoleKey {
  switch (stageCode) {
    case "CREATION":
      return "sales_rep";
    case "REVIEW":
      return "coordinator";
    case "APPROVAL":
      return "factory_manager";
    case "PRODUCTION":
      return "production_manager";
    case "QUALITY":
      return "quality_inspector";
    case "DELIVERY":
      return "finance_officer";
  }
}

function deriveStageMap(
  currentStage: WorkflowMajorStageCode,
  currentStatus: WorkflowStageStatus,
  overallStatus: WorkflowOverallOrderStatus
): Record<WorkflowMajorStageCode, WorkflowStageStatus> {
  const idx = WORKFLOW_STAGES_ORDER.indexOf(currentStage);
  const map = {} as Record<WorkflowMajorStageCode, WorkflowStageStatus>;

  for (let i = 0; i < WORKFLOW_STAGES_ORDER.length; i += 1) {
    const code = WORKFLOW_STAGES_ORDER[i]!;
    if (overallStatus === "DELIVERED") {
      map[code] = "COMPLETED";
    } else if (overallStatus === "REJECTED" || overallStatus === "CANCELLED") {
      if (i < idx) map[code] = "COMPLETED";
      else if (i === idx) map[code] = "STOPPED";
      else map[code] = "NOT_APPLICABLE";
    } else if (i < idx) {
      map[code] = "COMPLETED";
    } else if (i === idx) {
      map[code] = currentStatus;
    } else {
      map[code] = "UPCOMING";
    }
  }
  return map;
}

async function upsertWorkflowStages(params: {
  workflowInstanceId: string;
  stageMap: Record<WorkflowMajorStageCode, WorkflowStageStatus>;
  summaries?: Partial<Record<WorkflowMajorStageCode, string>>;
  now: Date;
}): Promise<void> {
  const { workflowInstanceId, stageMap, summaries, now } = params;
  for (const stageCode of WORKFLOW_STAGES_ORDER) {
    const status = stageMap[stageCode];
    const stageInstanceId = `${workflowInstanceId}-STG-${stageCode}`;
    const existing = await prisma.workflowStageInstance.findUnique({
      where: {
        workflowInstanceId_stageCode: {
          workflowInstanceId,
          stageCode,
        },
      },
    });
    const startedAt =
      existing?.startedAt ??
      (status !== "UPCOMING" && status !== "NOT_APPLICABLE" ? now : null);
    const completedAt =
      status === "COMPLETED" ? existing?.completedAt ?? now : null;

    await prisma.workflowStageInstance.upsert({
      where: {
        workflowInstanceId_stageCode: {
          workflowInstanceId,
          stageCode,
        },
      },
      update: {
        status,
        substageSummaryAr: summaries?.[stageCode] ?? existing?.substageSummaryAr ?? null,
        startedAt,
        completedAt,
      },
      create: {
        stageInstanceId,
        workflowInstanceId,
        stageCode,
        status,
        responsibleRole: stageResponsibleRole(stageCode),
        substageSummaryAr: summaries?.[stageCode] ?? null,
        startedAt,
        completedAt,
        source: "LIVE",
      },
    });
  }
}

async function appendWorkflowEventSafe(params: {
  workflowInstanceId: string;
  commercialOrderId: string;
  taskId?: string | null;
  eventType: string;
  titleAr: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  actorRoleLabelAr: string;
  previousState?: string | null;
  nextState?: string | null;
  reasonAr?: string | null;
  sourceModule: string;
  sourceEventId?: string;
  dedupeKey?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  occurredAt?: Date;
}): Promise<string> {
  const eventId = params.sourceEventId ?? makeLiveId("WFE-LIVE");
  // P1: inside an outbox job the fallback key is deterministic (job id + call order), so a
  // retried job upserts the same events instead of appending duplicates.
  const jobToken = params.dedupeKey ? null : nextStrictSyncDedupeToken();
  const dedupeKey =
    params.dedupeKey ??
    (jobToken
      ? `${params.sourceModule}::${params.commercialOrderId}::${params.eventType}::${jobToken}`
      : `${params.sourceModule}::${params.commercialOrderId}::${eventId}`);
  const now = params.occurredAt ?? new Date();

  await prisma.workflowEvent.upsert({
    where: { dedupeKey },
    update: {},
    create: {
      eventId,
      workflowInstanceId: params.workflowInstanceId,
      commercialOrderId: params.commercialOrderId,
      taskId: params.taskId ?? null,
      eventType: params.eventType,
      titleAr: params.titleAr,
      actorId: params.actorId,
      actorNameSnapshot: params.actorName,
      actorRoleSnapshot: params.actorRole,
      actorRoleLabelAr: params.actorRoleLabelAr,
      occurredAt: now,
      previousState: params.previousState ?? null,
      nextState: params.nextState ?? null,
      reasonAr: params.reasonAr ?? null,
      sourceModule: params.sourceModule,
      sourceEventId: eventId,
      dedupeKey,
      correlationId: `CORR-${params.commercialOrderId}`,
      beforeJson: params.before
        ? (params.before as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      afterJson: params.after
        ? (params.after as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      isSimulation: false,
      source: "LIVE",
    },
  });

  return eventId;
}

async function ensureOpenBlocker(params: {
  workflowInstanceId: string;
  commercialOrderId: string;
  scope: WorkflowBlockerScope;
  affectedEntityType: string;
  affectedEntityId: string;
  affectedUnitsSummaryAr: string;
  affectedTaskIds: string[];
  category: WorkflowBlockerCategory;
  severity: WorkflowBlockerSeverity;
  titleAr: string;
  reasonAr: string;
  detectedByRuleAr: string;
  proposedActionAr: string;
  targetScreenCode: string;
  targetHref: string;
  responsibleRole: WorkflowRoleKey;
  responsibleUserId?: string | null;
  responsibleUserName?: string | null;
  sourceEventId?: string | null;
}): Promise<string> {
  const existing = await prisma.workflowBlocker.findFirst({
    where: {
      workflowInstanceId: params.workflowInstanceId,
      category: params.category,
      affectedEntityId: params.affectedEntityId,
      status: { not: "RESOLVED" },
    },
  });
  if (existing) {
    await prisma.workflowBlocker.update({
      where: { blockerId: existing.blockerId },
      data: {
        titleAr: params.titleAr,
        reasonAr: params.reasonAr,
        affectedUnitsSummaryAr: params.affectedUnitsSummaryAr,
        proposedActionAr: params.proposedActionAr,
        severity: params.severity,
      },
    });
    return existing.blockerId;
  }

  const blockerId = makeLiveId("WFB-LIVE");
  await prisma.workflowBlocker.create({
    data: {
      blockerId,
      workflowInstanceId: params.workflowInstanceId,
      commercialOrderId: params.commercialOrderId,
      scope: params.scope,
      affectedEntityType: params.affectedEntityType,
      affectedEntityId: params.affectedEntityId,
      affectedUnitsSummaryAr: params.affectedUnitsSummaryAr,
      affectedTaskIdsJson: params.affectedTaskIds as unknown as Prisma.InputJsonValue,
      category: params.category,
      severity: params.severity,
      titleAr: params.titleAr,
      reasonAr: params.reasonAr,
      detectedByRuleAr: params.detectedByRuleAr,
      proposedActionAr: params.proposedActionAr,
      targetScreenCode: params.targetScreenCode,
      targetHref: params.targetHref,
      status: "OPEN",
      sourceEventId: params.sourceEventId ?? null,
      responsibleRole: params.responsibleRole,
      responsibleUserId: params.responsibleUserId ?? null,
      responsibleUserName: params.responsibleUserName ?? null,
      source: "LIVE",
    },
  });
  return blockerId;
}

async function resolveOpenBlockersByCategory(params: {
  workflowInstanceId: string;
  categories: WorkflowBlockerCategory[];
  affectedEntityId?: string;
  resolutionNoteAr: string;
  now?: Date;
}): Promise<number> {
  const res = await prisma.workflowBlocker.updateMany({
    where: {
      workflowInstanceId: params.workflowInstanceId,
      category: { in: params.categories },
      ...(params.affectedEntityId ? { affectedEntityId: params.affectedEntityId } : {}),
      status: { not: "RESOLVED" },
    },
    data: {
      status: "RESOLVED",
      resolutionNoteAr: params.resolutionNoteAr,
      resolvedAt: params.now ?? new Date(),
    },
  });
  return res.count;
}

// ============================================================================
// 1. BRIDGE: SCREEN 04 ORDER SUBMISSION -> SCREEN 25 WORKFLOW
// ============================================================================

export async function syncSubmittedOrderToWorkflow(
  submitted: SubmittedOrderContract
): Promise<void> {
  if (
    submitted.isReferenceDemo ||
    PROTECTED_SEEDED_READ_RECONCILE_CODES.has(submitted.orderId)
  ) {
    return;
  }

  try {
    const now = new Date(submitted.submittedAt);
    const workflowInstanceId = buildWorkflowInstanceId(submitted.orderId);
    const totalDoors = submitted.lines.reduce((s, l) => s + l.quantity, 0);

    const financialSnapshot: WorkflowFinancialSnapshot = {
      grandTotalHalala: submitted.pricingSummary.grandTotalHalala,
      confirmedPaidHalala: submitted.pricingSummary.confirmedPaidHalala,
      pendingPaidHalala: submitted.pricingSummary.recordedDepositHalala,
      unpaidBalanceHalala: submitted.pricingSummary.confirmedUnpaidBalanceHalala,
      deliveryPaymentSatisfied: submitted.pricingSummary.confirmedUnpaidBalanceHalala === 0,
      policyNoteAr:
        submitted.pricingSummary.recordedDepositHalala > 0
          ? "دفعة مقدمة مسجلة عند الإرسال بانتظار التحقق المالي (لا تخفض الرصيد قبل التأكيد)."
          : "لم تُسجل دفعة مؤكدة بعد — السداد الكامل شرط للتسليم.",
    };

    const existing = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: submitted.orderId },
    });

    await prisma.workflowInstance.upsert({
      where: { commercialOrderId: submitted.orderId },
      update: {
        customerName: submitted.customer.name,
        distributorName: submitted.distributorName ?? null,
        salesRepName: submitted.salesRepName ?? "خالد العتيبي",
        city: submitted.customer.city || "الرياض",
        overallStatus: "SUBMITTED",
        currentMajorStage: "REVIEW",
        totalDoors,
        financialSnapshotJson: financialSnapshot as unknown as Prisma.InputJsonValue,
        latestEventAt: now,
        latestEventSummaryAr: `استلام الطلب ${submitted.orderId} من الشاشة 04 (${totalDoors} باباً) وإحالته لمراجعة المنسق.`,
      },
      create: {
        workflowInstanceId,
        workflowDefinitionId: ACTIVE_WORKFLOW_DEF_ID,
        workflowDefinitionVersion: ACTIVE_WORKFLOW_DEF_VERSION,
        commercialOrderId: submitted.orderId,
        customerName: submitted.customer.name,
        distributorName: submitted.distributorName ?? null,
        salesRepName: submitted.salesRepName ?? "خالد العتيبي",
        city: submitted.customer.city || "الرياض",
        priority: "normal",
        overallStatus: "SUBMITTED",
        currentMajorStage: "REVIEW",
        specVersion: "SPEC-DRAFT / R00",
        totalDoors,
        readyDoors: 0,
        inProductionDoors: 0,
        inQualityDoors: 0,
        reworkDoors: 0,
        heldDoors: 0,
        workOrderIdsJson: [] as unknown as Prisma.InputJsonValue,
        doorBreakdownJson: [] as unknown as Prisma.InputJsonValue,
        financialSnapshotJson: financialSnapshot as unknown as Prisma.InputJsonValue,
        revisionSnapshotJson: Prisma.JsonNull,
        materialSnapshotJson: Prisma.JsonNull,
        startedAt: now,
        completedAt: null,
        latestEventAt: now,
        latestEventSummaryAr: `إرسال الطلب ${submitted.orderId} من شاشة المراجعة والإرسال (04) بانتظار تدقيق المنسق.`,
        source: "LIVE",
      },
    });

    const instanceId = existing?.workflowInstanceId ?? workflowInstanceId;

    await upsertWorkflowStages({
      workflowInstanceId: instanceId,
      stageMap: deriveStageMap("REVIEW", "AWAITING_ACTION", "SUBMITTED"),
      summaries: {
        CREATION: `اكتمل تكوين ${totalDoors} باباً وإرسالها من الشاشة 04`,
        REVIEW: "بانتظار بدء المراجعة الفنية من منسق الطلبات",
      },
      now,
    });

    const reviewTaskId = `WFT-LIVE-REV-${submitted.orderId}`;
    await prisma.workflowTask.upsert({
      where: { taskId: reviewTaskId },
      update: {
        status: "READY",
        title: `مراجعة مواصفات الطلب ${submitted.orderId} (${totalDoors} باباً)`,
      },
      create: {
        taskId: reviewTaskId,
        workflowInstanceId: instanceId,
        commercialOrderId: submitted.orderId,
        entityType: "ORDER",
        entityId: submitted.orderId,
        title: `مراجعة مواصفات الطلب ${submitted.orderId} (${totalDoors} باباً)`,
        description: `تدقيق المقاسات والألوان والمرفقات قبل الإحالة لبوابة الاعتماد (${submitted.customer.name}).`,
        taskType: "ORDER_REVIEW",
        departmentCode: "COORDINATION_REVIEW",
        requiredPermission: "order.review",
        assignedRole: "coordinator",
        assignedUserId: "USR-CO-001",
        assignedUserName: "أ. ريم الشهري",
        priority: "normal",
        status: "READY",
        actionLabelAr: "فتح شاشة المراجعة والاعتماد",
        actionScreenCode: "07-approval",
        actionHref: buildWorkflowTargetHref("07-approval", submitted.orderId),
        coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
        slaTargetHours: 8,
        dueAt: new Date(now.getTime() + 8 * 3_600_000),
        isSimulated: false,
        source: "LIVE",
      },
    });

    await appendWorkflowEventSafe({
      workflowInstanceId: instanceId,
      commercialOrderId: submitted.orderId,
      taskId: reviewTaskId,
      eventType: "ORDER_SUBMITTED",
      titleAr: `إرسال الطلب ${submitted.orderId} للمراجعة الفنية (${totalDoors} باباً)`,
      actorId: "USR-SR-001",
      actorName: submitted.salesRepName ?? "مندوب المبيعات",
      actorRole: "sales_rep",
      actorRoleLabelAr: "مندوب المبيعات",
      previousState: "DRAFT",
      nextState: "SUBMITTED",
      reasonAr: "انطلاق مسار سير العمل الحي بعد الإرسال من الشاشة 04 (لم يبدأ الإنتاج بعد).",
      sourceModule: "04-order-review",
      dedupeKey: `04-order-review::submitted::${submitted.orderId}`,
      occurredAt: now,
    });
  } catch (err) {
    // P1: inside an outbox job the failure must surface so it is retried, not lost.
    if (isStrictSyncContext()) throw err;
  }
}

// ============================================================================
// 2. BRIDGE: SCREEN 07 / 06 APPROVAL TRANSITIONS -> SCREEN 25 WORKFLOW
// ============================================================================

export async function syncApprovalTransitionToWorkflow(params: {
  order: ApprovalOrderDto;
  status: ApprovalOrderStatus;
  actorName: string;
  actorRole: WorkflowRoleKey;
  actorRoleLabelAr: string;
  noteAr?: string | null;
  hasShortage?: boolean;
  shortageSummaryAr?: string | null;
}): Promise<void> {
  const { order, status, actorName, actorRole, actorRoleLabelAr, noteAr } = params;

  try {
    const now = new Date();
    let inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: order.orderCode },
    });

    const totalDoors =
      order.generatedDoors && order.generatedDoors.length > 0
        ? order.generatedDoors.length
        : order.lines.reduce((s, l) => s + l.quantity, 0);

    const confirmedPaidHalala = order.paymentSummary.payments
      .filter((p) => p.status === "CONFIRMED")
      .reduce((s, p) => s + p.amountHalala, 0);
    const pendingPaidHalala = order.paymentSummary.payments
      .filter((p) => p.status === "PENDING_VERIFICATION")
      .reduce((s, p) => s + p.amountHalala, 0);
    const unpaidBalanceHalala = Math.max(
      0,
      order.paymentSummary.totalHalala - confirmedPaidHalala
    );

    const financialSnapshot: WorkflowFinancialSnapshot = {
      grandTotalHalala: order.paymentSummary.totalHalala,
      confirmedPaidHalala,
      pendingPaidHalala,
      unpaidBalanceHalala,
      deliveryPaymentSatisfied: unpaidBalanceHalala === 0,
      policyNoteAr:
        unpaidBalanceHalala === 0
          ? "الرصيد مسدد بالكامل بدفعات مؤكدة."
          : `الرصيد المتبقي غير المسدد ${(unpaidBalanceHalala / 100).toFixed(2)} ر.س — الدفعات المعلقة لا تخفض الرصيد قبل التأكيد.`,
    };

    if (!inst) {
      const workflowInstanceId = buildWorkflowInstanceId(order.orderCode);
      inst = await prisma.workflowInstance.create({
        data: {
          workflowInstanceId,
          workflowDefinitionId: ACTIVE_WORKFLOW_DEF_ID,
          workflowDefinitionVersion: ACTIVE_WORKFLOW_DEF_VERSION,
          commercialOrderId: order.orderCode,
          customerName: order.customer.name,
          distributorName: order.distributorName ?? null,
          salesRepName: order.salesRepName ?? "خالد العتيبي",
          city: order.customer.city || "الرياض",
          priority: order.priority || "normal",
          overallStatus: status,
          currentMajorStage:
            status === "APPROVED"
              ? "PRODUCTION"
              : status === "AWAITING_APPROVAL"
                ? "APPROVAL"
                : "REVIEW",
          specVersion: status === "APPROVED" ? "SPEC-V1 / R01" : "SPEC-DRAFT / R00",
          totalDoors,
          readyDoors: 0,
          inProductionDoors: 0,
          inQualityDoors: 0,
          reworkDoors: 0,
          heldDoors: 0,
          workOrderIdsJson: [] as unknown as Prisma.InputJsonValue,
          doorBreakdownJson: [] as unknown as Prisma.InputJsonValue,
          financialSnapshotJson: financialSnapshot as unknown as Prisma.InputJsonValue,
          revisionSnapshotJson: Prisma.JsonNull,
          materialSnapshotJson: Prisma.JsonNull,
          startedAt: new Date(order.orderCreatedAt),
          completedAt: null,
          latestEventAt: now,
          latestEventSummaryAr: `تحديث حالة الطلب ${order.orderCode} إلى ${status}.`,
          source: "LIVE",
        },
      });
    }

    const wfId = inst.workflowInstanceId;
    const reviewTaskId = `WFT-LIVE-REV-${order.orderCode}`;
    const approvalTaskId = `WFT-LIVE-APR-${order.orderCode}`;
    const woPlanTaskId = `WFT-LIVE-WOP-${order.orderCode}`;
    const corrTaskId = `WFT-LIVE-CORR-${order.orderCode}`;

    if (status === "IN_REVIEW") {
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          overallStatus: "IN_REVIEW",
          currentMajorStage: "REVIEW",
          financialSnapshotJson: financialSnapshot as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `بدء المراجعة الفنية للطلب ${order.orderCode} بواسطة ${actorName}.`,
        },
      });
      await upsertWorkflowStages({
        workflowInstanceId: wfId,
        stageMap: deriveStageMap("REVIEW", "CURRENT", "IN_REVIEW"),
        summaries: { REVIEW: `قيد المراجعة الفنية (${actorName})` },
        now,
      });
      await prisma.workflowTask.updateMany({
        where: { workflowInstanceId: wfId, taskType: "ORDER_REVIEW", status: { not: "COMPLETED" } },
        data: { status: "IN_PROGRESS", startedAt: now },
      });
      await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: order.orderCode,
        eventType: "ORDER_REVIEW_STARTED",
        titleAr: `بدء المراجعة الفنية للطلب ${order.orderCode}`,
        actorId: "USR-CO-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "SUBMITTED",
        nextState: "IN_REVIEW",
        reasonAr: noteAr ?? null,
        sourceModule: "07-approval",
      });
      return;
    }

    if (status === "CORRECTION_REQUIRED") {
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          overallStatus: "CORRECTION_REQUIRED",
          currentMajorStage: "REVIEW",
          latestEventAt: now,
          latestEventSummaryAr: `إرجاع الطلب ${order.orderCode} للتصحيح: ${noteAr || "تحتاج المواصفات لاستكمال قبل الاعتماد."}`,
        },
      });
      await upsertWorkflowStages({
        workflowInstanceId: wfId,
        stageMap: deriveStageMap("REVIEW", "STOPPED", "CORRECTION_REQUIRED"),
        summaries: { REVIEW: "موقوف بانتظار استكمال التصحيحات المطلوبة" },
        now,
      });
      await prisma.workflowTask.upsert({
        where: { taskId: corrTaskId },
        update: {
          status: "READY",
          description: noteAr || "استكمال ملاحظات المنسق وإعادة إرسال الطلب للمراجعة.",
        },
        create: {
          taskId: corrTaskId,
          workflowInstanceId: wfId,
          commercialOrderId: order.orderCode,
          entityType: "ORDER",
          entityId: order.orderCode,
          title: `استكمال تصحيح بيانات الطلب ${order.orderCode}`,
          description: noteAr || "تصحيح الملاحظات الفنية وإعادة الإرسال (لا يعتمد الطلب تلقائياً).",
          taskType: "CORRECTION_FIX",
          departmentCode: "SALES_DISTRIBUTOR",
          requiredPermission: "order.correction_fix",
          assignedRole: "sales_rep",
          assignedUserId: "USR-SR-001",
          assignedUserName: order.salesRepName ?? "خالد العتيبي",
          priority: "high",
          status: "READY",
          actionLabelAr: "فتح شاشة مراجعة الطلب للتصحيح",
          actionScreenCode: "04-order-review",
          actionHref: buildWorkflowTargetHref("04-order-review", order.orderCode),
          coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
          slaTargetHours: 12,
          dueAt: new Date(now.getTime() + 12 * 3_600_000),
          isSimulated: false,
          source: "LIVE",
        },
      });
      const evtId = await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: order.orderCode,
        taskId: corrTaskId,
        eventType: "CORRECTION_REQUESTED",
        titleAr: `طلب تصحيح على الطلب ${order.orderCode}`,
        actorId: "USR-CO-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "IN_REVIEW",
        nextState: "CORRECTION_REQUIRED",
        reasonAr: noteAr ?? "ملاحظات فنية تحتاج تعديل قبل الاعتماد.",
        sourceModule: "07-approval",
      });
      await ensureOpenBlocker({
        workflowInstanceId: wfId,
        commercialOrderId: order.orderCode,
        scope: "ORDER",
        affectedEntityType: "ORDER",
        affectedEntityId: order.orderCode,
        affectedUnitsSummaryAr: `الطلب بالكامل (${totalDoors} باباً)`,
        affectedTaskIds: [corrTaskId],
        category: "CORRECTION_REQUIRED",
        severity: "HIGH",
        titleAr: `الطلب ${order.orderCode} بانتظار تصحيح المواصفات`,
        reasonAr: noteAr || "تم إرجاع الطلب من المراجعة لاستكمال بيانات أو مقاسات مانعة.",
        detectedByRuleAr: "قاعدة بوابة المراجعة: لا يمكن الاعتماد مع وجود طلب تصحيح مفتوح",
        proposedActionAr: "استكمال التعديل من المندوب أو العميل ثم إعادة الإرسال للمراجعة.",
        targetScreenCode: "04-order-review",
        targetHref: buildWorkflowTargetHref("04-order-review", order.orderCode),
        responsibleRole: "sales_rep",
        responsibleUserId: "USR-SR-001",
        responsibleUserName: order.salesRepName ?? "خالد العتيبي",
        sourceEventId: evtId,
      });
      return;
    }

    if (status === "AWAITING_APPROVAL") {
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          overallStatus: "AWAITING_APPROVAL",
          currentMajorStage: "APPROVAL",
          latestEventAt: now,
          latestEventSummaryAr: `إحالة الطلب ${order.orderCode} إلى بوابة اعتماد مدير المصنع.`,
        },
      });
      await upsertWorkflowStages({
        workflowInstanceId: wfId,
        stageMap: deriveStageMap("APPROVAL", "AWAITING_ACTION", "AWAITING_APPROVAL"),
        summaries: {
          REVIEW: "اكتملت المراجعة الفنية وتمت الإحالة للاعتماد",
          APPROVAL: "بانتظار قرار مدير المصنع في الشاشة 07",
        },
        now,
      });
      await prisma.workflowTask.updateMany({
        where: { workflowInstanceId: wfId, taskType: { in: ["ORDER_REVIEW", "CORRECTION_FIX"] }, status: { not: "COMPLETED" } },
        data: { status: "COMPLETED", completedAt: now },
      });
      await resolveOpenBlockersByCategory({
        workflowInstanceId: wfId,
        categories: ["CORRECTION_REQUIRED"],
        resolutionNoteAr: "تم استكمال المراجعة وإحالة الطلب رسمياً للاعتماد.",
        now,
      });
      await prisma.workflowTask.upsert({
        where: { taskId: approvalTaskId },
        update: { status: "READY" },
        create: {
          taskId: approvalTaskId,
          workflowInstanceId: wfId,
          commercialOrderId: order.orderCode,
          entityType: "ORDER",
          entityId: order.orderCode,
          title: `اعتماد الطلب ${order.orderCode} وتوليد معرفات الأبواب (${totalDoors} باباً)`,
          description: "اتخاذ قرار الاعتماد وتثبيت اللقطة المعتمدة SPEC-V1 دون إطلاق تلقائي للإنتاج.",
          taskType: "APPROVAL_DECISION",
          departmentCode: "FACTORY_MANAGEMENT",
          requiredPermission: "order.approve",
          assignedRole: "factory_manager",
          assignedUserId: "USR-FM-001",
          assignedUserName: "م. عبدالكريم السديري",
          priority: order.priority === "urgent" ? "urgent" : "high",
          status: "READY",
          actionLabelAr: "فتح شاشة الاعتماد (07)",
          actionScreenCode: "07-approval",
          actionHref: buildWorkflowTargetHref("07-approval", order.orderCode),
          coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
          slaTargetHours: 12,
          dueAt: new Date(now.getTime() + 12 * 3_600_000),
          isSimulated: false,
          source: "LIVE",
        },
      });
      await prisma.workflowTask.upsert({
        where: { taskId: woPlanTaskId },
        update: {
          status: "WAITING_DEPENDENCY",
          waitingReasonAr: "بانتظار اعتماد الطلب رسمياً من مدير المصنع قبل إنشاء أمر التشغيل.",
        },
        create: {
          taskId: woPlanTaskId,
          workflowInstanceId: wfId,
          commercialOrderId: order.orderCode,
          entityType: "WORK_ORDER",
          entityId: order.orderCode,
          title: `تخطيط وإنشاء أمر تشغيل للطلب ${order.orderCode}`,
          description: "مهمة تابعة تفتح تلقائياً بعد اعتماد الطلب في الشاشة 07 (الاعتماد ≠ إنشاء أمر التشغيل).",
          taskType: "WORK_ORDER_PLAN",
          departmentCode: "PRODUCTION_WO",
          requiredPermission: "wo.plan",
          assignedRole: "production_manager",
          assignedUserId: "USR-PM-001",
          assignedUserName: "م. راشد القحطاني",
          priority: "normal",
          status: "WAITING_DEPENDENCY",
          waitingReasonAr: "بانتظار اعتماد الطلب رسمياً في الشاشة 07.",
          actionLabelAr: "إنشاء أمر تشغيل (24)",
          actionScreenCode: "24-work-orders",
          actionHref: `/work-orders?createFor=${encodeURIComponent(order.orderCode)}`,
          coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
          slaTargetHours: 16,
          dueAt: new Date(now.getTime() + 28 * 3_600_000),
          isSimulated: false,
          source: "LIVE",
        },
      });
      await prisma.workflowDependency.upsert({
        where: { dependencyId: `WFD-LIVE-APR-WO-${order.orderCode}` },
        update: { status: "PENDING" },
        create: {
          dependencyId: `WFD-LIVE-APR-WO-${order.orderCode}`,
          workflowInstanceId: wfId,
          predecessorTaskId: approvalTaskId,
          successorTaskId: woPlanTaskId,
          dependencyType: "APPROVAL_GATE",
          conditionAr: "لا يُنشأ أمر تشغيل إنتاجي قبل اعتماد الطلب التجاري رسمياً في الشاشة 07.",
          isBlocking: true,
          status: "PENDING",
          source: "LIVE",
        },
      });
      await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: order.orderCode,
        taskId: approvalTaskId,
        eventType: "ORDER_FORWARDED_TO_APPROVAL",
        titleAr: `إحالة الطلب ${order.orderCode} لاعتماد مدير المصنع`,
        actorId: "USR-CO-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "IN_REVIEW",
        nextState: "AWAITING_APPROVAL",
        reasonAr: noteAr ?? "اكتملت مراجعة المنسق وإحالة الملف للاعتماد.",
        sourceModule: "07-approval",
      });
      return;
    }

    if (status === "REJECTED") {
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          overallStatus: "REJECTED",
          currentMajorStage: "APPROVAL",
          completedAt: now,
          latestEventAt: now,
          latestEventSummaryAr: `رفض الطلب ${order.orderCode}: ${noteAr || "قرار إداري موثق."}`,
        },
      });
      await upsertWorkflowStages({
        workflowInstanceId: wfId,
        stageMap: deriveStageMap("APPROVAL", "STOPPED", "REJECTED"),
        summaries: { APPROVAL: `مرفوض (${actorName})` },
        now,
      });
      await prisma.workflowTask.updateMany({
        where: { workflowInstanceId: wfId, status: { notIn: ["COMPLETED", "CANCELLED"] } },
        data: { status: "CANCELLED", completedAt: now },
      });
      await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: order.orderCode,
        eventType: "ORDER_REJECTED",
        titleAr: `رفض الطلب ${order.orderCode}`,
        actorId: "USR-FM-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "AWAITING_APPROVAL",
        nextState: "REJECTED",
        reasonAr: noteAr ?? "قرار رفض موثق من شاشة الاعتماد.",
        sourceModule: "07-approval",
      });
      return;
    }

    if (status === "APPROVED") {
      const doorSnapshots: WorkflowDoorSnapshot[] = (order.generatedDoors ?? []).map((gd) => ({
        doorCode: gd.doorId,
        modelCode: gd.modelCode,
        colorNameAr: gd.colorNameAr,
        currentStation: "NOT_RELEASED",
        operationalState: "NOT_RELEASED",
        isReady: false,
        isRework: false,
        noteAr: "معتمد في الشاشة 07 — بانتظار إنشاء وإطلاق أمر التشغيل (الاعتماد ≠ بدء الإنتاج)",
      }));

      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          overallStatus: "APPROVED",
          currentMajorStage: "PRODUCTION",
          specVersion: "SPEC-V1 / R01",
          totalDoors: doorSnapshots.length || totalDoors,
          doorBreakdownJson: doorSnapshots as unknown as Prisma.InputJsonValue,
          financialSnapshotJson: financialSnapshot as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `اعتماد الطلب ${order.orderCode} وتوليد ${doorSnapshots.length || totalDoors} باباً — بانتظار تخطيط أمر التشغيل في الشاشة 24.`,
        },
      });
      await upsertWorkflowStages({
        workflowInstanceId: wfId,
        stageMap: deriveStageMap("PRODUCTION", "AWAITING_ACTION", "APPROVED"),
        summaries: {
          REVIEW: "مكتملة",
          APPROVAL: `معتمد (${actorName} · SPEC-V1 / R01)`,
          PRODUCTION: "بانتظار إنشاء وتخطيط أمر التشغيل (24) — لم يبدأ التشغيل بعد",
        },
        now,
      });
      await prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: wfId,
          taskType: { in: ["ORDER_REVIEW", "CORRECTION_FIX", "APPROVAL_DECISION"] },
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      });
      await prisma.workflowDependency.updateMany({
        where: { workflowInstanceId: wfId, predecessorTaskId: approvalTaskId },
        data: { status: "SATISFIED" },
      });
      await resolveOpenBlockersByCategory({
        workflowInstanceId: wfId,
        categories: ["PENDING_APPROVAL", "CORRECTION_REQUIRED"],
        resolutionNoteAr: `تم اعتماد الطلب ${order.orderCode} رسمياً وتوليد معرفات الأبواب.`,
        now,
      });

      await prisma.workflowTask.upsert({
        where: { taskId: woPlanTaskId },
        update: {
          status: "READY",
          waitingReasonAr: null,
          dueAt: new Date(now.getTime() + 16 * 3_600_000),
        },
        create: {
          taskId: woPlanTaskId,
          workflowInstanceId: wfId,
          commercialOrderId: order.orderCode,
          entityType: "WORK_ORDER",
          entityId: order.orderCode,
          title: `إنشاء وتخطيط أمر تشغيل للطلب ${order.orderCode} (${doorSnapshots.length || totalDoors} باباً)`,
          description: "الطلب معتمد الآن — يُرجى إنشاء أمر التشغيل والتحقق من المواد وإطلاقه من الشاشة 24.",
          taskType: "WORK_ORDER_PLAN",
          departmentCode: "PRODUCTION_WO",
          requiredPermission: "wo.plan",
          assignedRole: "production_manager",
          assignedUserId: "USR-PM-001",
          assignedUserName: "م. راشد القحطاني",
          priority: order.priority === "urgent" ? "urgent" : "high",
          status: "READY",
          actionLabelAr: "إنشاء أمر تشغيل (24)",
          actionScreenCode: "24-work-orders",
          actionHref: `/work-orders?createFor=${encodeURIComponent(order.orderCode)}`,
          coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
          slaTargetHours: 16,
          dueAt: new Date(now.getTime() + 16 * 3_600_000),
          isSimulated: false,
          source: "LIVE",
        },
      });

      const evtId = await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: order.orderCode,
        taskId: approvalTaskId,
        eventType: "ORDER_APPROVED",
        titleAr: `اعتماد الطلب ${order.orderCode} وتوليد ${doorSnapshots.length || totalDoors} باباً (بانتظار أمر التشغيل)`,
        actorId: "USR-FM-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "AWAITING_APPROVAL",
        nextState: "APPROVED",
        reasonAr:
          noteAr ||
          "تثبيت اللقطة المعتمدة SPEC-V1 وتفعيل مهمة إنشاء أمر التشغيل دون بدء تشغيل تلقائي.",
        sourceModule: "07-approval",
        dedupeKey: `07-approval::approved::${order.orderCode}`,
      });

      if (params.hasShortage) {
        await ensureOpenBlocker({
          workflowInstanceId: wfId,
          commercialOrderId: order.orderCode,
          scope: "ORDER",
          affectedEntityType: "MATERIAL",
          affectedEntityId: order.orderCode,
          affectedUnitsSummaryAr: params.shortageSummaryAr || "توجد مواد ناقصة مرصودة عند الاعتماد",
          affectedTaskIds: [woPlanTaskId],
          category: "MATERIAL_SHORTAGE",
          severity: "HIGH",
          titleAr: `تنبيه نقص مواد مرصود للطلب ${order.orderCode}`,
          reasonAr:
            params.shortageSummaryAr ||
            "تم رصد عجز في المواد عند الاعتماد — يتطلب التحقق في الشاشة 14 قبل إطلاق الإنتاج.",
          detectedByRuleAr: "قاعدة جاهزية المواد: الحجز لا يساوي الصرف ولا يُطلق بدون رصيد متاح",
          proposedActionAr: "مراجعة رصيد المواد واستلام التوريد أو تخطيط دفعة جزئية مؤهلة.",
          targetScreenCode: "14-inventory",
          targetHref: buildWorkflowTargetHref("14-inventory", order.orderCode),
          responsibleRole: "warehouse_officer",
          responsibleUserId: "USR-WO-001",
          responsibleUserName: "أ. فهد المطيري",
          sourceEventId: evtId,
        });
      }

      // Unused var guard
      void reviewTaskId;
    }
  } catch (err) {
    // P1: inside an outbox job the failure must surface so it is retried, not lost.
    if (isStrictSyncContext()) throw err;
  }
}

// ============================================================================
// 3. BRIDGE: SCREEN 24 WORK ORDER EVENTS -> SCREEN 25 WORKFLOW
// ============================================================================

export async function syncWorkOrderEventToWorkflow(params: {
  workOrder: WorkOrderDto;
  eventKind:
    | "WO_CREATED"
    | "WO_RELEASED"
    | "WO_HELD"
    | "WO_RESUMED"
    | "WO_CLOSED"
    | "WO_CANCELLED";
  actorName: string;
  actorRole: WorkflowRoleKey;
  actorRoleLabelAr: string;
  reasonAr?: string | null;
  releasedDoorCodes?: string[];
  heldDoorCodes?: string[];
  holdScope?: "FULL" | "BATCH" | "UNITS";
}): Promise<void> {
  const { workOrder, eventKind, actorName, actorRole, actorRoleLabelAr, reasonAr } = params;
  const orderCode = workOrder.commercialOrderCode;

  try {
    const now = new Date();
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) return;

    const wfId = inst.workflowInstanceId;
    const prevWoIds = safeArray<string>(inst.workOrderIdsJson);
    const nextWoIds = prevWoIds.includes(workOrder.workOrderNumber)
      ? prevWoIds
      : [...prevWoIds, workOrder.workOrderNumber];

    const woReleaseTaskId = `WFT-LIVE-WOR-${workOrder.workOrderNumber}`;

    if (eventKind === "WO_CREATED") {
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          workOrderIdsJson: nextWoIds as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `إنشاء أمر التشغيل ${workOrder.workOrderNumber} (${workOrder.units.length} باباً · قواعد ${workOrder.publishedRulesVersion ?? "RULES-V3"}) بانتظار بوابة الإطلاق.`,
        },
      });
      await prisma.workflowTask.updateMany({
        where: { workflowInstanceId: wfId, taskType: "WORK_ORDER_PLAN", status: { not: "COMPLETED" } },
        data: { status: "COMPLETED", completedAt: now },
      });
      await prisma.workflowTask.upsert({
        where: { taskId: woReleaseTaskId },
        update: {
          status: "READY",
          title: `إطلاق أمر التشغيل ${workOrder.workOrderNumber} عبر بوابة الإطلاق العشرية`,
        },
        create: {
          taskId: woReleaseTaskId,
          workflowInstanceId: wfId,
          commercialOrderId: orderCode,
          entityType: "WORK_ORDER",
          entityId: workOrder.workOrderNumber,
          title: `إطلاق أمر التشغيل ${workOrder.workOrderNumber} عبر بوابة الإطلاق العشرية`,
          description: `التحقق من جاهزية المواد والمواصفات وإطلاق ${workOrder.units.length} باباً إلى طابور محطة التلبيس (إنشاء الأمر ≠ إطلاقه).`,
          taskType: "WORK_ORDER_RELEASE",
          departmentCode: "PRODUCTION_WO",
          requiredPermission: "wo.release",
          assignedRole: "production_manager",
          assignedUserId: "USR-PM-001",
          assignedUserName: workOrder.productionManagerName || "م. راشد القحطاني",
          priority: workOrder.priority || "normal",
          status: "READY",
          actionLabelAr: "فتح أمر التشغيل للإطلاق (24)",
          actionScreenCode: "24-work-orders",
          actionHref: buildWorkflowTargetHref("24-work-orders", orderCode),
          coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
          slaTargetHours: 12,
          dueAt: new Date(now.getTime() + 12 * 3_600_000),
          isSimulated: false,
          source: "LIVE",
        },
      });
      await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: orderCode,
        taskId: woReleaseTaskId,
        eventType: "WORK_ORDER_CREATED",
        titleAr: `إنشاء أمر التشغيل ${workOrder.workOrderNumber} (${workOrder.units.length} باباً)`,
        actorId: "USR-PM-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "APPROVED",
        nextState: workOrder.status,
        reasonAr:
          reasonAr ||
          `تثبيت لقطة المواصفات والقواعد المنشورة (${workOrder.publishedRulesVersion ?? "RULES-V3"}) — لم يُطلق الأمر بعد ولم تبدأ المحطات.`,
        sourceModule: "24-work-orders",
        dedupeKey: `24-work-orders::created::${workOrder.workOrderNumber}`,
      });
      return;
    }

    if (eventKind === "WO_RELEASED") {
      const releasedSet = new Set(
        params.releasedDoorCodes ?? workOrder.units.map((u) => u.doorCode)
      );
      const prevDoors = safeArray<WorkflowDoorSnapshot>(inst.doorBreakdownJson);
      const baseDoors: WorkflowDoorSnapshot[] =
        prevDoors.length > 0
          ? prevDoors
          : workOrder.units.map((u) => ({
              doorCode: u.doorCode,
              modelCode: u.modelCode,
              colorNameAr: u.colorNameAr,
              currentStation: "NOT_RELEASED" as const,
              operationalState: "NOT_RELEASED" as const,
              isReady: false,
              isRework: false,
            }));

      // CRITICAL INVARIANT (Prompt 00 Section 40 #5):
      // Release places units in CLADDING / QUEUED — NEVER auto-starts station operations!
      const updatedDoors: WorkflowDoorSnapshot[] = baseDoors.map((d) => {
        if (!releasedSet.has(d.doorCode)) return d;
        if (d.currentStation !== "NOT_RELEASED") return d;
        return {
          ...d,
          currentStation: "CLADDING",
          operationalState: "QUEUED",
          noteAr: `مُطلق عبر ${workOrder.workOrderNumber} إلى طابور التلبيس (بانتظار بدء المسح في الشاشة 11 — لم يبدأ التشغيل تلقائياً)`,
        };
      });

      const inProductionDoors = updatedDoors.filter(
        (d) =>
          !d.isReady &&
          d.currentStation !== "NOT_RELEASED" &&
          d.currentStation !== "QUALITY_CHECK" &&
          d.currentStation !== "DELIVERED"
      ).length;

      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          workOrderIdsJson: nextWoIds as unknown as Prisma.InputJsonValue,
          overallStatus: "IN_PRODUCTION",
          currentMajorStage: "PRODUCTION",
          totalDoors: updatedDoors.length,
          inProductionDoors,
          doorBreakdownJson: updatedDoors as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `إطلاق أمر التشغيل ${workOrder.workOrderNumber} (${releasedSet.size} باباً) إلى طابور محطة التلبيس (دون بدء تلقائي للمحطة).`,
        },
      });
      await upsertWorkflowStages({
        workflowInstanceId: wfId,
        stageMap: deriveStageMap("PRODUCTION", "CURRENT", "IN_PRODUCTION"),
        summaries: {
          PRODUCTION: `أمر التشغيل ${workOrder.workOrderNumber} مُطلق لطابور التلبيس (${releasedSet.size} باباً)`,
        },
        now,
      });
      await prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: wfId,
          taskType: { in: ["WORK_ORDER_PLAN", "WORK_ORDER_RELEASE"] },
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      });
      await resolveOpenBlockersByCategory({
        workflowInstanceId: wfId,
        categories: ["WO_NOT_ELIGIBLE"],
        resolutionNoteAr: `اجتاز أمر التشغيل ${workOrder.workOrderNumber} بوابة الإطلاق العشرية وأُطلق لطابور التلبيس.`,
        now,
      });
      await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: orderCode,
        taskId: woReleaseTaskId,
        eventType: "WORK_ORDER_RELEASED",
        titleAr: `إطلاق أمر التشغيل ${workOrder.workOrderNumber} (${releasedSet.size} باباً) لطابور التلبيس`,
        actorId: "USR-PM-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "PLANNED",
        nextState: "RELEASED_QUEUED",
        reasonAr:
          reasonAr ||
          "إطلاق رسمي عبر بوابة الإطلاق — الوحدات في طابور التلبيس دون ادعاء بدء عمليات المحطات ودون خصم مخزني.",
        sourceModule: "24-work-orders",
      });
      return;
    }

    if (eventKind === "WO_HELD") {
      const heldSet = new Set(params.heldDoorCodes ?? []);
      const prevDoors = safeArray<WorkflowDoorSnapshot>(inst.doorBreakdownJson);
      const updatedDoors = prevDoors.map((d) =>
        heldSet.size === 0 || heldSet.has(d.doorCode)
          ? { ...d, operationalState: "STOPPED" as const, noteAr: reasonAr || "إيقاف تشغيلي من أمر التشغيل" }
          : d
      );
      const heldCount = updatedDoors.filter((d) => d.operationalState === "STOPPED").length;

      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          heldDoors: heldCount,
          doorBreakdownJson: updatedDoors as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `إيقاف تشغيلي لأمر التشغيل ${workOrder.workOrderNumber}: ${reasonAr || "سبب موثق"}.`,
        },
      });
      const evtId = await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: orderCode,
        eventType: "WORK_ORDER_HELD",
        titleAr: `إيقاف أمر التشغيل ${workOrder.workOrderNumber}`,
        actorId: "USR-PM-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "ACTIVE",
        nextState: "HELD",
        reasonAr: reasonAr ?? "إيقاف تشغيلي موثق من الشاشة 24.",
        sourceModule: "24-work-orders",
      });
      await ensureOpenBlocker({
        workflowInstanceId: wfId,
        commercialOrderId: orderCode,
        scope: params.holdScope === "FULL" ? "ORDER" : params.holdScope === "BATCH" ? "BATCH" : "DOORS",
        affectedEntityType: "WORK_ORDER",
        affectedEntityId: workOrder.workOrderNumber,
        affectedUnitsSummaryAr:
          heldSet.size > 0
            ? `${heldSet.size} باباً ضمن ${workOrder.workOrderNumber}`
            : `كامل أمر التشغيل ${workOrder.workOrderNumber}`,
        affectedTaskIds: [],
        category: "PRODUCTION_HOLD",
        severity: "CRITICAL",
        titleAr: `إيقاف تشغيلي على ${workOrder.workOrderNumber}`,
        reasonAr: reasonAr || "إيقاف مسجل من إدارة أوامر التشغيل.",
        detectedByRuleAr: "حوكمة أوامر التشغيل: الإيقاف يحفظ العمليات القائمة ويوقف التقدم حتى الاستئناف",
        proposedActionAr: "معالجة سبب الإيقاف واستئناف التشغيل من الشاشة 24.",
        targetScreenCode: "24-work-orders",
        targetHref: buildWorkflowTargetHref("24-work-orders", orderCode),
        responsibleRole: "production_manager",
        responsibleUserId: "USR-PM-001",
        responsibleUserName: workOrder.productionManagerName || "م. راشد القحطاني",
        sourceEventId: evtId,
      });
      return;
    }

    if (eventKind === "WO_RESUMED") {
      await resolveOpenBlockersByCategory({
        workflowInstanceId: wfId,
        categories: ["PRODUCTION_HOLD"],
        affectedEntityId: workOrder.workOrderNumber,
        resolutionNoteAr: reasonAr || `تم استئناف أمر التشغيل ${workOrder.workOrderNumber}.`,
        now,
      });
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          heldDoors: 0,
          latestEventAt: now,
          latestEventSummaryAr: `استئناف أمر التشغيل ${workOrder.workOrderNumber}: ${reasonAr || "تمت إزالة سبب الإيقاف"}.`,
        },
      });
      await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: orderCode,
        eventType: "WORK_ORDER_RESUMED",
        titleAr: `استئناف أمر التشغيل ${workOrder.workOrderNumber}`,
        actorId: "USR-PM-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "HELD",
        nextState: "ACTIVE",
        reasonAr: reasonAr ?? "استئناف موثق من الشاشة 24.",
        sourceModule: "24-work-orders",
      });
      return;
    }

    if (eventKind === "WO_CLOSED") {
      await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: orderCode,
        eventType: "WORK_ORDER_CLOSED",
        titleAr: `إغلاق أمر التشغيل ${workOrder.workOrderNumber} بعد اكتمال التصنيع والجودة`,
        actorId: "USR-PM-001",
        actorName,
        actorRole,
        actorRoleLabelAr,
        previousState: "PRODUCTION_COMPLETE",
        nextState: "CLOSED",
        reasonAr: reasonAr ?? "اكتمل إغلاق أمر التشغيل في الشاشة 24.",
        sourceModule: "24-work-orders",
      });
    }
  } catch (err) {
    // P1: inside an outbox job the failure must surface so it is retried, not lost.
    if (isStrictSyncContext()) throw err;
  }
}

// ============================================================================
// 4. BRIDGE: SHOP FLOOR (11-STATION & 12-QUALITY) -> SCREEN 25 WORKFLOW
// ============================================================================

export async function syncShopFloorDoorEventToWorkflow(params: {
  orderCode: string;
  doorCode: string;
  eventKind:
    | "STATION_STARTED"
    | "STATION_COMPLETED"
    | "STATION_STOPPED"
    | "STATION_RESUMED"
    | "QUALITY_PASSED"
    | "QUALITY_FAILED"
    | "QUALITY_HOLD";
  stationCode?: string | null;
  actorName: string;
  actorRole: WorkflowRoleKey;
  actorRoleLabelAr: string;
  noteAr?: string | null;
}): Promise<void> {
  const { orderCode, doorCode, eventKind, actorName, actorRole, actorRoleLabelAr, noteAr } = params;

  try {
    const now = new Date();
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: orderCode },
    });
    if (!inst) return;

    const wfId = inst.workflowInstanceId;
    const boardDoors = await prisma.productionBoardDoor.findMany({
      where: { orderCode },
      orderBy: { doorCode: "asc" },
    });

    if (boardDoors.length > 0) {
      const doorSnapshots: WorkflowDoorSnapshot[] = boardDoors.map((d) => {
        const isDelivered = Boolean(d.delivered);
        const isReady = !isDelivered && d.locationKind === "ready" && d.qualityStatus === "PASSED";
        let currentStation: WorkflowDoorSnapshot["currentStation"] = "NOT_RELEASED";
        let operationalState: WorkflowDoorSnapshot["operationalState"] = "NOT_RELEASED";

        if (isDelivered) {
          currentStation = "DELIVERED";
          operationalState = "DELIVERED";
        } else if (isReady) {
          currentStation = "READY";
          operationalState = "READY";
        } else if (d.locationKind === "quality_queue" || d.locationKind === "quality_hold") {
          currentStation = "QUALITY_CHECK";
          operationalState = d.isStopped ? "STOPPED" : "IN_QC";
        } else if (d.locationStation) {
          currentStation = d.locationStation as WorkflowDoorSnapshot["currentStation"];
          if (d.isRework) operationalState = "REWORK";
          else if (d.isStopped) operationalState = "STOPPED";
          else if (d.locationKind === "station") operationalState = "IN_PROGRESS";
          else operationalState = "QUEUED";
        }

        return {
          doorCode: d.doorCode,
          modelCode: d.modelCode as WorkflowDoorSnapshot["modelCode"],
          colorNameAr: d.colorNameAr,
          currentStation,
          operationalState,
          isReady: isReady || isDelivered,
          isRework: d.isRework,
        };
      });

      const totalDoors = doorSnapshots.length;
      const readyDoors = doorSnapshots.filter((d) => d.isReady).length;
      const inQualityDoors = doorSnapshots.filter(
        (d) => d.currentStation === "QUALITY_CHECK"
      ).length;
      const reworkDoors = doorSnapshots.filter((d) => d.isRework).length;
      const heldDoors = doorSnapshots.filter((d) => d.operationalState === "STOPPED").length;
      const inProductionDoors = doorSnapshots.filter(
        (d) =>
          !d.isReady &&
          d.currentStation !== "NOT_RELEASED" &&
          d.currentStation !== "QUALITY_CHECK"
      ).length;

      const allProductionReady = totalDoors > 0 && readyDoors === totalDoors;
      const fin = inst.financialSnapshotJson as unknown as WorkflowFinancialSnapshot;

      let nextOverallStatus = inst.overallStatus as WorkflowOverallOrderStatus;
      let nextStage = inst.currentMajorStage as WorkflowMajorStageCode;

      if (allProductionReady && nextOverallStatus !== "DELIVERED") {
        nextOverallStatus = "READY_FOR_DELIVERY";
        nextStage = "DELIVERY";
      } else if (inQualityDoors > 0 && inProductionDoors === 0 && reworkDoors === 0) {
        nextOverallStatus = "QUALITY_CHECK";
        nextStage = "QUALITY";
      } else if (
        nextOverallStatus !== "DELIVERED" &&
        nextOverallStatus !== "REJECTED" &&
        nextOverallStatus !== "CANCELLED"
      ) {
        nextOverallStatus = "IN_PRODUCTION";
        nextStage = "PRODUCTION";
      }

      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          overallStatus: nextOverallStatus,
          currentMajorStage: nextStage,
          totalDoors,
          readyDoors,
          inProductionDoors,
          inQualityDoors,
          reworkDoors,
          heldDoors,
          doorBreakdownJson: doorSnapshots as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr:
            noteAr ||
            `تحديث ميداني للباب ${doorCode} (${eventKind}) — الجاهز حالياً ${readyDoors}/${totalDoors}.`,
        },
      });

      if (allProductionReady) {
        await upsertWorkflowStages({
          workflowInstanceId: wfId,
          stageMap: deriveStageMap(
            "DELIVERY",
            fin.unpaidBalanceHalala > 0 ? "STOPPED" : "AWAITING_ACTION",
            "READY_FOR_DELIVERY"
          ),
          summaries: {
            PRODUCTION: `اكتملت المحطات الخمس لجميع الأبواب (${totalDoors}/${totalDoors})`,
            QUALITY: `اجتاز جميع الأبواب (${totalDoors}/${totalDoors}) بوابة الجودة النهائية`,
            DELIVERY:
              fin.unpaidBalanceHalala > 0
                ? "جاهز إنتاجياً — التسليم محجوز لحين تأكيد السداد الكامل"
                : "جاهز ومؤهل لإصدار إذن التسليم والتسليم الميداني (16)",
          },
          now,
        });

        // If unpaid balance remains, ensure PAYMENT_HOLD blocker on DELIVERY only (NEVER sends back to production!)
        if (fin.unpaidBalanceHalala > 0) {
          await ensureOpenBlocker({
            workflowInstanceId: wfId,
            commercialOrderId: orderCode,
            scope: "ORDER",
            affectedEntityType: "PAYMENT",
            affectedEntityId: orderCode,
            affectedUnitsSummaryAr: `جاهز إنتاجياً (${readyDoors}/${totalDoors}) — محجوز عن التسليم مالياً فقط`,
            affectedTaskIds: [],
            category: "PAYMENT_HOLD",
            severity: "HIGH",
            titleAr: `مانع تسليم مالي على الطلب الجاهز ${orderCode}`,
            reasonAr: `اكتملت الجاهزية الإنتاجية (${readyDoors}/${totalDoors}) مع بقاء رصيد غير مسدد ${(fin.unpaidBalanceHalala / 100).toFixed(2)} ر.س.`,
            detectedByRuleAr: "قاعدة بوابة التسليم المزدوجة: اكتمال الإنتاج لا يساوي السداد",
            proposedActionAr: "تأكيد التحصيل الكامل في الشاشة 15 لرفع حجز التسليم.",
            targetScreenCode: "15-payments",
            targetHref: buildWorkflowTargetHref("15-payments", orderCode),
            responsibleRole: "finance_officer",
            responsibleUserId: "USR-FO-001",
            responsibleUserName: "أ. سارة العجلان",
          });
        } else {
          const delTaskId = `WFT-LIVE-DEL-${orderCode}`;
          await prisma.workflowTask.upsert({
            where: { taskId: delTaskId },
            update: { status: "READY", waitingReasonAr: null },
            create: {
              taskId: delTaskId,
              workflowInstanceId: wfId,
              commercialOrderId: orderCode,
              entityType: "DELIVERY",
              entityId: orderCode,
              title: `إصدار إذن التسليم وتوثيق التسليم الميداني للطلب ${orderCode}`,
              description: "اكتملت الجاهزية 100% واستُوفي السداد المؤكد — الطلب مؤهل لإصدار إذن التسليم (16).",
              taskType: "DELIVERY_CLEARANCE",
              departmentCode: "FINANCE_DELIVERY",
              requiredPermission: "delivery.clear",
              assignedRole: "coordinator",
              assignedUserId: "USR-CO-001",
              assignedUserName: "أ. ريم الشهري",
              priority: "high",
              status: "READY",
              actionLabelAr: "فتح شاشة إذن التسليم (16)",
              actionScreenCode: "16-delivery",
              actionHref: buildWorkflowTargetHref("16-delivery", orderCode),
              coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
              slaTargetHours: 24,
              dueAt: new Date(now.getTime() + 24 * 3_600_000),
              isSimulated: false,
              source: "LIVE",
            },
          });
        }
      }
    }

    const evtId = await appendWorkflowEventSafe({
      workflowInstanceId: wfId,
      commercialOrderId: orderCode,
      eventType: eventKind,
      titleAr:
        eventKind === "QUALITY_PASSED"
          ? `اجتياز الباب ${doorCode} بوابة الجودة النهائية وتحويله إلى جاهز`
          : eventKind === "QUALITY_FAILED"
            ? `عدم مطابقة للباب ${doorCode} وفتح مسار إعادة عمل`
            : eventKind === "QUALITY_HOLD"
              ? `تعليق الباب ${doorCode} في بوابة الجودة`
              : eventKind === "STATION_STOPPED"
                ? `تسجيل توقف تشغيلي على الباب ${doorCode}`
                : eventKind === "STATION_RESUMED"
                  ? `استئناف تشغيل الباب ${doorCode}`
                  : `تحديث محطة للباب ${doorCode} (${params.stationCode ?? "المسار الخماسي"})`,
      actorId:
        actorRole === "quality_inspector"
          ? "USR-QI-001"
          : actorRole === "production_manager"
            ? "USR-PM-001"
            : "USR-SW-002",
      actorName,
      actorRole,
      actorRoleLabelAr,
      previousState: params.stationCode ?? null,
      nextState: eventKind,
      reasonAr: noteAr ?? null,
      sourceModule: eventKind.startsWith("QUALITY_") ? "12-quality" : "11-station",
    });

    if (eventKind === "QUALITY_FAILED" || eventKind === "QUALITY_HOLD") {
      const rwTaskId = `WFT-LIVE-RW-${doorCode}`;
      await prisma.workflowTask.upsert({
        where: { taskId: rwTaskId },
        update: { status: "READY", description: noteAr || `متابعة إعادة عمل للباب ${doorCode}` },
        create: {
          taskId: rwTaskId,
          workflowInstanceId: wfId,
          commercialOrderId: orderCode,
          entityType: "DOOR",
          entityId: doorCode,
          title: `متابعة إعادة عمل وإعادة فحص الباب ${doorCode}`,
          description: noteAr || "عدم مطابقة في بوابة الجودة النهائية — يلزم إعادة العمل ثم إعادة فحص كامل.",
          taskType: "REWORK_FOLLOWUP",
          departmentCode: "QUALITY",
          requiredPermission: "quality.rework_followup",
          assignedRole: "quality_inspector",
          assignedUserId: "USR-QI-001",
          assignedUserName: "م. نورة الدوسري",
          priority: "high",
          status: "READY",
          actionLabelAr: "فتح شاشة الجودة (12)",
          actionScreenCode: "12-quality",
          actionHref: buildWorkflowTargetHref("12-quality", orderCode, { doorId: doorCode }),
          coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
          slaTargetHours: 8,
          dueAt: new Date(now.getTime() + 8 * 3_600_000),
          isSimulated: false,
          source: "LIVE",
        },
      });
      await ensureOpenBlocker({
        workflowInstanceId: wfId,
        commercialOrderId: orderCode,
        scope: "DOORS",
        affectedEntityType: "DOOR",
        affectedEntityId: doorCode,
        affectedUnitsSummaryAr: `الباب ${doorCode} فقط (دون تعطيل الأبواب الجاهزة)`,
        affectedTaskIds: [rwTaskId],
        category: eventKind === "QUALITY_FAILED" ? "OPEN_REWORK" : "QUALITY_FAILURE",
        severity: "HIGH",
        titleAr: `عدم مطابقة / إعادة عمل للباب ${doorCode}`,
        reasonAr: noteAr || "فشل فحص الجودة النهائي — لا يُحتسب جاهزاً قبل اجتياز إعادة الفحص.",
        detectedByRuleAr: "بوابة الجودة المستقلة: التغليف لا يعني الجاهزية وفشل وحدة لا يرفض الطلب التجاري",
        proposedActionAr: "تنفيذ إعادة العمل في المحطة المحددة ثم إعادة الفحص في الشاشة 12.",
        targetScreenCode: "12-quality",
        targetHref: buildWorkflowTargetHref("12-quality", orderCode, { doorId: doorCode }),
        responsibleRole: "quality_inspector",
        responsibleUserId: "USR-QI-001",
        responsibleUserName: "م. نورة الدوسري",
        sourceEventId: evtId,
      });
    } else if (eventKind === "QUALITY_PASSED") {
      await resolveOpenBlockersByCategory({
        workflowInstanceId: wfId,
        categories: ["OPEN_REWORK", "QUALITY_FAILURE"],
        affectedEntityId: doorCode,
        resolutionNoteAr: `اجتاز الباب ${doorCode} بوابة الجودة النهائية بنجاح.`,
        now,
      });
      await prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: wfId,
          entityId: doorCode,
          taskType: { in: ["REWORK_FOLLOWUP", "QUALITY_INSPECTION"] },
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      });
    }
  } catch (err) {
    // P1: inside an outbox job the failure must surface so it is retried, not lost.
    if (isStrictSyncContext()) throw err;
  }
}

// ============================================================================
// 5. BRIDGE: SCREEN 14 INVENTORY -> SCREEN 25 WORKFLOW
// ============================================================================

export async function syncInventoryEventToWorkflow(params: {
  orderCode?: string | null;
  materialCode: string;
  materialNameAr: string;
  eventKind: "SUPPLY_RECEIPT" | "SHORTAGE_COVERED" | "MATERIAL_ISSUED" | "RESERVATION_ALLOCATED";
  availableQty: number;
  shortfallQty?: number;
  actorName: string;
  actorRoleLabelAr: string;
  noteAr?: string | null;
}): Promise<void> {
  try {
    const now = new Date();
    const targetInstances = params.orderCode
      ? await prisma.workflowInstance.findMany({
          where: { commercialOrderId: params.orderCode },
        })
      : await prisma.workflowInstance.findMany({
          where: {
            blockers: {
              some: { category: "MATERIAL_SHORTAGE", status: { not: "RESOLVED" } },
            },
          },
        });

    for (const inst of targetInstances) {
      const matSnap = inst.materialSnapshotJson as WorkflowMaterialSnapshot | null;
      const matchesMaterial =
        !matSnap ||
        matSnap.materialCode === params.materialCode ||
        params.materialCode.includes(matSnap.materialCode) ||
        matSnap.materialCode.includes(params.materialCode);

      if (!matchesMaterial && !params.orderCode) continue;

      if (
        (params.eventKind === "SUPPLY_RECEIPT" || params.eventKind === "SHORTAGE_COVERED") &&
        matSnap
      ) {
        const nextShortage =
          typeof params.shortfallQty === "number"
            ? Math.max(0, params.shortfallQty)
            : Math.max(0, Number((matSnap.requiredQty - params.availableQty).toFixed(2)));
        const nextMat: WorkflowMaterialSnapshot = {
          ...matSnap,
          availableQty: params.availableQty,
          shortageQty: nextShortage,
          incomingReceived: nextShortage === 0 ? true : matSnap.incomingReceived,
        };

        await prisma.workflowInstance.update({
          where: { workflowInstanceId: inst.workflowInstanceId },
          data: {
            materialSnapshotJson: nextMat as unknown as Prisma.InputJsonValue,
            latestEventAt: now,
            latestEventSummaryAr:
              nextShortage === 0
                ? `تغطية عجز ${params.materialNameAr} فعلياً في المستودع — يمكن إعادة تقييم إطلاق أمر التشغيل.`
                : `تحديث رصيد ${params.materialNameAr} في المستودع (المتاح ${params.availableQty}، العجز المتبقي ${nextShortage}).`,
          },
        });

        if (nextShortage === 0) {
          await resolveOpenBlockersByCategory({
            workflowInstanceId: inst.workflowInstanceId,
            categories: ["MATERIAL_SHORTAGE"],
            resolutionNoteAr:
              params.noteAr ||
              `تم استلام وتغطية عجز ${params.materialNameAr} فعلياً في المستودع (الشاشة 14).`,
            now,
          });
          await prisma.workflowTask.updateMany({
            where: {
              workflowInstanceId: inst.workflowInstanceId,
              taskType: "MATERIAL_SHORTAGE",
              status: { not: "COMPLETED" },
            },
            data: { status: "COMPLETED", completedAt: now },
          });
        }
      }

      await appendWorkflowEventSafe({
        workflowInstanceId: inst.workflowInstanceId,
        commercialOrderId: inst.commercialOrderId,
        eventType: params.eventKind,
        titleAr:
          params.eventKind === "MATERIAL_ISSUED"
            ? `تنفيذ صرف فعلي للمادة «${params.materialNameAr}» من المستودع`
            : params.eventKind === "SHORTAGE_COVERED"
              ? `تغطية عجز المادة «${params.materialNameAr}» في المستودع`
              : `توريد فعلي للمادة «${params.materialNameAr}» (المتاح الآن: ${params.availableQty})`,
        actorId: "USR-WO-001",
        actorName: params.actorName,
        actorRole: "warehouse_officer",
        actorRoleLabelAr: params.actorRoleLabelAr,
        reasonAr: params.noteAr ?? null,
        sourceModule: "14-inventory",
      });
    }
  } catch (err) {
    // P1: inside an outbox job the failure must surface so it is retried, not lost.
    if (isStrictSyncContext()) throw err;
  }
}

// ============================================================================
// 6. BRIDGE: SCREEN 15 PAYMENTS -> SCREEN 25 WORKFLOW
// ============================================================================

export async function syncPaymentEventToWorkflow(params: {
  orderCode: string;
  eventKind:
    | "PAYMENT_PENDING_RECORDED"
    | "PAYMENT_CONFIRMED"
    | "PAYMENT_REJECTED"
    | "PAYMENT_ADJUSTED"
    | "REVISION_PRICE_APPLIED";
  grandTotalHalala: number;
  confirmedPaidHalala: number;
  pendingPaidHalala: number;
  unpaidBalanceHalala: number;
  actorName: string;
  actorRoleLabelAr: string;
  noteAr?: string | null;
}): Promise<void> {
  try {
    const now = new Date();
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: params.orderCode },
    });
    if (!inst) return;

    const wfId = inst.workflowInstanceId;
    const satisfied = params.unpaidBalanceHalala === 0;

    const nextFin: WorkflowFinancialSnapshot = {
      grandTotalHalala: params.grandTotalHalala,
      confirmedPaidHalala: params.confirmedPaidHalala,
      pendingPaidHalala: params.pendingPaidHalala,
      unpaidBalanceHalala: params.unpaidBalanceHalala,
      deliveryPaymentSatisfied: satisfied,
      policyNoteAr: satisfied
        ? "تم تأكيد السداد بالكامل (الرصيد 0.00 ر.س) — شرط السداد للتسليم مستوفٍ (لا يُسلم تلقائياً)."
        : `الرصيد المتبقي غير المسدد ${(params.unpaidBalanceHalala / 100).toFixed(2)} ر.س${
            params.pendingPaidHalala > 0
              ? ` (توجد دفعات معلقة بقيمة ${(params.pendingPaidHalala / 100).toFixed(2)} ر.س لا تخفض الرصيد قبل التأكيد)`
              : ""
          }.`,
    };

    await prisma.workflowInstance.update({
      where: { workflowInstanceId: wfId },
      data: {
        financialSnapshotJson: nextFin as unknown as Prisma.InputJsonValue,
        latestEventAt: now,
        latestEventSummaryAr:
          params.noteAr ||
          (satisfied
            ? `تأكيد السداد الكامل للطلب ${params.orderCode} ورفع مانع التسليم المالي (بانتظار إذن التسليم).`
            : `تحديث مالي للطلب ${params.orderCode} — الرصيد غير المسدد ${(params.unpaidBalanceHalala / 100).toFixed(2)} ر.س.`),
      },
    });

    if (satisfied) {
      // Clear PAYMENT_HOLD & unlock DELIVERY_CLEARANCE — NEVER auto-deliver!
      await resolveOpenBlockersByCategory({
        workflowInstanceId: wfId,
        categories: ["PAYMENT_HOLD"],
        resolutionNoteAr:
          params.noteAr || "تم تأكيد السداد بالكامل (الرصيد 0.00 ر.س) ورفع مانع التسليم المالي.",
        now,
      });
      await prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: wfId,
          taskType: "PAYMENT_CONFIRMATION",
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      });
      await prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: wfId,
          taskType: "DELIVERY_CLEARANCE",
          status: { in: ["WAITING_DEPENDENCY", "BLOCKED"] },
        },
        data: { status: "READY", waitingReasonAr: null },
      });

      if (inst.overallStatus === "READY_FOR_DELIVERY") {
        await upsertWorkflowStages({
          workflowInstanceId: wfId,
          stageMap: deriveStageMap("DELIVERY", "AWAITING_ACTION", "READY_FOR_DELIVERY"),
          summaries: {
            DELIVERY: "استوفى السداد والجاهزية 100% — مؤهل لإصدار إذن التسليم (16)",
          },
          now,
        });
      }
    } else if (inst.overallStatus === "READY_FOR_DELIVERY") {
      await ensureOpenBlocker({
        workflowInstanceId: wfId,
        commercialOrderId: params.orderCode,
        scope: "ORDER",
        affectedEntityType: "PAYMENT",
        affectedEntityId: params.orderCode,
        affectedUnitsSummaryAr: `الطلب جاهز إنتاجياً — التسليم محجوز لوجود رصيد ${(params.unpaidBalanceHalala / 100).toFixed(2)} ر.س`,
        affectedTaskIds: [],
        category: "PAYMENT_HOLD",
        severity: "HIGH",
        titleAr: `حجز تسليم مالي على الطلب ${params.orderCode}`,
        reasonAr: nextFin.policyNoteAr,
        detectedByRuleAr: "قاعدة بوابة التسليم: لا يُصدر إذن تسليم قبل تأكيد السداد الكامل",
        proposedActionAr: "تأكيد الدفعة المعلقة أو تحصيل الرصيد المتبقي من الشاشة 15.",
        targetScreenCode: "15-payments",
        targetHref: buildWorkflowTargetHref("15-payments", params.orderCode),
        responsibleRole: "finance_officer",
        responsibleUserId: "USR-FO-001",
        responsibleUserName: "أ. سارة العجلان",
      });
    }

    await appendWorkflowEventSafe({
      workflowInstanceId: wfId,
      commercialOrderId: params.orderCode,
      eventType: params.eventKind,
      titleAr:
        params.eventKind === "PAYMENT_CONFIRMED"
          ? `تأكيد سداد للطلب ${params.orderCode} (المتبقي ${(params.unpaidBalanceHalala / 100).toFixed(2)} ر.س)`
          : params.eventKind === "PAYMENT_PENDING_RECORDED"
            ? `تسجيل دفعة معلقة للطلب ${params.orderCode} (لا تخفض الرصيد قبل التأكيد)`
            : params.eventKind === "REVISION_PRICE_APPLIED"
              ? `تطبيق تسوية سعرية لمراجعة معتمدة على الطلب ${params.orderCode}`
              : `تحديث مالي على الطلب ${params.orderCode} (${params.eventKind})`,
      actorId: "USR-FO-001",
      actorName: params.actorName,
      actorRole: "finance_officer",
      actorRoleLabelAr: params.actorRoleLabelAr,
      previousState: null,
      nextState: satisfied ? "PAID_IN_FULL" : `UNPAID_${params.unpaidBalanceHalala}`,
      reasonAr: params.noteAr ?? nextFin.policyNoteAr,
      sourceModule: "15-payments",
    });
  } catch (err) {
    // P1: inside an outbox job the failure must surface so it is retried, not lost.
    if (isStrictSyncContext()) throw err;
  }
}

// ============================================================================
// 7. BRIDGE: SCREEN 16 DELIVERY -> SCREEN 25 WORKFLOW
// ============================================================================

export async function syncDeliveryEventToWorkflow(params: {
  orderCode: string;
  permitCode: string;
  eventKind: "PERMIT_ISSUED" | "SHIPMENT_DISPATCHED" | "HANDOVER_COMPLETED";
  actorName: string;
  actorRoleLabelAr: string;
  recipientName?: string | null;
}): Promise<void> {
  try {
    const now = new Date();
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: params.orderCode },
    });
    if (!inst) return;

    const wfId = inst.workflowInstanceId;

    if (params.eventKind === "HANDOVER_COMPLETED") {
      const prevDoors = safeArray<WorkflowDoorSnapshot>(inst.doorBreakdownJson);
      const deliveredDoors: WorkflowDoorSnapshot[] = prevDoors.map((d) => ({
        ...d,
        currentStation: "DELIVERED",
        operationalState: "DELIVERED",
        isReady: true,
        isRework: false,
      }));

      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          overallStatus: "DELIVERED",
          currentMajorStage: "DELIVERY",
          readyDoors: deliveredDoors.length || inst.totalDoors,
          inProductionDoors: 0,
          inQualityDoors: 0,
          reworkDoors: 0,
          heldDoors: 0,
          doorBreakdownJson: deliveredDoors as unknown as Prisma.InputJsonValue,
          completedAt: now,
          latestEventAt: now,
          latestEventSummaryAr: `اكتمال التسليم الميداني الموثق (${params.permitCode})${
            params.recipientName ? ` للمستلم ${params.recipientName}` : ""
          }.`,
        },
      });
      await upsertWorkflowStages({
        workflowInstanceId: wfId,
        stageMap: deriveStageMap("DELIVERY", "COMPLETED", "DELIVERED"),
        summaries: {
          DELIVERY: `تم التسليم الميداني وتوثيق POD (${params.permitCode})`,
        },
        now,
      });
      await prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: wfId,
          taskType: "DELIVERY_CLEARANCE",
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      });
      await resolveOpenBlockersByCategory({
        workflowInstanceId: wfId,
        categories: ["MISSING_DOCUMENT", "PAYMENT_HOLD"],
        resolutionNoteAr: `اكتمل التسليم الميداني الموثق (${params.permitCode}).`,
        now,
      });
    } else {
      // PERMIT_ISSUED or SHIPMENT_DISPATCHED NEVER marks order DELIVERED!
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          latestEventAt: now,
          latestEventSummaryAr:
            params.eventKind === "PERMIT_ISSUED"
              ? `إصدار إذن التسليم ${params.permitCode} (الطباعة أو الإصدار لا يعني التسليم الفعلي قبل التوقيع الميداني).`
              : `انطلاق الشحنة الميدانية بموجب إذن التسليم ${params.permitCode}.`,
        },
      });
    }

    await appendWorkflowEventSafe({
      workflowInstanceId: wfId,
      commercialOrderId: params.orderCode,
      eventType:
        params.eventKind === "HANDOVER_COMPLETED"
          ? "ORDER_DELIVERED"
          : params.eventKind === "PERMIT_ISSUED"
            ? "DELIVERY_PERMIT_ISSUED"
            : "SHIPMENT_DISPATCHED",
      titleAr:
        params.eventKind === "HANDOVER_COMPLETED"
          ? `توثيق التسليم الميداني الكامل للطلب ${params.orderCode} (${params.permitCode})`
          : params.eventKind === "PERMIT_ISSUED"
            ? `إصدار إذن التسليم ${params.permitCode} للطلب ${params.orderCode}`
            : `خروج شحنة الطلب ${params.orderCode} للتسليم (${params.permitCode})`,
      actorId: "USR-CO-001",
      actorName: params.actorName,
      actorRole: "coordinator",
      actorRoleLabelAr: params.actorRoleLabelAr,
      previousState:
        params.eventKind === "HANDOVER_COMPLETED" ? "DISPATCHED" : "READY_FOR_DELIVERY",
      nextState:
        params.eventKind === "HANDOVER_COMPLETED" ? "DELIVERED" : params.eventKind,
      reasonAr:
        params.eventKind === "PERMIT_ISSUED"
          ? "إصدار الإذن وطباعته لا يساوي التسليم الفعلي قبل توثيق POD."
          : params.recipientName
            ? `المستلم الموثّق: ${params.recipientName}`
            : null,
      sourceModule: "16-delivery",
    });
  } catch (err) {
    // P1: inside an outbox job the failure must surface so it is retried, not lost.
    if (isStrictSyncContext()) throw err;
  }
}

// ============================================================================
// 8. BRIDGE: SCREEN 08 REVISIONS (ECM) -> SCREEN 25 WORKFLOW
// ============================================================================

export async function syncRevisionEventToWorkflow(params: {
  orderCode: string;
  revisionCode: string;
  eventKind: "REVISION_SUBMITTED" | "REVISION_APPROVED" | "REVISION_REJECTED";
  resultingSpecVersion?: string | null;
  affectedDoorIds: string[];
  summaryAr: string;
  priceDeltaInclVatHalala?: number;
  orderTotalAfterHalala?: number;
  hasMaterialShortage?: boolean;
  materialSummaryAr?: string | null;
  actorName: string;
  actorRole: WorkflowRoleKey;
  actorRoleLabelAr: string;
}): Promise<void> {
  try {
    const now = new Date();
    const inst = await prisma.workflowInstance.findUnique({
      where: { commercialOrderId: params.orderCode },
    });
    if (!inst) return;

    const wfId = inst.workflowInstanceId;
    const revTaskId = `WFT-LIVE-ECM-${params.orderCode}-${params.revisionCode}`;

    if (params.eventKind === "REVISION_SUBMITTED") {
      const revSnap: WorkflowRevisionSnapshot = {
        revisionCode: params.revisionCode,
        status: "PENDING_APPROVAL",
        summaryAr: params.summaryAr,
        approvedSpecVersion: inst.specVersion,
        affectedDoorCodes: params.affectedDoorIds,
        appliedToProduction: false,
      };
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          revisionSnapshotJson: revSnap as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `تقديم مراجعة المواصفات ${params.revisionCode} (${params.affectedDoorIds.length} أبواب) — لا تُطبق قبل الاعتماد النهائي.`,
        },
      });
      await prisma.workflowTask.upsert({
        where: { taskId: revTaskId },
        update: { status: "READY", description: params.summaryAr },
        create: {
          taskId: revTaskId,
          workflowInstanceId: wfId,
          commercialOrderId: params.orderCode,
          entityType: "REVISION",
          entityId: params.revisionCode,
          title: `تقييم واعتماد المراجعة الهندسية ${params.revisionCode} للطلب ${params.orderCode}`,
          description: params.summaryAr,
          taskType: "REVISION_REVIEW",
          departmentCode: "FACTORY_MANAGEMENT",
          requiredPermission: "revision.approve",
          assignedRole: "factory_manager",
          assignedUserId: "USR-FM-001",
          assignedUserName: "م. عبدالكريم السديري",
          priority: "high",
          status: "READY",
          actionLabelAr: "فتح شاشة المراجعات (08)",
          actionScreenCode: "08-revision",
          actionHref: buildWorkflowTargetHref("08-revision", params.orderCode),
          coordinationNotesJson: [] as unknown as Prisma.InputJsonValue,
          slaTargetHours: 12,
          dueAt: new Date(now.getTime() + 12 * 3_600_000),
          isSimulated: false,
          source: "LIVE",
        },
      });
      const evtId = await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: params.orderCode,
        taskId: revTaskId,
        eventType: "REVISION_SUBMITTED",
        titleAr: `تقديم مراجعة ما بعد الاعتماد ${params.revisionCode} على ${params.affectedDoorIds.length} أبواب`,
        actorId: "USR-CO-001",
        actorName: params.actorName,
        actorRole: params.actorRole,
        actorRoleLabelAr: params.actorRoleLabelAr,
        previousState: inst.specVersion,
        nextState: `${params.revisionCode}_PENDING`,
        reasonAr: params.summaryAr,
        sourceModule: "08-revision",
      });
      await ensureOpenBlocker({
        workflowInstanceId: wfId,
        commercialOrderId: params.orderCode,
        scope: "DOORS",
        affectedEntityType: "REVISION",
        affectedEntityId: params.revisionCode,
        affectedUnitsSummaryAr: `${params.affectedDoorIds.length} أبواب مشمولة بالمراجعة ${params.revisionCode}`,
        affectedTaskIds: [revTaskId],
        category: "UNRESOLVED_REVISION",
        severity: "HIGH",
        titleAr: `مراجعة مواصفات معلقة ${params.revisionCode} على الطلب ${params.orderCode}`,
        reasonAr: `${params.summaryAr} — تبقى المواصفة المعتمدة السابقة (${inst.specVersion}) سارية لحين قرار الاعتماد.`,
        detectedByRuleAr: "حوكمة المراجعات (ECM): لا تُطبق مراجعة معلقة صامتاً على التصنيع",
        proposedActionAr: "استكمال تقييم الإنتاج واعتماد أو رفض المراجعة في الشاشة 08.",
        targetScreenCode: "08-revision",
        targetHref: buildWorkflowTargetHref("08-revision", params.orderCode),
        responsibleRole: "factory_manager",
        responsibleUserId: "USR-FM-001",
        responsibleUserName: "م. عبدالكريم السديري",
        sourceEventId: evtId,
      });
      return;
    }

    if (params.eventKind === "REVISION_APPROVED") {
      const nextSpec = `${params.resultingSpecVersion ?? "SPEC-V2"} / ${params.revisionCode}`;
      const revSnap: WorkflowRevisionSnapshot = {
        revisionCode: params.revisionCode,
        status: "APPROVED",
        summaryAr: params.summaryAr,
        approvedSpecVersion: nextSpec,
        affectedDoorCodes: params.affectedDoorIds,
        appliedToProduction: !params.hasMaterialShortage,
      };
      const prevFin = inst.financialSnapshotJson as unknown as WorkflowFinancialSnapshot;
      const nextTotal =
        typeof params.orderTotalAfterHalala === "number"
          ? params.orderTotalAfterHalala
          : prevFin.grandTotalHalala + (params.priceDeltaInclVatHalala ?? 0);
      const nextUnpaid = Math.max(0, nextTotal - prevFin.confirmedPaidHalala);
      const nextFin: WorkflowFinancialSnapshot = {
        ...prevFin,
        grandTotalHalala: nextTotal,
        unpaidBalanceHalala: nextUnpaid,
        deliveryPaymentSatisfied: nextUnpaid === 0,
        policyNoteAr:
          (params.priceDeltaInclVatHalala ?? 0) !== 0
            ? `تم تحديث إجمالي الطلب وفق المراجعة المعتمدة ${params.revisionCode} (الدفعات المؤكدة السابقة محفوظة دون تعديل).`
            : prevFin.policyNoteAr,
      };

      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          specVersion: nextSpec,
          revisionSnapshotJson: revSnap as unknown as Prisma.InputJsonValue,
          financialSnapshotJson: nextFin as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `اعتماد المراجعة الهندسية ${params.revisionCode} وإصدار ${nextSpec} ومزامنتها مع الإنتاج والمالية.`,
        },
      });
      await resolveOpenBlockersByCategory({
        workflowInstanceId: wfId,
        categories: ["UNRESOLVED_REVISION"],
        resolutionNoteAr: `تم اعتماد المراجعة ${params.revisionCode} وإصدار النسخة المعتمدة ${nextSpec}.`,
        now,
      });
      await prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: wfId,
          taskType: "REVISION_REVIEW",
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      });
      const evtId = await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: params.orderCode,
        taskId: revTaskId,
        eventType: "REVISION_APPROVED",
        titleAr: `اعتماد المراجعة الهندسية ${params.revisionCode} وإصدار ${nextSpec}`,
        actorId: "USR-FM-001",
        actorName: params.actorName,
        actorRole: params.actorRole,
        actorRoleLabelAr: params.actorRoleLabelAr,
        previousState: inst.specVersion,
        nextState: nextSpec,
        reasonAr: params.summaryAr,
        sourceModule: "08-revision",
      });
      if (params.hasMaterialShortage) {
        await ensureOpenBlocker({
          workflowInstanceId: wfId,
          commercialOrderId: params.orderCode,
          scope: "DOORS",
          affectedEntityType: "MATERIAL",
          affectedEntityId: `${params.orderCode}-${params.revisionCode}`,
          affectedUnitsSummaryAr: `${params.affectedDoorIds.length} أبواب معلقة لاستكمال مواد المراجعة ${params.revisionCode}`,
          affectedTaskIds: [],
          category: "MATERIAL_SHORTAGE",
          severity: "HIGH",
          titleAr: `نقص مواد إضافية ناتج عن المراجعة المعتمدة ${params.revisionCode}`,
          reasonAr:
            params.materialSummaryAr ||
            "تتطلب المراجعة المعتمدة مواد إضافية غير متوفرة حالياً — الاستئناف معلّق لحين التوريد.",
          detectedByRuleAr: "حوكمة المراجعات والمواد: لا يُستأنف التشغيل عند نقص المواد الإضافية",
          proposedActionAr: "تأمين المواد الإضافية في الشاشة 14 قبل استئناف الأبواب المتأثرة.",
          targetScreenCode: "14-inventory",
          targetHref: buildWorkflowTargetHref("14-inventory", params.orderCode),
          responsibleRole: "warehouse_officer",
          responsibleUserId: "USR-WO-001",
          responsibleUserName: "أ. فهد المطيري",
          sourceEventId: evtId,
        });
      }
      return;
    }

    if (params.eventKind === "REVISION_REJECTED") {
      const revSnap: WorkflowRevisionSnapshot = {
        revisionCode: params.revisionCode,
        status: "REJECTED",
        summaryAr: params.summaryAr,
        approvedSpecVersion: inst.specVersion,
        affectedDoorCodes: params.affectedDoorIds,
        appliedToProduction: false,
      };
      await prisma.workflowInstance.update({
        where: { workflowInstanceId: wfId },
        data: {
          revisionSnapshotJson: revSnap as unknown as Prisma.InputJsonValue,
          latestEventAt: now,
          latestEventSummaryAr: `رفض المراجعة ${params.revisionCode} مع الإبقاء على المواصفة المعتمدة ${inst.specVersion}.`,
        },
      });
      await resolveOpenBlockersByCategory({
        workflowInstanceId: wfId,
        categories: ["UNRESOLVED_REVISION"],
        resolutionNoteAr: `تم رفض المراجعة ${params.revisionCode} وإغلاقها مع استمرار المواصفة ${inst.specVersion}.`,
        now,
      });
      await prisma.workflowTask.updateMany({
        where: {
          workflowInstanceId: wfId,
          taskType: "REVISION_REVIEW",
          status: { not: "COMPLETED" },
        },
        data: { status: "COMPLETED", completedAt: now },
      });
      await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: params.orderCode,
        taskId: revTaskId,
        eventType: "REVISION_REJECTED",
        titleAr: `رفض المراجعة ${params.revisionCode} واستمرار العمل على ${inst.specVersion}`,
        actorId: "USR-FM-001",
        actorName: params.actorName,
        actorRole: params.actorRole,
        actorRoleLabelAr: params.actorRoleLabelAr,
        previousState: `${params.revisionCode}_PENDING`,
        nextState: inst.specVersion,
        reasonAr: params.summaryAr,
        sourceModule: "08-revision",
      });
    }
  } catch (err) {
    // P1: inside an outbox job the failure must surface so it is retried, not lost.
    if (isStrictSyncContext()) throw err;
  }
}

// ============================================================================
// 9. SELF-HEALING RECONCILIATION ON /workflow LOAD (LIVE USER ORDERS)
// ============================================================================

export async function reconcileLiveOrdersIntoWorkflow(): Promise<number> {
  let materialized = 0;

  try {
    const submissions = await prisma.orderSubmission.findMany({
      where: {
        isReferenceDemo: false,
        orderCode: { notIn: Array.from(PROTECTED_SEEDED_READ_RECONCILE_CODES) },
      },
      orderBy: { submittedAt: "desc" },
      take: 30,
    });
    if (submissions.length === 0) return 0;

    const codes = submissions.map((s) => s.orderCode);
    const existingWf = await prisma.workflowInstance.findMany({
      where: { commercialOrderId: { in: codes } },
      select: { commercialOrderId: true },
    });
    const existingSet = new Set(existingWf.map((w) => w.commercialOrderId));

    const missingSubs = submissions.filter((s) => !existingSet.has(s.orderCode));
    if (missingSubs.length === 0) return 0;

    const missingCodes = missingSubs.map((s) => s.orderCode);
    const [approvals, workOrders, boardDoors] = await Promise.all([
      prisma.approvalOrderRecord.findMany({
        where: { orderCode: { in: missingCodes } },
      }),
      prisma.workOrder.findMany({
        where: { commercialOrderCode: { in: missingCodes } },
        select: { commercialOrderCode: true, workOrderNumber: true, status: true },
      }),
      prisma.productionBoardDoor.findMany({
        where: { orderCode: { in: missingCodes } },
      }),
    ]);

    const approvalByCode = new Map(approvals.map((a) => [a.orderCode, a]));
    const woByCode = new Map<string, string[]>();
    for (const wo of workOrders) {
      const list = woByCode.get(wo.commercialOrderCode) ?? [];
      list.push(wo.workOrderNumber);
      woByCode.set(wo.commercialOrderCode, list);
    }
    const doorsByCode = new Map<string, typeof boardDoors>();
    for (const d of boardDoors) {
      const list = doorsByCode.get(d.orderCode) ?? [];
      list.push(d);
      doorsByCode.set(d.orderCode, list);
    }

    for (const sub of missingSubs) {
      const now = sub.submittedAt;
      const appRow = approvalByCode.get(sub.orderCode);
      const rawStatus = appRow?.status ?? sub.status ?? "SUBMITTED";
      const lines = safeArray<{ quantity?: number; configuration?: { model?: string; color?: string } }>(
        sub.linesSnapshotJson
      );
      const totalDoors = Math.max(
        1,
        lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0)
      );

      const woIds = woByCode.get(sub.orderCode) ?? [];
      const liveDoors = doorsByCode.get(sub.orderCode) ?? [];

      const doorBreakdown: WorkflowDoorSnapshot[] =
        liveDoors.length > 0
          ? liveDoors.map((d) => ({
              doorCode: d.doorCode,
              modelCode: d.modelCode as WorkflowDoorSnapshot["modelCode"],
              colorNameAr: d.colorNameAr,
              currentStation: d.delivered
                ? "DELIVERED"
                : d.locationKind === "ready" && d.qualityStatus === "PASSED"
                  ? "READY"
                  : d.locationKind === "quality_queue"
                    ? "QUALITY_CHECK"
                    : ((d.locationStation as WorkflowDoorSnapshot["currentStation"]) ?? "CLADDING"),
              operationalState: d.delivered
                ? "DELIVERED"
                : d.locationKind === "ready" && d.qualityStatus === "PASSED"
                  ? "READY"
                  : d.isRework
                    ? "REWORK"
                    : d.isStopped
                      ? "STOPPED"
                      : d.locationKind === "station"
                        ? "IN_PROGRESS"
                        : "QUEUED",
              isReady: d.delivered || (d.locationKind === "ready" && d.qualityStatus === "PASSED"),
              isRework: d.isRework,
            }))
          : [];

      const readyDoors = doorBreakdown.filter((d) => d.isReady).length;
      const inProductionDoors = doorBreakdown.filter(
        (d) => !d.isReady && d.currentStation !== "NOT_RELEASED" && d.currentStation !== "QUALITY_CHECK"
      ).length;

      let overallStatus: WorkflowOverallOrderStatus = "SUBMITTED";
      let currentStage: WorkflowMajorStageCode = "REVIEW";
      let stageStatus: WorkflowStageStatus = "AWAITING_ACTION";

      if (rawStatus === "DELIVERED") {
        overallStatus = "DELIVERED";
        currentStage = "DELIVERY";
        stageStatus = "COMPLETED";
      } else if (rawStatus === "READY") {
        overallStatus = "READY_FOR_DELIVERY";
        currentStage = "DELIVERY";
        stageStatus = "AWAITING_ACTION";
      } else if (rawStatus === "IN_PRODUCTION" || liveDoors.length > 0) {
        overallStatus = "IN_PRODUCTION";
        currentStage = "PRODUCTION";
        stageStatus = "CURRENT";
      } else if (rawStatus === "APPROVED") {
        overallStatus = "APPROVED";
        currentStage = "PRODUCTION";
        stageStatus = "AWAITING_ACTION";
      } else if (rawStatus === "AWAITING_APPROVAL") {
        overallStatus = "AWAITING_APPROVAL";
        currentStage = "APPROVAL";
        stageStatus = "AWAITING_ACTION";
      } else if (rawStatus === "CORRECTION_REQUIRED") {
        overallStatus = "CORRECTION_REQUIRED";
        currentStage = "REVIEW";
        stageStatus = "STOPPED";
      } else if (rawStatus === "IN_REVIEW") {
        overallStatus = "IN_REVIEW";
        currentStage = "REVIEW";
        stageStatus = "CURRENT";
      } else if (rawStatus === "REJECTED") {
        overallStatus = "REJECTED";
        currentStage = "APPROVAL";
        stageStatus = "STOPPED";
      }

      const unpaidHalala = Math.max(0, sub.grandTotalHalala - sub.confirmedPaidHalala);
      const financialSnapshot: WorkflowFinancialSnapshot = {
        grandTotalHalala: sub.grandTotalHalala,
        confirmedPaidHalala: sub.confirmedPaidHalala,
        pendingPaidHalala: sub.recordedDepositHalala,
        unpaidBalanceHalala: unpaidHalala,
        deliveryPaymentSatisfied: unpaidHalala === 0,
        policyNoteAr:
          unpaidHalala === 0
            ? "الرصيد مسدد بالكامل."
            : `الرصيد المتبقي ${(unpaidHalala / 100).toFixed(2)} ر.س.`,
      };

      const wfId = buildWorkflowInstanceId(sub.orderCode);
      await prisma.workflowInstance.create({
        data: {
          workflowInstanceId: wfId,
          workflowDefinitionId: ACTIVE_WORKFLOW_DEF_ID,
          workflowDefinitionVersion: ACTIVE_WORKFLOW_DEF_VERSION,
          commercialOrderId: sub.orderCode,
          customerName: sub.customerName,
          distributorName: sub.distributorName,
          salesRepName: sub.salesRepName ?? "خالد العتيبي",
          city: sub.customerCity || "الرياض",
          priority: "normal",
          overallStatus,
          currentMajorStage: currentStage,
          specVersion: overallStatus === "SUBMITTED" ? "SPEC-DRAFT / R00" : "SPEC-V1 / R01",
          totalDoors: doorBreakdown.length || totalDoors,
          readyDoors,
          inProductionDoors,
          inQualityDoors: doorBreakdown.filter((d) => d.currentStation === "QUALITY_CHECK").length,
          reworkDoors: doorBreakdown.filter((d) => d.isRework).length,
          heldDoors: doorBreakdown.filter((d) => d.operationalState === "STOPPED").length,
          workOrderIdsJson: woIds as unknown as Prisma.InputJsonValue,
          doorBreakdownJson: doorBreakdown as unknown as Prisma.InputJsonValue,
          financialSnapshotJson: financialSnapshot as unknown as Prisma.InputJsonValue,
          revisionSnapshotJson: Prisma.JsonNull,
          materialSnapshotJson: Prisma.JsonNull,
          startedAt: now,
          completedAt: overallStatus === "DELIVERED" ? now : null,
          latestEventAt: sub.submittedAt ?? now,
          latestEventSummaryAr: `مزامنة حية للطلب ${sub.orderCode} من سجل الطلبات الفعلي (${totalDoors} باباً).`,
          source: "LIVE",
        },
      });

      await upsertWorkflowStages({
        workflowInstanceId: wfId,
        stageMap: deriveStageMap(currentStage, stageStatus, overallStatus),
        now,
      });

      await appendWorkflowEventSafe({
        workflowInstanceId: wfId,
        commercialOrderId: sub.orderCode,
        eventType: "WORKFLOW_LIVE_MATERIALIZED",
        titleAr: `إدراج الطلب الحي ${sub.orderCode} تلقائياً في مركز مراقبة سير العمل`,
        actorId: "USR-CO-001",
        actorName: sub.salesRepName ?? "جسر التكامل الحي",
        actorRole: "coordinator",
        actorRoleLabelAr: "جسر سير العمل الحي",
        previousState: null,
        nextState: overallStatus,
        reasonAr: "تمت المطابقة الذاتية من سجل الطلبات الحية (OrderSubmission) دون تعديل البيانات التاريخية.",
        sourceModule: "25-workflow",
        dedupeKey: `25-workflow::reconcile::${sub.orderCode}`,
        occurredAt: now,
      });

      materialized += 1;
    }
  } catch {
    // Non-fatal reconciliation guard
  }

  // Silence unused import lint if CPQ_COLORS is referenced cleanly via helper
  void CPQ_COLORS;

  return materialized;
}
