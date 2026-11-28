import type {
  DoorColorCode,
  DoorModelCode,
  ProductionBoardDoorDto,
  ProductionLocationKind,
  ProductionStationCode,
} from "@/domain/production-board/types";

export const DELAYS_SCHEMA_VERSION = "1.0.0" as const;

export type DelaysRoleKey =
  | "production_manager"
  | "factory_manager"
  | "station_worker"
  | "distributor"
  | "customer";

export type DelayTabKey = "overrun" | "stale";

export type DelaySeverityLevel = "watch" | "high" | "critical";

export type FollowUpStatusKey =
  | "NEW"
  | "FOLLOWED_UP"
  | "AWAITING_STATION"
  | "NEEDS_ESCALATION";

export type NoteCategoryCode =
  | "CONTACTED_OPERATOR"
  | "MACHINE_MAINTENANCE"
  | "AWAITING_MANAGER"
  | "LOCATION_VERIFIED"
  | "MATERIAL_WAIT"
  | "OTHER";

export type ScanTypeCode =
  | "STATION_CHECKIN"
  | "OPERATION_START"
  | "OPERATION_COMPLETE"
  | "HANDOVER_MOVE"
  | "QUALITY_SCAN"
  | "LOCATION_VERIFY";

export type ScanBasisKind = "ACTUAL_SCAN" | "ENTERED_LOCATION_FALLBACK";

export interface OverrunSeverityRules {
  criticalPct: number;
  criticalMinutes: number;
  highPct: number;
  highMinutes: number;
  stoppedEscalationBoost: boolean;
}

export interface StaleSeverityRules {
  criticalOverThresholdHours: number;
  highOverThresholdHours: number;
  stoppedEscalationBoost: boolean;
}

export interface DelayCenterConfigDto {
  staleThresholdHours: number;
  alertCooldownMinutes: number;
  shiftPolicyMode: "CONTINUOUS_24H";
  shiftPolicyNoteAr: string;
  overrunSeverityRules: OverrunSeverityRules;
  staleSeverityRules: StaleSeverityRules;
  stationExpectedDurations: Record<ProductionStationCode, number>;
  /** Live Screen 10 stale threshold (hours) surfaced for transparent cross-screen policy alignment */
  productionBoardStaleThresholdHours: number;
  updatedAt: string;
}

export interface DelayScanEventDto {
  id: string;
  scanCode: string;
  doorCode: string;
  orderCode: string;
  stationCode: ProductionStationCode | "QUALITY_CHECK" | null;
  locationLabelAr: string;
  operatorId: string | null;
  operatorName: string;
  scanType: ScanTypeCode;
  sourceScreen: string;
  notesAr: string | null;
  scannedAt: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface DelayOverrunIncidentDto {
  id: string;
  incidentCode: string;
  doorCode: string;
  orderCode: string;
  customerName: string;
  operationId: string;
  stationCode: ProductionStationCode;
  operatorName: string | null;
  isReworkOperation: boolean;
  expectedDurationMs: number;
  startedAt: string;
  closedAt: string | null;
  finalOverrunMs: number | null;
  status: "OPEN" | "OPEN_STOPPED" | "CLOSED";
  followUpStatus: FollowUpStatusKey;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface DelayStaleIncidentDto {
  id: string;
  incidentCode: string;
  doorCode: string;
  orderCode: string;
  locationKind: ProductionLocationKind;
  locationStation: ProductionStationCode | null;
  locationLabelAr: string;
  lastScanAt: string | null;
  basisKind: ScanBasisKind;
  thresholdHoursAtCreation: number;
  startedAt: string;
  closedAt: string | null;
  closedReasonAr: string | null;
  status: "OPEN" | "CLOSED";
  followUpStatus: FollowUpStatusKey;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface DelayFollowUpAlertDto {
  id: string;
  alertCode: string;
  incidentCode: string | null;
  incidentKind: "OVERRUN" | "STALE" | "BOTH";
  doorCode: string;
  orderCode: string;
  targetStationCode: ProductionStationCode | "QUALITY_CHECK" | null;
  targetRecipientLabelAr: string;
  recipientAvailable: boolean;
  messageAr: string;
  createdByName: string;
  createdByRole: string;
  deliveryMode: "SIMULATED_PROTOTYPE";
  status: "SIMULATED_SENT";
  cooldownOverrideConfirmed: boolean;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  createdAt: string;
}

export interface DelayFollowUpNoteDto {
  id: string;
  noteCode: string;
  incidentCode: string | null;
  incidentKind: "OVERRUN" | "STALE" | "BOTH" | "GENERAL";
  doorCode: string;
  orderCode: string;
  categoryCode: NoteCategoryCode;
  categoryLabelAr: string;
  textAr: string;
  authorName: string;
  authorRole: string;
  followUpStatusAfter: FollowUpStatusKey | null;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  createdAt: string;
}

export interface DelayAuditEventDto {
  id: string;
  eventCode: string;
  eventType: string;
  doorCode: string | null;
  orderCode: string | null;
  incidentCode: string | null;
  titleAr: string;
  descriptionAr: string;
  actorName: string;
  actorRole: string;
  details: Record<string, unknown> | null;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  occurredAt: string;
}

export interface DelayDoorRecordDto extends ProductionBoardDoorDto {
  lastScanAt: string | null;
}

export interface SeverityEvaluation {
  level: DelaySeverityLevel;
  score: number;
  labelAr: string;
  reasonAr: string;
}

export interface EvaluatedOverrunCase {
  door: DelayDoorRecordDto;
  operationId: string;
  stationCode: ProductionStationCode;
  stationNameAr: string;
  locationLabelAr: string;
  startedAt: string;
  expectedDurationMs: number;
  activeProcessingMs: number;
  overrunMs: number;
  overrunMinutes: number;
  overrunPct: number;
  stopDurationMs: number;
  isStopped: boolean;
  isRework: boolean;
  doorStateTag: "RUNNING" | "STOPPED" | "REWORK";
  doorStateLabelAr: string;
  operatorName: string;
  lastScanAt: string | null;
  scanBasis: ScanBasisKind;
  scanBasisTimestamp: string;
  lastProgressAt: string;
  severity: SeverityEvaluation;
  isAlsoStale: boolean;
  isDeliveryLate: boolean;
  deliveryLateHours: number;
  openIncident: DelayOverrunIncidentDto | null;
  followUpStatus: FollowUpStatusKey;
  alertsCount: number;
  latestAlert: DelayFollowUpAlertDto | null;
  notesCount: number;
  latestNote: DelayFollowUpNoteDto | null;
  hasAlertBeenSent: boolean;
}

export interface EvaluatedStaleCase {
  door: DelayDoorRecordDto;
  stationCode: ProductionStationCode | null;
  locationKind: ProductionLocationKind;
  locationLabelAr: string;
  lastScanAt: string | null;
  scanBasis: ScanBasisKind;
  scanBasisTimestamp: string;
  scanBasisNoticeAr: string | null;
  lastProgressAt: string;
  hasDistinctProgress: boolean;
  inactivityMs: number;
  thresholdMs: number;
  exceededByMs: number;
  isStopped: boolean;
  stopDurationMs: number;
  isRework: boolean;
  doorStateTag: "RUNNING" | "QUEUED" | "STOPPED" | "REWORK" | "QUALITY_WAIT";
  doorStateLabelAr: string;
  operatorName: string;
  severity: SeverityEvaluation;
  isAlsoOverrun: boolean;
  isDeliveryLate: boolean;
  deliveryLateHours: number;
  openIncident: DelayStaleIncidentDto | null;
  followUpStatus: FollowUpStatusKey;
  alertsCount: number;
  latestAlert: DelayFollowUpAlertDto | null;
  notesCount: number;
  latestNote: DelayFollowUpNoteDto | null;
  hasAlertBeenSent: boolean;
}

export interface DelayKpiSummary {
  overrunDoorsCount: number;
  staleDoorsCount: number;
  criticalCasesCount: number;
  dualExceptionDoorsCount: number;
  totalUniqueExceptionDoorsCount: number;
  oldestOpenCase: {
    doorCode: string;
    orderCode: string;
    kind: "OVERRUN" | "STALE";
    elapsedMs: number;
    labelAr: string;
  } | null;
}

export interface HeatmapDayColumn {
  dayKey: string;
  weekdayIndex: number;
  weekdayLabelAr: string;
  shortDateLabelAr: string;
  isToday: boolean;
}

export interface HeatmapCell {
  stationCode: ProductionStationCode;
  stationNameAr: string;
  dayKey: string;
  weekdayLabelAr: string;
  shortDateLabelAr: string;
  count: number;
  previousWeekCount: number;
  deltaFromPrevWeek: number;
  openCount: number;
  closedCount: number;
  intensityLevel: 0 | 1 | 2 | 3 | 4;
  incidents: DelayOverrunIncidentDto[];
}

export interface HeatmapStationRow {
  stationCode: ProductionStationCode;
  stationNameAr: string;
  stepOrder: number;
  totalCount: number;
  cells: HeatmapCell[];
}

export interface HeatmapWeekAnalytics {
  weekOffset: number;
  isCustomRange: boolean;
  weekStartKey: string;
  weekEndKey: string;
  weekRangeLabelAr: string;
  days: HeatmapDayColumn[];
  rows: HeatmapStationRow[];
  totalWeekIncidents: number;
  previousWeekTotalIncidents: number;
  maxCellCount: number;
  topStation: {
    stationCode: ProductionStationCode;
    stationNameAr: string;
    count: number;
  } | null;
  avgCompletedOverrunMinutes: number | null;
  completedWeekIncidentsCount: number;
  openIncidentsCount: number;
  alertsLoggedCount: number;
  staleOver8HoursCount: number;
}

export interface DelaysFilterState {
  searchQuery: string;
  stationFilter: ProductionStationCode | "ALL";
  locationKindFilter: ProductionLocationKind | "ALL";
  modelFilter: DoorModelCode | "ALL";
  doorStateFilter: "ALL" | "RUNNING" | "QUEUED" | "STOPPED" | "REWORK" | "QUALITY_WAIT";
  severityFilter: DelaySeverityLevel | "ALL";
  operatorFilter: string;
  orderFilter: string;
  problemTypeFilter: "ALL" | "OVERRUN_ONLY" | "STALE_ONLY" | "BOTH";
  unalertedOnly: boolean;
  sortBy: "severity" | "exceeded" | "oldest_scan" | "order" | "station";
}

export interface AlertRecipientSuggestion {
  targetStationCode: ProductionStationCode | "QUALITY_CHECK" | null;
  targetRecipientLabelAr: string;
  recipientAvailable: boolean;
  explanationAr: string;
  fallbackOptions: Array<{
    stationCode: ProductionStationCode | "QUALITY_CHECK" | null;
    labelAr: string;
  }>;
}

export interface AlertCooldownCheck {
  inCooldown: boolean;
  cooldownMinutes: number;
  lastAlert: DelayFollowUpAlertDto | null;
  minutesSinceLast: number | null;
  remainingMinutes: number;
}

export interface DelaysWorkspaceResponse {
  schemaVersion: typeof DELAYS_SCHEMA_VERSION;
  generatedAt: string;
  role: DelaysRoleKey;
  restrictedExternalRole: boolean;
  config: DelayCenterConfigDto;
  doors: DelayDoorRecordDto[];
  scanEvents: DelayScanEventDto[];
  overrunIncidents: DelayOverrunIncidentDto[];
  staleIncidents: DelayStaleIncidentDto[];
  alerts: DelayFollowUpAlertDto[];
  notes: DelayFollowUpNoteDto[];
  auditEvents: DelayAuditEventDto[];
  availableOrders: Array<{
    orderCode: string;
    customerName: string;
    totalDoors: number;
    readyDoors: number;
    plannedDeliveryAt: string | null;
  }>;
}

export type DoorVisualColor = DoorColorCode;
