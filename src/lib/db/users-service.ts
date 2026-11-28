import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import {
  FALLBACK_COMMERCIAL_ACCOUNTS,
  seedIamUsersData,
} from "../../../prisma/seed-users";
import type { CatalogStation5Code } from "@/domain/catalog-studio/types";
import { CANONICAL_RULES_STATIONS } from "@/domain/rules-studio/config";
import type { RulesStudioSnapshotPayload } from "@/domain/rules-studio/types";
import {
  IAM_AUDIT_ACTION_LABELS,
  IAM_DISABLE_REASONS,
  IAM_PERMISSIONS,
  IAM_ROLES,
  IAM_ROLE_ORDER,
  IAM_SECURITY_DISCLOSURE_AR,
} from "@/domain/users/config";
import {
  checkLastAdminProtection,
  computeUserOverviewKpis,
  evaluateStationWorkerAccess,
  getUserScopeSummary,
  getWorkspacePermissionsForRole,
  maskSaudiMobile,
  normalizeSaudiMobile,
  roleHasAdminManagement,
  validateRoleBindings,
  validateUsersImportJson,
} from "@/domain/users/engine";
import {
  IAM_USERS_SCHEMA_VERSION,
  type DisableReasonCode,
  type IamAuditActionType,
  type IamAuditEventDto,
  type IamCommercialAccountRef,
  type IamExportBundle,
  type IamFactoryStationRef,
  type IamHistoricalRecordRef,
  type IamPasswordResetEventDto,
  type IamRoleKey,
  type IamStationAccessCheckResult,
  type IamUserBindingDto,
  type IamUserDto,
  type IamUserSessionDto,
  type IamUserStatus,
  type IamUsersWorkspaceResponse,
} from "@/domain/users/types";
import { hashPassword } from "@/lib/auth/password";
import { prismaRoleFromIamRole } from "@/domain/auth/roles";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

export class IamUsersServiceError extends Error {
  statusCode: number;
  code?: string;
  meta?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 400,
    code?: string,
    meta?: Record<string, unknown>
  ) {
    super(message);
    this.name = "IamUsersServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type IamUsersActionPayload =
  | {
      action: "CREATE_USER";
      role: IamRoleKey;
      idempotencyKey?: string;
      fullName: string;
      mobile: string;
      email?: string | null;
      roleId: IamRoleKey;
      assignedStationId?: string | null;
      assignedStationCode?: CatalogStation5Code | null;
      linkedDistributorId?: string | null;
      linkedCustomerId?: string | null;
      salesScopeId?: string | null;
      notesAr?: string | null;
    }
  | {
      action: "UPDATE_USER";
      role: IamRoleKey;
      idempotencyKey?: string;
      targetUserId: string;
      fullName: string;
      mobile: string;
      email?: string | null;
      roleId: IamRoleKey;
      assignedStationId?: string | null;
      assignedStationCode?: CatalogStation5Code | null;
      linkedDistributorId?: string | null;
      linkedCustomerId?: string | null;
      salesScopeId?: string | null;
      notesAr?: string | null;
      changeReasonAr?: string | null;
    }
  | {
      action: "RESET_PASSWORD";
      role: IamRoleKey;
      idempotencyKey?: string;
      targetUserId: string;
      reasonAr?: string | null;
      confirmSensitiveAdminReset?: boolean;
    }
  | {
      action: "SIMULATE_COMPLETE_ACTIVATION";
      role: IamRoleKey;
      targetUserId: string;
    }
  | {
      action: "DISABLE_USER";
      role: IamRoleKey;
      idempotencyKey?: string;
      targetUserId: string;
      reasonCode: DisableReasonCode;
      reasonDetailsAr?: string | null;
    }
  | {
      action: "REACTIVATE_USER";
      role: IamRoleKey;
      idempotencyKey?: string;
      targetUserId: string;
      reasonAr?: string | null;
      requirePasswordChange?: boolean;
    }
  | {
      action: "REVOKE_SESSION";
      role: IamRoleKey;
      sessionId: string;
      reasonAr?: string | null;
    }
  | {
      action: "REVOKE_ALL_SESSIONS";
      role: IamRoleKey;
      idempotencyKey?: string;
      targetUserId: string;
      reasonAr?: string | null;
    }
  | {
      action: "EXPORT_JSON";
      role: IamRoleKey;
      mode?: "STANDARD" | "LIGHTWEIGHT_PRIVACY";
    }
  | {
      action: "IMPORT_JSON";
      role: IamRoleKey;
      rawJsonText: string;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: IamRoleKey;
    };

export interface IamUsersActionResult {
  workspace: IamUsersWorkspaceResponse;
  messageAr: string;
  oneTimeTempPassword?: string;
  tempPasswordWarningAr?: string;
  affectedUserId?: string;
  exportBundle?: IamExportBundle;
  importSummary?: {
    newUsersCount: number;
    existingSkippedUsersCount: number;
    newSessionsCount: number;
    newAuditEventsCount: number;
  };
}

let seedInitPromise: Promise<void> | null = null;

async function ensureIamUsersSeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (!seedInitPromise) {
    seedInitPromise = seedIamUsersData(prisma, false).catch((err) => {
      seedInitPromise = null;
      throw err;
    });
  }
  await seedInitPromise;
}

/**
 * Keeps the legacy `User` auth table synchronized whenever Screen 18 `IamUser`
 * accounts are updated, disabled, reactivated, or password-reset so both login
 * lookup paths share a single consistent source of truth.
 */
async function syncIamUserToLegacyAuthUser(
  tx: Prisma.TransactionClient,
  params: {
    previousMobile?: string | null;
    previousEmail?: string | null;
    normalizedMobile: string;
    email: string | null;
    fullName: string;
    roleId: IamRoleKey;
    isActive: boolean;
    passwordHash?: string;
  }
): Promise<void> {
  const candidates: Prisma.UserWhereInput[] = [{ phone: params.normalizedMobile }];
  if (params.previousMobile && params.previousMobile !== params.normalizedMobile) {
    candidates.push({ phone: params.previousMobile });
  }
  if (params.email) {
    candidates.push({ email: params.email.toLowerCase() });
  }
  if (params.previousEmail && params.previousEmail !== params.email) {
    candidates.push({ email: params.previousEmail.toLowerCase() });
  }

  const existing = await tx.user.findFirst({ where: { OR: candidates } });
  if (!existing) return;

  await tx.user.update({
    where: { id: existing.id },
    data: {
      fullName: params.fullName,
      phone: params.normalizedMobile,
      ...(params.email ? { email: params.email.toLowerCase() } : {}),
      role: prismaRoleFromIamRole(params.roleId),
      isActive: params.isActive,
      ...(params.passwordHash ? { passwordHash: params.passwordHash } : {}),
    },
  });
}

/**
 * Generates an unambiguous cryptographically random temporary credential using
 * Node CSPRNG (`crypto.randomBytes`), never `Math.random()`.
 */
function generateSecureDemoTempPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(10);
  const chars: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    chars.push(alphabet[bytes[i]! % alphabet.length]!);
  }
  const suffixNum = 10 + (bytes[8]! % 89);
  return `SND-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}!${suffixNum}`;
}

function makeUniqueCode(prefix: string): string {
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

async function loadCanonicalStations(
  workerCountByCode: Map<string, number>
): Promise<IamFactoryStationRef[]> {
  // Align directly with Screen 17 published station configs when available
  try {
    const rulesState = await prisma.rulesStudioState.findUnique({
      where: { id: "singleton" },
      select: { publishedSnapshotJson: true },
    });
    if (rulesState?.publishedSnapshotJson) {
      const snap = rulesState.publishedSnapshotJson as unknown as RulesStudioSnapshotPayload;
      if (
        Array.isArray(snap.stationConfigurations) &&
        snap.stationConfigurations.length === 5
      ) {
        return snap.stationConfigurations
          .slice()
          .sort((a, b) => a.sequence - b.sequence)
          .map((s) => ({
            stationId: s.stationId,
            stationCode: s.stationCode,
            stationNameAr: s.stationNameAr,
            sequence: s.sequence,
            expectedDurationMinutes: s.expectedDurationMinutes,
            activeStatus: s.activeStatus,
            teamNameAr: s.responsibleTeamAr,
            assignedWorkersCount: workerCountByCode.get(s.stationCode) ?? 0,
          }));
      }
    }
  } catch {
    // Fallback to canonical 5-station registry
  }

  return CANONICAL_RULES_STATIONS.map((s) => ({
    stationId: s.stationId,
    stationCode: s.stationCode,
    stationNameAr: s.stationNameAr,
    sequence: s.standardOrder,
    expectedDurationMinutes: s.illustrativeMinutes,
    activeStatus: "ACTIVE" as const,
    teamNameAr: s.teamNameAr,
    assignedWorkersCount: workerCountByCode.get(s.stationCode) ?? 0,
  }));
}

async function loadCommercialAccounts(
  linkedUserCountByAccountId: Map<string, number>
): Promise<IamCommercialAccountRef[]> {
  const merged = new Map<string, IamCommercialAccountRef>();

  for (const fb of FALLBACK_COMMERCIAL_ACCOUNTS) {
    merged.set(fb.accountId, {
      ...fb,
      linkedUsersCount: linkedUserCountByAccountId.get(fb.accountId) ?? 0,
    });
  }

  // Pull live billing parties from Screen 15 PostgreSQL table so external accounts match Finance 100%
  try {
    const parties = await prisma.financeBillingParty.findMany({
      orderBy: { displayName: "asc" },
    });
    for (const p of parties) {
      const accType = p.partyType === "DISTRIBUTOR" ? "DISTRIBUTOR" : "CUSTOMER";
      merged.set(p.partyId, {
        accountId: p.partyId,
        accountType: accType,
        displayName: p.displayName,
        city: p.city || "الرياض",
        status: "ACTIVE",
        billingResponsibilityAr:
          p.paymentResponsibilityAr ||
          `كشف الحساب مرتبط بمعرف billingPartyId = ${p.partyId}`,
        linkedUsersCount: linkedUserCountByAccountId.get(p.partyId) ?? 0,
        isCanonicalReference:
          p.partyId === "BP-CUST-RAYYAN" || p.partyId === "BP-DIST-MODERN",
      });
    }
  } catch {
    // Keep fallback list if finance table not seeded yet
  }

  return Array.from(merged.values()).sort((a, b) => {
    if (a.isCanonicalReference && !b.isCanonicalReference) return -1;
    if (!a.isCanonicalReference && b.isCanonicalReference) return 1;
    return a.displayName.localeCompare(b.displayName, "ar");
  });
}

function buildHistoricalRecords(): IamHistoricalRecordRef[] {
  return [
    {
      recordId: "HIST-OP-1042",
      userId: "USR-SW-002",
      userName: "أحمد الحربي",
      domainAr: "عملية تصنيع (الشاشة 11)",
      summaryAr: "إكمال عملية التلبيس للباب DR-000481 (الطلب ORD-2026-0042) قبل النقل إلى محطة القص",
      stationOrRef: "التلبيس (ST-CLADDING)",
      recordedAt: "2026-09-10T08:40:00.000Z",
    },
    {
      recordId: "HIST-OP-1189",
      userId: "USR-SW-002",
      userName: "أحمد الحربي",
      domainAr: "عملية تصنيع (الشاشة 11)",
      summaryAr: "إكمال عملية القص الدقيق للباب DR-000484 ضمن الزمن المرجعي (11 دقيقة)",
      stationOrRef: "القص (ST-CUTTING)",
      recordedAt: "2026-11-23T09:15:00.000Z",
    },
    {
      recordId: "HIST-ORD-0042",
      userId: "USR-SR-001",
      userName: "خالد العتيبي",
      domainAr: "طلب وتحصيل معلق (05/15)",
      summaryAr: "إنشاء الطلب المرجعي ORD-2026-0042 (مؤسسة الريان للمقاولات — 26,024.50 ر.س) وتسجيل تحصيل معلق",
      stationOrRef: "ORD-2026-0042",
      recordedAt: "2026-11-18T11:20:00.000Z",
    },
    {
      recordId: "HIST-ORD-0029",
      userId: "USR-SR-002",
      userName: "عمر الدوسري",
      domainAr: "طلب تاريخي لمستخدم معطل",
      summaryAr: "إنشاء ومتابعة الطلب ORD-2026-0029 (محفوظ باسمه التاريخي بالكامل بعد تعطيل الحساب)",
      stationOrRef: "ORD-2026-0029",
      recordedAt: "2026-10-14T14:05:00.000Z",
    },
    {
      recordId: "HIST-PAY-0901",
      userId: "USR-FO-001",
      userName: "أ. سارة العجلان",
      domainAr: "تأكيد دفعة مالية (الشاشة 15)",
      summaryAr: "تأكيد استلام الحوالة البنكية 10,000.00 ر.س على الطلب ORD-2026-0042",
      stationOrRef: "PAY-2026-0042-1",
      recordedAt: "2026-11-19T10:30:00.000Z",
    },
    {
      recordId: "HIST-QC-0481",
      userId: "USR-QI-001",
      userName: "م. نورة الدوسري",
      domainAr: "فحص جودة نهائي (الشاشة 12)",
      summaryAr: "اعتماد اجتياز 7 أبواب من الطلب ORD-2026-0042 وتوجيه إعادة عمل DR-000492",
      stationOrRef: "QUALITY_CHECK",
      recordedAt: "2026-11-24T13:10:00.000Z",
    },
  ];
}

async function recordFactoryActivitySafe(params: {
  eventType: string;
  titleAr: string;
  descriptionAr: string;
  actorName: string;
  actorRole: string;
}): Promise<void> {
  try {
    await prisma.factoryActivityLog.create({
      data: {
        eventType: params.eventType,
        titleAr: params.titleAr,
        descriptionAr: params.descriptionAr,
        actorName: params.actorName,
        actorRole: params.actorRole,
        orderCode: null,
        doorCode: null,
      },
    });
  } catch {
    // Non-blocking activity feed sync
  }
}

async function logDeniedAttempt(params: {
  actingRole: IamRoleKey;
  targetUserId?: string;
  targetUserName?: string;
  targetUserRole?: IamRoleKey;
  attemptedActionAr: string;
  reasonAr: string;
}): Promise<void> {
  const actorDef = IAM_ROLES[params.actingRole];
  try {
    await prisma.iamAuditEvent.create({
      data: {
        eventId: makeUniqueCode("IAM-AUD"),
        targetUserRecordId: null,
        targetUserId: params.targetUserId ?? "SYSTEM",
        targetUserName: params.targetUserName ?? "إدارة الهوية والصلاحيات",
        targetUserRole: params.targetUserRole ?? "factory_manager",
        action: "ACTION_DENIED",
        actorId: actorDef.defaultActorId,
        actorName: actorDef.defaultActorName,
        actorRole: params.actingRole,
        previousValueAr: params.attemptedActionAr,
        nextValueAr: "مرفوض من الخادم (403)",
        reasonAr: params.reasonAr,
        sessionRef: null,
        detailsJson: Prisma.JsonNull,
        source: "LIVE",
      },
    });
  } catch {
    // ignore
  }
}

export async function getIamUsersWorkspace(
  actingRole: IamRoleKey = "factory_manager"
): Promise<IamUsersWorkspaceResponse> {
  await ensureIamUsersSeeded();

  const roleDef = IAM_ROLES[actingRole] ?? IAM_ROLES.factory_manager;
  const actingPermissions = getWorkspacePermissionsForRole(roleDef.roleId);

  const [rawUsers, rawAuditEvents] = await Promise.all([
    prisma.iamUser.findMany({
      include: {
        sessions: { orderBy: { lastActivityAt: "desc" } },
        bindings: { orderBy: [{ isCurrent: "desc" }, { activeFrom: "desc" }] },
        passwordResets: { orderBy: { createdAt: "desc" }, take: 10 },
      },
      orderBy: [{ createdAt: "asc" }],
    }),
    prisma.iamAuditEvent.findMany({
      orderBy: { occurredAt: "desc" },
      take: 250,
    }),
  ]);

  const workerCountByCode = new Map<string, number>();
  const linkedAccountCountById = new Map<string, number>();

  for (const u of rawUsers) {
    if (
      u.roleId === "station_worker" &&
      u.assignedStationCode &&
      u.status !== "disabled"
    ) {
      workerCountByCode.set(
        u.assignedStationCode,
        (workerCountByCode.get(u.assignedStationCode) ?? 0) + 1
      );
    }
    if (u.linkedDistributorId) {
      linkedAccountCountById.set(
        u.linkedDistributorId,
        (linkedAccountCountById.get(u.linkedDistributorId) ?? 0) + 1
      );
    }
    if (u.linkedCustomerId) {
      linkedAccountCountById.set(
        u.linkedCustomerId,
        (linkedAccountCountById.get(u.linkedCustomerId) ?? 0) + 1
      );
    }
  }

  const [stations, commercialAccounts] = await Promise.all([
    loadCanonicalStations(workerCountByCode),
    loadCommercialAccounts(linkedAccountCountById),
  ]);

  const stationByCode = new Map(stations.map((s) => [s.stationCode, s]));
  const accountById = new Map(commercialAccounts.map((a) => [a.accountId, a]));

  const activeAdminUsers = rawUsers.filter(
    (u) => u.status === "active" && roleHasAdminManagement(u.roleId as IamRoleKey)
  );
  const soleActiveAdminUserId =
    activeAdminUsers.length === 1 ? activeAdminUsers[0]!.userId : null;

  const allSessionsDto: IamUserSessionDto[] = [];

  const fullUsersDto: IamUserDto[] = rawUsers.map((u) => {
    const rKey = u.roleId as IamRoleKey;
    const rMeta = IAM_ROLES[rKey] ?? IAM_ROLES.customer;
    const st = u.assignedStationCode
      ? stationByCode.get(u.assignedStationCode as CatalogStation5Code) ?? null
      : null;
    const dist = u.linkedDistributorId
      ? accountById.get(u.linkedDistributorId) ?? null
      : null;
    const cust = u.linkedCustomerId
      ? accountById.get(u.linkedCustomerId) ?? null
      : null;

    const userSessions: IamUserSessionDto[] = u.sessions.map((s) => {
      const dto: IamUserSessionDto = {
        sessionId: s.sessionId,
        userId: u.userId,
        userName: u.fullName,
        userRole: rKey,
        deviceLabelAr: s.deviceLabelAr,
        clientSummaryAr: s.clientSummaryAr,
        ipHint: s.ipHint,
        isSimulated: s.isSimulated,
        status: s.status as IamUserSessionDto["status"],
        createdAt: s.createdAt.toISOString(),
        lastActivityAt: s.lastActivityAt.toISOString(),
        revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
        revokedBy: s.revokedBy,
        revocationReasonAr: s.revocationReasonAr,
      };
      allSessionsDto.push(dto);
      return dto;
    });

    const userBindings: IamUserBindingDto[] = u.bindings.map((b) => ({
      bindingId: b.bindingId,
      userId: u.userId,
      bindingType: b.bindingType as IamUserBindingDto["bindingType"],
      entityId: b.entityId,
      entityCode: b.entityCode,
      entityNameAr: b.entityNameAr,
      activeFrom: b.activeFrom.toISOString(),
      activeUntil: b.activeUntil ? b.activeUntil.toISOString() : null,
      isCurrent: b.isCurrent,
      assignedBy: b.assignedBy,
      changeReasonAr: b.changeReasonAr,
    }));

    const userResets: IamPasswordResetEventDto[] = u.passwordResets.map((pr) => ({
      resetId: pr.resetId,
      userId: u.userId,
      requestedById: pr.requestedById,
      requestedByName: pr.requestedByName,
      requestedByRole: pr.requestedByRole as IamRoleKey,
      status: pr.status as IamPasswordResetEventDto["status"],
      reasonAr: pr.reasonAr,
      createdAt: pr.createdAt.toISOString(),
      completedAt: pr.completedAt ? pr.completedAt.toISOString() : null,
    }));

    const activeSessionsCount = userSessions.filter(
      (s) => s.status === "active"
    ).length;

    return {
      userId: u.userId,
      fullName: u.fullName,
      mobile: u.mobile,
      normalizedMobile: u.normalizedMobile,
      maskedMobile: maskSaudiMobile(u.normalizedMobile),
      email: u.email,
      roleId: rKey,
      roleNameAr: rMeta.nameAr,
      accountType: (u.accountType === "EXTERNAL" ? "EXTERNAL" : "INTERNAL"),
      status: u.status as IamUserStatus,
      mustChangePassword: u.mustChangePassword,
      hasTempPasswordIssued: Boolean(u.tempPasswordIssuedAt),
      tempPasswordIssuedAt: u.tempPasswordIssuedAt
        ? u.tempPasswordIssuedAt.toISOString()
        : null,
      assignedStationId: u.assignedStationId,
      assignedStationCode: (u.assignedStationCode as CatalogStation5Code | null) ?? null,
      assignedStationNameAr: st?.stationNameAr ?? null,
      linkedCustomerId: u.linkedCustomerId,
      linkedCustomerNameAr: cust?.displayName ?? null,
      linkedDistributorId: u.linkedDistributorId,
      linkedDistributorNameAr: dist?.displayName ?? null,
      salesScopeId: u.salesScopeId,
      scopeSummaryAr: getUserScopeSummary(
        {
          roleId: rKey,
          assignedStationCode: (u.assignedStationCode as CatalogStation5Code | null) ?? null,
          linkedDistributorId: u.linkedDistributorId,
          linkedCustomerId: u.linkedCustomerId,
          salesScopeId: u.salesScopeId,
        },
        stations,
        commercialAccounts
      ),
      notesAr: u.notesAr,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      lastRoleChangeAt: u.lastRoleChangeAt
        ? u.lastRoleChangeAt.toISOString()
        : null,
      lastPasswordResetAt: u.lastPasswordResetAt
        ? u.lastPasswordResetAt.toISOString()
        : null,
      activatedAt: u.activatedAt ? u.activatedAt.toISOString() : null,
      createdBy: u.createdBy,
      disabledAt: u.disabledAt ? u.disabledAt.toISOString() : null,
      disabledBy: u.disabledBy,
      disabledReasonCode: u.disabledReasonCode,
      disabledReasonAr: u.disabledReasonAr,
      activeSessionsCount,
      totalSessionsCount: userSessions.length,
      isProtectedLastAdmin: soleActiveAdminUserId === u.userId,
      source: u.source as IamUserDto["source"],
      sessions: userSessions,
      bindings: userBindings,
      passwordResets: userResets,
    };
  });

  const allAuditDto: IamAuditEventDto[] = rawAuditEvents.map((ev) => {
    const act = ev.action as IamAuditActionType;
    return {
      eventId: ev.eventId,
      targetUserId: ev.targetUserId,
      targetUserName: ev.targetUserName,
      targetUserRole: ev.targetUserRole as IamRoleKey,
      action: act,
      actionLabelAr: IAM_AUDIT_ACTION_LABELS[act] ?? ev.action,
      actorId: ev.actorId,
      actorName: ev.actorName,
      actorRole: ev.actorRole as IamRoleKey,
      occurredAt: ev.occurredAt.toISOString(),
      previousValueAr: ev.previousValueAr,
      nextValueAr: ev.nextValueAr,
      reasonAr: ev.reasonAr,
      sessionRef: ev.sessionRef,
      details:
        ev.detailsJson && typeof ev.detailsJson === "object"
          ? (ev.detailsJson as Record<string, unknown>)
          : null,
    };
  });

  // Server-Side RBAC Data Filtering (Rule 3.5 & Sections 11, 15, 38):
  // - External roles & unauthorized internal roles receive ZERO factory staff accounts, ZERO sessions, ZERO audit events!
  // - Production Manager (read-only station scope) receives station worker roster only, no audit logs or external commercial contacts.
  let visibleUsers = fullUsersDto;
  let visibleSessions = allSessionsDto;
  let visibleAudit = allAuditDto;
  let visibleAccounts = commercialAccounts;
  let visibleHistory = buildHistoricalRecords();

  if (!actingPermissions.canViewUsers) {
    visibleUsers = [];
    visibleSessions = [];
    visibleAudit = [];
    visibleAccounts = [];
    visibleHistory = [];
  } else if (!actingPermissions.canManageUsers) {
    // Production Manager: scoped read-only visibility into station workers
    visibleUsers = fullUsersDto
      .filter((u) => u.roleId === "station_worker")
      .map((u) => ({
        ...u,
        mobile: u.maskedMobile,
        sessions: [],
        passwordResets: [],
      }));
    visibleSessions = [];
    visibleAudit = [];
    visibleAccounts = [];
    visibleHistory = visibleHistory.filter((h) => h.userId.startsWith("USR-SW-"));
  }

  const kpis = computeUserOverviewKpis(
    visibleUsers,
    visibleSessions,
    stations.length
  );

  return {
    schemaVersion: IAM_USERS_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    actingRole: roleDef.roleId,
    actingUserId: roleDef.defaultActorId,
    actingUserName: roleDef.defaultActorName,
    actingRoleNameAr: roleDef.nameAr,
    actingPermissions,
    kpis,
    users: visibleUsers,
    sessions: visibleSessions,
    auditEvents: visibleAudit,
    stations,
    commercialAccounts: visibleAccounts,
    historicalRecords: visibleHistory,
    securityNoticeAr: IAM_SECURITY_DISCLOSURE_AR,
  };
}

export async function checkStationWorkerAccessFromDb(params: {
  workerUserId: string;
  targetStationCode: CatalogStation5Code;
}): Promise<IamStationAccessCheckResult> {
  await ensureIamUsersSeeded();
  const user = await prisma.iamUser.findUnique({
    where: { userId: params.workerUserId },
  });
  if (!user) {
    throw new IamUsersServiceError(
      `المستخدم (${params.workerUserId}) غير موجود في سجل الحسابات.`,
      404,
      "USER_NOT_FOUND"
    );
  }

  const stations = await loadCanonicalStations(new Map());
  return evaluateStationWorkerAccess(
    {
      userId: user.userId,
      fullName: user.fullName,
      roleId: user.roleId as IamRoleKey,
      status: user.status as IamUserStatus,
      assignedStationCode: (user.assignedStationCode as CatalogStation5Code | null) ?? null,
    },
    params.targetStationCode,
    stations
  );
}

export async function executeIamUsersAction(
  payload: IamUsersActionPayload
): Promise<IamUsersActionResult> {
  await ensureIamUsersSeeded();

  const actingRole = payload.role;
  const actorDef = IAM_ROLES[actingRole];
  if (!actorDef) {
    throw new IamUsersServiceError("الدور المنفذ غير معروف.", 400, "INVALID_ROLE");
  }
  const perms = getWorkspacePermissionsForRole(actingRole);
  const now = new Date();

  const requirePerm = async (
    allowed: boolean,
    attemptedAr: string,
    target?: { userId?: string; fullName?: string; roleId?: IamRoleKey }
  ) => {
    if (!allowed) {
      const reasonAr = `دور «${actorDef.nameAr}» لا يملك صلاحية تنفيذ: ${attemptedAr}.`;
      await logDeniedAttempt({
        actingRole,
        targetUserId: target?.userId,
        targetUserName: target?.fullName,
        targetUserRole: target?.roleId,
        attemptedActionAr: attemptedAr,
        reasonAr,
      });
      throw new IamUsersServiceError(reasonAr, 403, "FORBIDDEN_ROLE");
    }
  };

  const stations = await loadCanonicalStations(new Map());
  const commercialAccounts = await loadCommercialAccounts(new Map());

  switch (payload.action) {
    // -------------------------------------------------------------------------
    // 1. CREATE USER (Admin-only, no self-registration, one-time CSPRNG temp password)
    // -------------------------------------------------------------------------
    case "CREATE_USER": {
      await requirePerm(perms.canManageUsers, "إنشاء مستخدم جديد");

      // Idempotency guard against double-submit
      if (payload.idempotencyKey) {
        const existingAud = await prisma.iamAuditEvent.findUnique({
          where: { idempotencyKey: payload.idempotencyKey },
        });
        if (existingAud) {
          const workspace = await getIamUsersWorkspace(actingRole);
          return {
            workspace,
            affectedUserId: existingAud.targetUserId,
            messageAr: "تم استلام الطلب مسبقاً دون تكرار الحساب أو إصدار كلمة مرور متنافسة.",
          };
        }
      }

      const validation = validateRoleBindings(
        {
          fullName: payload.fullName,
          mobile: payload.mobile,
          roleId: payload.roleId,
          assignedStationId: payload.assignedStationId,
          assignedStationCode: payload.assignedStationCode,
          linkedDistributorId: payload.linkedDistributorId,
          linkedCustomerId: payload.linkedCustomerId,
          salesScopeId: payload.salesScopeId,
        },
        stations,
        commercialAccounts
      );

      if (!validation.valid || !validation.normalizedMobile) {
        throw new IamUsersServiceError(
          validation.errors[0] ?? "بيانات المستخدم غير مكتملة.",
          400,
          "VALIDATION_ERROR",
          { errors: validation.errors }
        );
      }

      // Duplicate login identifier detection across equivalent KSA mobile formats
      const dup = await prisma.iamUser.findUnique({
        where: { normalizedMobile: validation.normalizedMobile.normalized },
      });
      if (dup) {
        throw new IamUsersServiceError(
          `رقم الجوال (${validation.normalizedMobile.displayLocal} / ${validation.normalizedMobile.normalized}) مستخدم مسبقاً للحساب ${dup.fullName} (${dup.userId}). لا يُسمح بتكرار معرف الدخول.`,
          409,
          "DUPLICATE_MOBILE"
        );
      }

      const rolePrefixMap: Record<IamRoleKey, string> = {
        factory_manager: "FM",
        production_manager: "PM",
        coordinator: "CO",
        sales_rep: "SR",
        station_worker: "SW",
        finance_officer: "FO",
        warehouse_officer: "WO",
        quality_inspector: "QI",
        distributor: "DIST",
        customer: "CUST",
      };
      const newUserId = `USR-${rolePrefixMap[payload.roleId]}-${crypto
        .randomBytes(2)
        .toString("hex")
        .toUpperCase()}`;

      const oneTimeTempPassword = generateSecureDemoTempPassword();
      const hashedTemp = hashPassword(oneTimeTempPassword);
      const targetRoleDef = IAM_ROLES[payload.roleId];

      const cleanSalesScope =
        payload.roleId === "sales_rep"
          ? payload.salesScopeId?.trim() || `SALES-${newUserId}`
          : null;

      await prisma.$transaction(async (tx) => {
        const created = await tx.iamUser.create({
          data: {
            userId: newUserId,
            fullName: payload.fullName.trim(),
            mobile: validation.normalizedMobile!.displayLocal,
            normalizedMobile: validation.normalizedMobile!.normalized,
            email: payload.email?.trim() || null,
            roleId: payload.roleId,
            accountType: validation.accountType,
            status: "pending_activation",
            mustChangePassword: true,
            tempPasswordHash: hashedTemp,
            tempPasswordIssuedAt: now,
            assignedStationId: validation.resolvedStation?.stationId ?? null,
            assignedStationCode: validation.resolvedStation?.stationCode ?? null,
            linkedDistributorId: validation.resolvedDistributor?.accountId ?? null,
            linkedCustomerId: validation.resolvedCustomer?.accountId ?? null,
            salesScopeId: cleanSalesScope,
            notesAr: payload.notesAr?.trim() || null,
            lastLoginAt: null, // NEVER fabricate login time!
            createdBy: actorDef.defaultActorName,
            source: "LIVE",
          },
        });

        // Create active entity binding
        if (validation.resolvedStation) {
          await tx.iamUserBinding.create({
            data: {
              bindingId: makeUniqueCode("BND"),
              userRecordId: created.id,
              userId: newUserId,
              bindingType: "STATION",
              entityId: validation.resolvedStation.stationId,
              entityCode: validation.resolvedStation.stationCode,
              entityNameAr: validation.resolvedStation.stationNameAr,
              activeFrom: now,
              activeUntil: null,
              isCurrent: true,
              assignedBy: actorDef.defaultActorName,
              changeReasonAr: "تعيين محطة عمل وحيدة عند إنشاء الحساب",
              source: "LIVE",
            },
          });
        } else if (validation.resolvedDistributor) {
          await tx.iamUserBinding.create({
            data: {
              bindingId: makeUniqueCode("BND"),
              userRecordId: created.id,
              userId: newUserId,
              bindingType: "DISTRIBUTOR",
              entityId: validation.resolvedDistributor.accountId,
              entityCode: validation.resolvedDistributor.accountId,
              entityNameAr: validation.resolvedDistributor.displayName,
              activeFrom: now,
              activeUntil: null,
              isCurrent: true,
              assignedBy: actorDef.defaultActorName,
              changeReasonAr: "ربط الحساب الخارجي بحساب الموزع",
              source: "LIVE",
            },
          });
        } else if (validation.resolvedCustomer) {
          await tx.iamUserBinding.create({
            data: {
              bindingId: makeUniqueCode("BND"),
              userRecordId: created.id,
              userId: newUserId,
              bindingType: "CUSTOMER",
              entityId: validation.resolvedCustomer.accountId,
              entityCode: validation.resolvedCustomer.accountId,
              entityNameAr: validation.resolvedCustomer.displayName,
              activeFrom: now,
              activeUntil: null,
              isCurrent: true,
              assignedBy: actorDef.defaultActorName,
              changeReasonAr: "ربط الحساب الخارجي بحساب العميل",
              source: "LIVE",
            },
          });
        } else if (cleanSalesScope) {
          await tx.iamUserBinding.create({
            data: {
              bindingId: makeUniqueCode("BND"),
              userRecordId: created.id,
              userId: newUserId,
              bindingType: "SALES_SCOPE",
              entityId: cleanSalesScope,
              entityCode: cleanSalesScope,
              entityNameAr: `نطاق مبيعات ${payload.fullName.trim()}`,
              activeFrom: now,
              activeUntil: null,
              isCurrent: true,
              assignedBy: actorDef.defaultActorName,
              changeReasonAr: "تحديد نطاق طلبات مندوب المبيعات",
              source: "LIVE",
            },
          });
        }

        const bindingSummary = validation.resolvedStation
          ? `محطة ${validation.resolvedStation.stationNameAr}`
          : validation.resolvedDistributor
            ? `موزع: ${validation.resolvedDistributor.displayName}`
            : validation.resolvedCustomer
              ? `عميل: ${validation.resolvedCustomer.displayName}`
              : cleanSalesScope
                ? `نطاق: ${cleanSalesScope}`
                : "نطاق إداري/داخلي";

        await tx.iamAuditEvent.create({
          data: {
            eventId: makeUniqueCode("IAM-AUD"),
            idempotencyKey: payload.idempotencyKey ?? null,
            targetUserRecordId: created.id,
            targetUserId: newUserId,
            targetUserName: created.fullName,
            targetUserRole: created.roleId,
            action: "USER_CREATED",
            actorId: actorDef.defaultActorId,
            actorName: actorDef.defaultActorName,
            actorRole: actingRole,
            previousValueAr: null,
            nextValueAr: `${targetRoleDef.nameAr} — ${bindingSummary} (بانتظار التفعيل)`,
            reasonAr:
              "إنشاء حساب إدارياً دون تسجيل ذاتي مع إصدار كلمة مرور مؤقتة مشفّرة (لم تُحفظ كنص صريح).",
            sessionRef: null,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
          },
        });
      });

      await recordFactoryActivitySafe({
        eventType: "IAM_USER_CREATED",
        titleAr: `إنشاء حساب مستخدم جديد (${newUserId})`,
        descriptionAr: `تم إنشاء حساب ${payload.fullName.trim()} بدور ${targetRoleDef.nameAr} بحالة بانتظار التفعيل.`,
        actorName: actorDef.defaultActorName,
        actorRole: actorDef.nameAr,
      });

      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        affectedUserId: newUserId,
        oneTimeTempPassword,
        tempPasswordWarningAr:
          "تُعرض هذه القيمة المؤقتة لمرة واحدة فقط وتُمسح فور إغلاق النافذة. لم تُحفظ كنص صريح في قاعدة البيانات أو سجل التدقيق أو ملفات التصدير، ولا يتم إرسالها تلقائياً عبر SMS أو البريد.",
        messageAr: `تم إنشاء الحساب (${newUserId}) بحالة «بانتظار التفعيل» وإصدار كلمة مرور مؤقتة لمرة واحدة.`,
      };
    }

    // -------------------------------------------------------------------------
    // 2. UPDATE USER / CHANGE ROLE / TRANSFER STATION / UPDATE BINDING
    // -------------------------------------------------------------------------
    case "UPDATE_USER": {
      const target = await prisma.iamUser.findUnique({
        where: { userId: payload.targetUserId },
      });
      if (!target) {
        throw new IamUsersServiceError("الحساب المطلوب تعديله غير موجود.", 404, "USER_NOT_FOUND");
      }
      await requirePerm(perms.canManageUsers, "تعديل بيانات المستخدم أو دوره", {
        userId: target.userId,
        fullName: target.fullName,
        roleId: target.roleId as IamRoleKey,
      });

      const validation = validateRoleBindings(
        {
          fullName: payload.fullName,
          mobile: payload.mobile,
          roleId: payload.roleId,
          assignedStationId: payload.assignedStationId,
          assignedStationCode: payload.assignedStationCode,
          linkedDistributorId: payload.linkedDistributorId,
          linkedCustomerId: payload.linkedCustomerId,
          salesScopeId: payload.salesScopeId,
        },
        stations,
        commercialAccounts
      );

      if (!validation.valid || !validation.normalizedMobile) {
        throw new IamUsersServiceError(
          validation.errors[0] ?? "تعذر حفظ التعديلات لعدم استيفاء شروط الدور.",
          400,
          "VALIDATION_ERROR",
          { errors: validation.errors }
        );
      }

      // Check duplicate mobile against OTHER users
      if (validation.normalizedMobile.normalized !== target.normalizedMobile) {
        const dup = await prisma.iamUser.findUnique({
          where: { normalizedMobile: validation.normalizedMobile.normalized },
        });
        if (dup && dup.id !== target.id) {
          throw new IamUsersServiceError(
            `رقم الجوال (${validation.normalizedMobile.displayLocal}) مسجل مسبقاً للمستخدم ${dup.fullName} (${dup.userId}).`,
            409,
            "DUPLICATE_MOBILE"
          );
        }
      }

      const roleChanged = target.roleId !== payload.roleId;
      if (roleChanged) {
        const allUsersLean = await prisma.iamUser.findMany({
          select: { userId: true, roleId: true, status: true },
        });
        const guard = checkLastAdminProtection({
          users: allUsersLean.map((u) => ({
            userId: u.userId,
            roleId: u.roleId as IamRoleKey,
            status: u.status as IamUserStatus,
          })),
          targetUserId: target.userId,
          operation: "CHANGE_ROLE",
          nextRoleId: payload.roleId,
          actingUserId: actorDef.defaultActorId,
        });
        if (guard.blocked) {
          throw new IamUsersServiceError(
            guard.messageAr ?? "ممنوع بسبب حماية آخر حساب إداري نشط.",
            409,
            "LAST_ADMIN_PROTECTED"
          );
        }
      }

      const nameChanged = target.fullName !== payload.fullName.trim();
      const mobileChanged =
        target.normalizedMobile !== validation.normalizedMobile.normalized;
      const stationChanged =
        (target.assignedStationCode ?? null) !==
        (validation.resolvedStation?.stationCode ?? null);
      const distChanged =
        (target.linkedDistributorId ?? null) !==
        (validation.resolvedDistributor?.accountId ?? null);
      const custChanged =
        (target.linkedCustomerId ?? null) !==
        (validation.resolvedCustomer?.accountId ?? null);

      const nextSalesScope =
        payload.roleId === "sales_rep"
          ? payload.salesScopeId?.trim() || target.salesScopeId || `SALES-${target.userId}`
          : null;

      const reasonAr =
        payload.changeReasonAr?.trim() ||
        (roleChanged
          ? "تحديث إداري للدور والصلاحيات وإعادة تقييم نطاق البيانات"
          : stationChanged
            ? "نقل تشغيلي بين المحطات مع الحفاظ على سجل العمليات التاريخية"
            : "تحديث إداري لبيانات الحساب");

      const prevStationName =
        stations.find((s) => s.stationCode === target.assignedStationCode)
          ?.stationNameAr ?? "غير مرتبط";
      const nextStationName =
        validation.resolvedStation?.stationNameAr ?? "غير مرتبط";
      const prevDistName =
        commercialAccounts.find((a) => a.accountId === target.linkedDistributorId)
          ?.displayName ?? "غير مرتبط";
      const nextDistName =
        validation.resolvedDistributor?.displayName ?? "غير مرتبط";
      const prevCustName =
        commercialAccounts.find((a) => a.accountId === target.linkedCustomerId)
          ?.displayName ?? "غير مرتبط";
      const nextCustName =
        validation.resolvedCustomer?.displayName ?? "غير مرتبط";

      await prisma.$transaction(async (tx) => {
        await tx.iamUser.update({
          where: { id: target.id },
          data: {
            fullName: payload.fullName.trim(),
            mobile: validation.normalizedMobile!.displayLocal,
            normalizedMobile: validation.normalizedMobile!.normalized,
            email: payload.email?.trim() || null,
            roleId: payload.roleId,
            accountType: validation.accountType,
            assignedStationId: validation.resolvedStation?.stationId ?? null,
            assignedStationCode: validation.resolvedStation?.stationCode ?? null,
            linkedDistributorId: validation.resolvedDistributor?.accountId ?? null,
            linkedCustomerId: validation.resolvedCustomer?.accountId ?? null,
            salesScopeId: nextSalesScope,
            notesAr: payload.notesAr?.trim() || null,
            lastRoleChangeAt: roleChanged ? now : target.lastRoleChangeAt,
            // NEVER modify lastLoginAt on profile/role edits (Section 35)!
          },
        });

        await syncIamUserToLegacyAuthUser(tx, {
          previousMobile: target.normalizedMobile,
          previousEmail: target.email,
          normalizedMobile: validation.normalizedMobile!.normalized,
          email: payload.email?.trim() || null,
          fullName: payload.fullName.trim(),
          roleId: payload.roleId,
          isActive: target.status !== "disabled",
        });

        // Reconcile current bindings: close old incompatible/changed bindings & insert new current binding
        if (roleChanged || stationChanged || distChanged || custChanged) {
          await tx.iamUserBinding.updateMany({
            where: { userRecordId: target.id, isCurrent: true },
            data: {
              isCurrent: false,
              activeUntil: now,
            },
          });

          if (validation.resolvedStation) {
            await tx.iamUserBinding.create({
              data: {
                bindingId: makeUniqueCode("BND"),
                userRecordId: target.id,
                userId: target.userId,
                bindingType: "STATION",
                entityId: validation.resolvedStation.stationId,
                entityCode: validation.resolvedStation.stationCode,
                entityNameAr: validation.resolvedStation.stationNameAr,
                activeFrom: now,
                activeUntil: null,
                isCurrent: true,
                assignedBy: actorDef.defaultActorName,
                changeReasonAr: reasonAr,
                source: "LIVE",
              },
            });
          } else if (validation.resolvedDistributor) {
            await tx.iamUserBinding.create({
              data: {
                bindingId: makeUniqueCode("BND"),
                userRecordId: target.id,
                userId: target.userId,
                bindingType: "DISTRIBUTOR",
                entityId: validation.resolvedDistributor.accountId,
                entityCode: validation.resolvedDistributor.accountId,
                entityNameAr: validation.resolvedDistributor.displayName,
                activeFrom: now,
                activeUntil: null,
                isCurrent: true,
                assignedBy: actorDef.defaultActorName,
                changeReasonAr: reasonAr,
                source: "LIVE",
              },
            });
          } else if (validation.resolvedCustomer) {
            await tx.iamUserBinding.create({
              data: {
                bindingId: makeUniqueCode("BND"),
                userRecordId: target.id,
                userId: target.userId,
                bindingType: "CUSTOMER",
                entityId: validation.resolvedCustomer.accountId,
                entityCode: validation.resolvedCustomer.accountId,
                entityNameAr: validation.resolvedCustomer.displayName,
                activeFrom: now,
                activeUntil: null,
                isCurrent: true,
                assignedBy: actorDef.defaultActorName,
                changeReasonAr: reasonAr,
                source: "LIVE",
              },
            });
          } else if (nextSalesScope) {
            await tx.iamUserBinding.create({
              data: {
                bindingId: makeUniqueCode("BND"),
                userRecordId: target.id,
                userId: target.userId,
                bindingType: "SALES_SCOPE",
                entityId: nextSalesScope,
                entityCode: nextSalesScope,
                entityNameAr: `نطاق مبيعات ${payload.fullName.trim()}`,
                activeFrom: now,
                activeUntil: null,
                isCurrent: true,
                assignedBy: actorDef.defaultActorName,
                changeReasonAr: reasonAr,
                source: "LIVE",
              },
            });
          }
        }

        // Write granular audit events
        const auditRows: Array<{
          action: IamAuditActionType;
          prev: string | null;
          next: string | null;
        }> = [];

        if (roleChanged) {
          auditRows.push({
            action: "ROLE_CHANGED",
            prev: IAM_ROLES[target.roleId as IamRoleKey]?.nameAr ?? target.roleId,
            next: IAM_ROLES[payload.roleId].nameAr,
          });
        }
        if (stationChanged && payload.roleId === "station_worker") {
          auditRows.push({
            action: target.assignedStationCode ? "STATION_CHANGED" : "STATION_ASSIGNED",
            prev: prevStationName,
            next: nextStationName,
          });
        }
        if (distChanged && payload.roleId === "distributor") {
          auditRows.push({
            action: "DISTRIBUTOR_BOUND",
            prev: prevDistName,
            next: nextDistName,
          });
        }
        if (custChanged && payload.roleId === "customer") {
          auditRows.push({
            action: "CUSTOMER_BOUND",
            prev: prevCustName,
            next: nextCustName,
          });
        }
        if (nameChanged) {
          auditRows.push({
            action: "NAME_UPDATED",
            prev: target.fullName,
            next: payload.fullName.trim(),
          });
        }
        if (mobileChanged) {
          auditRows.push({
            action: "MOBILE_UPDATED",
            prev: target.mobile,
            next: validation.normalizedMobile!.displayLocal,
          });
        }
        if (auditRows.length === 0) {
          auditRows.push({
            action: "USER_UPDATED",
            prev: "بيانات الحساب السابقة",
            next: "تم تحديث الملاحظات/البيانات التعريفية",
          });
        }

        for (const row of auditRows) {
          await tx.iamAuditEvent.create({
            data: {
              eventId: makeUniqueCode("IAM-AUD"),
              targetUserRecordId: target.id,
              targetUserId: target.userId,
              targetUserName: payload.fullName.trim(),
              targetUserRole: payload.roleId,
              action: row.action,
              actorId: actorDef.defaultActorId,
              actorName: actorDef.defaultActorName,
              actorRole: actingRole,
              previousValueAr: row.prev,
              nextValueAr: row.next,
              reasonAr,
              sessionRef: null,
              detailsJson: Prisma.JsonNull,
              source: "LIVE",
            },
          });
        }
      });

      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        affectedUserId: target.userId,
        messageAr: roleChanged
          ? `تم تحديث دور ${payload.fullName.trim()} إلى «${IAM_ROLES[payload.roleId].nameAr}» وإعادة تقييم الصلاحيات والارتباطات.`
          : stationChanged && payload.roleId === "station_worker"
            ? `تم نقل العامل ${payload.fullName.trim()} إلى محطة «${nextStationName}» مع الاحتفاظ الكامل بسجل عملياته السابقة.`
            : `تم حفظ تحديثات الحساب (${target.userId}) وتوثيقها في سجل التدقيق.`,
      };
    }

    // -------------------------------------------------------------------------
    // 3. PASSWORD RESET (One-time CSPRNG credential, never saved plaintext)
    // -------------------------------------------------------------------------
    case "RESET_PASSWORD": {
      const target = await prisma.iamUser.findUnique({
        where: { userId: payload.targetUserId },
      });
      if (!target) {
        throw new IamUsersServiceError("الحساب غير موجود.", 404, "USER_NOT_FOUND");
      }
      await requirePerm(perms.canResetPasswords, "إعادة تعيين كلمة المرور", {
        userId: target.userId,
        fullName: target.fullName,
        roleId: target.roleId as IamRoleKey,
      });

      if (target.status === "disabled") {
        throw new IamUsersServiceError(
          "لا يمكن إصدار كلمة مرور مؤقتة لحساب معطل. أعد تفعيل الحساب أولاً وفق السياسة المعتمدة.",
          409,
          "ACCOUNT_DISABLED"
        );
      }

      if (
        roleHasAdminManagement(target.roleId as IamRoleKey) &&
        !payload.confirmSensitiveAdminReset
      ) {
        throw new IamUsersServiceError(
          "إعادة تعيين كلمة مرور حساب إداري حساس تتطلب تأكيداً إضافياً صريحاً.",
          400,
          "ADMIN_RESET_CONFIRMATION_REQUIRED"
        );
      }

      if (payload.idempotencyKey) {
        const existingReset = await prisma.iamPasswordResetEvent.findUnique({
          where: { idempotencyKey: payload.idempotencyKey },
        });
        if (existingReset) {
          const workspace = await getIamUsersWorkspace(actingRole);
          return {
            workspace,
            affectedUserId: target.userId,
            messageAr: "تم تنفيذ طلب إعادة التعيين مسبقاً دون إصدار رمزين متنافسين.",
          };
        }
      }

      const oneTimeTempPassword = generateSecureDemoTempPassword();
      const hashedTemp = hashPassword(oneTimeTempPassword);
      const resetId = makeUniqueCode("RST");
      const reasonAr =
        payload.reasonAr?.trim() || "طلب إعادة تعيين كلمة المرور عبر الإدارة";

      await prisma.$transaction(async (tx) => {
        await tx.iamPasswordResetEvent.updateMany({
          where: { userRecordId: target.id, status: "pending_change" },
          data: { status: "superseded" },
        });

        await tx.iamPasswordResetEvent.create({
          data: {
            resetId,
            idempotencyKey: payload.idempotencyKey ?? null,
            userRecordId: target.id,
            userId: target.userId,
            requestedById: actorDef.defaultActorId,
            requestedByName: actorDef.defaultActorName,
            requestedByRole: actingRole,
            status: "pending_change",
            reasonAr,
            source: "LIVE",
          },
        });

        await tx.iamUser.update({
          where: { id: target.id },
          data: {
            mustChangePassword: true,
            tempPasswordHash: hashedTemp,
            tempPasswordIssuedAt: now,
            lastPasswordResetAt: now,
            // NEVER modify lastLoginAt!
          },
        });

        // Immediately revoke active live sessions & sync password hash on legacy User row
        await tx.iamUserSession.updateMany({
          where: { userRecordId: target.id, status: "active", isSimulated: false },
          data: {
            status: "revoked",
            revokedAt: now,
            revokedBy: actorDef.defaultActorName,
            revocationReasonAr: `إبطال تلقائي عند إعادة تعيين كلمة المرور (${resetId})`,
          },
        });

        await syncIamUserToLegacyAuthUser(tx, {
          normalizedMobile: target.normalizedMobile,
          email: target.email,
          fullName: target.fullName,
          roleId: target.roleId as IamRoleKey,
          isActive: target.status !== "disabled",
          passwordHash: hashedTemp,
        });

        await tx.iamAuditEvent.create({
          data: {
            eventId: makeUniqueCode("IAM-AUD"),
            targetUserRecordId: target.id,
            targetUserId: target.userId,
            targetUserName: target.fullName,
            targetUserRole: target.roleId,
            action: "PASSWORD_RESET",
            actorId: actorDef.defaultActorId,
            actorName: actorDef.defaultActorName,
            actorRole: actingRole,
            previousValueAr: target.mustChangePassword
              ? "يحتاج لتغيير كلمة المرور"
              : "بيانات دخول سابقة (أُلغيت صلاحية المؤقتة السابقة)",
            nextValueAr: `مطلوب تغيير كلمة المرور عند الدخول القادم (مرجع ${resetId})`,
            reasonAr: `${reasonAr} — لا تُسجل القيمة المؤقتة في السجل.`,
            sessionRef: resetId,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
          },
        });
      });

      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        affectedUserId: target.userId,
        oneTimeTempPassword,
        tempPasswordWarningAr:
          "تم إلغاء صلاحية أي كلمة مؤقتة سابقة وتشفير الجديدة (scrypt). لا يتم إرسال رسالة SMS أو بريد إلكتروني تلقائياً؛ تُعرض القيمة لمرة واحدة فقط وتختفي عند الإغلاق.",
        messageAr: `تم تنفيذ إعادة تعيين كلمة المرور للحساب ${target.fullName} وإلزامه بالتغيير عند أول دخول.`,
      };
    }

    // -------------------------------------------------------------------------
    // 4. SIMULATE COMPLETE ACTIVATION (Section 13 — clearly labeled simulation)
    // -------------------------------------------------------------------------
    case "SIMULATE_COMPLETE_ACTIVATION": {
      const target = await prisma.iamUser.findUnique({
        where: { userId: payload.targetUserId },
      });
      if (!target) {
        throw new IamUsersServiceError("الحساب غير موجود.", 404, "USER_NOT_FOUND");
      }
      await requirePerm(perms.canManageUsers, "محاكاة اكتمال تفعيل الحساب", {
        userId: target.userId,
        fullName: target.fullName,
        roleId: target.roleId as IamRoleKey,
      });

      if (target.status === "disabled") {
        throw new IamUsersServiceError(
          "لا يمكن تفعيل حساب معطل عبر محاكاة أول دخول. استخدم إجراء إعادة التفعيل.",
          409,
          "ACCOUNT_DISABLED"
        );
      }
      if (target.status === "active" && !target.mustChangePassword) {
        throw new IamUsersServiceError(
          "الحساب مفعّل بالفعل ولا يتطلب تغيير كلمة مرور مؤقتة.",
          409,
          "ALREADY_ACTIVE"
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.iamUser.update({
          where: { id: target.id },
          data: {
            status: "active",
            mustChangePassword: false,
            tempPasswordHash: null,
            activatedAt: now,
            // Do NOT fabricate a real login timestamp (Section 45)!
          },
        });

        await tx.iamPasswordResetEvent.updateMany({
          where: { userRecordId: target.id, status: "pending_change" },
          data: { status: "completed", completedAt: now },
        });

        await tx.iamAuditEvent.create({
          data: {
            eventId: makeUniqueCode("IAM-AUD"),
            targetUserRecordId: target.id,
            targetUserId: target.userId,
            targetUserName: target.fullName,
            targetUserRole: target.roleId,
            action: "ACTIVATION_COMPLETED",
            actorId: actorDef.defaultActorId,
            actorName: actorDef.defaultActorName,
            actorRole: actingRole,
            previousValueAr:
              target.status === "pending_activation"
                ? "بانتظار التفعيل (mustChangePassword = true)"
                : "نشط (يتطلب تغيير كلمة المرور)",
            nextValueAr: "نشط (اكتملت محاكاة التفعيل وأُلغيت كلمة المرور المؤقتة)",
            reasonAr: "محاكاة إدارية لاكتمال التفعيل وتعيين كلمة مرور جديدة (لا تمثل دخولاً فعلياً).",
            sessionRef: null,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
          },
        });
      });

      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        affectedUserId: target.userId,
        messageAr: `اكتملت محاكاة تفعيل الحساب ${target.fullName} وأُبطلت كلمة المرور المؤقتة.`,
      };
    }

    // -------------------------------------------------------------------------
    // 5. DISABLE ACCOUNT (Never delete! Mandatory reason + Last Admin Protection + Revoke Sessions)
    // -------------------------------------------------------------------------
    case "DISABLE_USER": {
      const target = await prisma.iamUser.findUnique({
        where: { userId: payload.targetUserId },
        include: { sessions: { where: { status: "active" } } },
      });
      if (!target) {
        throw new IamUsersServiceError("الحساب غير موجود.", 404, "USER_NOT_FOUND");
      }
      await requirePerm(perms.canDisableAccounts, "تعطيل حساب مستخدم", {
        userId: target.userId,
        fullName: target.fullName,
        roleId: target.roleId as IamRoleKey,
      });

      if (target.status === "disabled") {
        throw new IamUsersServiceError("الحساب معطل بالفعل.", 409, "ALREADY_DISABLED");
      }

      const reasonPreset = IAM_DISABLE_REASONS.find(
        (r) => r.code === payload.reasonCode
      );
      if (!reasonPreset) {
        throw new IamUsersServiceError("سبب التعطيل إلزامي.", 400, "REASON_REQUIRED");
      }
      const detailsTrimmed = (payload.reasonDetailsAr ?? "").trim();
      if (payload.reasonCode === "OTHER" && detailsTrimmed.length < 3) {
        throw new IamUsersServiceError(
          "عند اختيار «سبب آخر» يجب كتابة توضيح واضح لسبب تعطيل الحساب.",
          400,
          "OTHER_REASON_REQUIRED"
        );
      }

      const finalReasonAr =
        payload.reasonCode === "OTHER"
          ? detailsTrimmed
          : detailsTrimmed
            ? `${reasonPreset.labelAr} — ${detailsTrimmed}`
            : reasonPreset.labelAr;

      // Enforce Last Administrator Protection & self-disable guard!
      const allUsersLean = await prisma.iamUser.findMany({
        select: { userId: true, roleId: true, status: true },
      });
      const guard = checkLastAdminProtection({
        users: allUsersLean.map((u) => ({
          userId: u.userId,
          roleId: u.roleId as IamRoleKey,
          status: u.status as IamUserStatus,
        })),
        targetUserId: target.userId,
        operation: "DISABLE",
        actingUserId: actorDef.defaultActorId,
      });
      if (guard.blocked) {
        throw new IamUsersServiceError(
          guard.messageAr ?? "لا يمكن تعطيل هذا الحساب الإداري.",
          409,
          guard.isSelfAction ? "SELF_DISABLE_BLOCKED" : "LAST_ADMIN_PROTECTED"
        );
      }

      const activeSessionsToRevoke = target.sessions.length;
      const sessionRefs = target.sessions.map((s) => s.sessionId).join(", ") || null;

      await prisma.$transaction(async (tx) => {
        await tx.iamUser.update({
          where: { id: target.id },
          data: {
            status: "disabled",
            disabledAt: now,
            disabledBy: actorDef.defaultActorName,
            disabledReasonCode: payload.reasonCode,
            disabledReasonAr: finalReasonAr,
          },
        });

        await syncIamUserToLegacyAuthUser(tx, {
          normalizedMobile: target.normalizedMobile,
          email: target.email,
          fullName: target.fullName,
          roleId: target.roleId as IamRoleKey,
          isActive: false,
        });

        if (activeSessionsToRevoke > 0) {
          await tx.iamUserSession.updateMany({
            where: { userRecordId: target.id, status: "active" },
            data: {
              status: "revoked",
              revokedAt: now,
              revokedBy: actorDef.defaultActorName,
              revocationReasonAr: `إبطال تلقائي عند تعطيل الحساب (${finalReasonAr})`,
            },
          });
        }

        await tx.iamAuditEvent.create({
          data: {
            eventId: makeUniqueCode("IAM-AUD"),
            idempotencyKey: payload.idempotencyKey ?? null,
            targetUserRecordId: target.id,
            targetUserId: target.userId,
            targetUserName: target.fullName,
            targetUserRole: target.roleId,
            action: "USER_DISABLED",
            actorId: actorDef.defaultActorId,
            actorName: actorDef.defaultActorName,
            actorRole: actingRole,
            previousValueAr: target.status === "active" ? "نشط" : "بانتظار التفعيل",
            nextValueAr: `معطل (أُبطلت ${activeSessionsToRevoke} جلسة تجريبية — السجلات التاريخية محفوظة)`,
            reasonAr: finalReasonAr,
            sessionRef: sessionRefs,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
          },
        });
      });

      await recordFactoryActivitySafe({
        eventType: "IAM_USER_DISABLED",
        titleAr: `تعطيل حساب (${target.userId})`,
        descriptionAr: `تم تعطيل حساب ${target.fullName} (${finalReasonAr}) وإبطال ${activeSessionsToRevoke} جلسة تجريبية مع حفظ التاريخ.`,
        actorName: actorDef.defaultActorName,
        actorRole: actorDef.nameAr,
      });

      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        affectedUserId: target.userId,
        messageAr: `تم تعطيل الحساب وإبطال جلساته التجريبية (${activeSessionsToRevoke}) في بيانات النظام مع الإبقاء على كامل السجل التاريخي.`,
      };
    }

    // -------------------------------------------------------------------------
    // 6. REACTIVATE ACCOUNT (Does NOT restore old sessions; requires fresh sign-in)
    // -------------------------------------------------------------------------
    case "REACTIVATE_USER": {
      const target = await prisma.iamUser.findUnique({
        where: { userId: payload.targetUserId },
      });
      if (!target) {
        throw new IamUsersServiceError("الحساب غير موجود.", 404, "USER_NOT_FOUND");
      }
      await requirePerm(perms.canDisableAccounts, "إعادة تفعيل حساب معطل", {
        userId: target.userId,
        fullName: target.fullName,
        roleId: target.roleId as IamRoleKey,
      });

      if (target.status !== "disabled") {
        throw new IamUsersServiceError("الحساب ليس في حالة معطل.", 409, "NOT_DISABLED");
      }

      // Re-validate role & bindings before reactivating (Section 31)
      const check = validateRoleBindings(
        {
          fullName: target.fullName,
          mobile: target.normalizedMobile,
          roleId: target.roleId as IamRoleKey,
          assignedStationId: target.assignedStationId,
          assignedStationCode: target.assignedStationCode as CatalogStation5Code | null,
          linkedDistributorId: target.linkedDistributorId,
          linkedCustomerId: target.linkedCustomerId,
        },
        stations,
        commercialAccounts
      );
      if (!check.valid) {
        throw new IamUsersServiceError(
          `تعذرت إعادة التفعيل قبل تصحيح الارتباطات: ${check.errors[0]}`,
          409,
          "BINDINGS_INVALID"
        );
      }

      const requireChange = payload.requirePasswordChange !== false;
      const reasonAr =
        payload.reasonAr?.trim() || "إعادة تفعيل الحساب بقرار إداري مخوّل";

      await prisma.$transaction(async (tx) => {
        await tx.iamUser.update({
          where: { id: target.id },
          data: {
            status: "active",
            mustChangePassword: requireChange,
            activatedAt: now,
            // Keep disabledAt/disabledReasonAr in audit history; clear active disabled marker only or keep note?
            // Keeping disabledReasonAr on record isn't confusing if status is active, better preserve previous disable info in audit events and clear active lock fields.
            disabledAt: null,
            disabledBy: null,
            disabledReasonCode: null,
            disabledReasonAr: null,
            // NEVER restore revoked sessions & NEVER fabricate lastLoginAt!
          },
        });

        await syncIamUserToLegacyAuthUser(tx, {
          normalizedMobile: target.normalizedMobile,
          email: target.email,
          fullName: target.fullName,
          roleId: target.roleId as IamRoleKey,
          isActive: true,
        });

        await tx.iamAuditEvent.create({
          data: {
            eventId: makeUniqueCode("IAM-AUD"),
            idempotencyKey: payload.idempotencyKey ?? null,
            targetUserRecordId: target.id,
            targetUserId: target.userId,
            targetUserName: target.fullName,
            targetUserRole: target.roleId,
            action: "USER_REACTIVATED",
            actorId: actorDef.defaultActorId,
            actorName: actorDef.defaultActorName,
            actorRole: actingRole,
            previousValueAr: `معطل (${target.disabledReasonAr ?? "تعطيل سابق"})`,
            nextValueAr: requireChange
              ? "نشط — لم تُستعد الجلسات السابقة ويتطلب تسجيل دخول وتعيين كلمة مرور جديدة"
              : "نشط — لم تُستعد الجلسات السابقة ويتطلب تسجيل دخول جديد",
            reasonAr,
            sessionRef: null,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
          },
        });
      });

      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        affectedUserId: target.userId,
        messageAr: `تمت إعادة تفعيل الحساب ${target.fullName} دون استعادة أي جلسة قديمة؛ سيتعين تسجيل دخول جديد.`,
      };
    }

    // -------------------------------------------------------------------------
    // 7. REVOKE SINGLE SESSION
    // -------------------------------------------------------------------------
    case "REVOKE_SESSION": {
      const session = await prisma.iamUserSession.findUnique({
        where: { sessionId: payload.sessionId },
        include: { user: true },
      });
      if (!session) {
        throw new IamUsersServiceError("الجلسة غير موجودة.", 404, "SESSION_NOT_FOUND");
      }
      await requirePerm(perms.canRevokeSessions, "إبطال جلسة مستخدم", {
        userId: session.user.userId,
        fullName: session.user.fullName,
        roleId: session.user.roleId as IamRoleKey,
      });

      if (session.status !== "active") {
        throw new IamUsersServiceError(
          "هذه الجلسة مبطلة أو منتهية بالفعل ولا يمكن إبطالها مجدداً.",
          409,
          "SESSION_NOT_ACTIVE"
        );
      }

      const reasonAr =
        payload.reasonAr?.trim() || "إبطال جلسة فردية بواسطة الإدارة";

      await prisma.$transaction(async (tx) => {
        await tx.iamUserSession.update({
          where: { id: session.id },
          data: {
            status: "revoked",
            revokedAt: now,
            revokedBy: actorDef.defaultActorName,
            revocationReasonAr: reasonAr,
          },
        });

        await tx.iamAuditEvent.create({
          data: {
            eventId: makeUniqueCode("IAM-AUD"),
            targetUserRecordId: session.user.id,
            targetUserId: session.user.userId,
            targetUserName: session.user.fullName,
            targetUserRole: session.user.roleId,
            action: "SESSION_REVOKED",
            actorId: actorDef.defaultActorId,
            actorName: actorDef.defaultActorName,
            actorRole: actingRole,
            previousValueAr: `جلسة تجريبية نشطة (${session.sessionId})`,
            nextValueAr: `جلسة مبطلة (${session.deviceLabelAr})`,
            reasonAr,
            sessionRef: session.sessionId,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
          },
        });
      });

      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        affectedUserId: session.user.userId,
        messageAr: `تم إبطال الجلسة التجريبية (${session.sessionId}) في بيانات المحاكاة مع بقاء حالة الحساب كما هي.`,
      };
    }

    // -------------------------------------------------------------------------
    // 8. REVOKE ALL SESSIONS (Independent of disabling account, Section 34)
    // -------------------------------------------------------------------------
    case "REVOKE_ALL_SESSIONS": {
      const target = await prisma.iamUser.findUnique({
        where: { userId: payload.targetUserId },
        include: { sessions: { where: { status: "active" } } },
      });
      if (!target) {
        throw new IamUsersServiceError("الحساب غير موجود.", 404, "USER_NOT_FOUND");
      }
      await requirePerm(perms.canRevokeSessions, "إنهاء جميع جلسات المستخدم", {
        userId: target.userId,
        fullName: target.fullName,
        roleId: target.roleId as IamRoleKey,
      });

      if (target.sessions.length === 0) {
        throw new IamUsersServiceError(
          `لا توجد جلسات تجريبية نشطة للحساب ${target.fullName} حالياً؛ لم يتم تسجيل إبطال مكرر.`,
          409,
          "NO_ACTIVE_SESSIONS"
        );
      }

      const count = target.sessions.length;
      const refs = target.sessions.map((s) => s.sessionId).join(", ");
      const reasonAr =
        payload.reasonAr?.trim() || "إجراء أمني احترازي لإنهاء جميع الجلسات النشطة";

      await prisma.$transaction(async (tx) => {
        await tx.iamUserSession.updateMany({
          where: { userRecordId: target.id, status: "active" },
          data: {
            status: "revoked",
            revokedAt: now,
            revokedBy: actorDef.defaultActorName,
            revocationReasonAr: reasonAr,
          },
        });

        await tx.iamAuditEvent.create({
          data: {
            eventId: makeUniqueCode("IAM-AUD"),
            idempotencyKey: payload.idempotencyKey ?? null,
            targetUserRecordId: target.id,
            targetUserId: target.userId,
            targetUserName: target.fullName,
            targetUserRole: target.roleId,
            action: "ALL_SESSIONS_REVOKED",
            actorId: actorDef.defaultActorId,
            actorName: actorDef.defaultActorName,
            actorRole: actingRole,
            previousValueAr: `${count} جلسة تجريبية نشطة`,
            nextValueAr: "0 جلسات نشطة (الحساب والدور لم يتغيرا)",
            reasonAr,
            sessionRef: refs,
            detailsJson: Prisma.JsonNull,
            source: "LIVE",
          },
        });
      });

      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        affectedUserId: target.userId,
        messageAr: `تم إبطال جميع الجلسات التجريبية النشطة (${count}) للحساب ${target.fullName} دون تعطيل الحساب أو تغيير دوره.`,
      };
    }

    // -------------------------------------------------------------------------
    // 9. EXPORT JSON (Strictly zero secrets! Optional privacy-lightweight mode)
    // -------------------------------------------------------------------------
    case "EXPORT_JSON": {
      await requirePerm(perms.canExportData, "تصدير بيانات المستخدمين والصلاحيات");

      const workspace = await getIamUsersWorkspace(actingRole);
      const mode = payload.mode === "LIGHTWEIGHT_PRIVACY" ? "LIGHTWEIGHT_PRIVACY" : "STANDARD";

      const allBindings = workspace.users.flatMap((u) => u.bindings);

      const exportBundle: IamExportBundle = {
        schemaVersion: IAM_USERS_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        exportMode: mode,
        containsSecrets: false,
        securityNoteAr:
          "هذا الملف الإداري خالٍ تماماً من كلمات المرور أو كلمات المرور المؤقتة أو رموز إعادة التعيين أو أسرار الجلسات. الجلسات المدرجة في demoSessions وصفية تجريبية فقط.",
        users: workspace.users.map((u) => ({
          userId: u.userId,
          fullName: u.fullName,
          mobile: mode === "LIGHTWEIGHT_PRIVACY" ? u.maskedMobile : u.mobile,
          ...(mode === "STANDARD" ? { normalizedMobile: u.normalizedMobile } : {}),
          roleId: u.roleId,
          accountType: u.accountType,
          status: u.status,
          mustChangePassword: u.mustChangePassword,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
          lastLoginAt: u.lastLoginAt,
          assignedStationId: u.assignedStationId,
          assignedStationCode: u.assignedStationCode,
          linkedCustomerId: u.linkedCustomerId,
          linkedDistributorId: u.linkedDistributorId,
          salesScopeId: u.salesScopeId,
          createdBy: u.createdBy,
          disabledAt: u.disabledAt,
          disabledBy: u.disabledBy,
          disabledReasonCode: u.disabledReasonCode,
          disabledReasonAr: u.disabledReasonAr,
          notesAr: mode === "LIGHTWEIGHT_PRIVACY" ? null : u.notesAr,
        })),
        roles: IAM_ROLE_ORDER.map((rid) => ({
          roleId: rid,
          nameAr: IAM_ROLES[rid].nameAr,
          accountType: IAM_ROLES[rid].accountType,
          scopePolicyAr: IAM_ROLES[rid].scopePolicyAr,
        })),
        permissions: IAM_PERMISSIONS.map((p) => ({
          permissionId: p.permissionId,
          category: p.category,
          nameAr: p.nameAr,
          sensitivity: p.sensitivity,
        })),
        bindings: allBindings,
        stations: workspace.stations,
        commercialAccounts: workspace.commercialAccounts,
        demoSessions: workspace.sessions,
        auditEvents: workspace.auditEvents,
      };

      return {
        workspace,
        exportBundle,
        messageAr:
          mode === "LIGHTWEIGHT_PRIVACY"
            ? "تم تجهيز ملف JSON إداري مخفف الخصوصية (بأرقام جوال مقنّعة ودون أي أسرار)."
            : "تم تجهيز ملف تصدير المستخدمين والأدوار JSON دون أي كلمات مرور أو أسرار.",
      };
    }

    // -------------------------------------------------------------------------
    // 10. IMPORT JSON (Strict validation, zero silent overwrite, zero duplicate audit rows)
    // -------------------------------------------------------------------------
    case "IMPORT_JSON": {
      await requirePerm(perms.canImportData, "استيراد بيانات المستخدمين JSON");

      const [existingUsers, existingAuditRows, existingSessionRows] =
        await Promise.all([
          prisma.iamUser.findMany({
            select: {
              id: true,
              userId: true,
              normalizedMobile: true,
              roleId: true,
              status: true,
            },
          }),
          prisma.iamAuditEvent.findMany({ select: { eventId: true } }),
          prisma.iamUserSession.findMany({ select: { sessionId: true } }),
        ]);

      const existingAuditIds = new Set(existingAuditRows.map((a) => a.eventId));
      const existingSessionIds = new Set(existingSessionRows.map((s) => s.sessionId));

      const validation = validateUsersImportJson({
        rawJsonText: payload.rawJsonText,
        existingUsers: existingUsers.map((u) => ({
          userId: u.userId,
          normalizedMobile: u.normalizedMobile,
          roleId: u.roleId as IamRoleKey,
          status: u.status as IamUserStatus,
        })),
        existingAuditEventIds: existingAuditIds,
        existingSessionIds,
        stations,
        accounts: commercialAccounts,
      });

      if (!validation.valid || !validation.parsedBundle) {
        throw new IamUsersServiceError(
          validation.errors[0] ??
            validation.conflicts[0] ??
            "فشل التحقق من ملف الاستيراد.",
          400,
          "IMPORT_VALIDATION_FAILED",
          {
            errors: validation.errors,
            conflicts: validation.conflicts,
            warnings: validation.warnings,
          }
        );
      }

      const bundle = validation.parsedBundle;
      const existingIdMap = new Map(existingUsers.map((u) => [u.userId, u.id]));
      let insertedUsers = 0;
      let insertedSessions = 0;
      let insertedAudit = 0;

      await prisma.$transaction(async (tx) => {
        for (const u of bundle.users) {
          if (existingIdMap.has(u.userId)) continue;
          const mobileSource = u.normalizedMobile || u.mobile;
          const parsedMob = normalizeSaudiMobile(mobileSource);
          if (!parsedMob) continue;

          const created = await tx.iamUser.create({
            data: {
              userId: u.userId,
              fullName: u.fullName,
              mobile: parsedMob.displayLocal,
              normalizedMobile: parsedMob.normalized,
              roleId: u.roleId,
              accountType: IAM_ROLES[u.roleId].accountType,
              status: u.status,
              mustChangePassword: Boolean(u.mustChangePassword),
              tempPasswordHash: null,
              assignedStationId: u.assignedStationId ?? null,
              assignedStationCode: u.assignedStationCode ?? null,
              linkedCustomerId: u.linkedCustomerId ?? null,
              linkedDistributorId: u.linkedDistributorId ?? null,
              salesScopeId: u.salesScopeId ?? null,
              notesAr: u.notesAr ?? null,
              lastLoginAt: u.lastLoginAt ? new Date(u.lastLoginAt) : null,
              createdBy: u.createdBy || actorDef.defaultActorName,
              disabledAt: u.disabledAt ? new Date(u.disabledAt) : null,
              disabledBy: u.disabledBy ?? null,
              disabledReasonCode: u.disabledReasonCode ?? null,
              disabledReasonAr: u.disabledReasonAr ?? null,
              source: "IMPORTED_JSON",
            },
          });
          existingIdMap.set(u.userId, created.id);
          insertedUsers += 1;

          // Bindings for newly imported user
          if (u.assignedStationId && u.assignedStationCode) {
            const st = stations.find((s) => s.stationCode === u.assignedStationCode);
            await tx.iamUserBinding.create({
              data: {
                bindingId: makeUniqueCode("BND"),
                userRecordId: created.id,
                userId: u.userId,
                bindingType: "STATION",
                entityId: u.assignedStationId,
                entityCode: u.assignedStationCode,
                entityNameAr: st?.stationNameAr ?? u.assignedStationCode,
                activeFrom: now,
                isCurrent: true,
                assignedBy: actorDef.defaultActorName,
                changeReasonAr: "استيراد بيانات مستخدمين JSON",
                source: "IMPORTED_JSON",
              },
            });
          } else if (u.linkedDistributorId) {
            const acc = commercialAccounts.find((a) => a.accountId === u.linkedDistributorId);
            await tx.iamUserBinding.create({
              data: {
                bindingId: makeUniqueCode("BND"),
                userRecordId: created.id,
                userId: u.userId,
                bindingType: "DISTRIBUTOR",
                entityId: u.linkedDistributorId,
                entityCode: u.linkedDistributorId,
                entityNameAr: acc?.displayName ?? u.linkedDistributorId,
                activeFrom: now,
                isCurrent: true,
                assignedBy: actorDef.defaultActorName,
                changeReasonAr: "استيراد بيانات مستخدمين JSON",
                source: "IMPORTED_JSON",
              },
            });
          } else if (u.linkedCustomerId) {
            const acc = commercialAccounts.find((a) => a.accountId === u.linkedCustomerId);
            await tx.iamUserBinding.create({
              data: {
                bindingId: makeUniqueCode("BND"),
                userRecordId: created.id,
                userId: u.userId,
                bindingType: "CUSTOMER",
                entityId: u.linkedCustomerId,
                entityCode: u.linkedCustomerId,
                entityNameAr: acc?.displayName ?? u.linkedCustomerId,
                activeFrom: now,
                isCurrent: true,
                assignedBy: actorDef.defaultActorName,
                changeReasonAr: "استيراد بيانات مستخدمين JSON",
                source: "IMPORTED_JSON",
              },
            });
          }
        }

        // Insert only non-duplicate demo sessions belonging to known users
        for (const s of bundle.demoSessions ?? []) {
          if (existingSessionIds.has(s.sessionId)) continue;
          const userRecId = existingIdMap.get(s.userId);
          if (!userRecId) continue;
          await tx.iamUserSession.create({
            data: {
              sessionId: s.sessionId,
              userRecordId: userRecId,
              userId: s.userId,
              deviceLabelAr: s.deviceLabelAr || "جلسة مستوردة (محاكاة)",
              clientSummaryAr: s.clientSummaryAr || "بيانات استيراد JSON",
              ipHint: s.ipHint ?? null,
              isSimulated: true,
              status: s.status || "revoked",
              createdAt: s.createdAt ? new Date(s.createdAt) : now,
              lastActivityAt: s.lastActivityAt ? new Date(s.lastActivityAt) : now,
              revokedAt: s.revokedAt ? new Date(s.revokedAt) : null,
              revokedBy: s.revokedBy ?? null,
              revocationReasonAr: s.revocationReasonAr ?? null,
              source: "IMPORTED_JSON",
            },
          });
          existingSessionIds.add(s.sessionId);
          insertedSessions += 1;
        }

        // Insert only non-duplicate audit events
        for (const ev of bundle.auditEvents ?? []) {
          if (existingAuditIds.has(ev.eventId)) continue;
          await tx.iamAuditEvent.create({
            data: {
              eventId: ev.eventId,
              targetUserRecordId: existingIdMap.get(ev.targetUserId) ?? null,
              targetUserId: ev.targetUserId,
              targetUserName: ev.targetUserName,
              targetUserRole: ev.targetUserRole,
              action: ev.action,
              actorId: ev.actorId,
              actorName: ev.actorName,
              actorRole: ev.actorRole,
              previousValueAr: ev.previousValueAr ?? null,
              nextValueAr: ev.nextValueAr ?? null,
              reasonAr: ev.reasonAr ?? null,
              sessionRef: ev.sessionRef ?? null,
              detailsJson: Prisma.JsonNull,
              source: "IMPORTED_JSON",
              occurredAt: ev.occurredAt ? new Date(ev.occurredAt) : now,
            },
          });
          existingAuditIds.add(ev.eventId);
          insertedAudit += 1;
        }

        // Only record an import audit event when something actually changed so re-importing the exact export doesn't bloat audit trail!
        if (insertedUsers > 0 || insertedSessions > 0 || insertedAudit > 0) {
          await tx.iamAuditEvent.create({
            data: {
              eventId: makeUniqueCode("IAM-AUD"),
              targetUserRecordId: null,
              targetUserId: "SYSTEM",
              targetUserName: "استيراد JSON",
              targetUserRole: "factory_manager",
              action: "DATA_IMPORTED",
              actorId: actorDef.defaultActorId,
              actorName: actorDef.defaultActorName,
              actorRole: actingRole,
              previousValueAr: `المستخدمون الموجودون: ${existingUsers.length}`,
              nextValueAr: `أُضيف ${insertedUsers} مستخدم، ${insertedSessions} جلسة، ${insertedAudit} حدث تدقيق`,
              reasonAr: "استيراد ملف JSON محقق دون استبدال صامت أو تكرار.",
              sessionRef: null,
              detailsJson: Prisma.JsonNull,
              source: "LIVE",
            },
          });
        }
      });

      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        importSummary: {
          newUsersCount: insertedUsers,
          existingSkippedUsersCount: validation.summary.existingSkippedUsersCount,
          newSessionsCount: insertedSessions,
          newAuditEventsCount: insertedAudit,
        },
        messageAr:
          insertedUsers === 0 && insertedSessions === 0 && insertedAudit === 0
            ? `تم التحقق من الملف بنجاح: جميع السجلات (${validation.summary.existingSkippedUsersCount}) موجودة مسبقاً ولم يتم تكرار أي مستخدم أو حدث تدقيق.`
            : `تم الاستيراد بنجاح: +${insertedUsers} مستخدم، +${insertedSessions} جلسة، +${insertedAudit} حدث (تُخطي ${validation.summary.existingSkippedUsersCount} موجود مسبقاً).`,
      };
    }

    // -------------------------------------------------------------------------
    // 11. RESET DEMO DATA (Preserves LIVE user-created records per Rule 3.5)
    // -------------------------------------------------------------------------
    case "RESET_DEMO_DATA": {
      await requirePerm(perms.canManageUsers, "إعادة تهيئة البيانات التجريبية للمستخدمين");
      await seedIamUsersData(prisma, true);
      const workspace = await getIamUsersWorkspace(actingRole);
      return {
        workspace,
        messageAr:
          "تمت إعادة تهيئة البيانات التجريبية الافتراضية لمركز المستخدمين مع الحفاظ على الحسابات المنشأة يدوياً.",
      };
    }
  }
}
