export const AUDIT_SCHEMA_VERSION = "23.1.0" as const;

export type AuditRoleKey =
  | "factory_manager"
  | "production_manager"
  | "finance_officer"
  | "warehouse_manager"
  | "sales_rep"
  | "distributor"
  | "customer";

export type AuditEventCategory =
  | "ORDERS"
  | "REVISIONS"
  | "PRODUCTION"
  | "QUALITY"
  | "INVENTORY"
  | "FINANCE"
  | "CATALOG_RULES"
  | "USERS_SECURITY"
  | "COMMUNICATIONS"
  | "DELIVERY";

export type AuditOperationGroup =
  | "APPROVE"
  | "REJECT"
  | "UPDATE"
  | "CREATE"
  | "DISABLE"
  | "ISSUE_STOCK"
  | "COLLECT"
  | "OPERATE"
  | "INSPECT"
  | "PUBLISH"
  | "SECURITY";

export type AuditEventStatus = "SUCCESS" | "REJECTED" | "FAILED" | "SIMULATION";

export type AuditEntityType =
  | "ORDER"
  | "DOOR"
  | "MATERIAL"
  | "PAYMENT"
  | "RULE"
  | "MODEL"
  | "STATION"
  | "USER"
  | "TEMPLATE"
  | "DOCUMENT";

export type AuditChangeType =
  | "ADDED"
  | "MODIFIED"
  | "REMOVED"
  | "STATUS_CHANGED"
  | "LINK_CHANGED"
  | "REDACTED"
  | "UNCHANGED";

export type AuditValueType =
  | "string"
  | "number"
  | "boolean"
  | "currency_sar"
  | "dimension_mm"
  | "duration_min"
  | "dimensions_group"
  | "station_route"
  | "permissions_set"
  | "bom_list"
  | "rule_conditions"
  | "status"
  | "object"
  | "array"
  | "null";

export type AuditPeriodPreset =
  | "today"
  | "last_7d"
  | "last_30d"
  | "this_month"
  | "all"
  | "custom";

export type AuditRecordOrigin =
  | "SEEDED"
  | "LIVE_SYNC"
  | "DEMO_SIMULATION"
  | "IMPORTED_JSON";

export interface AuditBomMaterialItem {
  materialCode: string;
  materialNameAr: string;
  quantity: number;
  unit: string;
}

export interface AuditRuleConditionItem {
  id: string;
  fieldLabelAr: string;
  operatorAr: string;
  valueLabelAr: string;
}

export interface AuditFieldChange {
  fieldPath: string;
  fieldLabel: string;
  changeType: AuditChangeType;
  beforeValue: unknown;
  afterValue: unknown;
  valueType: AuditValueType;
  unit?: string | null;
  isRedacted?: boolean;
  /** Structured breakdown for composite arrays/sets */
  addedItems?: string[];
  removedItems?: string[];
  bomDiffRows?: Array<{
    materialCode: string;
    materialNameAr: string;
    unit: string;
    beforeQty: number | null;
    afterQty: number | null;
    changeType: "ADDED" | "MODIFIED" | "REMOVED" | "UNCHANGED";
  }>;
}

export interface AuditActorProfileDto {
  actorId: string;
  displayName: string;
  currentRoleKey: string;
  currentRoleLabelAr: string;
  currentStationCode: string | null;
  currentStationAr: string | null;
  accountStatus: "ACTIVE" | "DISABLED";
  disabledAt: string | null;
  disabledReasonAr: string | null;
}

export interface AuditEventDto {
  eventId: string;
  sequenceNo: number;
  eventType: string;
  eventCategory: AuditEventCategory;
  operationGroup: AuditOperationGroup;
  eventStatus: AuditEventStatus;
  occurredAt: string;
  recordedAt: string;
  actorId: string;
  actorDisplayNameSnapshot: string;
  actorRoleSnapshot: string;
  actorRoleLabelArSnapshot: string;
  actorScopeSnapshot: string | null;
  entityType: AuditEntityType;
  entityId: string;
  entityDisplayLabel: string;
  relatedOrderId: string | null;
  operation: string;
  summary: string;
  reason: string | null;
  sourceModule: string;
  sourceEventId: string;
  correlationId: string | null;
  causationEventId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  changes: AuditFieldChange[];
  metadata: Record<string, unknown> | null;
  hasFullSnapshot: boolean;
  isSimulation: boolean;
  isSecuritySensitive: boolean;
  detailsPartiallyRedactedByRole?: boolean;
  schemaVersion: string;
  recordOrigin: AuditRecordOrigin;
}

export interface AuditRolePermissions {
  key: AuditRoleKey;
  titleAr: string;
  actorName: string;
  actorId: string;
  canAccessCenter: boolean;
  allowedCategories: AuditEventCategory[];
  canViewFinancialDetails: boolean;
  canViewSecurityAdminDetails: boolean;
  canExportReadOnly: boolean;
  canImportJson: boolean;
  canUseDemoTools: boolean;
  scopeNoteAr: string;
}

export interface AuditWorkspaceResponse {
  schemaVersion: string;
  generatedAt: string;
  timezone: "Asia/Riyadh";
  role: AuditRoleKey;
  permissions: AuditRolePermissions;
  accessDenied: boolean;
  accessDeniedMessageAr: string | null;
  immutabilityNoticeAr: string;
  liveSyncMeta: {
    totalStoredEvents: number;
    visibleEventsCount: number;
    liveSyncedCount: number;
    simulationEventsCount: number;
    importedEventsCount: number;
    lastSyncedAt: string;
  };
  actorProfiles: Record<string, AuditActorProfileDto>;
  events: AuditEventDto[];
  /** Server-side loaded window (bounded payload; older events load on demand). */
  window?: AuditLoadedWindow;
}

/**
 * Bounded slice of the append-only ledger currently loaded in the client.
 * `olderCursor` (`<occurredAtIso>|<sequenceNo>`) fetches the next batch of older events.
 */
export interface AuditLoadedWindow {
  sinceIso: string | null;
  relatedOrderId: string | null;
  pageSize: number;
  loadedCount: number;
  hasMore: boolean;
  olderCursor: string | null;
}

export interface AuditFilterState {
  searchQuery: string;
  actorId: string | "ALL";
  operationGroup: AuditOperationGroup | "ALL";
  eventType: string | "ALL";
  category: AuditEventCategory | "ALL";
  entityType: AuditEntityType | "ALL";
  status: AuditEventStatus | "ALL";
  period: AuditPeriodPreset;
  customStartDate: string;
  customEndDate: string;
  sortDir: "desc" | "asc";
}

export interface AuditSummaryMetrics {
  totalInPeriod: number;
  successfulCount: number;
  rejectedCount: number;
  failedCount: number;
  simulationCount: number;
  financialCount: number;
  operationalCount: number;
  securityAndSettingsCount: number;
}

export interface AuditDiffViewResult {
  hasComparableDiff: boolean;
  changedFields: AuditFieldChange[];
  unchangedFields: AuditFieldChange[];
  displayedFields: AuditFieldChange[];
  partialSnapshotOnly: boolean;
  partialSnapshotNoticeAr: string | null;
}

export interface AuditEntityHistoryResult {
  entityType: AuditEntityType;
  entityId: string;
  entityDisplayLabel: string;
  events: AuditEventDto[];
  relatedEntities: Array<{
    entityType: AuditEntityType;
    entityId: string;
    entityDisplayLabel: string;
    eventCount: number;
  }>;
}

export interface AuditCorrelationGroupResult {
  correlationId: string;
  events: AuditEventDto[];
  succeededCount: number;
  rejectedCount: number;
  failedCount: number;
  simulationCount: number;
  allSucceeded: boolean;
}

export interface AuditImportItemIssue {
  index: number;
  eventId: string;
  kind: "VALID_NEW" | "DUPLICATE_IDENTICAL" | "CONFLICT_DIFFERENT_DATA" | "INVALID" | "SECRET_REJECTED";
  messageAr: string;
}

export interface AuditImportValidationReport {
  validSyntax: boolean;
  schemaVersion: string | null;
  totalIncoming: number;
  validNewCount: number;
  duplicateSkippedCount: number;
  conflictCount: number;
  invalidCount: number;
  secretRejectedCount: number;
  issues: AuditImportItemIssue[];
  acceptedEvents: AuditEventDto[];
  syntaxErrorAr: string | null;
}

export type AuditDemoSimulationKind =
  | "SIMULATE_ORDER_APPROVAL_AND_RESERVATION"
  | "SIMULATE_USER_ROLE_CHANGE"
  | "SIMULATE_STATION_DURATION_CHANGE"
  | "SIMULATE_PENDING_PAYMENT"
  | "SIMULATE_CONFIRM_PAYMENT"
  | "SIMULATE_REJECTED_UNAUTHORIZED_ATTEMPT"
  | "SIMULATE_WHATSAPP_TEST";
