import type { CatalogStation5Code } from "@/domain/catalog-studio/types";

export const IAM_USERS_SCHEMA_VERSION = "1.0.0" as const;

export type IamRoleKey =
  | "factory_manager"
  | "production_manager"
  | "coordinator"
  | "sales_rep"
  | "station_worker"
  | "finance_officer"
  | "warehouse_officer"
  | "quality_inspector"
  | "distributor"
  | "customer";

export type IamAccountType = "INTERNAL" | "EXTERNAL";

export type IamUserStatus = "pending_activation" | "active" | "disabled";

export type IamSessionStatus = "active" | "expired" | "revoked";

export type IamBindingType = "STATION" | "CUSTOMER" | "DISTRIBUTOR" | "SALES_SCOPE";

export type IamWorkspaceTabKey = "users" | "matrix" | "audit_sessions";

export type IamPermissionCategory =
  | "orders"
  | "approvals"
  | "production"
  | "quality"
  | "inventory"
  | "finance"
  | "catalog_rules"
  | "iam_security";

export type IamPermissionLevel = "ALLOW_ALL" | "ALLOW_SCOPED" | "DENY";

export type IamPermissionSensitivity = "NORMAL" | "HIGH" | "CRITICAL";

export type IamPermissionId =
  | "dashboard.view"
  | "orders.create"
  | "orders.view_all"
  | "orders.view_scoped"
  | "orders.review"
  | "orders.submit_for_approval"
  | "orders.approve"
  | "orders.reject"
  | "revisions.create"
  | "revisions.approve"
  | "production.view"
  | "station.operate"
  | "quality.inspect"
  | "quality.approve_rework"
  | "inventory.view"
  | "inventory.receive"
  | "inventory.execute_issue"
  | "inventory.adjust_stocktake"
  | "payments.record"
  | "payments.confirm"
  | "payments.reject"
  | "statements.view"
  | "catalog.edit"
  | "catalog.publish"
  | "rules.edit"
  | "rules.publish"
  | "users.view"
  | "users.manage"
  | "users.reset_password"
  | "users.disable"
  | "users.revoke_sessions"
  | "data.export_sensitive";

export type IamAuditActionType =
  | "USER_CREATED"
  | "NAME_UPDATED"
  | "MOBILE_UPDATED"
  | "USER_UPDATED"
  | "ROLE_CHANGED"
  | "STATION_ASSIGNED"
  | "STATION_CHANGED"
  | "CUSTOMER_BOUND"
  | "DISTRIBUTOR_BOUND"
  | "PASSWORD_RESET"
  | "ACTIVATION_COMPLETED"
  | "USER_DISABLED"
  | "USER_REACTIVATED"
  | "SESSION_REVOKED"
  | "ALL_SESSIONS_REVOKED"
  | "ACTION_DENIED"
  | "DATA_IMPORTED"
  | "DEMO_RESET";

export type DisableReasonCode =
  | "EMPLOYMENT_ENDED"
  | "ROLE_TRANSFER"
  | "INACTIVE_ACCOUNT"
  | "SECURITY_SUSPICION"
  | "ADMIN_DECISION"
  | "OTHER";

export interface IamPermissionDefinition {
  permissionId: IamPermissionId;
  category: IamPermissionCategory;
  nameAr: string;
  shortNameAr: string;
  descriptionAr: string;
  scopeType: "GLOBAL" | "SCOPED" | "HYBRID";
  sensitivity: IamPermissionSensitivity;
  sodPairHintAr?: string;
}

export interface IamRolePermissionRule {
  level: IamPermissionLevel;
  scopeLabelAr: string;
  rationaleAr: string;
}

export interface IamRoleDefinition {
  roleId: IamRoleKey;
  nameAr: string;
  shortNameAr: string;
  accountType: IamAccountType;
  descriptionAr: string;
  scopePolicyAr: string;
  requiresStation: boolean;
  requiresDistributor: boolean;
  requiresCustomer: boolean;
  isAdminRole: boolean;
  badgeClass: string;
  darkBadgeClass: string;
  defaultActorName: string;
  defaultActorId: string;
  permissions: Partial<Record<IamPermissionId, IamRolePermissionRule>>;
}

export interface IamFactoryStationRef {
  stationId: string;
  stationCode: CatalogStation5Code;
  stationNameAr: string;
  sequence: number;
  expectedDurationMinutes: number;
  activeStatus: "ACTIVE" | "INACTIVE";
  teamNameAr: string;
  assignedWorkersCount: number;
}

export interface IamCommercialAccountRef {
  accountId: string;
  accountType: "CUSTOMER" | "DISTRIBUTOR";
  displayName: string;
  city: string;
  status: "ACTIVE" | "SUSPENDED";
  billingResponsibilityAr: string;
  linkedUsersCount: number;
  isCanonicalReference?: boolean;
}

export interface IamUserSessionDto {
  sessionId: string;
  userId: string;
  userName: string;
  userRole: IamRoleKey;
  deviceLabelAr: string;
  clientSummaryAr: string;
  ipHint: string | null;
  isSimulated: boolean;
  status: IamSessionStatus;
  createdAt: string;
  lastActivityAt: string;
  revokedAt: string | null;
  revokedBy: string | null;
  revocationReasonAr: string | null;
}

export interface IamUserBindingDto {
  bindingId: string;
  userId: string;
  bindingType: IamBindingType;
  entityId: string;
  entityCode: string;
  entityNameAr: string;
  activeFrom: string;
  activeUntil: string | null;
  isCurrent: boolean;
  assignedBy: string;
  changeReasonAr: string | null;
}

export interface IamPasswordResetEventDto {
  resetId: string;
  userId: string;
  requestedById: string;
  requestedByName: string;
  requestedByRole: IamRoleKey;
  status: "pending_change" | "completed" | "superseded";
  reasonAr: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface IamUserDto {
  userId: string;
  fullName: string;
  mobile: string;
  normalizedMobile: string;
  maskedMobile: string;
  email: string | null;
  roleId: IamRoleKey;
  roleNameAr: string;
  accountType: IamAccountType;
  status: IamUserStatus;
  mustChangePassword: boolean;
  hasTempPasswordIssued: boolean;
  tempPasswordIssuedAt: string | null;
  assignedStationId: string | null;
  assignedStationCode: CatalogStation5Code | null;
  assignedStationNameAr: string | null;
  linkedCustomerId: string | null;
  linkedCustomerNameAr: string | null;
  linkedDistributorId: string | null;
  linkedDistributorNameAr: string | null;
  salesScopeId: string | null;
  scopeSummaryAr: string;
  notesAr: string | null;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
  lastRoleChangeAt: string | null;
  lastPasswordResetAt: string | null;
  activatedAt: string | null;
  createdBy: string;
  disabledAt: string | null;
  disabledBy: string | null;
  disabledReasonCode: string | null;
  disabledReasonAr: string | null;
  activeSessionsCount: number;
  totalSessionsCount: number;
  isProtectedLastAdmin: boolean;
  source: "SEEDED" | "LIVE" | "IMPORTED_JSON";
  sessions: IamUserSessionDto[];
  bindings: IamUserBindingDto[];
  passwordResets: IamPasswordResetEventDto[];
}

export interface IamAuditEventDto {
  eventId: string;
  targetUserId: string;
  targetUserName: string;
  targetUserRole: IamRoleKey;
  action: IamAuditActionType;
  actionLabelAr: string;
  actorId: string;
  actorName: string;
  actorRole: IamRoleKey;
  occurredAt: string;
  previousValueAr: string | null;
  nextValueAr: string | null;
  reasonAr: string | null;
  sessionRef: string | null;
  details: Record<string, unknown> | null;
}

export interface IamOverviewKpis {
  totalUsers: number;
  activeUsers: number;
  disabledUsers: number;
  pendingActivationUsers: number;
  stationWorkersAssigned: number;
  canonicalStationsCount: number;
  externalAccountsUsers: number;
  distributorsUsers: number;
  customersUsers: number;
  usersWithActiveSessions: number;
  totalActiveSessions: number;
  activeAdminsCount: number;
}

export interface IamRoleChangeImpact {
  fromRoleId: IamRoleKey;
  toRoleId: IamRoleKey;
  fromRoleNameAr: string;
  toRoleNameAr: string;
  addedPermissions: Array<{ permissionId: IamPermissionId; nameAr: string; scopeLabelAr: string }>;
  removedPermissions: Array<{ permissionId: IamPermissionId; nameAr: string; scopeLabelAr: string }>;
  scopeChangedPermissions: Array<{
    permissionId: IamPermissionId;
    nameAr: string;
    fromScopeAr: string;
    toScopeAr: string;
  }>;
  bindingWarningsAr: string[];
  blockedByLastAdmin: boolean;
  blockedReasonAr: string | null;
}

export interface IamAccessCheckResource {
  stationCode?: CatalogStation5Code;
  distributorId?: string;
  customerId?: string;
  salesRepUserId?: string;
  recordedByUserId?: string;
}

export interface IamAccessCheckResult {
  allowed: boolean;
  level: IamPermissionLevel;
  reasonAr: string;
  scopeNoteAr: string;
}

export interface IamStationAccessCheckResult {
  allowed: boolean;
  workerUserId: string;
  workerName: string;
  targetStationCode: CatalogStation5Code;
  targetStationNameAr: string;
  assignedStationCode: CatalogStation5Code | null;
  assignedStationNameAr: string | null;
  messageAr: string;
  historicalOperationsPreservedNoteAr: string;
}

export interface IamHistoricalRecordRef {
  recordId: string;
  userId: string;
  userName: string;
  domainAr: string;
  summaryAr: string;
  stationOrRef: string;
  recordedAt: string;
}

export interface IamWorkspacePermissions {
  canAccessAdminCenter: boolean;
  canViewUsers: boolean;
  canManageUsers: boolean;
  canResetPasswords: boolean;
  canDisableAccounts: boolean;
  canRevokeSessions: boolean;
  canExportData: boolean;
  canImportData: boolean;
  canViewAudit: boolean;
  scopeNoticeAr: string;
}

export interface IamUsersWorkspaceResponse {
  schemaVersion: string;
  generatedAt: string;
  actingRole: IamRoleKey;
  actingUserId: string;
  actingUserName: string;
  actingRoleNameAr: string;
  actingPermissions: IamWorkspacePermissions;
  kpis: IamOverviewKpis;
  users: IamUserDto[];
  sessions: IamUserSessionDto[];
  auditEvents: IamAuditEventDto[];
  stations: IamFactoryStationRef[];
  commercialAccounts: IamCommercialAccountRef[];
  historicalRecords: IamHistoricalRecordRef[];
  securityNoticeAr: string;
}

export interface IamExportBundle {
  schemaVersion: string;
  exportedAt: string;
  exportMode: "STANDARD" | "LIGHTWEIGHT_PRIVACY";
  containsSecrets: false;
  securityNoteAr: string;
  users: Array<{
    userId: string;
    fullName: string;
    mobile: string;
    normalizedMobile?: string;
    roleId: IamRoleKey;
    accountType: IamAccountType;
    status: IamUserStatus;
    mustChangePassword: boolean;
    createdAt: string;
    updatedAt: string;
    lastLoginAt: string | null;
    assignedStationId: string | null;
    assignedStationCode: CatalogStation5Code | null;
    linkedCustomerId: string | null;
    linkedDistributorId: string | null;
    salesScopeId: string | null;
    createdBy: string;
    disabledAt: string | null;
    disabledBy: string | null;
    disabledReasonCode: string | null;
    disabledReasonAr: string | null;
    notesAr: string | null;
  }>;
  roles: Array<{
    roleId: IamRoleKey;
    nameAr: string;
    accountType: IamAccountType;
    scopePolicyAr: string;
  }>;
  permissions: Array<{
    permissionId: IamPermissionId;
    category: IamPermissionCategory;
    nameAr: string;
    sensitivity: IamPermissionSensitivity;
  }>;
  bindings: IamUserBindingDto[];
  stations: IamFactoryStationRef[];
  commercialAccounts: IamCommercialAccountRef[];
  demoSessions: IamUserSessionDto[];
  auditEvents: IamAuditEventDto[];
}
