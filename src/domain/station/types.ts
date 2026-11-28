import type {
  ProductionBoardConfigDto,
  ProductionBoardDoorDto,
  ProductionOperationRecord,
  ProductionReworkRecord,
  ProductionStationCode,
  ProductionStopRecord,
} from "@/domain/production-board/types";

export const STATION_SCHEMA_VERSION = "1.0.0" as const;

export type StationTerminalRoleKey =
  | "station_worker"
  | "production_manager"
  | "factory_manager"
  | "distributor"
  | "customer";

export type StationWorkstationState =
  | "WAITING_SCAN"
  | "VERIFYING"
  | "DOOR_READY"
  | "REWORK_READY"
  | "ACTIVE_WORK"
  | "STOPPED"
  | "SUCCESS"
  | "REJECTED"
  | "OFFLINE";

export type StationStopReasonCode =
  | "MACHINE_FAULT"
  | "MATERIAL_SHORTAGE"
  | "DIMENSION_MISMATCH"
  | "DOOR_DEFECT"
  | "TECH_DECISION"
  | "OTHER";

export type StationScanInputMethod = "keyboard_wedge" | "camera_qr" | "manual" | "queue_select" | "demo";

export type StationEventType =
  | "OPERATION_STARTED"
  | "OPERATION_STOPPED"
  | "OPERATION_RESUMED"
  | "OPERATION_COMPLETED"
  | "REWORK_STARTED"
  | "REWORK_COMPLETED"
  | "SCAN_REJECTED_WRONG_STATION"
  | "SCAN_REJECTED_UNKNOWN"
  | "SCAN_REJECTED_ORDER_QR"
  | "SCAN_REJECTED_NOT_ELIGIBLE"
  | "STOP_ESCALATED";

export interface StationProfileConfig {
  stationId: string;
  stationCode: ProductionStationCode;
  stationOrder: number;
  stationNameAr: string;
  stationFullTitleAr: string;
  operatorId: string;
  operatorName: string;
  operatorTitleAr: string;
  defaultReferenceMinutes: number;
  expectedDurationMs: number;
  /** Device-level concurrency cap (configurable — NOT a factory-wide limit) */
  maxConcurrentOperations: number;
}

export interface StationStopReasonOption {
  code: StationStopReasonCode;
  labelAr: string;
  shortDescAr: string;
  requiresNote: boolean;
  /** If true, a station_worker cannot unilaterally clear without supervisor/warehouse resolution */
  requiresManagerApproval: boolean;
  approvalOwnerAr: string;
  resolutionPresetsAr: string[];
}

export interface StationEventLogDto {
  eventId: string;
  eventType: StationEventType;
  eventLabelAr: string;
  doorCode: string | null;
  orderCode: string | null;
  stationCode: ProductionStationCode;
  operatorId: string;
  operatorName: string;
  timestamp: string;
  relatedOperationId: string | null;
  rawScanPayload: string | null;
  details: Record<string, unknown> | null;
}

export interface StationActiveTimerSnapshot {
  activeMs: number;
  formattedActive: string;
  expectedMs: number;
  expectedMinutes: number;
  progressPct: number;
  barWidthPct: number;
  timeBand: "normal" | "warning" | "overrun";
  overrunMs: number;
  overrunMinutes: number;
  stopDurationMs: number;
  formattedStopDuration: string;
  comparisonSentenceAr: string;
}

export type ParsedScanResult =
  | {
      kind: "DOOR";
      doorCode: string;
      rawPayload: string;
      format: "DIRECT" | "QR_DOOR";
    }
  | {
      kind: "ORDER_QR";
      orderCode: string;
      rawPayload: string;
    }
  | {
      kind: "EMPTY";
    }
  | {
      kind: "INVALID";
      rawPayload: string;
      reasonAr: string;
    };

export type ScanEligibilityResult =
  | {
      outcome: "ELIGIBLE_NEW";
      door: ProductionBoardDoorDto;
      isRework: boolean;
      expectedDurationMs: number;
    }
  | {
      outcome: "ELIGIBLE_RESUME_ACTIVE";
      door: ProductionBoardDoorDto;
      isStopped: boolean;
    }
  | {
      outcome: "REJECTED_WRONG_STATION";
      door: ProductionBoardDoorDto;
      headlineAr: string;
      locationLabelAr: string;
      detailAr: string;
      correctStationLabelAr: string;
    }
  | {
      outcome: "REJECTED_REWORK_OTHER_STATION";
      door: ProductionBoardDoorDto;
      headlineAr: string;
      correctStationLabelAr: string;
      detailAr: string;
    }
  | {
      outcome: "REJECTED_READY";
      door: ProductionBoardDoorDto;
      headlineAr: string;
      detailAr: string;
    }
  | {
      outcome: "REJECTED_DELIVERED";
      door: ProductionBoardDoorDto;
      headlineAr: string;
      detailAr: string;
    }
  | {
      outcome: "REJECTED_ACTIVE_CONFLICT";
      activeDoor: ProductionBoardDoorDto;
      scannedDoor: ProductionBoardDoorDto;
      headlineAr: string;
      detailAr: string;
    }
  | {
      outcome: "REJECTED_UNKNOWN";
      doorCode: string;
      headlineAr: string;
      detailAr: string;
    }
  | {
      outcome: "REJECTED_ORDER_QR";
      orderCode: string;
      headlineAr: string;
      detailAr: string;
    }
  | {
      outcome: "REJECTED_INVALID";
      rawPayload: string;
      headlineAr: string;
      detailAr: string;
    };

export interface StationWorkspaceStats {
  queueCount: number;
  reworkQueueCount: number;
  activeCount: number;
  stoppedCount: number;
  completedCount: number;
}

export interface StationIamAuthorizedOperator {
  userId: string;
  fullName: string;
  assignedStationCode: string | null;
  status: string;
}

export interface StationWorkspaceResponse {
  schemaVersion: typeof STATION_SCHEMA_VERSION;
  generatedAt: string;
  role: StationTerminalRoleKey;
  restrictedExternalRole: boolean;
  station: StationProfileConfig;
  boardConfig: ProductionBoardConfigDto;
  incomingQueue: ProductionBoardDoorDto[];
  stationDoors: ProductionBoardDoorDto[];
  allDoors: ProductionBoardDoorDto[];
  recentEvents: StationEventLogDto[];
  stats: StationWorkspaceStats;
  authorizedOperators?: StationIamAuthorizedOperator[];
}

export interface StationExportPayload {
  schemaVersion: typeof STATION_SCHEMA_VERSION;
  stationId: string;
  stationCode: ProductionStationCode;
  operatorId: string;
  operatorName: string;
  exportedAt: string;
  doorUnits: ProductionBoardDoorDto[];
  operations: ProductionOperationRecord[];
  events: StationEventLogDto[];
  stops: ProductionStopRecord[];
  reworkRecords: ProductionReworkRecord[];
}
