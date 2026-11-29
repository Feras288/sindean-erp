import { Prisma } from "@prisma/client";
import { seedReportsData } from "../../../prisma/seed-reports";
import {
  RECALCULATED_NOTICE_AR,
  REPORTS_ROLES,
} from "@/domain/reports/config";
import { validateAnalyticsImportJson } from "@/domain/reports/engine";
import {
  REPORTS_SCHEMA_VERSION,
  type AnalyticsApprovedRevisionDto,
  type AnalyticsDoorUnitDto,
  type AnalyticsMaterialConsumptionDto,
  type AnalyticsMaterialMovementDto,
  type AnalyticsOrderDto,
  type AnalyticsPartyDto,
  type AnalyticsQualityInspectionDto,
  type AnalyticsStationOperationDto,
  type DoorFinishCode,
  type DoorModelCode,
  type MaterialCategoryKey,
  type MaterialMovementType,
  type MaterialUnitKey,
  type OrderLifecycleStatus,
  type ReportsRoleKey,
  type ReportsWorkspaceResponse,
  type StationCode5,
} from "@/domain/reports/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

export class ReportsServiceError extends Error {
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
    this.name = "ReportsServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type ReportsActionPayload =
  | {
      action: "REFRESH_SNAPSHOT";
      role: ReportsRoleKey;
    }
  | {
      action: "IMPORT_JSON";
      role: ReportsRoleKey;
      rawJson: string;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: ReportsRoleKey;
    };

let activeReportsSeedPromise: Promise<void> | null = null;

async function ensureReportsSeededSafe(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeReportsSeedPromise) {
    await activeReportsSeedPromise;
    return;
  }
  const count = await prisma.analyticsOrderRecord.count();
  if (count > 0) return;

  activeReportsSeedPromise = seedReportsData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeReportsSeedPromise = null;
    });

  await activeReportsSeedPromise;
}

/**
 * Live Cross-Screen Reconciliation:
 * Synchronizes live state for canonical ORD-2026-0042 from ProductionBoardDoor,
 * FinanceOrderAccount, and DeliveryPermitRecord if those live tables exist in PostgreSQL,
 * without ever fabricating readyAt before 12/12 doors pass QC!
 */
async function reconcileLiveCanonicalData(): Promise<{
  reconciledOrdersCount: number;
  canonicalOrder42ReadyDoors: number;
  canonicalOrder42TotalDoors: number;
}> {
  let canonicalOrder42ReadyDoors = 7;
  let canonicalOrder42TotalDoors = 12;
  let reconciledOrdersCount = 0;

  try {
    const [pb42Doors, fin42, deliv42] = await Promise.all([
      prisma.productionBoardDoor.findMany({
        where: { orderCode: "ORD-2026-0042" },
        select: {
          doorCode: true,
          locationKind: true,
          qualityStatus: true,
          delivered: true,
          isRework: true,
          updatedAt: true,
        },
      }),
      prisma.financeOrderAccount.findUnique({
        where: { orderCode: "ORD-2026-0042" },
        select: {
          approvedTotalHalala: true,
        },
      }),
      // Latest ACTIVE permit (cancelled permits are kept as history since P1).
      prisma.deliveryPermitRecord.findFirst({
        where: { orderCode: "ORD-2026-0042", status: { not: "CANCELLED" } },
        orderBy: { issuedAt: "desc" },
        select: {
          status: true,
          deliveredAt: true,
        },
      }),
    ]);

    if (pb42Doors.length > 0) {
      canonicalOrder42TotalDoors = pb42Doors.length;
      canonicalOrder42ReadyDoors = pb42Doors.filter(
        (d) =>
          (d.locationKind === "ready" || d.qualityStatus === "PASSED") &&
          !d.delivered
      ).length;
      reconciledOrdersCount += 1;

      const existing42 = await prisma.analyticsOrderRecord.findUnique({
        where: { orderId: "ORD-2026-0042" },
      });
      if (existing42) {
        const allReady = pb42Doors.every(
          (d) => d.locationKind === "ready" || d.qualityStatus === "PASSED"
        );
        const allDelivered =
          deliv42?.status === "DELIVERED" ||
          pb42Doors.every((d) => d.delivered);
        const updateData: Prisma.AnalyticsOrderRecordUpdateInput = {};
        if (fin42 && fin42.approvedTotalHalala > 0) {
          updateData.approvedTotalMinor = fin42.approvedTotalHalala;
        }
        if (allDelivered && deliv42?.deliveredAt) {
          updateData.status = "DELIVERED";
          updateData.deliveredAt = deliv42.deliveredAt;
          if (!existing42.readyAt) {
            updateData.readyAt = deliv42.deliveredAt;
          }
        } else if (!allReady) {
          // Strict invariant: NEVER fabricate readyAt while any door is not ready!
          updateData.readyAt = null;
        }
        if (Object.keys(updateData).length > 0) {
          await prisma.analyticsOrderRecord.update({
            where: { orderId: "ORD-2026-0042" },
            data: updateData,
          });
        }
      }
    }
  } catch {
    // Non-fatal: keep deterministic analytics dataset even if upstream tables are empty
  }

  return {
    reconciledOrdersCount,
    canonicalOrder42ReadyDoors,
    canonicalOrder42TotalDoors,
  };
}

export async function getReportsWorkspace(
  role: ReportsRoleKey
): Promise<ReportsWorkspaceResponse> {
  await ensureReportsSeededSafe();
  const permissions = REPORTS_ROLES[role] ?? REPORTS_ROLES.factory_manager;
  const generatedAt = new Date().toISOString();

  // SERVER-SIDE RBAC GATE (Section 51 & AGENTS.md Rule 3.5):
  // sales_rep, distributor, and customer are strictly blocked from administrative BI data!
  if (!permissions.canAccessCenter) {
    return {
      schemaVersion: REPORTS_SCHEMA_VERSION,
      generatedAt,
      timezone: "Asia/Riyadh",
      role: permissions.key,
      permissions,
      accessDenied: true,
      accessDeniedMessageAr: permissions.scopeNoteAr,
      liveSyncMeta: {
        reconciledOrdersCount: 0,
        canonicalOrder42ReadyDoors: 0,
        canonicalOrder42TotalDoors: 0,
        lastRecalculatedAt: generatedAt,
      },
      parties: [],
      orders: [],
      operations: [],
      inspections: [],
      materialMovements: [],
      materialConsumptions: [],
      auditEvents: [],
    };
  }

  const liveSyncMeta = await reconcileLiveCanonicalData();

  const [
    rawParties,
    rawOrders,
    rawOps,
    rawInspections,
    rawMovements,
    rawConsumptions,
    rawAudit,
  ] = await Promise.all([
    prisma.analyticsParty.findMany({ orderBy: { displayName: "asc" } }),
    prisma.analyticsOrderRecord.findMany({
      orderBy: { createdAtEvent: "desc" },
    }),
    permissions.canViewShopFloorStations || permissions.allowedSections.includes("cycle_time")
      ? prisma.analyticsStationOperation.findMany({
          orderBy: { startedAt: "desc" },
        })
      : Promise.resolve([]),
    permissions.canViewShopFloorStations
      ? prisma.analyticsQualityInspection.findMany({
          orderBy: { inspectedAt: "desc" },
        })
      : Promise.resolve([]),
    permissions.canViewMaterialsWaste
      ? prisma.analyticsMaterialMovement.findMany({
          orderBy: { occurredAt: "desc" },
        })
      : Promise.resolve([]),
    permissions.canViewMaterialsWaste
      ? prisma.analyticsMaterialConsumption.findMany({
          orderBy: { recordedAt: "desc" },
        })
      : Promise.resolve([]),
    prisma.analyticsAuditEvent.findMany({
      orderBy: { occurredAt: "desc" },
      take: 25,
    }),
  ]);

  const parties: AnalyticsPartyDto[] = rawParties.map((p) => ({
    partyId: p.partyId,
    partyType: p.partyType as AnalyticsPartyDto["partyType"],
    displayName: p.displayName,
    city: p.city,
  }));

  // Strip commercial/financial fields server-side for roles without commercial permission!
  const orders: AnalyticsOrderDto[] = rawOrders.map((o) => {
    const rawRevs = Array.isArray(o.revisionsJson)
      ? (o.revisionsJson as unknown as AnalyticsApprovedRevisionDto[])
      : [];
    const safeRevs = permissions.canViewCommercialValues
      ? rawRevs
      : rawRevs.map((r) => ({ ...r, commercialDeltaMinor: 0 }));

    const doors = Array.isArray(o.doorsJson)
      ? (o.doorsJson as unknown as AnalyticsDoorUnitDto[])
      : [];

    return {
      orderId: o.orderId,
      customerId: o.customerId,
      customerName: o.customerName,
      distributorId: permissions.canViewDealerFinancials ? o.distributorId : null,
      distributorName: permissions.canViewDealerFinancials
        ? o.distributorName
        : null,
      salesRepresentativeId: permissions.canViewDealerFinancials
        ? o.salesRepresentativeId
        : null,
      salesRepresentativeName: permissions.canViewDealerFinancials
        ? o.salesRepresentativeName
        : null,
      city: o.city,
      status: o.status as OrderLifecycleStatus,
      specVersion: o.specVersion,
      createdAt: o.createdAtEvent.toISOString(),
      submittedAt: o.submittedAt ? o.submittedAt.toISOString() : null,
      approvedAt: o.approvedAt ? o.approvedAt.toISOString() : null,
      readyAt: o.readyAt ? o.readyAt.toISOString() : null,
      deliveredAt: o.deliveredAt ? o.deliveredAt.toISOString() : null,
      baseApprovedTotalMinor: permissions.canViewCommercialValues
        ? o.baseApprovedTotalMinor
        : null,
      approvedRevisionDeltaMinor: permissions.canViewCommercialValues
        ? o.approvedRevisionDeltaMinor
        : null,
      approvedTotalMinor: permissions.canViewCommercialValues
        ? o.approvedTotalMinor
        : null,
      vatRateBps: o.vatRateBps,
      confirmedPaidMinor: permissions.canViewCommercialValues
        ? o.confirmedPaidMinor
        : null,
      pendingPaidMinor: permissions.canViewCommercialValues
        ? o.pendingPaidMinor
        : null,
      doorCount: o.doorCount,
      hasRework: o.hasRework,
      hasMaterialShortageNote: o.hasMaterialShortageNote,
      revisions: safeRevs,
      doors,
      source: o.source as AnalyticsOrderDto["source"],
    };
  });

  const operations: AnalyticsStationOperationDto[] = rawOps.map((op) => ({
    operationId: op.operationId,
    doorId: op.doorId,
    orderId: op.orderId,
    stationId: op.stationId as StationCode5,
    operatorName: op.operatorName,
    startedAt: op.startedAt.toISOString(),
    completedAt: op.completedAt ? op.completedAt.toISOString() : null,
    activeDurationMs: op.activeDurationMs,
    pausedDurationMs: op.pausedDurationMs,
    queueDurationMs: op.queueDurationMs,
    expectedDurationMs: op.expectedDurationMs,
    isRework: op.isRework,
    status: op.status as AnalyticsStationOperationDto["status"],
    source: op.source as AnalyticsStationOperationDto["source"],
  }));

  const inspections: AnalyticsQualityInspectionDto[] = rawInspections.map(
    (ins) => ({
      inspectionId: ins.inspectionId,
      doorId: ins.doorId,
      orderId: ins.orderId,
      modelId: ins.modelId as DoorModelCode,
      finishId: ins.finishId as DoorFinishCode,
      attemptNumber: ins.attemptNumber,
      inspectedAt: ins.inspectedAt.toISOString(),
      result: ins.result as "PASSED" | "FAILED",
      rejectionReasonIds: Array.isArray(ins.rejectionReasonIdsJson)
        ? (ins.rejectionReasonIdsJson as unknown as string[])
        : [],
      responsibleStationId: ins.responsibleStationId
        ? (ins.responsibleStationId as StationCode5)
        : null,
      reworkStartStationId: ins.reworkStartStationId
        ? (ins.reworkStartStationId as StationCode5)
        : null,
      passedAfterRework: ins.passedAfterRework,
      inspectorName: ins.inspectorName,
      notesAr: ins.notesAr,
      source: ins.source as AnalyticsQualityInspectionDto["source"],
    })
  );

  const materialMovements: AnalyticsMaterialMovementDto[] = rawMovements.map(
    (m) => ({
      movementId: m.movementId,
      materialId: m.materialId,
      materialCode: m.materialCode,
      materialNameAr: m.materialNameAr,
      category: m.category as MaterialCategoryKey,
      movementType: m.movementType as MaterialMovementType,
      quantity: m.quantity,
      unit: m.unit as MaterialUnitKey,
      orderId: m.orderId,
      reasonAr: m.reasonAr,
      occurredAt: m.occurredAt.toISOString(),
      source: m.source as AnalyticsMaterialMovementDto["source"],
    })
  );

  const materialConsumptions: AnalyticsMaterialConsumptionDto[] =
    rawConsumptions.map((c) => ({
      consumptionId: c.consumptionId,
      materialId: c.materialId,
      materialCode: c.materialCode,
      materialNameAr: c.materialNameAr,
      category: c.category as MaterialCategoryKey,
      unit: c.unit as MaterialUnitKey,
      orderId: c.orderId,
      doorId: c.doorId,
      bomStandardQuantity: c.bomStandardQuantity,
      bomStandardWasteRate: c.bomStandardWasteRate,
      actualUsedQuantity: c.actualUsedQuantity,
      measuredWasteQuantity: c.measuredWasteQuantity,
      hasMeasuredWaste: c.hasMeasuredWaste,
      recordedAt: c.recordedAt.toISOString(),
      source: c.source as AnalyticsMaterialConsumptionDto["source"],
    }));

  const auditEvents = rawAudit.map((e) => ({
    eventId: e.eventId,
    action: e.action,
    actorName: e.actorName,
    actorRole: e.actorRole,
    summaryAr: e.summaryAr,
    occurredAt: e.occurredAt.toISOString(),
  }));

  return {
    schemaVersion: REPORTS_SCHEMA_VERSION,
    generatedAt,
    timezone: "Asia/Riyadh",
    role: permissions.key,
    permissions,
    accessDenied: false,
    accessDeniedMessageAr: null,
    liveSyncMeta: {
      ...liveSyncMeta,
      lastRecalculatedAt: generatedAt,
    },
    parties,
    orders,
    operations,
    inspections,
    materialMovements,
    materialConsumptions,
    auditEvents,
  };
}

export async function executeReportsAction(payload: ReportsActionPayload): Promise<{
  workspace: ReportsWorkspaceResponse;
  messageAr: string;
  meta?: Record<string, unknown>;
}> {
  await ensureReportsSeededSafe();
  const permissions = REPORTS_ROLES[payload.role];
  if (!permissions || !permissions.canAccessCenter) {
    throw new ReportsServiceError(
      "ليس لديك صلاحية تنفيذ إجراءات في مركز التقارير والتحليلات.",
      403,
      "FORBIDDEN_ROLE"
    );
  }

  if (payload.action === "REFRESH_SNAPSHOT") {
    // STRICT RULE (Section 53): Recalculate from current dataset ONLY — NEVER fabricate new orders/ops/QC!
    const workspace = await getReportsWorkspace(payload.role);
    return {
      workspace,
      messageAr: RECALCULATED_NOTICE_AR,
      meta: { recalculatedAt: workspace.generatedAt },
    };
  }

  if (payload.action === "RESET_DEMO_DATA") {
    if (!permissions.canResetDemo) {
      throw new ReportsServiceError(
        "إعادة ضبط بيانات المحاكاة التحليلية متاحة لمدير المصنع فقط.",
        403,
        "FORBIDDEN_RESET"
      );
    }
    await seedReportsData(prisma, true);
    const workspace = await getReportsWorkspace(payload.role);
    return {
      workspace,
      messageAr:
        "تمت إعادة تهيئة بيانات مركز التقارير والتحليلات إلى الحالة المرجعية المعتمدة.",
    };
  }

  if (payload.action === "IMPORT_JSON") {
    if (!permissions.canImportJson) {
      throw new ReportsServiceError(
        "استيراد بيانات JSON التحليلية متاح لمدير المصنع فقط.",
        403,
        "FORBIDDEN_IMPORT"
      );
    }

    const [
      exOrders,
      exOps,
      exIns,
      exMovs,
      exCons,
    ] = await Promise.all([
      prisma.analyticsOrderRecord.findMany({ select: { orderId: true } }),
      prisma.analyticsStationOperation.findMany({ select: { operationId: true } }),
      prisma.analyticsQualityInspection.findMany({ select: { inspectionId: true } }),
      prisma.analyticsMaterialMovement.findMany({ select: { movementId: true } }),
      prisma.analyticsMaterialConsumption.findMany({ select: { consumptionId: true } }),
    ]);

    const validation = validateAnalyticsImportJson(payload.rawJson, {
      orderIds: new Set(exOrders.map((r) => r.orderId)),
      operationIds: new Set(exOps.map((r) => r.operationId)),
      inspectionIds: new Set(exIns.map((r) => r.inspectionId)),
      movementIds: new Set(exMovs.map((r) => r.movementId)),
      consumptionIds: new Set(exCons.map((r) => r.consumptionId)),
    });

    if (!validation.valid || !validation.parsedPayload) {
      throw new ReportsServiceError(
        "فشل التحقق من ملف الاستيراد — راجع تقرير التعارضات أدناه (لا يتم دمج سجلات مكررة أو غير صالحة).",
        400,
        "IMPORT_VALIDATION_FAILED",
        { validation }
      );
    }

    const p = validation.parsedPayload;

    await prisma.$transaction(async (tx) => {
      for (const party of p.parties) {
        await tx.analyticsParty.upsert({
          where: { partyId: party.partyId },
          update: { displayName: party.displayName, city: party.city },
          create: {
            partyId: party.partyId,
            partyType: party.partyType,
            displayName: party.displayName,
            city: party.city ?? null,
            source: "IMPORTED_JSON",
          },
        });
      }

      for (const o of p.orders) {
        await tx.analyticsOrderRecord.create({
          data: {
            orderId: o.orderId,
            customerId: o.customerId,
            customerName: o.customerName,
            distributorId: o.distributorId ?? null,
            distributorName: o.distributorName ?? null,
            salesRepresentativeId: o.salesRepresentativeId ?? null,
            salesRepresentativeName: o.salesRepresentativeName ?? null,
            city: o.city ?? "الرياض",
            status: o.status,
            specVersion: o.specVersion ?? "SPEC-V1",
            createdAtEvent: new Date(o.createdAt),
            submittedAt: o.submittedAt ? new Date(o.submittedAt) : null,
            approvedAt: o.approvedAt ? new Date(o.approvedAt) : null,
            readyAt: o.readyAt ? new Date(o.readyAt) : null,
            deliveredAt: o.deliveredAt ? new Date(o.deliveredAt) : null,
            baseApprovedTotalMinor: o.baseApprovedTotalMinor ?? 0,
            approvedRevisionDeltaMinor: o.approvedRevisionDeltaMinor ?? 0,
            approvedTotalMinor: o.approvedTotalMinor ?? 0,
            vatRateBps: o.vatRateBps ?? 1500,
            confirmedPaidMinor: o.confirmedPaidMinor ?? 0,
            pendingPaidMinor: o.pendingPaidMinor ?? 0,
            doorCount: o.doorCount ?? o.doors.length,
            hasRework: Boolean(o.hasRework),
            hasMaterialShortageNote: Boolean(o.hasMaterialShortageNote),
            revisionsJson: (o.revisions ?? []) as unknown as Prisma.InputJsonValue,
            doorsJson: (o.doors ?? []) as unknown as Prisma.InputJsonValue,
            source: "IMPORTED_JSON",
          },
        });
      }

      for (const op of p.operations) {
        await tx.analyticsStationOperation.create({
          data: {
            operationId: op.operationId,
            doorId: op.doorId,
            orderId: op.orderId,
            stationId: op.stationId,
            operatorName: op.operatorName ?? null,
            startedAt: new Date(op.startedAt),
            completedAt: op.completedAt ? new Date(op.completedAt) : null,
            activeDurationMs: op.activeDurationMs,
            pausedDurationMs: op.pausedDurationMs ?? 0,
            queueDurationMs: op.queueDurationMs ?? 0,
            expectedDurationMs: op.expectedDurationMs,
            isRework: Boolean(op.isRework),
            status: op.status ?? "COMPLETED",
            source: "IMPORTED_JSON",
          },
        });
      }

      for (const ins of p.inspections) {
        await tx.analyticsQualityInspection.create({
          data: {
            inspectionId: ins.inspectionId,
            doorId: ins.doorId,
            orderId: ins.orderId,
            modelId: ins.modelId,
            finishId: ins.finishId,
            attemptNumber: ins.attemptNumber ?? 1,
            inspectedAt: new Date(ins.inspectedAt),
            result: ins.result,
            rejectionReasonIdsJson: (ins.rejectionReasonIds ??
              []) as unknown as Prisma.InputJsonValue,
            responsibleStationId: ins.responsibleStationId ?? null,
            reworkStartStationId: ins.reworkStartStationId ?? null,
            passedAfterRework: Boolean(ins.passedAfterRework),
            inspectorName: ins.inspectorName ?? null,
            notesAr: ins.notesAr ?? null,
            source: "IMPORTED_JSON",
          },
        });
      }

      for (const m of p.materialMovements) {
        await tx.analyticsMaterialMovement.create({
          data: {
            movementId: m.movementId,
            materialId: m.materialId,
            materialCode: m.materialCode,
            materialNameAr: m.materialNameAr,
            category: m.category,
            movementType: m.movementType,
            quantity: m.quantity,
            unit: m.unit,
            orderId: m.orderId ?? null,
            reasonAr: m.reasonAr,
            occurredAt: new Date(m.occurredAt),
            source: "IMPORTED_JSON",
          },
        });
      }

      for (const c of p.materialConsumptions) {
        await tx.analyticsMaterialConsumption.create({
          data: {
            consumptionId: c.consumptionId,
            materialId: c.materialId,
            materialCode: c.materialCode,
            materialNameAr: c.materialNameAr,
            category: c.category,
            unit: c.unit,
            orderId: c.orderId,
            doorId: c.doorId ?? null,
            bomStandardQuantity: c.bomStandardQuantity,
            bomStandardWasteRate: c.bomStandardWasteRate,
            actualUsedQuantity: c.actualUsedQuantity,
            measuredWasteQuantity: c.measuredWasteQuantity ?? null,
            hasMeasuredWaste: Boolean(c.hasMeasuredWaste),
            recordedAt: new Date(c.recordedAt),
            source: "IMPORTED_JSON",
          },
        });
      }

      await tx.analyticsAuditEvent.create({
        data: {
          eventId: `AUD-IMP-${Date.now()}`,
          action: "IMPORT_JSON",
          actorName: permissions.actorName,
          actorRole: permissions.key,
          summaryAr: `تم استيراد ${validation.counts.orders} طلب و${validation.counts.operations} عملية و${validation.counts.inspections} فحص جودة و${validation.counts.movements} حركة مخزون بنجاح.`,
          detailsJson: validation.counts as unknown as Prisma.InputJsonValue,
        },
      });
    });

    const workspace = await getReportsWorkspace(payload.role);
    return {
      workspace,
      messageAr: `تم التحقق من الملف واستيراد السجلات الجديدة بنجاح (${validation.counts.orders} طلب، ${validation.counts.operations} عملية، ${validation.counts.inspections} فحص، ${validation.counts.movements} حركة) وإعادة حساب جميع التقارير.`,
      meta: { validation },
    };
  }

  throw new ReportsServiceError("إجراء تحليلي غير معروف.", 400, "UNKNOWN_ACTION");
}
