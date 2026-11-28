// @vitest-environment node
import { afterAll, describe, expect, it } from "vitest";
import type { DoorConfiguration } from "@/domain/cpq/types";
import type { SubmittedOrderContract } from "@/domain/order-review/types";
import type {
  EngineeringRevisionDto,
  RevisionOrderContextDto,
} from "@/domain/revisions/types";
import { executeApprovalAction } from "@/lib/db/approval-service";
import { executeInventoryAction } from "@/lib/db/inventory-service";
import {
  resolveInventoryMaterialIdForWorkOrder,
  resolveWorkOrderCodeForInventory,
  syncWorkOrderIssueExecutionToInventory,
} from "@/lib/db/inventory-work-order-bridge";
import { syncSubmittedOrderToLifecycle } from "@/lib/db/order-lifecycle-sync";
import { prisma } from "@/lib/db/prisma";
import {
  syncRevisionApprovedDownstream,
  syncRevisionSubmittedDownstream,
} from "@/lib/db/revision-downstream-bridge";
import {
  createWorkOrder,
  executeWorkOrderAction,
  getWorkOrdersSnapshot,
} from "@/lib/db/work-orders-service";
import {
  executeWorkflowAction,
  getWorkflowWorkspace,
} from "@/lib/db/workflow-service";

const TEST_ORDER_CODE = "ORD-2026-9988";

const BASE_DOOR_CFG: DoorConfiguration = {
  leafType: "single",
  openingWidthMm: 900,
  openingHeightMm: 2100,
  wallThicknessMm: 150,
  model: "FLAT",
  color: "light_oak",
  hingeSide: "right",
  swingDirection: "push",
  frameOption: "with_frame",
  architraveOption: "both_sides",
  lockType: "standard",
};

async function cleanupTestArtifacts() {
  const wos = await prisma.workOrder.findMany({
    where: { commercialOrderCode: TEST_ORDER_CODE },
    select: { id: true, workOrderNumber: true },
  });
  const woIds = wos.map((w) => w.id);
  const woNums = wos.map((w) => w.workOrderNumber);

  if (woIds.length > 0) {
    const issues = await prisma.workOrderMaterialIssue.findMany({
      where: { workOrderId: { in: woIds } },
      select: { issueNumber: true },
    });
    const issueNums = issues.map((i) => i.issueNumber);
    if (issueNums.length > 0) {
      await prisma.inventoryStockMovement.deleteMany({
        where: { documentId: { in: issueNums } },
      });
      await prisma.inventoryIssueOrder.deleteMany({
        where: { issueOrderId: { in: issueNums } },
      });
    }
    await prisma.workOrder.deleteMany({ where: { id: { in: woIds } } });
  }

  await prisma.productionBoardDoor.deleteMany({ where: { orderCode: TEST_ORDER_CODE } });
  await prisma.mesBatch.deleteMany({ where: { batchCode: { in: woNums } } });
  await prisma.manufacturingOrder.deleteMany({ where: { orderNumber: TEST_ORDER_CODE } });
  await prisma.workflowDependency.deleteMany({
    where: { workflowInstanceId: `WFI-${TEST_ORDER_CODE}` },
  });
  await prisma.workflowInstance.deleteMany({ where: { commercialOrderId: TEST_ORDER_CODE } });
  await prisma.workOrderCatalogOrder.deleteMany({ where: { orderCode: TEST_ORDER_CODE } });
  await prisma.revisionOrderContext.deleteMany({ where: { orderCode: TEST_ORDER_CODE } });
  await prisma.engineeringRevisionRecord.deleteMany({ where: { orderCode: TEST_ORDER_CODE } });
  await prisma.approvalOrderRecord.deleteMany({ where: { orderCode: TEST_ORDER_CODE } });
  await prisma.orderDetailRecord.deleteMany({ where: { orderCode: TEST_ORDER_CODE } });
  await prisma.financeOrderAccount.deleteMany({ where: { orderCode: TEST_ORDER_CODE } });
  await prisma.financeAuditEvent.deleteMany({ where: { orderCode: TEST_ORDER_CODE } });
  await prisma.centralAuditEvent.deleteMany({ where: { relatedOrderId: TEST_ORDER_CODE } });
  await prisma.factoryActivityLog.deleteMany({ where: { orderCode: TEST_ORDER_CODE } });
}

describe("Cross-Department Live Bridges (25-workflow + 17↔24↔14 + 08-revision)", () => {
  afterAll(async () => {
    await cleanupTestArtifacts();
    // Restore canonical demo stocks cleanly
    await executeInventoryAction({ action: "RESET_DEMO_DATA", role: "warehouse_manager" });
    await executeWorkOrderAction({ action: "RESET_DEMO_DATA", role: "production_manager" });
  });

  it("maps all canonical Screen 24 material codes cleanly to Screen 14 materialIds and back", () => {
    expect(resolveInventoryMaterialIdForWorkOrder("MAT-LOCK-STD")).toBe("MAT-LOCK-001");
    expect(resolveInventoryMaterialIdForWorkOrder("MAT-HINGE-SS")).toBe("MAT-HINGE-001");
    expect(resolveInventoryMaterialIdForWorkOrder("MAT-ARCH-WPC")).toBe("MAT-ARCH-001");
    expect(resolveInventoryMaterialIdForWorkOrder("MAT-RUBBER-EPDM")).toBe("MAT-RUBBER-001");
    expect(resolveInventoryMaterialIdForWorkOrder("MAT-WPC-PANEL")).toBe("MAT-WPC-001");
    expect(resolveInventoryMaterialIdForWorkOrder("MAT-GLASS-FR")).toBe("MAT-GLASS-001");

    expect(resolveWorkOrderCodeForInventory("MAT-ARCH-001", ["MAT-ARCH-WPC"])).toBe(
      "MAT-ARCH-WPC"
    );
    expect(resolveWorkOrderCodeForInventory("MAT-LOCK-001", ["MAT-LOCK-STD"])).toBe(
      "MAT-LOCK-STD"
    );
  });

  it("materializes a live order end-to-end across 04 -> 07 -> 24 (freezing 17/16 versions) -> 14 -> 25 -> 08 without violating invariants", async () => {
    await cleanupTestArtifacts();

    const nowIso = new Date().toISOString();
    const submitted: SubmittedOrderContract = {
      schemaVersion: "1.0.0",
      orderId: TEST_ORDER_CODE,
      draftId: "DRF-TEST-9988",
      submittedAt: nowIso,
      submittedAtRiyadhAr: "اختبار حي",
      status: "submitted",
      isReferenceDemo: false,
      customer: {
        id: "cust-test-9988",
        name: "شركة جسور البناء للاختبار",
        mobile: "+966501119988",
        city: "الرياض",
        address: "حي الملقا — الرياض",
      },
      distributorName: null,
      salesRepName: "خالد العتيبي",
      lines: [
        {
          lineId: "LN-01",
          quantity: 2,
          locationNote: "مدخل رئيسي",
          notes: "",
          configuration: { ...BASE_DOOR_CFG },
          pricingSnapshot: {
            unitTotalHalala: 185000,
            lineTotalHalala: 370000,
          },
        },
      ],
      pricingSummary: {
        currency: "SAR",
        vatRate: 0.15,
        subtotalHalala: 370000,
        vatHalala: 55500,
        grandTotalHalala: 425500,
        recordedDepositHalala: 100000,
        arithmeticRemainingHalala: 325500,
        confirmedPaidHalala: 0,
        confirmedUnpaidBalanceHalala: 425500,
        isEstimated: true,
      },
      advancePayment: {
        amountHalala: 100000,
        method: "bank_transfer",
        referenceCode: "TRF-9988",
        repName: "خالد العتيبي",
        handoverDate: null,
        notes: "دفعة مقدمة معلقة للاختبار",
        verificationStatus: "PENDING_VERIFICATION",
        verificationStatusLabelAr: "بانتظار التحقق المالي",
        receiptMetadata: null,
      },
      attachmentsMetadata: [],
      declarations: {
        reviewedDimensionsWithCustomer: true,
        reviewedColorsAndModels: true,
        acknowledgedActiveWarnings: true,
        declaredAt: nowIso,
      },
      acknowledgedWarnings: [],
      notes: "مشروع اختبار الجسور الحية",
      activityLog: [],
    };

    // 1) Screen 04 submit -> auto-materializes into Screen 25 Workflow
    await syncSubmittedOrderToLifecycle(submitted);
    const wfAfterSubmit = await getWorkflowWorkspace("factory_manager");
    const liveInst0 = wfAfterSubmit.instances.find(
      (i) => i.commercialOrderId === TEST_ORDER_CODE
    );
    expect(liveInst0).toBeDefined();
    expect(liveInst0?.source).toBe("LIVE");
    expect(liveInst0?.overallStatus).toBe("SUBMITTED");
    expect(liveInst0?.currentMajorStage).toBe("REVIEW");
    // Pending deposit MUST NOT reduce unpaidBalanceHalala
    expect(liveInst0?.financialSnapshot.unpaidBalanceHalala).toBe(425500);
    expect(liveInst0?.financialSnapshot.pendingPaidHalala).toBe(100000);

    // 2) Screen 07 review -> forward -> approve -> updates Screen 25 & unlocks WO planning
    await executeApprovalAction({
      action: "START_REVIEW",
      role: "coordinator",
      orderCode: TEST_ORDER_CODE,
    });
    await executeApprovalAction({
      action: "FORWARD_TO_APPROVAL",
      role: "coordinator",
      orderCode: TEST_ORDER_CODE,
    });
    const approvedRes = await executeApprovalAction({
      action: "APPROVE_ORDER",
      role: "factory_manager",
      orderCode: TEST_ORDER_CODE,
      warningsAcknowledged: true,
      withShortage: true,
      shortageAcknowledged: true,
    });
    const doorCodes = (approvedRes.affectedOrder?.generatedDoors ?? []).map(
      (d) => d.doorId
    );
    expect(doorCodes.length).toBe(2);

    const wfAfterApprove = await getWorkflowWorkspace("factory_manager");
    const liveInst1 = wfAfterApprove.instances.find(
      (i) => i.commercialOrderId === TEST_ORDER_CODE
    );
    expect(liveInst1?.overallStatus).toBe("APPROVED");
    expect(liveInst1?.doorBreakdown.length).toBe(2);
    // Invariant: Approval != Work Order creation != Production Start
    expect(liveInst1?.doorBreakdown.every((d) => d.currentStation === "NOT_RELEASED")).toBe(
      true
    );

    // 3) Screen 24 createWorkOrder -> freezes Screen 17 publishedRulesVersion & Screen 16 catalogVersion
    const woStart = new Date();
    const woEnd = new Date(woStart.getTime() + 4 * 86_400_000);
    const { created: createdWo } = await createWorkOrder({
      role: "production_manager",
      commercialOrderCode: TEST_ORDER_CODE,
      selectedDoorCodes: doorCodes,
      priority: "high",
      plannedStartAt: woStart.toISOString(),
      plannedCompletionAt: woEnd.toISOString(),
      initialStatus: "PLANNED",
    });
    expect(createdWo.publishedRulesVersion).toMatch(/^RULES-V\d+/);
    expect(createdWo.publishedCatalogVersion).toMatch(/^CAT-V\d+/);

    const wfAfterWoCreate = await getWorkflowWorkspace("factory_manager");
    const liveInst2 = wfAfterWoCreate.instances.find(
      (i) => i.commercialOrderId === TEST_ORDER_CODE
    );
    expect(liveInst2?.workOrderIds).toContain(createdWo.workOrderNumber);
    // Still NOT released!
    expect(liveInst2?.doorBreakdown.every((d) => d.currentStation === "NOT_RELEASED")).toBe(
      true
    );

    // 4) Screen 24 REQUEST_MATERIAL_ISSUE -> mirrors to Screen 14 InventoryIssueOrder with ZERO deduction
    await executeWorkOrderAction({
      action: "RESERVE_MATERIALS",
      role: "production_manager",
      workOrderId: createdWo.id,
    });
    const reqRes = await executeWorkOrderAction({
      action: "REQUEST_MATERIAL_ISSUE",
      role: "production_manager",
      workOrderId: createdWo.id,
    });
    const createdIssue = reqRes.snapshot.workOrders
      .find((w) => w.id === createdWo.id)
      ?.issueOrders[0];
    expect(createdIssue).toBeDefined();

    const mirroredIssue = await prisma.inventoryIssueOrder.findUnique({
      where: { issueOrderId: createdIssue!.issueNumber },
    });
    expect(mirroredIssue).not.toBeNull();
    expect(mirroredIssue?.orderId).toBe(TEST_ORDER_CODE);
    const beforeExecMovs = await prisma.inventoryStockMovement.count({
      where: { documentId: createdIssue!.issueNumber },
    });
    expect(beforeExecMovs).toBe(0);

    // 5) Screen 24 EXECUTE_MATERIAL_ISSUE -> idempotently syncs ledger movements into Screen 14
    await executeWorkOrderAction({
      action: "EXECUTE_MATERIAL_ISSUE",
      role: "warehouse_officer",
      workOrderId: createdWo.id,
      issueId: createdIssue!.id,
    });
    const afterExecMovs = await prisma.inventoryStockMovement.count({
      where: { documentId: createdIssue!.issueNumber },
    });
    expect(afterExecMovs).toBeGreaterThan(0);

    // Re-invoking bridge MUST NOT duplicate movements (strict idempotencyKey!)
    await syncWorkOrderIssueExecutionToInventory({
      issueNumber: createdIssue!.issueNumber,
      commercialOrderCode: TEST_ORDER_CODE,
      workOrderNumber: createdWo.workOrderNumber,
      lines: createdIssue!.lines,
      actorName: "أ. فهد المطيري",
      actorRoleLabelAr: "مسؤول المستودع",
    });
    const afterDupMovs = await prisma.inventoryStockMovement.count({
      where: { documentId: createdIssue!.issueNumber },
    });
    expect(afterDupMovs).toBe(afterExecMovs);

    // 6) Screen 24 RELEASE_WORK_ORDER -> Screen 25 moves doors to CLADDING/QUEUED (NEVER auto-started!)
    await executeWorkOrderAction({
      action: "RELEASE_WORK_ORDER",
      role: "production_manager",
      workOrderId: createdWo.id,
    });
    const wfAfterRelease = await getWorkflowWorkspace("factory_manager");
    const liveInst3 = wfAfterRelease.instances.find(
      (i) => i.commercialOrderId === TEST_ORDER_CODE
    );
    expect(liveInst3?.overallStatus).toBe("IN_PRODUCTION");
    expect(
      liveInst3?.doorBreakdown.every(
        (d) => d.currentStation === "CLADDING" && d.operationalState === "QUEUED"
      )
    ).toBe(true);

    // 7) Screen 14 Supply Receipt -> syncs live balance directly to Screen 24 WorkOrderWarehouseStock
    const woStockBefore = await prisma.workOrderWarehouseStock.findUnique({
      where: { materialCode: "MAT-LOCK-STD" },
    });
    const supplyRes = await executeInventoryAction({
      action: "RECORD_SUPPLY_RECEIPT",
      role: "warehouse_manager",
      materialId: "MAT-LOCK-001",
      quantity: 10,
      supplierName: "مورد اختبار الجسر",
    });
    const woStockAfter = await prisma.workOrderWarehouseStock.findUnique({
      where: { materialCode: "MAT-LOCK-STD" },
    });
    expect(woStockBefore).not.toBeNull();
    expect(woStockAfter?.onHandQty).toBe(
      Number(Number(supplyRes.meta?.resultingBalance ?? 0).toFixed(2))
    );

    // 8) Screen 08 Revision Downstream Bridge -> propagates to 06, 15, 24, 25 idempotently!
    await prisma.financeOrderAccount.create({
      data: {
        orderCode: TEST_ORDER_CODE,
        customerPartyId: "BP-TEST-9988",
        customerName: "شركة جسور البناء للاختبار",
        billingPartyId: "BP-TEST-9988",
        billingPartyType: "CUSTOMER",
        salesRepName: "خالد العتيبي",
        orderStatus: "IN_PRODUCTION",
        approvedRevisionCode: "R01",
        baseTotalHalala: 425500,
        approvedRevisionDeltaHalala: 0,
        approvedTotalHalala: 425500,
        vatRateBps: 1500,
        paymentTermsAr: "دفع قبل التسليم",
        downPaymentRequiredHalala: 100000,
        requireConfirmedDownPayment: false,
        totalDoors: 2,
        readyDoors: 0,
        allDoorsReady: false,
        allQcPassed: false,
        hasOperationalHold: false,
        paymentScheduleJson: [
          {
            dueId: "DUE-9988-1",
            titleAr: "الرصيد النهائي",
            amountMinor: 425500,
            dueAt: nowIso,
            conditionType: "ON_READY",
            conditionLabelAr: "قبل التسليم",
          },
        ],
        revisionAdjustmentsJson: [],
        source: "ORDER_LIVE",
      },
    });

    const revOrderCtx: RevisionOrderContextDto = {
      orderCode: TEST_ORDER_CODE,
      orderStatus: "IN_PRODUCTION",
      customer: {
        name: "شركة جسور البناء للاختبار",
        mobile: "+966501119988",
        city: "الرياض",
        projectName: "مشروع اختبار الجسور الحية",
      },
      distributorName: null,
      salesRepName: "خالد العتيبي",
      plannedDeliveryAt: woEnd.toISOString(),
      approvedTotalHalala: 425500,
      activeSpecVersion: "SPEC-V1",
      snapshots: [],
      doors: [],
      materialStocks: [],
    };
    const proposedDoor0: DoorConfiguration = { ...BASE_DOOR_CFG, color: "dark_walnut" };
    const revDto: EngineeringRevisionDto = {
      revisionKey: `${TEST_ORDER_CODE}-R02`,
      orderCode: TEST_ORDER_CODE,
      revisionCode: "R02",
      status: "AWAITING_MANAGER",
      changeCategoryAr: "تعديل اللون والتشطيب",
      reasonAr: "طلب العميل تغيير لون الباب الأول إلى جوز داكن",
      createdBy: "أ. ريم الشهري",
      createdByRole: "منسق الطلبات",
      createdAt: nowIso,
      submittedAt: nowIso,
      evaluatedBy: "م. راشد القحطاني",
      evaluatedAt: nowIso,
      decidedBy: null,
      decidedAt: null,
      baseSpecVersion: "SPEC-V1",
      resultingSpecVersion: null,
      affectedDoorIds: [doorCodes[0]!],
      beforeConfigs: { [doorCodes[0]!]: BASE_DOOR_CFG },
      proposedConfigs: { [doorCodes[0]!]: proposedDoor0 },
      doorTreatments: {
        [doorCodes[0]!]: {
          doorId: doorCodes[0]!,
          decision: "CONTINUE_CURRENT",
          restartStation: null,
          decisionReasonAr: "الباب ما زال في طابور التلبيس",
          specialActionAr: null,
        },
      },
      customerAck: {
        required: true,
        confirmed: true,
        confirmedBy: "العميل",
        confirmedAt: nowIso,
        noteAr: "موافق",
      },
      returnOrRejectReasonAr: null,
      historicalSummary: null,
      auditEvents: [],
    };

    await syncRevisionSubmittedDownstream({
      order: revOrderCtx,
      revision: revDto,
      actorName: "أ. ريم الشهري",
      actorRole: "coordinator",
      actorRoleLabelAr: "منسق الطلبات",
    });

    const wfPendingRev = await getWorkflowWorkspace("factory_manager");
    expect(
      wfPendingRev.blockers.some(
        (b) =>
          b.commercialOrderId === TEST_ORDER_CODE &&
          b.category === "UNRESOLVED_REVISION" &&
          b.status === "OPEN"
      )
    ).toBe(true);

    await syncRevisionApprovedDownstream({
      order: revOrderCtx,
      revision: { ...revDto, status: "APPROVED", resultingSpecVersion: "SPEC-V2" },
      newSpecVersion: "SPEC-V2",
      priceDeltaInclVatHalala: 23000,
      orderTotalAfterHalala: 448500,
      hasMaterialShortage: false,
      materialSummaryAr: "المواد متوفرة",
      actorName: "م. عبدالكريم السديري",
      actorRoleLabelAr: "مدير المصنع",
    });

    // Verify 06 OrderDetailRecord, 15 FinanceOrderAccount, 24 WorkOrderUnit, 25 Workflow
    const finAfter = await prisma.financeOrderAccount.findUnique({
      where: { orderCode: TEST_ORDER_CODE },
    });
    expect(finAfter?.approvedRevisionCode).toBe("R02");
    expect(finAfter?.approvedTotalHalala).toBe(448500);

    const woSnapAfterRev = await getWorkOrdersSnapshot();
    const updatedWo = woSnapAfterRev.workOrders.find((w) => w.id === createdWo.id);
    const updatedUnit0 = updatedWo?.units.find((u) => u.doorCode === doorCodes[0]);
    expect(updatedUnit0?.approvedSpecRevision).toBe("R02");
    expect(updatedUnit0?.pendingRevisionImpact).toBeNull();
    expect(updatedUnit0?.colorCode).toBe("dark_walnut");

    const wfAfterRev = await getWorkflowWorkspace("factory_manager");
    const liveInst4 = wfAfterRev.instances.find(
      (i) => i.commercialOrderId === TEST_ORDER_CODE
    );
    expect(liveInst4?.specVersion).toBe("SPEC-V2 / R02");
    expect(liveInst4?.financialSnapshot.grandTotalHalala).toBe(448500);
    expect(
      wfAfterRev.blockers.some(
        (b) =>
          b.commercialOrderId === TEST_ORDER_CODE &&
          b.category === "UNRESOLVED_REVISION" &&
          b.status !== "RESOLVED"
      )
    ).toBe(false);

    // 9) Demo Reset MUST preserve LIVE WorkflowInstance!
    const afterReset = await executeWorkflowAction({
      action: "RESET_DEMO_DATA",
      role: "factory_manager",
    });
    expect(
      afterReset.workspace.instances.some((i) => i.commercialOrderId === TEST_ORDER_CODE)
    ).toBe(true);
  });
});
