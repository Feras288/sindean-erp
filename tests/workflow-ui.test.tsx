import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { WorkflowWorkspaceClient } from "@/components/workflow/WorkflowWorkspaceClient";
import {
  DEFAULT_WORKFLOW_DEFINITIONS,
  WORKFLOW_ROLE_PERMISSIONS,
} from "@/domain/workflow/config";
import { calculateWorkflowMetrics } from "@/domain/workflow/engine";
import {
  WORKFLOW_SCHEMA_VERSION,
  type WorkflowRoleKey,
  type WorkflowWorkspaceResponse,
} from "@/domain/workflow/types";

function buildMockWorkflowWorkspace(
  role: WorkflowRoleKey = "factory_manager"
): WorkflowWorkspaceResponse {
  const perms = WORKFLOW_ROLE_PERMISSIONS[role];
  const generatedAt = "2026-11-26T08:00:00.000Z";

  if (!perms.canViewControlCenter) {
    return {
      schemaVersion: WORKFLOW_SCHEMA_VERSION,
      generatedAt,
      role,
      actingPermissions: perms,
      definitions: DEFAULT_WORKFLOW_DEFINITIONS,
      activeDefinition: DEFAULT_WORKFLOW_DEFINITIONS[0]!,
      instances: [],
      tasks: [],
      dependencies: [],
      blockers: [],
      events: [],
      actors: [],
      metrics: calculateWorkflowMetrics([], [], [], [], generatedAt),
      internalNotifications: [],
    };
  }

  const instances: WorkflowWorkspaceResponse["instances"] = [
    {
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
          noteAr: "في الخط الآلي — تجاوز الزمن المرجعي",
        },
        {
          doorCode: "DR-000492",
          modelCode: "GLASS-S",
          colorNameAr: "رمادي فحمي",
          currentStation: "CLADDING",
          operationalState: "REWORK",
          isReady: false,
          isRework: true,
          noteAr: "فشل جودة — إعادة عمل في التلبيس",
        },
      ],
      financialSnapshot: {
        grandTotalHalala: 2602450,
        confirmedPaidHalala: 1000000,
        pendingPaidHalala: 500000,
        unpaidBalanceHalala: 1602450,
        deliveryPaymentSatisfied: false,
        policyNoteAr: "الرصيد غير المسدد 16,024.50 ر.س.",
      },
      revisionSnapshot: null,
      materialSnapshot: null,
      startedAt: "2026-11-20T08:00:00.000Z",
      completedAt: null,
      latestEventAt: "2026-11-26T06:00:00.000Z",
      latestEventSummaryAr: "إعادة عمل للباب DR-000492 (7/12 جاهز)",
      source: "SEEDED",
      stages: [
        { stageInstanceId: "S1", workflowInstanceId: "WFI-2026-0042", stageCode: "CREATION", status: "COMPLETED", responsibleRole: "sales_rep", substageSummaryAr: null, startedAt: null, completedAt: null },
        { stageInstanceId: "S2", workflowInstanceId: "WFI-2026-0042", stageCode: "REVIEW", status: "COMPLETED", responsibleRole: "coordinator", substageSummaryAr: null, startedAt: null, completedAt: null },
        { stageInstanceId: "S3", workflowInstanceId: "WFI-2026-0042", stageCode: "APPROVAL", status: "COMPLETED", responsibleRole: "factory_manager", substageSummaryAr: null, startedAt: null, completedAt: null },
        { stageInstanceId: "S4", workflowInstanceId: "WFI-2026-0042", stageCode: "PRODUCTION", status: "CURRENT", responsibleRole: "production_manager", substageSummaryAr: "WO-2026-0042-01", startedAt: null, completedAt: null },
        { stageInstanceId: "S5", workflowInstanceId: "WFI-2026-0042", stageCode: "QUALITY", status: "AWAITING_ACTION", responsibleRole: "quality_inspector", substageSummaryAr: null, startedAt: null, completedAt: null },
        { stageInstanceId: "S6", workflowInstanceId: "WFI-2026-0042", stageCode: "DELIVERY", status: "UPCOMING", responsibleRole: "finance_officer", substageSummaryAr: null, startedAt: null, completedAt: null },
      ],
      activeTaskCount: 1,
      overdueTaskCount: 1,
      openBlockerCount: 1,
      needsIntervention: true,
      nextResponsibleActors: [
        {
          role: "quality_inspector",
          roleLabelAr: "مسؤول الجودة",
          userName: "م. نورة الدوسري",
          departmentCode: "QUALITY",
          nextActionAr: "متابعة إعادة العمل DR-000492",
          targetHref: "/quality?orderId=ORD-2026-0042",
        },
      ],
      hoursSinceLastProgress: 2,
      deliveryEligibility: {
        allDoorsReady: false,
        qualityPassed: false,
        paymentSatisfied: false,
        noOpenDeliveryBlockers: false,
        eligibleForDelivery: false,
        unmetReasonsAr: ["لم تجهز جميع الأبواب بعد (7 من 12)."],
      },
    },
  ];

  const tasks: WorkflowWorkspaceResponse["tasks"] = [
    {
      taskId: "TSK-0042-01",
      workflowInstanceId: "WFI-2026-0042",
      commercialOrderId: "ORD-2026-0042",
      entityType: "DOOR",
      entityId: "DR-000492",
      title: "متابعة خطة إعادة العمل وإعادة فحص الباب DR-000492",
      description: "متابعة تنفيذ إعادة العمل قبل إعادة الفحص.",
      taskType: "REWORK_FOLLOWUP",
      departmentCode: "QUALITY",
      requiredPermission: "quality.rework_followup",
      requiredStationCode: null,
      assignedRole: "quality_inspector",
      assignedUserId: "USR-QI-001",
      assignedUserName: "م. نورة الدوسري",
      priority: "urgent",
      status: "IN_PROGRESS",
      waitingReasonAr: null,
      actionLabelAr: "فتح الجودة وإعادة العمل",
      actionScreenCode: "12-quality",
      actionHref: "/quality?orderId=ORD-2026-0042",
      coordinationNotes: [],
      slaTargetHours: 8,
      createdAt: "2026-11-25T20:00:00.000Z",
      startedAt: "2026-11-25T22:00:00.000Z",
      dueAt: "2026-11-26T04:00:00.000Z",
      completedAt: null,
      isSimulated: false,
      source: "SEEDED",
      dependencyIds: [],
      blockerIds: ["BLK-0042-RWK"],
      isOverdue: true,
      isDueSoon: false,
      aging: {
        queueWaitMinutes: 120,
        activeProcessingMinutes: 600,
        waitingBlockedMinutes: 0,
        totalElapsedMinutes: 720,
        overdueMinutes: 240,
        slaState: "OVERDUE",
        slaLabelAr: "متأخرة عن الموعد المستهدف (4h 00m)",
      },
      canStartNow: true,
      unmetDependencyTitlesAr: [],
    },
  ];

  const blockers: WorkflowWorkspaceResponse["blockers"] = [
    {
      blockerId: "BLK-0042-RWK",
      workflowInstanceId: "WFI-2026-0042",
      commercialOrderId: "ORD-2026-0042",
      scope: "DOORS",
      affectedEntityType: "DOOR",
      affectedEntityId: "DR-000492",
      affectedUnitsSummaryAr: "جزئي — الباب DR-000492 فقط",
      affectedTaskIds: ["TSK-0042-01"],
      category: "OPEN_REWORK",
      severity: "HIGH",
      titleAr: "إعادة عمل مفتوحة للباب DR-000492",
      reasonAr: "عدم مطابقة تشطيب — الباب غير جاهز.",
      detectedByRuleAr: "بوابة الجودة النهائية (12)",
      proposedActionAr: "فتح الجودة وإعادة العمل",
      targetScreenCode: "12-quality",
      targetHref: "/quality?orderId=ORD-2026-0042",
      status: "IN_TREATMENT",
      resolutionNoteAr: null,
      sourceEventId: null,
      responsibleRole: "quality_inspector",
      responsibleUserId: "USR-QI-001",
      responsibleUserName: "م. نورة الدوسري",
      createdAt: "2026-11-25T20:00:00.000Z",
      resolvedAt: null,
      source: "SEEDED",
      ageHours: 12,
    },
  ];

  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    generatedAt,
    role,
    actingPermissions: perms,
    definitions: DEFAULT_WORKFLOW_DEFINITIONS,
    activeDefinition: DEFAULT_WORKFLOW_DEFINITIONS[0]!,
    instances,
    tasks,
    dependencies: [],
    blockers,
    events: [],
    actors: [],
    metrics: calculateWorkflowMetrics(
      instances,
      tasks,
      blockers,
      [],
      generatedAt
    ),
    internalNotifications: [],
  };
}

describe("Screen 25 — Workflow Control Center UI", () => {
  it("renders title, 10 KPIs, interactive Process Map, Swimlanes & ORD-2026-0042 explorer (Scenarios 1, 2, 3, 5, 6, 7)", async () => {
    const user = userEvent.setup();
    render(
      <WorkflowWorkspaceClient
        initialWorkspace={buildMockWorkflowWorkspace("factory_manager")}
      />
    );

    expect(
      screen.getByRole("heading", { name: "إدارة ومراقبة سير العمل" })
    ).toBeInTheDocument();
    expect(screen.getByText("ORD-2026-0042")).toBeInTheDocument();

    // Switch to Tab 2: Process Map + Order Explorer
    await user.click(screen.getByRole("tab", { name: /خريطة سير العمل/i }));
    expect(
      screen.getByRole("img", { name: /خريطة سير العمل التفاعلية/i })
    ).toBeInTheDocument();
    expect(screen.getByText("DR-000488")).toBeInTheDocument();
    expect(screen.getByText("DR-000492")).toBeInTheDocument();
    expect(screen.getByText(/7\/12 \(58\.3%\)/)).toBeInTheDocument();

    // Switch to Swimlanes view
    await user.click(
      screen.getByRole("button", { name: /مسارات الأقسام المتوازية/i })
    );
    expect(
      screen.getByText(/مسارات المسؤولية بحسب الأقسام السبعة/i)
    ).toBeInTheDocument();

    // Switch to Tasks Center & open My Work Inbox
    await user.click(screen.getByRole("tab", { name: /مركز المهام/i }));
    expect(
      screen.getByText("متابعة خطة إعادة العمل وإعادة فحص الباب DR-000492")
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /صندوق مهامي/i }));
    expect(screen.getByText("تحتاج إجراءً الآن")).toBeInTheDocument();
  });

  it("renders restricted access screen with zero leaked internal data for distributor (Scenario 29)", () => {
    render(
      <WorkflowWorkspaceClient
        initialWorkspace={buildMockWorkflowWorkspace("distributor")}
      />
    );

    expect(
      screen.getByText(/مركز إدارة سير العمل الداخلي غير متاح لدور/i)
    ).toBeInTheDocument();
    expect(screen.queryByText("ORD-2026-0042")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /فتح بوابة الموزع والعميل/i })
    ).toHaveAttribute("href", "/portal");
  });
});
