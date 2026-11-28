import { Prisma } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getExecutiveDashboardSnapshot } from "../dashboard-service";
import { getInventoryWorkspace } from "../inventory-service";
import { executePaymentsAction, getPaymentsWorkspace } from "../payments-service";
import { getProductionBoardWorkspace } from "../production-board-service";
import { prisma } from "../prisma";
import { getWorkOrdersSnapshot } from "../work-orders-service";
import { getWorkflowWorkspace } from "../workflow-service";

describe("SINDEAN Executive Dashboard (02) — Live Operational Tables Reconciliation", () => {
  const testDoorCode = "DR-009971";
  const testBlockerId = "BLK-DASH-LIVE-9971";
  const createdPaymentIds: string[] = [];

  beforeAll(async () => {
    // Ensure all live operational modules are seeded & in clean canonical state
    await Promise.all([
      getProductionBoardWorkspace("production_manager"),
      getWorkOrdersSnapshot(),
      getPaymentsWorkspace("finance_officer"),
      getWorkflowWorkspace("factory_manager"),
      getInventoryWorkspace("warehouse_manager"),
    ]);
    await executePaymentsAction({
      action: "RESET_DEMO_DATA",
      role: "finance_officer",
    });
  });

  afterAll(async () => {
    await prisma.productionBoardDoor.deleteMany({
      where: { doorCode: testDoorCode },
    });
    await prisma.workflowBlocker.deleteMany({
      where: { blockerId: testBlockerId },
    });
    if (createdPaymentIds.length > 0) {
      await prisma.financePaymentAllocation.deleteMany({
        where: { paymentId: { in: createdPaymentIds } },
      });
      await prisma.financeAuditEvent.deleteMany({
        where: { paymentId: { in: createdPaymentIds } },
      });
      await prisma.financePaymentRecord.deleteMany({
        where: { paymentId: { in: createdPaymentIds } },
      });
    }
    await executePaymentsAction({
      action: "RESET_DEMO_DATA",
      role: "finance_officer",
    });
  });

  it("reconciles live metrics across all 6 operational modules including canonical ORD-2026-0042 (7/12 = 58.3%) and 5 stations", async () => {
    const snap = await getExecutiveDashboardSnapshot();
    expect(snap.liveOperations).toBeDefined();
    const live = snap.liveOperations!;

    expect(live.activeModulesCount).toBe(6);
    expect(live.shopFloor.hasLiveData).toBe(true);
    expect(live.shopFloor.stationLoads).toHaveLength(5);
    expect(live.shopFloor.ord42Readiness).toEqual({
      orderCode: "ORD-2026-0042",
      readyDoors: 7,
      totalDoors: 12,
      readinessPct: 58.3,
    });

    // doors_ready KPI & qualityGate directly mirror live ProductionBoardDoor ready (non-delivered) count
    const readyKpi = snap.kpis.find((k) => k.id === "doors_ready")!;
    expect(readyKpi.numericValue).toBe(live.shopFloor.readyNotDeliveredDoors);
    expect(snap.productionFlow.qualityGate.readyDoorsCount).toBe(
      live.shopFloor.readyNotDeliveredDoors
    );

    // pending_collections KPI directly mirrors live Screen 15 computePaymentsModel pendingConfirmation
    const pendingKpi = snap.kpis.find((k) => k.id === "pending_collections")!;
    expect(pendingKpi.numericValue).toBe(live.finance.pendingConfirmationSar);

    // Live Work Orders, Workflow Blockers & Inventory Available-After-Reservation Pressure populated
    expect(live.workOrders.totalCount).toBeGreaterThan(0);
    expect(live.workflow.openBlockersCount).toBeGreaterThan(0);
    expect(live.inventory.totalActiveMaterialsCount).toBeGreaterThan(0);
    expect(live.inventory.availableBelowReorderCount).toBeGreaterThan(0);
    expect(live.inventory.topLowItems.length).toBeGreaterThan(0);
    // Strict Inventory Invariant: Physical onHand is NEVER falsely reduced below available
    for (const item of live.inventory.topLowItems) {
      expect(item.onHand).toBeGreaterThanOrEqual(item.available);
    }

    // Search index enriched with live Finance orders & Work Orders
    expect(snap.searchIndex.some((e) => e.code === "ORD-2026-0058")).toBe(true);
    expect(snap.searchIndex.some((e) => e.code.startsWith("WO-"))).toBe(true);
  });

  it("reflects live Screen 15 Finance payment recording (pending != deducted) and confirmation immediately on /dashboard KPIs", async () => {
    const beforeSnap = await getExecutiveDashboardSnapshot();
    const pendingBefore = beforeSnap.kpis.find(
      (k) => k.id === "pending_collections"
    )!.numericValue;
    const unpaidBefore =
      beforeSnap.liveOperations!.finance.totalUnpaidReceivablesSar;
    const pendingCountBefore =
      beforeSnap.liveOperations!.finance.pendingConfirmationCount;

    // 1. Record a 2,500 SAR pending payment on ORD-2026-0058
    const rec = await executePaymentsAction({
      action: "RECORD_PAYMENT",
      role: "sales_rep",
      idempotencyKey: `DASH-LIVE-PAY-${Date.now()}`,
      orderCode: "ORD-2026-0058",
      amountMinor: 250000,
      method: "CASH_WITH_REP",
      reference: "CASH-DASH-LIVE-2500",
    });
    const newPayId = String(rec.meta?.paymentId ?? "");
    expect(newPayId).toBeTruthy();
    createdPaymentIds.push(newPayId);

    const whilePending = await getExecutiveDashboardSnapshot();
    const pendingWhile = whilePending.kpis.find(
      (k) => k.id === "pending_collections"
    )!.numericValue;
    expect(pendingWhile).toBeCloseTo(pendingBefore + 2500, 2);
    expect(whilePending.liveOperations!.finance.pendingConfirmationCount).toBe(
      pendingCountBefore + 1
    );
    // CRITICAL INVARIANT: Pending payment MUST NOT reduce unpaid receivables!
    expect(
      whilePending.liveOperations!.finance.totalUnpaidReceivablesSar
    ).toBeCloseTo(unpaidBefore, 2);

    // 2. Finance Officer confirms the 2,500 SAR payment
    await executePaymentsAction({
      action: "CONFIRM_PAYMENT",
      role: "finance_officer",
      paymentId: newPayId,
      verificationAcknowledged: true,
      confirmationReference: "FIN-DASH-LIVE-2500",
    });

    const afterConfirm = await getExecutiveDashboardSnapshot();
    const pendingAfter = afterConfirm.kpis.find(
      (k) => k.id === "pending_collections"
    )!.numericValue;
    expect(pendingAfter).toBeCloseTo(pendingBefore, 2);
    expect(
      afterConfirm.liveOperations!.finance.totalUnpaidReceivablesSar
    ).toBeCloseTo(unpaidBefore - 2500, 2);
  });

  it("reflects live ProductionBoardDoor Ready/Delivered transitions and open WorkflowBlockers immediately on /dashboard", async () => {
    const beforeSnap = await getExecutiveDashboardSnapshot();
    const readyBefore = beforeSnap.kpis.find(
      (k) => k.id === "doors_ready"
    )!.numericValue;
    const blockersBefore = beforeSnap.liveOperations!.workflow.openBlockersCount;

    const wfInst = await prisma.workflowInstance.findFirst({
      select: { workflowInstanceId: true, commercialOrderId: true },
    });
    expect(wfInst).not.toBeNull();

    // Create a live READY (non-delivered) door + a live CRITICAL open blocker
    await prisma.productionBoardDoor.create({
      data: {
        doorCode: testDoorCode,
        orderCode: "ORD-2026-0099",
        lineId: "LN-01",
        customerName: "عميل اختبار لوحة القيادة",
        modelCode: "FLAT",
        colorCode: "light_oak",
        colorNameAr: "بلوط فاتح",
        widthMm: 900,
        heightMm: 2100,
        locationKind: "ready",
        locationStation: null,
        qualityStatus: "PASSED",
        delivered: false,
        eventsJson: [] as unknown as Prisma.InputJsonValue,
        qualityRecordsJson: [] as unknown as Prisma.InputJsonValue,
        source: "WORK_ORDER_LIVE",
      },
    });

    await prisma.workflowBlocker.create({
      data: {
        blockerId: testBlockerId,
        workflowInstanceId: wfInst!.workflowInstanceId,
        commercialOrderId: wfInst!.commercialOrderId,
        scope: "ORDER",
        affectedEntityType: "ORDER",
        affectedEntityId: wfInst!.commercialOrderId,
        affectedUnitsSummaryAr: "اختبار حي لعائق حرج",
        affectedTaskIdsJson: [] as unknown as Prisma.InputJsonValue,
        category: "PRODUCTION_HOLD",
        severity: "CRITICAL",
        titleAr: "توقف اختباري حرج في محطة القص (مزامنة حية)",
        reasonAr: "تحقق حي من انعكاس العوائق على لوحة القيادة التنفيذية.",
        detectedByRuleAr: "LIVE_RECONCILER_TEST",
        proposedActionAr: "معالجة التوقف فوراً",
        targetScreenCode: "10-production-board",
        targetHref: "/production-board",
        status: "OPEN",
        responsibleRole: "production_manager",
        source: "LIVE",
      },
    });

    const afterCreate = await getExecutiveDashboardSnapshot();
    expect(afterCreate.kpis.find((k) => k.id === "doors_ready")!.numericValue).toBe(
      readyBefore + 1
    );
    expect(afterCreate.liveOperations!.workflow.openBlockersCount).toBe(
      blockersBefore + 1
    );
    expect(
      afterCreate.liveOperations!.workflow.topBlockers.some(
        (b) => b.blockerId === testBlockerId
      )
    ).toBe(true);

    // Delivering the door MUST immediately remove it from Ready count!
    await prisma.productionBoardDoor.update({
      where: { doorCode: testDoorCode },
      data: { delivered: true },
    });

    const afterDeliver = await getExecutiveDashboardSnapshot();
    expect(
      afterDeliver.kpis.find((k) => k.id === "doors_ready")!.numericValue
    ).toBe(readyBefore);
  });
});
