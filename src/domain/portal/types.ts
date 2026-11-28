import type {
  ArchitraveOption,
  DoorColorCode,
  DoorModelCode,
  FrameOption,
  HingeSide,
  LockType,
  SwingDirection,
} from "@/domain/cpq/types";

export const PORTAL_SCHEMA_VERSION = "1.0.0" as const;

export type PortalRoleKey = "distributor" | "customer";

export type PortalSectionTab =
  | "home"
  | "orders"
  | "finishes"
  | "account";

export type PortalAccountSubTab =
  | "profile"
  | "statement"
  | "payments"
  | "drafts"
  | "templates"
  | "support";

export type PortalOrderStatusKey =
  | "DRAFT"
  | "SUBMITTED"
  | "CORRECTION_REQUIRED"
  | "IN_REVIEW"
  | "AWAITING_APPROVAL"
  | "APPROVED"
  | "IN_PRODUCTION"
  | "QUALITY_CHECK"
  | "READY"
  | "AWAITING_PAYMENT"
  | "ARRANGING_DELIVERY"
  | "DELIVERED"
  | "CANCELLED"
  | "REJECTED";

export type PortalOrderCategoryFilter =
  | "all"
  | "active"
  | "needs_action"
  | "ready"
  | "completed"
  | "cancelled_rejected";

export type PortalDoorProductionState =
  | "NOT_STARTED"
  | "IN_PRODUCTION"
  | "PACKAGING_PENDING_QC"
  | "QUALITY_CHECK"
  | "ON_HOLD"
  | "REWORK"
  | "READY"
  | "DELIVERED";

export type PortalDoorQualityState =
  | "PENDING"
  | "PASSED"
  | "REWORK_REQUIRED";

export interface PortalUserProfileDto {
  userId: string;
  displayName: string;
  roleId: PortalRoleKey;
  roleTitleAr: string;
  linkedCustomerId: string | null;
  linkedDistributorId: string | null;
  accountStatus: "active" | "pending_activation" | "disabled";
  avatarInitials: string;
  preferences: {
    theme: "light" | "dark";
    compactView: boolean;
  };
}

export interface PortalCommercialAccountDto {
  accountId: string;
  accountType: "DISTRIBUTOR" | "CUSTOMER";
  displayName: string;
  city: string;
  mobile: string | null;
  email: string | null;
  billingRelationshipAr: string;
  status: "ACTIVE" | "SUSPENDED";
  canCreateOrders: boolean;
  canRegisterPayments: boolean;
}

export interface PortalPermissionsDto {
  canCreateOrder: boolean;
  canManageDrafts: boolean;
  canManageTemplates: boolean;
  canCheckFinishes: boolean;
  canViewOwnStatement: boolean;
  canRegisterPayment: boolean;
  canSubmitSupportTicket: boolean;
  canConfirmPayments: false; // Strictly NEVER allowed for external roles
  canApproveOrders: false;
  canModifyInventory: false;
  canModifyQuality: false;
  canViewFactoryInternals: false;
}

/**
 * Sanitized external-safe door unit — NEVER includes worker names, station timers, or BOM costs.
 */
export interface PortalDoorUnitDto {
  doorId: string;
  orderId: string;
  modelId: DoorModelCode;
  modelNameAr: string;
  finishId: DoorColorCode;
  finishNameAr: string;
  widthMm: number;
  heightMm: number;
  approvedSpecificationVersion: string;
  productionState: PortalDoorProductionState;
  qualityState: PortalDoorQualityState;
}

export interface PortalOrderTimelineStepDto {
  stepKey:
    | "SUBMITTED"
    | "REVIEWED"
    | "APPROVED"
    | "PRODUCTION_STARTED"
    | "QUALITY_CHECK"
    | "READY"
    | "DELIVERED";
  labelAr: string;
  completed: boolean;
  active: boolean;
  occurredAt: string | null;
  noteAr: string | null;
}

export interface PortalCorrectionItemDto {
  itemId: string;
  lineRef: string;
  titleAr: string;
  detailAr: string;
  severity: "REQUIRED" | "RECOMMENDED";
}

export interface PortalCorrectionDetailsDto {
  isPostApproval: boolean;
  reviewerNoteAr: string;
  requestedAt: string;
  targetScreen: "configurator" | "order_review" | "revision_request";
  targetDraftCode: string | null;
  items: PortalCorrectionItemDto[];
}

export interface PortalOrderProgressDto {
  totalDoors: number;
  readyDoors: number;
  deliveredDoors: number;
  inProductionDoors: number;
  stoppedOrReworkDoors: number;
  notStartedDoors: number;
  readinessPct: number; // Exact percentage (e.g., 58.3) of READY+DELIVERED doors
  readinessLabelAr: string;
  isFullyReady: boolean;
}

export interface PortalOrderDto {
  orderId: string;
  customerId: string;
  customerName: string;
  distributorId: string | null;
  distributorName: string | null;
  billingPartyId: string;
  billingPartyType: "CUSTOMER" | "DISTRIBUTOR";
  billingPartyName: string;
  /** True only when the active portal account is the financially obligated billing party */
  isCurrentAccountBillingParty: boolean;
  /** True when the current account may see financial totals/balance for this order */
  canViewFinancials: boolean;
  projectName: string;
  city: string;
  orderStatus: PortalOrderStatusKey;
  statusLabelAr: string;
  friendlyStatusMessageAr: string;
  specVersion: string;
  revisions: string[];
  createdAt: string;
  expectedReadyAt: string | null;
  expectedDeliveryAt: string | null;
  confirmedDeliveryAt: string | null;
  latestEventAt: string;
  approvedTotalMinor: number | null;
  confirmedPaidMinor: number | null;
  pendingPaidMinor: number | null;
  unpaidBalanceMinor: number | null;
  currentlyDueMinor: number | null;
  paymentStatusLabelAr: string | null;
  paymentTermsAr: string | null;
  deliveryConditionNoticeAr: string | null;
  doorUnits: PortalDoorUnitDto[];
  progress: PortalOrderProgressDto;
  modelsSummaryAr: string[];
  finishesSummaryAr: string[];
  timeline: PortalOrderTimelineStepDto[];
  correctionDetails: PortalCorrectionDetailsDto | null;
  openTicketsCount: number;
  source: string;
}

export interface PortalDraftConfigDto {
  modelCode: DoorModelCode;
  finishCode: DoorColorCode;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  quantity: number;
  lockType: LockType;
  frameOption: FrameOption;
  architraveOption: ArchitraveOption;
  hingeSide: HingeSide;
  swingDirection: SwingDirection;
  notes?: string;
}

export interface PortalOrderDraftDto {
  draftId: string;
  cpqDraftCode: string | null;
  ownerAccountId: string;
  createdByUserId: string;
  title: string;
  projectHint: string | null;
  configuration: PortalDraftConfigDto;
  status: "DRAFT" | "CORRECTION_DRAFT";
  updatedAt: string;
  createdAt: string;
}

export interface PortalTemplateValidationIssueDto {
  code:
    | "FINISH_UNAVAILABLE"
    | "MODEL_ARCHIVED"
    | "INCOMPATIBLE_PAIR"
    | "RULE_VIOLATION"
    | "PRICE_CHANGED";
  severity: "BLOCKER" | "WARNING" | "INFO";
  messageAr: string;
}

export interface PortalTemplateValidationResultDto {
  isValidToUseAsIs: boolean;
  hasBlockers: boolean;
  hasPriceChange: boolean;
  historicalUnitPriceMinor: number | null;
  currentEstimatedUnitPriceMinor: number;
  currentCatalogVersion: string;
  currentRulesVersion: string;
  issues: PortalTemplateValidationIssueDto[];
  suggestedAlternativeFinishes: DoorColorCode[];
}

export interface PortalSavedTemplateDto {
  templateId: string;
  ownerAccountId: string;
  title: string;
  descriptionAr: string | null;
  configurationSnapshot: PortalDraftConfigDto & {
    savedUnitPriceMinor: number | null;
    savedCatalogVersion: string | null;
  };
  historicallyUsedInOrder: boolean;
  validation: PortalTemplateValidationResultDto;
  createdAt: string;
  updatedAt: string;
}

/**
 * STRICTLY SANITIZED external finish availability item.
 * NEVER includes onHand, reserved, available, reorderPoint, threshold, or warehouse location!
 */
export interface PortalFinishAvailabilityDto {
  finishId: DoorColorCode;
  sku: string;
  nameAr: string;
  finishTypeAr: string;
  descriptionAr: string;
  baseHex: string;
  grainHex: string;
  highlightHex: string;
  patternKind:
    | "solid_white"
    | "wood_light_oak"
    | "wood_natural_teak"
    | "solid_charcoal"
    | "wood_dark_walnut";
  published: boolean;
  /** Null if availability data could not be verified — never fabricated */
  externallyAvailable: boolean | null;
  availabilityLabelAr:
    | "متوفر"
    | "غير متوفر حالياً"
    | "تعذر التحقق من توفر اللون في بيانات العرض الحالية.";
  technicalNoteAr: string;
  alternativeFinishIds: DoorColorCode[];
}

export type PortalPaymentMethodKey =
  | "BANK_TRANSFER"
  | "CASH_WITH_REP"
  | "POS_MADA"
  | "CERTIFIED_CHEQUE";

export type PortalPaymentStatusKey =
  | "PENDING_CONFIRMATION"
  | "CONFIRMED"
  | "REJECTED";

export interface PortalReceiptMetadataDto {
  hasFile: boolean;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  previewDataUrl: string | null;
  uploadedAt: string;
  sessionOnlyNoticeAr: string;
}

export interface PortalPaymentRecordDto {
  paymentId: string;
  orderCode: string;
  payerAccountId: string;
  payerName: string;
  amountMinor: number;
  method: PortalPaymentMethodKey;
  methodLabelAr: string;
  reference: string;
  paidAt: string;
  recordedAt: string;
  status: PortalPaymentStatusKey;
  statusLabelAr: string;
  confirmedAt: string | null;
  confirmedBy: string | null;
  confirmationReference: string | null;
  rejectedAt: string | null;
  rejectionReasonAr: string | null;
  receiptMetadata: PortalReceiptMetadataDto | null;
  notesAr: string | null;
  source: string;
}

export interface PortalStatementOrderRowDto {
  orderCode: string;
  projectName: string;
  approvedAt: string;
  approvedTotalMinor: number;
  confirmedPaidMinor: number;
  pendingPaidMinor: number;
  unpaidBalanceMinor: number;
  currentlyDueMinor: number;
  paymentStatusLabelAr: string;
}

export interface PortalAccountStatementDto {
  isAvailableForAccount: boolean;
  unavailableReasonAr: string | null;
  billingAccountId: string;
  billingAccountName: string;
  openingBalanceMinor: number;
  approvedOrdersTotalMinor: number;
  confirmedPaymentsTotalMinor: number;
  unpaidBalanceMinor: number;
  currentlyDueMinor: number;
  pendingPaymentsTotalMinor: number;
  nonZatcaDisclaimerAr: string;
  pendingRuleDisclaimerAr: string;
  orders: PortalStatementOrderRowDto[];
  payments: PortalPaymentRecordDto[];
}

export type PortalSupportCategoryKey =
  | "GENERAL_NOTE"
  | "ORDER_INQUIRY"
  | "MANUFACTURING_COMPLAINT"
  | "SPEC_NOTE"
  | "DELIVERY_ISSUE"
  | "DOCUMENTS_ISSUE"
  | "SUGGESTION"
  | "OTHER";

export type PortalSupportStatusKey =
  | "NEW"
  | "IN_REVIEW"
  | "AWAITING_INFO"
  | "RESOLVED"
  | "CLOSED";

export interface PortalSupportAttachmentDto {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  previewDataUrl: string | null;
  addedAt: string;
}

export interface PortalSupportMessageDto {
  messageId: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorType: "USER" | "FACTORY_SUPPORT";
  message: string;
  isSimulatedStaffReply: boolean;
  createdAt: string;
}

export interface PortalSupportTicketDto {
  ticketId: string;
  orderCode: string;
  ownerAccountId: string;
  submittedByUserId: string;
  submittedByName: string;
  category: PortalSupportCategoryKey;
  categoryLabelAr: string;
  title: string;
  description: string;
  contactPhone: string | null;
  attachments: PortalSupportAttachmentDto[];
  status: PortalSupportStatusKey;
  statusLabelAr: string;
  createdAt: string;
  updatedAt: string;
  messages: PortalSupportMessageDto[];
}

export interface PortalNotificationDto {
  notificationId: string;
  recipientUserId: string;
  ownerAccountId: string;
  eventType: string;
  orderCode: string | null;
  ticketId: string | null;
  paymentId: string | null;
  titleAr: string;
  messageAr: string;
  actionType:
    | "OPEN_CORRECTION"
    | "OPEN_ORDER"
    | "OPEN_PAYMENTS"
    | "OPEN_TICKET"
    | "OPEN_FINISHES";
  actionLabelAr: string;
  actionTarget: string;
  requiresAction: boolean;
  actionCompleted: boolean;
  readAt: string | null;
  isSimulated: boolean;
  createdAt: string;
}

export interface PortalSummaryKpisDto {
  activeOrdersCount: number;
  needsActionCount: number;
  readyOrdersCount: number;
  draftsCount: number;
  templatesCount: number;
  openTicketsCount: number;
  unreadNotificationsCount: number;
  unpaidBalanceMinor: number;
  pendingPaymentsMinor: number;
}

export interface PortalDemoAccountOptionDto {
  userId: string;
  roleId: PortalRoleKey;
  displayName: string;
  accountName: string;
  accountId: string;
  badgeAr: string;
  descriptionAr: string;
}

export interface PortalWorkspaceResponse {
  schemaVersion: string;
  generatedAt: string;
  catalogVersion: string;
  rulesVersion: string;
  portalUser: PortalUserProfileDto;
  linkedAccount: PortalCommercialAccountDto;
  permissions: PortalPermissionsDto;
  summary: PortalSummaryKpisDto;
  orders: PortalOrderDto[];
  drafts: PortalOrderDraftDto[];
  savedTemplates: PortalSavedTemplateDto[];
  finishes: PortalFinishAvailabilityDto[];
  statement: PortalAccountStatementDto;
  payments: PortalPaymentRecordDto[];
  supportTickets: PortalSupportTicketDto[];
  notifications: PortalNotificationDto[];
  demoAccounts: PortalDemoAccountOptionDto[];
  accessBlockedErrorAr?: string | null;
}

export interface PortalExportPayload {
  schemaVersion: string;
  exportedAt: string;
  exportScope: "FULL_ACCOUNT" | "PAYMENTS" | "SUPPORT_TICKETS" | "DRAFTS";
  privacyNoticeAr: string;
  portalUser: {
    userId: string;
    displayName: string;
    roleId: PortalRoleKey;
  };
  linkedAccount: {
    accountId: string;
    accountType: "DISTRIBUTOR" | "CUSTOMER";
    displayName: string;
    city: string;
  };
  visibleOrders?: Array<{
    orderId: string;
    projectName: string;
    orderStatus: PortalOrderStatusKey;
    totalDoors: number;
    readyDoors: number;
    readinessPct: number;
    expectedReadyAt: string | null;
    unpaidBalanceMinor: number | null;
  }>;
  drafts?: PortalOrderDraftDto[];
  savedTemplates?: Array<{
    templateId: string;
    title: string;
    descriptionAr: string | null;
    configurationSnapshot: PortalSavedTemplateDto["configurationSnapshot"];
    createdAt: string;
    updatedAt: string;
  }>;
  paymentSubmissions?: Array<
    Omit<PortalPaymentRecordDto, "receiptMetadata"> & {
      receiptMetadata: {
        hasFile: boolean;
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        imageOmittedFromJsonNoticeAr: string;
      } | null;
    }
  >;
  supportTickets?: Array<
    Omit<PortalSupportTicketDto, "attachments"> & {
      attachments: Array<{
        attachmentId: string;
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        imageOmittedFromJsonNoticeAr: string;
      }>;
    }
  >;
  notifications?: PortalNotificationDto[];
}
