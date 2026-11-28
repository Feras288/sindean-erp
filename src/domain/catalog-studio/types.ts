export const CATALOG_STUDIO_SCHEMA_VERSION = "1.0.0" as const;

export type CatalogStudioRoleKey =
  | "factory_manager"
  | "production_manager"
  | "coordinator"
  | "distributor"
  | "customer";

export type CatalogStudioTabKey =
  | "models"
  | "finishes"
  | "locks"
  | "frames_trims"
  | "materials";

export type CatalogItemStatus = "ACTIVE" | "ARCHIVED";

export type CatalogPublishBadge =
  | "PUBLISHED"
  | "UNPUBLISHED_MODIFIED"
  | "DRAFT_NEW"
  | "ARCHIVED_PENDING_PUBLISH";

export type CatalogStation5Code =
  | "CLADDING"
  | "CUTTING"
  | "AUTO_LINE"
  | "FRAMES"
  | "PACKAGING";

export type CatalogModelSvgStyle =
  | "flat"
  | "line_h"
  | "glass_s"
  | "panel_arch"
  | "custom";

export type CatalogFinishVisualPattern =
  | "solid_white"
  | "wood_light_oak"
  | "wood_natural_teak"
  | "solid_charcoal"
  | "wood_dark_walnut";

export type CatalogFinishVisibilityPolicy =
  | "SHOW_UNAVAILABLE_BADGE"
  | "HIDE_WHEN_UNAVAILABLE"
  | "ALWAYS_HIDDEN";

export type CatalogFrameTrimKind = "FRAME" | "ARCHITRAVE";

export type CatalogMaterialCategory =
  | "RAW_MATERIALS"
  | "DECORATIVE_FILMS"
  | "LOCKS"
  | "HINGES"
  | "ARCHITRAVES"
  | "RUBBER"
  | "FRAMES"
  | "PACKAGING"
  | "ADHESIVES";

export type CatalogMaterialUnitKind = "PIECE" | "CONTINUOUS";

export type CatalogBomRequirementType =
  | "FIXED_PER_DOOR"
  | "DIMENSION_BASED"
  | "OPTION_BASED";

export type CatalogBomRoundingPolicy =
  | "CEIL_INTEGER"
  | "ROUND_UNIT_PRECISION";

export type CatalogBomConditionField =
  | "modelCode"
  | "finishCode"
  | "lockCode"
  | "frameCode"
  | "architraveCode"
  | "wallThicknessMm"
  | "widthMm"
  | "heightMm";

export type CatalogBomConditionOperator =
  | "eq"
  | "neq"
  | "in"
  | "gte"
  | "lte"
  | "gt"
  | "lt";

export interface CatalogBomCondition {
  field: CatalogBomConditionField;
  operator: CatalogBomConditionOperator;
  value: string | number | string[];
}

export interface CatalogModelItem {
  id: string;
  code: string; // e.g., FLAT, LINE-H, GLASS-S, ARCH-CLASSIC
  nameAr: string;
  nameEn: string;
  subtitleAr: string;
  descriptionAr: string;
  basePriceHalala: number; // Integer halalas (1 SAR = 100 halala)
  svgStyle: CatalogModelSvgStyle;
  hasGlassInsert: boolean;
  customImageDataUrl: string | null;
  customImageName: string | null;
  customImageEmbedded: boolean;
  status: CatalogItemStatus;
  definitionVersion: string; // e.g. MOD-V2
  defaultWidthMm: number;
  defaultHeightMm: number;
  defaultWallThicknessMm: number;
  updatedAt: string;
  updatedBy: string;
}

export interface CatalogFinishItem {
  id: string;
  code: string; // snow_white, light_oak, natural_teak, charcoal_gray, dark_walnut
  sku: string; // WPC-SW01..WPC-DW05
  nameAr: string;
  nameEn: string;
  finishTypeAr: string;
  descriptionAr: string;
  visualPattern: CatalogFinishVisualPattern;
  baseHex: string;
  grainHex: string;
  highlightHex: string;
  frameHex: string;
  isLightSurface: boolean;
  priceDeltaHalala: number;
  linkedMaterialId: string; // Must reference a valid DECORATIVE_FILMS material
  customerAvailabilityThreshold: number;
  visibilityPolicy: CatalogFinishVisibilityPolicy;
  customImageDataUrl: string | null;
  customImageName: string | null;
  status: CatalogItemStatus;
  updatedAt: string;
  updatedBy: string;
}

export interface CatalogLockItem {
  id: string;
  code: string; // LOCK-STD, LOCK-PRIV, LOCK-SPEC
  nameAr: string;
  nameEn: string;
  lockTypeAr: string;
  descriptionAr: string;
  priceDeltaHalala: number;
  linkedMaterialId: string;
  compatibleModelCodes: string[];
  requiresSpecialNote: boolean;
  iconStyle: "standard" | "privacy" | "heavy_magnetic";
  customImageDataUrl: string | null;
  customImageName: string | null;
  status: CatalogItemStatus;
  updatedAt: string;
  updatedBy: string;
}

export interface CatalogFrameTrimItem {
  id: string;
  code: string; // FRM-STD, FRM-WIDE, FRM-NONE, TRM-BOTH, TRM-ONE, TRM-NONE
  itemKind: CatalogFrameTrimKind;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  minWallThicknessMm: number;
  maxWallThicknessMm: number;
  priceDeltaHalala: number;
  linkedMaterialId: string | null; // null allowed for FRM-NONE / TRM-NONE
  piecesPerDoorHint: number;
  finishRequirementAr: string;
  compatibleModelCodes: string[];
  status: CatalogItemStatus;
  updatedAt: string;
  updatedBy: string;
}

export interface CatalogMaterialMasterItem {
  id: string; // MAT-LOCK-001, MAT-FILM-DW05, etc.
  code: string;
  nameAr: string;
  nameEn: string;
  category: CatalogMaterialCategory;
  unit: string; // قطعة | متر | متر مربع | لفة | لتر
  unitKind: CatalogMaterialUnitKind;
  decimalPrecision: number;
  defaultWasteRate: number; // Decimal ratio 0..0.5 e.g. 0.08 = 8%
  usageDescriptionAr: string;
  hasInventoryLink: boolean;
  historicallyUsedInOrders: boolean;
  status: CatalogItemStatus;
  updatedAt: string;
  updatedBy: string;
}

export interface CatalogBomRule {
  id: string;
  code: string;
  nameAr: string;
  materialId: string;
  requirementType: CatalogBomRequirementType;
  baseQuantity: number;
  formula: string;
  wasteRate: number; // Decimal ratio e.g. 0.08
  formulaIncludesWaste: boolean;
  exclusivityGroup: string | null; // e.g. "LOCK_MATERIAL" | "DECORATIVE_FILM" | null (additive)
  conditions: CatalogBomCondition[];
  roundingPolicy: CatalogBomRoundingPolicy;
  geometryNoteAr: string | null;
  status: CatalogItemStatus;
  updatedAt: string;
  updatedBy: string;
}

export interface CatalogRoutingStep {
  stationCode: CatalogStation5Code;
  order: number; // 1..5
  referenceMinutes: number;
  enabled: boolean;
  mandatory: boolean;
}

export interface CatalogRoutingDefinition {
  modelCode: string;
  routingVersion: string;
  stations: CatalogRoutingStep[];
  allowCustomException: boolean;
  exceptionPolicyNoteAr: string | null;
  /** Independent post-packaging Quality Check gate — NEVER Station 6 and NEVER bypassable */
  independentQcRequired: true;
  updatedAt: string;
  updatedBy: string;
}

export interface CatalogCompatibilityRule {
  id: string; // `${modelCode}::${finishCode}`
  modelCode: string;
  finishCode: string;
  compatible: boolean;
  blockReasonAr: string | null;
  technicalNotesAr: string | null;
  updatedAt: string;
  updatedBy: string;
}

export interface CatalogPricingPolicy {
  vatRate: number; // 0.15
  oversizedWidthThresholdMm: number; // 1000
  oversizedWidthSurchargeHalala: number; // 12000 (+120 SAR)
  oversizedHeightThresholdMm: number; // 2200
  oversizedHeightSurchargeHalala: number; // 14000 (+140 SAR)
  allowNegativeFinishDelta: boolean;
  illustrativeDisclaimerAr: string;
}

export interface CatalogSnapshotPayload {
  versionCode: string;
  models: CatalogModelItem[];
  finishes: CatalogFinishItem[];
  locks: CatalogLockItem[];
  framesAndTrims: CatalogFrameTrimItem[];
  materials: CatalogMaterialMasterItem[];
  bomRules: CatalogBomRule[];
  routingDefinitions: CatalogRoutingDefinition[];
  compatibilityRules: CatalogCompatibilityRule[];
  pricingPolicy: CatalogPricingPolicy;
}

export interface LiveInventoryMaterialRef {
  materialId: string;
  code: string;
  unit: string;
  onHand: number;
  reserved: number;
  available: number;
  incomingQty: number;
  isDecorativeFilm: boolean;
  finishCode: string | null;
  inventoryThreshold: number | null;
  stockStatus: string;
  lastMovementAt: string | null;
}

export interface ApprovedOrderHistoricalSnapshot {
  orderCode: string;
  customerName: string;
  approvedAt: string;
  catalogVersion: string;
  specVersion: string;
  routingVersion: string;
  bomVersion: string;
  doorCount: number;
  modelCode: string;
  modelNameAr: string;
  finishCode: string;
  finishNameAr: string;
  frozenBasePriceHalala: number;
  frozenUnitPriceHalala: number;
  frozenOrderGrandTotalHalala: number;
  frozenRoutingSequenceAr: string;
  frozenBomSummaryAr: string;
  noteAr: string;
}

export interface CatalogVersionRecordDto {
  versionCode: string;
  previousVersionCode: string | null;
  status: "PUBLISHED" | "SUPERSEDED";
  summaryAr: string;
  changedItemsCount: number;
  diffSummary: CatalogDiffSummary;
  snapshot: CatalogSnapshotPayload;
  publishedBy: string;
  publishedByRole: string;
  publishedAt: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface CatalogAuditEventDto {
  eventId: string;
  entityType:
    | "MODEL"
    | "FINISH"
    | "LOCK"
    | "FRAME_TRIM"
    | "MATERIAL"
    | "BOM_RULE"
    | "ROUTING"
    | "COMPATIBILITY"
    | "VERSION"
    | "DRAFT"
    | "IMPORT";
  entityId: string;
  entityCode: string;
  changeType: string;
  oldValueAr: string | null;
  newValueAr: string | null;
  reasonAr: string | null;
  versionOrDraftRef: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  details: Record<string, unknown> | null;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  occurredAt: string;
}

export interface CatalogStudioWorkspaceResponse {
  schemaVersion: typeof CATALOG_STUDIO_SCHEMA_VERSION;
  generatedAt: string;
  role: CatalogStudioRoleKey;
  restrictedExternalRole: boolean;
  currentPublishedVersion: string;
  activeDraftCode: string;
  draftUpdatedAt: string;
  draftUpdatedBy: string;
  publishedSnapshot: CatalogSnapshotPayload;
  draftSnapshot: CatalogSnapshotPayload;
  liveInventoryByMaterialId: Record<string, LiveInventoryMaterialRef>;
  approvedOrderSnapshots: ApprovedOrderHistoricalSnapshot[];
  versions: CatalogVersionRecordDto[];
  auditEvents: CatalogAuditEventDto[];
}

// ============================================================================
// DERIVED ENGINE MODELS (VALIDATION, SANDBOX, DIFF, COMPATIBILITY, IMPORT)
// ============================================================================

export type CompatibilityCellVisualState =
  | "COMPATIBLE_AVAILABLE"
  | "COMPATIBLE_UNAVAILABLE_STOCK"
  | "INCOMPATIBLE_TECHNICAL"
  | "ARCHIVED_OR_UNPUBLISHED";

export interface ComputedFinishStockAvailability {
  finishCode: string;
  linkedMaterialId: string;
  hasLiveInventoryRef: boolean;
  onHand: number;
  reserved: number;
  available: number;
  threshold: number;
  availableForNewOrders: boolean;
  statusLabelAr: string;
  blockingReasonAr: string | null;
}

export interface ComputedCompatibilityCell {
  modelCode: string;
  finishCode: string;
  rule: CatalogCompatibilityRule;
  visualState: CompatibilityCellVisualState;
  stateLabelAr: string;
  technicalCompatible: boolean;
  stockAvailable: boolean;
  isDraftModified: boolean;
}

export interface RoutingValidationIssue {
  stationCode: CatalogStation5Code | "ROUTING";
  severity: "blocking" | "warning";
  messageAr: string;
}

export interface RoutingValidationResult {
  modelCode: string;
  isValid: boolean;
  isStandardOrder: boolean;
  issues: RoutingValidationIssue[];
  violatingStations: CatalogStation5Code[];
  totalReferenceMinutes: number;
}

export interface SandboxDoorConfig {
  modelCode: string;
  finishCode: string;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  openingDirection: "right_push" | "left_push" | "right_pull" | "left_pull";
  lockCode: string;
  frameCode: string;
  architraveCode: string;
  doorCount: number;
  usePublishedSource: boolean;
}

export interface ConfigValidationIssue {
  field:
    | "modelCode"
    | "finishCode"
    | "widthMm"
    | "heightMm"
    | "wallThicknessMm"
    | "lockCode"
    | "frameCode"
    | "architraveCode"
    | "compatibility"
    | "bom"
    | "doorCount";
  severity: "blocking" | "warning" | "info";
  code: string;
  messageAr: string;
}

export interface EvaluatedBomRow {
  ruleId: string;
  ruleCode: string;
  ruleNameAr: string;
  materialId: string;
  materialCode: string;
  materialNameAr: string;
  unit: string;
  formula: string;
  baseQty: number;
  wasteRate: number;
  wasteQty: number;
  totalQty: number;
  formulaIncludedWaste: boolean;
  geometryNoteAr: string | null;
  errorAr: string | null;
  isConflict: boolean;
}

export interface AggregatedBomLine {
  materialId: string;
  materialCode: string;
  materialNameAr: string;
  unit: string;
  baseQty: number;
  wasteQty: number;
  totalQty: number;
  contributingRules: Array<{ ruleCode: string; ruleNameAr: string; formula: string }>;
  hasConflict: boolean;
  conflictMessageAr: string | null;
}

export interface SandboxBomEvaluation {
  rows: EvaluatedBomRow[];
  aggregated: AggregatedBomLine[];
  errors: string[];
  hasBlockingErrors: boolean;
}

export interface SandboxPricingBreakdown {
  modelBaseHalala: number;
  finishDeltaHalala: number;
  lockDeltaHalala: number;
  frameDeltaHalala: number;
  architraveDeltaHalala: number;
  sizeSurchargeHalala: number;
  unitSubtotalHalala: number;
  doorCount: number;
  subtotalBeforeVatHalala: number;
  vatRate: number;
  vatHalala: number;
  grandTotalHalala: number;
  hasNegativePriceError: boolean;
}

export interface CatalogValidationError {
  id: string;
  entityType:
    | "MODEL"
    | "FINISH"
    | "LOCK"
    | "FRAME_TRIM"
    | "MATERIAL"
    | "BOM_RULE"
    | "ROUTING"
    | "COMPATIBILITY"
    | "PRICING";
  entityCode: string;
  severity: "blocking" | "warning";
  messageAr: string;
}

export interface CatalogDiffEntry {
  id: string;
  category:
    | "MODEL"
    | "FINISH"
    | "LOCK"
    | "FRAME_TRIM"
    | "MATERIAL"
    | "BOM_RULE"
    | "ROUTING"
    | "COMPATIBILITY";
  entityCode: string;
  entityLabelAr: string;
  changeKind: "ADDED" | "MODIFIED" | "ARCHIVED" | "REACTIVATED" | "REMOVED";
  fieldSummaryAr: string;
  beforeAr: string;
  afterAr: string;
}

export interface CatalogDiffSummary {
  totalChanges: number;
  modelsChanged: number;
  finishesChanged: number;
  locksChanged: number;
  framesChanged: number;
  materialsChanged: number;
  bomRulesChanged: number;
  routingsChanged: number;
  compatibilityChanged: number;
  archivedOrReactivated: number;
  entries: CatalogDiffEntry[];
}

export interface CatalogOverviewKpis {
  publishedActiveModels: number;
  publishedActiveFinishes: number;
  activeLocks: number;
  activeFramesAndTrims: number;
  definedMaterials: number;
  unpublishedChangesCount: number;
  archivedItemsCount: number;
  blockingValidationErrorsCount: number;
}

export interface CatalogExportBundle {
  schemaVersion: typeof CATALOG_STUDIO_SCHEMA_VERSION;
  exportedAt: string;
  catalogVersion: string;
  includesDraft: boolean;
  publishedSnapshot: CatalogSnapshotPayload;
  draftSnapshot?: CatalogSnapshotPayload;
  publishedVersions: Array<{
    versionCode: string;
    previousVersionCode: string | null;
    status: string;
    summaryAr: string;
    publishedBy: string;
    publishedAt: string;
  }>;
  auditEvents: CatalogAuditEventDto[];
}

export interface CatalogImportValidationPreview {
  valid: boolean;
  schemaVersion: string | null;
  sourceCatalogVersion: string | null;
  counts: {
    models: number;
    finishes: number;
    locks: number;
    framesAndTrims: number;
    materials: number;
    bomRules: number;
    routings: number;
    compatibilityRules: number;
  };
  errors: string[];
  warnings: string[];
  conflicts: string[];
  diffFromCurrentDraft: CatalogDiffSummary | null;
  normalizedDraftSnapshot: CatalogSnapshotPayload | null;
}
