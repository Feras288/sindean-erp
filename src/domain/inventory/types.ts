export const INVENTORY_SCHEMA_VERSION = "1.0.0" as const;

export type InventoryRoleKey =
  | "factory_manager"
  | "warehouse_manager"
  | "production_manager"
  | "coordinator"
  | "distributor"
  | "customer";

export type InventoryTabKey = "materials" | "films" | "ledger" | "issues";

export type MaterialCategoryKey =
  | "RAW_MATERIALS"
  | "DECORATIVE_FILMS"
  | "LOCKS"
  | "HINGES"
  | "ARCHITRAVES"
  | "RUBBER"
  | "FRAMES"
  | "PACKAGING"
  | "ADHESIVES";

export type MaterialUnitKind = "PIECE" | "CONTINUOUS";

export type MaterialStockStatus =
  | "NORMAL"
  | "LOW_STOCK"
  | "ZERO_AVAILABLE"
  | "DATA_INCONSISTENCY";

export type StockMovementType =
  | "OPENING_BALANCE"
  | "SUPPLY_RECEIPT"
  | "PRODUCTION_ISSUE"
  | "MATERIAL_RETURN"
  | "STOCKTAKE_POSITIVE"
  | "STOCKTAKE_NEGATIVE"
  | "CORRECTION_REVERSAL"
  | "REVISION_ADJUSTMENT"
  | "LEGACY_APPROVAL_DEDUCTION";

export type LegacyMovementInterpretation =
  | "PHYSICAL_ISSUE"
  | "RESERVATION_ONLY"
  | "AMBIGUOUS_WARNING";

export type ReservationEventType =
  | "APPROVAL_RESERVATION"
  | "SHORTAGE_RECORDED"
  | "SHORTAGE_COVERED"
  | "ISSUE_CONSUMED_RESERVATION"
  | "CANCELLATION_RELEASE"
  | "REVISION_INCREASE"
  | "REVISION_DECREASE"
  | "ADMIN_RESERVATION_ADJUST";

export type IssueOrderDerivedStatus =
  | "AWAITING_EXECUTION"
  | "NEEDS_MATERIALS"
  | "PARTIALLY_ISSUED"
  | "FULLY_ISSUED"
  | "CANCELLED";

export type StocktakeReasonCode =
  | "COUNT_VARIANCE"
  | "DAMAGE"
  | "LOSS"
  | "PRIOR_RECORD_ERROR"
  | "UNIT_CORRECTION"
  | "OTHER";

export type UnavailableFilmDisplayMode =
  | "SHOW_UNAVAILABLE_BADGE"
  | "HIDE_FROM_CONFIGURATOR";

export type FilmVisualPattern =
  | "solid_white"
  | "wood_light_oak"
  | "wood_natural_teak"
  | "solid_charcoal"
  | "wood_dark_walnut";

export type InventoryAlertKind =
  | "ORDER_SHORTAGE"
  | "ZERO_AVAILABLE"
  | "BELOW_REORDER"
  | "ISSUE_NEEDS_MATERIALS"
  | "FILM_UNAVAILABLE"
  | "DATA_INCONSISTENCY";

export type RevisionMaterialStateKind =
  | "RESERVED_UNISSUED"
  | "ISSUED_TO_FLOOR"
  | "CONSUMED_IN_PRODUCTION";

export interface InventoryMaterialCatalogDto {
  materialId: string;
  code: string;
  legacyAliasCodes: string[];
  nameAr: string;
  descriptionAr: string | null;
  category: MaterialCategoryKey;
  unit: string;
  unitKind: MaterialUnitKind;
  decimalPrecision: number;
  openingBalance: number;
  reorderPoint: number;
  targetStockLevel: number;
  wasteRate: number;
  incomingQty: number;
  incomingEtaAr: string | null;
  storageLocation: string | null;
  isActive: boolean;
  isDecorativeFilm: boolean;
  finishCode: string | null;
  finishSku: string | null;
  finishTypeAr: string | null;
  visualPattern: FilmVisualPattern | null;
  customerAvailabilityThreshold: number | null;
  customerVisibilityEnabled: boolean;
  incompatibleModels: string[];
  incompatibilityNoteAr: string | null;
  sqftPerDoorRef: number | null;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  createdAt: string;
  updatedAt: string;
}

export interface InventoryStockMovementDto {
  movementId: string;
  idempotencyKey: string | null;
  materialId: string;
  movementType: StockMovementType;
  signedDelta: number;
  quantity: number;
  unit: string;
  previousBalance: number;
  resultingBalance: number;
  orderId: string | null;
  documentId: string | null;
  supplierName: string | null;
  relatedMovementId: string | null;
  legacyLabelAr: string | null;
  legacyInterpretation: LegacyMovementInterpretation | null;
  reasonAr: string;
  notesAr: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  createdAt: string;
}

export interface InventoryReservationEventDto {
  eventId: string;
  idempotencyKey: string | null;
  reservationId: string;
  materialId: string;
  orderId: string;
  eventType: ReservationEventType;
  signedReservationDelta: number;
  shortageDelta: number;
  quantity: number;
  unit: string;
  relatedApprovalId: string | null;
  relatedRevisionId: string | null;
  relatedIssueOrderId: string | null;
  relatedMovementId: string | null;
  reasonAr: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  createdAt: string;
}

export interface InventoryIssueOrderItemDto {
  materialId: string;
  materialCode: string;
  materialNameAr: string;
  unit: string;
  baseQuantity: number;
  wasteRateAtCreation: number;
  wasteQuantity: number;
  requiredQuantity: number;
  allocatedQuantity: number;
  issuedQuantity: number;
  shortageQuantity: number;
  returnedQuantity: number;
  consumedOrScrapQuantity: number;
}

export interface InventoryIssueOrderDto {
  issueOrderId: string;
  orderId: string;
  customerName: string;
  specVersion: string;
  responsibleAr: string;
  notesAr: string | null;
  isCancelled: boolean;
  cancelReasonAr: string | null;
  cancelledAt: string | null;
  items: InventoryIssueOrderItemDto[];
  relatedMovementIds: string[];
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  createdAt: string;
  updatedAt: string;
}

export interface InventoryStocktakeAdjustmentDto {
  adjustmentId: string;
  materialId: string;
  recordedQuantity: number;
  countedQuantity: number;
  difference: number;
  reasonCode: StocktakeReasonCode;
  reasonAr: string;
  notesAr: string | null;
  hadReservationConflict: boolean;
  conflictResolutionAr: string | null;
  relatedMovementId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  createdAt: string;
}

export interface InventoryAuditEventDto {
  eventId: string;
  eventType: string;
  entityType: string;
  entityId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  beforeValueAr: string | null;
  afterValueAr: string | null;
  reasonAr: string;
  details: Record<string, unknown> | null;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  occurredAt: string;
}

export interface InventorySystemConfigDto {
  unavailableFilmDisplayMode: UnavailableFilmDisplayMode;
  allowPartialAllocationOnShortage: boolean;
  allowAdminNegativeAvailableOverride: boolean;
}

export interface PublicFilmAvailabilityItem {
  materialId: string;
  finishCode: string;
  finishSku: string;
  finishNameAr: string;
  finishTypeAr: string;
  visualPattern: FilmVisualPattern;
  descriptionAr: string | null;
  availableForNewOrders: boolean;
  statusLabelAr: string;
  displayBehaviorAr: string;
  incompatibleModels: string[];
  incompatibilityNoteAr: string | null;
}

export interface InventoryWorkspaceResponse {
  schemaVersion: typeof INVENTORY_SCHEMA_VERSION;
  generatedAt: string;
  role: InventoryRoleKey;
  restrictedExternalRole: boolean;
  config: InventorySystemConfigDto;
  materials: InventoryMaterialCatalogDto[];
  stockMovements: InventoryStockMovementDto[];
  reservationEvents: InventoryReservationEventDto[];
  issueOrders: InventoryIssueOrderDto[];
  stocktakeAdjustments: InventoryStocktakeAdjustmentDto[];
  auditEvents: InventoryAuditEventDto[];
  publicFilmAvailability: PublicFilmAvailabilityItem[];
}

// ============================================================================
// DERIVED ENGINE MODELS (SINGLE SOURCE OF TRUTH)
// ============================================================================

export interface ActiveOrderReservationSummary {
  reservationId: string;
  orderId: string;
  materialId: string;
  reservedQty: number;
  shortageQty: number;
  unit: string;
  firstReservedAt: string;
  lastUpdatedAt: string;
  relatedIssueOrderId: string | null;
  allocationStatus: "FULL" | "PARTIAL_SHORTAGE" | "SHORTAGE_ONLY";
}

export interface ComputedMaterialBalance {
  material: InventoryMaterialCatalogDto;
  /** Strictly derived from physical stock movements ledger */
  onHand: number;
  /** Strictly derived from active reservation events */
  reserved: number;
  /** Strictly onHand - reserved (NEVER silently clamped to 0!) */
  available: number;
  /** Open unallocated shortage across active orders */
  openShortageQty: number;
  hasDataInconsistency: boolean;
  inconsistencyReasonsAr: string[];
  hasAmbiguousLegacyMovements: boolean;
  stockStatus: MaterialStockStatus;
  stockStatusLabelAr: string;
  /** Visual gauge level 0..100 anchored to targetStockLevel (or 2x reorderPoint) */
  levelPercent: number;
  levelReferenceQty: number;
  levelBasisLabelAr: string;
  reorderMarkerPercent: number;
  nearDepletionRatio: number;
  activeReservations: ActiveOrderReservationSummary[];
  linkedOrderIds: string[];
  lastMovementAt: string | null;
  lastSupplyAt: string | null;
  physicalMovementsCount: number;
}

export interface ComputedFilmAvailability {
  materialBalance: ComputedMaterialBalance;
  finishCode: string;
  finishSku: string;
  finishNameAr: string;
  finishTypeAr: string;
  visualPattern: FilmVisualPattern;
  threshold: number;
  customerVisibilityEnabled: boolean;
  availableForNewOrders: boolean;
  statusLabelAr: string;
  blockingReasonAr: string | null;
  approxDoorsCapacity: number;
  sqftPerDoorRef: number;
  incompatibleModels: string[];
  incompatibilityNoteAr: string | null;
}

export interface ComputedIssueOrder {
  order: InventoryIssueOrderDto;
  derivedStatus: IssueOrderDerivedStatus;
  derivedStatusLabelAr: string;
  materialsCount: number;
  totalLinesCount: number;
  hasShortage: boolean;
  totalShortageLines: number;
  totalRemainingLines: number;
  hasIssuedAny: boolean;
  allFullyIssued: boolean;
  canCoverShortageNow: boolean;
  coverableMaterialsCount: number;
  itemsWithLiveStock: Array<
    InventoryIssueOrderItemDto & {
      remainingToIssue: number;
      liveOnHand: number;
      liveReservedTotal: number;
      liveAvailableToAllocate: number;
      orderReservedForLine: number;
      maxIssuableNow: number;
      coverableShortageNow: number;
    }
  >;
}

export interface InventoryAlertItem {
  alertId: string;
  kind: InventoryAlertKind;
  severity: "critical" | "high" | "warning";
  kindLabelAr: string;
  materialId: string;
  materialCode: string;
  materialNameAr: string;
  unit: string;
  relevantQty: number;
  relevantQtyLabelAr: string;
  affectedOrders: string[];
  issueOrderId: string | null;
  descriptionAr: string;
  recommendedAction: "SUPPLY" | "OPEN_ISSUE" | "COVER_SHORTAGE" | "OPEN_MATERIAL" | "OPEN_FILM";
  recommendedActionLabelAr: string;
}

export interface ReorderCandidateItem {
  materialId: string;
  materialCode: string;
  materialNameAr: string;
  category: MaterialCategoryKey;
  unit: string;
  onHand: number;
  reserved: number;
  available: number;
  reorderPoint: number;
  targetStockLevel: number;
  gapBelowReorder: number;
  suggestedReplenishmentQty: number;
  incomingQty: number;
  incomingEtaAr: string | null;
  affectedOrders: string[];
  openShortageQty: number;
  priority: "URGENT" | "HIGH" | "MEDIUM";
  priorityLabelAr: string;
}

export interface UnifiedLedgerRow {
  rowId: string;
  recordKind: "PHYSICAL_MOVEMENT" | "RESERVATION_EVENT";
  refCode: string;
  createdAt: string;
  materialId: string;
  materialCode: string;
  materialNameAr: string;
  unit: string;
  typeCode: string;
  typeLabelAr: string;
  affectsOnHand: boolean;
  affectsReserved: boolean;
  impactScopeLabelAr: string;
  signedPhysicalDelta: number;
  signedReservationDelta: number;
  shortageDelta: number;
  quantity: number;
  previousBalance: number | null;
  resultingBalance: number | null;
  orderId: string | null;
  documentId: string | null;
  relatedMovementId: string | null;
  actorName: string;
  actorRole: string;
  reasonAr: string;
  notesAr: string | null;
  legacyWarningAr: string | null;
  sourceMovement?: InventoryStockMovementDto;
  sourceReservationEvent?: InventoryReservationEventDto;
}

export interface InventoryOverviewMetrics {
  activeMaterialsCount: number;
  belowReorderCount: number;
  zeroAvailableCount: number;
  inconsistencyCount: number;
  materialsWithReservationsCount: number;
  pendingIssueOrdersCount: number;
  ordersAffectedByShortageCount: number;
  affectedOrderCodes: string[];
  availableFilmsCount: number;
  unavailableFilmsCount: number;
}

export interface InventoryFiltersState {
  search: string;
  category: MaterialCategoryKey | "ALL";
  unit: string | "ALL";
  status: MaterialStockStatus | "ALL";
  onlyBelowReorder: boolean;
  onlyZeroAvailable: boolean;
  onlyWithReservations: boolean;
  orderId: string | "ALL";
  sortBy:
    | "name"
    | "code"
    | "onHand"
    | "available"
    | "wasteRate"
    | "nearDepletion"
    | "lastMovement";
  sortDir: "asc" | "desc";
}

export interface InventoryImportConflict {
  kind:
    | "DUPLICATE_MOVEMENT_ID"
    | "NEGATIVE_AVAILABLE"
    | "AMBIGUOUS_LEGACY_MOVEMENT"
    | "UNKNOWN_MATERIAL_REF"
    | "UNIT_MISMATCH"
    | "OVERWRITES_EXISTING_DATA";
  severity: "error" | "warning";
  materialCode: string | null;
  titleAr: string;
  detailsAr: string;
}

export interface InventoryImportValidationResult {
  ok: boolean;
  errorsAr: string[];
  warningsAr: string[];
  conflicts: InventoryImportConflict[];
  summary: {
    schemaVersion: string;
    materialsCount: number;
    movementsCount: number;
    reservationEventsCount: number;
    issueOrdersCount: number;
    legacyApprovalMovementsCount: number;
  };
  normalizedPayload: {
    materials: InventoryMaterialCatalogDto[];
    stockMovements: InventoryStockMovementDto[];
    reservationEvents: InventoryReservationEventDto[];
    issueOrders: InventoryIssueOrderDto[];
    config?: Partial<InventorySystemConfigDto>;
  } | null;
}
