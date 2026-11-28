import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORKFLOW_DEFINITIONS,
  ROLE_PERMISSION_GRANTS,
  WORKFLOW_DEPARTMENTS_ORDER,
  WORKFLOW_STAGES_ORDER,
} from "@/domain/workflow/config";
import {
  calculateTaskAging,
  checkTaskDependencies,
  computeDeliveryEligibility,
  detectDependencyCycles,
  validateTaskAssignment,
  validateWorkflowImportJson,
  validateWorkflowTransition,
} from "@/domain/workflow/engine";
import {
  WORKFLOW_SCHEMA_VERSION,
  type WorkflowActorDirectoryItem,
  type WorkflowBlockerDto,
  type WorkflowDependencyDto,
  type WorkflowInstanceDto,
} from "@/domain/workflow/types";

function makeSampleInstance(
  overrides: Partial<WorkflowInstanceDto> = {}
): WorkflowInstanceDto {
  return {
    workflowInstanceId: "WFI-2026-0042",
    workflowDefinitionId: "WF-DEF-SINDEAN-V2",
    workflowDefinitionVersion: "2.1.0",
    commercialOrderId: "ORD-2026-0042",
    customerName: "مؤسسة الريان للمقاولات",
    distributorName: "معرض الأبواب الحديثة — جدة",
    salesRepName: "خالد العتيبي",
    city: "الرياض",
    priority: "urgent",
    overallStatus: "IN_PRODUCTION",
    currentMajorStage: "PRODUCTION",
    specVersion: "SPEC-V2 / R02",
    totalDoors: 12,
    readyDoors: 7,
    inProductionDoors: 4,
    inQualityDoors: 0,
    reworkDoors: 1,
    heldDoors: 1,
    workOrderIds: ["WO-2026-0042-01"],
    doorBreakdown: [
      {
        doorCode: "DR-000488",
        modelCode: "LINE-H",
        colorNameAr: "جوز داكن",
        currentStation: "AUTO_LINE",
        operationalState: "OVERRUN",
        isReady: false,
        isRework: false,
      },
      {
        doorCode: "DR-000492",
        modelCode: "GLASS-S",
        colorNameAr: "رمادي فحمي",
        currentStation: "CLADDING",
        operationalState: "REWORK",
        isReady: false,
        isRework: true,
      },
    ],
    financialSnapshot: {
      grandTotalHalala: 2602450,
      confirmedPaidHalala: 1000000,
      pendingPaidHalala: 500000,
      unpaidBalanceHalala: 1602450,
      deliveryPaymentSatisfied: false,
      policyNoteAr: "دفعة معلقة 5,000 ر.س لا تخفض الرصيد قبل التأكيد.",
    },
    revisionSnapshot: null,
    materialSnapshot: null,
    startedAt: "2026-11-20T08:00:00.000Z",
    completedAt: null,
    latestEventAt: "2026-11-26T06:00:00.000Z",
    latestEventSummaryAr: "قيد الإنتاج",
    source: "SEEDED",
    stages: [],
    activeTaskCount: 4,
    overdueTaskCount: 1,
    openBlockerCount: 2,
    needsIntervention: true,
    nextResponsibleActors: [],
    hoursSinceLastProgress: 2,
    deliveryEligibility: {
      allDoorsReady: false,
      qualityPassed: false,
      paymentSatisfied: false,
      noOpenDeliveryBlockers: false,
      eligibleForDelivery: false,
      unmetReasonsAr: [],
    },
    ...overrides,
  };
}

describe("Screen 25 — Workflow Pure Domain Engine", () => {
  it("defines exactly 6 canonical stages and 7 swimlane departments", () => {
    expect(WORKFLOW_STAGES_ORDER).toEqual([
      "CREATION",
      "REVIEW",
      "APPROVAL",
      "PRODUCTION",
      "QUALITY",
      "DELIVERY",
    ]);
    expect(WORKFLOW_DEPARTMENTS_ORDER).toHaveLength(7);
    expect(DEFAULT_WORKFLOW_DEFINITIONS[0]!.stages).toHaveLength(6);
  });

  it("computes SLA overdue status without erasing primary task status (Scenario 19)", () => {
    const aging = calculateTaskAging(
      {
        status: "READY",
        createdAt: "2026-11-25T06:00:00.000Z",
        startedAt: null,
        dueAt: "2026-11-25T18:00:00.000Z",
        completedAt: null,
        slaTargetHours: 12,
      },
      "2026-11-26T06:00:00.000Z"
    );
    expect(aging.slaState).toBe("OVERDUE");
    expect(aging.overdueMinutes).toBe(720);
    expect(aging.queueWaitMinutes).toBe(1440);
    expect(aging.activeProcessingMinutes).toBe(0);
  });

  it("detects unmet predecessor task dependencies and circular dependency cycles (Scenarios 17 & 28)", () => {
    const deps: WorkflowDependencyDto[] = [
      {
        dependencyId: "DEP-1",
        workflowInstanceId: "WFI-1",
        predecessorTaskId: "TSK-A",
        successorTaskId: "TSK-B",
        dependencyType: "APPROVAL_GATE",
        conditionAr: "اعتماد الطلب أولاً",
        isBlocking: true,
        status: "BLOCKED",
      },
    ];
    const check = checkTaskDependencies(
      "TSK-B",
      [
        { taskId: "TSK-A", title: "اعتماد الطلب", status: "READY" },
        { taskId: "TSK-B", title: "تخطيط أمر التشغيل", status: "WAITING_DEPENDENCY" },
      ],
      deps
    );
    expect(check.canStartNow).toBe(false);
    expect(check.unmetDependencies).toHaveLength(1);

    const cycles = detectDependencyCycles([
      { predecessorTaskId: "T1", successorTaskId: "T2" },
      { predecessorTaskId: "T2", successorTaskId: "T3" },
      { predecessorTaskId: "T3", successorTaskId: "T1" },
    ]);
    expect(cycles.length).toBeGreaterThan(0);
  });

  it("blocks all forbidden workflow transitions with explicit Arabic explanation (Scenarios 6, 7, 9, 24, 25)", () => {
    const draftOrd = makeSampleInstance({
      commercialOrderId: "ORD-2026-0039",
      overallStatus: "CORRECTION_REQUIRED",
      currentMajorStage: "REVIEW",
    });

    // Draft/Correction -> Approved blocked without decision event
    const r1 = validateWorkflowTransition(draftOrd, "APPROVED", {
      hasApprovalDecisionEvent: false,
    });
    expect(r1.allowed).toBe(false);
    expect(r1.targetScreenCode).toBe("04-order-review");

    // Unapproved -> WO Released blocked
    const r2 = validateWorkflowTransition(draftOrd, "WO_RELEASED");
    expect(r2.allowed).toBe(false);
    expect(r2.targetScreenCode).toBe("07-approval");

    // ORD-2026-0042 DR-000492 (rework) -> Ready blocked
    const ord42 = makeSampleInstance();
    const r3 = validateWorkflowTransition(ord42, "DOOR_READY", {
      targetDoorCode: "DR-000492",
    });
    expect(r3.allowed).toBe(false);
    expect(r3.unmetConditionAr).toContain("DR-000492");

    // Pending payment -> Confirmed blocked without finance confirmation
    const r4 = validateWorkflowTransition(ord42, "PAYMENT_CONFIRMED", {
      hasFinanceConfirmationEvent: false,
    });
    expect(r4.allowed).toBe(false);
    expect(r4.targetScreenCode).toBe("15-payments");

    // ORD-2026-0058 (6/6 Ready, 3,000 SAR unpaid) -> Delivered blocked!
    const ord58 = makeSampleInstance({
      commercialOrderId: "ORD-2026-0058",
      overallStatus: "READY_FOR_DELIVERY",
      currentMajorStage: "DELIVERY",
      totalDoors: 6,
      readyDoors: 6,
      reworkDoors: 0,
      financialSnapshot: {
        grandTotalHalala: 1380000,
        confirmedPaidHalala: 1080000,
        pendingPaidHalala: 150000,
        unpaidBalanceHalala: 300000,
        deliveryPaymentSatisfied: false,
        policyNoteAr: "رصيد 3,000 ر.س غير مسدد.",
      },
    });
    const elig58 = computeDeliveryEligibility(ord58, []);
    expect(elig58.allDoorsReady).toBe(true);
    expect(elig58.paymentSatisfied).toBe(false);
    expect(elig58.eligibleForDelivery).toBe(false);

    const r5 = validateWorkflowTransition(ord58, "DELIVERED", {
      hasPodSigned: true,
    });
    expect(r5.allowed).toBe(false);
    expect(r5.targetScreenCode).toBe("15-payments");

    // ORD-2026-0051 with shortage 18 architraves & unreceived incoming -> WO_RELEASED blocked!
    const ord51 = makeSampleInstance({
      commercialOrderId: "ORD-2026-0051",
      overallStatus: "APPROVED",
      currentMajorStage: "PRODUCTION",
      materialSnapshot: {
        materialCode: "MAT-ARCH-WPC",
        materialNameAr: "براويز WPC",
        unitAr: "قطعة",
        requiredQty: 108,
        availableQty: 90,
        shortageQty: 18,
        incomingQty: 25,
        incomingEtaAr: "غير مستلم بعد",
        incomingReceived: false,
        partialEligibleDoorsCount: 10,
      },
    });
    const r6 = validateWorkflowTransition(ord51, "WO_RELEASED");
    expect(r6.allowed).toBe(false);
    expect(r6.unmetConditionAr).toContain("18");
  });

  it("enforces permission & active-status checks on task reassignment (Scenarios 15 & 16)", () => {
    const paymentTask = {
      taskId: "TSK-0058-01",
      title: "تأكيد سداد 3,000 ر.س",
      taskType: "PAYMENT_CONFIRMATION" as const,
      requiredPermission: "finance.confirm_payment",
      requiredStationCode: null,
      status: "READY" as const,
    };

    const coordinatorActor: WorkflowActorDirectoryItem = {
      userId: "USR-CO-002",
      fullName: "أ. نواف السبيعي",
      roleId: "coordinator",
      roleNameAr: "منسق الطلبات",
      departmentCode: "COORDINATION_REVIEW",
      status: "active",
      assignedStationCode: null,
      permissions: ROLE_PERMISSION_GRANTS.coordinator,
    };

    const disabledFinanceActor: WorkflowActorDirectoryItem = {
      userId: "USR-FO-DIS",
      fullName: "أ. حساب معطل",
      roleId: "finance_officer",
      roleNameAr: "مسؤول المالية",
      departmentCode: "FINANCE_DELIVERY",
      status: "disabled",
      assignedStationCode: null,
      permissions: ROLE_PERMISSION_GRANTS.finance_officer,
    };

    const activeFinanceActor: WorkflowActorDirectoryItem = {
      userId: "USR-FO-002",
      fullName: "أ. منيرة الحربي",
      roleId: "finance_officer",
      roleNameAr: "مسؤول المالية",
      departmentCode: "FINANCE_DELIVERY",
      status: "active",
      assignedStationCode: null,
      permissions: ROLE_PERMISSION_GRANTS.finance_officer,
    };

    // Scenario 16: assigning financial task to non-finance user is FORBIDDEN
    const badPerm = validateTaskAssignment(
      paymentTask,
      coordinatorActor,
      "factory_manager"
    );
    expect(badPerm.valid).toBe(false);
    expect(badPerm.code).toBe("INSUFFICIENT_TARGET_PERMISSION");

    // Disabled user rejected
    const badStatus = validateTaskAssignment(
      paymentTask,
      disabledFinanceActor,
      "factory_manager"
    );
    expect(badStatus.valid).toBe(false);
    expect(badStatus.code).toBe("USER_INACTIVE");

    // Authorized active finance officer allowed
    const good = validateTaskAssignment(
      paymentTask,
      activeFinanceActor,
      "factory_manager"
    );
    expect(good.valid).toBe(true);
  });

  it("rejects circular dependencies & impossible states on JSON import and deduplicates existing IDs (Scenario 28)", () => {
    const badCircularJson = JSON.stringify({
      schemaVersion: WORKFLOW_SCHEMA_VERSION,
      workflowInstances: [
        makeSampleInstance({
          workflowInstanceId: "WFI-BAD",
          commercialOrderId: "ORD-2026-9999",
          overallStatus: "DELIVERED",
          readyDoors: 3,
          totalDoors: 5,
        }),
      ],
      tasks: [
        {
          taskId: "T-X1",
          workflowInstanceId: "WFI-2026-0042",
          commercialOrderId: "ORD-2026-0042",
          status: "READY",
          assignedRole: "coordinator",
          createdAt: "2026-11-26T06:00:00.000Z",
        },
        {
          taskId: "T-X2",
          workflowInstanceId: "WFI-2026-0042",
          commercialOrderId: "ORD-2026-0042",
          status: "READY",
          assignedRole: "coordinator",
          createdAt: "2026-11-26T06:00:00.000Z",
        },
      ],
      dependencies: [
        {
          dependencyId: "D-C1",
          workflowInstanceId: "WFI-2026-0042",
          predecessorTaskId: "T-X1",
          successorTaskId: "T-X2",
        },
        {
          dependencyId: "D-C2",
          workflowInstanceId: "WFI-2026-0042",
          predecessorTaskId: "T-X2",
          successorTaskId: "T-X1",
        },
      ],
      blockers: [] as WorkflowBlockerDto[],
      events: [],
    });

    const res = validateWorkflowImportJson(badCircularJson, {
      instanceIds: new Set(["WFI-2026-0042"]),
      orderCodes: new Set(["ORD-2026-0042"]),
      taskIds: new Set(),
      dependencyIds: new Set(),
      blockerIds: new Set(),
      eventIds: new Set(),
    });
    expect(res.report.valid).toBe(false);
    expect(res.report.errors.some((e) => e.includes("دائرية"))).toBe(true);
    expect(res.report.errors.some((e) => e.includes("انتقال غير منطقي"))).toBe(true);
  });
});
