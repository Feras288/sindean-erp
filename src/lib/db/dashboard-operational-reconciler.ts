import type {
  ExecutiveLiveOperationsDto,
  ExecutiveSearchEntry,
  LiveOperationalBlockerItem,
  LiveOperationalLowStockItem,
  LiveOperationalStationLoad,
} from "@/domain/dashboard/types";
import {
  computeActiveReservationsMap,
  getEffectivePhysicalDelta,
  roundQty,
} from "@/domain/inventory/engine";
import type {
  InventoryReservationEventDto,
  InventoryStockMovementDto,
} from "@/domain/inventory/types";
import { DEFAULT_FINANCE_CONFIG } from "@/domain/payments/config";
import { computePaymentsModel } from "@/domain/payments/engine";
import type {
  BillingPartyType,
  FinanceOrderAccountDto,
  FinancePaymentAdjustmentDto,
  FinancePaymentAllocationDto,
  FinancePaymentRecordDto,
  OrderRevisionAdjustmentEntry,
  PaymentAdjustmentType,
  PaymentDueScheduleItem,
  PaymentMethodKey,
  PaymentReceiptMetadata,
  PaymentRejectionReasonCode,
  PaymentVerificationStatus,
} from "@/domain/payments/types";
import { prisma } from "./prisma";

/**
 * Live Operational Reconciler for Screen 02 Executive Dashboard (/dashboard).
 *
 * Queries live operational PostgreSQL tables across ALL departments in ONE parallel batch:
 *   - Screen 10/11/12: ProductionBoardDoor & QualityInspectionRecord
 *   - Screen 24: WorkOrder
 *   - Screen 15: FinanceOrderAccount, FinancePaymentRecord, FinancePaymentAllocation,
 *                FinancePaymentAdjustment, FinanceSystemConfig
 *   - Screen 25: WorkflowInstance, WorkflowBlocker, WorkflowTask
 *   - Screen 14: InventoryCatalogItem, InventoryStockMovement, InventoryReservationEvent
 *   - Screen 04/07/16: OrderSubmission, ApprovalOrderRecord, DeliveryPermitRecord
 *
 * Strictly upholds SINDEAN domain invariants:
 *   - 5 manufacturing stations + independent Quality Check gate (NEVER 6 stations).
 *   - Ready = PASSED quality check AND NOT delivered.
 *   - All monetary calculations in integer halalas via canonical `computePaymentsModel`;
 *     pending payments NEVER reduce unpaid balance.
 *   - Physical inventory On-Hand strictly derived from append-only `InventoryStockMovement`
 *     ledger (NEVER subtracting active reservations from physical On-Hand).
 */

const FIVE_STATIONS: Array<{
  id: LiveOperationalStationLoad["stationId"];
  titleAr: string;
}> = [
  { id: "CLADDING", titleAr: "التلبيس" },
  { id: "CUTTING", titleAr: "القص" },
  { id: "AUTO_LINE", titleAr: "الخط الآلي" },
  { id: "FRAMES", titleAr: "الحلوق والبراويز" },
  { id: "PACKAGING", titleAr: "التغليف" },
];

const SEVERITY_RANK: Record<string, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

const toSar = (halala: number): number => Number((halala / 100).toFixed(2));

export interface ReconciledDashboardExtras {
  liveOperations: ExecutiveLiveOperationsDto;
  liveSubmittedOrderCodesToday: string[];
  liveSubmittedOrderCodesYesterday: string[];
  liveFailedQcThisWeek: Array<{
    inspectionCode: string;
    doorCode: string;
  }>;
  liveFailedQcPrevWeekCount: number;
  livePendingCollectionsHalala: number;
  livePendingCollectionsCount: number;
  liveSearchEntries: ExecutiveSearchEntry[];
}

export async function reconcileExecutiveLiveOperations(params: {
  now: Date;
  dayKey: string;
  yesterdayKey: string;
}): Promise<ReconciledDashboardExtras> {
  const { now, dayKey, yesterdayKey } = params;
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000);
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 86_400_000);
  const fortyEightHoursAgo = new Date(now.getTime() - 48 * 3_600_000);

  const dayFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const [
    boardDoors,
    workOrders,
    finConfig,
    finOrders,
    finPayments,
    finAllocs,
    finAdjs,
    wfInstances,
    wfBlockers,
    wfOpenTasksCount,
    invItems,
    invMovements,
    invReservations,
    approvalOrders,
    deliveryPermits,
    recentSubmissions,
    recentFailedQc,
  ] = await Promise.all([
    prisma.productionBoardDoor.findMany({
      select: {
        doorCode: true,
        orderCode: true,
        locationKind: true,
        locationStation: true,
        isStopped: true,
        isRework: true,
        qualityStatus: true,
        delivered: true,
      },
    }),
    prisma.workOrder.findMany({
      select: {
        id: true,
        workOrderNumber: true,
        commercialOrderCode: true,
        customerName: true,
        status: true,
        holdStatus: true,
      },
    }),
    prisma.financeSystemConfig.findUnique({ where: { id: "singleton" } }),
    prisma.financeOrderAccount.findMany(),
    prisma.financePaymentRecord.findMany(),
    prisma.financePaymentAllocation.findMany(),
    prisma.financePaymentAdjustment.findMany(),
    prisma.workflowInstance.findMany({
      where: { overallStatus: { notIn: ["COMPLETED", "CANCELLED"] } },
      select: { workflowInstanceId: true },
    }),
    prisma.workflowBlocker.findMany({
      where: { status: { in: ["OPEN", "IN_TREATMENT"] } },
      select: {
        blockerId: true,
        commercialOrderId: true,
        category: true,
        severity: true,
        titleAr: true,
        scope: true,
        targetHref: true,
        createdAt: true,
      },
    }),
    prisma.workflowTask.count({
      where: {
        status: { in: ["READY", "IN_PROGRESS", "BLOCKED", "WAITING_DEPENDENCY"] },
      },
    }),
    prisma.inventoryCatalogItem.findMany({
      where: { isActive: true },
      select: {
        materialId: true,
        code: true,
        nameAr: true,
        unit: true,
        unitKind: true,
        openingBalance: true,
        reorderPoint: true,
        isDecorativeFilm: true,
        customerAvailabilityThreshold: true,
      },
    }),
    prisma.inventoryStockMovement.findMany({
      select: {
        movementId: true,
        materialId: true,
        movementType: true,
        signedDelta: true,
        quantity: true,
        legacyInterpretation: true,
      },
    }),
    prisma.inventoryReservationEvent.findMany({
      select: {
        reservationId: true,
        orderId: true,
        materialId: true,
        signedReservationDelta: true,
        shortageDelta: true,
        unit: true,
        relatedIssueOrderId: true,
        createdAt: true,
      },
    }),
    prisma.approvalOrderRecord.findMany({
      select: {
        id: true,
        orderCode: true,
        status: true,
        customerJson: true,
        salesRepName: true,
      },
    }),
    prisma.deliveryPermitRecord.findMany({
      select: {
        permitCode: true,
        orderCode: true,
        status: true,
      },
    }),
    prisma.orderSubmission.findMany({
      where: {
        isReferenceDemo: false,
        submittedAt: { gte: fortyEightHoursAgo },
      },
      select: {
        orderCode: true,
        submittedAt: true,
      },
    }),
    prisma.qualityInspectionRecord.findMany({
      where: {
        result: "FAILED_REWORK",
        createdAt: { gte: fourteenDaysAgo },
      },
      select: {
        inspectionCode: true,
        doorCode: true,
        createdAt: true,
      },
    }),
  ]);

  // ---------------------------------------------------------------------------
  // 1. Shop Floor (Screen 10/11/12 — ProductionBoardDoor)
  // ---------------------------------------------------------------------------
  const hasShopFloorData = boardDoors.length > 0;
  const undeliveredDoors = boardDoors.filter((d) => !d.delivered);
  const deliveredDoors = boardDoors.length - undeliveredDoors.length;

  const readyNotDeliveredDoors = undeliveredDoors.filter(
    (d) => d.locationKind === "ready" && d.qualityStatus === "PASSED"
  ).length;
  const qualityQueueDoors = undeliveredDoors.filter(
    (d) =>
      d.locationKind === "quality_queue" || d.locationKind === "quality_hold"
  ).length;
  const inProductionDoors = undeliveredDoors.filter(
    (d) =>
      d.locationKind === "station" ||
      d.locationKind === "interstation_queue" ||
      d.locationKind === "preproduction_queue"
  ).length;
  const stoppedDoors = undeliveredDoors.filter((d) => d.isStopped).length;
  const reworkDoors = undeliveredDoors.filter((d) => d.isRework).length;

  const stationLoads: LiveOperationalStationLoad[] = FIVE_STATIONS.map((st) => {
    const stDoors = undeliveredDoors.filter(
      (d) =>
        d.locationStation === st.id &&
        (d.locationKind === "station" ||
          d.locationKind === "interstation_queue")
    );
    const inStationCount = stDoors.filter(
      (d) => d.locationKind === "station" && !d.isStopped && !d.isRework
    ).length;
    const queuedCount = stDoors.filter(
      (d) => d.locationKind === "interstation_queue" && !d.isStopped && !d.isRework
    ).length;
    const stoppedCount = stDoors.filter((d) => d.isStopped).length;
    const reworkCount = stDoors.filter((d) => !d.isStopped && d.isRework).length;
    return {
      stationId: st.id,
      titleAr: st.titleAr,
      inStationCount,
      queuedCount,
      stoppedCount,
      reworkCount,
      totalCount: stDoors.length,
    };
  });

  const ord42Doors = boardDoors.filter((d) => d.orderCode === "ORD-2026-0042");
  const ord42Readiness =
    ord42Doors.length > 0
      ? (() => {
          const ready = ord42Doors.filter(
            (d) =>
              d.delivered ||
              (d.locationKind === "ready" && d.qualityStatus === "PASSED")
          ).length;
          return {
            orderCode: "ORD-2026-0042" as const,
            readyDoors: ready,
            totalDoors: ord42Doors.length,
            readinessPct: Number(((ready / ord42Doors.length) * 100).toFixed(1)),
          };
        })()
      : null;

  // ---------------------------------------------------------------------------
  // 2. Work Orders (Screen 24)
  // ---------------------------------------------------------------------------
  const hasWorkOrdersData = workOrders.length > 0;
  const draftOrPlannedCount = workOrders.filter(
    (w) =>
      w.status === "DRAFT" ||
      w.status === "PLANNED" ||
      w.status === "READY_TO_RELEASE"
  ).length;
  const releasedOrActiveCount = workOrders.filter(
    (w) => w.status === "RELEASED" || w.status === "IN_PROGRESS"
  ).length;
  const heldCount = workOrders.filter((w) => w.holdStatus !== "NONE").length;
  const completedOrClosedCount = workOrders.filter(
    (w) => w.status === "PRODUCTION_COMPLETE" || w.status === "CLOSED"
  ).length;

  // ---------------------------------------------------------------------------
  // 3. Finance & Collections (Screen 15 — Integer Halalas via computePaymentsModel)
  // ---------------------------------------------------------------------------
  const hasFinanceData = finOrders.length > 0;
  let totalUnpaidReceivablesSar = 0;
  let currentlyDueSar = 0;
  let pendingConfirmationSar = 0;
  let pendingConfirmationCount = 0;
  let collectedThisMonthSar = 0;
  let readyUnpaidHoldOrdersCount = 0;
  let livePendingCollectionsHalala = 0;

  if (hasFinanceData) {
    const mappedOrders: FinanceOrderAccountDto[] = finOrders.map((r) => ({
      orderCode: r.orderCode,
      customerPartyId: r.customerPartyId,
      customerName: r.customerName,
      distributorPartyId: r.distributorPartyId,
      distributorName: r.distributorName,
      billingPartyId: r.billingPartyId,
      billingPartyType: r.billingPartyType as BillingPartyType,
      salesRepId: r.salesRepId,
      salesRepName: r.salesRepName,
      orderStatus: r.orderStatus,
      approvedRevisionCode: r.approvedRevisionCode,
      baseTotalHalala: r.baseTotalHalala,
      approvedRevisionDeltaHalala: r.approvedRevisionDeltaHalala,
      approvedTotalHalala: r.approvedTotalHalala,
      vatRateBps: r.vatRateBps,
      paymentTermsAr: r.paymentTermsAr,
      downPaymentRequiredHalala: r.downPaymentRequiredHalala,
      requireConfirmedDownPayment: r.requireConfirmedDownPayment,
      totalDoors: r.totalDoors,
      readyDoors: r.readyDoors,
      allDoorsReady: r.allDoorsReady,
      allQcPassed: r.allQcPassed,
      hasOperationalHold: r.hasOperationalHold,
      operationalHoldReasonAr: r.operationalHoldReasonAr,
      readyCompletedAt: r.readyCompletedAt ? r.readyCompletedAt.toISOString() : null,
      paymentSchedule: Array.isArray(r.paymentScheduleJson)
        ? (r.paymentScheduleJson as unknown as PaymentDueScheduleItem[])
        : [],
      revisionAdjustments: Array.isArray(r.revisionAdjustmentsJson)
        ? (r.revisionAdjustmentsJson as unknown as OrderRevisionAdjustmentEntry[])
        : [],
      source: r.source as FinanceOrderAccountDto["source"],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));

    const mappedPayments: FinancePaymentRecordDto[] = finPayments.map((r) => ({
      paymentId: r.paymentId,
      orderCode: r.orderCode,
      payerPartyId: r.payerPartyId,
      payerName: r.payerName,
      recordedBy: r.recordedBy,
      recordedByRole: r.recordedByRole,
      salesRepId: r.salesRepId,
      salesRepName: r.salesRepName,
      amountMinor: r.amountMinor,
      currency: "SAR",
      method: r.method as PaymentMethodKey,
      reference: r.reference,
      recordedAt: r.recordedAt.toISOString(),
      paidAt: r.paidAt.toISOString(),
      verificationStatus: r.verificationStatus as PaymentVerificationStatus,
      confirmedBy: r.confirmedBy,
      confirmedByRole: r.confirmedByRole,
      confirmedAt: r.confirmedAt ? r.confirmedAt.toISOString() : null,
      confirmationReference: r.confirmationReference,
      verificationAcknowledged: r.verificationAcknowledged,
      rejectedBy: r.rejectedBy,
      rejectedByRole: r.rejectedByRole,
      rejectedAt: r.rejectedAt ? r.rejectedAt.toISOString() : null,
      rejectionReasonCode:
        (r.rejectionReasonCode as PaymentRejectionReasonCode | null) ?? null,
      rejectionReasonAr: r.rejectionReasonAr,
      rejectionNotesAr: r.rejectionNotesAr,
      cancelledBy: r.cancelledBy,
      cancelledAt: r.cancelledAt ? r.cancelledAt.toISOString() : null,
      cancellationReasonAr: r.cancellationReasonAr,
      receiptMetadata:
        r.receiptMetadataJson && typeof r.receiptMetadataJson === "object"
          ? (r.receiptMetadataJson as unknown as PaymentReceiptMetadata)
          : null,
      notesAr: r.notesAr,
      source: r.source as FinancePaymentRecordDto["source"],
    }));

    const mappedAllocs: FinancePaymentAllocationDto[] = finAllocs.map((r) => ({
      allocationId: r.allocationId,
      paymentId: r.paymentId,
      orderCode: r.orderCode,
      amountMinor: r.amountMinor,
      createdBy: r.createdBy,
      createdAt: r.createdAt.toISOString(),
    }));

    const mappedAdjs: FinancePaymentAdjustmentDto[] = finAdjs.map((r) => ({
      adjustmentId: r.adjustmentId,
      originalPaymentId: r.originalPaymentId,
      orderCode: r.orderCode,
      adjustmentType: r.adjustmentType as PaymentAdjustmentType,
      signedAmountMinor: r.signedAmountMinor,
      targetOrderCode: r.targetOrderCode,
      reasonAr: r.reasonAr,
      notesAr: r.notesAr,
      approvedBy: r.approvedBy,
      approvedByRole: r.approvedByRole,
      createdAt: r.createdAt.toISOString(),
    }));

    const model = computePaymentsModel({
      orders: mappedOrders,
      billingParties: [],
      payments: mappedPayments,
      allocations: mappedAllocs,
      adjustments: mappedAdjs,
      reminders: [],
      config: finConfig
        ? {
            requireFullPaymentBeforeDelivery:
              finConfig.requireFullPaymentBeforeDelivery,
            defaultDownPaymentPct: finConfig.defaultDownPaymentPct,
            reminderCooldownHours: finConfig.reminderCooldownHours,
            autoConfirmFactoryCash: finConfig.autoConfirmFactoryCash,
            demoModeNoExternalSend: finConfig.demoModeNoExternalSend,
          }
        : DEFAULT_FINANCE_CONFIG,
      nowMs: now.getTime(),
    });

    totalUnpaidReceivablesSar = toSar(model.kpis.totalUnpaidBalanceMinor);
    currentlyDueSar = toSar(model.kpis.currentlyDueNowMinor);
    livePendingCollectionsHalala = model.kpis.pendingConfirmationMinor;
    pendingConfirmationSar = toSar(model.kpis.pendingConfirmationMinor);
    pendingConfirmationCount = model.kpis.pendingConfirmationCount;
    collectedThisMonthSar = toSar(model.kpis.collectedThisMonthMinor);
    readyUnpaidHoldOrdersCount = model.kpis.readyUnpaidOrdersCount;
  }

  // ---------------------------------------------------------------------------
  // 4. Workflow Blockers & Tasks (Screen 25)
  // ---------------------------------------------------------------------------
  const hasWorkflowData = wfInstances.length > 0 || wfBlockers.length > 0;
  const criticalBlockersCount = wfBlockers.filter(
    (b) => b.severity === "CRITICAL"
  ).length;
  const topBlockers: LiveOperationalBlockerItem[] = [...wfBlockers]
    .sort((a, b) => {
      const rankDiff =
        (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
      if (rankDiff !== 0) return rankDiff;
      return b.createdAt.getTime() - a.createdAt.getTime();
    })
    .slice(0, 3)
    .map((b) => ({
      blockerId: b.blockerId,
      orderCode: b.commercialOrderId,
      category: b.category,
      severity: b.severity,
      titleAr: b.titleAr,
      scope: b.scope,
      targetHref: b.targetHref,
    }));

  // ---------------------------------------------------------------------------
  // 5. Inventory Physical Ledger & Reservations (Screen 14)
  // ---------------------------------------------------------------------------
  const hasInventoryData = invItems.length > 0;
  let lowStockCount = 0;
  let criticalStockCount = 0;
  let availableBelowReorderCount = 0;
  let zeroAvailableCount = 0;
  let unavailableFinishesCount = 0;
  let activeReservationsCount = 0;
  const lowItemsList: LiveOperationalLowStockItem[] = [];

  if (hasInventoryData) {
    const movByMaterial = new Map<string, number>();
    const hasMovForMaterial = new Set<string>();
    for (const m of invMovements) {
      hasMovForMaterial.add(m.materialId);
      const eff = getEffectivePhysicalDelta({
        movementId: m.movementId,
        materialId: m.materialId,
        movementType: m.movementType as InventoryStockMovementDto["movementType"],
        signedDelta: m.signedDelta,
        quantity: m.quantity,
        legacyInterpretation:
          m.legacyInterpretation as InventoryStockMovementDto["legacyInterpretation"],
      } as InventoryStockMovementDto);
      movByMaterial.set(
        m.materialId,
        roundQty((movByMaterial.get(m.materialId) ?? 0) + eff.delta, 4)
      );
    }

    const resMap = computeActiveReservationsMap(
      invReservations.map(
        (ev) =>
          ({
            reservationId: ev.reservationId,
            orderId: ev.orderId,
            materialId: ev.materialId,
            signedReservationDelta: ev.signedReservationDelta,
            shortageDelta: ev.shortageDelta,
            unit: ev.unit,
            relatedIssueOrderId: ev.relatedIssueOrderId,
            createdAt: ev.createdAt.toISOString(),
          }) as InventoryReservationEventDto
      )
    );

    activeReservationsCount = resMap.byOrderAndMaterial.size;

    for (const item of invItems) {
      const onHand = hasMovForMaterial.has(item.materialId)
        ? roundQty(Math.max(0, movByMaterial.get(item.materialId) ?? 0), 2)
        : roundQty(item.openingBalance, 2);
      const reserved = roundQty(
        (resMap.byMaterial.get(item.materialId) ?? []).reduce(
          (s, r) => s + r.reservedQty,
          0
        ),
        2
      );
      const available = roundQty(Math.max(0, onHand - reserved), 2);

      if (item.isDecorativeFilm) {
        const threshold = item.customerAvailabilityThreshold ?? item.reorderPoint;
        if (available < threshold) {
          unavailableFinishesCount += 1;
        }
      }

      const isPhysicalLow = onHand <= item.reorderPoint;
      const isAvailableLow = available <= item.reorderPoint;

      if (isAvailableLow) {
        availableBelowReorderCount += 1;
      }
      if (available === 0) {
        zeroAvailableCount += 1;
      }

      if (isPhysicalLow) {
        lowStockCount += 1;
        const isCritical = onHand <= item.reorderPoint * 0.5 || onHand === 0;
        if (isCritical) criticalStockCount += 1;
        lowItemsList.push({
          materialCode: item.code,
          nameAr: item.nameAr,
          onHand,
          reserved,
          available,
          reorderPoint: item.reorderPoint,
          unit: item.unit,
          isCritical,
          reasonKind: "PHYSICAL_LOW",
        });
      } else if (isAvailableLow) {
        lowItemsList.push({
          materialCode: item.code,
          nameAr: item.nameAr,
          onHand,
          reserved,
          available,
          reorderPoint: item.reorderPoint,
          unit: item.unit,
          isCritical: available === 0,
          reasonKind: "AVAILABLE_AFTER_RESERVATION",
        });
      }
    }
  }

  const topLowItems = lowItemsList
    .sort((a, b) => {
      // Physical shortages first, then zero-available reservation pressure, then tightest ratio
      if (a.reasonKind !== b.reasonKind) {
        return a.reasonKind === "PHYSICAL_LOW" ? -1 : 1;
      }
      const ratioA = a.available / Math.max(1, a.reorderPoint);
      const ratioB = b.available / Math.max(1, b.reorderPoint);
      return ratioA - ratioB;
    })
    .slice(0, 3);

  // ---------------------------------------------------------------------------
  // 6. Approvals (Screen 07) & Delivery Permits (Screen 16)
  // ---------------------------------------------------------------------------
  const hasLiveApprovalData = approvalOrders.length > 0;
  const awaitingApprovalCount = approvalOrders.filter(
    (o) => o.status === "AWAITING_APPROVAL"
  ).length;
  const inReviewCount = approvalOrders.filter(
    (o) => o.status === "IN_REVIEW" || o.status === "SUBMITTED"
  ).length;
  const correctionRequiredCount = approvalOrders.filter(
    (o) => o.status === "CORRECTION_REQUIRED"
  ).length;

  const hasLiveDeliveryData = deliveryPermits.length > 0;
  const activePermitsCount = deliveryPermits.filter(
    (p) => p.status === "PERMIT_ISSUED" || p.status === "LOADING"
  ).length;
  const inTransitShipmentsCount = deliveryPermits.filter(
    (p) => p.status === "DISPATCHED"
  ).length;
  const deliveredPermitsCount = deliveryPermits.filter(
    (p) => p.status === "DELIVERED"
  ).length;

  // ---------------------------------------------------------------------------
  // 7. Live Today's Submissions (04) & Failed QC (12) + Unified Search Entries
  // ---------------------------------------------------------------------------
  const liveSubmittedOrderCodesToday = recentSubmissions
    .filter((s) => dayFmt.format(s.submittedAt) === dayKey)
    .map((s) => s.orderCode);
  const liveSubmittedOrderCodesYesterday = recentSubmissions
    .filter((s) => dayFmt.format(s.submittedAt) === yesterdayKey)
    .map((s) => s.orderCode);

  const liveFailedQcThisWeek = recentFailedQc
    .filter((q) => q.createdAt >= sevenDaysAgo)
    .map((q) => ({ inspectionCode: q.inspectionCode, doorCode: q.doorCode }));
  const liveFailedQcPrevWeekCount = recentFailedQc.filter(
    (q) => q.createdAt < sevenDaysAgo
  ).length;

  const liveSearchEntries: ExecutiveSearchEntry[] = [
    ...finOrders.map((o) => ({
      kind: "order" as const,
      id: `fin-${o.orderCode}`,
      code: o.orderCode,
      titleAr: `${o.orderCode} — ${o.customerName}`,
      subtitleAr: `${o.readyDoors}/${o.totalDoors} باباً جاهزاً • المالية والتحصيل`,
      statusAr: o.orderStatus,
    })),
    ...workOrders.map((wo) => ({
      kind: "order" as const,
      id: `wo-${wo.id}`,
      code: wo.workOrderNumber,
      titleAr: `${wo.workOrderNumber} (${wo.commercialOrderCode})`,
      subtitleAr: `أمر تشغيل • ${wo.customerName}`,
      statusAr: wo.status,
    })),
  ];

  const activeModulesCount = [
    hasShopFloorData,
    hasWorkOrdersData,
    hasFinanceData,
    hasWorkflowData,
    hasInventoryData,
    hasLiveApprovalData || hasLiveDeliveryData,
  ].filter(Boolean).length;

  return {
    liveOperations: {
      reconciledAt: now.toISOString(),
      activeModulesCount,
      shopFloor: {
        hasLiveData: hasShopFloorData,
        totalUndeliveredDoors: undeliveredDoors.length,
        inProductionDoors,
        qualityQueueDoors,
        readyNotDeliveredDoors,
        stoppedDoors,
        reworkDoors,
        deliveredDoors,
        ord42Readiness,
        stationLoads,
      },
      workOrders: {
        hasLiveData: hasWorkOrdersData,
        totalCount: workOrders.length,
        draftOrPlannedCount,
        releasedOrActiveCount,
        heldCount,
        completedOrClosedCount,
      },
      finance: {
        hasLiveData: hasFinanceData,
        totalUnpaidReceivablesSar,
        currentlyDueSar,
        pendingConfirmationSar,
        pendingConfirmationCount,
        collectedThisMonthSar,
        readyUnpaidHoldOrdersCount,
      },
      workflow: {
        hasLiveData: hasWorkflowData,
        activeInstancesCount: wfInstances.length,
        openBlockersCount: wfBlockers.length,
        criticalBlockersCount,
        openTasksCount: wfOpenTasksCount,
        topBlockers,
      },
      inventory: {
        hasLiveData: hasInventoryData,
        totalActiveMaterialsCount: invItems.length,
        lowStockCount,
        criticalStockCount,
        availableBelowReorderCount,
        zeroAvailableCount,
        unavailableFinishesCount,
        activeReservationsCount,
        topLowItems,
      },
      approvalsAndDelivery: {
        hasLiveApprovalData,
        awaitingApprovalCount,
        inReviewCount,
        correctionRequiredCount,
        hasLiveDeliveryData,
        activePermitsCount,
        inTransitShipmentsCount,
        deliveredPermitsCount,
      },
    },
    liveSubmittedOrderCodesToday,
    liveSubmittedOrderCodesYesterday,
    liveFailedQcThisWeek,
    liveFailedQcPrevWeekCount,
    livePendingCollectionsHalala,
    livePendingCollectionsCount: pendingConfirmationCount,
    liveSearchEntries,
  };
}
