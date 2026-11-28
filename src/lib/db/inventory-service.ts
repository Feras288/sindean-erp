import {
  Prisma,
  type InventoryAuditEvent,
  type InventoryCatalogItem,
  type InventoryIssueOrder,
  type InventoryReservationEvent,
  type InventoryStockMovement,
  type InventoryStocktakeAdjustment,
} from "@prisma/client";
import { seedInventoryData } from "../../../prisma/seed-inventory";
import {
  DEFAULT_INVENTORY_CONFIG,
  INVENTORY_ROLES,
  STOCKTAKE_REASON_OPTIONS,
} from "@/domain/inventory/config";
import {
  buildPublicFilmAvailabilityList,
  computeAllMaterialBalances,
  computeFilmAvailabilities,
  formatQty,
  roundQty,
  validateInventoryImportJson,
  validateQuantityForUnit,
} from "@/domain/inventory/engine";
import {
  INVENTORY_SCHEMA_VERSION,
  type FilmVisualPattern,
  type InventoryAuditEventDto,
  type InventoryIssueOrderDto,
  type InventoryIssueOrderItemDto,
  type InventoryMaterialCatalogDto,
  type InventoryReservationEventDto,
  type InventoryRoleKey,
  type InventoryStockMovementDto,
  type InventoryStocktakeAdjustmentDto,
  type InventorySystemConfigDto,
  type InventoryWorkspaceResponse,
  type LegacyMovementInterpretation,
  type MaterialCategoryKey,
  type MaterialUnitKind,
  type PublicFilmAvailabilityItem,
  type RevisionMaterialStateKind,
  type StockMovementType,
  type StocktakeReasonCode,
  type UnavailableFilmDisplayMode,
} from "@/domain/inventory/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import {
  syncInventoryBalanceToWorkOrderStock,
  syncInventoryIssueExecutionToWorkOrder,
} from "./inventory-work-order-bridge";

export class InventoryServiceError extends Error {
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
    this.name = "InventoryServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type InventoryActionPayload =
  | {
      action: "RECORD_SUPPLY_RECEIPT";
      role: InventoryRoleKey;
      idempotencyKey?: string;
      materialId: string;
      quantity: number;
      receivedAt?: string;
      supplierName?: string;
      referenceDoc?: string;
      notesAr?: string;
    }
  | {
      action: "RECORD_STOCKTAKE_ADJUSTMENT";
      role: InventoryRoleKey;
      idempotencyKey?: string;
      materialId: string;
      countedQuantity: number;
      reasonCode: StocktakeReasonCode;
      reasonDetailAr?: string;
      stocktakeDate?: string;
      notesAr?: string;
      confirmReservationConflictOverride?: boolean;
      conflictResolutionAr?: string;
    }
  | {
      action: "EXECUTE_MATERIAL_ISSUE";
      role: InventoryRoleKey;
      idempotencyKey?: string;
      issueOrderId: string;
      lines: Array<{ materialId: string; quantity: number }>;
      issuedAt?: string;
      notesAr?: string;
    }
  | {
      action: "COVER_ORDER_SHORTAGE";
      role: InventoryRoleKey;
      idempotencyKey?: string;
      issueOrderId: string;
      materialId?: string;
    }
  | {
      action: "RECORD_MOVEMENT_REVERSAL";
      role: InventoryRoleKey;
      idempotencyKey?: string;
      targetMovementId: string;
      reasonAr: string;
      correctionDelta?: number;
    }
  | {
      action: "ALLOCATE_ORDER_RESERVATION";
      role: InventoryRoleKey;
      idempotencyKey?: string;
      orderId: string;
      materialId: string;
      requiredQuantity: number;
      customerName?: string;
      approvalRef?: string;
      reasonAr?: string;
    }
  | {
      action: "CANCEL_ORDER_RESERVATIONS";
      role: InventoryRoleKey;
      idempotencyKey?: string;
      orderId: string;
      reasonAr: string;
    }
  | {
      action: "RECORD_MATERIAL_RETURN";
      role: InventoryRoleKey;
      idempotencyKey?: string;
      materialId: string;
      orderId: string;
      quantity: number;
      documentId?: string;
      reasonAr: string;
    }
  | {
      action: "APPLY_REVISION_IMPACT";
      role: InventoryRoleKey;
      idempotencyKey?: string;
      orderId: string;
      revisionCode: string;
      materialId: string;
      oldRequiredQty: number;
      newRequiredQty: number;
      materialState: RevisionMaterialStateKind;
      reasonAr: string;
    }
  | {
      action: "UPDATE_FILM_SETTINGS";
      role: InventoryRoleKey;
      materialId: string;
      customerAvailabilityThreshold?: number;
      customerVisibilityEnabled?: boolean;
      reasonAr?: string;
    }
  | {
      action: "UPDATE_MATERIAL_POLICY";
      role: InventoryRoleKey;
      materialId: string;
      reorderPoint?: number;
      targetStockLevel?: number;
      wasteRate?: number;
      reasonAr?: string;
    }
  | {
      action: "UPDATE_SYSTEM_CONFIG";
      role: InventoryRoleKey;
      unavailableFilmDisplayMode?: UnavailableFilmDisplayMode;
      allowPartialAllocationOnShortage?: boolean;
    }
  | {
      action: "IMPORT_JSON";
      role: InventoryRoleKey;
      rawJson: string;
      confirmReplace?: boolean;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: InventoryRoleKey;
    };

let activeInventorySeedPromise: Promise<void> | null = null;

async function ensureInventorySeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeInventorySeedPromise) {
    await activeInventorySeedPromise;
    return;
  }
  const count = await prisma.inventoryCatalogItem.count();
  if (count > 0) return;

  activeInventorySeedPromise = seedInventoryData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeInventorySeedPromise = null;
    });
  await activeInventorySeedPromise;
}

function makeCode(prefix: string): string {
  const ts = Date.now().toString().slice(-6);
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${ts}-${rand}`;
}

function mapCatalogRow(r: InventoryCatalogItem): InventoryMaterialCatalogDto {
  return {
    materialId: r.materialId,
    code: r.code,
    legacyAliasCodes: r.legacyAliasCodes,
    nameAr: r.nameAr,
    descriptionAr: r.descriptionAr,
    category: r.category as MaterialCategoryKey,
    unit: r.unit,
    unitKind: (r.unitKind === "CONTINUOUS" ? "CONTINUOUS" : "PIECE") as MaterialUnitKind,
    decimalPrecision: r.decimalPrecision,
    openingBalance: r.openingBalance,
    reorderPoint: r.reorderPoint,
    targetStockLevel: r.targetStockLevel,
    wasteRate: r.wasteRate,
    incomingQty: r.incomingQty,
    incomingEtaAr: r.incomingEtaAr,
    storageLocation: r.storageLocation,
    isActive: r.isActive,
    isDecorativeFilm: r.isDecorativeFilm,
    finishCode: r.finishCode,
    finishSku: r.finishSku,
    finishTypeAr: r.finishTypeAr,
    visualPattern: (r.visualPattern as FilmVisualPattern | null) ?? null,
    customerAvailabilityThreshold: r.customerAvailabilityThreshold,
    customerVisibilityEnabled: r.customerVisibilityEnabled,
    incompatibleModels: r.incompatibleModels,
    incompatibilityNoteAr: r.incompatibilityNoteAr,
    sqftPerDoorRef: r.sqftPerDoorRef,
    source: r.source as InventoryMaterialCatalogDto["source"],
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapMovementRow(r: InventoryStockMovement): InventoryStockMovementDto {
  return {
    movementId: r.movementId,
    idempotencyKey: r.idempotencyKey,
    materialId: r.materialId,
    movementType: r.movementType as StockMovementType,
    signedDelta: r.signedDelta,
    quantity: r.quantity,
    unit: r.unit,
    previousBalance: r.previousBalance,
    resultingBalance: r.resultingBalance,
    orderId: r.orderId,
    documentId: r.documentId,
    supplierName: r.supplierName,
    relatedMovementId: r.relatedMovementId,
    legacyLabelAr: r.legacyLabelAr,
    legacyInterpretation:
      (r.legacyInterpretation as LegacyMovementInterpretation | null) ?? null,
    reasonAr: r.reasonAr,
    notesAr: r.notesAr,
    actorId: r.actorId,
    actorName: r.actorName,
    actorRole: r.actorRole,
    source: r.source as InventoryStockMovementDto["source"],
    createdAt: r.createdAt.toISOString(),
  };
}

function mapReservationRow(
  r: InventoryReservationEvent
): InventoryReservationEventDto {
  return {
    eventId: r.eventId,
    idempotencyKey: r.idempotencyKey,
    reservationId: r.reservationId,
    materialId: r.materialId,
    orderId: r.orderId,
    eventType: r.eventType as InventoryReservationEventDto["eventType"],
    signedReservationDelta: r.signedReservationDelta,
    shortageDelta: r.shortageDelta,
    quantity: r.quantity,
    unit: r.unit,
    relatedApprovalId: r.relatedApprovalId,
    relatedRevisionId: r.relatedRevisionId,
    relatedIssueOrderId: r.relatedIssueOrderId,
    relatedMovementId: r.relatedMovementId,
    reasonAr: r.reasonAr,
    actorId: r.actorId,
    actorName: r.actorName,
    actorRole: r.actorRole,
    source: r.source as InventoryReservationEventDto["source"],
    createdAt: r.createdAt.toISOString(),
  };
}

function mapIssueOrderRow(r: InventoryIssueOrder): InventoryIssueOrderDto {
  return {
    issueOrderId: r.issueOrderId,
    orderId: r.orderId,
    customerName: r.customerName,
    specVersion: r.specVersion,
    responsibleAr: r.responsibleAr,
    notesAr: r.notesAr,
    isCancelled: r.isCancelled,
    cancelReasonAr: r.cancelReasonAr,
    cancelledAt: r.cancelledAt ? r.cancelledAt.toISOString() : null,
    items: Array.isArray(r.itemsJson)
      ? (r.itemsJson as unknown as InventoryIssueOrderItemDto[])
      : [],
    relatedMovementIds: r.relatedMovementIds,
    source: r.source as InventoryIssueOrderDto["source"],
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapStocktakeRow(
  r: InventoryStocktakeAdjustment
): InventoryStocktakeAdjustmentDto {
  return {
    adjustmentId: r.adjustmentId,
    materialId: r.materialId,
    recordedQuantity: r.recordedQuantity,
    countedQuantity: r.countedQuantity,
    difference: r.difference,
    reasonCode: r.reasonCode as StocktakeReasonCode,
    reasonAr: r.reasonAr,
    notesAr: r.notesAr,
    hadReservationConflict: r.hadReservationConflict,
    conflictResolutionAr: r.conflictResolutionAr,
    relatedMovementId: r.relatedMovementId,
    actorId: r.actorId,
    actorName: r.actorName,
    actorRole: r.actorRole,
    source: r.source as InventoryStocktakeAdjustmentDto["source"],
    createdAt: r.createdAt.toISOString(),
  };
}

function mapAuditRow(r: InventoryAuditEvent): InventoryAuditEventDto {
  return {
    eventId: r.eventId,
    eventType: r.eventType,
    entityType: r.entityType,
    entityId: r.entityId,
    actorId: r.actorId,
    actorName: r.actorName,
    actorRole: r.actorRole,
    beforeValueAr: r.beforeValueAr,
    afterValueAr: r.afterValueAr,
    reasonAr: r.reasonAr,
    details:
      r.detailsJson && typeof r.detailsJson === "object"
        ? (r.detailsJson as Record<string, unknown>)
        : null,
    source: r.source as InventoryAuditEventDto["source"],
    occurredAt: r.occurredAt.toISOString(),
  };
}

async function loadRawInventoryData(): Promise<{
  config: InventorySystemConfigDto;
  materials: InventoryMaterialCatalogDto[];
  stockMovements: InventoryStockMovementDto[];
  reservationEvents: InventoryReservationEventDto[];
  issueOrders: InventoryIssueOrderDto[];
  stocktakeAdjustments: InventoryStocktakeAdjustmentDto[];
  auditEvents: InventoryAuditEventDto[];
}> {
  await ensureInventorySeeded();

  const [cfgRow, matRows, movRows, rsvRows, issRows, stkRows, audRows] =
    await Promise.all([
      prisma.inventorySystemConfig.findUnique({ where: { id: "singleton" } }),
      prisma.inventoryCatalogItem.findMany({ orderBy: { materialId: "asc" } }),
      prisma.inventoryStockMovement.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.inventoryReservationEvent.findMany({
        orderBy: { createdAt: "desc" },
      }),
      prisma.inventoryIssueOrder.findMany({ orderBy: { createdAt: "desc" } }),
      prisma.inventoryStocktakeAdjustment.findMany({
        orderBy: { createdAt: "desc" },
      }),
      prisma.inventoryAuditEvent.findMany({
        orderBy: { occurredAt: "desc" },
        take: 150,
      }),
    ]);

  const config: InventorySystemConfigDto = cfgRow
    ? {
        unavailableFilmDisplayMode:
          cfgRow.unavailableFilmDisplayMode === "HIDE_FROM_CONFIGURATOR"
            ? "HIDE_FROM_CONFIGURATOR"
            : "SHOW_UNAVAILABLE_BADGE",
        allowPartialAllocationOnShortage:
          cfgRow.allowPartialAllocationOnShortage,
        allowAdminNegativeAvailableOverride:
          cfgRow.allowAdminNegativeAvailableOverride,
      }
    : DEFAULT_INVENTORY_CONFIG;

  return {
    config,
    materials: matRows.map(mapCatalogRow),
    stockMovements: movRows.map(mapMovementRow),
    reservationEvents: rsvRows.map(mapReservationRow),
    issueOrders: issRows.map(mapIssueOrderRow),
    stocktakeAdjustments: stkRows.map(mapStocktakeRow),
    auditEvents: audRows.map(mapAuditRow),
  };
}

/**
 * Public sanitized decorative film availability helper for Screen 03 (/configurator)
 * and external roles (distributor/customer) — NEVER exposes internal stock ledger!
 */
export async function getPublicFilmAvailabilityForConfigurator(): Promise<{
  unavailableDisplayMode: UnavailableFilmDisplayMode;
  finishes: PublicFilmAvailabilityItem[];
}> {
  const raw = await loadRawInventoryData();
  const { balances } = computeAllMaterialBalances({
    materials: raw.materials,
    stockMovements: raw.stockMovements,
    reservationEvents: raw.reservationEvents,
  });
  const films = computeFilmAvailabilities(balances);
  return {
    unavailableDisplayMode: raw.config.unavailableFilmDisplayMode,
    finishes: buildPublicFilmAvailabilityList(films, raw.config),
  };
}

/**
 * Mirror physical stock & reorder point updates softly to legacy Executive Dashboard `InventoryMaterial`
 * when matching material codes exist (never fails Screen 14 if codes differ).
 */
async function syncMaterialToExecutiveDashboard(
  material: InventoryMaterialCatalogDto,
  newOnHand: number
): Promise<void> {
  const codesToMatch = [material.code, ...material.legacyAliasCodes];
  try {
    await prisma.inventoryMaterial.updateMany({
      where: { materialCode: { in: codesToMatch } },
      data: {
        currentStock: newOnHand,
        reorderPoint: material.reorderPoint,
      },
    });
  } catch {
    // Non-blocking secondary mirror
  }
}

export async function getInventoryWorkspace(
  role: InventoryRoleKey
): Promise<InventoryWorkspaceResponse> {
  const roleMeta = INVENTORY_ROLES[role] ?? INVENTORY_ROLES.warehouse_manager;
  const raw = await loadRawInventoryData();

  const { balances } = computeAllMaterialBalances({
    materials: raw.materials,
    stockMovements: raw.stockMovements,
    reservationEvents: raw.reservationEvents,
  });
  const films = computeFilmAvailabilities(balances);
  const publicFilmAvailability = buildPublicFilmAvailabilityList(
    films,
    raw.config
  );

  // SERVER-SIDE RBAC ENFORCEMENT (Section 34 + AGENTS.md Invariant #5):
  // External roles (distributor / customer) NEVER receive internal stock records, ledger, or audit trail!
  if (!roleMeta.canViewInternalInventory) {
    return {
      schemaVersion: INVENTORY_SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      role: roleMeta.key,
      restrictedExternalRole: true,
      config: raw.config,
      materials: [],
      stockMovements: [],
      reservationEvents: [],
      issueOrders: [],
      stocktakeAdjustments: [],
      auditEvents: [],
      publicFilmAvailability,
    };
  }

  return {
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    role: roleMeta.key,
    restrictedExternalRole: false,
    config: raw.config,
    materials: raw.materials,
    stockMovements: raw.stockMovements,
    reservationEvents: raw.reservationEvents,
    issueOrders: raw.issueOrders,
    stocktakeAdjustments: raw.stocktakeAdjustments,
    auditEvents: raw.auditEvents,
    publicFilmAvailability,
  };
}

/**
 * Acquires deterministic PostgreSQL row-level `FOR UPDATE` locks on the specified
 * `InventoryCatalogItem` rows (sorted by `materialId` to prevent deadlocks) inside
 * an active `$transaction` and recomputes exact authoritative stock & reservation
 * balances strictly from post-lock database state (P1-4 atomic concurrency guard).
 */
async function loadLockedMaterialBalancesInTx(
  tx: Prisma.TransactionClient,
  materialIds: string[]
) {
  const uniqueSorted = [...new Set(materialIds)].sort();
  if (uniqueSorted.length > 0) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "InventoryCatalogItem"
      WHERE "materialId" IN (${Prisma.join(uniqueSorted)})
      ORDER BY "materialId" ASC
      FOR UPDATE
    `;
  }

  const [materialRows, movementRows, reservationRows] = await Promise.all([
    tx.inventoryCatalogItem.findMany({
      where: { materialId: { in: uniqueSorted } },
    }),
    tx.inventoryStockMovement.findMany({
      where: { materialId: { in: uniqueSorted } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    tx.inventoryReservationEvent.findMany({
      where: { materialId: { in: uniqueSorted } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ]);

  const materials = materialRows.map(mapCatalogRow);
  const stockMovements = movementRows.map(mapMovementRow);
  const reservationEvents = reservationRows.map(mapReservationRow);

  return computeAllMaterialBalances({
    materials,
    stockMovements,
    reservationEvents,
  });
}

export async function executeInventoryAction(
  payload: InventoryActionPayload
): Promise<{
  workspace: InventoryWorkspaceResponse;
  messageAr: string;
  meta?: Record<string, unknown>;
}> {
  const roleMeta = INVENTORY_ROLES[payload.role];
  if (!roleMeta) {
    throw new InventoryServiceError("دور المستخدم غير معروف.", 400);
  }

  if (!roleMeta.canViewInternalInventory) {
    throw new InventoryServiceError(
      `الدور (${roleMeta.titleAr}) لا يمتلك صلاحية الوصول أو التعديل على عمليات المستودع الداخلي.`,
      403,
      "RBAC_EXTERNAL_FORBIDDEN"
    );
  }

  // Handle Reset Demo Data
  if (payload.action === "RESET_DEMO_DATA") {
    if (!roleMeta.canResetDemo) {
      throw new InventoryServiceError(
        `الدور (${roleMeta.titleAr}) لا يمتلك صلاحية إعادة تعيين بيانات المحاكاة.`,
        403
      );
    }
    await seedInventoryData(prisma, true);
    const workspace = await getInventoryWorkspace(payload.role);
    return {
      workspace,
      messageAr:
        "تمت إعادة تعيين جميع المواد والأرصدة والحجوزات وأوامر الصرف للبيانات المرجعية القياسية بنجاح.",
    };
  }

  const raw = await loadRawInventoryData();
  const { balanceById, reservationsByOrderMaterial } =
    computeAllMaterialBalances({
      materials: raw.materials,
      stockMovements: raw.stockMovements,
      reservationEvents: raw.reservationEvents,
    });

  // Helper to record rejected action audit log when applicable
  const recordRejectedAudit = async (
    entityType: string,
    entityId: string,
    reasonAr: string
  ) => {
    await prisma.inventoryAuditEvent.create({
      data: {
        eventId: makeCode("INV-AUD"),
        eventType: "ACTION_REJECTED",
        entityType,
        entityId,
        actorId: roleMeta.actorId,
        actorName: roleMeta.actorName,
        actorRole: roleMeta.titleAr,
        reasonAr,
        detailsJson: Prisma.JsonNull,
        source: "LIVE",
      },
    });
  };

  switch (payload.action) {
    // =========================================================================
    // 1. RECORD SUPPLY RECEIPT (SECTION 20)
    // =========================================================================
    case "RECORD_SUPPLY_RECEIPT": {
      if (!roleMeta.canRecordSupply) {
        await recordRejectedAudit(
          "MATERIAL",
          payload.materialId,
          `محاولة مرفوضة لتسجيل توريد بواسطة ${roleMeta.titleAr}.`
        );
        throw new InventoryServiceError(
          `تسجيل استلام التوريدات صلاحية مخصصة لمسؤول المستودع أو مدير المصنع (الدور الحالي: ${roleMeta.titleAr}).`,
          403
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const dup = await prisma.inventoryStockMovement.findUnique({
          where: { idempotencyKey: payload.idempotencyKey.trim() },
        });
        if (dup) {
          throw new InventoryServiceError(
            `تم تنفيذ عملية التوريد هذه مسبقاً (معرف الحركة ${dup.movementId}) — تم منع التكرار تلقائياً.`,
            409,
            "DUPLICATE_IDEMPOTENCY_KEY"
          );
        }
      }

      const bal = balanceById.get(payload.materialId);
      if (!bal) {
        throw new InventoryServiceError("المادة المحددة غير موجودة في كتالوج المخزون.", 404);
      }

      const qtyCheck = validateQuantityForUnit({
        quantity: payload.quantity,
        unit: bal.material.unit,
        unitKind: bal.material.unitKind,
        decimalPrecision: bal.material.decimalPrecision,
      });
      if (!qtyCheck.ok) {
        throw new InventoryServiceError(qtyCheck.errorAr ?? "كمية التوريد غير صالحة.", 400);
      }

      const movementId = makeCode("MOV-SUP");
      const createdAt = payload.receivedAt ? new Date(payload.receivedAt) : new Date();
      if (Number.isNaN(createdAt.getTime())) {
        throw new InventoryServiceError("تاريخ الاستلام غير صالح.", 400);
      }

      const txResult = await prisma.$transaction(async (tx) => {
        const locked = await loadLockedMaterialBalancesInTx(tx, [
          payload.materialId,
        ]);
        const lockedBal = locked.balanceById.get(payload.materialId);
        if (!lockedBal) {
          throw new InventoryServiceError(
            "المادة المحددة غير موجودة في كتالوج المخزون.",
            404
          );
        }

        if (payload.idempotencyKey?.trim()) {
          const dupInTx = await tx.inventoryStockMovement.findUnique({
            where: { idempotencyKey: payload.idempotencyKey.trim() },
          });
          if (dupInTx) {
            throw new InventoryServiceError(
              `تم تنفيذ عملية التوريد هذه مسبقاً (معرف الحركة ${dupInTx.movementId}) — تم منع التكرار تلقائياً.`,
              409,
              "DUPLICATE_IDEMPOTENCY_KEY"
            );
          }
        }

        const prevBalance = lockedBal.onHand;
        const resultingBalance = roundQty(
          prevBalance + qtyCheck.normalized,
          lockedBal.material.decimalPrecision
        );

        await tx.inventoryStockMovement.create({
          data: {
            movementId,
            idempotencyKey: payload.idempotencyKey?.trim() || null,
            materialId: lockedBal.material.materialId,
            movementType: "SUPPLY_RECEIPT",
            signedDelta: qtyCheck.normalized,
            quantity: qtyCheck.normalized,
            unit: lockedBal.material.unit,
            previousBalance: prevBalance,
            resultingBalance,
            orderId: null,
            documentId: payload.referenceDoc?.trim() || makeCode("SUP"),
            supplierName: payload.supplierName?.trim() || null,
            relatedMovementId: null,
            legacyLabelAr: null,
            legacyInterpretation: null,
            reasonAr: `استلام توريد مواد موثق${payload.supplierName?.trim() ? ` من ${payload.supplierName.trim()}` : ""}`,
            notesAr: payload.notesAr?.trim() || null,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            source: "LIVE",
            createdAt,
          },
        });

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "SUPPLY_RECORDED",
            entityType: "MATERIAL",
            entityId: lockedBal.material.materialId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `فعلي: ${formatQty(prevBalance, lockedBal.material.unitKind)} ${lockedBal.material.unit}`,
            afterValueAr: `فعلي: ${formatQty(resultingBalance, lockedBal.material.unitKind)} ${lockedBal.material.unit} (+${formatQty(qtyCheck.normalized, lockedBal.material.unitKind)})`,
            reasonAr: payload.notesAr?.trim() || "استلام توريد مواد موثق في المستودع.",
            detailsJson: {
              movementId,
              supplierName: payload.supplierName?.trim() || null,
              referenceDoc: payload.referenceDoc?.trim() || null,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });

        return { lockedBal, resultingBalance };
      });

      await syncMaterialToExecutiveDashboard(
        txResult.lockedBal.material,
        txResult.resultingBalance
      );
      await syncInventoryBalanceToWorkOrderStock({
        materialId: txResult.lockedBal.material.materialId,
        materialNameAr: txResult.lockedBal.material.nameAr,
        legacyAliasCodes: txResult.lockedBal.material.legacyAliasCodes,
        onHandQty: txResult.resultingBalance,
        reservedQty: txResult.lockedBal.reserved,
        incomingQty: txResult.lockedBal.material.incomingQty,
        eventKind: "SUPPLY_RECEIPT",
        actorName: roleMeta.actorName,
        actorRoleLabelAr: roleMeta.titleAr,
        noteAr: `استلام توريد +${formatQty(qtyCheck.normalized, txResult.lockedBal.material.unitKind)} ${txResult.lockedBal.material.unit} (${movementId}).`,
      });

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم تسجيل توريد +${formatQty(qtyCheck.normalized, txResult.lockedBal.material.unitKind)} ${txResult.lockedBal.material.unit} من «${txResult.lockedBal.material.nameAr}» (${movementId}) وتحديث الرصيد الفعلي والمتاح والتنبيهات.`,
        meta: { movementId, resultingBalance: txResult.resultingBalance },
      };
    }

    // =========================================================================
    // 2. RECORD STOCKTAKE ADJUSTMENT (SECTION 21)
    // =========================================================================
    case "RECORD_STOCKTAKE_ADJUSTMENT": {
      if (!roleMeta.canPerformStocktake) {
        await recordRejectedAudit(
          "MATERIAL",
          payload.materialId,
          `محاولة مرفوضة لتسجيل تسوية جرد بواسطة ${roleMeta.titleAr}.`
        );
        throw new InventoryServiceError(
          `تسوية الجرد غير مصرح بها للدور الحالي (${roleMeta.titleAr}).`,
          403
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const dup = await prisma.inventoryStocktakeAdjustment.findUnique({
          where: { idempotencyKey: payload.idempotencyKey.trim() },
        });
        if (dup) {
          throw new InventoryServiceError(
            `تم تنفيذ تسوية الجرد هذه مسبقاً (${dup.adjustmentId}) — تم منع التكرار.`,
            409,
            "DUPLICATE_IDEMPOTENCY_KEY"
          );
        }
      }

      const bal = balanceById.get(payload.materialId);
      if (!bal) {
        throw new InventoryServiceError("المادة المحددة غير موجودة.", 404);
      }

      const countedCheck = validateQuantityForUnit({
        quantity: payload.countedQuantity,
        unit: bal.material.unit,
        unitKind: bal.material.unitKind,
        decimalPrecision: bal.material.decimalPrecision,
        allowZero: true,
      });
      if (!countedCheck.ok) {
        throw new InventoryServiceError(
          countedCheck.errorAr ?? "الكمية المعدودة فعلياً غير صالحة.",
          400
        );
      }

      const reasonOpt = STOCKTAKE_REASON_OPTIONS.find(
        (r) => r.code === payload.reasonCode
      );
      if (!reasonOpt) {
        throw new InventoryServiceError("يجب اختيار سبب إلزامي لتسوية الجرد.", 400);
      }
      const detailText = payload.reasonDetailAr?.trim() ?? "";
      if (payload.reasonCode === "OTHER" && detailText.length < 5) {
        throw new InventoryServiceError(
          "عند اختيار «سبب آخر»، يجب كتابة شرح واضح لا يقل عن 5 أحرف.",
          400
        );
      }

      const diff = roundQty(
        countedCheck.normalized - bal.onHand,
        bal.material.decimalPrecision
      );
      if (diff === 0) {
        throw new InventoryServiceError(
          "الكمية المعدودة مطابقة تماماً للرصيد المسجل — لا حاجة لإنشاء حركة تسوية.",
          400
        );
      }

      // CRITICAL RESERVATION CONFLICT GUARD (Section 21):
      // If negative adjustment makes resulting On-Hand < active Reserved!
      const hasReservationConflict = countedCheck.normalized < bal.reserved;
      if (hasReservationConflict) {
        if (!roleMeta.canApproveStocktakeConflict) {
          await recordRejectedAudit(
            "MATERIAL",
            bal.material.materialId,
            `منع تسوية جرد سالبة (${diff}) تتعارض مع الحجوزات النشطة (${bal.reserved}) للمادة ${bal.material.code}.`
          );
          throw new InventoryServiceError(
            `تعارض مع الحجوزات النشطة: الكمية المعدودة (${formatQty(countedCheck.normalized, bal.material.unitKind)} ${bal.material.unit}) أقل من المحجوز للطلبات (${formatQty(bal.reserved, bal.material.unitKind)} ${bal.material.unit}). لا يُسمح بتأكيد التسوية في المسار العادي أو تحرير الحجوزات صامتاً — يتطلب الأمر معالجة إدارية موثقة من مدير المصنع.`,
            409,
            "STOCKTAKE_RESERVATION_CONFLICT",
            {
              recordedOnHand: bal.onHand,
              countedQuantity: countedCheck.normalized,
              activeReserved: bal.reserved,
              shortfall: roundQty(bal.reserved - countedCheck.normalized, bal.material.decimalPrecision),
            }
          );
        }

        if (
          !payload.confirmReservationConflictOverride ||
          (payload.conflictResolutionAr?.trim().length ?? 0) < 6
        ) {
          throw new InventoryServiceError(
            `تعارض مع الحجوزات النشطة (${formatQty(bal.reserved, bal.material.unitKind)} ${bal.material.unit}): لتأكيد الجرد كمدير مصنع، يجب الإقرار الصريح بوجود التعارض وكتابة قرار المعالجة الإدارية (6 أحرف على الأقل) دون تحرير الحجوزات صامتاً.`,
            409,
            "STOCKTAKE_CONFLICT_NEEDS_ADMIN_DECISION",
            {
              recordedOnHand: bal.onHand,
              countedQuantity: countedCheck.normalized,
              activeReserved: bal.reserved,
            }
          );
        }
      }

      const movementId = makeCode("MOV-STK");
      const adjustmentId = makeCode("STK-ADJ");
      const fullReasonAr =
        detailText.length > 0
          ? `${reasonOpt.labelAr}: ${detailText}`
          : reasonOpt.labelAr;
      const createdAt = payload.stocktakeDate
        ? new Date(payload.stocktakeDate)
        : new Date();

      const txStocktake = await prisma.$transaction(async (tx) => {
        const locked = await loadLockedMaterialBalancesInTx(tx, [
          payload.materialId,
        ]);
        const lockedBal = locked.balanceById.get(payload.materialId);
        if (!lockedBal) {
          throw new InventoryServiceError("المادة المحددة غير موجودة.", 404);
        }

        if (payload.idempotencyKey?.trim()) {
          const dupInTx = await tx.inventoryStocktakeAdjustment.findUnique({
            where: { idempotencyKey: payload.idempotencyKey.trim() },
          });
          if (dupInTx) {
            throw new InventoryServiceError(
              `تم تنفيذ تسوية الجرد هذه مسبقاً (${dupInTx.adjustmentId}) — تم منع التكرار.`,
              409,
              "DUPLICATE_IDEMPOTENCY_KEY"
            );
          }
        }

        const lockedDiff = roundQty(
          countedCheck.normalized - lockedBal.onHand,
          lockedBal.material.decimalPrecision
        );
        if (lockedDiff === 0) {
          throw new InventoryServiceError(
            "الكمية المعدودة مطابقة تماماً للرصيد المسجل — لا حاجة لإنشاء حركة تسوية.",
            400
          );
        }

        const lockedConflict = countedCheck.normalized < lockedBal.reserved;
        if (lockedConflict && !roleMeta.canApproveStocktakeConflict) {
          throw new InventoryServiceError(
            `تعارض مع الحجوزات النشطة: الكمية المعدودة (${formatQty(countedCheck.normalized, lockedBal.material.unitKind)} ${lockedBal.material.unit}) أقل من المحجوز للطلبات (${formatQty(lockedBal.reserved, lockedBal.material.unitKind)} ${lockedBal.material.unit}).`,
            409,
            "STOCKTAKE_RESERVATION_CONFLICT"
          );
        }

        const lockedMovementType: StockMovementType =
          lockedDiff > 0 ? "STOCKTAKE_POSITIVE" : "STOCKTAKE_NEGATIVE";

        await tx.inventoryStockMovement.create({
          data: {
            movementId,
            idempotencyKey: payload.idempotencyKey?.trim()
              ? `MOV-${payload.idempotencyKey.trim()}`
              : null,
            materialId: lockedBal.material.materialId,
            movementType: lockedMovementType,
            signedDelta: lockedDiff,
            quantity: Math.abs(lockedDiff),
            unit: lockedBal.material.unit,
            previousBalance: lockedBal.onHand,
            resultingBalance: countedCheck.normalized,
            orderId: null,
            documentId: adjustmentId,
            supplierName: null,
            relatedMovementId: null,
            legacyLabelAr: null,
            legacyInterpretation: null,
            reasonAr: fullReasonAr,
            notesAr: payload.notesAr?.trim() || null,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            source: "LIVE",
            createdAt: Number.isNaN(createdAt.getTime()) ? new Date() : createdAt,
          },
        });

        await tx.inventoryStocktakeAdjustment.create({
          data: {
            adjustmentId,
            idempotencyKey: payload.idempotencyKey?.trim() || null,
            materialId: lockedBal.material.materialId,
            recordedQuantity: lockedBal.onHand,
            countedQuantity: countedCheck.normalized,
            difference: lockedDiff,
            reasonCode: payload.reasonCode,
            reasonAr: fullReasonAr,
            notesAr: payload.notesAr?.trim() || null,
            hadReservationConflict: lockedConflict,
            conflictResolutionAr: lockedConflict
              ? payload.conflictResolutionAr?.trim() || null
              : null,
            relatedMovementId: movementId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            source: "LIVE",
          },
        });

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "STOCKTAKE_RECORDED",
            entityType: "MATERIAL",
            entityId: lockedBal.material.materialId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `المسجل: ${formatQty(lockedBal.onHand, lockedBal.material.unitKind)} ${lockedBal.material.unit}`,
            afterValueAr: `المعدود: ${formatQty(countedCheck.normalized, lockedBal.material.unitKind)} ${lockedBal.material.unit} (فرق ${lockedDiff > 0 ? "+" : ""}${formatQty(lockedDiff, lockedBal.material.unitKind)})`,
            reasonAr: fullReasonAr,
            detailsJson: {
              adjustmentId,
              movementId,
              hadReservationConflict: lockedConflict,
              conflictResolutionAr: payload.conflictResolutionAr?.trim() || null,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });

        return {
          lockedBal,
          lockedDiff,
          lockedConflict,
        };
      });

      await syncMaterialToExecutiveDashboard(
        txStocktake.lockedBal.material,
        countedCheck.normalized
      );

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم تسجيل تسوية جرد ${txStocktake.lockedDiff > 0 ? "موجبة" : "سالبة"} (${txStocktake.lockedDiff > 0 ? "+" : ""}${formatQty(txStocktake.lockedDiff, txStocktake.lockedBal.material.unitKind)} ${txStocktake.lockedBal.material.unit}) للمادة «${txStocktake.lockedBal.material.nameAr}» بحركة جديدة (${movementId}) مع الحفاظ الكامل على القيود السابقة.`,
        meta: {
          movementId,
          adjustmentId,
          difference: txStocktake.lockedDiff,
          hadReservationConflict: txStocktake.lockedConflict,
        },
      };
    }

    // =========================================================================
    // 3. EXECUTE PHYSICAL MATERIAL ISSUE (FULL OR PARTIAL — SECTION 27)
    // =========================================================================
    case "EXECUTE_MATERIAL_ISSUE": {
      if (!roleMeta.canExecuteIssue) {
        await recordRejectedAudit(
          "ISSUE_ORDER",
          payload.issueOrderId,
          `محاولة مرفوضة لتنفيذ صرف فعلي بواسطة ${roleMeta.titleAr}.`
        );
        throw new InventoryServiceError(
          `تنفيذ الصرف الفعلي من المستودع مخصص لمسؤول المستودع أو مدير المصنع فقط (الدور الحالي: ${roleMeta.titleAr}).`,
          403
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const dup = await prisma.inventoryStockMovement.findFirst({
          where: {
            idempotencyKey: { startsWith: `${payload.idempotencyKey.trim()}::` },
          },
        });
        if (dup) {
          throw new InventoryServiceError(
            "تم تنفيذ عملية الصرف هذه مسبقاً — تم منع الصرف المكرر تلقائياً.",
            409,
            "DUPLICATE_IDEMPOTENCY_KEY"
          );
        }
      }

      const validLines = payload.lines.filter((l) => l.quantity > 0);
      if (validLines.length === 0) {
        throw new InventoryServiceError(
          "يجب إدخال كمية صرف موجبة لبند واحد على الأقل.",
          400
        );
      }

      const seenLineMat = new Set<string>();
      for (const reqLine of validLines) {
        if (seenLineMat.has(reqLine.materialId)) {
          throw new InventoryServiceError(
            `تكرار المادة ${reqLine.materialId} داخل نفس طلب الصرف.`,
            400
          );
        }
        seenLineMat.add(reqLine.materialId);
      }

      const issuedAt = payload.issuedAt ? new Date(payload.issuedAt) : new Date();
      const validIssuedAt = Number.isNaN(issuedAt.getTime()) ? new Date() : issuedAt;
      const requestedMatIds = [...seenLineMat].sort();

      // ATOMIC ROW-LOCKED TRANSACTION (P1-4):
      // Locks BOTH the issue order AND all involved material catalog rows in sorted order
      // BEFORE reading live onHand/reserved/issuedQuantity — eliminating double-deduction
      // and negative-stock races under concurrent issue requests!
      const txResult = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`
          SELECT "id"
          FROM "InventoryIssueOrder"
          WHERE "issueOrderId" = ${payload.issueOrderId}
          FOR UPDATE
        `;

        const locked = await loadLockedMaterialBalancesInTx(tx, requestedMatIds);

        if (payload.idempotencyKey?.trim()) {
          const dupInTx = await tx.inventoryStockMovement.findFirst({
            where: {
              idempotencyKey: {
                startsWith: `${payload.idempotencyKey.trim()}::`,
              },
            },
          });
          if (dupInTx) {
            throw new InventoryServiceError(
              "تم تنفيذ عملية الصرف هذه مسبقاً — تم منع الصرف المكرر تلقائياً.",
              409,
              "DUPLICATE_IDEMPOTENCY_KEY"
            );
          }
        }

        const issueRow = await tx.inventoryIssueOrder.findUnique({
          where: { issueOrderId: payload.issueOrderId },
        });
        if (!issueRow) {
          throw new InventoryServiceError("أمر الصرف المحدد غير موجود.", 404);
        }
        if (issueRow.isCancelled) {
          throw new InventoryServiceError(
            "لا يمكن تنفيذ صرف على أمر صرف ملغى.",
            409
          );
        }

        const items = (
          Array.isArray(issueRow.itemsJson) ? issueRow.itemsJson : []
        ) as unknown as InventoryIssueOrderItemDto[];

        const prepared: Array<{
          itemIdx: number;
          item: InventoryIssueOrderItemDto;
          bal: NonNullable<ReturnType<typeof locked.balanceById.get>>;
          qty: number;
          reservationConsumeQty: number;
          newOnHand: number;
          movementId: string;
        }> = [];

        for (const reqLine of validLines) {
          const itemIdx = items.findIndex(
            (i) => i.materialId === reqLine.materialId
          );
          if (itemIdx < 0) {
            throw new InventoryServiceError(
              `المادة ${reqLine.materialId} غير مدرجة ضمن أمر الصرف ${issueRow.issueOrderId}.`,
              400
            );
          }
          const item = items[itemIdx]!;
          const bal = locked.balanceById.get(item.materialId);
          if (!bal) {
            throw new InventoryServiceError(
              `المادة ${item.materialId} غير موجودة.`,
              404
            );
          }

          const qtyCheck = validateQuantityForUnit({
            quantity: reqLine.quantity,
            unit: bal.material.unit,
            unitKind: bal.material.unitKind,
            decimalPrecision: bal.material.decimalPrecision,
          });
          if (!qtyCheck.ok) {
            throw new InventoryServiceError(
              qtyCheck.errorAr ?? "كمية الصرف غير صالحة.",
              400
            );
          }

          const remaining = roundQty(
            Math.max(0, item.requiredQuantity - item.issuedQuantity),
            bal.material.decimalPrecision
          );
          if (remaining <= 0) {
            throw new InventoryServiceError(
              `تم صرف كامل الكمية المطلوبة مسبقاً للمادة «${item.materialNameAr}» — لا يُسمح بصرف الكمية نفسها مرتين.`,
              409,
              "ALREADY_FULLY_ISSUED"
            );
          }
          if (qtyCheck.normalized > remaining) {
            throw new InventoryServiceError(
              `الكمية المطلوب صرفها (${formatQty(qtyCheck.normalized, bal.material.unitKind)}) تتجاوز المتبقي للصرف (${formatQty(remaining, bal.material.unitKind)} ${bal.material.unit}) للمادة «${item.materialNameAr}».`,
              409,
              "EXCEEDS_REMAINING_ISSUE_QTY"
            );
          }
          if (qtyCheck.normalized > bal.onHand) {
            throw new InventoryServiceError(
              `الكمية المطلوب صرفها (${formatQty(qtyCheck.normalized, bal.material.unitKind)}) تتجاوز الرصيد الفعلي (${formatQty(bal.onHand, bal.material.unitKind)} ${bal.material.unit}) للمادة «${item.materialNameAr}».`,
              409,
              "INSUFFICIENT_ON_HAND"
            );
          }

          const orderRes = locked.reservationsByOrderMaterial.get(
            `${issueRow.orderId}::${item.materialId}`
          );
          const orderReservedQty = orderRes?.reservedQty ?? 0;
          const maxPool = roundQty(
            orderReservedQty + Math.max(0, bal.available),
            bal.material.decimalPrecision
          );
          if (qtyCheck.normalized > maxPool) {
            throw new InventoryServiceError(
              `لا يمكن صرف ${formatQty(qtyCheck.normalized, bal.material.unitKind)} ${bal.material.unit} من «${item.materialNameAr}» دون المساس بحجوزات طلبات أخرى (المتاح للصرف لهذا الطلب: ${formatQty(maxPool, bal.material.unitKind)}).`,
              409,
              "INSUFFICIENT_UNRESERVED_POOL"
            );
          }

          const reservationConsumeQty = roundQty(
            Math.min(qtyCheck.normalized, orderReservedQty),
            bal.material.decimalPrecision
          );
          const newOnHand = roundQty(
            bal.onHand - qtyCheck.normalized,
            bal.material.decimalPrecision
          );
          if (newOnHand < 0) {
            throw new InventoryServiceError(
              `تم حظر الصرف تلقائياً لأن الرصيد الفعلي للمادة «${item.materialNameAr}» سيصبح سالباً.`,
              409,
              "NEGATIVE_STOCK_BLOCKED"
            );
          }

          prepared.push({
            itemIdx,
            item,
            bal,
            qty: qtyCheck.normalized,
            reservationConsumeQty,
            newOnHand,
            movementId: makeCode("MOV-ISS"),
          });
        }

        const updatedItems = items.map((i) => ({ ...i }));
        const addedMovIds: string[] = [];

        for (const p of prepared) {
          addedMovIds.push(p.movementId);
          // 1. Append physical PRODUCTION_ISSUE movement
          await tx.inventoryStockMovement.create({
            data: {
              movementId: p.movementId,
              idempotencyKey: payload.idempotencyKey?.trim()
                ? `${payload.idempotencyKey.trim()}::${p.item.materialId}`
                : null,
              materialId: p.item.materialId,
              movementType: "PRODUCTION_ISSUE",
              signedDelta: -p.qty,
              quantity: p.qty,
              unit: p.bal.material.unit,
              previousBalance: p.bal.onHand,
              resultingBalance: p.newOnHand,
              orderId: issueRow.orderId,
              documentId: issueRow.issueOrderId,
              supplierName: null,
              relatedMovementId: null,
              legacyLabelAr: null,
              legacyInterpretation: null,
              reasonAr: `صرف فعلي للإنتاج بموجب أمر الصرف ${issueRow.issueOrderId}`,
              notesAr: payload.notesAr?.trim() || null,
              actorId: roleMeta.actorId,
              actorName: roleMeta.actorName,
              actorRole: roleMeta.titleAr,
              source: "LIVE",
              createdAt: validIssuedAt,
            },
          });

          // 2. Reduce corresponding reservation by consumed amount (so Available stays consistent!)
          if (p.reservationConsumeQty > 0) {
            await tx.inventoryReservationEvent.create({
              data: {
                eventId: makeCode("RSV-ISS"),
                idempotencyKey: payload.idempotencyKey?.trim()
                  ? `RSV-${payload.idempotencyKey.trim()}::${p.item.materialId}`
                  : null,
                reservationId: `RSV-${issueRow.orderId}-${p.item.materialId}`,
                materialId: p.item.materialId,
                orderId: issueRow.orderId,
                eventType: "ISSUE_CONSUMED_RESERVATION",
                signedReservationDelta: -p.reservationConsumeQty,
                shortageDelta: 0,
                quantity: p.reservationConsumeQty,
                unit: p.bal.material.unit,
                relatedApprovalId: null,
                relatedRevisionId: null,
                relatedIssueOrderId: issueRow.issueOrderId,
                relatedMovementId: p.movementId,
                reasonAr: `تخفيض حجز الطلب ${issueRow.orderId} مقابل الصرف الفعلي ${p.movementId} (بدون خصم مزدوج)`,
                actorId: roleMeta.actorId,
                actorName: roleMeta.actorName,
                actorRole: roleMeta.titleAr,
                source: "LIVE",
                createdAt: validIssuedAt,
              },
            });
          }

          // 3. Update issue order item issuedQuantity
          updatedItems[p.itemIdx] = {
            ...updatedItems[p.itemIdx]!,
            issuedQuantity: roundQty(
              updatedItems[p.itemIdx]!.issuedQuantity + p.qty,
              p.bal.material.decimalPrecision
            ),
          };
        }

        await tx.inventoryIssueOrder.update({
          where: { issueOrderId: issueRow.issueOrderId },
          data: {
            itemsJson: updatedItems as unknown as Prisma.InputJsonValue,
            relatedMovementIds: [...issueRow.relatedMovementIds, ...addedMovIds],
          },
        });

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "ISSUE_EXECUTED",
            entityType: "ISSUE_ORDER",
            entityId: issueRow.issueOrderId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `بنود الصرف المطلوبة: ${prepared.length}`,
            afterValueAr: `تم صرف ${prepared.map((p) => `${formatQty(p.qty, p.bal.material.unitKind)} ${p.bal.material.unit} ${p.item.materialCode}`).join("، ")}`,
            reasonAr:
              payload.notesAr?.trim() ||
              `تنفيذ صرف فعلي موثق للأمر ${issueRow.issueOrderId} (الطلب ${issueRow.orderId}).`,
            detailsJson: {
              orderId: issueRow.orderId,
              movementIds: addedMovIds,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });

        return { issueRow, prepared, addedMovIds };
      });

      const { issueRow, prepared, addedMovIds } = txResult;

      for (const p of prepared) {
        await syncMaterialToExecutiveDashboard(p.bal.material, p.newOnHand);
        await syncInventoryBalanceToWorkOrderStock({
          materialId: p.bal.material.materialId,
          materialNameAr: p.bal.material.nameAr,
          legacyAliasCodes: p.bal.material.legacyAliasCodes,
          onHandQty: p.newOnHand,
          reservedQty: Math.max(0, roundQty(p.bal.reserved - p.reservationConsumeQty, p.bal.material.decimalPrecision)),
          incomingQty: p.bal.material.incomingQty,
          orderCode: issueRow.orderId,
          eventKind: "MATERIAL_ISSUED",
          actorName: roleMeta.actorName,
          actorRoleLabelAr: roleMeta.titleAr,
          noteAr: `تنفيذ صرف فعلي للأمر ${issueRow.issueOrderId}.`,
        });
      }

      await syncInventoryIssueExecutionToWorkOrder({
        issueOrderId: issueRow.issueOrderId,
        executedLines: prepared.map((p) => ({
          materialId: p.bal.material.materialId,
          legacyAliasCodes: p.bal.material.legacyAliasCodes,
          quantity: p.qty,
        })),
        actorName: roleMeta.actorName,
        actorRoleLabelAr: roleMeta.titleAr,
      });

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم تنفيذ الصرف الفعلي لعدد ${prepared.length} بند ضمن أمر الصرف ${issueRow.issueOrderId} وخفض الرصيد الفعلي والحجز المقابل بتناسق تام.`,
        meta: { movementIds: addedMovIds },
      };
    }

    // =========================================================================
    // 4. COVER SHORTAGE & COMPLETE RESERVATION AFTER SUPPLY (SCENARIO 6)
    // =========================================================================
    case "COVER_ORDER_SHORTAGE": {
      if (!roleMeta.canManageReservations) {
        throw new InventoryServiceError(
          `الدور (${roleMeta.titleAr}) لا يمتلك صلاحية استكمال حجوزات النقص.`,
          403
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const dup = await prisma.inventoryReservationEvent.findFirst({
          where: {
            idempotencyKey: { startsWith: `${payload.idempotencyKey.trim()}::` },
          },
        });
        if (dup) {
          throw new InventoryServiceError(
            "تم تنفيذ تغطية النقص هذه مسبقاً — تم منع التكرار.",
            409
          );
        }
      }

      const issueRow = await prisma.inventoryIssueOrder.findUnique({
        where: { issueOrderId: payload.issueOrderId },
      });
      if (!issueRow || issueRow.isCancelled) {
        throw new InventoryServiceError("أمر الصرف غير موجود أو ملغى.", 404);
      }

      const items = (
        Array.isArray(issueRow.itemsJson) ? issueRow.itemsJson : []
      ) as unknown as InventoryIssueOrderItemDto[];

      const updatedItems = items.map((i) => ({ ...i }));
      const coveredSummary: Array<{
        materialId: string;
        materialNameAr: string;
        unit: string;
        coveredQty: number;
      }> = [];

      for (let idx = 0; idx < updatedItems.length; idx++) {
        const it = updatedItems[idx]!;
        if (payload.materialId && it.materialId !== payload.materialId) continue;
        if (it.shortageQuantity <= 0) continue;

        const bal = balanceById.get(it.materialId);
        if (!bal || bal.available <= 0) continue;

        const coverQty = roundQty(
          Math.min(it.shortageQuantity, bal.available),
          bal.material.decimalPrecision
        );
        if (coverQty <= 0) continue;

        updatedItems[idx] = {
          ...it,
          allocatedQuantity: roundQty(
            it.allocatedQuantity + coverQty,
            bal.material.decimalPrecision
          ),
          shortageQuantity: roundQty(
            Math.max(0, it.shortageQuantity - coverQty),
            bal.material.decimalPrecision
          ),
        };
        coveredSummary.push({
          materialId: it.materialId,
          materialNameAr: it.materialNameAr,
          unit: it.unit,
          coveredQty: coverQty,
        });
      }

      if (coveredSummary.length === 0) {
        throw new InventoryServiceError(
          "لا يوجد رصيد متاح كافٍ حالياً لتغطية النقص المسجل — سجّل توريد مواد أولاً.",
          409
        );
      }

      await prisma.$transaction(async (tx) => {
        for (const c of coveredSummary) {
          await tx.inventoryReservationEvent.create({
            data: {
              eventId: makeCode("RSV-COV"),
              idempotencyKey: payload.idempotencyKey?.trim()
                ? `${payload.idempotencyKey.trim()}::${c.materialId}`
                : null,
              reservationId: `RSV-${issueRow.orderId}-${c.materialId}`,
              materialId: c.materialId,
              orderId: issueRow.orderId,
              eventType: "SHORTAGE_COVERED",
              signedReservationDelta: c.coveredQty,
              shortageDelta: -c.coveredQty,
              quantity: c.coveredQty,
              unit: c.unit,
              relatedApprovalId: null,
              relatedRevisionId: null,
              relatedIssueOrderId: issueRow.issueOrderId,
              relatedMovementId: null,
              reasonAr: `استكمال حجز النقص للطلب ${issueRow.orderId} بعد توفر الرصيد (بدون صرف فعلي تلقائي)`,
              actorId: roleMeta.actorId,
              actorName: roleMeta.actorName,
              actorRole: roleMeta.titleAr,
              source: "LIVE",
            },
          });
        }

        await tx.inventoryIssueOrder.update({
          where: { issueOrderId: issueRow.issueOrderId },
          data: {
            itemsJson: updatedItems as unknown as Prisma.InputJsonValue,
          },
        });

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "SHORTAGE_COVERED",
            entityType: "ISSUE_ORDER",
            entityId: issueRow.issueOrderId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: "نقص تخصيص مفتوح",
            afterValueAr: coveredSummary
              .map((c) => `+${c.coveredQty} ${c.unit} ${c.materialNameAr}`)
              .join("، "),
            reasonAr: `تغطية النقص واستكمال الحجز لأمر الصرف ${issueRow.issueOrderId} دون خصم رصيد فعلي.`,
            detailsJson: { orderId: issueRow.orderId, coveredSummary } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });
      });

      for (const c of coveredSummary) {
        const bal = balanceById.get(c.materialId);
        if (!bal) continue;
        await syncInventoryBalanceToWorkOrderStock({
          materialId: bal.material.materialId,
          materialNameAr: bal.material.nameAr,
          legacyAliasCodes: bal.material.legacyAliasCodes,
          onHandQty: bal.onHand,
          reservedQty: roundQty(bal.reserved + c.coveredQty, bal.material.decimalPrecision),
          incomingQty: bal.material.incomingQty,
          orderCode: issueRow.orderId,
          eventKind: "SHORTAGE_COVERED",
          actorName: roleMeta.actorName,
          actorRoleLabelAr: roleMeta.titleAr,
          noteAr: `استكمال حجز النقص (+${c.coveredQty} ${c.unit}) للطلب ${issueRow.orderId}.`,
        });
      }

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم استكمال حجز النقص لأمر الصرف ${issueRow.issueOrderId} (${coveredSummary.map((c) => `${c.coveredQty} ${c.unit} ${c.materialNameAr}`).join("، ")}) دون إنشاء صرف فعلي تلقائي.`,
      };
    }

    // =========================================================================
    // 5. RECORD APPEND-ONLY MOVEMENT REVERSAL / CORRECTION (SECTION 16 & SCENARIO 8)
    // =========================================================================
    case "RECORD_MOVEMENT_REVERSAL": {
      if (!roleMeta.canReverseMovement) {
        await recordRejectedAudit(
          "MOVEMENT",
          payload.targetMovementId,
          `محاولة مرفوضة لإنشاء حركة عكس بواسطة ${roleMeta.titleAr}.`
        );
        throw new InventoryServiceError(
          `إنشاء حركة تصحيح/عكس صلاحية مخصصة لمسؤول المستودع أو مدير المصنع فقط.`,
          403
        );
      }

      const reason = payload.reasonAr.trim();
      if (reason.length < 5) {
        throw new InventoryServiceError(
          "يجب إدخال سبب واضح ومكتوب لحركة التصحيح/العكس (5 أحرف على الأقل).",
          400
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const dup = await prisma.inventoryStockMovement.findUnique({
          where: { idempotencyKey: payload.idempotencyKey.trim() },
        });
        if (dup) {
          throw new InventoryServiceError("تم تسجيل حركة العكس هذه مسبقاً.", 409);
        }
      }

      const target = await prisma.inventoryStockMovement.findUnique({
        where: { movementId: payload.targetMovementId },
      });
      if (!target) {
        throw new InventoryServiceError("الحركة الأصلية غير موجودة في السجل.", 404);
      }
      if (target.movementType === "OPENING_BALANCE") {
        throw new InventoryServiceError(
          "لا يُعكس قيد الرصيد الافتتاحي مباشرة — استخدم تسوية جرد موثقة.",
          400
        );
      }

      const bal = balanceById.get(target.materialId);
      if (!bal) {
        throw new InventoryServiceError("المادة المرتبطة بالحركة غير موجودة.", 404);
      }

      // Default full reversal is opposite signedDelta, or user-provided correctionDelta
      const delta =
        typeof payload.correctionDelta === "number" &&
        Number.isFinite(payload.correctionDelta) &&
        payload.correctionDelta !== 0
          ? roundQty(payload.correctionDelta, bal.material.decimalPrecision)
          : roundQty(-target.signedDelta, bal.material.decimalPrecision);

      if (delta === 0) {
        throw new InventoryServiceError(
          "الحركة الأصلية ذات أثر فعلي صفري ولا تحتاج عكساً كمياً.",
          400
        );
      }

      const newOnHand = roundQty(bal.onHand + delta, bal.material.decimalPrecision);
      if (newOnHand < 0) {
        throw new InventoryServiceError(
          "لا يمكن تسجيل حركة عكس تؤدي إلى رصيد فعلي سالب.",
          409
        );
      }
      if (newOnHand < bal.reserved) {
        throw new InventoryServiceError(
          `حركة العكس ستجعل الرصيد الفعلي (${formatQty(newOnHand, bal.material.unitKind)}) أقل من الحجوزات النشطة (${formatQty(bal.reserved, bal.material.unitKind)}).`,
          409
        );
      }

      const reversalId = makeCode("MOV-REV");
      await prisma.$transaction(async (tx) => {
        await tx.inventoryStockMovement.create({
          data: {
            movementId: reversalId,
            idempotencyKey: payload.idempotencyKey?.trim() || null,
            materialId: target.materialId,
            movementType: "CORRECTION_REVERSAL",
            signedDelta: delta,
            quantity: Math.abs(delta),
            unit: target.unit,
            previousBalance: bal.onHand,
            resultingBalance: newOnHand,
            orderId: target.orderId,
            documentId: target.documentId,
            supplierName: null,
            relatedMovementId: target.movementId,
            legacyLabelAr: null,
            legacyInterpretation: null,
            reasonAr: `حركة تصحيح/عكس للقيد ${target.movementId}: ${reason}`,
            notesAr: "تم الحفاظ على القيد الأصلي في السجل الإضافي دون تعديل أو حذف.",
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            source: "LIVE",
          },
        });

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "MOVEMENT_REVERSED",
            entityType: "MOVEMENT",
            entityId: target.movementId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `فعلي: ${formatQty(bal.onHand, bal.material.unitKind)} ${bal.material.unit}`,
            afterValueAr: `فعلي: ${formatQty(newOnHand, bal.material.unitKind)} ${bal.material.unit} (${reversalId})`,
            reasonAr: reason,
            detailsJson: {
              originalMovementId: target.movementId,
              reversalMovementId: reversalId,
              delta,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });
      });

      await syncMaterialToExecutiveDashboard(bal.material, newOnHand);
      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم إنشاء حركة تصحيح/عكس مستقلة (${reversalId}) مرتبطة بالقيد ${target.movementId} مع بقاء القيد الأصلي محفوظاً بالكامل في السجل.`,
        meta: { reversalId },
      };
    }

    // =========================================================================
    // 6. ALLOCATE ORDER RESERVATION ON APPROVAL (SECTION 22 & SCENARIO 3)
    // =========================================================================
    case "ALLOCATE_ORDER_RESERVATION": {
      if (!roleMeta.canManageReservations) {
        throw new InventoryServiceError(
          `الدور (${roleMeta.titleAr}) لا يمتلك صلاحية تسجيل حجوزات الاعتماد.`,
          403
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const dup = await prisma.inventoryReservationEvent.findUnique({
          where: { idempotencyKey: payload.idempotencyKey.trim() },
        });
        if (dup) {
          throw new InventoryServiceError(
            "تم تسجيل هذا التخصيص مسبقاً — تم منع تكرار الحجز.",
            409
          );
        }
      }

      const orderId = payload.orderId.trim().toUpperCase();
      if (!orderId || orderId.length < 4) {
        throw new InventoryServiceError("رقم الطلب غير صالح.", 400);
      }

      const bal = balanceById.get(payload.materialId);
      if (!bal) {
        throw new InventoryServiceError("المادة المحددة غير موجودة.", 404);
      }
      if (bal.hasDataInconsistency) {
        throw new InventoryServiceError(
          `توجد مشكلة عدم اتساق بيانات في المادة ${bal.material.code} — يجب معالجتها قبل تسجيل حجوزات جديدة.`,
          409
        );
      }

      const qtyCheck = validateQuantityForUnit({
        quantity: payload.requiredQuantity,
        unit: bal.material.unit,
        unitKind: bal.material.unitKind,
        decimalPrecision: bal.material.decimalPrecision,
      });
      if (!qtyCheck.ok) {
        throw new InventoryServiceError(qtyCheck.errorAr ?? "الكمية المطلوبة غير صالحة.", 400);
      }

      // Prevent duplicate reservation for the same (orderId, materialId)
      const existingOrderRes = reservationsByOrderMaterial.get(
        `${orderId}::${bal.material.materialId}`
      );
      if (existingOrderRes && existingOrderRes.reservedQty > 0) {
        throw new InventoryServiceError(
          `يوجد حجز نشط مسبقاً للطلب ${orderId} على المادة «${bal.material.nameAr}» بمقدار ${formatQty(existingOrderRes.reservedQty, bal.material.unitKind)} ${bal.material.unit} — يُمنع تكرار الحجز لنفس الطلب والاحتياج.`,
          409
        );
      }

      const avail = Math.max(0, bal.available);
      const allocated = roundQty(
        Math.min(avail, qtyCheck.normalized),
        bal.material.decimalPrecision
      );
      const shortage = roundQty(
        Math.max(0, qtyCheck.normalized - allocated),
        bal.material.decimalPrecision
      );

      if (allocated === 0 && !raw.config.allowPartialAllocationOnShortage) {
        throw new InventoryServiceError(
          "لا يوجد رصيد متاح للتخصيص وسياسة التخصيص الجزئي غير مفعّلة.",
          409
        );
      }

      const issueOrderId = `ISS-${orderId.replace(/^ORD-/, "")}-01`;
      const existingIssue = await prisma.inventoryIssueOrder.findUnique({
        where: { issueOrderId },
      });

      await prisma.$transaction(async (tx) => {
        if (allocated > 0) {
          await tx.inventoryReservationEvent.create({
            data: {
              eventId: makeCode("RSV-APR"),
              idempotencyKey: payload.idempotencyKey?.trim() || null,
              reservationId: `RSV-${orderId}-${bal.material.materialId}`,
              materialId: bal.material.materialId,
              orderId,
              eventType: "APPROVAL_RESERVATION",
              signedReservationDelta: allocated,
              shortageDelta: 0,
              quantity: allocated,
              unit: bal.material.unit,
              relatedApprovalId: payload.approvalRef?.trim() || `APR-${orderId}`,
              relatedRevisionId: null,
              relatedIssueOrderId: issueOrderId,
              relatedMovementId: null,
              reasonAr:
                payload.reasonAr?.trim() ||
                `حجز عند اعتماد الطلب ${orderId} (الرصيد الفعلي ثابت عند ${formatQty(bal.onHand, bal.material.unitKind)})`,
              actorId: roleMeta.actorId,
              actorName: roleMeta.actorName,
              actorRole: roleMeta.titleAr,
              source: "LIVE",
            },
          });
        }

        if (shortage > 0) {
          await tx.inventoryReservationEvent.create({
            data: {
              eventId: makeCode("RSV-SHT"),
              idempotencyKey: payload.idempotencyKey?.trim()
                ? `SHT-${payload.idempotencyKey.trim()}`
                : null,
              reservationId: `RSV-${orderId}-${bal.material.materialId}`,
              materialId: bal.material.materialId,
              orderId,
              eventType: "SHORTAGE_RECORDED",
              signedReservationDelta: 0,
              shortageDelta: shortage,
              quantity: shortage,
              unit: bal.material.unit,
              relatedApprovalId: payload.approvalRef?.trim() || `APR-${orderId}`,
              relatedRevisionId: null,
              relatedIssueOrderId: issueOrderId,
              relatedMovementId: null,
              reasonAr: `تسجيل نقص تخصيص للطلب ${orderId} بمقدار ${formatQty(shortage, bal.material.unitKind)} ${bal.material.unit}`,
              actorId: roleMeta.actorId,
              actorName: roleMeta.actorName,
              actorRole: roleMeta.titleAr,
              source: "LIVE",
            },
          });
        }

        const newItem: InventoryIssueOrderItemDto = {
          materialId: bal.material.materialId,
          materialCode: bal.material.code,
          materialNameAr: bal.material.nameAr,
          unit: bal.material.unit,
          baseQuantity: qtyCheck.normalized,
          wasteRateAtCreation: bal.material.wasteRate,
          wasteQuantity: 0,
          requiredQuantity: qtyCheck.normalized,
          allocatedQuantity: allocated,
          issuedQuantity: 0,
          shortageQuantity: shortage,
          returnedQuantity: 0,
          consumedOrScrapQuantity: 0,
        };

        if (existingIssue) {
          const prevItems = (
            Array.isArray(existingIssue.itemsJson) ? existingIssue.itemsJson : []
          ) as unknown as InventoryIssueOrderItemDto[];
          await tx.inventoryIssueOrder.update({
            where: { issueOrderId },
            data: {
              itemsJson: [...prevItems, newItem] as unknown as Prisma.InputJsonValue,
            },
          });
        } else {
          await tx.inventoryIssueOrder.create({
            data: {
              issueOrderId,
              orderId,
              customerName: payload.customerName?.trim() || `عميل الطلب ${orderId}`,
              specVersion: "SPEC-V1",
              responsibleAr: "أ. فهد المطيري (المستودع)",
              notesAr: "أمر صرف منشأ بالتزامن مع حجز اعتماد الطلب (بدون خصم رصيد فعلي).",
              isCancelled: false,
              cancelReasonAr: null,
              cancelledAt: null,
              itemsJson: [newItem] as unknown as Prisma.InputJsonValue,
              relatedMovementIds: [],
              source: "LIVE",
            },
          });
        }

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "ORDER_ALLOCATED",
            entityType: "ORDER",
            entityId: orderId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `فعلي: ${bal.onHand} · محجوز: ${bal.reserved} · متاح: ${bal.available}`,
            afterValueAr: `فعلي: ${bal.onHand} (ثابت) · محجوز: ${roundQty(bal.reserved + allocated, bal.material.decimalPrecision)} · متاح: ${roundQty(bal.available - allocated, bal.material.decimalPrecision)}${shortage > 0 ? ` · نقص: ${shortage}` : ""}`,
            reasonAr:
              payload.reasonAr?.trim() ||
              `تخصيص ${allocated} ${bal.material.unit} للطلب ${orderId} عند الاعتماد.`,
            detailsJson: {
              materialId: bal.material.materialId,
              allocated,
              shortage,
              issueOrderId,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });
      });

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr:
          shortage > 0
            ? `تم حجز ${formatQty(allocated, bal.material.unitKind)} ${bal.material.unit} وتسجيل نقص ${formatQty(shortage, bal.material.unitKind)} ${bal.material.unit} للطلب ${orderId} مع بقاء الرصيد الفعلي ثابتاً عند ${formatQty(bal.onHand, bal.material.unitKind)}.`
            : `تم حجز ${formatQty(allocated, bal.material.unitKind)} ${bal.material.unit} من «${bal.material.nameAr}» للطلب ${orderId} مع بقاء الرصيد الفعلي ثابتاً عند ${formatQty(bal.onHand, bal.material.unitKind)}.`,
        meta: { allocated, shortage, issueOrderId },
      };
    }

    // =========================================================================
    // 7. CANCEL ORDER & RELEASE UNISSUED RESERVATIONS ONLY (SECTION 23 & SCENARIOS 9 & 10)
    // =========================================================================
    case "CANCEL_ORDER_RESERVATIONS": {
      if (!roleMeta.canManageReservations) {
        throw new InventoryServiceError(
          `الدور (${roleMeta.titleAr}) لا يمتلك صلاحية تحرير حجوزات الإلغاء.`,
          403
        );
      }

      const reason = payload.reasonAr.trim();
      if (reason.length < 5) {
        throw new InventoryServiceError(
          "يجب كتابة سبب إلغاء الطلب وتحرير الحجوزات (5 أحرف على الأقل).",
          400
        );
      }

      const orderId = payload.orderId.trim();
      const orderIssues = raw.issueOrders.filter((io) => io.orderId === orderId);
      const alreadyCancelled =
        orderIssues.length > 0 && orderIssues.every((io) => io.isCancelled);

      // Gather ALL active reservations & shortages for this order
      const activeForOrder = Array.from(reservationsByOrderMaterial.values()).filter(
        (r) => r.orderId === orderId && (r.reservedQty > 0 || r.shortageQty > 0)
      );

      if (alreadyCancelled && activeForOrder.length === 0) {
        throw new InventoryServiceError(
          `تم إلغاء الطلب ${orderId} وتحرير حجوزاته مسبقاً — يُمنع تكرار تحرير الحجز.`,
          409
        );
      }

      if (activeForOrder.length === 0 && orderIssues.length === 0) {
        throw new InventoryServiceError(
          `لا توجد حجوزات نشطة أو أوامر صرف للطلب ${orderId}.`,
          404
        );
      }

      // Calculate already-issued materials (MUST NOT auto-return to physical stock!)
      const alreadyIssuedLines: Array<{
        materialId: string;
        materialCode: string;
        materialNameAr: string;
        issuedQty: number;
        unit: string;
      }> = [];
      for (const io of orderIssues) {
        for (const it of io.items) {
          if (it.issuedQuantity > 0) {
            alreadyIssuedLines.push({
              materialId: it.materialId,
              materialCode: it.materialCode,
              materialNameAr: it.materialNameAr,
              issuedQty: it.issuedQuantity,
              unit: it.unit,
            });
          }
        }
      }

      await prisma.$transaction(async (tx) => {
        for (const r of activeForOrder) {
          await tx.inventoryReservationEvent.create({
            data: {
              eventId: makeCode("RSV-REL"),
              idempotencyKey: payload.idempotencyKey?.trim()
                ? `${payload.idempotencyKey.trim()}::${r.materialId}`
                : null,
              reservationId: r.reservationId,
              materialId: r.materialId,
              orderId,
              eventType: "CANCELLATION_RELEASE",
              signedReservationDelta: -r.reservedQty,
              shortageDelta: -r.shortageQty,
              quantity: r.reservedQty > 0 ? r.reservedQty : r.shortageQty,
              unit: r.unit,
              relatedApprovalId: null,
              relatedRevisionId: null,
              relatedIssueOrderId: r.relatedIssueOrderId,
              relatedMovementId: null,
              reasonAr: `تحرير حجز غير مصروف عند إلغاء الطلب ${orderId}: ${reason} (الرصيد الفعلي لم يتغير)`,
              actorId: roleMeta.actorId,
              actorName: roleMeta.actorName,
              actorRole: roleMeta.titleAr,
              source: "LIVE",
            },
          });
        }

        for (const io of orderIssues) {
          if (!io.isCancelled) {
            await tx.inventoryIssueOrder.update({
              where: { issueOrderId: io.issueOrderId },
              data: {
                isCancelled: true,
                cancelReasonAr: reason,
                cancelledAt: new Date(),
              },
            });
          }
        }

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "ORDER_CANCELLED_RELEASE",
            entityType: "ORDER",
            entityId: orderId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `حجوزات نشطة: ${activeForOrder.length} مادة`,
            afterValueAr: `حُرّرت الحجوزات غير المصروفة · مواد مصروفة مسبقاً لم تُرجع تلقائياً: ${alreadyIssuedLines.length}`,
            reasonAr: reason,
            detailsJson: {
              releasedReservations: activeForOrder.map((r) => ({
                materialId: r.materialId,
                releasedQty: r.reservedQty,
                clearedShortageQty: r.shortageQty,
              })),
              alreadyIssuedRequiresExplicitReturn: alreadyIssuedLines,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });
      });

      const workspace = await getInventoryWorkspace(payload.role);
      const hasIssued = alreadyIssuedLines.length > 0;
      return {
        workspace,
        messageAr: hasIssued
          ? `تم تحرير الحجوزات غير المصروفة للطلب ${orderId} مع بقاء الرصيد الفعلي ثابتاً. تنبيه مهم: توجد ${alreadyIssuedLines.length} مواد صُرفت فعلياً سابقاً ولم تُعد تلقائياً للمخزون — سجّل «إرجاع مواد فعلي» فقط لما يُستلم ويُفحص فعلياً في المستودع.`
          : `تم إلغاء الطلب ${orderId} وتحرير كامل الحجوزات غير المصروفة (${activeForOrder.length} مادة) ورفع الرصيد المتاح دون أي تغيير في الرصيد الفعلي.`,
        meta: {
          releasedCount: activeForOrder.length,
          alreadyIssuedLines,
        },
      };
    }

    // =========================================================================
    // 8. RECORD VERIFIED PHYSICAL MATERIAL RETURN (SECTION 17 & SCENARIO 10)
    // =========================================================================
    case "RECORD_MATERIAL_RETURN": {
      if (!roleMeta.canRecordReturn) {
        throw new InventoryServiceError(
          `تسجيل إرجاع المواد للمستودع مخصص لمسؤول المستودع أو مدير المصنع فقط.`,
          403
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const dup = await prisma.inventoryStockMovement.findUnique({
          where: { idempotencyKey: payload.idempotencyKey.trim() },
        });
        if (dup) {
          throw new InventoryServiceError("تم تسجيل هذا المرتجع مسبقاً.", 409);
        }
      }

      const bal = balanceById.get(payload.materialId);
      if (!bal) {
        throw new InventoryServiceError("المادة غير موجودة.", 404);
      }
      const qtyCheck = validateQuantityForUnit({
        quantity: payload.quantity,
        unit: bal.material.unit,
        unitKind: bal.material.unitKind,
        decimalPrecision: bal.material.decimalPrecision,
      });
      if (!qtyCheck.ok) {
        throw new InventoryServiceError(qtyCheck.errorAr ?? "كمية المرتجع غير صالحة.", 400);
      }
      const reason = payload.reasonAr.trim();
      if (reason.length < 5) {
        throw new InventoryServiceError("يجب ذكر سبب وتوثيق استلام المرتجع الفعلي.", 400);
      }

      const newOnHand = roundQty(
        bal.onHand + qtyCheck.normalized,
        bal.material.decimalPrecision
      );
      const movementId = makeCode("MOV-RET");

      await prisma.$transaction(async (tx) => {
        await tx.inventoryStockMovement.create({
          data: {
            movementId,
            idempotencyKey: payload.idempotencyKey?.trim() || null,
            materialId: bal.material.materialId,
            movementType: "MATERIAL_RETURN",
            signedDelta: qtyCheck.normalized,
            quantity: qtyCheck.normalized,
            unit: bal.material.unit,
            previousBalance: bal.onHand,
            resultingBalance: newOnHand,
            orderId: payload.orderId.trim(),
            documentId: payload.documentId?.trim() || makeCode("RET"),
            supplierName: null,
            relatedMovementId: null,
            legacyLabelAr: null,
            legacyInterpretation: null,
            reasonAr: `استلام مرتجع فعلي مفحوص للمستودع (${payload.orderId.trim()}): ${reason}`,
            notesAr: "تم التحقق من صلاحية المواد القابلة للإرجاع قبل إضافتها للرصيد الفعلي.",
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            source: "LIVE",
          },
        });

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "MATERIAL_RETURN_RECORDED",
            entityType: "MATERIAL",
            entityId: bal.material.materialId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `فعلي: ${formatQty(bal.onHand, bal.material.unitKind)} ${bal.material.unit}`,
            afterValueAr: `فعلي: ${formatQty(newOnHand, bal.material.unitKind)} ${bal.material.unit} (+${formatQty(qtyCheck.normalized, bal.material.unitKind)})`,
            reasonAr: reason,
            detailsJson: { movementId, orderId: payload.orderId.trim() } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });
      });

      await syncMaterialToExecutiveDashboard(bal.material, newOnHand);
      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم تسجيل إرجاع فعلي +${formatQty(qtyCheck.normalized, bal.material.unitKind)} ${bal.material.unit} من «${bal.material.nameAr}» للطلب ${payload.orderId.trim()} (${movementId}).`,
        meta: { movementId },
      };
    }

    // =========================================================================
    // 9. APPLY REVISION STOCK IMPACT (SECTION 24 & SCENARIO 11 — ECM 08 ALIGNMENT)
    // =========================================================================
    case "APPLY_REVISION_IMPACT": {
      if (!roleMeta.canManageReservations) {
        throw new InventoryServiceError(
          `الدور (${roleMeta.titleAr}) لا يمتلك صلاحية تطبيق تسويات المراجعات.`,
          403
        );
      }

      if (payload.idempotencyKey?.trim()) {
        const dup = await prisma.inventoryAuditEvent.findFirst({
          where: {
            eventType: "REVISION_IMPACT_APPLIED",
            entityId: `${payload.orderId.trim()}::${payload.revisionCode.trim()}::${payload.materialId}`,
          },
        });
        if (dup) {
          throw new InventoryServiceError(
            "تم تطبيق أثر هذه المراجعة على هذه المادة مسبقاً — تم منع التكرار.",
            409
          );
        }
      }

      const bal = balanceById.get(payload.materialId);
      if (!bal) {
        throw new InventoryServiceError("المادة غير موجودة.", 404);
      }
      const orderId = payload.orderId.trim();
      const revisionCode = payload.revisionCode.trim().toUpperCase();
      if (!orderId || !revisionCode) {
        throw new InventoryServiceError("رقم الطلب ورقم المراجعة إلزاميان.", 400);
      }

      const oldCheck = validateQuantityForUnit({
        quantity: payload.oldRequiredQty,
        unit: bal.material.unit,
        unitKind: bal.material.unitKind,
        decimalPrecision: bal.material.decimalPrecision,
        allowZero: true,
      });
      const newCheck = validateQuantityForUnit({
        quantity: payload.newRequiredQty,
        unit: bal.material.unit,
        unitKind: bal.material.unitKind,
        decimalPrecision: bal.material.decimalPrecision,
        allowZero: true,
      });
      if (!oldCheck.ok || !newCheck.ok) {
        throw new InventoryServiceError("كميات الاحتياج القديم أو الجديد غير صالحة.", 400);
      }

      const diff = roundQty(
        newCheck.normalized - oldCheck.normalized,
        bal.material.decimalPrecision
      );
      if (diff === 0) {
        throw new InventoryServiceError("لا يوجد فرق بين الاحتياج القديم والجديد.", 400);
      }

      let treatmentSummaryAr = "";
      const existingOrderRes = reservationsByOrderMaterial.get(
        `${orderId}::${bal.material.materialId}`
      );

      await prisma.$transaction(async (tx) => {
        if (payload.materialState === "CONSUMED_IN_PRODUCTION") {
          // STRICT RULE (Section 24): Consumed material NEVER auto-returns to inventory!
          if (diff < 0) {
            treatmentSummaryAr = `المادة مستهلكة فعلياً في الإنتاج — لم يُنشأ أي إرجاع تلقائي للمخزون (الرصيد الفعلي ثابت عند ${formatQty(bal.onHand, bal.material.unitKind)} ${bal.material.unit}).`;
          } else {
            const avail = Math.max(0, bal.available);
            const extraAlloc = roundQty(Math.min(avail, diff), bal.material.decimalPrecision);
            const extraShort = roundQty(Math.max(0, diff - extraAlloc), bal.material.decimalPrecision);
            if (extraAlloc > 0) {
              await tx.inventoryReservationEvent.create({
                data: {
                  eventId: makeCode("RSV-REV"),
                  reservationId: `RSV-${orderId}-${bal.material.materialId}`,
                  materialId: bal.material.materialId,
                  orderId,
                  eventType: "REVISION_INCREASE",
                  signedReservationDelta: extraAlloc,
                  shortageDelta: extraShort,
                  quantity: diff,
                  unit: bal.material.unit,
                  relatedApprovalId: null,
                  relatedRevisionId: revisionCode,
                  relatedIssueOrderId: null,
                  relatedMovementId: null,
                  reasonAr: `حجز إضافي لإعادة عمل/استبدال بموجب المراجعة ${revisionCode}: ${payload.reasonAr.trim()}`,
                  actorId: roleMeta.actorId,
                  actorName: roleMeta.actorName,
                  actorRole: roleMeta.titleAr,
                  source: "LIVE",
                },
              });
            }
            treatmentSummaryAr = `المادة السابقة مستهلكة — تم تسجيل احتياج إضافي للمراجعة ${revisionCode} (حجز ${extraAlloc}${extraShort > 0 ? ` + نقص ${extraShort}` : ""}) دون إرجاع المستهلك.`;
          }
        } else if (payload.materialState === "ISSUED_TO_FLOOR") {
          if (diff < 0) {
            treatmentSummaryAr = `المادة مصروفة مسبقاً للورشة — لم تُعد تلقائياً للرصيد الفعلي؛ يتطلب تقليل الاحتياج (${Math.abs(diff)} ${bal.material.unit}) إجراء «إرجاع مواد فعلي» بعد استلامها وفحصها في المستودع.`;
          } else {
            const avail = Math.max(0, bal.available);
            const extraAlloc = roundQty(Math.min(avail, diff), bal.material.decimalPrecision);
            const extraShort = roundQty(Math.max(0, diff - extraAlloc), bal.material.decimalPrecision);
            await tx.inventoryReservationEvent.create({
              data: {
                eventId: makeCode("RSV-REV"),
                reservationId: `RSV-${orderId}-${bal.material.materialId}`,
                materialId: bal.material.materialId,
                orderId,
                eventType: extraAlloc > 0 ? "REVISION_INCREASE" : "SHORTAGE_RECORDED",
                signedReservationDelta: extraAlloc,
                shortageDelta: extraShort,
                quantity: diff,
                unit: bal.material.unit,
                relatedApprovalId: null,
                relatedRevisionId: revisionCode,
                relatedIssueOrderId: null,
                relatedMovementId: null,
                reasonAr: `تخصيص إضافي لمراجعة ${revisionCode} (يتطلب أمر صرف إضافي): ${payload.reasonAr.trim()}`,
                actorId: roleMeta.actorId,
                actorName: roleMeta.actorName,
                actorRole: roleMeta.titleAr,
                source: "LIVE",
              },
            });
            treatmentSummaryAr = `تم تسجيل زيادة احتياج المراجعة ${revisionCode} (+${diff} ${bal.material.unit}): حُجز ${extraAlloc}${extraShort > 0 ? ` وسُجّل نقص ${extraShort}` : ""} ويتطلب صرفاً إضافياً منفصلاً.`;
          }
        } else {
          // RESERVED_UNISSUED: adjust reservation directly without touching On-Hand!
          if (diff > 0) {
            const avail = Math.max(0, bal.available);
            const extraAlloc = roundQty(Math.min(avail, diff), bal.material.decimalPrecision);
            const extraShort = roundQty(Math.max(0, diff - extraAlloc), bal.material.decimalPrecision);
            await tx.inventoryReservationEvent.create({
              data: {
                eventId: makeCode("RSV-REV"),
                reservationId: `RSV-${orderId}-${bal.material.materialId}`,
                materialId: bal.material.materialId,
                orderId,
                eventType: extraAlloc > 0 ? "REVISION_INCREASE" : "SHORTAGE_RECORDED",
                signedReservationDelta: extraAlloc,
                shortageDelta: extraShort,
                quantity: diff,
                unit: bal.material.unit,
                relatedApprovalId: null,
                relatedRevisionId: revisionCode,
                relatedIssueOrderId: existingOrderRes?.relatedIssueOrderId ?? null,
                relatedMovementId: null,
                reasonAr: `زيادة حجز غير مصروف بسبب المراجعة ${revisionCode}: ${payload.reasonAr.trim()}`,
                actorId: roleMeta.actorId,
                actorName: roleMeta.actorName,
                actorRole: roleMeta.titleAr,
                source: "LIVE",
              },
            });
            treatmentSummaryAr = `تعديل حجز غير مصروف (+${diff} ${bal.material.unit}) للمراجعة ${revisionCode}: حُجز ${extraAlloc}${extraShort > 0 ? ` + نقص ${extraShort}` : ""} دون تعديل الرصيد الفعلي.`;
          } else {
            const releaseQty = roundQty(
              Math.min(Math.abs(diff), existingOrderRes?.reservedQty ?? 0),
              bal.material.decimalPrecision
            );
            const clearShortage = roundQty(
              Math.min(
                Math.max(0, Math.abs(diff) - releaseQty),
                existingOrderRes?.shortageQty ?? 0
              ),
              bal.material.decimalPrecision
            );
            if (releaseQty > 0 || clearShortage > 0) {
              await tx.inventoryReservationEvent.create({
                data: {
                  eventId: makeCode("RSV-REV"),
                  reservationId: `RSV-${orderId}-${bal.material.materialId}`,
                  materialId: bal.material.materialId,
                  orderId,
                  eventType: "REVISION_DECREASE",
                  signedReservationDelta: -releaseQty,
                  shortageDelta: -clearShortage,
                  quantity: releaseQty > 0 ? releaseQty : clearShortage,
                  unit: bal.material.unit,
                  relatedApprovalId: null,
                  relatedRevisionId: revisionCode,
                  relatedIssueOrderId: existingOrderRes?.relatedIssueOrderId ?? null,
                  relatedMovementId: null,
                  reasonAr: `تحرير جزء غير مطلوب من الحجز بسبب المراجعة ${revisionCode}: ${payload.reasonAr.trim()}`,
                  actorId: roleMeta.actorId,
                  actorName: roleMeta.actorName,
                  actorRole: roleMeta.titleAr,
                  source: "LIVE",
                },
              });
            }
            treatmentSummaryAr = `تحرير ${releaseQty} ${bal.material.unit} من الحجز غير المصروف بموجب المراجعة ${revisionCode} (الرصيد الفعلي ثابت).`;
          }
        }

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "REVISION_IMPACT_APPLIED",
            entityType: "ORDER",
            entityId: `${orderId}::${revisionCode}::${bal.material.materialId}`,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `الاحتياج القديم: ${oldCheck.normalized} ${bal.material.unit}`,
            afterValueAr: `الاحتياج الجديد: ${newCheck.normalized} ${bal.material.unit} (فرق ${diff > 0 ? "+" : ""}${diff})`,
            reasonAr: treatmentSummaryAr,
            detailsJson: {
              orderId,
              revisionCode,
              materialId: bal.material.materialId,
              materialState: payload.materialState,
              diff,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });
      });

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: treatmentSummaryAr,
      };
    }

    // =========================================================================
    // 10. UPDATE DECORATIVE FILM AVAILABILITY THRESHOLD / VISIBILITY (SCENARIO 14)
    // =========================================================================
    case "UPDATE_FILM_SETTINGS": {
      if (!roleMeta.canEditPoliciesAndThresholds) {
        await recordRejectedAudit(
          "FILM",
          payload.materialId,
          `محاولة مرفوضة لتعديل سياسة إتاحة اللون بواسطة ${roleMeta.titleAr}.`
        );
        throw new InventoryServiceError(
          `تعديل حد إتاحة اللون للعميل مخصص لمدير المصنع فقط (الدور الحالي: ${roleMeta.titleAr}).`,
          403
        );
      }

      const bal = balanceById.get(payload.materialId);
      if (!bal || !bal.material.isDecorativeFilm) {
        throw new InventoryServiceError("فيلم التشطيب المحدد غير موجود.", 404);
      }

      const nextThreshold =
        payload.customerAvailabilityThreshold !== undefined
          ? roundQty(payload.customerAvailabilityThreshold, 2)
          : (bal.material.customerAvailabilityThreshold ?? 15);
      if (!Number.isFinite(nextThreshold) || nextThreshold < 0) {
        throw new InventoryServiceError("حد إتاحة اللون للعميل يجب أن يكون صفراً أو موجباً.", 400);
      }

      const nextVis =
        payload.customerVisibilityEnabled !== undefined
          ? payload.customerVisibilityEnabled
          : bal.material.customerVisibilityEnabled;

      await prisma.$transaction(async (tx) => {
        await tx.inventoryCatalogItem.update({
          where: { materialId: bal.material.materialId },
          data: {
            customerAvailabilityThreshold: nextThreshold,
            customerVisibilityEnabled: nextVis,
          },
        });

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "FILM_THRESHOLD_UPDATED",
            entityType: "FILM",
            entityId: bal.material.materialId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `حد الإتاحة: ${bal.material.customerAvailabilityThreshold ?? 0} م² · العرض: ${bal.material.customerVisibilityEnabled ? "مفعّل" : "موقوف"}`,
            afterValueAr: `حد الإتاحة: ${nextThreshold} م² · العرض: ${nextVis ? "مفعّل" : "موقوف"} (الرصيد الفعلي ثابت عند ${bal.onHand})`,
            reasonAr:
              payload.reasonAr?.trim() ||
              `تحديث قاعدة إتاحة فيلم اللون «${bal.material.nameAr}» للعميل.`,
            detailsJson: {
              finishCode: bal.material.finishCode,
              newThreshold: nextThreshold,
              customerVisibilityEnabled: nextVis,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });
      });

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم تحديث حد إتاحة فيلم «${bal.material.nameAr}» إلى ${nextThreshold} م² وإعادة احتساب حالة اللون فوراً (دون أي تغيير في رصيد المادة).`,
      };
    }

    // =========================================================================
    // 11. UPDATE MATERIAL POLICY (REORDER POINT / WASTE RATE — NO HISTORICAL MUTATION!)
    // =========================================================================
    case "UPDATE_MATERIAL_POLICY": {
      if (!roleMeta.canEditPoliciesAndThresholds) {
        throw new InventoryServiceError(
          `تعديل سياسات إعادة الطلب ونسبة الهالك مخصص لمدير المصنع فقط.`,
          403
        );
      }

      const bal = balanceById.get(payload.materialId);
      if (!bal) {
        throw new InventoryServiceError("المادة غير موجودة.", 404);
      }

      const nextReorder =
        payload.reorderPoint !== undefined
          ? roundQty(payload.reorderPoint, bal.material.decimalPrecision)
          : bal.material.reorderPoint;
      const nextTarget =
        payload.targetStockLevel !== undefined
          ? roundQty(payload.targetStockLevel, bal.material.decimalPrecision)
          : bal.material.targetStockLevel;
      const nextWaste =
        payload.wasteRate !== undefined
          ? roundQty(payload.wasteRate, 4)
          : bal.material.wasteRate;

      if (nextReorder < 0 || nextTarget < 0 || nextWaste < 0 || nextWaste > 0.5) {
        throw new InventoryServiceError(
          "قيم حد إعادة الطلب أو المستهدف أو نسبة الهالك خارج النطاق المقبول (الهالك 0%–50%).",
          400
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.inventoryCatalogItem.update({
          where: { materialId: bal.material.materialId },
          data: {
            reorderPoint: nextReorder,
            targetStockLevel: nextTarget,
            wasteRate: nextWaste,
          },
        });

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType:
              payload.wasteRate !== undefined
                ? "WASTE_RATE_UPDATED"
                : "REORDER_POINT_UPDATED",
            entityType: "MATERIAL",
            entityId: bal.material.materialId,
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: `حد إعادة الطلب: ${bal.material.reorderPoint} · الهالك: ${roundQty(bal.material.wasteRate * 100, 1)}%`,
            afterValueAr: `حد إعادة الطلب: ${nextReorder} · الهالك: ${roundQty(nextWaste * 100, 1)}% (الأوامر السابقة محفوظة بدون إعادة حساب)`,
            reasonAr:
              payload.reasonAr?.trim() ||
              `تحديث سياسة المخزون للمادة «${bal.material.nameAr}».`,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
          },
        });
      });

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم تحديث سياسة المادة «${bal.material.nameAr}» مع الإبقاء التام على الكميات التاريخية لأوامر الصرف المنفذة سابقاً.`,
      };
    }

    // =========================================================================
    // 12. UPDATE SYSTEM CONFIG (SCREEN 03 UNAVAILABLE DISPLAY MODE)
    // =========================================================================
    case "UPDATE_SYSTEM_CONFIG": {
      if (!roleMeta.canEditPoliciesAndThresholds) {
        throw new InventoryServiceError(
          `تعديل إعدادات عرض الألوان وسياسات المخزون مخصص لمدير المصنع فقط.`,
          403
        );
      }

      const nextMode =
        payload.unavailableFilmDisplayMode ??
        raw.config.unavailableFilmDisplayMode;
      const nextPartial =
        payload.allowPartialAllocationOnShortage ??
        raw.config.allowPartialAllocationOnShortage;

      await prisma.$transaction(async (tx) => {
        await tx.inventorySystemConfig.upsert({
          where: { id: "singleton" },
          update: {
            unavailableFilmDisplayMode: nextMode,
            allowPartialAllocationOnShortage: nextPartial,
          },
          create: {
            id: "singleton",
            unavailableFilmDisplayMode: nextMode,
            allowPartialAllocationOnShortage: nextPartial,
            allowAdminNegativeAvailableOverride: false,
          },
        });

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "POLICY_UPDATED",
            entityType: "SETTINGS",
            entityId: "singleton",
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: raw.config.unavailableFilmDisplayMode,
            afterValueAr: nextMode,
            reasonAr: "تحديث سياسة عرض أفلام التشطيب غير المتوفرة في شاشة التكوين 03.",
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
          },
        });
      });

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: "تم حفظ إعدادات سياسة عرض الألوان والتخصيص بنجاح.",
      };
    }

    // =========================================================================
    // 13. IMPORT JSON SNAPSHOT WITH CONFLICT GUARD (SECTION 36 & SCENARIO 17)
    // =========================================================================
    case "IMPORT_JSON": {
      if (!roleMeta.canImportJson) {
        throw new InventoryServiceError(
          `استيراد بيانات المخزون مخصص لمدير المصنع أو مسؤول المستودع فقط.`,
          403
        );
      }

      const existingMovIds = new Set(raw.stockMovements.map((m) => m.movementId));
      const validation = validateInventoryImportJson(
        payload.rawJson,
        existingMovIds
      );
      if (!validation.ok || !validation.normalizedPayload) {
        throw new InventoryServiceError(
          validation.errorsAr[0] ?? "فشل التحقق من ملف JSON المستورد.",
          400,
          "IMPORT_VALIDATION_FAILED",
          {
            errorsAr: validation.errorsAr,
            warningsAr: validation.warningsAr,
            conflicts: validation.conflicts,
          }
        );
      }

      // Require explicit user confirmation before replacing existing dataset!
      if (!payload.confirmReplace) {
        throw new InventoryServiceError(
          "يتطلب الاستيراد تأكيداً صريحاً بعد مراجعة ملخص البيانات والتعارضات المحتملة.",
          409,
          "IMPORT_NEEDS_CONFIRMATION",
          {
            summary: validation.summary,
            warningsAr: validation.warningsAr,
            conflicts: validation.conflicts,
          }
        );
      }

      const norm = validation.normalizedPayload;
      await prisma.$transaction(async (tx) => {
        await tx.inventoryStocktakeAdjustment.deleteMany({});
        await tx.inventoryIssueOrder.deleteMany({});
        await tx.inventoryReservationEvent.deleteMany({});
        await tx.inventoryStockMovement.deleteMany({});
        await tx.inventoryCatalogItem.deleteMany({});

        await tx.inventoryCatalogItem.createMany({
          data: norm.materials.map((m) => ({
            materialId: m.materialId,
            code: m.code,
            legacyAliasCodes: m.legacyAliasCodes,
            nameAr: m.nameAr,
            descriptionAr: m.descriptionAr,
            category: m.category,
            unit: m.unit,
            unitKind: m.unitKind,
            decimalPrecision: m.decimalPrecision,
            openingBalance: m.openingBalance,
            reorderPoint: m.reorderPoint,
            targetStockLevel: m.targetStockLevel,
            wasteRate: m.wasteRate,
            incomingQty: m.incomingQty,
            incomingEtaAr: m.incomingEtaAr,
            storageLocation: m.storageLocation,
            isActive: m.isActive,
            isDecorativeFilm: m.isDecorativeFilm,
            finishCode: m.finishCode,
            finishSku: m.finishSku,
            finishTypeAr: m.finishTypeAr,
            visualPattern: m.visualPattern,
            customerAvailabilityThreshold: m.customerAvailabilityThreshold,
            customerVisibilityEnabled: m.customerVisibilityEnabled,
            incompatibleModels: m.incompatibleModels,
            incompatibilityNoteAr: m.incompatibilityNoteAr,
            sqftPerDoorRef: m.sqftPerDoorRef,
            source: "IMPORTED_JSON",
          })),
        });

        await tx.inventoryStockMovement.createMany({
          data: norm.stockMovements.map((m) => ({
            movementId: m.movementId,
            idempotencyKey: null,
            materialId: m.materialId,
            movementType: m.movementType,
            signedDelta: m.signedDelta,
            quantity: m.quantity,
            unit: m.unit,
            previousBalance: m.previousBalance,
            resultingBalance: m.resultingBalance,
            orderId: m.orderId,
            documentId: m.documentId,
            supplierName: m.supplierName,
            relatedMovementId: m.relatedMovementId,
            legacyLabelAr: m.legacyLabelAr,
            legacyInterpretation: m.legacyInterpretation,
            reasonAr: m.reasonAr,
            notesAr: m.notesAr,
            actorId: m.actorId,
            actorName: m.actorName,
            actorRole: m.actorRole,
            source: "IMPORTED_JSON",
            createdAt: new Date(m.createdAt),
          })),
        });

        await tx.inventoryReservationEvent.createMany({
          data: norm.reservationEvents.map((r) => ({
            eventId: r.eventId,
            idempotencyKey: null,
            reservationId: r.reservationId,
            materialId: r.materialId,
            orderId: r.orderId,
            eventType: r.eventType,
            signedReservationDelta: r.signedReservationDelta,
            shortageDelta: r.shortageDelta,
            quantity: r.quantity,
            unit: r.unit,
            relatedApprovalId: r.relatedApprovalId,
            relatedRevisionId: r.relatedRevisionId,
            relatedIssueOrderId: r.relatedIssueOrderId,
            relatedMovementId: r.relatedMovementId,
            reasonAr: r.reasonAr,
            actorId: r.actorId,
            actorName: r.actorName,
            actorRole: r.actorRole,
            source: "IMPORTED_JSON",
            createdAt: new Date(r.createdAt),
          })),
        });

        await tx.inventoryIssueOrder.createMany({
          data: norm.issueOrders.map((io) => ({
            issueOrderId: io.issueOrderId,
            orderId: io.orderId,
            customerName: io.customerName,
            specVersion: io.specVersion,
            responsibleAr: io.responsibleAr,
            notesAr: io.notesAr,
            isCancelled: io.isCancelled,
            cancelReasonAr: io.cancelReasonAr,
            cancelledAt: io.cancelledAt ? new Date(io.cancelledAt) : null,
            itemsJson: io.items as unknown as Prisma.InputJsonValue,
            relatedMovementIds: io.relatedMovementIds,
            source: "IMPORTED_JSON",
            createdAt: new Date(io.createdAt),
          })),
        });

        if (norm.config) {
          await tx.inventorySystemConfig.upsert({
            where: { id: "singleton" },
            update: {
              unavailableFilmDisplayMode:
                norm.config.unavailableFilmDisplayMode ??
                raw.config.unavailableFilmDisplayMode,
              allowPartialAllocationOnShortage:
                norm.config.allowPartialAllocationOnShortage ??
                raw.config.allowPartialAllocationOnShortage,
            },
            create: {
              id: "singleton",
              unavailableFilmDisplayMode:
                norm.config.unavailableFilmDisplayMode ??
                "SHOW_UNAVAILABLE_BADGE",
              allowPartialAllocationOnShortage:
                norm.config.allowPartialAllocationOnShortage ?? true,
              allowAdminNegativeAvailableOverride: false,
            },
          });
        }

        await tx.inventoryAuditEvent.create({
          data: {
            eventId: makeCode("INV-AUD"),
            eventType: "DATA_IMPORTED",
            entityType: "SETTINGS",
            entityId: "IMPORT-JSON",
            actorId: roleMeta.actorId,
            actorName: roleMeta.actorName,
            actorRole: roleMeta.titleAr,
            beforeValueAr: null,
            afterValueAr: `استيراد ${norm.materials.length} مادة · ${norm.stockMovements.length} حركة · ${norm.reservationEvents.length} حدث حجز`,
            reasonAr: "استيراد مجموعة بيانات مخزون JSON بعد التحقق والتأكيد الصريح.",
            detailsJson: {
              warningsCount: validation.warningsAr.length,
              legacyApprovalMovementsCount:
                validation.summary.legacyApprovalMovementsCount,
            } as Prisma.InputJsonValue,
            source: "LIVE",
          },
        });
      });

      const workspace = await getInventoryWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم استيراد بيانات المخزون بنجاح (${norm.materials.length} مادة، ${norm.stockMovements.length} حركة، ${norm.reservationEvents.length} حدث حجز) دون تكرار قيود أو تضاعف حجوزات.`,
        meta: {
          warningsAr: validation.warningsAr,
          conflicts: validation.conflicts,
        },
      };
    }
  }
}
