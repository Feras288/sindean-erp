export const SETTINGS_SCHEMA_VERSION = "24.1.0" as const;

export type SettingsTabKey =
  | "identity"
  | "calendar"
  | "operations"
  | "finance_inventory"
  | "tracking_comms"
  | "backups_audit";

export type SettingsRoleKey =
  | "factory_manager"
  | "production_manager"
  | "coordinator"
  | "finance_officer"
  | "warehouse_officer"
  | "station_worker"
  | "distributor"
  | "customer";

export type SettingsSectionCode =
  | "IDENTITY"
  | "CALENDAR"
  | "OPERATIONS_SYNC"
  | "FINANCE_INVENTORY"
  | "TRACKING_COMMS"
  | "PRINT_DOCS"
  | "SNAPSHOT_BACKUP"
  | "IMPORT_EXPORT";

export type ProductionStation5Key =
  | "CLADDING"
  | "CUTTING"
  | "AUTO_LINE"
  | "FRAMES"
  | "PACKAGING";

export type ShiftPolicyMode = "CONTINUOUS_24H" | "WORKING_HOURS_ONLY";

export type LabelPresetKey = "50x30" | "70x40" | "100x50";

export type UnavailableFilmDisplayMode =
  | "SHOW_UNAVAILABLE_BADGE"
  | "HIDE_FROM_CONFIGURATOR";

export type DuplicateCommsPolicy =
  | "BLOCK_EXACT"
  | "WARN_AND_CONFIRM"
  | "ALLOW_RETRY_ONLY";

export interface FactoryShiftDef {
  shiftCode: string;
  nameAr: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  enabled: boolean;
}

export interface FactoryHolidayDef {
  holidayId: string;
  nameAr: string;
  dateKey: string; // YYYY-MM-DD
}

export interface FactoryWorkingCalendarDto {
  workDays: Array<{
    dayKey: "SAT" | "SUN" | "MON" | "TUE" | "WED" | "THU" | "FRI";
    labelAr: string;
    isWorkingDay: boolean;
  }>;
  shifts: FactoryShiftDef[];
  holidays: FactoryHolidayDef[];
  shiftPolicyMode: ShiftPolicyMode;
}

export interface FactoryPrintSettingsDto {
  defaultLabelPreset: LabelPresetKey;
  workOrderSubtitleAr: string;
  nonZatcaStatementNoticeAr: string;
  materialIssueNonDeductionNoticeAr: string;
  historicalWatermarkAr: string;
  includeLogoOnPrint: boolean;
  includeQrOnWorkOrder: boolean;
}

export interface FactoryOperationalSlaDto {
  orderReviewSlaHours: number;
  correctionSlaHours: number;
  approvalSlaHours: number;
  workOrderReleaseSlaHours: number;
  paymentConfirmationSlaHours: number;
  deliveryDispatchSlaHours: number;
  escalationWarningPct: number;
}

export interface FactoryIdentitySettingsDto {
  factoryNameAr: string;
  factoryNameEn: string;
  cityAr: string;
  industrialZoneAr: string;
  countryAr: string;
  commercialRegHintAr: string;
  vatRegistrationHint: string;
  officialPhone: string;
  officialEmail: string;
  timezone: string;
  currencyCode: string;
  currencySymbolAr: string;
  defaultVatRateBps: number;
  warrantyYears: number;
  environmentLabelAr: string;
  sessionTimeoutMinutes: number;
  requireReasonForCriticalChanges: boolean;
  enforceDoubleConfirmForReset: boolean;
}

export interface LiveProductionBoardConfigDto {
  staleThresholdHours: number;
  referenceDurations: Record<ProductionStation5Key, number>;
  stationCapacities: Record<ProductionStation5Key, number>;
  updatedAt: string;
}

export interface LiveDelayCenterConfigDto {
  staleThresholdHours: number;
  alertCooldownMinutes: number;
  shiftPolicyMode: ShiftPolicyMode;
  stationExpectedDurations: Record<ProductionStation5Key, number>;
  updatedAt: string;
}

export interface LiveInventoryConfigDto {
  unavailableFilmDisplayMode: UnavailableFilmDisplayMode;
  allowPartialAllocationOnShortage: boolean;
  allowAdminNegativeAvailableOverride: boolean;
  updatedAt: string;
}

export interface LiveFinanceConfigDto {
  requireFullPaymentBeforeDelivery: boolean;
  defaultDownPaymentPct: number;
  reminderCooldownHours: number;
  autoConfirmFactoryCash: boolean;
  demoModeNoExternalSend: boolean;
  updatedAt: string;
}

export interface LivePublicTrackingConfigDto {
  factoryDisplayNameAr: string;
  factorySubtitleAr: string;
  factoryWhatsAppNumber: string | null;
  factoryWhatsAppMode: "CONFIGURED" | "UNCONFIGURED";
  defaultTokenTtlDays: number;
  rateLimitMaxPerMinute: number;
  unifyInvalidAndExpiredErrors: boolean;
  updatedAt: string;
}

export interface LiveCommsPolicyRowDto {
  eventType: string;
  labelAr: string;
  internalEnabled: boolean;
  whatsappEnabled: boolean;
  requireHumanReview: boolean;
  isSensitive: boolean;
  duplicatePolicy: DuplicateCommsPolicy;
  updatedBy: string;
  updatedAt: string;
}

export interface SettingsDiffEntry {
  fieldKey: string;
  labelAr: string;
  beforeVal: string;
  afterVal: string;
}

export interface SettingsSnapshotPayload {
  schemaVersion: string;
  identity: FactoryIdentitySettingsDto;
  calendar: FactoryWorkingCalendarDto;
  printSettings: FactoryPrintSettingsDto;
  operationalSla: FactoryOperationalSlaDto;
  productionBoard: Omit<LiveProductionBoardConfigDto, "updatedAt">;
  delayCenter: Omit<LiveDelayCenterConfigDto, "updatedAt">;
  inventory: Omit<LiveInventoryConfigDto, "updatedAt">;
  finance: Omit<LiveFinanceConfigDto, "updatedAt">;
  publicTracking: Omit<LivePublicTrackingConfigDto, "updatedAt">;
}

export interface SettingsSnapshotDto {
  snapshotCode: string;
  titleAr: string;
  notesAr: string | null;
  triggerType: "MANUAL_BACKUP" | "AUTO_BEFORE_RESTORE" | "IMPORTED_JSON" | "SEEDED";
  schemaVersion: string;
  payload: SettingsSnapshotPayload;
  createdBy: string;
  createdByRole: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  createdAt: string;
}

export interface SettingsAuditEventDto {
  eventId: string;
  sectionCode: SettingsSectionCode;
  action: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  actorRoleLabelAr: string;
  summaryAr: string;
  reasonAr: string;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  syncedTargets: string[];
  source: "SEEDED" | "LIVE";
  occurredAt: string;
}

export interface SettingsRolePermissions {
  key: SettingsRoleKey;
  titleAr: string;
  defaultActorId: string;
  defaultActorName: string;
  canViewSettings: boolean;
  canEditIdentity: boolean;
  canEditCalendar: boolean;
  canEditOperations: boolean;
  canEditFinance: boolean;
  canEditInventory: boolean;
  canEditTrackingComms: boolean;
  canEditPrint: boolean;
  canManageSnapshots: boolean;
  canImportExport: boolean;
  scopeSummaryAr: string;
}

export interface CrossScreenBridgeCardDto {
  screenCode: string;
  labelAr: string;
  href: string;
  status: "SYNCED" | "ATTENTION";
  summaryAr: string;
  lastUpdatedAt: string;
}

export interface SettingsWorkspaceResponse {
  schemaVersion: typeof SETTINGS_SCHEMA_VERSION;
  generatedAt: string;
  role: SettingsRoleKey;
  actingPermissions: SettingsRolePermissions;
  identity: FactoryIdentitySettingsDto | null;
  calendar: FactoryWorkingCalendarDto | null;
  printSettings: FactoryPrintSettingsDto | null;
  operationalSla: FactoryOperationalSlaDto | null;
  productionBoard: LiveProductionBoardConfigDto | null;
  delayCenter: LiveDelayCenterConfigDto | null;
  inventory: LiveInventoryConfigDto | null;
  finance: LiveFinanceConfigDto | null;
  publicTracking: LivePublicTrackingConfigDto | null;
  commsPolicies: LiveCommsPolicyRowDto[];
  snapshots: SettingsSnapshotDto[];
  auditEvents: SettingsAuditEventDto[];
  bridgeCards: CrossScreenBridgeCardDto[];
  healthSummary: {
    syncedBridgesCount: number;
    totalBridgesCount: number;
    activeGuardsCount: number;
    snapshotsCount: number;
    auditEventsCount: number;
    lastUpdatedAt: string | null;
  };
}

export interface SettingsImportValidationReport {
  valid: boolean;
  schemaVersion: string | null;
  errors: string[];
  warnings: string[];
  changedFieldsCount: number;
  diffs: SettingsDiffEntry[];
}
