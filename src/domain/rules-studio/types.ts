import type {
  CatalogFinishItem,
  CatalogFrameTrimItem,
  CatalogLockItem,
  CatalogMaterialMasterItem,
  CatalogModelItem,
  CatalogStation5Code,
  SandboxDoorConfig,
} from "@/domain/catalog-studio/types";
import type { QualityChecklistType } from "@/domain/quality/types";

export const RULES_STUDIO_SCHEMA_VERSION = "1.0.0" as const;

export type RulesStudioRoleKey =
  | "factory_manager"
  | "production_manager"
  | "coordinator"
  | "station_worker"
  | "distributor"
  | "customer";

export type RulesStudioTabKey = "rules" | "sandbox_tests" | "stations";

export type BusinessRuleType =
  | "NUMERIC_RANGE"
  | "COMPATIBILITY"
  | "MATERIAL_BOM"
  | "PRICING"
  | "ROUTING";

export type BusinessRuleSeverity = "BLOCKER" | "WARNING" | "INFO";

export type RulePublishStatus =
  | "PUBLISHED"
  | "DRAFT_NEW"
  | "UNPUBLISHED_MODIFIED";

export type RuleScopeKey =
  | "ALL_MODELS"
  | "SPECIFIC_MODEL"
  | "FINISH_OPTIONS"
  | "PRICING"
  | "BOM_MATERIALS"
  | "PRODUCTION_ROUTING";

export type RuleFieldKey =
  | "modelCode"
  | "finishCode"
  | "widthMm"
  | "heightMm"
  | "wallThicknessMm"
  | "openingDirection"
  | "lockCode"
  | "frameCode"
  | "architraveCode"
  | "doorCount"
  | "stationCode"
  | "referenceMinutes";

export type RuleFieldDataType = "enum" | "number";

export type RuleConditionOperator =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "in"
  | "not_in";

export type LogicalOperator = "AND" | "OR";

export interface RuleCondition {
  kind: "condition";
  conditionId: string;
  field: RuleFieldKey;
  operator: RuleConditionOperator;
  value: string | number | string[] | [number, number];
  dataType: RuleFieldDataType;
}

export interface ConditionGroup {
  kind: "group";
  groupId: string;
  logicalOperator: LogicalOperator;
  children: Array<RuleCondition | ConditionGroup>;
}

export type RuleActionType =
  | "BLOCK_CONFIGURATION"
  | "WARN_CONFIGURATION"
  | "SHOW_INFO"
  | "REQUIRE_REVIEW"
  | "ADD_BOM_MATERIAL"
  | "REPLACE_BOM_MATERIAL"
  | "ADD_FIXED_PRICE_HALALA"
  | "APPLY_PRICE_DELTA_HALALA"
  | "APPLY_PRICE_PERCENT"
  | "SELECT_ROUTING_SEQUENCE"
  | "REQUIRE_STATION"
  | "APPLY_STATION_DURATION_BONUS";

export interface RuleActionDefinition {
  actionType: RuleActionType;
  affectedFields: RuleFieldKey[];
  parameters: {
    // Material / BOM parameters
    materialId?: string;
    replaceMaterialId?: string;
    formula?: string;
    wasteRate?: number; // decimal ratio e.g. 0.08
    formulaIncludesWaste?: boolean;
    exclusivityGroup?: string | null;
    roundingPolicy?: "CEIL_INTEGER" | "ROUND_UNIT_PRECISION";
    // Pricing parameters (integer halalas!)
    amountHalala?: number;
    percentRate?: number; // e.g. 0.05 = 5%
    pricingSlot?: string; // e.g. "FINISH_DELTA" | "LOCK_DELTA" | "OVERSIZE_WIDTH" | "CUSTOM"
    pricingLabelAr?: string;
    // Routing parameters
    routingSequence?: CatalogStation5Code[];
    requiredStationCode?: CatalogStation5Code;
    durationBonusMinutes?: number;
    targetStationCode?: CatalogStation5Code;
    // Review / Info metadata
    reviewDepartmentAr?: string;
  };
}

export interface BusinessRule {
  ruleId: string;
  ruleCode: string; // e.g. R-RNG-01, R-CMP-01, R-MAT-01, R-PRC-01, R-RTE-01
  nameAr: string;
  descriptionAr: string;
  ruleType: BusinessRuleType;
  severity: BusinessRuleSeverity;
  enabled: boolean;
  priority: number; // Lower evaluates earlier (1..999)
  scope: RuleScopeKey;
  relatedModelCodes: string[];
  relatedStationCodes: CatalogStation5Code[];
  conditionTree: ConditionGroup;
  actionDefinition: RuleActionDefinition;
  userMessageAr: string;
  version: string;
  historicallyPublished: boolean;
  editReasonAr?: string | null;
  lastModifiedBy: string;
  lastModifiedAt: string;
}

export interface DemoWorkerProfile {
  workerId: string;
  fullName: string;
  roleTitleAr: string;
  teamId: string;
  teamNameAr: string;
  shiftLabelAr: string;
  active: boolean;
}

export interface StationConfiguration {
  stationId: string;
  stationCode: CatalogStation5Code;
  stationNameAr: string;
  sequence: number; // 1..5
  expectedDurationMinutes: number;
  expectedDurationMs: number;
  staleThresholdOverrideHours: number | null; // null => inherits global policy
  staleThresholdOverrideMs: number | null;
  responsibleTeamId: string;
  responsibleTeamAr: string;
  leadWorkerId: string;
  assignedWorkerIds: string[];
  shiftLabelAr: string;
  dependencies: CatalogStation5Code[];
  mandatory: boolean;
  activeStatus: "ACTIVE" | "INACTIVE";
  descriptionAr: string;
  lastModifiedBy: string;
  lastModifiedAt: string;
}

export interface StaleThresholdPolicy {
  globalThresholdHours: number; // Default 4h (consistent with Screen 13)
  shiftPolicyMode: "CONTINUOUS_24H" | "SHIFT_HOURS_PLANNED";
  shiftPolicyNoteAr: string;
  appliesToLocations: Array<
    "in_station" | "interstation_queue" | "quality_queue" | "quality_hold"
  >;
  locationOverridesHours: Partial<
    Record<
      "in_station" | "interstation_queue" | "quality_queue" | "quality_hold",
      number | null
    >
  >;
  overrunDefinitionAr: string;
  staleDefinitionAr: string;
  lastModifiedBy: string;
  lastModifiedAt: string;
}

export interface QualityDefectReasonConfig {
  reasonId: string;
  reasonCode: string;
  nameAr: string;
  descriptionAr: string;
  checklistCategory: QualityChecklistType;
  suggestedResponsibleStationCode: CatalogStation5Code;
  suggestedReworkStartStationCode: CatalogStation5Code;
  severityLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  activeStatus: "ACTIVE" | "INACTIVE";
  historicallyUsedCount: number;
  lastModifiedBy: string;
  lastModifiedAt: string;
}

export interface RulesStudioSnapshotPayload {
  versionCode: string;
  linkedCatalogVersion: string;
  rules: BusinessRule[];
  stationConfigurations: StationConfiguration[];
  stalePolicy: StaleThresholdPolicy;
  defectReasons: QualityDefectReasonConfig[];
  independentQcGateLocked: true;
}

export type ExpectedOverallTestResult = "VALID" | "WARNING" | "BLOCKED";

export interface RuleTestCase {
  testId: string;
  nameAr: string;
  descriptionAr: string;
  category: BusinessRuleType | "INTEGRATED";
  inputConfiguration: SandboxDoorConfig;
  expectedTriggeredRuleCodes: string[];
  expectedNotTriggeredRuleCodes: string[];
  expectedOverallResult: ExpectedOverallTestResult;
  expectedPreTaxUnitHalala?: number | null;
  expectedPreTaxTotalHalala?: number | null;
  expectedBomQuantities?: Record<string, number> | null; // materialId -> totalQty
  expectedRoutingSequence?: CatalogStation5Code[] | null;
  expectRoutingValid?: boolean | null;
  requiredForPublish: boolean;
  createdBy: string;
  updatedAt: string;
}

export interface RuleTestCaseResult {
  testId: string;
  testNameAr: string;
  requiredForPublish: boolean;
  status: "PASSED" | "FAILED" | "ERROR";
  expectedSummaryAr: string;
  actualSummaryAr: string;
  failureReasonsAr: string[];
  actualOverallResult: ExpectedOverallTestResult;
  actualTriggeredRuleCodes: string[];
  relatedRuleCodes: string[];
  actualPreTaxUnitHalala: number;
  actualPreTaxTotalHalala: number;
  actualBomQuantities: Record<string, number>;
  actualRoutingSequence: CatalogStation5Code[];
  durationMs: number;
}

export interface RuleTestRun {
  runId: string;
  ruleDraftRevision: number;
  targetVersionCode: string;
  executedAt: string;
  executedBy: string;
  totalCount: number;
  passedCount: number;
  failedCount: number;
  errorCount: number;
  mandatoryTotalCount: number;
  mandatoryFailedCount: number;
  results: RuleTestCaseResult[];
}

export interface FrozenApprovedOrderRef {
  orderCode: string;
  customerName: string;
  approvedAt: string;
  specVersion: string;
  catalogVersion: string;
  rulesVersion: string;
  doorCount: number;
  readyDoorsCount: number;
  grandTotalHalala: number;
  confirmedPaidHalala: number;
  pendingPaidHalala: number;
  unpaidBalanceHalala: number;
  frozenPricingNoteAr: string;
  frozenBomNoteAr: string;
}

export interface FrozenHistoricalOperationRef {
  recordId: string;
  kind: "OPERATION" | "QC_INSPECTION" | "STALE_INCIDENT";
  doorCode: string;
  orderCode: string;
  stationCode: CatalogStation5Code;
  operatorName: string;
  recordedReferenceMinutes?: number;
  actualMinutes?: number;
  defectReasonCode?: string;
  responsibleStationAtTime?: CatalogStation5Code;
  reworkStartStationAtTime?: CatalogStation5Code;
  staleThresholdAtTimeHours?: number;
  recordedAt: string;
  rulesVersionAtTime: string;
  immutabilityNoteAr: string;
}

export interface RulesStudioCatalogRef {
  catalogVersion: string;
  models: CatalogModelItem[];
  finishes: CatalogFinishItem[];
  locks: CatalogLockItem[];
  framesAndTrims: CatalogFrameTrimItem[];
  materials: CatalogMaterialMasterItem[];
  compatibilityByPair: Record<
    string,
    { compatible: boolean; blockReasonAr: string | null }
  >;
  vatRate: number;
}

export interface RulesStudioVersionDto {
  versionCode: string;
  previousVersionCode: string | null;
  linkedCatalogVersion: string;
  status: "PUBLISHED" | "SUPERSEDED";
  summaryAr: string;
  changedItemsCount: number;
  diffSummary: RulesDiffSummary;
  snapshot: RulesStudioSnapshotPayload;
  validationSummary: {
    blockingIssuesCount: number;
    warningIssuesCount: number;
    conflictsCount: number;
  };
  testRunReference: {
    runId: string;
    executedAt: string;
    passedCount: number;
    totalCount: number;
    mandatoryFailedCount: number;
  } | null;
  publishedBy: string;
  publishedByRole: string;
  publishedAt: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface RulesStudioAuditEventDto {
  eventId: string;
  entityType:
    | "RULE"
    | "STATION"
    | "STALE_POLICY"
    | "WORKER_ASSIGNMENT"
    | "DEFECT_REASON"
    | "TEST_CASE"
    | "TEST_RUN"
    | "VERSION"
    | "DRAFT"
    | "IMPORT";
  entityId: string;
  entityCode: string;
  action: string;
  previousValueAr: string | null;
  nextValueAr: string | null;
  reasonAr: string | null;
  versionOrDraftRef: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  details: Record<string, unknown> | null;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  occurredAt: string;
}

export interface RulesStudioWorkspaceResponse {
  schemaVersion: typeof RULES_STUDIO_SCHEMA_VERSION;
  generatedAt: string;
  role: RulesStudioRoleKey;
  restrictedExternalRole: boolean;
  currentPublishedVersion: string;
  activeDraftCode: string;
  draftRevision: number;
  draftUpdatedAt: string;
  draftUpdatedBy: string;
  publishedSnapshot: RulesStudioSnapshotPayload;
  draftSnapshot: RulesStudioSnapshotPayload;
  testCases: RuleTestCase[];
  lastTestRun: RuleTestRun | null;
  testRunHistory: RuleTestRun[];
  workersDirectory: DemoWorkerProfile[];
  catalogRef: RulesStudioCatalogRef;
  approvedOrderSnapshots: FrozenApprovedOrderRef[];
  historicalOperations: FrozenHistoricalOperationRef[];
  versions: RulesStudioVersionDto[];
  auditEvents: RulesStudioAuditEventDto[];
}

// ============================================================================
// DERIVED ENGINE MODELS (EVALUATION, EXPLAINABILITY, CONFLICTS, DIFF, PUBLISH)
// ============================================================================

export type ConditionEvalOutcome = "TRUE" | "FALSE" | "MISSING_DATA" | "INVALID";

export interface ConditionEvalTrace {
  nodeId: string;
  kind: "condition" | "group";
  outcome: ConditionEvalOutcome;
  labelAr: string;
  explanationAr: string;
  logicalOperator?: LogicalOperator;
  children?: ConditionEvalTrace[];
}

export interface EvaluatedRuleResult {
  ruleId: string;
  ruleCode: string;
  ruleNameAr: string;
  ruleType: BusinessRuleType;
  severity: BusinessRuleSeverity;
  priority: number;
  version: string;
  enabled: boolean;
  status: "TRIGGERED" | "NOT_TRIGGERED" | "CANNOT_EVALUATE" | "DISABLED";
  explanationAr: string;
  renderedUserMessageAr: string;
  actionSummaryAr: string;
  sourceValuesSummaryAr: string;
  conditionTrace: ConditionEvalTrace;
  affectedFields: RuleFieldKey[];
  missingFields: RuleFieldKey[];
}

export interface EvaluatedBomItem {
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
  errorAr: string | null;
  isConflict: boolean;
}

export interface EvaluatedPricingAdjustment {
  ruleId: string;
  ruleCode: string;
  labelAr: string;
  pricingSlot: string;
  deltaHalala: number;
  isConflict: boolean;
  conflictNoteAr?: string | null;
}

export interface EvaluatedPricingSummary {
  modelBaseHalala: number;
  catalogOptionDeltasHalala: number;
  ruleAdjustments: EvaluatedPricingAdjustment[];
  ruleAdjustmentsTotalHalala: number;
  unitSubtotalBeforeVatHalala: number;
  doorCount: number;
  subtotalBeforeVatHalala: number;
  vatRate: number;
  vatHalala: number;
  grandTotalHalala: number;
  hasNegativePriceError: boolean;
  pricingConflicts: string[];
}

export interface EvaluatedRoutingSummary {
  matchedRuleCodes: string[];
  sequence: CatalogStation5Code[];
  stations: Array<{
    stationCode: CatalogStation5Code;
    stationNameAr: string;
    sequence: number;
    expectedDurationMinutes: number;
    bonusMinutes: number;
    totalMinutes: number;
  }>;
  independentQcGate: {
    code: "QUALITY_CHECK";
    labelAr: string;
    mandatory: true;
  };
  totalReferenceMinutes: number;
  isValid: boolean;
  conflicts: string[];
}

export interface RuleEvaluationReport {
  evaluatedVersionCode: string;
  overallStatus: ExpectedOverallTestResult;
  isValidConfiguration: boolean;
  blockers: EvaluatedRuleResult[];
  warnings: EvaluatedRuleResult[];
  infos: EvaluatedRuleResult[];
  triggeredRules: EvaluatedRuleResult[];
  notTriggeredRules: EvaluatedRuleResult[];
  cannotEvaluateRules: EvaluatedRuleResult[];
  disabledRules: EvaluatedRuleResult[];
  bomItems: EvaluatedBomItem[];
  bomErrors: string[];
  pricing: EvaluatedPricingSummary;
  routing: EvaluatedRoutingSummary;
  runtimeConflicts: string[];
  inputValidationErrors: string[];
}

export interface RuleConflictIssue {
  issueId: string;
  category:
    | "NUMERIC_RANGE_CONFLICT"
    | "COMPATIBILITY_CONFLICT"
    | "CATALOG_MISMATCH"
    | "PRICING_CONFLICT"
    | "BOM_CONFLICT"
    | "ROUTING_CONFLICT"
    | "MISSING_REFERENCE"
    | "INVALID_DEFINITION"
    | "STATION_INVALID"
    | "DEFECT_REASON_INVALID";
  severity: "BLOCKING" | "WARNING";
  relatedRuleCodes: string[];
  relatedEntityCode: string;
  titleAr: string;
  explanationAr: string;
}

export interface PublishGateCheckItem {
  key: string;
  labelAr: string;
  passed: boolean;
  detailAr: string;
  jumpTarget?: {
    tab: RulesStudioTabKey;
    ruleCode?: string;
    testId?: string;
  };
}

export interface PublishGateStatus {
  canPublish: boolean;
  hasUnpublishedChanges: boolean;
  testRunIsCurrentForDraft: boolean;
  blockingReasonsAr: string[];
  checks: PublishGateCheckItem[];
}

export interface RulesDiffEntry {
  id: string;
  category: "RULE" | "STATION" | "STALE_POLICY" | "WORKER_ASSIGNMENT" | "DEFECT_REASON";
  entityCode: string;
  entityLabelAr: string;
  changeKind:
    | "ADDED"
    | "MODIFIED"
    | "DISABLED"
    | "ENABLED"
    | "REMOVED";
  fieldSummaryAr: string;
  beforeAr: string;
  afterAr: string;
}

export interface RulesDiffSummary {
  totalChanges: number;
  rulesAdded: number;
  rulesModified: number;
  rulesDisabledOrEnabled: number;
  stationsChanged: number;
  stalePolicyChanged: number;
  defectReasonsChanged: number;
  entries: RulesDiffEntry[];
}

export interface RulesOverviewKpis {
  publishedRulesCount: number;
  activeDraftRulesCount: number;
  disabledDraftRulesCount: number;
  modifiedInDraftCount: number;
  mandatoryTestsCount: number;
  lastTestSummaryAr: string;
  lastTestAllPassed: boolean;
  testRunIsStale: boolean;
  currentPublishedVersion: string;
  blockingConflictsCount: number;
}

export interface RulesExportBundle {
  schemaVersion: typeof RULES_STUDIO_SCHEMA_VERSION;
  exportedAt: string;
  publishedRulesVersion: string;
  linkedCatalogVersion: string;
  includesDraft: boolean;
  rules: BusinessRule[];
  drafts?: RulesStudioSnapshotPayload;
  publishedSnapshot: RulesStudioSnapshotPayload;
  testCases: RuleTestCase[];
  stationConfigurations: StationConfiguration[];
  stalePolicy: StaleThresholdPolicy;
  defectReasons: QualityDefectReasonConfig[];
  publicationHistory: Array<{
    versionCode: string;
    previousVersionCode: string | null;
    linkedCatalogVersion: string;
    status: string;
    summaryAr: string;
    publishedBy: string;
    publishedAt: string;
  }>;
  auditEvents: RulesStudioAuditEventDto[];
}

export interface RulesImportValidationPreview {
  valid: boolean;
  schemaVersion: string | null;
  sourceVersion: string | null;
  counts: {
    rules: number;
    testCases: number;
    stations: number;
    defectReasons: number;
  };
  errors: string[];
  warnings: string[];
  conflicts: string[];
  duplicateRuleCodes: string[];
  diffFromCurrentDraft: RulesDiffSummary | null;
  normalizedDraftSnapshot: RulesStudioSnapshotPayload | null;
  normalizedTestCases: RuleTestCase[] | null;
}
