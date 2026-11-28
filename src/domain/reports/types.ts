export const REPORTS_SCHEMA_VERSION = "22.1.0" as const;

export type ReportsRoleKey =
  | "factory_manager"
  | "production_manager"
  | "finance_officer"
  | "warehouse_manager"
  | "sales_rep"
  | "distributor"
  | "customer";

export type ReportSectionKey =
  | "overview"
  | "orders"
  | "cycle_time"
  | "stations"
  | "quality"
  | "sales"
  | "materials"
  | "products";

export type DatePeriodPreset =
  | "today"
  | "last_7d"
  | "last_30d"
  | "this_month"
  | "last_month"
  | "this_quarter"
  | "this_year"
  | "custom";

export type VatDisplayMode = "INCL_VAT" | "EXCL_VAT";

export type ProductSpecBasis =
  | "APPROVED_CURRENT"
  | "AT_CREATION"
  | "MANUFACTURED";

export type StationCode5 =
  | "CLADDING"
  | "CUTTING"
  | "AUTO_LINE"
  | "FRAMES"
  | "PACKAGING";

export type DoorModelCode = "FLAT" | "LINE-H" | "GLASS-S";

export type DoorFinishCode =
  | "snow_white"
  | "light_oak"
  | "natural_teak"
  | "charcoal_gray"
  | "dark_walnut";

export type OrderLifecycleStatus =
  | "SUBMITTED"
  | "IN_REVIEW"
  | "CORRECTION_REQUIRED"
  | "AWAITING_APPROVAL"
  | "APPROVED"
  | "IN_PRODUCTION"
  | "READY"
  | "DELIVERED"
  | "REJECTED"
  | "CANCELLED";

export type MaterialCategoryKey =
  | "RAW_MATERIALS"
  | "DECORATIVE_FILMS"
  | "LOCKS"
  | "HINGES"
  | "ARCHITRAVES"
  | "RUBBER"
  | "PACKAGING";

export type MaterialUnitKey = "قطعة" | "متر" | "متر مربع";

export type MaterialMovementType =
  | "PRODUCTION_ISSUE"
  | "MATERIAL_RETURN"
  | "RESERVATION_ONLY"
  | "SUPPLY_RECEIPT";

export type MetricPolarity =
  | "higher_is_better"
  | "lower_is_better"
  | "neutral_volume";

export type PerformanceTone = "positive" | "negative" | "neutral";

// ============================================================================
// SOURCE ANALYTICAL RECORDS (Section 41 Schema)
// ============================================================================

export interface AnalyticsPartyDto {
  partyId: string;
  partyType: "CUSTOMER" | "DISTRIBUTOR" | "SALES_REP";
  displayName: string;
  city: string | null;
}

export interface AnalyticsApprovedRevisionDto {
  revisionId: string;
  orderId: string;
  revisionCode: string;
  approvedAt: string;
  commercialDeltaMinor: number; // Integer halalas, incl. 15% VAT
  affectedDoorIds: string[];
  summaryAr: string;
  status: "APPROVED" | "PENDING"; // Only APPROVED enters commercial value & current approved spec!
}

export interface AnalyticsDoorUnitDto {
  doorId: string;
  orderId: string;
  // Current approved commercial specification (reflects APPROVED revisions only)
  modelId: DoorModelCode;
  finishId: DoorFinishCode;
  // Original specification at order creation
  createdModelId: DoorModelCode;
  createdFinishId: DoorFinishCode;
  // Historically manufactured specification (immutable once produced)
  manufacturedModelId: DoorModelCode | null;
  manufacturedFinishId: DoorFinishCode | null;
  approvedSpecificationVersion: string;
  currentProductionLocation: string;
  qualityStatus: "PENDING" | "PASSED" | "FAILED_REWORK";
  readyAt: string | null;
}

export interface AnalyticsOrderDto {
  orderId: string;
  customerId: string;
  customerName: string;
  distributorId: string | null;
  distributorName: string | null;
  salesRepresentativeId: string | null;
  salesRepresentativeName: string | null;
  city: string;
  status: OrderLifecycleStatus;
  specVersion: string;
  createdAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  readyAt: string | null; // Strictly null unless ALL doors passed QC!
  deliveredAt: string | null;
  // Financial fields strictly stripped (null) server-side for roles without financial permission
  baseApprovedTotalMinor: number | null;
  approvedRevisionDeltaMinor: number | null;
  approvedTotalMinor: number | null;
  vatRateBps: number;
  confirmedPaidMinor: number | null;
  pendingPaidMinor: number | null;
  doorCount: number;
  hasRework: boolean;
  hasMaterialShortageNote: boolean;
  revisions: AnalyticsApprovedRevisionDto[];
  doors: AnalyticsDoorUnitDto[];
  source: "SEEDED" | "LIVE_SYNC" | "IMPORTED_JSON";
}

export interface AnalyticsStationOperationDto {
  operationId: string;
  doorId: string;
  orderId: string;
  stationId: StationCode5;
  operatorName: string | null;
  startedAt: string;
  completedAt: string | null;
  activeDurationMs: number;
  pausedDurationMs: number;
  queueDurationMs: number;
  expectedDurationMs: number; // Historical frozen reference duration at start!
  isRework: boolean;
  status: "COMPLETED" | "ACTIVE" | "PAUSED" | "FAILED" | "CANCELLED";
  source: "SEEDED" | "LIVE_SYNC" | "IMPORTED_JSON";
}

export interface AnalyticsQualityInspectionDto {
  inspectionId: string;
  doorId: string;
  orderId: string;
  modelId: DoorModelCode;
  finishId: DoorFinishCode;
  attemptNumber: number;
  inspectedAt: string;
  result: "PASSED" | "FAILED";
  rejectionReasonIds: string[];
  responsibleStationId: StationCode5 | null;
  reworkStartStationId: StationCode5 | null;
  passedAfterRework: boolean;
  inspectorName: string | null;
  notesAr: string | null;
  source: "SEEDED" | "LIVE_SYNC" | "IMPORTED_JSON";
}

export interface AnalyticsMaterialMovementDto {
  movementId: string;
  materialId: string;
  materialCode: string;
  materialNameAr: string;
  category: MaterialCategoryKey;
  movementType: MaterialMovementType;
  quantity: number;
  unit: MaterialUnitKey;
  orderId: string | null;
  reasonAr: string;
  occurredAt: string;
  source: "SEEDED" | "LIVE_SYNC" | "IMPORTED_JSON";
}

export interface AnalyticsMaterialConsumptionDto {
  consumptionId: string;
  materialId: string;
  materialCode: string;
  materialNameAr: string;
  category: MaterialCategoryKey;
  unit: MaterialUnitKey;
  orderId: string;
  doorId: string | null;
  bomStandardQuantity: number;
  bomStandardWasteRate: number; // Decimal ratio e.g. 0.08
  actualUsedQuantity: number;
  measuredWasteQuantity: number | null; // Null when unmeasured!
  hasMeasuredWaste: boolean;
  recordedAt: string;
  source: "SEEDED" | "LIVE_SYNC" | "IMPORTED_JSON";
}

export interface AnalyticsAuditEventDto {
  eventId: string;
  action: string;
  actorName: string;
  actorRole: string;
  summaryAr: string;
  occurredAt: string;
}

export interface ReportsRolePermission {
  key: ReportsRoleKey;
  titleAr: string;
  actorName: string;
  allowedSections: ReportSectionKey[];
  defaultSection: ReportSectionKey;
  canAccessCenter: boolean;
  canViewCommercialValues: boolean;
  canViewDealerFinancials: boolean;
  canViewShopFloorStations: boolean;
  canViewMaterialsWaste: boolean;
  canImportJson: boolean;
  canResetDemo: boolean;
  scopeNoteAr: string;
}

export interface ReportsWorkspaceResponse {
  schemaVersion: string;
  generatedAt: string;
  timezone: "Asia/Riyadh";
  role: ReportsRoleKey;
  permissions: ReportsRolePermission;
  accessDenied: boolean;
  accessDeniedMessageAr: string | null;
  liveSyncMeta: {
    reconciledOrdersCount: number;
    canonicalOrder42ReadyDoors: number;
    canonicalOrder42TotalDoors: number;
    lastRecalculatedAt: string;
  };
  parties: AnalyticsPartyDto[];
  orders: AnalyticsOrderDto[];
  operations: AnalyticsStationOperationDto[];
  inspections: AnalyticsQualityInspectionDto[];
  materialMovements: AnalyticsMaterialMovementDto[];
  materialConsumptions: AnalyticsMaterialConsumptionDto[];
  auditEvents: AnalyticsAuditEventDto[];
}

// ============================================================================
// DATE RANGE & COMPARISON ENGINE TYPES
// ============================================================================

export interface ResolvedDateWindow {
  preset: DatePeriodPreset;
  startDateKey: string; // YYYY-MM-DD in Asia/Riyadh
  endDateKey: string;   // YYYY-MM-DD in Asia/Riyadh
  startMs: number;      // Inclusive Riyadh 00:00:00.000
  endMs: number;        // Inclusive Riyadh 23:59:59.999
  dayCount: number;
  labelAr: string;
  isOngoingPartial: boolean;
}

export interface ComparisonDateWindow {
  startDateKey: string;
  endDateKey: string;
  startMs: number;
  endMs: number;
  dayCount: number;
  labelAr: string;
  methodNoteAr: string;
  dayCountDifferenceNoteAr: string | null;
}

export interface MetricComparisonResult {
  current: number | null;
  previous: number | null;
  delta: number | null;
  percentChange: number | null; // null when previous === 0 or unavailable
  isPreviousZero: boolean;
  zeroPreviousNoteAr: string | null;
  polarity: MetricPolarity;
  tone: PerformanceTone;
  direction: "up" | "down" | "flat" | "na";
  interpretationAr: string;
}

// ============================================================================
// LOCAL REPORT FILTERS
// ============================================================================

export interface ReportsLocalFilters {
  orders: {
    status: OrderLifecycleStatus | "ALL";
    distributorId: string | "ALL";
    salesRepId: string | "ALL";
  };
  cycleTime: {
    modelId: DoorModelCode | "ALL";
    orderSize: "ALL" | "SMALL_1_5" | "MEDIUM_6_15" | "LARGE_16_PLUS";
    reworkFilter: "ALL" | "WITH_REWORK" | "WITHOUT_REWORK";
  };
  stations: {
    stationId: StationCode5 | "ALL";
    passType: "ALL" | "FIRST_PASS" | "REWORK_ONLY";
    statusFilter: "COMPLETED_ONLY" | "INCLUDE_ACTIVE_COUNT";
  };
  quality: {
    reasonId: string | "ALL";
    responsibleStationId: StationCode5 | "ALL";
    modelId: DoorModelCode | "ALL";
    stationAttributionMode: "RESPONSIBLE" | "REWORK_START";
  };
  sales: {
    distributorId: string | "ALL";
    salesRepId: string | "ALL";
    metric: "orders" | "doors" | "value";
  };
  materials: {
    category: MaterialCategoryKey | "ALL";
    unit: MaterialUnitKey;
    materialId: string | "ALL";
  };
  products: {
    modelId: DoorModelCode | "ALL";
    finishId: DoorFinishCode | "ALL";
    specBasis: ProductSpecBasis;
  };
}

// ============================================================================
// COMPUTED ANALYTICS OUTPUT MODELS (Single Source of Truth)
// ============================================================================

export interface TimeBucketPoint {
  key: string;
  labelAr: string;
  currentValue: number;
  previousValue: number;
  secondaryValue?: number;
  metaAr?: string;
}

export interface OrdersReportModel {
  recordCount: number;
  newOrdersCount: MetricComparisonResult;
  approvedOrdersCount: MetricComparisonResult;
  correctionOrdersCount: number;
  rejectedOrdersCount: number;
  completedReadyOrdersCount: MetricComparisonResult;
  requestedDoorsCount: MetricComparisonResult;
  // Commercial values (null if role lacks commercial access)
  approvedOrdersValueSar: MetricComparisonResult | null;
  initialApprovedValueSar: number | null;
  periodApprovedRevisionsDeltaSar: number | null;
  currentApprovedCommercialValueSar: number | null;
  averageApprovedOrderValueSar: MetricComparisonResult | null;
  confirmedCollectionsSar: MetricComparisonResult | null;
  vatMode: VatDisplayMode;
  vatNoticeAr: string;
  trendOrdersCount: TimeBucketPoint[];
  trendApprovedValueSar: TimeBucketPoint[];
  statusDistributionCreatedInPeriod: Array<{
    status: OrderLifecycleStatus;
    labelAr: string;
    count: number;
    sharePct: number;
    colorHex: string;
  }>;
  ordersInPeriod: AnalyticsOrderDto[];
  approvedOrdersInPeriod: AnalyticsOrderDto[];
  periodRevisions: Array<{
    revisionId: string;
    orderId: string;
    revisionCode: string;
    approvedAt: string;
    deltaSar: number | null;
    summaryAr: string;
  }>;
}

export interface CycleTimeOrderRow {
  orderId: string;
  customerName: string;
  approvedAt: string;
  readyAt: string;
  deliveredAt: string | null;
  cycleHours: number;
  cycleDays: number;
  doorCount: number;
  hasRework: boolean;
  reworkExtraHoursEstimate: number;
  modelsSummaryAr: string;
  status: OrderLifecycleStatus;
}

export interface OpenInProgressOrderRow {
  orderId: string;
  customerName: string;
  approvedAt: string;
  elapsedHours: number;
  elapsedDays: number;
  readyDoorsCount: number;
  totalDoorsCount: number;
  hasRework: boolean;
  status: OrderLifecycleStatus;
}

export interface CycleTimeReportModel {
  completedCount: number;
  openInProgressCount: number;
  avgCycleDays: MetricComparisonResult;
  medianCycleDays: MetricComparisonResult;
  fastestOrder: CycleTimeOrderRow | null;
  slowestOrder: CycleTimeOrderRow | null;
  weeklyTrendDays: TimeBucketPoint[];
  distributionBuckets: Array<{
    key: string;
    labelAr: string;
    count: number;
    sharePct: number;
    orderIds: string[];
  }>;
  completedRows: CycleTimeOrderRow[];
  openInProgressRows: OpenInProgressOrderRow[];
}

export interface StationPerformanceRow {
  stationId: StationCode5;
  stationNameAr: string;
  stepOrder: number;
  completedCount: number;
  firstPassCompletedCount: number;
  reworkCompletedCount: number;
  activeNonCompletedCount: number;
  failedOrCancelledCount: number;
  totalActiveMinutes: number;
  totalExpectedMinutes: number;
  avgActiveMinutes: number | null;
  avgExpectedMinutes: number | null;
  deviationPct: number | null;
  overrunCount: number;
  overrunRatePct: number | null;
  totalPausedMinutes: number;
  avgQueueMinutes: number | null;
  avgResidenceMinutes: number | null;
  operations: AnalyticsStationOperationDto[];
}

export interface StationPerformanceReportModel {
  totalCompletedOps: number;
  totalFirstPassOps: number;
  totalReworkOps: number;
  totalActiveNonCompletedOps: number;
  overallOverrunRatePct: MetricComparisonResult;
  overallAvgDeviationPct: MetricComparisonResult;
  totalPausedMinutes: number;
  avgQueueMinutes: number | null;
  stations: StationPerformanceRow[];
}

export interface QualityParetoRow {
  reasonId: string;
  labelAr: string;
  count: number;
  sharePct: number;
  cumulativePct: number;
  affectedDoorIds: string[];
  affectedOrderIds: string[];
}

export interface QualityStationDistributionRow {
  stationId: StationCode5;
  stationNameAr: string;
  count: number;
  sharePct: number;
  affectedDoorIds: string[];
}

export interface QualityReportModel {
  totalInspections: MetricComparisonResult;
  passedCount: number;
  failedInspectionsCount: MetricComparisonResult; // Each rejection event
  uniqueAffectedDoorsCount: MetricComparisonResult; // Unique doors failed >= 1 time
  multiRejectedDoorsCount: number; // Doors rejected >= 2 times
  rejectionRatePct: MetricComparisonResult;
  firstPassYieldPct: MetricComparisonResult;
  avgReworkAttemptsPerAffectedDoor: number | null;
  passedAfterReworkCount: number;
  paretoReasons: QualityParetoRow[];
  stationDistribution: QualityStationDistributionRow[];
  stationAttributionMode: "RESPONSIBLE" | "REWORK_START";
  weeklyTrend: Array<{
    key: string;
    labelAr: string;
    totalInspections: number;
    failedCount: number;
    reworkCount: number;
    firstPassYieldPct: number | null;
  }>;
  inspectionsInPeriod: AnalyticsQualityInspectionDto[];
}

export interface CommercialPartyPerformanceRow {
  partyId: string; // or "UNASSIGNED"
  displayName: string;
  isUnassigned: boolean;
  ordersCount: number;
  approvedOrdersCount: number;
  unapprovedOrPendingCount: number;
  completedReadyCount: number;
  correctionRequiredCount: number;
  doorsCount: number;
  approvedValueSar: number | null;
  avgOrderValueSar: number | null;
  previousApprovedValueSar: number | null;
  previousOrdersCount: number;
  ordersComparison: MetricComparisonResult;
  valueComparison: MetricComparisonResult | null;
  orderIds: string[];
}

export interface SalesReportModel {
  factoryUniqueOrdersCount: number;
  factoryUniqueApprovedOrdersCount: number;
  factoryUniqueDoorsCount: number;
  factoryUniqueApprovedValueSar: number | null;
  antiDuplicationNoticeAr: string;
  distributors: CommercialPartyPerformanceRow[];
  representatives: CommercialPartyPerformanceRow[];
  activityTrend: TimeBucketPoint[];
  filteredOrders: AnalyticsOrderDto[];
}

export interface MaterialConsumptionRow {
  materialId: string;
  materialCode: string;
  materialNameAr: string;
  category: MaterialCategoryKey;
  categoryLabelAr: string;
  unit: MaterialUnitKey;
  issuedQty: number;
  returnedQty: number;
  netConsumedQty: number;
  reservedQtyExcluded: number; // Explicitly shown as EXCLUDED from consumption!
  bomStandardQty: number | null;
  bomStandardWastePct: number | null; // Planned BOM rate ONLY
  hasMeasuredWasteData: boolean;
  measuredWasteQty: number | null;
  actualWastePct: number | null;
  wasteVariancePctPoints: number | null; // actualWastePct - bomStandardWastePct
  consumptionPerCompletedDoor: number | null;
  unmeasuredNoticeAr: string | null;
  movementIds: string[];
}

export interface MaterialsReportModel {
  selectedUnit: MaterialUnitKey;
  availableUnits: MaterialUnitKey[];
  totalIssuedInSelectedUnit: MetricComparisonResult;
  totalReturnedInSelectedUnit: number;
  totalNetConsumedInSelectedUnit: MetricComparisonResult;
  totalReservedExcludedInSelectedUnit: number;
  completedDoorsInPeriod: number;
  measuredWasteMaterialsCount: number;
  unmeasuredWasteMaterialsCount: number;
  highestWasteMaterial: MaterialConsumptionRow | null;
  materialsInSelectedUnit: MaterialConsumptionRow[];
  allMaterialsByUnitSummary: Array<{
    unit: MaterialUnitKey;
    materialsCount: number;
    netConsumedQty: number;
    reservedExcludedQty: number;
  }>;
  wasteTrend: Array<{
    key: string;
    labelAr: string;
    measuredWasteQty: number | null;
    actualWastePct: number | null;
    standardWastePct: number | null;
    hasData: boolean;
  }>;
  movementsInPeriod: AnalyticsMaterialMovementDto[];
}

export interface ProductModelRow {
  modelId: DoorModelCode;
  labelAr: string;
  doorsCount: number;
  ordersCount: number; // Shown clearly as secondary info; ranking is STRICTLY by doorsCount!
  sharePct: number;
  previousDoorsCount: number;
  comparison: MetricComparisonResult;
  orderIds: string[];
}

export interface ProductFinishRow {
  finishId: DoorFinishCode;
  labelAr: string;
  swatchHex: string;
  doorsCount: number;
  sharePct: number;
  previousDoorsCount: number;
  comparison: MetricComparisonResult;
  orderIds: string[];
}

export interface ProductHeatmapCell {
  modelId: DoorModelCode;
  modelLabelAr: string;
  finishId: DoorFinishCode;
  finishLabelAr: string;
  doorsCount: number;
  shareOfModelPct: number;
  shareOfTotalPct: number;
  orderIds: string[];
}

export interface ProductsReportModel {
  specBasis: ProductSpecBasis;
  specBasisLabelAr: string;
  specBasisDescriptionAr: string;
  totalDoorsRanked: number;
  totalOrdersCovered: number;
  models: ProductModelRow[];
  finishes: ProductFinishRow[];
  heatmap: ProductHeatmapCell[];
  matchingOrders: AnalyticsOrderDto[];
}

export interface ExecutiveOverviewModel {
  newOrders: MetricComparisonResult;
  approvedOrdersValueSar: MetricComparisonResult | null;
  completedReadyOrders: MetricComparisonResult;
  avgCycleDays: MetricComparisonResult;
  stationOverrunRatePct: MetricComparisonResult;
  reworkRejectionRatePct: MetricComparisonResult;
  readyDoorsCount: MetricComparisonResult;
  highestWasteMaterial: {
    materialNameAr: string;
    unit: MaterialUnitKey;
    actualWastePct: number;
    standardWastePct: number | null;
    measuredWasteQty: number;
  } | null;
  highlightsAr: string[];
}

export interface ComputedReportsBundle {
  dateWindow: ResolvedDateWindow;
  previousWindow: ComparisonDateWindow;
  comparisonEnabled: boolean;
  overview: ExecutiveOverviewModel;
  orders: OrdersReportModel;
  cycleTime: CycleTimeReportModel;
  stations: StationPerformanceReportModel;
  quality: QualityReportModel;
  sales: SalesReportModel;
  materials: MaterialsReportModel;
  products: ProductsReportModel;
}

export interface JsonImportValidationIssue {
  severity: "error" | "warning";
  code: string;
  messageAr: string;
  affectedCount: number;
  affectedIds: string[];
}

export interface JsonImportValidationResult {
  valid: boolean;
  schemaVersion: string | null;
  counts: {
    orders: number;
    operations: number;
    inspections: number;
    movements: number;
    consumptions: number;
    parties: number;
  };
  issues: JsonImportValidationIssue[];
  parsedPayload: {
    parties: AnalyticsPartyDto[];
    orders: AnalyticsOrderDto[];
    operations: AnalyticsStationOperationDto[];
    inspections: AnalyticsQualityInspectionDto[];
    materialMovements: AnalyticsMaterialMovementDto[];
    materialConsumptions: AnalyticsMaterialConsumptionDto[];
  } | null;
}
