export const DELIVERY_SCHEMA_VERSION = "1.0.0" as const;

export type DeliveryRoleKey =
  | "delivery_coordinator"
  | "factory_manager"
  | "warehouse_officer"
  | "driver"
  | "finance_officer"
  | "distributor"
  | "customer";

export type DeliveryTabKey =
  | "eligibility"
  | "dispatch"
  | "handover"
  | "history";

export type DeliveryPermitStatus =
  | "PERMIT_ISSUED"
  | "LOADING"
  | "DISPATCHED"
  | "DELIVERED"
  | "EXCEPTION_HOLD"
  | "CANCELLED";

export type DeliveryGateState =
  | "ELIGIBLE_NO_PERMIT"
  | "PERMIT_ACTIVE"
  | "DELIVERED"
  | "BLOCKED_PAYMENT"
  | "BLOCKED_NOT_READY"
  | "BLOCKED_BOTH"
  | "BLOCKED_HOLD";

export type DeliveryExceptionReasonCode =
  | "SITE_NOT_READY"
  | "RECIPIENT_ABSENT"
  | "TRANSIT_DAMAGE"
  | "ACCESS_RESTRICTED"
  | "WRONG_ADDRESS"
  | "OTHER";

export interface DeliveryFleetDriverDto {
  driverId: string;
  fullName: string;
  mobile: string;
  vehiclePlate: string;
  vehicleModelAr: string;
  capacityDoors: number;
  regionAr: string;
  isActive: boolean;
}

export interface DeliveryPodPhotoMetadata {
  hasFile: boolean;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  dataUrl: string | null;
  capturedAt: string | null;
}

export interface DeliveryPermitDto {
  permitCode: string;
  orderCode: string;
  customerName: string;
  distributorName: string | null;
  billingPartyName: string;
  city: string;
  siteAddress: string;
  recipientContactName: string;
  recipientMobile: string | null;
  status: DeliveryPermitStatus;
  totalDoors: number;
  doorCodes: string[];
  scannedDoorCodes: string[];
  approvedTotalHalala: number;
  confirmedPaidHalalaSnapshot: number;
  unpaidBalanceHalalaSnapshot: number;
  issuedBy: string;
  issuedByRole: string;
  issuedAt: string;
  shipmentCode: string | null;
  driverId: string | null;
  driverName: string | null;
  vehiclePlate: string | null;
  scheduledDispatchAt: string | null;
  dispatchedBy: string | null;
  dispatchedAt: string | null;
  etaAt: string | null;
  deliveredAt: string | null;
  handoverRecipientName: string | null;
  handoverRecipientIdLast4: string | null;
  handoverRecipientMobile: string | null;
  handoverSignatureName: string | null;
  handoverConditionOk: boolean;
  handoverNotesAr: string | null;
  podPhotoMetadata: DeliveryPodPhotoMetadata | null;
  warrantyActivatedAt: string | null;
  exceptionReasonCode: DeliveryExceptionReasonCode | null;
  exceptionNotesAr: string | null;
  exceptionReportedAt: string | null;
  qrSvg?: string | null;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface DeliveryOrderGateCandidateDto {
  orderCode: string;
  customerName: string;
  distributorName: string | null;
  billingPartyName: string;
  city: string;
  siteAddress: string;
  recipientMobile: string | null;
  orderStatus: string;
  totalDoors: number;
  readyDoors: number;
  deliveredDoorsCount: number;
  allDoorsReady: boolean;
  allQcPassed: boolean;
  hasOperationalHold: boolean;
  operationalHoldReasonAr: string | null;
  doorCodes: string[];
  approvedTotalMinor: number;
  netConfirmedPaidMinor: number;
  pendingPaymentsMinor: number;
  unpaidBalanceMinor: number;
  requireFullPaymentBeforeDelivery: boolean;
  readyCompletedAt: string | null;
}

export interface DeliveryAuditEventDto {
  eventId: string;
  eventType: string;
  permitCode: string | null;
  orderCode: string;
  doorCode: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  previousState: string | null;
  nextState: string | null;
  reasonAr: string;
  detailsJson: Record<string, unknown> | null;
  occurredAt: string;
}

export interface ComputedDeliveryOrderGate {
  candidate: DeliveryOrderGateCandidateDto;
  permit: DeliveryPermitDto | null;
  gateState: DeliveryGateState;
  gateLabelAr: string;
  canIssuePermitNow: boolean;
  blockingReasonsAr: string[];
  doorsGatePassed: boolean;
  qcGatePassed: boolean;
  paymentGatePassed: boolean;
  holdGatePassed: boolean;
  readinessPct: number;
}

export interface ComputedDeliveryKpis {
  eligibleAwaitingPermitCount: number;
  blockedPaymentHoldCount: number;
  blockedPaymentHoldBalanceMinor: number;
  loadingAndReadyDispatchCount: number;
  inTransitCount: number;
  inTransitDoorsCount: number;
  deliveredCount: number;
  deliveredDoorsCount: number;
  exceptionHoldCount: number;
}

export interface DeliveryWorkspaceResponse {
  schemaVersion: string;
  generatedAt: string;
  role: DeliveryRoleKey;
  actorName: string;
  actorTitleAr: string;
  scopedDriverId: string | null;
  scopedDriverName: string | null;
  restrictedExternalRole: boolean;
  restrictedMessageAr: string | null;
  drivers: DeliveryFleetDriverDto[];
  candidates: DeliveryOrderGateCandidateDto[];
  permits: DeliveryPermitDto[];
  auditEvents: DeliveryAuditEventDto[];
}
