import {
  ALLOWED_MATERIAL_UNITS,
  ISSUE_ORDER_STATUS_META,
  MATERIAL_CATEGORY_META,
  MOVEMENT_TYPE_META,
  RESERVATION_EVENT_META,
  STOCK_STATUS_META,
} from "./config";
import {
  INVENTORY_SCHEMA_VERSION,
  type ActiveOrderReservationSummary,
  type ComputedFilmAvailability,
  type ComputedIssueOrder,
  type ComputedMaterialBalance,
  type InventoryAlertItem,
  type InventoryFiltersState,
  type InventoryImportConflict,
  type InventoryImportValidationResult,
  type InventoryIssueOrderDto,
  type InventoryMaterialCatalogDto,
  type InventoryOverviewMetrics,
  type InventoryReservationEventDto,
  type InventoryStockMovementDto,
  type InventorySystemConfigDto,
  type InventoryWorkspaceResponse,
  type IssueOrderDerivedStatus,
  type MaterialCategoryKey,
  type MaterialStockStatus,
  type MaterialUnitKind,
  type PublicFilmAvailabilityItem,
  type ReorderCandidateItem,
  type UnifiedLedgerRow,
} from "./types";

// ============================================================================
// PRECISION & UNIT VALIDATION HELPERS
// ============================================================================

export function roundQty(value: number, precision = 2): number {
  const factor = Math.pow(10, Math.max(0, Math.min(4, precision)));
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatQty(value: number, unitKind: MaterialUnitKind = "CONTINUOUS"): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (unitKind === "PIECE") {
    return Math.round(safe).toLocaleString("en-US");
  }
  const rounded = roundQty(safe, 2);
  return rounded.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 1,
    maximumFractionDigits: 2,
  });
}

export function formatWastePct(wasteRate: number): string {
  const pct = roundQty(wasteRate * 100, 1);
  return `${pct}%`;
}

export function formatRiyadhDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatRiyadhDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    month: "short",
    day: "numeric",
  }).format(d);
}

export function validateQuantityForUnit(params: {
  quantity: number;
  unit: string;
  unitKind: MaterialUnitKind;
  decimalPrecision?: number;
  allowZero?: boolean;
}): { ok: boolean; normalized: number; errorAr?: string } {
  const { quantity, unit, unitKind, decimalPrecision = unitKind === "PIECE" ? 0 : 2, allowZero = false } = params;

  if (typeof quantity !== "number" || !Number.isFinite(quantity)) {
    return { ok: false, normalized: 0, errorAr: "الكمية المدخلة غير صالحة رقمياً." };
  }
  if (quantity < 0) {
    return { ok: false, normalized: 0, errorAr: "لا يُسمح بكمية سالبة." };
  }
  if (!allowZero && quantity === 0) {
    return { ok: false, normalized: 0, errorAr: "يجب أن تكون الكمية أكبر من صفر." };
  }
  if (unitKind === "PIECE") {
    if (!Number.isInteger(quantity)) {
      return {
        ok: false,
        normalized: 0,
        errorAr: `لا يُسمح بالكسور لمادة وحدتها «${unit}» (أدخل عدداً صحيحاً).`,
      };
    }
    return { ok: true, normalized: quantity };
  }

  const normalized = roundQty(quantity, decimalPrecision);
  if (!allowZero && normalized <= 0) {
    return { ok: false, normalized: 0, errorAr: "الكمية بعد التقريب يجب أن تكون أكبر من صفر." };
  }
  return { ok: true, normalized };
}

/**
 * Pure BOM requirement + waste calculation.
 * Waste is ONLY a rule for calculating required quantity — NEVER a separate stock deduction!
 */
export function calculateBomRequirementWithWaste(params: {
  baseQuantity: number;
  wasteRate: number;
  unitKind: MaterialUnitKind;
  decimalPrecision?: number;
}): { baseQuantity: number; wasteQuantity: number; totalRequired: number } {
  const { baseQuantity, wasteRate, unitKind, decimalPrecision = unitKind === "PIECE" ? 0 : 2 } = params;
  const safeBase = Math.max(0, baseQuantity);
  const safeRate = Math.max(0, wasteRate);

  if (unitKind === "PIECE") {
    const baseInt = Math.ceil(safeBase);
    const totalInt = Math.ceil(baseInt * (1 + safeRate) - 1e-9);
    const wasteInt = Math.max(0, totalInt - baseInt);
    return { baseQuantity: baseInt, wasteQuantity: wasteInt, totalRequired: totalInt };
  }

  const baseNorm = roundQty(safeBase, decimalPrecision);
  const wasteNorm = roundQty(baseNorm * safeRate, decimalPrecision);
  const totalNorm = roundQty(baseNorm + wasteNorm, decimalPrecision);
  return { baseQuantity: baseNorm, wasteQuantity: wasteNorm, totalRequired: totalNorm };
}

// ============================================================================
// CENTRAL LEDGER BALANCE & RESERVATION DERIVATION ENGINE (SINGLE SOURCE OF TRUTH)
// ============================================================================

/**
 * Resolves effective physical signed delta of a movement, honoring Section 18:
 * Historical «خصم اعتماد» movements NEVER deduct physical stock blindly;
 * they apply physical delta ONLY if explicitly marked `PHYSICAL_ISSUE`.
 */
export function getEffectivePhysicalDelta(m: InventoryStockMovementDto): {
  delta: number;
  isAmbiguousLegacy: boolean;
} {
  if (m.movementType === "LEGACY_APPROVAL_DEDUCTION") {
    if (m.legacyInterpretation === "PHYSICAL_ISSUE") {
      return { delta: -Math.abs(m.quantity), isAmbiguousLegacy: false };
    }
    if (m.legacyInterpretation === "RESERVATION_ONLY") {
      return { delta: 0, isAmbiguousLegacy: false };
    }
    return { delta: 0, isAmbiguousLegacy: true };
  }
  return { delta: m.signedDelta, isAmbiguousLegacy: false };
}

export function computeActiveReservationsMap(
  reservationEvents: InventoryReservationEventDto[]
): {
  byMaterial: Map<string, ActiveOrderReservationSummary[]>;
  byOrderAndMaterial: Map<string, ActiveOrderReservationSummary>;
} {
  const sorted = [...reservationEvents].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
  );

  const grouped = new Map<
    string,
    {
      reservationId: string;
      orderId: string;
      materialId: string;
      reservedQty: number;
      shortageQty: number;
      unit: string;
      firstReservedAt: string;
      lastUpdatedAt: string;
      relatedIssueOrderId: string | null;
    }
  >();

  for (const ev of sorted) {
    const key = `${ev.orderId}::${ev.materialId}`;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, {
        reservationId: ev.reservationId,
        orderId: ev.orderId,
        materialId: ev.materialId,
        reservedQty: roundQty(ev.signedReservationDelta, 4),
        shortageQty: roundQty(ev.shortageDelta, 4),
        unit: ev.unit,
        firstReservedAt: ev.createdAt,
        lastUpdatedAt: ev.createdAt,
        relatedIssueOrderId: ev.relatedIssueOrderId,
      });
    } else {
      existing.reservedQty = roundQty(existing.reservedQty + ev.signedReservationDelta, 4);
      existing.shortageQty = roundQty(existing.shortageQty + ev.shortageDelta, 4);
      existing.lastUpdatedAt = ev.createdAt;
      if (ev.relatedIssueOrderId) {
        existing.relatedIssueOrderId = ev.relatedIssueOrderId;
      }
    }
  }

  const byMaterial = new Map<string, ActiveOrderReservationSummary[]>();
  const byOrderAndMaterial = new Map<string, ActiveOrderReservationSummary>();

  for (const [key, item] of grouped.entries()) {
    const resQty = roundQty(Math.max(0, item.reservedQty), 2);
    const shortQty = roundQty(Math.max(0, item.shortageQty), 2);
    if (resQty <= 0 && shortQty <= 0) continue;

    const allocationStatus: ActiveOrderReservationSummary["allocationStatus"] =
      resQty > 0 && shortQty > 0
        ? "PARTIAL_SHORTAGE"
        : resQty > 0
          ? "FULL"
          : "SHORTAGE_ONLY";

    const summary: ActiveOrderReservationSummary = {
      reservationId: item.reservationId,
      orderId: item.orderId,
      materialId: item.materialId,
      reservedQty: resQty,
      shortageQty: shortQty,
      unit: item.unit,
      firstReservedAt: item.firstReservedAt,
      lastUpdatedAt: item.lastUpdatedAt,
      relatedIssueOrderId: item.relatedIssueOrderId,
      allocationStatus,
    };

    byOrderAndMaterial.set(key, summary);
    const list = byMaterial.get(item.materialId) ?? [];
    list.push(summary);
    byMaterial.set(item.materialId, list);
  }

  return { byMaterial, byOrderAndMaterial };
}

export function computeAllMaterialBalances(params: {
  materials: InventoryMaterialCatalogDto[];
  stockMovements: InventoryStockMovementDto[];
  reservationEvents: InventoryReservationEventDto[];
}): {
  balances: ComputedMaterialBalance[];
  balanceById: Map<string, ComputedMaterialBalance>;
  reservationsByOrderMaterial: Map<string, ActiveOrderReservationSummary>;
} {
  const { materials, stockMovements, reservationEvents } = params;
  const { byMaterial: reservationsByMaterial, byOrderAndMaterial } =
    computeActiveReservationsMap(reservationEvents);

  const movementsByMat = new Map<string, InventoryStockMovementDto[]>();
  for (const mov of stockMovements) {
    const list = movementsByMat.get(mov.materialId) ?? [];
    list.push(mov);
    movementsByMat.set(mov.materialId, list);
  }

  const balances: ComputedMaterialBalance[] = [];
  const balanceById = new Map<string, ComputedMaterialBalance>();

  for (const mat of materials) {
    const matMovements = [...(movementsByMat.get(mat.materialId) ?? [])].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
    );

    const hasOpeningMovement = matMovements.some(
      (m) => m.movementType === "OPENING_BALANCE"
    );

    // Strictly derive physical On-Hand from documented opening + physical ledger movements!
    let derivedOnHand = hasOpeningMovement ? 0 : mat.openingBalance;
    let hasAmbiguousLegacyMovements = false;
    let lastMovementAt: string | null = null;
    let lastSupplyAt: string | null = null;

    for (const m of matMovements) {
      const eff = getEffectivePhysicalDelta(m);
      if (eff.isAmbiguousLegacy) {
        hasAmbiguousLegacyMovements = true;
      }
      derivedOnHand = roundQty(derivedOnHand + eff.delta, mat.decimalPrecision);
      if (!lastMovementAt || Date.parse(m.createdAt) > Date.parse(lastMovementAt)) {
        lastMovementAt = m.createdAt;
      }
      if (
        m.movementType === "SUPPLY_RECEIPT" &&
        (!lastSupplyAt || Date.parse(m.createdAt) > Date.parse(lastSupplyAt))
      ) {
        lastSupplyAt = m.createdAt;
      }
    }

    const activeReservations = reservationsByMaterial.get(mat.materialId) ?? [];
    const reserved = roundQty(
      activeReservations.reduce((s, r) => s + r.reservedQty, 0),
      mat.decimalPrecision
    );
    const openShortageQty = roundQty(
      activeReservations.reduce((s, r) => s + r.shortageQty, 0),
      mat.decimalPrecision
    );

    // CRITICAL INVARIANT (Section 8): NEVER silently clamp negative available to 0!
    const available = roundQty(derivedOnHand - reserved, mat.decimalPrecision);
    const inconsistencyReasonsAr: string[] = [];

    if (derivedOnHand < 0) {
      inconsistencyReasonsAr.push(
        `الرصيد الفعلي المشتق من السجل سالب (${formatQty(derivedOnHand, mat.unitKind)} ${mat.unit}).`
      );
    }
    if (available < 0) {
      inconsistencyReasonsAr.push(
        `الحجوزات النشطة (${formatQty(reserved, mat.unitKind)} ${mat.unit}) تتجاوز الرصيد الفعلي (${formatQty(derivedOnHand, mat.unitKind)} ${mat.unit}) بفارق ${formatQty(Math.abs(available), mat.unitKind)} ${mat.unit}.`
      );
    }
    if (hasAmbiguousLegacyMovements) {
      inconsistencyReasonsAr.push(
        "يوجد قيد تاريخي بمسمى «خصم اعتماد» ذو نوع ملتبس يتطلب توضيحاً قبل احتسابه كصرف فعلي."
      );
    }

    const hasDataInconsistency = derivedOnHand < 0 || available < 0;

    let stockStatus: MaterialStockStatus;
    if (hasDataInconsistency) {
      stockStatus = "DATA_INCONSISTENCY";
    } else if (available === 0) {
      stockStatus = "ZERO_AVAILABLE";
    } else if (available <= mat.reorderPoint) {
      stockStatus = "LOW_STOCK";
    } else {
      stockStatus = "NORMAL";
    }

    // Visual level bar anchored to documented targetStockLevel (or 2x reorderPoint)
    const hasTarget = mat.targetStockLevel > 0;
    const levelReferenceQty = hasTarget
      ? mat.targetStockLevel
      : Math.max(1, mat.reorderPoint * 2);
    const levelBasisLabelAr = hasTarget
      ? `مقياس الكمية المستهدفة (${formatQty(levelReferenceQty, mat.unitKind)} ${mat.unit})`
      : `مقياس ضعفي حد إعادة الطلب (${formatQty(levelReferenceQty, mat.unitKind)} ${mat.unit})`;

    const clampedAvailForBar = Math.max(0, available);
    const levelPercent = Math.min(
      100,
      Math.max(0, Math.round((clampedAvailForBar / levelReferenceQty) * 100))
    );
    const reorderMarkerPercent = Math.min(
      100,
      Math.max(0, Math.round((mat.reorderPoint / levelReferenceQty) * 100))
    );
    const nearDepletionRatio =
      mat.reorderPoint > 0
        ? available / mat.reorderPoint
        : available <= 0
          ? -1
          : 10;

    const linkedOrderIds = Array.from(
      new Set(activeReservations.map((r) => r.orderId))
    ).sort();

    const computed: ComputedMaterialBalance = {
      material: mat,
      onHand: derivedOnHand,
      reserved,
      available,
      openShortageQty,
      hasDataInconsistency,
      inconsistencyReasonsAr,
      hasAmbiguousLegacyMovements,
      stockStatus,
      stockStatusLabelAr: STOCK_STATUS_META[stockStatus].labelAr,
      levelPercent,
      levelReferenceQty,
      levelBasisLabelAr,
      reorderMarkerPercent,
      nearDepletionRatio,
      activeReservations,
      linkedOrderIds,
      lastMovementAt,
      lastSupplyAt,
      physicalMovementsCount: matMovements.length,
    };

    balances.push(computed);
    balanceById.set(mat.materialId, computed);
  }

  return {
    balances,
    balanceById,
    reservationsByOrderMaterial: byOrderAndMaterial,
  };
}

// ============================================================================
// DECORATIVE FILMS AVAILABILITY ENGINE (SECTIONS 13, 14, 15)
// ============================================================================

export function computeFilmAvailabilities(
  balances: ComputedMaterialBalance[]
): ComputedFilmAvailability[] {
  return balances
    .filter((b) => b.material.isDecorativeFilm)
    .map((b) => {
      const mat = b.material;
      const threshold = mat.customerAvailabilityThreshold ?? 15;
      const sqftPerDoorRef = mat.sqftPerDoorRef ?? 4.5;

      let blockingReasonAr: string | null = null;
      if (!mat.isActive) {
        blockingReasonAr = "الصنف غير نشط حالياً في كتالوج المصنع.";
      } else if (!mat.customerVisibilityEnabled) {
        blockingReasonAr = "تم إيقاف عرض اللون للعميل يدوياً من إعدادات المحاكاة.";
      } else if (b.hasDataInconsistency) {
        blockingReasonAr = "يوجد خلل اتساق في أرصدة المادة يمنع إتاحتها لطلبات جديدة.";
      } else if (b.available < threshold) {
        blockingReasonAr = `الرصيد المتاح (${formatQty(b.available, mat.unitKind)} ${mat.unit}) أقل من حد إتاحة اللون للعميل (${formatQty(threshold, mat.unitKind)} ${mat.unit}).`;
      }

      const availableForNewOrders = blockingReasonAr === null;
      const approxDoorsCapacity = Math.max(
        0,
        Math.floor(Math.max(0, b.available) / Math.max(0.5, sqftPerDoorRef))
      );

      return {
        materialBalance: b,
        finishCode: mat.finishCode ?? mat.code,
        finishSku: mat.finishSku ?? mat.code,
        finishNameAr: mat.nameAr,
        finishTypeAr: mat.finishTypeAr ?? "فيلم تشطيب WPC",
        visualPattern: mat.visualPattern ?? "solid_white",
        threshold,
        customerVisibilityEnabled: mat.customerVisibilityEnabled,
        availableForNewOrders,
        statusLabelAr: availableForNewOrders
          ? "متوفر للطلبات الجديدة"
          : "غير متاح حالياً للطلبات الجديدة",
        blockingReasonAr,
        approxDoorsCapacity,
        sqftPerDoorRef,
        incompatibleModels: mat.incompatibleModels,
        incompatibilityNoteAr: mat.incompatibilityNoteAr,
      };
    });
}

/**
 * Checks whether a decorative film has sufficient stock for a specific door order quantity
 * AND whether the chosen door model is compatible (strictly independent rules!).
 */
export function evaluateFilmOrderSufficiency(params: {
  film: ComputedFilmAvailability;
  doorCount: number;
  modelCode: "FLAT" | "LINE-H" | "GLASS-S";
}): {
  requiredAreaSqm: number;
  isModelCompatible: boolean;
  isStockSufficient: boolean;
  canProceed: boolean;
  shortfallSqm: number;
  messageAr: string;
} {
  const { film, doorCount, modelCode } = params;
  const safeDoors = Math.max(1, Math.floor(doorCount));
  const wasteRate = film.materialBalance.material.wasteRate;
  const baseArea = safeDoors * film.sqftPerDoorRef;
  const req = calculateBomRequirementWithWaste({
    baseQuantity: baseArea,
    wasteRate,
    unitKind: "CONTINUOUS",
    decimalPrecision: 2,
  });

  const isModelCompatible = !film.incompatibleModels.includes(modelCode);
  const avail = Math.max(0, film.materialBalance.available);
  const isStockSufficient = avail >= req.totalRequired;
  const shortfallSqm = roundQty(Math.max(0, req.totalRequired - avail), 2);

  if (!isModelCompatible) {
    return {
      requiredAreaSqm: req.totalRequired,
      isModelCompatible: false,
      isStockSufficient,
      canProceed: false,
      shortfallSqm,
      messageAr: `تعارض هندسي مستقل عن المخزون: لون «${film.finishNameAr}» غير متوافق مع موديل ${modelCode}${film.incompatibilityNoteAr ? ` — ${film.incompatibilityNoteAr}` : ""}.`,
    };
  }

  if (!film.availableForNewOrders) {
    return {
      requiredAreaSqm: req.totalRequired,
      isModelCompatible: true,
      isStockSufficient,
      canProceed: false,
      shortfallSqm,
      messageAr: film.blockingReasonAr ?? "اللون غير متاح حالياً للطلبات الجديدة.",
    };
  }

  if (!isStockSufficient) {
    return {
      requiredAreaSqm: req.totalRequired,
      isModelCompatible: true,
      isStockSufficient: false,
      canProceed: false,
      shortfallSqm,
      messageAr: `اللون ظاهر للعميل فوق حد الإتاحة العام (${film.threshold} م²)، لكن المتاح (${avail} م²) لا يكفي لتكوين ${safeDoors} باباً (يحتاج ${req.totalRequired} م² شامل الهالك — عجز ${shortfallSqm} م²).`,
    };
  }

  return {
    requiredAreaSqm: req.totalRequired,
    isModelCompatible: true,
    isStockSufficient: true,
    canProceed: true,
    shortfallSqm: 0,
    messageAr: `اللون متوافق مع موديل ${modelCode} والمتاح (${avail} م²) يكفي لتكوين ${safeDoors} باباً (الاحتياج التقديري ${req.totalRequired} م² شامل ${formatWastePct(wasteRate)} هالك).`,
  };
}

export function buildPublicFilmAvailabilityList(
  films: ComputedFilmAvailability[],
  config: InventorySystemConfigDto
): PublicFilmAvailabilityItem[] {
  const displayBehaviorAr =
    config.unavailableFilmDisplayMode === "HIDE_FROM_CONFIGURATOR"
      ? "مخفي تلقائياً من خيارات التكوين عند عدم التوفر"
      : "يُعرض بشارة «غير متوفر حالياً» في معالج التكوين 03";

  return films.map((f) => ({
    materialId: f.materialBalance.material.materialId,
    finishCode: f.finishCode,
    finishSku: f.finishSku,
    finishNameAr: f.finishNameAr,
    finishTypeAr: f.finishTypeAr,
    visualPattern: f.visualPattern,
    descriptionAr: f.materialBalance.material.descriptionAr,
    availableForNewOrders: f.availableForNewOrders,
    statusLabelAr: f.statusLabelAr,
    displayBehaviorAr,
    incompatibleModels: f.incompatibleModels,
    incompatibilityNoteAr: f.incompatibilityNoteAr,
  }));
}

// ============================================================================
// MATERIAL ISSUE ORDERS DERIVATION ENGINE (SECTIONS 25, 26, 27)
// ============================================================================

export function deriveIssueOrderStatus(order: InventoryIssueOrderDto): IssueOrderDerivedStatus {
  if (order.isCancelled) return "CANCELLED";

  const totalRequired = order.items.reduce((s, i) => s + i.requiredQuantity, 0);
  const totalIssued = order.items.reduce((s, i) => s + i.issuedQuantity, 0);
  const totalShortage = order.items.reduce((s, i) => s + i.shortageQuantity, 0);
  const totalRemaining = order.items.reduce(
    (s, i) => s + Math.max(0, roundQty(i.requiredQuantity - i.issuedQuantity, 2)),
    0
  );

  if (totalRequired > 0 && totalRemaining <= 0.001 && totalIssued > 0) {
    return "FULLY_ISSUED";
  }
  if (totalIssued > 0) {
    return "PARTIALLY_ISSUED";
  }
  if (totalShortage > 0) {
    return "NEEDS_MATERIALS";
  }
  return "AWAITING_EXECUTION";
}

export function computeIssueOrders(params: {
  issueOrders: InventoryIssueOrderDto[];
  balanceById: Map<string, ComputedMaterialBalance>;
  reservationsByOrderMaterial: Map<string, ActiveOrderReservationSummary>;
}): ComputedIssueOrder[] {
  const { issueOrders, balanceById, reservationsByOrderMaterial } = params;

  return issueOrders.map((order) => {
    const derivedStatus = deriveIssueOrderStatus(order);
    let coverableMaterialsCount = 0;

    const itemsWithLiveStock = order.items.map((item) => {
      const bal = balanceById.get(item.materialId);
      const orderRes = reservationsByOrderMaterial.get(
        `${order.orderId}::${item.materialId}`
      );
      const unitPrecision = bal?.material.decimalPrecision ?? 2;
      const remainingToIssue = roundQty(
        Math.max(0, item.requiredQuantity - item.issuedQuantity),
        unitPrecision
      );
      const liveOnHand = bal?.onHand ?? 0;
      const liveReservedTotal = bal?.reserved ?? 0;
      const liveAvailableToAllocate = bal?.available ?? 0;
      const orderReservedForLine = orderRes?.reservedQty ?? 0;

      // Maximum physically issuable right now without causing negative stock or stealing other orders' reservations
      const usablePool = Math.max(
        0,
        roundQty(
          orderReservedForLine + Math.max(0, liveAvailableToAllocate),
          unitPrecision
        )
      );
      const maxIssuableNow = order.isCancelled
        ? 0
        : roundQty(
            Math.min(remainingToIssue, Math.max(0, liveOnHand), usablePool),
            unitPrecision
          );

      const coverableShortageNow =
        !order.isCancelled && item.shortageQuantity > 0 && liveAvailableToAllocate > 0
          ? roundQty(
              Math.min(item.shortageQuantity, liveAvailableToAllocate),
              unitPrecision
            )
          : 0;

      if (coverableShortageNow > 0) {
        coverableMaterialsCount += 1;
      }

      return {
        ...item,
        remainingToIssue,
        liveOnHand,
        liveReservedTotal,
        liveAvailableToAllocate,
        orderReservedForLine,
        maxIssuableNow,
        coverableShortageNow,
      };
    });

    const totalShortageLines = itemsWithLiveStock.filter(
      (i) => i.shortageQuantity > 0
    ).length;
    const totalRemainingLines = itemsWithLiveStock.filter(
      (i) => i.remainingToIssue > 0
    ).length;
    const hasIssuedAny = itemsWithLiveStock.some((i) => i.issuedQuantity > 0);
    const allFullyIssued =
      itemsWithLiveStock.length > 0 && totalRemainingLines === 0 && hasIssuedAny;

    return {
      order,
      derivedStatus,
      derivedStatusLabelAr: ISSUE_ORDER_STATUS_META[derivedStatus].labelAr,
      materialsCount: new Set(order.items.map((i) => i.materialId)).size,
      totalLinesCount: order.items.length,
      hasShortage: totalShortageLines > 0,
      totalShortageLines,
      totalRemainingLines,
      hasIssuedAny,
      allFullyIssued,
      canCoverShortageNow: coverableMaterialsCount > 0,
      coverableMaterialsCount,
      itemsWithLiveStock,
    };
  });
}

// ============================================================================
// DYNAMIC ALERTS, KPI OVERVIEW & REORDER PRIORITY ENGINE (SECTIONS 5, 6, 35)
// ============================================================================

export function computeInventoryAlerts(params: {
  balances: ComputedMaterialBalance[];
  films: ComputedFilmAvailability[];
  computedIssueOrders: ComputedIssueOrder[];
}): InventoryAlertItem[] {
  const { balances, films, computedIssueOrders } = params;
  const alerts: InventoryAlertItem[] = [];

  // 1. Data inconsistency (highest priority — never hidden!)
  for (const b of balances) {
    if (b.hasDataInconsistency || b.hasAmbiguousLegacyMovements) {
      alerts.push({
        alertId: `ALT-INCONS-${b.material.materialId}`,
        kind: "DATA_INCONSISTENCY",
        severity: "critical",
        kindLabelAr: "خلل اتساق بيانات مخزنية",
        materialId: b.material.materialId,
        materialCode: b.material.code,
        materialNameAr: b.material.nameAr,
        unit: b.material.unit,
        relevantQty: b.available,
        relevantQtyLabelAr: `المتاح المشتق: ${formatQty(b.available, b.material.unitKind)} ${b.material.unit}`,
        affectedOrders: b.linkedOrderIds,
        issueOrderId: null,
        descriptionAr: b.inconsistencyReasonsAr.join(" "),
        recommendedAction: "OPEN_MATERIAL",
        recommendedActionLabelAr: "فحص ومعالجة التعارض",
      });
    }
  }

  // 2. Order allocation shortage
  for (const b of balances) {
    if (b.openShortageQty > 0) {
      const shortageOrders = b.activeReservations
        .filter((r) => r.shortageQty > 0)
        .map((r) => r.orderId);
      const linkedIssue = computedIssueOrders.find(
        (io) =>
          !io.order.isCancelled &&
          io.itemsWithLiveStock.some(
            (it) => it.materialId === b.material.materialId && it.shortageQuantity > 0
          )
      );
      const canCoverNow = b.available > 0;
      alerts.push({
        alertId: `ALT-SHORT-${b.material.materialId}`,
        kind: "ORDER_SHORTAGE",
        severity: "critical",
        kindLabelAr: "نقص يمنع استكمال تخصيص طلب",
        materialId: b.material.materialId,
        materialCode: b.material.code,
        materialNameAr: b.material.nameAr,
        unit: b.material.unit,
        relevantQty: b.openShortageQty,
        relevantQtyLabelAr: `العجز المسجل: ${formatQty(b.openShortageQty, b.material.unitKind)} ${b.material.unit}`,
        affectedOrders: shortageOrders,
        issueOrderId: linkedIssue?.order.issueOrderId ?? null,
        descriptionAr: canCoverNow
          ? `يتوفر الآن ${formatQty(b.available, b.material.unitKind)} ${b.material.unit} متاح للتخصيص — يمكنك استكمال حجز الطلب ${shortageOrders.join("، ")} من أمر الصرف دون صرف تلقائي.`
          : `الرصيد المتاح لا يغطي احتياج ${shortageOrders.join("، ")} بعجز ${formatQty(b.openShortageQty, b.material.unitKind)} ${b.material.unit}.`,
        recommendedAction: canCoverNow ? "COVER_SHORTAGE" : "SUPPLY",
        recommendedActionLabelAr: canCoverNow
          ? "استكمال حجز النقص"
          : "تسجيل توريد لتغطية النقص",
      });
    }
  }

  // 3. Issue orders needing material completion
  for (const io of computedIssueOrders) {
    if (!io.order.isCancelled && io.hasShortage) {
      const firstShort = io.itemsWithLiveStock.find((i) => i.shortageQuantity > 0)!;
      alerts.push({
        alertId: `ALT-ISS-${io.order.issueOrderId}`,
        kind: "ISSUE_NEEDS_MATERIALS",
        severity: "high",
        kindLabelAr: "أمر صرف يحتاج إلى استكمال مواد",
        materialId: firstShort.materialId,
        materialCode: firstShort.materialCode,
        materialNameAr: firstShort.materialNameAr,
        unit: firstShort.unit,
        relevantQty: firstShort.shortageQuantity,
        relevantQtyLabelAr: `أمر ${io.order.issueOrderId} · نقص ${formatQty(firstShort.shortageQuantity, "PIECE")} ${firstShort.unit}`,
        affectedOrders: [io.order.orderId],
        issueOrderId: io.order.issueOrderId,
        descriptionAr: io.canCoverShortageNow
          ? `الأمر ${io.order.issueOrderId} للطلب ${io.order.orderId} لديه مواد أصبحت متاحة لتغطية النقص واستكمال الحجز.`
          : `لا يمكن صرف كامل بنود الأمر ${io.order.issueOrderId} للطلب ${io.order.orderId} قبل استكمال نقص ${firstShort.materialNameAr}.`,
        recommendedAction: "OPEN_ISSUE",
        recommendedActionLabelAr: "فتح أمر الصرف",
      });
    }
  }

  // 4. Zero Available (when not already covered exclusively as inconsistency)
  for (const b of balances) {
    if (b.material.isActive && b.stockStatus === "ZERO_AVAILABLE") {
      alerts.push({
        alertId: `ALT-ZERO-${b.material.materialId}`,
        kind: "ZERO_AVAILABLE",
        severity: "high",
        kindLabelAr: "نفاد الرصيد المتاح للتخصيص",
        materialId: b.material.materialId,
        materialCode: b.material.code,
        materialNameAr: b.material.nameAr,
        unit: b.material.unit,
        relevantQty: 0,
        relevantQtyLabelAr: `المتاح: 0 ${b.material.unit} (الفعلي ${formatQty(b.onHand, b.material.unitKind)} محجوز بالكامل)`,
        affectedOrders: b.linkedOrderIds,
        issueOrderId: null,
        descriptionAr: `الرصيد الفعلي (${formatQty(b.onHand, b.material.unitKind)} ${b.material.unit}) محجوز بالكامل للطلبات القائمة ولا توجد كمية متاحة لتخصيص طلب جديد.`,
        recommendedAction: "SUPPLY",
        recommendedActionLabelAr: "تسجيل توريد",
      });
    }
  }

  // 5. Film unavailable for new orders
  for (const film of films) {
    if (!film.availableForNewOrders && film.materialBalance.material.isActive) {
      const mat = film.materialBalance.material;
      alerts.push({
        alertId: `ALT-FILM-${mat.materialId}`,
        kind: "FILM_UNAVAILABLE",
        severity: "warning",
        kindLabelAr: "فيلم لون غير متاح لطلبات جديدة",
        materialId: mat.materialId,
        materialCode: mat.code,
        materialNameAr: film.finishNameAr,
        unit: mat.unit,
        relevantQty: film.materialBalance.available,
        relevantQtyLabelAr: `المتاح: ${formatQty(film.materialBalance.available, mat.unitKind)} ${mat.unit} / حد الإتاحة: ${formatQty(film.threshold, mat.unitKind)} ${mat.unit}`,
        affectedOrders: film.materialBalance.linkedOrderIds,
        issueOrderId: null,
        descriptionAr:
          film.blockingReasonAr ??
          `فيلم ${film.finishNameAr} دون حد إتاحة اللون للعميل.`,
        recommendedAction: "OPEN_FILM",
        recommendedActionLabelAr: "مراجعة إعدادات اللون",
      });
    }
  }

  // 6. Below Reorder Point (strictly distinct from out-of-stock!)
  for (const b of balances) {
    if (b.material.isActive && b.stockStatus === "LOW_STOCK") {
      alerts.push({
        alertId: `ALT-REORDER-${b.material.materialId}`,
        kind: "BELOW_REORDER",
        severity: "warning",
        kindLabelAr: "مادة تحت حد إعادة الطلب",
        materialId: b.material.materialId,
        materialCode: b.material.code,
        materialNameAr: b.material.nameAr,
        unit: b.material.unit,
        relevantQty: b.available,
        relevantQtyLabelAr: `المتاح: ${formatQty(b.available, b.material.unitKind)} ${b.material.unit} / الحد: ${formatQty(b.material.reorderPoint, b.material.unitKind)} ${b.material.unit}`,
        affectedOrders: b.linkedOrderIds,
        issueOrderId: null,
        descriptionAr: `المادة ليست نافدة فعلياً (الرصيد الفعلي ${formatQty(b.onHand, b.material.unitKind)} ${b.material.unit})، لكن المتاح للتخصيص انخفض عند أو دون حد إعادة الطلب.`,
        recommendedAction: "SUPPLY",
        recommendedActionLabelAr: "عرض التفاصيل / توريد",
      });
    }
  }

  return alerts;
}

export function computeInventoryOverview(params: {
  balances: ComputedMaterialBalance[];
  films: ComputedFilmAvailability[];
  computedIssueOrders: ComputedIssueOrder[];
}): InventoryOverviewMetrics {
  const { balances, films, computedIssueOrders } = params;
  const active = balances.filter((b) => b.material.isActive);

  const affectedOrderSet = new Set<string>();
  for (const b of active) {
    for (const r of b.activeReservations) {
      if (r.shortageQty > 0) affectedOrderSet.add(r.orderId);
    }
  }
  for (const io of computedIssueOrders) {
    if (!io.order.isCancelled && io.hasShortage) {
      affectedOrderSet.add(io.order.orderId);
    }
  }

  const affectedOrderCodes = Array.from(affectedOrderSet).sort();

  return {
    activeMaterialsCount: active.length,
    belowReorderCount: active.filter(
      (b) => b.stockStatus === "LOW_STOCK" || b.stockStatus === "ZERO_AVAILABLE"
    ).length,
    zeroAvailableCount: active.filter((b) => b.stockStatus === "ZERO_AVAILABLE").length,
    inconsistencyCount: active.filter((b) => b.hasDataInconsistency).length,
    materialsWithReservationsCount: active.filter((b) => b.reserved > 0).length,
    pendingIssueOrdersCount: computedIssueOrders.filter(
      (io) =>
        io.derivedStatus === "AWAITING_EXECUTION" ||
        io.derivedStatus === "NEEDS_MATERIALS" ||
        io.derivedStatus === "PARTIALLY_ISSUED"
    ).length,
    ordersAffectedByShortageCount: affectedOrderCodes.length,
    affectedOrderCodes,
    availableFilmsCount: films.filter((f) => f.availableForNewOrders).length,
    unavailableFilmsCount: films.filter((f) => !f.availableForNewOrders).length,
  };
}

export function computeReorderCandidates(
  balances: ComputedMaterialBalance[]
): ReorderCandidateItem[] {
  return balances
    .filter(
      (b) =>
        b.material.isActive &&
        (b.openShortageQty > 0 ||
          b.available <= b.material.reorderPoint ||
          b.hasDataInconsistency)
    )
    .map((b) => {
      const mat = b.material;
      const gapBelowReorder = roundQty(
        Math.max(0, mat.reorderPoint - Math.max(0, b.available)),
        mat.decimalPrecision
      );
      const targetQty = Math.max(mat.targetStockLevel, mat.reorderPoint * 2);
      const rawReplenish =
        Math.max(0, targetQty - Math.max(0, b.available)) + b.openShortageQty;
      const suggestedReplenishmentQty =
        mat.unitKind === "PIECE"
          ? Math.ceil(rawReplenish)
          : roundQty(rawReplenish, mat.decimalPrecision);

      const priority: ReorderCandidateItem["priority"] =
        b.openShortageQty > 0 || b.available <= 0 || b.hasDataInconsistency
          ? "URGENT"
          : b.available <= mat.reorderPoint * 0.65
            ? "HIGH"
            : "MEDIUM";

      const priorityLabelAr =
        priority === "URGENT"
          ? "عاجلة (نقص / نفاد متاح)"
          : priority === "HIGH"
            ? "مرتفعة"
            : "متوسطة";

      return {
        materialId: mat.materialId,
        materialCode: mat.code,
        materialNameAr: mat.nameAr,
        category: mat.category,
        unit: mat.unit,
        onHand: b.onHand,
        reserved: b.reserved,
        available: b.available,
        reorderPoint: mat.reorderPoint,
        targetStockLevel: targetQty,
        gapBelowReorder,
        suggestedReplenishmentQty,
        incomingQty: mat.incomingQty,
        incomingEtaAr: mat.incomingEtaAr,
        affectedOrders: b.linkedOrderIds,
        openShortageQty: b.openShortageQty,
        priority,
        priorityLabelAr,
      };
    })
    .sort((a, b) => {
      const weight = { URGENT: 3, HIGH: 2, MEDIUM: 1 };
      if (weight[b.priority] !== weight[a.priority]) {
        return weight[b.priority] - weight[a.priority];
      }
      return b.openShortageQty - a.openShortageQty || b.gapBelowReorder - a.gapBelowReorder;
    });
}

// ============================================================================
// UNIFIED APPEND-ONLY LEDGER BUILDER (SECTIONS 16, 17, 18)
// ============================================================================

export function buildUnifiedLedgerRows(params: {
  materials: InventoryMaterialCatalogDto[];
  stockMovements: InventoryStockMovementDto[];
  reservationEvents: InventoryReservationEventDto[];
}): UnifiedLedgerRow[] {
  const { materials, stockMovements, reservationEvents } = params;
  const matMap = new Map(materials.map((m) => [m.materialId, m]));
  const rows: UnifiedLedgerRow[] = [];

  for (const m of stockMovements) {
    const mat = matMap.get(m.materialId);
    const eff = getEffectivePhysicalDelta(m);
    const meta = MOVEMENT_TYPE_META[m.movementType] ?? MOVEMENT_TYPE_META.SUPPLY_RECEIPT;

    let legacyWarningAr: string | null = null;
    if (m.movementType === "LEGACY_APPROVAL_DEDUCTION") {
      if (m.legacyInterpretation === "AMBIGUOUS_WARNING") {
        legacyWarningAr =
          "قيد تاريخي بمسمى «خصم اعتماد» ذو أثر ملتبس — لم يُخصم تلقائياً من الرصيد الفعلي منعاً للخصم المزدوج.";
      } else if (m.legacyInterpretation === "RESERVATION_ONLY") {
        legacyWarningAr =
          "قيد تاريخي «خصم اعتماد» فُسِّر كحدث حجز تخصيصي (أثر الرصيد الفعلي = 0).";
      } else {
        legacyWarningAr =
          "قيد تاريخي «خصم اعتماد» موثق كصرف فعلي سابق قبل تحديث السياسة.";
      }
    }

    rows.push({
      rowId: `MOV::${m.movementId}`,
      recordKind: "PHYSICAL_MOVEMENT",
      refCode: m.movementId,
      createdAt: m.createdAt,
      materialId: m.materialId,
      materialCode: mat?.code ?? m.materialId,
      materialNameAr: mat?.nameAr ?? m.materialId,
      unit: m.unit,
      typeCode: m.movementType,
      typeLabelAr: m.legacyLabelAr ? `${meta.labelAr}: ${m.legacyLabelAr}` : meta.labelAr,
      affectsOnHand: eff.delta !== 0,
      affectsReserved: false,
      impactScopeLabelAr:
        eff.delta !== 0
          ? "يؤثر في الرصيد الفعلي"
          : "بدون أثر فعلي (تنبيه / مرجع تاريخي)",
      signedPhysicalDelta: eff.delta,
      signedReservationDelta: 0,
      shortageDelta: 0,
      quantity: m.quantity,
      previousBalance: m.previousBalance,
      resultingBalance: m.resultingBalance,
      orderId: m.orderId,
      documentId: m.documentId,
      relatedMovementId: m.relatedMovementId,
      actorName: m.actorName,
      actorRole: m.actorRole,
      reasonAr: m.reasonAr,
      notesAr: m.notesAr,
      legacyWarningAr,
      sourceMovement: m,
    });
  }

  for (const r of reservationEvents) {
    const mat = matMap.get(r.materialId);
    const meta =
      RESERVATION_EVENT_META[r.eventType] ?? RESERVATION_EVENT_META.APPROVAL_RESERVATION;

    rows.push({
      rowId: `RSV::${r.eventId}`,
      recordKind: "RESERVATION_EVENT",
      refCode: r.eventId,
      createdAt: r.createdAt,
      materialId: r.materialId,
      materialCode: mat?.code ?? r.materialId,
      materialNameAr: mat?.nameAr ?? r.materialId,
      unit: r.unit,
      typeCode: r.eventType,
      typeLabelAr: meta.labelAr,
      affectsOnHand: false, // STRICT: Reservation events NEVER change On-Hand (0 physical delta!)
      affectsReserved: r.signedReservationDelta !== 0 || r.shortageDelta !== 0,
      impactScopeLabelAr: "يؤثر في الحجز فقط (الرصيد الفعلي = 0)",
      signedPhysicalDelta: 0,
      signedReservationDelta: r.signedReservationDelta,
      shortageDelta: r.shortageDelta,
      quantity: r.quantity,
      previousBalance: null,
      resultingBalance: null,
      orderId: r.orderId,
      documentId:
        r.relatedIssueOrderId ?? r.relatedRevisionId ?? r.relatedApprovalId ?? null,
      relatedMovementId: r.relatedMovementId,
      actorName: r.actorName,
      actorRole: r.actorRole,
      reasonAr: r.reasonAr,
      notesAr: null,
      legacyWarningAr: null,
      sourceReservationEvent: r,
    });
  }

  return rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

// ============================================================================
// SEARCH, FILTER & SORT ENGINE (SECTION 12)
// ============================================================================

export function filterAndSortMaterialBalances(
  balances: ComputedMaterialBalance[],
  filters: InventoryFiltersState
): ComputedMaterialBalance[] {
  const q = filters.search.trim().toLowerCase();

  const filtered = balances.filter((b) => {
    const mat = b.material;
    if (q) {
      const catLabel = MATERIAL_CATEGORY_META[mat.category]?.labelAr ?? "";
      const hay = `${mat.code} ${mat.nameAr} ${catLabel} ${mat.finishSku ?? ""} ${mat.storageLocation ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.category !== "ALL" && mat.category !== filters.category) return false;
    if (filters.unit !== "ALL" && mat.unit !== filters.unit) return false;
    if (filters.status !== "ALL" && b.stockStatus !== filters.status) return false;
    if (
      filters.onlyBelowReorder &&
      b.stockStatus !== "LOW_STOCK" &&
      b.stockStatus !== "ZERO_AVAILABLE"
    ) {
      return false;
    }
    if (filters.onlyZeroAvailable && b.stockStatus !== "ZERO_AVAILABLE") {
      return false;
    }
    if (filters.onlyWithReservations && b.reserved <= 0) {
      return false;
    }
    if (
      filters.orderId !== "ALL" &&
      !b.linkedOrderIds.includes(filters.orderId)
    ) {
      return false;
    }
    return true;
  });

  const dir = filters.sortDir === "asc" ? 1 : -1;

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case "name":
        return a.material.nameAr.localeCompare(b.material.nameAr, "ar") * dir;
      case "code":
        return a.material.code.localeCompare(b.material.code) * dir;
      case "onHand":
        return (a.onHand - b.onHand) * dir;
      case "available":
        return (a.available - b.available) * dir;
      case "wasteRate":
        return (a.material.wasteRate - b.material.wasteRate) * dir;
      case "lastMovement": {
        const ta = a.lastMovementAt ? Date.parse(a.lastMovementAt) : 0;
        const tb = b.lastMovementAt ? Date.parse(b.lastMovementAt) : 0;
        return (ta - tb) * dir;
      }
      case "nearDepletion":
      default: {
        // Prioritize inconsistency & open shortage first when ascending
        if (a.hasDataInconsistency !== b.hasDataInconsistency) {
          return (a.hasDataInconsistency ? -1 : 1) * dir;
        }
        if (a.openShortageQty !== b.openShortageQty) {
          return (b.openShortageQty - a.openShortageQty) * dir;
        }
        return (a.nearDepletionRatio - b.nearDepletionRatio) * dir;
      }
    }
  });
}

// ============================================================================
// EXPORT BUILDERS (JSON, SCREEN 03 FILMS JSON, FORMULA-SAFE CSV) — SECTION 36
// ============================================================================

export function escapeCsvCellSafe(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  // Protect against spreadsheet formula injection (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildMaterialsCsv(balances: ComputedMaterialBalance[]): string {
  const headers = [
    "رمز المادة",
    "اسم المادة",
    "التصنيف",
    "الوحدة",
    "الرصيد الفعلي",
    "المحجوز للطلبات",
    "المتاح للتخصيص",
    "النقص المسجل",
    "حد إعادة الطلب",
    "نسبة الهالك %",
    "الحالة",
    "الطلبات المرتبطة",
    "موقع التخزين",
  ];

  const lines = [headers.map(escapeCsvCellSafe).join(",")];
  for (const b of balances) {
    const m = b.material;
    lines.push(
      [
        m.code,
        m.nameAr,
        MATERIAL_CATEGORY_META[m.category]?.labelAr ?? m.category,
        m.unit,
        formatQty(b.onHand, m.unitKind),
        formatQty(b.reserved, m.unitKind),
        formatQty(b.available, m.unitKind),
        formatQty(b.openShortageQty, m.unitKind),
        formatQty(m.reorderPoint, m.unitKind),
        roundQty(m.wasteRate * 100, 1),
        b.stockStatusLabelAr,
        b.linkedOrderIds.join(" | "),
        m.storageLocation ?? "",
      ]
        .map(escapeCsvCellSafe)
        .join(",")
    );
  }
  // UTF-8 BOM for flawless Arabic rendering in Excel
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildInventoryExportPayload(workspace: InventoryWorkspaceResponse) {
  const { balances } = computeAllMaterialBalances({
    materials: workspace.materials,
    stockMovements: workspace.stockMovements,
    reservationEvents: workspace.reservationEvents,
  });
  const films = computeFilmAvailabilities(balances);

  return {
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    sourceScreen: "14-inventory",
    materials: workspace.materials,
    stockMovements: workspace.stockMovements,
    reservationEvents: workspace.reservationEvents,
    activeReservations: balances.flatMap((b) => b.activeReservations),
    materialIssueOrders: workspace.issueOrders,
    stockSettings: workspace.config,
    filmAvailabilityRules: films.map((f) => ({
      materialId: f.materialBalance.material.materialId,
      finishCode: f.finishCode,
      finishSku: f.finishSku,
      finishNameAr: f.finishNameAr,
      customerAvailabilityThreshold: f.threshold,
      customerVisibilityEnabled: f.customerVisibilityEnabled,
      availableQty: f.materialBalance.available,
      availableForNewOrders: f.availableForNewOrders,
      incompatibleModels: f.incompatibleModels,
    })),
    auditEvents: workspace.auditEvents,
  };
}

export function buildScreen03FilmsExportPayload(
  films: ComputedFilmAvailability[],
  config: InventorySystemConfigDto
) {
  return {
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    targetScreen: "03-configurator",
    unavailableDisplayMode: config.unavailableFilmDisplayMode,
    noteAr:
      "توفر اللون في المخزون لا يتجاوز قواعد توافق الموديل واللون (مثل عدم توافق GLASS-S مع الجوز الداكن).",
    finishes: films.map((f) => ({
      finishCode: f.finishCode,
      finishSku: f.finishSku,
      finishNameAr: f.finishNameAr,
      finishTypeAr: f.finishTypeAr,
      availableForNewOrders: f.availableForNewOrders,
      statusLabelAr: f.statusLabelAr,
      availableAreaSqm: f.materialBalance.available,
      customerAvailabilityThresholdSqm: f.threshold,
      approxDoorsCapacity: f.approxDoorsCapacity,
      incompatibleModels: f.incompatibleModels,
      incompatibilityNoteAr: f.incompatibilityNoteAr,
    })),
  };
}

// ============================================================================
// JSON IMPORT VALIDATION & CONFLICT DETECTION ENGINE (SECTIONS 18 & 36)
// ============================================================================

const VALID_CATEGORIES = new Set<MaterialCategoryKey>([
  "RAW_MATERIALS",
  "DECORATIVE_FILMS",
  "LOCKS",
  "HINGES",
  "ARCHITRAVES",
  "RUBBER",
  "FRAMES",
  "PACKAGING",
  "ADHESIVES",
]);

export function validateInventoryImportJson(
  rawJson: string,
  existingMovementIds: Set<string> = new Set()
): InventoryImportValidationResult {
  const errorsAr: string[] = [];
  const warningsAr: string[] = [];
  const conflicts: InventoryImportConflict[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      errorsAr: ["تعذر تحليل ملف JSON — تأكد من سلامة الصياغة قبل الاستيراد."],
      warningsAr: [],
      conflicts: [],
      summary: {
        schemaVersion: "unknown",
        materialsCount: 0,
        movementsCount: 0,
        reservationEventsCount: 0,
        issueOrdersCount: 0,
        legacyApprovalMovementsCount: 0,
      },
      normalizedPayload: null,
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      errorsAr: ["بنية الملف المستورد غير صالحة (يجب أن يكون كائن JSON)."],
      warningsAr: [],
      conflicts: [],
      summary: {
        schemaVersion: "unknown",
        materialsCount: 0,
        movementsCount: 0,
        reservationEventsCount: 0,
        issueOrdersCount: 0,
        legacyApprovalMovementsCount: 0,
      },
      normalizedPayload: null,
    };
  }

  const obj = parsed as Record<string, unknown>;
  const schemaVersion =
    typeof obj.schemaVersion === "string" ? obj.schemaVersion : "";
  if (!schemaVersion || !["1.0.0", "1.0"].includes(schemaVersion)) {
    errorsAr.push(
      `إصدار المخطط (${schemaVersion || "غير محدد"}) غير مدعوم — المتوقع schemaVersion: "1.0.0".`
    );
  }

  const rawMaterials = Array.isArray(obj.materials) ? obj.materials : [];
  if (rawMaterials.length === 0) {
    errorsAr.push("الملف المستورد لا يحتوي على قائمة مواد (materials) صالحة.");
  }

  const seenMatIds = new Set<string>();
  const seenCodes = new Set<string>();
  const normalizedMaterials: InventoryMaterialCatalogDto[] = [];
  const nowIso = new Date().toISOString();

  for (const item of rawMaterials) {
    if (!item || typeof item !== "object") {
      errorsAr.push("أحد عناصر المواد في الملف غير صالح.");
      continue;
    }
    const r = item as Record<string, unknown>;
    const materialId = String(r.materialId ?? r.code ?? "").trim();
    const code = String(r.code ?? r.materialId ?? "").trim();
    const nameAr = String(r.nameAr ?? r.name ?? "").trim();
    const unit = String(r.unit ?? "").trim();
    const cat = String(r.category ?? "RAW_MATERIALS").trim() as MaterialCategoryKey;

    if (!materialId || !code || !nameAr) {
      errorsAr.push("توجد مادة تفتقر إلى الرمز أو الاسم العربي.");
      continue;
    }
    if (seenMatIds.has(materialId) || seenCodes.has(code)) {
      errorsAr.push(`تكرار رمز المادة «${code}» داخل الملف المستورد.`);
      continue;
    }
    seenMatIds.add(materialId);
    seenCodes.add(code);

    if (
      !unit ||
      !(ALLOWED_MATERIAL_UNITS as readonly string[]).includes(unit)
    ) {
      errorsAr.push(`وحدة القياس «${unit || "فارغة"}» غير صالحة للمادة ${code}.`);
      continue;
    }

    const unitKind: MaterialUnitKind =
      r.unitKind === "CONTINUOUS" ||
      unit === "متر" ||
      unit === "متر مربع" ||
      unit === "لفة" ||
      unit === "لتر"
        ? "CONTINUOUS"
        : "PIECE";
    const openingBalance = Number(r.openingBalance ?? 0);
    const reorderPoint = Number(r.reorderPoint ?? 0);
    const targetStockLevel = Number(r.targetStockLevel ?? Math.max(reorderPoint * 2, 10));
    const wasteRate = Number(r.wasteRate ?? 0);

    if (
      !Number.isFinite(openingBalance) ||
      openingBalance < 0 ||
      !Number.isFinite(reorderPoint) ||
      reorderPoint < 0 ||
      !Number.isFinite(wasteRate) ||
      wasteRate < 0 ||
      wasteRate > 0.5
    ) {
      errorsAr.push(`قيم كمية أو هالك غير منطقية للمادة ${code}.`);
      continue;
    }

    normalizedMaterials.push({
      materialId,
      code,
      legacyAliasCodes: Array.isArray(r.legacyAliasCodes)
        ? r.legacyAliasCodes.map(String)
        : [],
      nameAr,
      descriptionAr: typeof r.descriptionAr === "string" ? r.descriptionAr : null,
      category: VALID_CATEGORIES.has(cat) ? cat : "RAW_MATERIALS",
      unit,
      unitKind,
      decimalPrecision: unitKind === "PIECE" ? 0 : 2,
      openingBalance,
      reorderPoint,
      targetStockLevel,
      wasteRate,
      incomingQty: Math.max(0, Number(r.incomingQty ?? 0) || 0),
      incomingEtaAr: typeof r.incomingEtaAr === "string" ? r.incomingEtaAr : null,
      storageLocation: typeof r.storageLocation === "string" ? r.storageLocation : null,
      isActive: r.isActive !== false,
      isDecorativeFilm: Boolean(r.isDecorativeFilm || cat === "DECORATIVE_FILMS"),
      finishCode: typeof r.finishCode === "string" ? r.finishCode : null,
      finishSku: typeof r.finishSku === "string" ? r.finishSku : null,
      finishTypeAr: typeof r.finishTypeAr === "string" ? r.finishTypeAr : null,
      visualPattern:
        typeof r.visualPattern === "string"
          ? (r.visualPattern as InventoryMaterialCatalogDto["visualPattern"])
          : null,
      customerAvailabilityThreshold:
        r.customerAvailabilityThreshold !== undefined &&
        r.customerAvailabilityThreshold !== null
          ? Number(r.customerAvailabilityThreshold)
          : null,
      customerVisibilityEnabled: r.customerVisibilityEnabled !== false,
      incompatibleModels: Array.isArray(r.incompatibleModels)
        ? r.incompatibleModels.map(String)
        : [],
      incompatibilityNoteAr:
        typeof r.incompatibilityNoteAr === "string" ? r.incompatibilityNoteAr : null,
      sqftPerDoorRef:
        typeof r.sqftPerDoorRef === "number" ? r.sqftPerDoorRef : null,
      source: "IMPORTED_JSON",
      createdAt: typeof r.createdAt === "string" ? r.createdAt : nowIso,
      updatedAt: nowIso,
    });
  }

  // Validate movements
  const rawMovements = Array.isArray(obj.stockMovements) ? obj.stockMovements : [];
  const seenMovIds = new Set<string>();
  const normalizedMovements: InventoryStockMovementDto[] = [];
  let legacyApprovalMovementsCount = 0;

  for (const m of rawMovements) {
    if (!m || typeof m !== "object") continue;
    const r = m as Record<string, unknown>;
    const movementId = String(r.movementId ?? "").trim();
    const materialId = String(r.materialId ?? "").trim();
    if (!movementId) {
      errorsAr.push("توجد حركة مخزنية بدون معرف فريد (movementId).");
      continue;
    }
    if (seenMovIds.has(movementId)) {
      errorsAr.push(`تكرار معرف الحركة «${movementId}» داخل الملف المستورد.`);
      conflicts.push({
        kind: "DUPLICATE_MOVEMENT_ID",
        severity: "error",
        materialCode: materialId || null,
        titleAr: `تكرار حركة مخزنية (${movementId})`,
        detailsAr: "يحتوي الملف المستورد على حركتين بنفس المعرف الفريد.",
      });
      continue;
    }
    seenMovIds.add(movementId);

    if (!seenMatIds.has(materialId)) {
      errorsAr.push(`الحركة ${movementId} تشير إلى مادة غير موجودة (${materialId}).`);
      conflicts.push({
        kind: "UNKNOWN_MATERIAL_REF",
        severity: "error",
        materialCode: materialId,
        titleAr: `مادة غير معروفة (${materialId})`,
        detailsAr: `الحركة ${movementId} مرتبطة بمادة غير مدرجة في كتالوج الملف.`,
      });
      continue;
    }

    if (existingMovementIds.has(movementId)) {
      warningsAr.push(`الحركة ${movementId} موجودة مسبقاً في السجل الحالي ولن تتكرر.`);
    }

    const rawType = String(r.movementType ?? "SUPPLY_RECEIPT").trim();
    const quantity = Math.abs(Number(r.quantity ?? 0));
    if (!Number.isFinite(quantity)) {
      errorsAr.push(`كمية غير صالحة في الحركة ${movementId}.`);
      continue;
    }

    // Handle historical «خصم اعتماد» gracefully (Section 18)
    const isLegacyApproval =
      rawType === "LEGACY_APPROVAL_DEDUCTION" ||
      rawType === "خصم اعتماد" ||
      String(r.legacyLabelAr ?? "").includes("خصم اعتماد");

    let movementType = rawType as InventoryStockMovementDto["movementType"];
    let legacyInterpretation: InventoryStockMovementDto["legacyInterpretation"] =
      (r.legacyInterpretation as InventoryStockMovementDto["legacyInterpretation"]) ??
      null;
    let signedDelta = Number(r.signedDelta ?? 0);

    if (isLegacyApproval) {
      legacyApprovalMovementsCount += 1;
      movementType = "LEGACY_APPROVAL_DEDUCTION";
      if (
        legacyInterpretation !== "PHYSICAL_ISSUE" &&
        legacyInterpretation !== "RESERVATION_ONLY"
      ) {
        legacyInterpretation = "AMBIGUOUS_WARNING";
        signedDelta = 0;
        warningsAr.push(
          `الحركة التاريخية ${movementId} تحمل مسمى «خصم اعتماد» بنوع ملتبس — لن تُخصم تلقائياً من الرصيد الفعلي وسيظهر تحذير.`
        );
        conflicts.push({
          kind: "AMBIGUOUS_LEGACY_MOVEMENT",
          severity: "warning",
          materialCode: materialId,
          titleAr: `قيد «خصم اعتماد» تاريخي ملتبس (${movementId})`,
          detailsAr:
            "لم يتم افتراض خصم رصيد فعلي تلقائياً لمنع الخصم المزدوج مع شاشة الاعتماد 07.",
        });
      } else if (legacyInterpretation === "RESERVATION_ONLY") {
        signedDelta = 0;
      } else {
        signedDelta = -quantity;
      }
    } else if (r.signedDelta === undefined) {
      const negativeTypes = new Set(["PRODUCTION_ISSUE", "STOCKTAKE_NEGATIVE"]);
      signedDelta = negativeTypes.has(movementType) ? -quantity : quantity;
    }

    normalizedMovements.push({
      movementId,
      idempotencyKey: null,
      materialId,
      movementType,
      signedDelta,
      quantity,
      unit: String(r.unit ?? "قطعة"),
      previousBalance: Number(r.previousBalance ?? 0),
      resultingBalance: Number(r.resultingBalance ?? 0),
      orderId: typeof r.orderId === "string" ? r.orderId : null,
      documentId: typeof r.documentId === "string" ? r.documentId : null,
      supplierName: typeof r.supplierName === "string" ? r.supplierName : null,
      relatedMovementId:
        typeof r.relatedMovementId === "string" ? r.relatedMovementId : null,
      legacyLabelAr: isLegacyApproval
        ? String(r.legacyLabelAr ?? "خصم اعتماد")
        : null,
      legacyInterpretation,
      reasonAr: String(r.reasonAr ?? r.reason ?? "مستورد من ملف JSON"),
      notesAr: typeof r.notesAr === "string" ? r.notesAr : null,
      actorId: String(r.actorId ?? "IMPORT"),
      actorName: String(r.actorName ?? "بيانات مستوردة"),
      actorRole: String(r.actorRole ?? "استيراد JSON"),
      source: "IMPORTED_JSON",
      createdAt: typeof r.createdAt === "string" ? r.createdAt : nowIso,
    });
  }

  // Validate reservation events
  const rawResEvents = Array.isArray(obj.reservationEvents)
    ? obj.reservationEvents
    : [];
  const seenResIds = new Set<string>();
  const normalizedResEvents: InventoryReservationEventDto[] = [];

  for (const ev of rawResEvents) {
    if (!ev || typeof ev !== "object") continue;
    const r = ev as Record<string, unknown>;
    const eventId = String(r.eventId ?? "").trim();
    const materialId = String(r.materialId ?? "").trim();
    const orderId = String(r.orderId ?? "").trim();
    if (!eventId || !orderId) {
      errorsAr.push("يوجد حدث حجز يفتقر إلى معرف الحدث أو رقم الطلب المرتبط.");
      continue;
    }
    if (seenResIds.has(eventId)) {
      errorsAr.push(`تكرار معرف حدث الحجز «${eventId}».`);
      continue;
    }
    seenResIds.add(eventId);
    if (!seenMatIds.has(materialId)) {
      errorsAr.push(`حدث الحجز ${eventId} مرتبط بمادة غير معروفة (${materialId}).`);
      continue;
    }

    normalizedResEvents.push({
      eventId,
      idempotencyKey: null,
      reservationId: String(r.reservationId ?? `RSV-${orderId}-${materialId}`),
      materialId,
      orderId,
      eventType: String(
        r.eventType ?? "APPROVAL_RESERVATION"
      ) as InventoryReservationEventDto["eventType"],
      signedReservationDelta: Number(r.signedReservationDelta ?? r.quantity ?? 0),
      shortageDelta: Number(r.shortageDelta ?? 0),
      quantity: Math.abs(Number(r.quantity ?? 0)),
      unit: String(r.unit ?? "قطعة"),
      relatedApprovalId:
        typeof r.relatedApprovalId === "string" ? r.relatedApprovalId : null,
      relatedRevisionId:
        typeof r.relatedRevisionId === "string" ? r.relatedRevisionId : null,
      relatedIssueOrderId:
        typeof r.relatedIssueOrderId === "string" ? r.relatedIssueOrderId : null,
      relatedMovementId:
        typeof r.relatedMovementId === "string" ? r.relatedMovementId : null,
      reasonAr: String(r.reasonAr ?? "حجز مستورد"),
      actorId: String(r.actorId ?? "IMPORT"),
      actorName: String(r.actorName ?? "بيانات مستوردة"),
      actorRole: String(r.actorRole ?? "استيراد JSON"),
      source: "IMPORTED_JSON",
      createdAt: typeof r.createdAt === "string" ? r.createdAt : nowIso,
    });
  }

  // Validate issue orders
  const rawIssues = Array.isArray(obj.materialIssueOrders)
    ? obj.materialIssueOrders
    : Array.isArray(obj.issueOrders)
      ? obj.issueOrders
      : [];
  const normalizedIssues: InventoryIssueOrderDto[] = [];
  for (const io of rawIssues) {
    if (!io || typeof io !== "object") continue;
    const r = io as Record<string, unknown>;
    const issueOrderId = String(r.issueOrderId ?? "").trim();
    const orderId = String(r.orderId ?? "").trim();
    if (!issueOrderId || !orderId || !Array.isArray(r.items)) continue;
    normalizedIssues.push({
      issueOrderId,
      orderId,
      customerName: String(r.customerName ?? "عميل مستورد"),
      specVersion: String(r.specVersion ?? "SPEC-V1"),
      responsibleAr: String(r.responsibleAr ?? "أ. فهد المطيري"),
      notesAr: typeof r.notesAr === "string" ? r.notesAr : null,
      isCancelled: Boolean(r.isCancelled),
      cancelReasonAr: typeof r.cancelReasonAr === "string" ? r.cancelReasonAr : null,
      cancelledAt: typeof r.cancelledAt === "string" ? r.cancelledAt : null,
      items: r.items as InventoryIssueOrderDto["items"],
      relatedMovementIds: Array.isArray(r.relatedMovementIds)
        ? r.relatedMovementIds.map(String)
        : [],
      source: "IMPORTED_JSON",
      createdAt: typeof r.createdAt === "string" ? r.createdAt : nowIso,
      updatedAt: nowIso,
    });
  }

  // Run balance derivation on imported data to detect contradictory balances (reserved > onHand)!
  if (errorsAr.length === 0) {
    const check = computeAllMaterialBalances({
      materials: normalizedMaterials,
      stockMovements: normalizedMovements,
      reservationEvents: normalizedResEvents,
    });
    for (const b of check.balances) {
      if (b.available < 0) {
        warningsAr.push(
          `تحذير عدم اتساق بيانات في ${b.material.code}: المتاح المشتق سالب (${formatQty(b.available, b.material.unitKind)} ${b.material.unit}) — لن يُحوّل إلى صفر بصمت.`
        );
        conflicts.push({
          kind: "NEGATIVE_AVAILABLE",
          severity: "warning",
          materialCode: b.material.code,
          titleAr: `رصيد متاح سالب في ${b.material.code}`,
          detailsAr: `الفعلي ${formatQty(b.onHand, b.material.unitKind)} أقل من المحجوز ${formatQty(b.reserved, b.material.unitKind)} ${b.material.unit}.`,
        });
      }
    }
  }

  const ok = errorsAr.length === 0;
  return {
    ok,
    errorsAr,
    warningsAr,
    conflicts,
    summary: {
      schemaVersion: schemaVersion || "unknown",
      materialsCount: normalizedMaterials.length,
      movementsCount: normalizedMovements.length,
      reservationEventsCount: normalizedResEvents.length,
      issueOrdersCount: normalizedIssues.length,
      legacyApprovalMovementsCount,
    },
    normalizedPayload: ok
      ? {
          materials: normalizedMaterials,
          stockMovements: normalizedMovements,
          reservationEvents: normalizedResEvents,
          issueOrders: normalizedIssues,
          config:
            obj.stockSettings && typeof obj.stockSettings === "object"
              ? (obj.stockSettings as Partial<InventorySystemConfigDto>)
              : undefined,
        }
      : null,
  };
}
