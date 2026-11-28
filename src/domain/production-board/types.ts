export const PRODUCTION_BOARD_SCHEMA_VERSION = "1.0.0" as const;

export type ProductionStationCode =
  | "CLADDING"
  | "CUTTING"
  | "AUTO_LINE"
  | "FRAMES"
  | "PACKAGING";

export type ProductionLocationKind =
  | "station"
  | "interstation_queue"
  | "quality_queue"
  | "quality_hold"
  | "ready"
  | "delivered"
  | "preproduction_queue";

export type ProductionBoardRoleKey =
  | "production_manager"
  | "factory_manager"
  | "station_worker"
  | "distributor"
  | "customer";

export type DoorModelCode = "FLAT" | "LINE-H" | "GLASS-S";

export type DoorColorCode =
  | "snow_white"
  | "light_oak"
  | "natural_teak"
  | "charcoal_gray"
  | "dark_walnut";

export type DoorQualityStatus = "PENDING" | "PASSED" | "FAILED_REWORK";

export type ProductionEventType =
  | "STATION_ENTERED"
  | "OPERATION_STARTED"
  | "OPERATION_STOPPED"
  | "OPERATION_RESUMED"
  | "OPERATION_COMPLETED"
  | "QUEUED_FOR_NEXT"
  | "DEFECT_RECORDED"
  | "REWORK_ASSIGNED"
  | "REWORK_COMPLETED"
  | "QUALITY_QUEUED"
  | "QUALITY_PASSED"
  | "QUALITY_FAILED"
  | "READY_RECORDED";

export interface ProductionOperationRecord {
  operationId: string;
  doorCode: string;
  stationCode: ProductionStationCode;
  state: "RUNNING" | "STOPPED" | "COMPLETED";
  enteredAt: string;
  startedAt: string;
  completedAt: string | null;
  expectedDurationMs: number;
  /** Accumulated active milliseconds prior to the current uninterrupted run segment */
  accumulatedActiveMs: number;
  /** Timestamp when current active processing segment started; null while stopped/completed */
  activeStartedAt: string | null;
  operatorNames: string[];
}

export type DoorOpeningDirectionCode =
  | "right_push"
  | "right_pull"
  | "left_push"
  | "left_pull";

export type DoorPriorityLevel = "normal" | "high" | "urgent";

export interface ProductionStopRecord {
  stopId: string;
  doorCode: string;
  stationCode: ProductionStationCode;
  reasonCode:
    | "MATERIAL_SHORTAGE"
    | "MACHINE_FAULT"
    | "TECH_DECISION"
    | "SPEC_REVISION"
    | "QUALITY_ISSUE"
    | "DIMENSION_MISMATCH"
    | "DOOR_DEFECT"
    | "OTHER";
  reasonAr: string;
  startedAt: string;
  endedAt: string | null;
  recordedBy: string;
  resolvedBy: string | null;
  resolutionNoteAr: string | null;
  requiresManagerApproval?: boolean;
  escalatedAt?: string | null;
}

export interface ProductionReworkRecord {
  reworkId: string;
  doorCode: string;
  sourceEventId: string;
  sourceStationOrGateAr: string;
  reasonAr: string;
  targetStationCode: ProductionStationCode;
  decisionAr: string;
  startedAt: string;
  completedAt: string | null;
  resultAr: string | null;
  linkedQualityId: string | null;
  linkedRevisionCode: string | null;
}

export interface ProductionQualityRecord {
  qualityId: string;
  doorCode: string;
  inspectedAt: string;
  inspectorName: string;
  result: "PASSED" | "FAILED_REWORK";
  findingsAr: string;
  linkedReworkId: string | null;
}

export interface ProductionEventRecord {
  eventId: string;
  doorCode: string;
  type: ProductionEventType;
  typeLabelAr: string;
  stationCode: ProductionStationCode | "QUALITY_CHECK" | null;
  stationLabelAr: string;
  actorName: string;
  timestamp: string;
  startedAt: string | null;
  endedAt: string | null;
  actualMinutes: number | null;
  referenceMinutes: number | null;
  varianceMinutes: number | null;
  resultAr: string | null;
  notesAr: string | null;
}

export interface ProductionBoardDoorDto {
  id: string;
  doorCode: string;
  orderCode: string;
  lineId: string;
  customerName: string;
  distributorName: string | null;
  salesRepName: string | null;
  plannedDeliveryAt: string | null;
  modelCode: DoorModelCode;
  colorCode: DoorColorCode;
  colorNameAr: string;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  openingDirectionCode?: DoorOpeningDirectionCode;
  openingDirectionAr?: string;
  frameSpecAr?: string | null;
  lockSpecAr?: string | null;
  roomLocationAr?: string | null;
  importantNoteAr?: string | null;
  priority?: DoorPriorityLevel;
  specVersion: string;
  locationKind: ProductionLocationKind;
  locationStation: ProductionStationCode | null;
  enteredLocationAt: string;
  lastProgressAt: string;
  lastScanAt?: string | null;
  isStopped: boolean;
  isRework: boolean;
  qualityStatus: DoorQualityStatus;
  delivered: boolean;
  version?: number;
  currentOperation: ProductionOperationRecord | null;
  activeStop: ProductionStopRecord | null;
  activeRework: ProductionReworkRecord | null;
  events: ProductionEventRecord[];
  qualityRecords: ProductionQualityRecord[];
  source: "SEEDED" | "WORK_ORDER_LIVE" | "IMPORTED_JSON";
}

export interface StationConfigEntry {
  stationCode: ProductionStationCode;
  stepOrder: number;
  nameAr: string;
  shortNameAr: string;
  referenceMinutes: number;
  referenceCapacity: number;
  responsibleTeamAr: string;
  leadWorkerAr: string;
  activeWorkersCount: number;
}

export interface ProductionBoardConfigDto {
  staleThresholdHours: number;
  stations: Record<ProductionStationCode, StationConfigEntry>;
}

export interface DoorTimersEvaluation {
  residenceMs: number;
  activeProcessingMs: number;
  expectedDurationMs: number;
  progressPct: number;
  displayBarPct: number;
  timeBand: "normal" | "warning" | "overrun" | "idle";
  overrunMinutes: number;
  waitDurationMs: number;
  stopDurationMs: number;
  staleDurationMs: number;
}

export interface DoorFlagsEvaluation {
  isLate: boolean;
  lateHours: number;
  lateExplanationAr: string | null;
  isStale: boolean;
  staleHours: number;
  staleExplanationAr: string | null;
  isStopped: boolean;
  isRework: boolean;
  isTimeOverrun: boolean;
  hasProblem: boolean;
  operationalStatusLabelAr: string;
}

export interface EnrichedProductionDoor {
  door: ProductionBoardDoorDto;
  timers: DoorTimersEvaluation;
  flags: DoorFlagsEvaluation;
}

export interface StationMetricsSummary {
  stationCode: ProductionStationCode;
  config: StationConfigEntry;
  presentCount: number;
  runningCount: number;
  stoppedCount: number;
  reworkCount: number;
  overrunCount: number;
  completedSampleCount: number;
  avgCompletedMinutes: number | null;
  variancePct: number | null;
  queuedBeforeCount: number;
  oldestQueueWaitMs: number;
  pressureScore: number;
  pressureLevel: "normal" | "elevated" | "bottleneck";
  bottleneckReasonAr: string | null;
}

export interface QueueMetricsSummary {
  targetStationCode: ProductionStationCode;
  titleAr: string;
  count: number;
  oldestWaitMs: number;
  avgWaitMs: number | null;
  staleCount: number;
  lateCount: number;
  isHighPressure: boolean;
}

export interface ProductionOverviewSummary {
  totalActiveDoors: number;
  runningDoors: number;
  waitingBetweenStations: number;
  waitingQualityCheck: number;
  readyUndelivered: number;
  preproductionDoors: number;
  stoppedDoors: number;
  reworkDoors: number;
  lateDoors: number;
  staleDoors: number;
  overrunDoors: number;
  topBottleneck: StationMetricsSummary | null;
}

export interface ProductionAlertItem {
  alertId: string;
  severity: "critical" | "warning" | "info";
  titleAr: string;
  descriptionAr: string;
  targetDoorCode: string | null;
  targetOrderCode: string | null;
  targetStationCode: ProductionStationCode | "QUALITY_CHECK" | null;
  filterProblemsOnly?: boolean;
}

export interface ProductionBoardFilterState {
  orderCode: string; // "ALL" or specific orderCode
  modelCode: DoorModelCode | "ALL";
  colorCode: DoorColorCode | "ALL";
  problemsOnly: boolean;
  searchQuery: string;
}

export interface ProductionBoardWorkspaceResponse {
  schemaVersion: typeof PRODUCTION_BOARD_SCHEMA_VERSION;
  generatedAt: string;
  role: ProductionBoardRoleKey;
  restrictedExternalRole: boolean;
  config: ProductionBoardConfigDto;
  doors: ProductionBoardDoorDto[];
  availableOrders: Array<{
    orderCode: string;
    customerName: string;
    totalDoors: number;
    readyDoors: number;
    plannedDeliveryAt: string | null;
  }>;
}
