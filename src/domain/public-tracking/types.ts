import type { DoorColorCode, DoorModelCode } from "@/domain/cpq/types";

/**
 * SINDEAN Screen 21 — Public Order Tracking & Customer Delivery Journey
 *
 * Strictly Minimal, Zero-Financial, Zero-Internal-Data Public View Model.
 *
 * Security & Privacy Guarantees:
 * - No financial amounts (totals, prices, VAT, paid, pending, unpaid, invoices, statements).
 * - No internal factory personnel (workers, inspectors, sales reps, managers).
 * - No customer PII (full name, mobile, address, national ID, CR number).
 * - No internal manufacturing telemetry (BOM, material costs, warehouse stock, stop/defect reasons).
 * - No tracking link secrets or internal hashes (tokenHash, rawToken, trackingLinkId).
 */

export const PUBLIC_TRACKING_SCHEMA_VERSION = "1.0.0" as const;

export type PublicTimelineStageCode =
  | "RECEIVED"
  | "REVIEW"
  | "APPROVED"
  | "MANUFACTURING"
  | "READY"
  | "DELIVERED";

export type PublicTimelineStageState =
  | "COMPLETED"
  | "CURRENT"
  | "UPCOMING"
  | "STOPPED"
  | "CANCELLED";

export type PublicOrderLifecycleState =
  | "RECEIVED"
  | "IN_REVIEW"
  | "CORRECTION_REQUIRED"
  | "APPROVED"
  | "IN_PRODUCTION"
  | "READY"
  | "DELIVERED"
  | "REJECTED"
  | "CANCELLED";

export type PublicDoorLocationKey =
  | "DELIVERED"
  | "READY"
  | "AWAITING_QC"
  | "PACKAGING"
  | "FRAMES"
  | "AUTO_LINE"
  | "CUTTING"
  | "CLADDING"
  | "QUEUED_NEXT"
  | "IN_PROCESSING"
  | "AWAITING_START"
  | "UNKNOWN";

export type StationVisibilityPolicy =
  | "SHOW_ALLOWED_STATIONS"
  | "SIMPLIFIED_PRODUCTION";

export type ExpectedDateConfidence = "ESTIMATED" | "CONFIRMED" | "UNAVAILABLE";

export type PublicTrackingAccessState =
  | "VALID"
  | "MISSING_TOKEN"
  | "INVALID_TOKEN"
  | "EXPIRED_TOKEN"
  | "REVOKED_TOKEN"
  | "RATE_LIMITED";

export interface PublicTimelineItemDto {
  stageCode: PublicTimelineStageCode;
  stageName: string;
  descriptionAr: string;
  state: PublicTimelineStageState;
  stateLabelAr: string;
  completedAt: string | null;
}

export interface PublicDoorModelSummaryDto {
  modelCode: DoorModelCode;
  modelDisplayName: string;
  count: number;
  finishPreviewKey: DoorColorCode;
  finishDisplayName: string;
  finishBaseHex: string;
  finishGrainHex: string;
  illustrationType: DoorModelCode;
}

export interface PublicDoorGroupDto {
  groupId: string;
  publicStageName: string;
  publicStageNoteAr: string;
  tone: "emerald" | "bronze" | "sky" | "stone";
  count: number;
  modelSummaries: PublicDoorModelSummaryDto[];
}

export interface PublicTrackingStageTimestamps {
  receivedAt: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  productionStartedAt: string | null;
  readyAt: string | null;
  deliveredAt: string | null;
}

/**
 * Internal-to-server snapshot shape used by the pure engine to compute
 * strictly sanitized public views (never sent directly to the browser).
 */
export interface PublicTrackingUnitInput {
  unitKey: string;
  modelCode: DoorModelCode;
  finishCode: DoorColorCode;
  publicLocationKey: PublicDoorLocationKey;
  qcPassed: boolean;
  delivered: boolean;
}

export interface PublicDoorProgressDto {
  totalDoors: number;
  readyDoors: number;
  deliveredDoors: number;
  inProgressDoors: number;
  readinessPct: number;
  headlineAr: string;
  subLabelAr: string;
}

export interface PublicWhatsAppContactDto {
  available: boolean;
  whatsappUrl: string | null;
  inquiryMessageAr: string;
  unavailableNoticeAr: string | null;
}

/**
 * Exact Public Tracking View Model returned ONLY for a validated token.
 */
export interface PublicTrackingViewDto {
  orderDisplayId: string;
  maskedCustomerName: string;
  overallStage: PublicTimelineStageCode;
  lifecycleState: PublicOrderLifecycleState;
  orderStatusLabel: string;
  orderStatusTone: "emerald" | "bronze" | "sky" | "amber" | "rose" | "stone";
  specialNoticeAr: string | null;
  isNonStandardOutcome: boolean;
  totalDoors: number;
  readyDoors: number;
  deliveredDoors: number;
  inProgressDoors: number;
  readinessPct: number;
  progressHeadlineAr: string;
  progressSubLabelAr: string;
  publicDoorGroups: PublicDoorGroupDto[];
  expectedReadyAt: string | null;
  expectedReadyConfidence: ExpectedDateConfidence;
  expectedDeliveryAt: string | null;
  expectedDeliveryConfidence: ExpectedDateConfidence;
  expectedDateDisclaimerAr: string;
  lastPublicUpdateAt: string | null;
  publicTimeline: PublicTimelineItemDto[];
  factoryDisplayName: string;
  factorySubtitleAr: string;
  factoryWhatsAppAvailable: boolean;
  whatsAppContact: PublicWhatsAppContactDto;
  canSimulateDemoProgress: boolean;
}

export interface PublicTrackingFactoryBannerDto {
  factoryDisplayName: string;
  factorySubtitleAr: string;
  factoryWhatsAppAvailable: boolean;
  supportWhatsAppUrl: string | null;
  newLinkRequestMessageAr: string;
  unavailableWhatsAppNoticeAr: string;
  demoWhatsAppConfigured: boolean;
}

export interface PublicTrackingDemoScenarioOption {
  scenarioKey: string;
  demoToken: string;
  labelAr: string;
  badgeAr: string;
  descriptionAr: string;
  expectedState: PublicTrackingAccessState;
}

export interface PublicTrackingApiResponse {
  ok: boolean;
  schemaVersion: string;
  generatedAt: string;
  state: PublicTrackingAccessState;
  errorTitleAr: string | null;
  errorMessageAr: string | null;
  tracking: PublicTrackingViewDto | null;
  factory: PublicTrackingFactoryBannerDto;
  demoCatalog?: PublicTrackingDemoScenarioOption[];
}
