import {
  buildWorkflowTargetHref,
  ROLE_PERMISSION_GRANTS,
  WORKFLOW_BLOCKER_CATEGORY_META,
  WORKFLOW_DEPARTMENT_META,
  WORKFLOW_DEPARTMENTS_ORDER,
  WORKFLOW_ROLE_PERMISSIONS,
  WORKFLOW_STAGES_ORDER,
  WORKFLOW_TASK_STATUS_META,
} from "./config";
import {
  WORKFLOW_SCHEMA_VERSION,
  type WorkflowActorDirectoryItem,
  type WorkflowBlockerCategory,
  type WorkflowBlockerDto,
  type WorkflowDependencyDto,
  type WorkflowDepartmentCode,
  type WorkflowEventDto,
  type WorkflowImportValidationReport,
  type WorkflowInstanceDto,
  type WorkflowMajorStageCode,
  type WorkflowMetricsDto,
  type WorkflowOverallOrderStatus,
  type WorkflowRoleKey,
  type WorkflowStageInstanceDto,
  type WorkflowStageStatus,
  type WorkflowTaskAgingDto,
  type WorkflowTaskDto,
  type WorkflowTaskStatus,
  type WorkflowTransitionValidationResult,
  type WorkflowWorkspaceResponse,
} from "./types";

// ============================================================================
// FORMATTING HELPERS (Deterministic Riyadh timezone + Bidi-safe LTR spans)
// ============================================================================

export function formatHalalaToSar(halala: number): string {
  const sar = halala / 100;
  return sar.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDurationBidiSafe(totalMinutes: number): string {
  const safeMin = Math.max(0, Math.round(totalMinutes));
  if (safeMin < 60) {
    return `${safeMin}m`;
  }
  const hours = Math.floor(safeMin / 60);
  const mins = safeMin % 60;
  if (hours < 24) {
    return `${hours}h ${String(mins).padStart(2, "0")}m`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return `${days}d ${String(remHours).padStart(2, "0")}h`;
}

export function formatRiyadhWorkflowDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  });
}

// ============================================================================
// 1. TASK AGING & SLA CALCULATION (Section 23 — Never erases primary status!)
// ============================================================================

export function calculateTaskAging(
  task: Pick<
    WorkflowTaskDto,
    "status" | "createdAt" | "startedAt" | "dueAt" | "completedAt" | "slaTargetHours"
  >,
  referenceIso: string
): WorkflowTaskAgingDto {
  const refMs = Date.parse(referenceIso);
  const nowMs = Number.isFinite(refMs) ? refMs : Date.parse("2026-11-26T08:00:00.000Z");
  const createdMs = Date.parse(task.createdAt);
  const startedMs = task.startedAt ? Date.parse(task.startedAt) : null;
  const completedMs = task.completedAt ? Date.parse(task.completedAt) : null;
  const dueMs = task.dueAt ? Date.parse(task.dueAt) : null;

  const endMs = completedMs ?? nowMs;
  const totalElapsedMinutes = Number.isFinite(createdMs)
    ? Math.max(0, Math.round((endMs - createdMs) / 60_000))
    : 0;

  let queueWaitMinutes = 0;
  let activeProcessingMinutes = 0;
  let waitingBlockedMinutes = 0;

  if (Number.isFinite(createdMs)) {
    if (task.status === "WAITING_DEPENDENCY" || task.status === "BLOCKED") {
      waitingBlockedMinutes = totalElapsedMinutes;
    } else if (startedMs && Number.isFinite(startedMs)) {
      queueWaitMinutes = Math.max(0, Math.round((startedMs - createdMs) / 60_000));
      activeProcessingMinutes = Math.max(0, Math.round((endMs - startedMs) / 60_000));
    } else {
      queueWaitMinutes = totalElapsedMinutes;
    }
  }

  const isClosed = task.status === "COMPLETED" || task.status === "CANCELLED";
  if (isClosed) {
    const overdueMinutes =
      dueMs && completedMs && completedMs > dueMs
        ? Math.round((completedMs - dueMs) / 60_000)
        : 0;
    return {
      queueWaitMinutes,
      activeProcessingMinutes,
      waitingBlockedMinutes,
      totalElapsedMinutes,
      overdueMinutes,
      slaState: "COMPLETED",
      slaLabelAr:
        overdueMinutes > 0
          ? `أُنجزت بتأخير ${formatDurationBidiSafe(overdueMinutes)}`
          : "مكتملة ضمن المهلة",
    };
  }

  if (!dueMs || !Number.isFinite(dueMs)) {
    return {
      queueWaitMinutes,
      activeProcessingMinutes,
      waitingBlockedMinutes,
      totalElapsedMinutes,
      overdueMinutes: 0,
      slaState: "NO_SLA",
      slaLabelAr: "دون مهلة مستهدفة محددة",
    };
  }

  const diffMin = Math.round((nowMs - dueMs) / 60_000);
  if (diffMin > 0) {
    return {
      queueWaitMinutes,
      activeProcessingMinutes,
      waitingBlockedMinutes,
      totalElapsedMinutes,
      overdueMinutes: diffMin,
      slaState: "OVERDUE",
      slaLabelAr: `متأخرة عن الموعد المستهدف (${formatDurationBidiSafe(diffMin)})`,
    };
  }

  const remainingMin = Math.abs(diffMin);
  if (remainingMin <= 360) {
    return {
      queueWaitMinutes,
      activeProcessingMinutes,
      waitingBlockedMinutes,
      totalElapsedMinutes,
      overdueMinutes: 0,
      slaState: "DUE_SOON",
      slaLabelAr: `تقترب من الموعد (متبقٍ ${formatDurationBidiSafe(remainingMin)})`,
    };
  }

  return {
    queueWaitMinutes,
    activeProcessingMinutes,
    waitingBlockedMinutes,
    totalElapsedMinutes,
    overdueMinutes: 0,
    slaState: "ON_TRACK",
    slaLabelAr: `ضمن المهلة (متبقٍ ${formatDurationBidiSafe(remainingMin)})`,
  };
}

// ============================================================================
// 2. TASK DEPENDENCY ENGINE + CYCLE DETECTION (Sections 18 & 44)
// ============================================================================

export function checkTaskDependencies(
  taskId: string,
  allTasks: Array<Pick<WorkflowTaskDto, "taskId" | "title" | "status">>,
  dependencies: WorkflowDependencyDto[]
): {
  canStartNow: boolean;
  predecessorDeps: WorkflowDependencyDto[];
  unmetDependencies: WorkflowDependencyDto[];
  unmetDependencyTitlesAr: string[];
} {
  const taskById = new Map(allTasks.map((t) => [t.taskId, t]));
  const predecessorDeps = dependencies.filter(
    (d) => d.successorTaskId === taskId
  );

  const unmetDependencies: WorkflowDependencyDto[] = [];
  const unmetDependencyTitlesAr: string[] = [];

  for (const dep of predecessorDeps) {
    if (!dep.isBlocking) continue;
    const pred = taskById.get(dep.predecessorTaskId);
    const predDone = pred ? pred.status === "COMPLETED" : dep.status === "SATISFIED";
    if (!predDone) {
      unmetDependencies.push(dep);
      unmetDependencyTitlesAr.push(
        pred ? `${pred.title} (${dep.conditionAr})` : dep.conditionAr
      );
    }
  }

  return {
    canStartNow: unmetDependencies.length === 0,
    predecessorDeps,
    unmetDependencies,
    unmetDependencyTitlesAr,
  };
}

export function detectDependencyCycles(
  dependencies: Array<{ predecessorTaskId: string; successorTaskId: string }>
): string[][] {
  const adj = new Map<string, string[]>();
  const nodes = new Set<string>();

  for (const dep of dependencies) {
    nodes.add(dep.predecessorTaskId);
    nodes.add(dep.successorTaskId);
    const list = adj.get(dep.predecessorTaskId) ?? [];
    list.push(dep.successorTaskId);
    adj.set(dep.predecessorTaskId, list);
  }

  const visited = new Set<string>();
  const inStack = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  function dfs(node: string) {
    visited.add(node);
    inStack.add(node);
    stack.push(node);

    const neighbors = adj.get(node) ?? [];
    for (const next of neighbors) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (inStack.has(next)) {
        const idx = stack.indexOf(next);
        if (idx >= 0) {
          cycles.push([...stack.slice(idx), next]);
        }
      }
    }

    stack.pop();
    inStack.delete(node);
  }

  for (const node of nodes) {
    if (!visited.has(node)) {
      dfs(node);
    }
  }

  return cycles;
}

// ============================================================================
// 3. ORDER, TASK, BLOCKER & NEXT ACTOR RESOLVERS (Section 39)
// ============================================================================

export function getWorkflowForOrder(
  instances: WorkflowInstanceDto[],
  orderCode: string
): WorkflowInstanceDto | null {
  const clean = orderCode.trim().toUpperCase();
  return (
    instances.find((i) => i.commercialOrderId.toUpperCase() === clean) ?? null
  );
}

export function getActiveTasks(tasks: WorkflowTaskDto[]): WorkflowTaskDto[] {
  return tasks.filter((t) => WORKFLOW_TASK_STATUS_META[t.status].isOpen);
}

export function getBlockingReasons(
  workflowInstanceId: string,
  blockers: WorkflowBlockerDto[],
  includeResolved = false
): WorkflowBlockerDto[] {
  return blockers.filter(
    (b) =>
      b.workflowInstanceId === workflowInstanceId &&
      (includeResolved || b.status !== "RESOLVED")
  );
}

export function getNextResponsibleActors(
  instanceId: string,
  tasks: WorkflowTaskDto[],
  blockers: WorkflowBlockerDto[]
): WorkflowInstanceDto["nextResponsibleActors"] {
  const openTasks = tasks.filter(
    (t) =>
      t.workflowInstanceId === instanceId &&
      WORKFLOW_TASK_STATUS_META[t.status].isOpen
  );
  const openBlockers = blockers.filter(
    (b) => b.workflowInstanceId === instanceId && b.status !== "RESOLVED"
  );

  const seen = new Set<string>();
  const results: WorkflowInstanceDto["nextResponsibleActors"] = [];

  // Prefer actionable tasks (READY, IN_PROGRESS, REASSIGNED, NEW) first, then blocked/waiting
  const sortedTasks = [...openTasks].sort((a, b) => {
    const score = (s: WorkflowTaskStatus) =>
      s === "IN_PROGRESS" || s === "READY" || s === "REASSIGNED" || s === "NEW"
        ? 0
        : s === "BLOCKED"
        ? 1
        : 2;
    return score(a.status) - score(b.status);
  });

  for (const t of sortedTasks) {
    const key = `${t.assignedRole}::${t.assignedUserName ?? ""}::${t.actionHref}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      role: t.assignedRole,
      roleLabelAr: WORKFLOW_ROLE_PERMISSIONS[t.assignedRole]?.titleAr ?? t.assignedRole,
      userName: t.assignedUserName,
      departmentCode: t.departmentCode,
      nextActionAr: t.title,
      targetHref: t.actionHref,
    });
  }

  for (const b of openBlockers) {
    const dept =
      WORKFLOW_ROLE_PERMISSIONS[b.responsibleRole]?.departmentCode ??
      "FACTORY_MANAGEMENT";
    const key = `${b.responsibleRole}::${b.responsibleUserName ?? ""}::${b.targetHref}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      role: b.responsibleRole,
      roleLabelAr:
        WORKFLOW_ROLE_PERMISSIONS[b.responsibleRole]?.titleAr ??
        b.responsibleRole,
      userName: b.responsibleUserName,
      departmentCode: dept,
      nextActionAr: b.proposedActionAr,
      targetHref: b.targetHref,
    });
  }

  return results;
}

export function getRelatedWorkflowEvents(
  events: WorkflowEventDto[],
  orderCode: string
): WorkflowEventDto[] {
  const clean = orderCode.trim().toUpperCase();
  return events
    .filter((e) => e.commercialOrderId.toUpperCase() === clean)
    .sort((a, b) => {
      const diff = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
      return diff !== 0 ? diff : b.sequenceNo - a.sequenceNo;
    });
}

// ============================================================================
// 4. STAGE PROGRESS & DELIVERY ELIGIBILITY DERIVATION (Sections 12, 29, 30, 40)
// ============================================================================

export function computeDeliveryEligibility(
  instance: Pick<
    WorkflowInstanceDto,
    "totalDoors" | "readyDoors" | "reworkDoors" | "financialSnapshot" | "overallStatus"
  >,
  openBlockers: WorkflowBlockerDto[]
): WorkflowInstanceDto["deliveryEligibility"] {
  const allDoorsReady =
    instance.totalDoors > 0 && instance.readyDoors >= instance.totalDoors;
  const qualityPassed = allDoorsReady && instance.reworkDoors === 0;
  // Strictly integer halalas; pendingPaidHalala NEVER reduces unpaidBalanceHalala!
  const paymentSatisfied =
    instance.financialSnapshot.unpaidBalanceHalala <= 0 &&
    instance.financialSnapshot.deliveryPaymentSatisfied;

  const deliveryBlockingCategories = new Set<WorkflowBlockerCategory>([
    "PAYMENT_HOLD",
    "MISSING_DOCUMENT",
    "QUALITY_FAILURE",
    "OPEN_REWORK",
    "UNRESOLVED_REVISION",
  ]);
  const openDeliveryBlockers = openBlockers.filter(
    (b) => b.status !== "RESOLVED" && deliveryBlockingCategories.has(b.category)
  );
  const noOpenDeliveryBlockers = openDeliveryBlockers.length === 0;

  const unmetReasonsAr: string[] = [];
  if (!allDoorsReady) {
    unmetReasonsAr.push(
      `لم تجهز جميع الأبواب بعد (${instance.readyDoors} من ${instance.totalDoors} باباً جاهزاً بعد الجودة).`
    );
  }
  if (instance.reworkDoors > 0) {
    unmetReasonsAr.push(
      `يوجد ${instance.reworkDoors} باب تحت إعادة العمل ويجب اجتيازه لفحص الجودة النهائي.`
    );
  }
  if (!paymentSatisfied) {
    const unpaidSar = formatHalalaToSar(instance.financialSnapshot.unpaidBalanceHalala);
    const pendingNote =
      instance.financialSnapshot.pendingPaidHalala > 0
        ? ` (توجد دفعة معلقة بقيمة ${formatHalalaToSar(instance.financialSnapshot.pendingPaidHalala)} ر.س لا تخفض الرصيد قبل التأكيد المالي)`
        : "";
    unmetReasonsAr.push(
      `يوجد رصيد غير مسدد بقيمة ${unpaidSar} ر.س يمنع إصدار إذن التسليم${pendingNote}.`
    );
  }
  if (!noOpenDeliveryBlockers && unmetReasonsAr.length === 0) {
    unmetReasonsAr.push(
      `يوجد مانع تسليم مفتوح: ${openDeliveryBlockers[0]!.titleAr}.`
    );
  }

  return {
    allDoorsReady,
    qualityPassed,
    paymentSatisfied,
    noOpenDeliveryBlockers,
    eligibleForDelivery:
      allDoorsReady && qualityPassed && paymentSatisfied && noOpenDeliveryBlockers,
    unmetReasonsAr,
  };
}

export function getStageProgress(
  instance: Pick<
    WorkflowInstanceDto,
    | "workflowInstanceId"
    | "overallStatus"
    | "currentMajorStage"
    | "totalDoors"
    | "readyDoors"
    | "inProductionDoors"
    | "inQualityDoors"
    | "reworkDoors"
    | "financialSnapshot"
  >,
  rawStages: WorkflowStageInstanceDto[],
  tasks: WorkflowTaskDto[],
  blockers: WorkflowBlockerDto[]
): WorkflowStageInstanceDto[] {
  const stageMap = new Map(rawStages.map((s) => [s.stageCode, s]));
  const openBlockers = blockers.filter((b) => b.status !== "RESOLVED");
  const openTasks = tasks.filter((t) => WORKFLOW_TASK_STATUS_META[t.status].isOpen);
  const currentIdx = WORKFLOW_STAGES_ORDER.indexOf(instance.currentMajorStage);

  return WORKFLOW_STAGES_ORDER.map((stageCode, idx) => {
    const base = stageMap.get(stageCode);
    let derivedStatus: WorkflowStageStatus = base?.status ?? "UPCOMING";

    if (instance.overallStatus === "CANCELLED" || instance.overallStatus === "REJECTED") {
      derivedStatus = idx <= currentIdx ? "STOPPED" : "NOT_APPLICABLE";
    } else if (instance.overallStatus === "DELIVERED") {
      derivedStatus = "COMPLETED";
    } else if (stageCode === "CREATION") {
      derivedStatus =
        instance.overallStatus === "DRAFT" ? "CURRENT" : "COMPLETED";
    } else if (stageCode === "REVIEW") {
      if (instance.overallStatus === "CORRECTION_REQUIRED") {
        derivedStatus = "STOPPED";
      } else if (
        instance.overallStatus === "SUBMITTED" ||
        instance.overallStatus === "IN_REVIEW"
      ) {
        const hasOverdue = openTasks.some(
          (t) =>
            (t.taskType === "ORDER_REVIEW" || t.taskType === "CORRECTION_FIX") &&
            t.isOverdue
        );
        derivedStatus = hasOverdue ? "DELAYED" : "CURRENT";
      } else if (idx < currentIdx) {
        derivedStatus = "COMPLETED";
      } else {
        derivedStatus = "UPCOMING";
      }
    } else if (stageCode === "APPROVAL") {
      if (instance.overallStatus === "AWAITING_APPROVAL") {
        const hasOverdue = openTasks.some(
          (t) => t.taskType === "APPROVAL_DECISION" && t.isOverdue
        );
        derivedStatus = hasOverdue ? "DELAYED" : "AWAITING_ACTION";
      } else if (idx < currentIdx || instance.overallStatus === "APPROVED") {
        derivedStatus = "COMPLETED";
      } else {
        derivedStatus = "UPCOMING";
      }
    } else if (stageCode === "PRODUCTION") {
      const allReady =
        instance.totalDoors > 0 && instance.readyDoors >= instance.totalDoors;
      if (allReady || instance.overallStatus === "READY_FOR_DELIVERY") {
        derivedStatus = "COMPLETED";
      } else if (
        instance.overallStatus === "APPROVED" ||
        instance.overallStatus === "IN_PRODUCTION" ||
        instance.overallStatus === "QUALITY_CHECK"
      ) {
        const hasOrderStop = openBlockers.some(
          (b) =>
            (b.category === "MATERIAL_SHORTAGE" || b.category === "WO_NOT_ELIGIBLE") &&
            (b.scope === "ORDER" || b.scope === "BATCH")
        );
        const hasOverdueProd = openTasks.some(
          (t) =>
            (t.departmentCode === "PRODUCTION_WO" ||
              t.departmentCode === "WAREHOUSE_MATERIALS") &&
            t.isOverdue
        );
        if (hasOrderStop && instance.inProductionDoors === 0 && instance.readyDoors === 0) {
          derivedStatus = "STOPPED";
        } else if (hasOverdueProd) {
          derivedStatus = "DELAYED";
        } else {
          derivedStatus = "CURRENT";
        }
      } else {
        derivedStatus = "UPCOMING";
      }
    } else if (stageCode === "QUALITY") {
      const allReady =
        instance.totalDoors > 0 && instance.readyDoors >= instance.totalDoors;
      if (allReady && instance.reworkDoors === 0) {
        derivedStatus = "COMPLETED";
      } else if (
        instance.inQualityDoors > 0 ||
        instance.reworkDoors > 0 ||
        instance.readyDoors > 0 ||
        instance.overallStatus === "QUALITY_CHECK"
      ) {
        // Parallel execution: Quality is active while Production is still running!
        derivedStatus = instance.reworkDoors > 0 ? "AWAITING_ACTION" : "CURRENT";
      } else {
        derivedStatus = "UPCOMING";
      }
    } else if (stageCode === "DELIVERY") {
      const allReady =
        instance.totalDoors > 0 && instance.readyDoors >= instance.totalDoors;
      const hasPayHold = openBlockers.some((b) => b.category === "PAYMENT_HOLD");
      if (allReady && hasPayHold) {
        derivedStatus = "STOPPED";
      } else if (allReady) {
        derivedStatus = "AWAITING_ACTION";
      } else {
        derivedStatus = "UPCOMING";
      }
    }

    return {
      stageInstanceId:
        base?.stageInstanceId ?? `STG-${instance.workflowInstanceId}-${stageCode}`,
      workflowInstanceId: instance.workflowInstanceId,
      stageCode,
      status: derivedStatus,
      responsibleRole: base?.responsibleRole ?? "factory_manager",
      substageSummaryAr: base?.substageSummaryAr ?? null,
      startedAt: base?.startedAt ?? null,
      completedAt:
        derivedStatus === "COMPLETED" ? base?.completedAt ?? null : null,
    };
  });
}

// ============================================================================
// 5. WORKFLOW TRANSITION VALIDATION ENGINE (Section 31 — Mandatory Rules)
// ============================================================================

export function validateWorkflowTransition(
  instance: WorkflowInstanceDto,
  requestedTarget:
    | "APPROVED"
    | "WO_RELEASED"
    | "WO_IN_PROGRESS"
    | "DOOR_READY"
    | "PAYMENT_CONFIRMED"
    | "DELIVERED",
  options?: {
    hasApprovalDecisionEvent?: boolean;
    targetDoorCode?: string;
    doorPassedQc?: boolean;
    hasFinanceConfirmationEvent?: boolean;
    hasPodSigned?: boolean;
    openBlockers?: WorkflowBlockerDto[];
  }
): WorkflowTransitionValidationResult {
  const orderCode = instance.commercialOrderId;
  const openBlockers = (options?.openBlockers ?? []).filter(
    (b) => b.status !== "RESOLVED"
  );

  // Rule 1: Draft/In-Review/Correction -> Approved WITHOUT authorized approval decision
  if (requestedTarget === "APPROVED") {
    const blockedStatuses: WorkflowOverallOrderStatus[] = [
      "DRAFT",
      "SUBMITTED",
      "CORRECTION_REQUIRED",
    ];
    if (
      blockedStatuses.includes(instance.overallStatus) ||
      !options?.hasApprovalDecisionEvent
    ) {
      return {
        allowed: false,
        orderCode,
        currentState: instance.overallStatus,
        requestedState: "APPROVED",
        reasonAr:
          "انتقال غير قانوني: لا يمكن تحويل الطلب إلى «معتمد» دون إتمام المراجعة وصدور قرار اعتماد مخول من مدير المصنع.",
        unmetConditionAr:
          instance.overallStatus === "CORRECTION_REQUIRED"
            ? "الطلب يحتاج تصحيحاً مفتوحاً؛ حفظ المسودة أو إرسال التصحيح يعيده للمراجعة فقط ولا يعتمده تلقائياً."
            : "لم يصدر حدث اعتماد رسمي من شاشة المراجعة والاعتماد (07-approval).",
        suggestedActionAr:
          instance.overallStatus === "CORRECTION_REQUIRED"
            ? "استكمال التصحيح وإعادة الإرسال من شاشة مراجعة الطلب (04)"
            : "فتح شاشة الاعتماد (07) لاتخاذ القرار المخول",
        targetScreenCode:
          instance.overallStatus === "CORRECTION_REQUIRED"
            ? "04-order-review"
            : "07-approval",
        targetHref: buildWorkflowTargetHref(
          instance.overallStatus === "CORRECTION_REQUIRED"
            ? "04-order-review"
            : "07-approval",
          orderCode
        ),
      };
    }
    return {
      allowed: true,
      orderCode,
      currentState: instance.overallStatus,
      requestedState: "APPROVED",
      reasonAr: "الطلب مستوفٍ لشروط الاعتماد ومرتبط بقرار اعتماد موثق.",
      unmetConditionAr: null,
      suggestedActionAr: "الانتقال إلى تخطيط أمر التشغيل (24-work-orders)",
      targetScreenCode: "24-work-orders",
      targetHref: buildWorkflowTargetHref("24-work-orders", orderCode),
    };
  }

  // Rule 2: Unapproved order -> Released Work Order
  if (requestedTarget === "WO_RELEASED") {
    const preApproved: WorkflowOverallOrderStatus[] = [
      "DRAFT",
      "SUBMITTED",
      "IN_REVIEW",
      "CORRECTION_REQUIRED",
      "AWAITING_APPROVAL",
      "REJECTED",
      "CANCELLED",
    ];
    if (preApproved.includes(instance.overallStatus)) {
      return {
        allowed: false,
        orderCode,
        currentState: instance.overallStatus,
        requestedState: "WO_RELEASED",
        reasonAr:
          "انتقال غير قانوني: لا يجوز إنشاء أو إطلاق أمر تشغيل لطلب لم يصدر له قرار اعتماد تجاري معتمد.",
        unmetConditionAr: "الطلب لم يجتز بوابة الاعتماد (07-approval) بعد.",
        suggestedActionAr: "استكمال المراجعة والاعتماد أولاً عبر الشاشة 07",
        targetScreenCode: "07-approval",
        targetHref: buildWorkflowTargetHref("07-approval", orderCode),
      };
    }

    const shortageBlocker = openBlockers.find(
      (b) => b.category === "MATERIAL_SHORTAGE"
    );
    if (
      shortageBlocker ||
      (instance.materialSnapshot &&
        instance.materialSnapshot.shortageQty > 0 &&
        !instance.materialSnapshot.incomingReceived)
    ) {
      const shortageText = instance.materialSnapshot
        ? `نقص ${instance.materialSnapshot.shortageQty} ${instance.materialSnapshot.unitAr} من ${instance.materialSnapshot.materialNameAr} (المتاح ${instance.materialSnapshot.availableQty} من أصل ${instance.materialSnapshot.requiredQty} — التوريد القادم غير مستلم بعد).`
        : shortageBlocker?.reasonAr ?? "نقص مواد يمنع الإطلاق الكامل.";
      return {
        allowed: false,
        orderCode,
        currentState: instance.overallStatus,
        requestedState: "WO_RELEASED",
        reasonAr:
          "أمر التشغيل غير مؤهل للإطلاق الكامل بسبب مانع نقص المواد المفتوح.",
        unmetConditionAr: shortageText,
        suggestedActionAr:
          "مراجعة المخزون (14) لتوثيق استلام المواد أو تقييم إطلاق دفعة جزئية مؤهلة عبر الشاشة 24",
        targetScreenCode: "14-inventory",
        targetHref: buildWorkflowTargetHref("14-inventory", orderCode),
      };
    }

    return {
      allowed: true,
      orderCode,
      currentState: instance.overallStatus,
      requestedState: "WO_RELEASED",
      reasonAr: "الطلب معتمد والمواد متوفرة ومؤهل لإطلاق أمر التشغيل.",
      unmetConditionAr: null,
      suggestedActionAr: "فتح أوامر التشغيل (24) لإتمام الإطلاق",
      targetScreenCode: "24-work-orders",
      targetHref: buildWorkflowTargetHref("24-work-orders", orderCode),
    };
  }

  // Rule 3: Ineligible WO -> In Progress
  if (requestedTarget === "WO_IN_PROGRESS") {
    if (
      instance.workOrderIds.length === 0 ||
      instance.overallStatus === "APPROVED"
    ) {
      return {
        allowed: false,
        orderCode,
        currentState: instance.overallStatus,
        requestedState: "WO_IN_PROGRESS",
        reasonAr:
          "لا يمكن اعتبار أمر التشغيل «قيد التنفيذ» قبل إطلاقه رسمياً ومسح أول عملية فعلية في شاشة المحطة (11-station).",
        unmetConditionAr:
          instance.workOrderIds.length === 0
            ? "لم يُنشأ أمر تشغيل معتمد لهذا الطلب بعد."
            : "أمر التشغيل لم يُطلق أو لم تبدأ أي وحدة بالتشغيل الفعلي بعد.",
        suggestedActionAr: "فتح أوامر التشغيل (24) للتحقق من الإطلاق",
        targetScreenCode: "24-work-orders",
        targetHref: buildWorkflowTargetHref("24-work-orders", orderCode),
      };
    }
    return {
      allowed: true,
      orderCode,
      currentState: instance.overallStatus,
      requestedState: "WO_IN_PROGRESS",
      reasonAr: "أمر التشغيل مُطلق وتوجد وحدات مؤهلة للتنفيذ في المحطات.",
      unmetConditionAr: null,
      suggestedActionAr: "متابعة لوحة الإنتاج (10)",
      targetScreenCode: "10-production-board",
      targetHref: buildWorkflowTargetHref("10-production-board", orderCode),
    };
  }

  // Rule 4: Door that did not pass QC -> Ready
  if (requestedTarget === "DOOR_READY") {
    const door = options?.targetDoorCode
      ? instance.doorBreakdown.find((d) => d.doorCode === options.targetDoorCode)
      : instance.doorBreakdown.find((d) => !d.isReady);

    const passed = options?.doorPassedQc ?? door?.isReady ?? false;
    if (!passed) {
      return {
        allowed: false,
        orderCode,
        currentState: door ? `${door.doorCode}: ${door.operationalState}` : instance.overallStatus,
        requestedState: "READY",
        reasonAr:
          "انتقال غير قانوني: لا يُحتسب الباب «جاهزاً» بمجرد انتهاء التغليف أو فتح خطة إعادة العمل قبل اجتياز بوابة الجودة النهائية (PASSED).",
        unmetConditionAr: door?.isRework
          ? `الباب ${door.doorCode} تحت إعادة العمل ويجب استكمال خطة المعالجة واجتياز فحص الجودة اللاحق.`
          : `الباب ${door?.doorCode ?? "المحدد"} لم يجتز بوابة الجودة المستقلة (12-quality) بعد.`,
        suggestedActionAr: "فتح شاشة الجودة وإعادة العمل (12) لإتمام الفحص الموثق",
        targetScreenCode: "12-quality",
        targetHref: buildWorkflowTargetHref("12-quality", orderCode, {
          doorId: door?.doorCode ?? "",
        }),
      };
    }

    return {
      allowed: true,
      orderCode,
      currentState: door?.operationalState ?? "IN_QC",
      requestedState: "READY",
      reasonAr: "الباب اجتاز بوابة الجودة النهائية ومؤهل لحالة «جاهز».",
      unmetConditionAr: null,
      suggestedActionAr: "عرض لوحة الإنتاج (10)",
      targetScreenCode: "10-production-board",
      targetHref: buildWorkflowTargetHref("10-production-board", orderCode),
    };
  }

  // Rule 5: Pending payment -> Confirmed paid WITHOUT finance confirmation
  if (requestedTarget === "PAYMENT_CONFIRMED") {
    if (!options?.hasFinanceConfirmationEvent) {
      return {
        allowed: false,
        orderCode,
        currentState: `PENDING (${formatHalalaToSar(instance.financialSnapshot.pendingPaidHalala)} ر.س)`,
        requestedState: "CONFIRMED_PAID",
        reasonAr:
          "انتقال غير قانوني: الدفعة المعلقة لا تخفض الرصيد غير المسدد ولا تُعد سداداً مؤكداً قبل تأكيدها المالي الموثق.",
        unmetConditionAr:
          "لم يصدر تأكيد تحصيل مخول من مسؤول المالية عبر شاشة المدفوعات (15-payments).",
        suggestedActionAr: "فتح شاشة المدفوعات والتحصيلات (15) لتأكيد الإيصال",
        targetScreenCode: "15-payments",
        targetHref: buildWorkflowTargetHref("15-payments", orderCode),
      };
    }
    return {
      allowed: true,
      orderCode,
      currentState: "PENDING_CONFIRMATION",
      requestedState: "CONFIRMED_PAID",
      reasonAr: "التحصيل مدعوم بحدث تأكيد مالي مخول.",
      unmetConditionAr: null,
      suggestedActionAr: "مراجعة أهلية التسليم (16)",
      targetScreenCode: "16-delivery",
      targetHref: buildWorkflowTargetHref("16-delivery", orderCode),
    };
  }

  // Rule 6: Ineligible order -> Delivered
  const eligibility = computeDeliveryEligibility(instance, openBlockers);
  if (!eligibility.eligibleForDelivery || !options?.hasPodSigned) {
    const primaryReason = !eligibility.allDoorsReady
      ? `الطلب لم تكتمل جاهزيته الإنتاجية بعد (${instance.readyDoors}/${instance.totalDoors} باباً جاهزاً).`
      : !eligibility.paymentSatisfied
      ? `يوجد رصيد غير مسدد بقيمة ${formatHalalaToSar(instance.financialSnapshot.unpaidBalanceHalala)} ر.س يمنع التسليم (الإنتاج مكتمل لكن السداد غير مستوفٍ).`
      : !eligibility.noOpenDeliveryBlockers
      ? eligibility.unmetReasonsAr[0] ?? "يوجد مانع تسليم مفتوح."
      : "لم يُسجل إصدار إذن التسليم وتوقيع الاستلام الميداني (POD) في شاشة التسليم (16-delivery).";

    const targetScreen = !eligibility.allDoorsReady
      ? "10-production-board"
      : !eligibility.paymentSatisfied
      ? "15-payments"
      : "16-delivery";

    return {
      allowed: false,
      orderCode,
      currentState: instance.overallStatus,
      requestedState: "DELIVERED",
      reasonAr:
        "انتقال غير قانوني: لا يجوز تحويل الطلب إلى «تم التسليم» قبل استيفاء الجاهزية الكاملة والسداد المؤكد وتوثيق التسليم الفعلي.",
      unmetConditionAr: primaryReason,
      suggestedActionAr:
        targetScreen === "15-payments"
          ? "فتح شاشة المدفوعات (15) لتأكيد السداد المتبقي"
          : targetScreen === "10-production-board"
          ? "استكمال تصنيع وجودة الأبواب المتبقية"
          : "إصدار إذن التسليم وتوثيق التسليم الميداني (16-delivery)",
      targetScreenCode: targetScreen,
      targetHref: buildWorkflowTargetHref(targetScreen, orderCode),
    };
  }

  return {
    allowed: true,
    orderCode,
    currentState: instance.overallStatus,
    requestedState: "DELIVERED",
    reasonAr: "الطلب مستوفٍ للجاهزية 100% والسداد الكامل ومستند التسليم الميداني.",
    unmetConditionAr: null,
    suggestedActionAr: "توثيق التسليم في شاشة التسليم (16)",
    targetScreenCode: "16-delivery",
    targetHref: buildWorkflowTargetHref("16-delivery", orderCode),
  };
}

// ============================================================================
// 6. TASK REASSIGNMENT VALIDATION (Section 16 — Scenario 15 & 16)
// ============================================================================

export function validateTaskAssignment(
  task: Pick<
    WorkflowTaskDto,
    "taskId" | "title" | "taskType" | "requiredPermission" | "requiredStationCode" | "status"
  >,
  targetUser: WorkflowActorDirectoryItem | null,
  actingRole: WorkflowRoleKey
): { valid: boolean; errorAr?: string; code?: string } {
  const actingPerms = WORKFLOW_ROLE_PERMISSIONS[actingRole];
  if (!actingPerms?.canReassignTasks) {
    return {
      valid: false,
      code: "FORBIDDEN_REASSIGN",
      errorAr: `الدور «${actingPerms?.titleAr ?? actingRole}» لا يملك صلاحية إعادة إسناد المهام.`,
    };
  }

  if (task.status === "COMPLETED" || task.status === "CANCELLED") {
    return {
      valid: false,
      code: "TASK_CLOSED",
      errorAr:
        "لا يمكن إعادة إسناد مهمة مكتملة أو ملغاة، ولا يجوز تعديل هوية منفذ إجراء تاريخي.",
    };
  }

  if (!targetUser) {
    return {
      valid: false,
      code: "USER_NOT_FOUND",
      errorAr: "المستخدم المستهدف غير موجود في دليل المستخدمين المعتمد.",
    };
  }

  if (targetUser.status !== "active") {
    return {
      valid: false,
      code: "USER_INACTIVE",
      errorAr: `لا يجوز إسناد المهمة إلى «${targetUser.fullName}» لأن حالة الحساب هي (${targetUser.status === "disabled" ? "معطل" : "بانتظار التفعيل"}).`,
    };
  }

  if (
    targetUser.roleId === "distributor" ||
    targetUser.roleId === "customer"
  ) {
    return {
      valid: false,
      code: "EXTERNAL_USER_FORBIDDEN",
      errorAr: "لا يجوز إسناد مهام سير العمل الداخلية لمستخدم خارجي (عميل أو موزع).",
    };
  }

  const granted = new Set([
    ...(ROLE_PERMISSION_GRANTS[targetUser.roleId] ?? []),
    ...targetUser.permissions,
  ]);

  if (!granted.has(task.requiredPermission)) {
    return {
      valid: false,
      code: "INSUFFICIENT_TARGET_PERMISSION",
      errorAr: `ممنوع الإسناد: المستخدم «${targetUser.fullName}» (${targetUser.roleNameAr}) لا يملك الصلاحية المطلوبة (${task.requiredPermission}) لتنفيذ «${task.title}». إعادة الإسناد لا تمنح صلاحية أمنية جديدة تلقائياً.`,
    };
  }

  if (
    task.requiredStationCode &&
    targetUser.roleId === "station_worker" &&
    targetUser.assignedStationCode !== task.requiredStationCode
  ) {
    return {
      valid: false,
      code: "STATION_MISMATCH",
      errorAr: `لا يجوز إسناد مهمة محطة (${task.requiredStationCode}) إلى عامل غير مؤهل لهذه المحطة.`,
    };
  }

  return { valid: true };
}

// ============================================================================
// 7. CENTRAL METRICS & ANALYTICS ENGINE (Sections 7, 41, 42 — Zero Hardcoding!)
// ============================================================================

export function calculateWorkflowMetrics(
  instances: WorkflowInstanceDto[],
  tasks: WorkflowTaskDto[],
  blockers: WorkflowBlockerDto[],
  events: WorkflowEventDto[],
  referenceIso: string
): WorkflowMetricsDto {
  const activeInstances = instances.filter(
    (i) =>
      i.overallStatus !== "DELIVERED" &&
      i.overallStatus !== "CANCELLED" &&
      i.overallStatus !== "REJECTED"
  );

  const openTasks = tasks.filter((t) => WORKFLOW_TASK_STATUS_META[t.status].isOpen);
  const overdueTasks = openTasks.filter((t) => t.isOverdue);
  const openBlockers = blockers.filter((b) => b.status !== "RESOLVED");

  const interventionNeededOrders = activeInstances.filter(
    (i) => i.needsIntervention
  ).length;
  const smoothFlowOrders = Math.max(
    0,
    activeInstances.length - interventionNeededOrders
  );

  const pendingApprovalsCount = openTasks.filter(
    (t) =>
      t.taskType === "APPROVAL_DECISION" || t.taskType === "REVISION_REVIEW"
  ).length;

  const awaitingProductionReleaseCount = activeInstances.filter(
    (i) =>
      i.overallStatus === "APPROVED" ||
      openTasks.some(
        (t) =>
          t.workflowInstanceId === i.workflowInstanceId &&
          (t.taskType === "WORK_ORDER_PLAN" || t.taskType === "WORK_ORDER_RELEASE")
      )
  ).length;

  const materialShortageStoppedCount = new Set(
    openBlockers
      .filter((b) => b.category === "MATERIAL_SHORTAGE")
      .map((b) => b.workflowInstanceId)
  ).size;

  const qualityOrReworkPendingCount = new Set([
    ...activeInstances
      .filter((i) => i.reworkDoors > 0 || i.inQualityDoors > 0)
      .map((i) => i.workflowInstanceId),
    ...openBlockers
      .filter(
        (b) => b.category === "QUALITY_FAILURE" || b.category === "OPEN_REWORK"
      )
      .map((b) => b.workflowInstanceId),
  ]).size;

  const readyAwaitingDeliveryTermsCount = activeInstances.filter(
    (i) =>
      i.totalDoors > 0 &&
      i.readyDoors >= i.totalDoors &&
      !i.deliveryEligibility.eligibleForDelivery
  ).length;

  // SLA Analytics (Section 41) — computed honestly only when data exists
  const approvalTasks = tasks.filter((t) => t.taskType === "APPROVAL_DECISION");
  const avgApprovalWaitHours =
    approvalTasks.length > 0
      ? Number(
          (
            approvalTasks.reduce(
              (acc, t) => acc + t.aging.totalElapsedMinutes / 60,
              0
            ) / approvalTasks.length
          ).toFixed(1)
        )
      : null;

  const completedTasks = tasks.filter(
    (t) => t.status === "COMPLETED" && t.completedAt
  );
  const avgCompletedTaskHours =
    completedTasks.length > 0
      ? Number(
          (
            completedTasks.reduce(
              (acc, t) => acc + t.aging.totalElapsedMinutes / 60,
              0
            ) / completedTasks.length
          ).toFixed(1)
        )
      : null;

  // Stage transition durations from completed stage instances
  const stageDurationsHours: number[] = [];
  for (const inst of instances) {
    for (const st of inst.stages) {
      if (st.startedAt && st.completedAt) {
        const hrs =
          (Date.parse(st.completedAt) - Date.parse(st.startedAt)) / 3_600_000;
        if (Number.isFinite(hrs) && hrs >= 0) {
          stageDurationsHours.push(hrs);
        }
      }
    }
  }
  const avgStageTransitionHours =
    stageDurationsHours.length > 0
      ? Number(
          (
            stageDurationsHours.reduce((a, b) => a + b, 0) /
            stageDurationsHours.length
          ).toFixed(1)
        )
      : null;

  const reassignedTasksCount = events.filter(
    (e) => e.eventType === "TASK_REASSIGNED"
  ).length;
  const escalationsCount = events.filter(
    (e) => e.eventType === "TASK_ESCALATED" || e.eventType === "TASK_FOLLOWUP"
  ).length;

  // Blockers by category (Section 42)
  const categoryCountMap = new Map<WorkflowBlockerCategory, number>();
  for (const b of openBlockers) {
    categoryCountMap.set(b.category, (categoryCountMap.get(b.category) ?? 0) + 1);
  }
  const blockersByCategory = Array.from(categoryCountMap.entries())
    .map(([category, count]) => ({
      category,
      labelAr: WORKFLOW_BLOCKER_CATEGORY_META[category].labelAr,
      count,
      accentHex: WORKFLOW_BLOCKER_CATEGORY_META[category].accentHex,
    }))
    .sort((a, b) => b.count - a.count);

  // Open tasks by department (Section 42)
  const openTasksByDepartment = WORKFLOW_DEPARTMENTS_ORDER.map(
    (departmentCode) => {
      const deptTasks = openTasks.filter(
        (t) => t.departmentCode === departmentCode
      );
      const deptOverdue = deptTasks.filter((t) => t.isOverdue).length;
      const avgAgeHours =
        deptTasks.length > 0
          ? Number(
              (
                deptTasks.reduce(
                  (acc, t) =>
                    acc + calculateTaskAging(t, referenceIso).totalElapsedMinutes / 60,
                  0
                ) / deptTasks.length
              ).toFixed(1)
            )
          : 0;
      return {
        departmentCode,
        labelAr: WORKFLOW_DEPARTMENT_META[departmentCode].labelAr,
        openCount: deptTasks.length,
        overdueCount: deptOverdue,
        avgAgeHours,
      };
    }
  );

  const sortedDepts = [...openTasksByDepartment].sort(
    (a, b) => b.openCount - a.openCount
  );
  const topPendingDepartment =
    sortedDepts[0] && sortedDepts[0].openCount > 0
      ? {
          departmentCode: sortedDepts[0].departmentCode,
          labelAr: sortedDepts[0].labelAr,
          openCount: sortedDepts[0].openCount,
        }
      : null;

  // Stage order counts across all non-cancelled instances
  const stageOrderCounts: Record<WorkflowMajorStageCode, number> = {
    CREATION: 0,
    REVIEW: 0,
    APPROVAL: 0,
    PRODUCTION: 0,
    QUALITY: 0,
    DELIVERY: 0,
  };
  for (const inst of instances) {
    if (inst.overallStatus !== "CANCELLED" && inst.overallStatus !== "REJECTED") {
      stageOrderCounts[inst.currentMajorStage] += 1;
    }
  }

  return {
    activeWorkflowOrders: activeInstances.length,
    smoothFlowOrders,
    interventionNeededOrders,
    openTasksCount: openTasks.length,
    overdueTasksCount: overdueTasks.length,
    pendingApprovalsCount,
    awaitingProductionReleaseCount,
    materialShortageStoppedCount,
    qualityOrReworkPendingCount,
    readyAwaitingDeliveryTermsCount,
    avgApprovalWaitHours,
    avgCompletedTaskHours,
    avgStageTransitionHours,
    reassignedTasksCount,
    escalationsCount,
    topPendingDepartment,
    blockersByCategory,
    openTasksByDepartment,
    stageOrderCounts,
  };
}

// ============================================================================
// 8. SERVER-SIDE RBAC PROJECTION (Section 35 & Rule 3.5 — Never UI-Only!)
// ============================================================================

export function applyRoleWorkflowProjection(
  workspace: WorkflowWorkspaceResponse,
  role: WorkflowRoleKey
): WorkflowWorkspaceResponse {
  const perms = WORKFLOW_ROLE_PERMISSIONS[role];
  if (!perms.canViewControlCenter) {
    // Strip ALL internal factory data for distributor, customer, and station_worker!
    return {
      ...workspace,
      role,
      actingPermissions: perms,
      instances: [],
      tasks: [],
      dependencies: [],
      blockers: [],
      events: [],
      actors: [],
      internalNotifications: [],
      metrics: calculateWorkflowMetrics([], [], [], [], workspace.generatedAt),
    };
  }

  if (perms.canViewAllOrders) {
    return {
      ...workspace,
      role,
      actingPermissions: perms,
    };
  }

  const allowedDepts = new Set<WorkflowDepartmentCode>(perms.allowedDepartments);

  let visibleInstances = workspace.instances;
  if (role === "production_manager") {
    const prodStages = new Set<WorkflowMajorStageCode>([
      "APPROVAL",
      "PRODUCTION",
      "QUALITY",
      "DELIVERY",
    ]);
    visibleInstances = workspace.instances.filter(
      (i) =>
        prodStages.has(i.currentMajorStage) &&
        i.overallStatus !== "AWAITING_APPROVAL"
    );
  } else {
    const relevantInstanceIds = new Set<string>([
      ...workspace.tasks
        .filter((t) => allowedDepts.has(t.departmentCode))
        .map((t) => t.workflowInstanceId),
      ...workspace.blockers
        .filter((b) => {
          const dept = WORKFLOW_ROLE_PERMISSIONS[b.responsibleRole]?.departmentCode;
          return dept ? allowedDepts.has(dept) : false;
        })
        .map((b) => b.workflowInstanceId),
    ]);
    visibleInstances = workspace.instances.filter((i) =>
      relevantInstanceIds.has(i.workflowInstanceId)
    );
  }

  const visibleInstanceIds = new Set(
    visibleInstances.map((i) => i.workflowInstanceId)
  );

  const visibleTasks = workspace.tasks.filter(
    (t) =>
      visibleInstanceIds.has(t.workflowInstanceId) &&
      (role === "production_manager" || allowedDepts.has(t.departmentCode))
  );
  const visibleTaskIds = new Set(visibleTasks.map((t) => t.taskId));

  const visibleDependencies = workspace.dependencies.filter(
    (d) =>
      visibleInstanceIds.has(d.workflowInstanceId) &&
      (visibleTaskIds.has(d.predecessorTaskId) ||
        visibleTaskIds.has(d.successorTaskId))
  );

  const visibleBlockers = workspace.blockers.filter((b) => {
    if (!visibleInstanceIds.has(b.workflowInstanceId)) return false;
    if (role === "production_manager") return true;
    const dept = WORKFLOW_ROLE_PERMISSIONS[b.responsibleRole]?.departmentCode;
    return dept ? allowedDepts.has(dept) : false;
  });

  const visibleEvents = workspace.events.filter((e) =>
    visibleInstanceIds.has(e.workflowInstanceId)
  );

  const visibleMetrics = calculateWorkflowMetrics(
    visibleInstances,
    visibleTasks,
    visibleBlockers,
    visibleEvents,
    workspace.generatedAt
  );

  return {
    ...workspace,
    role,
    actingPermissions: perms,
    instances: visibleInstances,
    tasks: visibleTasks,
    dependencies: visibleDependencies,
    blockers: visibleBlockers,
    events: visibleEvents,
    metrics: visibleMetrics,
  };
}

// ============================================================================
// 9. JSON EXPORT & VALIDATED NON-DUPLICATING IMPORT (Section 44 — Scenario 28)
// ============================================================================

export interface WorkflowExportBundle {
  schemaVersion: string;
  exportedAt: string;
  workflowDefinitions: WorkflowWorkspaceResponse["definitions"];
  workflowInstances: WorkflowInstanceDto[];
  stageInstances: WorkflowStageInstanceDto[];
  tasks: WorkflowTaskDto[];
  dependencies: WorkflowDependencyDto[];
  blockers: WorkflowBlockerDto[];
  events: WorkflowEventDto[];
  demoOrderReferences: string[];
}

export function buildWorkflowExportPayload(
  workspace: WorkflowWorkspaceResponse
): WorkflowExportBundle {
  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    exportedAt: workspace.generatedAt,
    workflowDefinitions: workspace.definitions,
    workflowInstances: workspace.instances,
    stageInstances: workspace.instances.flatMap((i) => i.stages),
    tasks: workspace.tasks,
    dependencies: workspace.dependencies,
    blockers: workspace.blockers,
    events: workspace.events,
    demoOrderReferences: workspace.instances.map((i) => i.commercialOrderId),
  };
}

const VALID_TASK_STATUSES = new Set<string>(Object.keys(WORKFLOW_TASK_STATUS_META));
const VALID_ROLES = new Set<string>(Object.keys(WORKFLOW_ROLE_PERMISSIONS));
const VALID_STAGES = new Set<string>(WORKFLOW_STAGES_ORDER);

export function validateWorkflowImportJson(
  rawJson: string,
  existing: {
    instanceIds: Set<string>;
    orderCodes: Set<string>;
    taskIds: Set<string>;
    dependencyIds: Set<string>;
    blockerIds: Set<string>;
    eventIds: Set<string>;
  }
): {
  report: WorkflowImportValidationReport;
  parsed: {
    instances: WorkflowInstanceDto[];
    tasks: WorkflowTaskDto[];
    dependencies: WorkflowDependencyDto[];
    blockers: WorkflowBlockerDto[];
    events: WorkflowEventDto[];
  } | null;
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const conflicts: string[] = [];

  let data: unknown;
  try {
    data = JSON.parse(rawJson);
  } catch {
    return {
      report: {
        valid: false,
        schemaVersion: null,
        importedInstances: 0,
        importedTasks: 0,
        importedDependencies: 0,
        importedBlockers: 0,
        importedEvents: 0,
        skippedDuplicates: 0,
        conflicts: [],
        errors: ["صيغة ملف JSON غير صالحة ولا يمكن تحليلها."],
        warnings: [],
      },
      parsed: null,
    };
  }

  if (!data || typeof data !== "object") {
    return {
      report: {
        valid: false,
        schemaVersion: null,
        importedInstances: 0,
        importedTasks: 0,
        importedDependencies: 0,
        importedBlockers: 0,
        importedEvents: 0,
        skippedDuplicates: 0,
        conflicts: [],
        errors: ["يجب أن يحتوي ملف الاستيراد على كائن JSON جذري صالح."],
        warnings: [],
      },
      parsed: null,
    };
  }

  const obj = data as Record<string, unknown>;
  const schemaVersion =
    typeof obj.schemaVersion === "string" ? obj.schemaVersion : null;
  if (!schemaVersion || !schemaVersion.startsWith("25.")) {
    errors.push(
      `إصدار المخطط غير مدعوم أو مفقود (${schemaVersion ?? "غير محدد"}) — المتوقع 25.x.`
    );
  }

  const rawInstances = Array.isArray(obj.workflowInstances)
    ? (obj.workflowInstances as WorkflowInstanceDto[])
    : [];
  const rawTasks = Array.isArray(obj.tasks)
    ? (obj.tasks as WorkflowTaskDto[])
    : [];
  const rawDeps = Array.isArray(obj.dependencies)
    ? (obj.dependencies as WorkflowDependencyDto[])
    : [];
  const rawBlockers = Array.isArray(obj.blockers)
    ? (obj.blockers as WorkflowBlockerDto[])
    : [];
  const rawEvents = Array.isArray(obj.events)
    ? (obj.events as WorkflowEventDto[])
    : [];

  let skippedDuplicates = 0;

  // Validate instances
  const seenInstIds = new Set<string>();
  const validInstances: WorkflowInstanceDto[] = [];
  const allKnownInstanceIds = new Set<string>(existing.instanceIds);

  for (const inst of rawInstances) {
    if (!inst?.workflowInstanceId || !inst?.commercialOrderId) {
      errors.push("يوجد مثيل سير عمل يفتقد workflowInstanceId أو commercialOrderId.");
      continue;
    }
    if (seenInstIds.has(inst.workflowInstanceId)) {
      conflicts.push(`تكرار داخل الملف لمثيل سير العمل ${inst.workflowInstanceId}.`);
      continue;
    }
    seenInstIds.add(inst.workflowInstanceId);

    if (!VALID_STAGES.has(inst.currentMajorStage)) {
      errors.push(
        `مرحلة رئيسية غير صالحة (${inst.currentMajorStage}) في الطلب ${inst.commercialOrderId}.`
      );
      continue;
    }

    if (inst.startedAt && Number.isNaN(Date.parse(inst.startedAt))) {
      errors.push(`تاريخ بدء غير صالح في الطلب ${inst.commercialOrderId}.`);
      continue;
    }

    // Check impossible state: DELIVERED with unpaid balance > 0 or readyDoors < totalDoors
    if (
      inst.overallStatus === "DELIVERED" &&
      ((inst.totalDoors > 0 && inst.readyDoors < inst.totalDoors) ||
        (inst.financialSnapshot && inst.financialSnapshot.unpaidBalanceHalala > 0))
    ) {
      errors.push(
        `انتقال غير منطقي في الطلب ${inst.commercialOrderId}: لا يمكن أن يكون «تم التسليم» مع وجود أبواب غير جاهزة أو رصيد غير مسدد.`
      );
      continue;
    }

    allKnownInstanceIds.add(inst.workflowInstanceId);

    if (
      existing.instanceIds.has(inst.workflowInstanceId) ||
      existing.orderCodes.has(inst.commercialOrderId)
    ) {
      skippedDuplicates += 1;
      warnings.push(
        `تم تخطي مثيل الطلب ${inst.commercialOrderId} لوجوده مسبقاً دون الكتابة فوق السجل الأصلي.`
      );
      continue;
    }
    validInstances.push(inst);
  }

  // Validate tasks
  const seenTaskIds = new Set<string>();
  const validTasks: WorkflowTaskDto[] = [];
  const allKnownTaskIds = new Set<string>(existing.taskIds);

  for (const t of rawTasks) {
    if (!t?.taskId || !t?.workflowInstanceId) {
      errors.push("توجد مهمة تفتقد taskId أو workflowInstanceId.");
      continue;
    }
    if (seenTaskIds.has(t.taskId)) {
      conflicts.push(`تكرار داخل الملف لمعرف المهمة ${t.taskId}.`);
      continue;
    }
    seenTaskIds.add(t.taskId);

    if (!allKnownInstanceIds.has(t.workflowInstanceId)) {
      errors.push(
        `المهمة ${t.taskId} مرتبطة بمثيل سير عمل غير موجود (${t.workflowInstanceId}).`
      );
      continue;
    }
    if (!VALID_TASK_STATUSES.has(t.status)) {
      errors.push(`حالة مهمة غير صالحة (${t.status}) في المهمة ${t.taskId}.`);
      continue;
    }
    if (!VALID_ROLES.has(t.assignedRole)) {
      errors.push(`دور غير صالح (${t.assignedRole}) في المهمة ${t.taskId}.`);
      continue;
    }
    if (t.createdAt && Number.isNaN(Date.parse(t.createdAt))) {
      errors.push(`تاريخ إنشاء غير صالح في المهمة ${t.taskId}.`);
      continue;
    }

    allKnownTaskIds.add(t.taskId);
    if (existing.taskIds.has(t.taskId)) {
      skippedDuplicates += 1;
      continue;
    }
    validTasks.push(t);
  }

  // Validate dependencies + cycle detection
  const validDeps: WorkflowDependencyDto[] = [];
  const seenDepIds = new Set<string>();
  for (const d of rawDeps) {
    if (!d?.dependencyId || !d?.predecessorTaskId || !d?.successorTaskId) {
      errors.push("يوجد اعتماد مهمة يفتقد المعرفات الأساسية.");
      continue;
    }
    if (d.predecessorTaskId === d.successorTaskId) {
      errors.push(`اعتماد ذاتي دائري ممنوع على المهمة ${d.predecessorTaskId}.`);
      continue;
    }
    if (seenDepIds.has(d.dependencyId)) {
      conflicts.push(`تكرار داخل الملف لمعرف الاعتماد ${d.dependencyId}.`);
      continue;
    }
    seenDepIds.add(d.dependencyId);
    if (
      !allKnownTaskIds.has(d.predecessorTaskId) ||
      !allKnownTaskIds.has(d.successorTaskId)
    ) {
      errors.push(
        `الاعتماد ${d.dependencyId} يشير إلى مهمة غير موجودة (${d.predecessorTaskId} -> ${d.successorTaskId}).`
      );
      continue;
    }
    if (existing.dependencyIds.has(d.dependencyId)) {
      skippedDuplicates += 1;
      continue;
    }
    validDeps.push(d);
  }

  const cycles = detectDependencyCycles(rawDeps);
  if (cycles.length > 0) {
    for (const cycle of cycles) {
      errors.push(`تبعية دائرية غير مسموحة بين المهام: ${cycle.join(" → ")}.`);
    }
  }

  // Validate blockers
  const validBlockers: WorkflowBlockerDto[] = [];
  const seenBlockerIds = new Set<string>();
  for (const b of rawBlockers) {
    if (!b?.blockerId || !b?.workflowInstanceId) {
      errors.push("يوجد مانع يفتقد blockerId أو workflowInstanceId.");
      continue;
    }
    if (seenBlockerIds.has(b.blockerId)) {
      conflicts.push(`تكرار داخل الملف لمعرف المانع ${b.blockerId}.`);
      continue;
    }
    seenBlockerIds.add(b.blockerId);
    if (!allKnownInstanceIds.has(b.workflowInstanceId)) {
      errors.push(`المانع ${b.blockerId} مرتبط بمثيل سير عمل غير موجود.`);
      continue;
    }
    if (existing.blockerIds.has(b.blockerId)) {
      skippedDuplicates += 1;
      continue;
    }
    validBlockers.push(b);
  }

  // Validate events (strict dedupe, never duplicate or overwrite history!)
  const validEvents: WorkflowEventDto[] = [];
  const seenEventIds = new Set<string>();
  for (const ev of rawEvents) {
    if (!ev?.eventId || !ev?.workflowInstanceId) {
      errors.push("يوجد حدث سير عمل يفتقد eventId أو workflowInstanceId.");
      continue;
    }
    if (seenEventIds.has(ev.eventId)) {
      conflicts.push(`تكرار داخل الملف لمعرف الحدث ${ev.eventId}.`);
      continue;
    }
    seenEventIds.add(ev.eventId);
    if (!allKnownInstanceIds.has(ev.workflowInstanceId)) {
      errors.push(`الحدث ${ev.eventId} مرتبط بمثيل سير عمل غير موجود.`);
      continue;
    }
    if (ev.occurredAt && Number.isNaN(Date.parse(ev.occurredAt))) {
      errors.push(`وقت حدث غير صالح في الحدث ${ev.eventId}.`);
      continue;
    }
    if (existing.eventIds.has(ev.eventId)) {
      skippedDuplicates += 1;
      continue;
    }
    validEvents.push(ev);
  }

  const valid = errors.length === 0;
  return {
    report: {
      valid,
      schemaVersion,
      importedInstances: valid ? validInstances.length : 0,
      importedTasks: valid ? validTasks.length : 0,
      importedDependencies: valid ? validDeps.length : 0,
      importedBlockers: valid ? validBlockers.length : 0,
      importedEvents: valid ? validEvents.length : 0,
      skippedDuplicates,
      conflicts,
      errors,
      warnings,
    },
    parsed: valid
      ? {
          instances: validInstances,
          tasks: validTasks,
          dependencies: validDeps,
          blockers: validBlockers,
          events: validEvents,
        }
      : null,
  };
}
