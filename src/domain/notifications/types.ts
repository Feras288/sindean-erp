import type { IamRoleKey } from "@/domain/users/types";

export const NOTIFICATIONS_SCHEMA_VERSION = "1.0.0" as const;

export type NotificationsTabKey = "notifications" | "templates" | "delivery_log";

export type NotificationCategoryKey =
  | "orders"
  | "approvals"
  | "corrections"
  | "revisions"
  | "production"
  | "quality"
  | "inventory"
  | "payments"
  | "delivery"
  | "system";

export type NotificationSeverityKey = "normal" | "important" | "urgent";

export type NotificationActionStateKey =
  | "OPEN"
  | "COMPLETED"
  | "EXPIRED"
  | "UNAVAILABLE_ENTITY";

export type CoreWhatsAppEventType =
  | "order.submitted"
  | "order.correction_requested"
  | "order.approved"
  | "order.rejected"
  | "order.ready"
  | "order.delivered"
  | "revision.updated";

export type RevisionSubEventType =
  | "revision.submitted"
  | "revision.awaiting_approval"
  | "revision.approved"
  | "revision.rejected";

export type InternalWorkflowEventType =
  | "order.awaiting_approval"
  | "production.delayed"
  | "production.stopped"
  | "production.rework"
  | "quality.pending_inspection"
  | "payment.pending_confirmation"
  | "payment.rejected"
  | "payment.ready_unpaid"
  | "inventory.low_stock"
  | "system.admin_alert";

export type CommsEventType =
  | CoreWhatsAppEventType
  | RevisionSubEventType
  | InternalWorkflowEventType;

export type TemplateStatusKey = "DRAFT" | "ACTIVE_SIMULATION" | "ARCHIVED";

export type TemplateValidationStatusKey = "VALID" | "NEEDS_REVIEW" | "INVALID";

export type RecipientTypeKey =
  | "CUSTOMER"
  | "DISTRIBUTOR"
  | "SALES_REP"
  | "COORDINATOR"
  | "INTERNAL_STAFF";

export type MessageAttemptStatusKey = "MOCK_SENT" | "FAILED" | "SENT_EXAMPLE";

export type MessageAttemptModeKey = "SIMULATION" | "HISTORICAL_EXAMPLE";

export type MessageChannelKey =
  | "WHATSAPP_SIMULATION"
  | "WHATSAPP_HISTORICAL_EXAMPLE";

export type DuplicatePolicyKey =
  | "BLOCK_EXACT"
  | "WARN_AND_CONFIRM"
  | "ALLOW_RETRY_ONLY";

export type TrackingLinkModeKey =
  | "NONE"
  | "SIMULATED_ONLY"
  | "AUTHORIZED_TEST_LINK";

export type SimulationFailureScenarioKey =
  | "NONE"
  | "NO_RECIPIENT_PHONE"
  | "MISSING_REQUIRED_VARIABLE"
  | "INVALID_TEMPLATE"
  | "INACTIVE_TEMPLATE"
  | "SIMULATED_PROVIDER_FAILURE";

export type CommsAuditActionType =
  | "TEMPLATE_CREATED"
  | "TEMPLATE_DRAFT_SAVED"
  | "TEMPLATE_RESTORED_ACTIVE"
  | "TEMPLATE_VERSION_ACTIVATED"
  | "TEMPLATE_ARCHIVED"
  | "TEMPLATE_TESTED"
  | "SIMULATION_ATTEMPT_RECORDED"
  | "SIMULATION_ATTEMPT_FAILED"
  | "ATTEMPT_RETRIED"
  | "POLICY_UPDATED"
  | "NOTIFICATION_MARKED_READ"
  | "NOTIFICATION_MARKED_UNREAD"
  | "NOTIFICATIONS_BULK_READ"
  | "DEMO_EVENT_TRIGGERED"
  | "DATA_IMPORTED"
  | "DEMO_RESET";

export interface ActingPersonaOption {
  userId: string;
  roleId: IamRoleKey;
  fullName: string;
  roleNameAr: string;
  scopeBadgeAr: string;
  linkedDistributorId?: string | null;
  linkedCustomerId?: string | null;
  salesScopeId?: string | null;
  stationScopeCode?: string | null;
}

export interface CommsWorkspacePermissions {
  canViewOwnNotifications: boolean;
  canManageTemplates: boolean;
  canEditPolicies: boolean;
  canSimulateSend: boolean;
  canViewDeliveryLog: boolean;
  canViewAllDeliveryAttempts: boolean;
  canViewAuditLog: boolean;
  canExportImport: boolean;
  canUseDemoTools: boolean;
  scopeNoticeAr: string;
}

export interface TemplateVariableDefinition {
  variableKey: string; // e.g. "{رقم_الطلب}"
  tokenName: string; // e.g. "رقم_الطلب"
  labelAr: string;
  descriptionAr: string;
  dataType: "text" | "number" | "currency" | "date" | "link" | "code";
  exampleValue: string;
  supportedEvents: CommsEventType[];
  requiredForEvents: CommsEventType[];
  sensitiveForExternal?: boolean;
  category: "core" | "correction_revision" | "finance_delivery";
}

export interface CommsEventRegistryEntry {
  eventType: CommsEventType;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
  entityType:
    | "ORDER"
    | "DOOR"
    | "REVISION"
    | "PAYMENT"
    | "QUALITY"
    | "INVENTORY"
    | "SYSTEM";
  triggerTransitionAr: string;
  isCoreWhatsAppEvent: boolean;
  candidateRecipientsAr: string[];
  defaultRecipientType: RecipientTypeKey;
  defaultInternalRoles: IamRoleKey[];
  isSensitive: boolean;
  category: NotificationCategoryKey;
}

export interface SampleOrderContextDto {
  orderCode: string;
  customerName: string;
  customerPartyId: string;
  distributorName: string | null;
  distributorPartyId: string | null;
  salesRepName: string;
  salesRepId: string;
  orderStatus: string;
  orderStatusLabelAr: string;
  totalDoors: number;
  readyDoors: number;
  allDoorsReady: boolean;
  allQcPassed: boolean;
  grandTotalHalala: number;
  confirmedPaidHalala: number;
  pendingPaidHalala: number;
  unpaidBalanceHalala: number;
  hasDocumentedDeliveryEvent: boolean;
  deliveredAt: string | null;
  readyCompletedAt: string | null;
  trackingLinkAvailable: boolean;
  trackingPreviewToken: string | null;
  correctionReasonAr: string | null;
  commercialRejectionReasonExternalAr: string | null;
  commercialRejectionReasonInternalAr: string | null;
  revisionCode: string | null;
  revisionStatus: "NONE" | "DRAFT" | "AWAITING_APPROVAL" | "APPROVED" | "REJECTED";
  revisionStatusLabelAr: string | null;
  revisionSummaryAr: string | null;
  nextAvailableRevisionCode: string | null;
  recipientMaskedContact: string | null;
  hasRecipientPhone: boolean;
  recipientContactLabelAr: string;
  scenarioHintAr: string;
  isCanonicalReference?: boolean;
}

export interface CommsBusinessEventDto {
  eventId: string;
  eventType: CommsEventType;
  subEventType: RevisionSubEventType | null;
  entityType: string;
  entityId: string;
  orderCode: string | null;
  doorCode: string | null;
  revisionCode: string | null;
  actorId: string;
  actorName: string;
  actorRole: IamRoleKey;
  payload: Record<string, unknown>;
  status: "RECORDED" | "SIMULATED" | "ARCHIVED";
  isSimulated: boolean;
  occurredAt: string;
}

export interface CommsUserNotificationDto {
  notificationId: string;
  eventId: string;
  eventType: CommsEventType;
  recipientUserId: string;
  recipientRole: IamRoleKey;
  linkedDistributorId: string | null;
  linkedCustomerId: string | null;
  salesScopeId: string | null;
  stationScopeCode: string | null;
  category: NotificationCategoryKey;
  severity: NotificationSeverityKey;
  titleAr: string;
  messageAr: string;
  orderCode: string | null;
  doorCode: string | null;
  revisionCode: string | null;
  sourceLabelAr: string;
  actionType: string;
  actionLabelAr: string;
  actionTarget: string;
  requiresAction: boolean;
  actionState: NotificationActionStateKey;
  isSimulated: boolean;
  readAt: string | null;
  createdAt: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface TemplateValidationIssue {
  severity: "error" | "warning";
  code: string;
  messageAr: string;
  token?: string;
  lineNumber?: number;
}

export interface TemplateValidationResult {
  status: TemplateValidationStatusKey;
  isValidForActivation: boolean;
  detectedVariables: string[];
  unknownVariables: string[];
  incompatibleVariables: string[];
  missingRequiredVariables: string[];
  issues: TemplateValidationIssue[];
}

export interface CommsTemplateVersionDto {
  versionId: string;
  templateId: string;
  versionNumber: number;
  body: string;
  variables: string[];
  validationStatus: TemplateValidationStatusKey;
  validationSummary: TemplateValidationResult;
  createdBy: string;
  createdByRole: IamRoleKey;
  changeNoteAr: string | null;
  createdAt: string;
  activatedAt: string | null;
  isActive: boolean;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface CommsWhatsappTemplateDto {
  templateId: string;
  templateCode: string;
  nameAr: string;
  eventType: CommsEventType;
  revisionSubEvent: RevisionSubEventType | null;
  descriptionAr: string;
  language: "ar" | "en";
  recipientType: RecipientTypeKey;
  internalHeaderAr: string | null;
  status: TemplateStatusKey;
  activeVersionId: string | null;
  activeVersionNumber: number;
  activeBody: string | null;
  draftBody: string;
  draftUpdatedAt: string;
  draftUpdatedBy: string;
  isDirtyDraft: boolean;
  validation: TemplateValidationResult;
  versions: CommsTemplateVersionDto[];
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  createdAt: string;
  updatedAt: string;
}

export interface CommsMessageAttemptDto {
  attemptId: string;
  idempotencyLogicalKey: string;
  eventId: string;
  eventType: CommsEventType;
  templateId: string;
  templateCode: string;
  templateNameAr: string;
  templateVersionId: string;
  recipientRef: string;
  recipientNameAr: string;
  recipientMaskedContact: string;
  recipientType: RecipientTypeKey;
  linkedDistributorId: string | null;
  linkedCustomerId: string | null;
  orderCode: string;
  renderedMessage: string;
  channel: MessageChannelKey;
  mode: MessageAttemptModeKey;
  status: MessageAttemptStatusKey;
  failureReasonCode: string | null;
  failureReasonAr: string | null;
  resultSourceAr: string;
  initiatedById: string;
  initiatedByName: string;
  initiatedByRole: IamRoleKey;
  previousAttemptId: string | null;
  retryReasonAr: string | null;
  isHistoricalExample: boolean;
  attemptedAt: string;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
}

export interface CommsNotificationPolicyDto {
  eventType: CommsEventType;
  internalEnabled: boolean;
  internalTargetRoles: IamRoleKey[];
  whatsappEnabled: boolean;
  whatsappTemplateId: string | null;
  defaultRecipientType: RecipientTypeKey;
  requireHumanReview: boolean;
  isSensitive: boolean;
  duplicatePolicy: DuplicatePolicyKey;
  updatedBy: string;
  updatedAt: string;
}

export interface CommsAuditEventDto {
  auditId: string;
  action: CommsAuditActionType;
  actionLabelAr: string;
  entityType: string;
  entityId: string;
  templateCode: string | null;
  versionId: string | null;
  orderCode: string | null;
  actorId: string;
  actorName: string;
  actorRole: IamRoleKey;
  previousValueAr: string | null;
  nextValueAr: string | null;
  details: Record<string, unknown> | null;
  occurredAt: string;
}

export interface ResolvedPreviewResult {
  renderedText: string;
  segments: Array<{
    text: string;
    kind: "plain" | "resolved" | "missing" | "unknown" | "tracking_demo";
    token?: string;
  }>;
  missingValues: Array<{ token: string; reasonAr: string }>;
  unknownVariables: string[];
  incompatibleVariables: string[];
  unsafeFindings: string[];
  trackingLinkState: "NOT_USED" | "UNAVAILABLE_DEMO" | "SIMULATED_LOCAL" | "AUTHORIZED_TEST";
  eligibility: OrderEventEligibilityResult;
  testStatus: "SUCCESS" | "WARNING" | "FAILED_VARIABLE" | "FAILED_MISSING_DATA" | "FAILED_ELIGIBILITY";
  canSimulateSuccess: boolean;
  summaryMessageAr: string;
}

export interface OrderEventEligibilityResult {
  eligible: boolean;
  severity: "ok" | "warning" | "blocker";
  blockerCode: string | null;
  messageAr: string;
  paymentHoldNoteAr?: string | null;
}

export interface NotificationsWorkspaceKpis {
  totalNotifications: number;
  unreadNotifications: number;
  actionRequiredNotifications: number;
  urgentNotifications: number;
  totalTemplates: number;
  activeSimulationTemplates: number;
  draftTemplates: number;
  invalidTemplates: number;
  totalAttempts: number;
  mockSentAttempts: number;
  failedAttempts: number;
  historicalExampleAttempts: number;
}

export interface NotificationsWorkspaceResponse {
  schemaVersion: string;
  generatedAt: string;
  channelModeBannerAr: string;
  channelModeBadgeAr: string;
  actingUser: ActingPersonaOption;
  availablePersonas: ActingPersonaOption[];
  permissions: CommsWorkspacePermissions;
  kpis: NotificationsWorkspaceKpis;
  notifications: CommsUserNotificationDto[];
  templates: CommsWhatsappTemplateDto[];
  policies: CommsNotificationPolicyDto[];
  deliveryAttempts: CommsMessageAttemptDto[];
  businessEvents: CommsBusinessEventDto[];
  auditEvents: CommsAuditEventDto[];
  sampleOrders: SampleOrderContextDto[];
}

export interface CommunicationsExportBundle {
  schemaVersion: string;
  exportedAt: string;
  exportScope: "FULL" | "TEMPLATES_ONLY" | "USER_NOTIFICATIONS" | "FILTERED_ATTEMPTS";
  simulationModeNoticeAr: string;
  containsApiSecrets: false;
  contactsMasked: true;
  businessEvents: CommsBusinessEventDto[];
  notifications: CommsUserNotificationDto[];
  templates: Array<{
    templateId: string;
    templateCode: string;
    nameAr: string;
    eventType: CommsEventType;
    revisionSubEvent: RevisionSubEventType | null;
    descriptionAr: string;
    language: "ar" | "en";
    recipientType: RecipientTypeKey;
    internalHeaderAr: string | null;
    status: TemplateStatusKey;
    activeVersionId: string | null;
    draftBody: string;
  }>;
  templateVersions: CommsTemplateVersionDto[];
  variables: TemplateVariableDefinition[];
  deliveryAttempts: CommsMessageAttemptDto[];
  notificationPolicies: CommsNotificationPolicyDto[];
  auditEvents: CommsAuditEventDto[];
}
