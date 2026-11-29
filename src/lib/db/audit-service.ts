import { Prisma } from "@prisma/client";
import { seedAuditData } from "../../../prisma/seed-audit";
import {
  AUDIT_APPEND_ONLY_SERVER_ERROR_AR,
  AUDIT_IMMUTABILITY_BADGE_AR,
  AUDIT_ROLE_PERMISSIONS,
} from "@/domain/audit/config";
import {
  applyRoleAuditProjection,
  computeSemanticDiff,
  sanitizeAndRedactAuditValue,
  sortAuditEventsChronologically,
  validateAuditImportJson,
} from "@/domain/audit/engine";
import {
  AUDIT_SCHEMA_VERSION,
  type AuditActorProfileDto,
  type AuditDemoSimulationKind,
  type AuditEntityType,
  type AuditEventCategory,
  type AuditEventDto,
  type AuditEventStatus,
  type AuditFieldChange,
  type AuditImportValidationReport,
  type AuditOperationGroup,
  type AuditRecordOrigin,
  type AuditRoleKey,
  type AuditWorkspaceResponse,
} from "@/domain/audit/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

export class AuditServiceError extends Error {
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
    this.name = "AuditServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

export type AuditActionPayload =
  | {
      action: "REFRESH_LIVE_SYNC";
      role: AuditRoleKey;
    }
  | {
      action: "IMPORT_JSON";
      role: AuditRoleKey;
      rawJson: string;
    }
  | {
      action: "APPEND_DEMO_SIMULATION";
      role: AuditRoleKey;
      simulationKind: AuditDemoSimulationKind;
    }
  | {
      action: "RESET_DEMO_SIMULATION";
      role: AuditRoleKey;
    }
  | {
      action: "UPDATE_EVENT" | "DELETE_EVENT" | "EDIT_EVENT";
      role: AuditRoleKey;
      eventId?: string;
    };

let activeAuditSeedPromise: Promise<void> | null = null;

async function ensureAuditSeededSafe(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeAuditSeedPromise) {
    await activeAuditSeedPromise;
    return;
  }
  const count = await prisma.centralAuditEvent.count({
    where: { recordOrigin: "SEEDED" },
  });
  if (count > 0) return;

  activeAuditSeedPromise = seedAuditData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeAuditSeedPromise = null;
    });

  await activeAuditSeedPromise;
}

/**
 * Live Cross-Screen Audit Ingestion Bridge (Unified Telemetry across ALL modules):
 * Safely ingests real live events from other SINDEAN modules (`IamAuditEvent` 18,
 * `FinanceAuditEvent` 15, `InventoryAuditEvent` 14, `CommsAuditEvent` 19,
 * `DeliveryAuditEvent` 16, `QualityAuditEvent` 12, `DelayAuditEvent` 13,
 * `WorkOrderEventLog` 24, `CatalogStudioAuditEvent` 16-catalog, `RulesStudioAuditEvent` 17)
 * into `CentralAuditEvent` with strict `dedupeKey` deduplication and secret sanitization.
 * Opening the Audit screen NEVER fabricates synthetic self-view events (Section 2)!
 */
async function reconcileLivePlatformAuditEvents(): Promise<number> {
  let appended = 0;

  try {
    const [
      iamLive,
      finLive,
      invLive,
      commsLive,
      deliveryLive,
      qualityLive,
      delayLive,
      woEvents,
      catalogLive,
      rulesLive,
    ] = await Promise.all([
      prisma.iamAuditEvent.findMany({
        where: { source: "LIVE" },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
      prisma.financeAuditEvent.findMany({
        where: { source: "LIVE" },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
      prisma.inventoryAuditEvent.findMany({
        where: { source: "LIVE" },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
      prisma.commsAuditEvent.findMany({
        where: { source: "LIVE" },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
      prisma.deliveryAuditEvent.findMany({
        where: { source: "LIVE" },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
      prisma.qualityAuditEvent.findMany({
        where: { source: "LIVE_QUALITY" },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
      prisma.delayAuditEvent.findMany({
        where: { source: "LIVE" },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
      prisma.workOrderEventLog.findMany({
        include: {
          workOrder: {
            select: { workOrderNumber: true, commercialOrderCode: true },
          },
        },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
      prisma.catalogStudioAuditEvent.findMany({
        where: { source: "LIVE" },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
      prisma.rulesStudioAuditEvent.findMany({
        where: { source: "LIVE" },
        orderBy: { occurredAt: "desc" },
        take: 15,
      }),
    ]);

    const candidates: Array<{
      eventId: string;
      eventType: string;
      eventCategory: AuditEventCategory;
      operationGroup: AuditOperationGroup;
      eventStatus: AuditEventStatus;
      occurredAt: Date;
      actorId: string;
      actorName: string;
      actorRole: string;
      entityType: AuditEntityType;
      entityId: string;
      entityLabel: string;
      relatedOrderId: string | null;
      operation: string;
      summary: string;
      sourceModule: string;
      sourceEventId: string;
      isSecuritySensitive: boolean;
      before: Record<string, unknown> | null;
      after: Record<string, unknown> | null;
    }> = [];

    for (const row of iamLive) {
      candidates.push({
        eventId: `LIVE-IAM-${row.eventId}`,
        eventType: `user.${row.action.toLowerCase()}`,
        eventCategory: "USERS_SECURITY",
        operationGroup: "SECURITY",
        eventStatus: "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: row.actorId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: "USER",
        entityId: row.targetUserId || row.eventId,
        entityLabel: row.targetUserName || row.eventId,
        relatedOrderId: null,
        operation: row.action,
        summary: row.reasonAr ?? `إجراء أمني وإداري على حسابات المستخدمين (${row.action}).`,
        sourceModule: "18-users",
        sourceEventId: row.eventId,
        isSecuritySensitive: true,
        before: row.previousValueAr ? { status: row.previousValueAr } : null,
        after: row.nextValueAr ? { status: row.nextValueAr } : null,
      });
    }

    for (const row of finLive) {
      candidates.push({
        eventId: `LIVE-FIN-${row.eventId}`,
        eventType: `payment.${row.eventType.toLowerCase()}`,
        eventCategory: "FINANCE",
        operationGroup: "COLLECT",
        eventStatus: "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: row.actorId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: row.paymentId ? "PAYMENT" : "ORDER",
        entityId: row.paymentId ?? row.orderCode ?? row.eventId,
        entityLabel: row.paymentId
          ? `دفعة ${row.paymentId}`
          : row.orderCode
          ? `الطلب ${row.orderCode}`
          : row.eventId,
        relatedOrderId: row.orderCode,
        operation: row.eventType,
        summary: row.reasonAr,
        sourceModule: "15-payments",
        sourceEventId: row.eventId,
        isSecuritySensitive: false,
        before: row.previousState ? { paymentStatus: row.previousState } : null,
        after: row.nextState ? { paymentStatus: row.nextState } : null,
      });
    }

    for (const row of invLive) {
      candidates.push({
        eventId: `LIVE-INV-${row.eventId}`,
        eventType: `inventory.${row.eventType.toLowerCase()}`,
        eventCategory: "INVENTORY",
        operationGroup: "ISSUE_STOCK",
        eventStatus: "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: row.actorId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: "MATERIAL",
        entityId: row.entityId || row.eventId,
        entityLabel: row.entityId ? `المادة ${row.entityId}` : row.eventId,
        relatedOrderId: null,
        operation: row.eventType,
        summary: row.reasonAr,
        sourceModule: "14-inventory",
        sourceEventId: row.eventId,
        isSecuritySensitive: false,
        before: row.beforeValueAr ? { status: row.beforeValueAr } : null,
        after: row.afterValueAr ? { status: row.afterValueAr } : null,
      });
    }

    for (const row of commsLive) {
      candidates.push({
        eventId: `LIVE-COMMS-${row.auditId}`,
        eventType: `comms.${row.action.toLowerCase()}`,
        eventCategory: "COMMUNICATIONS",
        operationGroup: "UPDATE",
        eventStatus: "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: row.actorId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: "TEMPLATE",
        entityId: row.templateCode ?? row.entityId,
        entityLabel: row.templateCode ?? row.entityId,
        relatedOrderId: row.orderCode,
        operation: row.action,
        summary: `تحديث في مركز الإشعارات والقوالب (${row.action}).`,
        sourceModule: "19-notifications",
        sourceEventId: row.auditId,
        isSecuritySensitive: false,
        before: row.previousValueAr ? { status: row.previousValueAr } : null,
        after: row.nextValueAr ? { status: row.nextValueAr } : null,
      });
    }

    for (const row of deliveryLive) {
      candidates.push({
        eventId: `LIVE-DEL-${row.eventId}`,
        eventType: `delivery.${row.eventType.toLowerCase()}`,
        eventCategory: "DELIVERY",
        operationGroup: row.eventType.includes("CANCEL") ? "REJECT" : "OPERATE",
        eventStatus: "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: row.actorId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: row.doorCode ? "DOOR" : "ORDER",
        entityId: row.permitCode ?? row.doorCode ?? row.orderCode,
        entityLabel: row.permitCode
          ? `إذن تسليم ${row.permitCode}`
          : `الطلب ${row.orderCode}`,
        relatedOrderId: row.orderCode,
        operation: row.eventType,
        summary: row.reasonAr,
        sourceModule: "16-delivery",
        sourceEventId: row.eventId,
        isSecuritySensitive: false,
        before: row.previousState ? { status: row.previousState } : null,
        after: row.nextState ? { status: row.nextState } : null,
      });
    }

    for (const row of qualityLive) {
      candidates.push({
        eventId: `LIVE-QC-${row.eventCode}`,
        eventType: `quality.${row.eventType.toLowerCase()}`,
        eventCategory: "QUALITY",
        operationGroup: "INSPECT",
        eventStatus: row.eventType.includes("FAILED") ? "FAILED" : "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: row.actorId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: "DOOR",
        entityId: row.doorCode,
        entityLabel: `الباب ${row.doorCode}${row.inspectionCode ? ` (${row.inspectionCode})` : ""}`,
        relatedOrderId: row.orderCode,
        operation: row.eventType,
        summary: `إجراء فحص جودة للباب ${row.doorCode} (${row.eventType}).`,
        sourceModule: "12-quality",
        sourceEventId: row.eventCode,
        isSecuritySensitive: false,
        before: row.beforeState ? { state: row.beforeState } : null,
        after: row.afterState ? { state: row.afterState } : null,
      });
    }

    for (const row of delayLive) {
      candidates.push({
        eventId: `LIVE-DLY-${row.eventCode}`,
        eventType: `delays.${row.eventType.toLowerCase()}`,
        eventCategory: "PRODUCTION",
        operationGroup: "OPERATE",
        eventStatus: "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: "USR-PM-001",
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: row.doorCode ? "DOOR" : "STATION",
        entityId: row.doorCode ?? row.incidentCode ?? row.eventCode,
        entityLabel: row.doorCode ? `الباب ${row.doorCode}` : row.titleAr,
        relatedOrderId: row.orderCode,
        operation: row.eventType,
        summary: `${row.titleAr} — ${row.descriptionAr}`,
        sourceModule: "13-delays",
        sourceEventId: row.eventCode,
        isSecuritySensitive: false,
        before: null,
        after: { description: row.descriptionAr },
      });
    }

    for (const row of woEvents) {
      // Skip initial historical seeded work-order logs (only ingest live operational events)
      if (row.eventCode.startsWith("EVT-SEED-")) continue;
      candidates.push({
        eventId: `LIVE-WO-${row.eventCode}`,
        eventType: `work_order.${row.eventType.toLowerCase()}`,
        eventCategory: "PRODUCTION",
        operationGroup: row.eventType.includes("CANCEL")
          ? "REJECT"
          : row.eventType.includes("CREATED")
            ? "CREATE"
            : "OPERATE",
        eventStatus: row.eventType.includes("BLOCKED") ? "REJECTED" : "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: "USR-PM-001",
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: "ORDER",
        entityId: row.workOrder.workOrderNumber,
        entityLabel: `أمر التشغيل ${row.workOrder.workOrderNumber}`,
        relatedOrderId: row.workOrder.commercialOrderCode,
        operation: row.eventType,
        summary: row.titleAr,
        sourceModule: "24-work-orders",
        sourceEventId: row.eventCode,
        isSecuritySensitive: false,
        before: row.beforeState ? { state: row.beforeState } : null,
        after: row.afterState ? { state: row.afterState } : null,
      });
    }

    for (const row of catalogLive) {
      candidates.push({
        eventId: `LIVE-CAT-${row.eventId}`,
        eventType: `catalog.${row.changeType.toLowerCase()}`,
        eventCategory: "CATALOG_RULES",
        operationGroup: row.changeType.includes("PUBLISH") ? "PUBLISH" : "UPDATE",
        eventStatus: "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: row.actorId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: "MODEL",
        entityId: row.entityCode || row.entityId,
        entityLabel: `${row.entityCode} (${row.versionOrDraftRef})`,
        relatedOrderId: null,
        operation: row.changeType,
        summary:
          row.reasonAr ??
          `تحديث في الكتالوج (${row.entityCode} · ${row.versionOrDraftRef}).`,
        sourceModule: "16-catalog",
        sourceEventId: row.eventId,
        isSecuritySensitive: false,
        before: row.oldValueAr ? { value: row.oldValueAr } : null,
        after: row.newValueAr ? { value: row.newValueAr } : null,
      });
    }

    for (const row of rulesLive) {
      candidates.push({
        eventId: `LIVE-RUL-${row.eventId}`,
        eventType: `rules.${row.action.toLowerCase()}`,
        eventCategory: "CATALOG_RULES",
        operationGroup: row.action.includes("PUBLISH") ? "PUBLISH" : "UPDATE",
        eventStatus: "SUCCESS",
        occurredAt: row.occurredAt,
        actorId: row.actorId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        entityType: row.entityType === "STATION" ? "STATION" : "RULE",
        entityId: row.entityCode || row.entityId,
        entityLabel: `${row.entityCode} (${row.versionOrDraftRef})`,
        relatedOrderId: null,
        operation: row.action,
        summary:
          row.reasonAr ??
          `تحديث في محرك القواعد والمحطات (${row.entityCode} · ${row.versionOrDraftRef}).`,
        sourceModule: "17-rules",
        sourceEventId: row.eventId,
        isSecuritySensitive: false,
        before: row.previousValueAr ? { value: row.previousValueAr } : null,
        after: row.nextValueAr ? { value: row.nextValueAr } : null,
      });
    }

    if (candidates.length === 0) return 0;

    const dedupeKeys = candidates.map(
      (c) => `${c.sourceModule}::${c.sourceEventId}`
    );
    const existingKeys = new Set(
      (
        await prisma.centralAuditEvent.findMany({
          where: { dedupeKey: { in: dedupeKeys } },
          select: { dedupeKey: true },
        })
      ).map((r) => r.dedupeKey)
    );

    for (const c of candidates) {
      const dk = `${c.sourceModule}::${c.sourceEventId}`;
      if (existingKeys.has(dk)) continue;
      const safeBefore = c.before
        ? (sanitizeAndRedactAuditValue(c.before) as Record<string, unknown>)
        : null;
      const safeAfter = c.after
        ? (sanitizeAndRedactAuditValue(c.after) as Record<string, unknown>)
        : null;
      const changes = computeSemanticDiff(safeBefore, safeAfter).changedFields;
      try {
        await prisma.centralAuditEvent.create({
          data: {
            eventId: c.eventId,
            eventType: c.eventType,
            eventCategory: c.eventCategory,
            operationGroup: c.operationGroup,
            eventStatus: c.eventStatus,
            occurredAt: c.occurredAt,
            recordedAt: c.occurredAt,
            actorId: c.actorId,
            actorDisplayNameSnapshot: c.actorName,
            actorRoleSnapshot: c.actorRole,
            actorRoleLabelArSnapshot: c.actorRole,
            entityType: c.entityType,
            entityId: c.entityId,
            entityDisplayLabel: c.entityLabel,
            relatedOrderId: c.relatedOrderId,
            operation: c.operation,
            summary: c.summary,
            sourceModule: c.sourceModule,
            sourceEventId: c.sourceEventId,
            dedupeKey: dk,
            beforeJson: safeBefore
              ? (safeBefore as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            afterJson: safeAfter
              ? (safeAfter as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            changesJson: changes as unknown as Prisma.InputJsonValue,
            metadataJson: Prisma.JsonNull,
            hasFullSnapshot: false,
            isSimulation: false,
            isSecuritySensitive: c.isSecuritySensitive,
            schemaVersion: AUDIT_SCHEMA_VERSION,
            recordOrigin: "LIVE_SYNC",
          },
        });
        appended += 1;
      } catch (e: unknown) {
        // Ignore unique race P2002 safely
        if ((e as { code?: string } | null)?.code !== "P2002") throw e;
      }
    }
  } catch (err) {
    console.warn("[audit-service] non-blocking live platform sync warning:", err);
  }

  return appended;
}

function mapEventRowToDto(row: {
  eventId: string;
  sequenceNo: number;
  eventType: string;
  eventCategory: string;
  operationGroup: string;
  eventStatus: string;
  occurredAt: Date;
  recordedAt: Date;
  actorId: string;
  actorDisplayNameSnapshot: string;
  actorRoleSnapshot: string;
  actorRoleLabelArSnapshot: string;
  actorScopeSnapshot: string | null;
  entityType: string;
  entityId: string;
  entityDisplayLabel: string;
  relatedOrderId: string | null;
  operation: string;
  summary: string;
  reason: string | null;
  sourceModule: string;
  sourceEventId: string;
  correlationId: string | null;
  causationEventId: string | null;
  beforeJson: Prisma.JsonValue | null;
  afterJson: Prisma.JsonValue | null;
  changesJson: Prisma.JsonValue | null;
  metadataJson: Prisma.JsonValue | null;
  hasFullSnapshot: boolean;
  isSimulation: boolean;
  isSecuritySensitive: boolean;
  schemaVersion: string;
  recordOrigin: string;
}): AuditEventDto {
  const before =
    row.beforeJson &&
    typeof row.beforeJson === "object" &&
    !Array.isArray(row.beforeJson)
      ? (sanitizeAndRedactAuditValue(row.beforeJson) as Record<string, unknown>)
      : null;
  const after =
    row.afterJson &&
    typeof row.afterJson === "object" &&
    !Array.isArray(row.afterJson)
      ? (sanitizeAndRedactAuditValue(row.afterJson) as Record<string, unknown>)
      : null;
  const metadata =
    row.metadataJson &&
    typeof row.metadataJson === "object" &&
    !Array.isArray(row.metadataJson)
      ? (sanitizeAndRedactAuditValue(row.metadataJson) as Record<
          string,
          unknown
        >)
      : null;

  const storedChanges = Array.isArray(row.changesJson)
    ? (row.changesJson as unknown as AuditFieldChange[])
    : [];

  return {
    eventId: row.eventId,
    sequenceNo: row.sequenceNo,
    eventType: row.eventType,
    eventCategory: row.eventCategory as AuditEventCategory,
    operationGroup: row.operationGroup as AuditOperationGroup,
    eventStatus: row.eventStatus as AuditEventStatus,
    occurredAt: row.occurredAt.toISOString(),
    recordedAt: row.recordedAt.toISOString(),
    actorId: row.actorId,
    actorDisplayNameSnapshot: row.actorDisplayNameSnapshot,
    actorRoleSnapshot: row.actorRoleSnapshot,
    actorRoleLabelArSnapshot: row.actorRoleLabelArSnapshot,
    actorScopeSnapshot: row.actorScopeSnapshot,
    entityType: row.entityType as AuditEntityType,
    entityId: row.entityId,
    entityDisplayLabel: row.entityDisplayLabel,
    relatedOrderId: row.relatedOrderId,
    operation: row.operation,
    summary: row.summary,
    reason: row.reason,
    sourceModule: row.sourceModule,
    sourceEventId: row.sourceEventId,
    correlationId: row.correlationId,
    causationEventId: row.causationEventId,
    before,
    after,
    changes: storedChanges,
    metadata,
    hasFullSnapshot: row.hasFullSnapshot,
    isSimulation: row.isSimulation,
    isSecuritySensitive: row.isSecuritySensitive,
    schemaVersion: row.schemaVersion,
    recordOrigin: row.recordOrigin as AuditRecordOrigin,
  };
}

export const AUDIT_PAGE_SIZE_DEFAULT = 500;
export const AUDIT_PAGE_SIZE_MAX = 1000;

export interface AuditWindowOptions {
  /** Only events with occurredAt >= sinceIso (null = no lower bound). */
  sinceIso?: string | null;
  /** Keyset cursor `<occurredAtIso>|<sequenceNo>`: return events strictly older than it. */
  beforeCursor?: string | null;
  /** Focus on one order's full trail (deep links from other screens). */
  relatedOrderId?: string | null;
  limit?: number;
}

function parseAuditCursor(
  cursor: string | null | undefined
): { occurredAt: Date; sequenceNo: number } | null {
  if (!cursor) return null;
  const [iso, seq] = cursor.split("|");
  const occurredAt = new Date(iso ?? "");
  const sequenceNo = Number.parseInt(seq ?? "", 10);
  if (Number.isNaN(occurredAt.getTime()) || !Number.isFinite(sequenceNo)) return null;
  return { occurredAt, sequenceNo };
}

/**
 * P1 scalability: the audit ledger is append-only and unbounded (500k+ events), so the
 * workspace returns a bounded, keyset-paginated window (`occurredAt desc, sequenceNo desc`,
 * backed by the composite index) instead of the whole table. Counters use SQL COUNT.
 */
export async function getAuditWorkspace(
  role: AuditRoleKey = "factory_manager",
  windowOptions: AuditWindowOptions = {}
): Promise<AuditWorkspaceResponse> {
  await ensureAuditSeededSafe();
  await reconcileLivePlatformAuditEvents();

  const permissions =
    AUDIT_ROLE_PERMISSIONS[role] ?? AUDIT_ROLE_PERMISSIONS.factory_manager;
  const nowIso = new Date().toISOString();

  // Strict Server-Side RBAC for External Roles (distributor / customer — Section 39)
  if (!permissions.canAccessCenter) {
    return {
      schemaVersion: AUDIT_SCHEMA_VERSION,
      generatedAt: nowIso,
      timezone: "Asia/Riyadh",
      role: permissions.key,
      permissions,
      accessDenied: true,
      accessDeniedMessageAr: permissions.scopeNoteAr,
      immutabilityNoticeAr: AUDIT_IMMUTABILITY_BADGE_AR,
      liveSyncMeta: {
        totalStoredEvents: 0,
        visibleEventsCount: 0,
        liveSyncedCount: 0,
        simulationEventsCount: 0,
        importedEventsCount: 0,
        lastSyncedAt: nowIso,
      },
      actorProfiles: {},
      events: [],
    };
  }

  const pageSize = Math.max(
    1,
    Math.min(windowOptions.limit ?? AUDIT_PAGE_SIZE_DEFAULT, AUDIT_PAGE_SIZE_MAX)
  );
  const sinceDate = windowOptions.sinceIso ? new Date(windowOptions.sinceIso) : null;
  const validSince = sinceDate && !Number.isNaN(sinceDate.getTime()) ? sinceDate : null;
  const cursor = parseAuditCursor(windowOptions.beforeCursor);
  const relatedOrderId = windowOptions.relatedOrderId?.trim() || null;

  const where: Prisma.CentralAuditEventWhereInput = {
    AND: [
      validSince ? { occurredAt: { gte: validSince } } : {},
      cursor
        ? {
            OR: [
              { occurredAt: { lt: cursor.occurredAt } },
              { occurredAt: cursor.occurredAt, sequenceNo: { lt: cursor.sequenceNo } },
            ],
          }
        : {},
      relatedOrderId
        ? { OR: [{ relatedOrderId }, { entityId: relatedOrderId }] }
        : {},
    ],
  };

  const [rawEvents, rawProfiles, totalStored, liveSynced, simulations, imported] =
    await Promise.all([
      prisma.centralAuditEvent.findMany({
        where,
        orderBy: [{ occurredAt: "desc" }, { sequenceNo: "desc" }],
        take: pageSize + 1,
      }),
      prisma.centralAuditActorProfile.findMany(),
      prisma.centralAuditEvent.count(),
      prisma.centralAuditEvent.count({ where: { recordOrigin: "LIVE_SYNC" } }),
      prisma.centralAuditEvent.count({ where: { isSimulation: true } }),
      prisma.centralAuditEvent.count({ where: { recordOrigin: "IMPORTED_JSON" } }),
    ]);

  const hasMore = rawEvents.length > pageSize;
  const pageRows = hasMore ? rawEvents.slice(0, pageSize) : rawEvents;
  const oldestRow = pageRows[pageRows.length - 1];

  const allDtos = sortAuditEventsChronologically(pageRows.map(mapEventRowToDto), "desc");
  const projected = applyRoleAuditProjection(allDtos, permissions.key);

  const actorProfiles: Record<string, AuditActorProfileDto> = {};
  for (const p of rawProfiles) {
    actorProfiles[p.actorId] = {
      actorId: p.actorId,
      displayName: p.displayName,
      currentRoleKey: p.currentRoleKey,
      currentRoleLabelAr: p.currentRoleLabelAr,
      currentStationCode: p.currentStationCode,
      currentStationAr: p.currentStationAr,
      accountStatus: p.accountStatus === "DISABLED" ? "DISABLED" : "ACTIVE",
      disabledAt: p.disabledAt ? p.disabledAt.toISOString() : null,
      disabledReasonAr: p.disabledReasonAr,
    };
  }

  return {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    generatedAt: nowIso,
    timezone: "Asia/Riyadh",
    role: permissions.key,
    permissions,
    accessDenied: false,
    accessDeniedMessageAr: null,
    immutabilityNoticeAr: AUDIT_IMMUTABILITY_BADGE_AR,
    liveSyncMeta: {
      totalStoredEvents: totalStored,
      visibleEventsCount: projected.length,
      liveSyncedCount: liveSynced,
      simulationEventsCount: simulations,
      importedEventsCount: imported,
      lastSyncedAt: nowIso,
    },
    actorProfiles,
    events: projected,
    window: {
      sinceIso: validSince ? validSince.toISOString() : null,
      relatedOrderId,
      pageSize,
      loadedCount: projected.length,
      hasMore,
      olderCursor:
        hasMore && oldestRow
          ? `${oldestRow.occurredAt.toISOString()}|${oldestRow.sequenceNo}`
          : null,
    },
  };
}

export async function executeAuditAction(payload: AuditActionPayload): Promise<{
  workspace: AuditWorkspaceResponse;
  messageAr: string;
  importReport?: AuditImportValidationReport;
  appendedEventIds?: string[];
}> {
  await ensureAuditSeededSafe();
  const perms =
    AUDIT_ROLE_PERMISSIONS[payload.role] ?? AUDIT_ROLE_PERMISSIONS.customer;

  // Hard Server-Side Immutability Enforcement (Section 5 & 35)
  if (
    payload.action === "UPDATE_EVENT" ||
    payload.action === "DELETE_EVENT" ||
    payload.action === "EDIT_EVENT"
  ) {
    throw new AuditServiceError(
      AUDIT_APPEND_ONLY_SERVER_ERROR_AR,
      403,
      "APPEND_ONLY_VIOLATION"
    );
  }

  if (!perms.canAccessCenter) {
    throw new AuditServiceError(
      "غير مخول بتنفيذ أي إجراء داخل مركز سجل التدقيق.",
      403,
      "FORBIDDEN_ROLE"
    );
  }

  switch (payload.action) {
    case "REFRESH_LIVE_SYNC": {
      const appended = await reconcileLivePlatformAuditEvents();
      const workspace = await getAuditWorkspace(payload.role);
      return {
        workspace,
        messageAr:
          appended > 0
            ? `تم إلحاق ${appended} حدثاً حياً جديداً من وحدات المنصة دون تكرار.`
            : "سجل التدقيق محدّث بالكامل — لا توجد أحداث حية جديدة للإلحاق.",
      };
    }

    case "IMPORT_JSON": {
      if (!perms.canImportJson) {
        throw new AuditServiceError(
          "صلاحية استيراد بيانات التدقيق التجريبية محصورة بمدير المصنع.",
          403,
          "FORBIDDEN_IMPORT"
        );
      }

      const existingRows = await prisma.centralAuditEvent.findMany();
      const existingDtos = existingRows.map(mapEventRowToDto);
      const report = validateAuditImportJson(payload.rawJson, existingDtos);

      if (!report.validSyntax) {
        throw new AuditServiceError(
          report.syntaxErrorAr ?? "تعذر قراءة ملف JSON.",
          400,
          "INVALID_JSON",
          { report }
        );
      }

      const appendedIds: string[] = [];
      for (const ev of report.acceptedEvents) {
        const dedupeKey = `${ev.sourceModule}::${ev.sourceEventId}`;
        try {
          await prisma.centralAuditEvent.create({
            data: {
              eventId: ev.eventId,
              eventType: ev.eventType,
              eventCategory: ev.eventCategory,
              operationGroup: ev.operationGroup,
              eventStatus: ev.eventStatus,
              occurredAt: new Date(ev.occurredAt),
              recordedAt: new Date(ev.recordedAt),
              actorId: ev.actorId,
              actorDisplayNameSnapshot: ev.actorDisplayNameSnapshot,
              actorRoleSnapshot: ev.actorRoleSnapshot,
              actorRoleLabelArSnapshot: ev.actorRoleLabelArSnapshot,
              actorScopeSnapshot: ev.actorScopeSnapshot,
              entityType: ev.entityType,
              entityId: ev.entityId,
              entityDisplayLabel: ev.entityDisplayLabel,
              relatedOrderId: ev.relatedOrderId,
              operation: ev.operation,
              summary: ev.summary,
              reason: ev.reason,
              sourceModule: ev.sourceModule,
              sourceEventId: ev.sourceEventId,
              dedupeKey,
              correlationId: ev.correlationId,
              causationEventId: ev.causationEventId,
              beforeJson: ev.before
                ? (ev.before as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              afterJson: ev.after
                ? (ev.after as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              changesJson: ev.changes as unknown as Prisma.InputJsonValue,
              metadataJson: ev.metadata
                ? (ev.metadata as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              hasFullSnapshot: ev.hasFullSnapshot,
              isSimulation: ev.isSimulation,
              isSecuritySensitive: ev.isSecuritySensitive,
              schemaVersion: ev.schemaVersion,
              recordOrigin: "IMPORTED_JSON",
            },
          });
          appendedIds.push(ev.eventId);
        } catch (err: unknown) {
          if ((err as { code?: string } | null)?.code !== "P2002") throw err;
        }
      }

      const workspace = await getAuditWorkspace(payload.role);
      const summaryParts: string[] = [];
      summaryParts.push(`أُلحق ${appendedIds.length} حدثاً جديداً`);
      if (report.duplicateSkippedCount > 0) {
        summaryParts.push(`تُجوهل ${report.duplicateSkippedCount} مكرر`);
      }
      if (report.conflictCount > 0) {
        summaryParts.push(
          `رُصد ${report.conflictCount} تعارض معرف (لم يُعدَّل أي سجل أصلي)`
        );
      }
      if (report.secretRejectedCount > 0) {
        summaryParts.push(`رُفض ${report.secretRejectedCount} بسبب بيانات سرية`);
      }

      return {
        workspace,
        messageAr: `اكتمل فحص الاستيراد: ${summaryParts.join(" · ")}.`,
        importReport: report,
        appendedEventIds: appendedIds,
      };
    }

    case "APPEND_DEMO_SIMULATION": {
      if (!perms.canUseDemoTools) {
        throw new AuditServiceError(
          "أدوات المحاكاة التجريبية متاحة لمدير المصنع فقط.",
          403,
          "FORBIDDEN_DEMO"
        );
      }

      const now = new Date();
      const stamp = `${now.getTime().toString(36).toUpperCase()}`;
      const appendedEventIds: string[] = [];

      const createSimEvent = async (input: {
        suffix: string;
        eventType: string;
        eventCategory: AuditEventCategory;
        operationGroup: AuditOperationGroup;
        eventStatus: AuditEventStatus;
        occurredAt?: Date;
        actorId: string;
        actorName: string;
        actorRole: string;
        actorRoleLabelAr: string;
        entityType: AuditEntityType;
        entityId: string;
        entityLabel: string;
        relatedOrderId?: string | null;
        operation: string;
        summary: string;
        reason?: string | null;
        correlationId?: string | null;
        causationEventId?: string | null;
        before?: Record<string, unknown> | null;
        after?: Record<string, unknown> | null;
        metadata?: Record<string, unknown> | null;
        hasFullSnapshot?: boolean;
      }) => {
        const eventId = `SIM-${stamp}-${input.suffix}`;
        const safeBefore = input.before
          ? (sanitizeAndRedactAuditValue(input.before) as Record<string, unknown>)
          : null;
        const safeAfter = input.after
          ? (sanitizeAndRedactAuditValue(input.after) as Record<string, unknown>)
          : null;
        const changes = computeSemanticDiff(safeBefore, safeAfter).changedFields;
        const ts = input.occurredAt ?? now;

        await prisma.centralAuditEvent.create({
          data: {
            eventId,
            eventType: input.eventType,
            eventCategory: input.eventCategory,
            operationGroup: input.operationGroup,
            eventStatus: input.eventStatus,
            occurredAt: ts,
            recordedAt: ts,
            actorId: input.actorId,
            actorDisplayNameSnapshot: input.actorName,
            actorRoleSnapshot: input.actorRole,
            actorRoleLabelArSnapshot: input.actorRoleLabelAr,
            entityType: input.entityType,
            entityId: input.entityId,
            entityDisplayLabel: input.entityLabel,
            relatedOrderId: input.relatedOrderId ?? null,
            operation: input.operation,
            summary: input.summary,
            reason: input.reason ?? "حدث محاكاة محلية من لوحة العرض التجريبي",
            sourceModule: "LOCAL_SIMULATION",
            sourceEventId: eventId,
            dedupeKey: `LOCAL_SIMULATION::${eventId}`,
            correlationId: input.correlationId ?? null,
            causationEventId: input.causationEventId ?? null,
            beforeJson: safeBefore
              ? (safeBefore as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            afterJson: safeAfter
              ? (safeAfter as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            changesJson: changes as unknown as Prisma.InputJsonValue,
            metadataJson: input.metadata
              ? (input.metadata as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            hasFullSnapshot: Boolean(input.hasFullSnapshot),
            isSimulation: true,
            isSecuritySensitive: false,
            schemaVersion: AUDIT_SCHEMA_VERSION,
            recordOrigin: "DEMO_SIMULATION",
          },
        });
        appendedEventIds.push(eventId);
        return eventId;
      };

      let messageAr = "";
      switch (payload.simulationKind) {
        case "SIMULATE_ORDER_APPROVAL_AND_RESERVATION": {
          const corrId = `CORR-SIM-APPR-${stamp}`;
          const apprId = await createSimEvent({
            suffix: "APPR",
            eventType: "order.approved",
            eventCategory: "ORDERS",
            operationGroup: "APPROVE",
            eventStatus: "SIMULATION",
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: "factory_manager",
            actorRoleLabelAr: "مدير المصنع",
            entityType: "ORDER",
            entityId: "ORD-2026-0051",
            entityLabel: "الطلب ORD-2026-0051 (محاكاة محلية)",
            relatedOrderId: "ORD-2026-0051",
            operation: "محاكاة اعتماد طلب",
            summary:
              "محاكاة محلية لاعتماد الطلب ORD-2026-0051 بعد توريد الفيلم المطلوب (لا تعدّل ملفات المصنع الأخرى).",
            correlationId: corrId,
            before: { orderStatus: "بانتظار استكمال المواد" },
            after: { orderStatus: "معتمد (محاكاة محلية)" },
            hasFullSnapshot: true,
          });
          await createSimEvent({
            suffix: "RESV",
            eventType: "inventory.materials_reserved",
            eventCategory: "INVENTORY",
            operationGroup: "ISSUE_STOCK",
            eventStatus: "SIMULATION",
            occurredAt: new Date(now.getTime() + 1000),
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: "factory_manager",
            actorRoleLabelAr: "مدير المصنع",
            entityType: "MATERIAL",
            entityId: "MAT-FILM-WALNUT",
            entityLabel: "فيلم تشطيب جوز داكن (MAT-FILM-WALNUT)",
            relatedOrderId: "ORD-2026-0051",
            operation: "محاكاة حجز مواد",
            summary:
              "محاكاة حجز 32 م² من فيلم جوز داكن للطلب ORD-2026-0051 (حجز مخزني مستقل وليس صرفاً فعلياً).",
            correlationId: corrId,
            causationEventId: apprId,
            before: { onHandQty: 74, reservedQty: 0 },
            after: { onHandQty: 74, reservedQty: 32 },
            hasFullSnapshot: true,
          });
          messageAr =
            "تم إلحاق حدثين مرتبطين بالمحاكاة المحلية (اعتماد الطلب + حجز المواد المستقل).";
          break;
        }

        case "SIMULATE_USER_ROLE_CHANGE": {
          // Scenario 25: Update Khalid's CURRENT profile role while EVERY past event strictly preserves "مندوب مبيعات"!
          const currentProfile = await prisma.centralAuditActorProfile.findUnique(
            { where: { actorId: "USR-REP-KHALID" } }
          );
          const isCurrentlyCoord = currentProfile?.currentRoleKey === "coordinator";
          const nextRoleKey = isCurrentlyCoord ? "sales_rep" : "coordinator";
          const nextRoleAr = isCurrentlyCoord ? "مندوب مبيعات" : "منسق طلبات";
          const prevRoleAr = currentProfile?.currentRoleLabelAr ?? "مندوب مبيعات";

          await prisma.centralAuditActorProfile.upsert({
            where: { actorId: "USR-REP-KHALID" },
            update: {
              currentRoleKey: nextRoleKey,
              currentRoleLabelAr: nextRoleAr,
            },
            create: {
              actorId: "USR-REP-KHALID",
              displayName: "خالد العتيبي",
              currentRoleKey: nextRoleKey,
              currentRoleLabelAr: nextRoleAr,
              accountStatus: "ACTIVE",
              recordOrigin: "DEMO_SIMULATION",
            },
          });

          await createSimEvent({
            suffix: "ROLE",
            eventType: "user.role_changed",
            eventCategory: "USERS_SECURITY",
            operationGroup: "SECURITY",
            eventStatus: "SIMULATION",
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: "factory_manager",
            actorRoleLabelAr: "مدير المصنع",
            entityType: "USER",
            entityId: "USR-REP-KHALID",
            entityLabel: "خالد العتيبي",
            operation: "محاكاة تغيير دور مستخدم",
            summary: `محاكاة تغيير الدور الحالي لخالد العتيبي من «${prevRoleAr}» إلى «${nextRoleAr}» — تبقى أحداثه السابقة محافظة على دوره التاريخي وقت التنفيذ.`,
            before: {
              role: prevRoleAr,
              permissions: isCurrentlyCoord
                ? ["عرض الطلبات", "متابعة المراجعات", "إصدار مستندات"]
                : ["عرض الطلبات", "تسجيل دفعة معلقة"],
            },
            after: {
              role: nextRoleAr,
              permissions: isCurrentlyCoord
                ? ["عرض الطلبات", "تسجيل دفعة معلقة"]
                : ["عرض الطلبات", "متابعة المراجعات", "إصدار مستندات"],
            },
            hasFullSnapshot: true,
          });
          messageAr = `تم تحديث الدور الحالي لخالد العتيبي إلى «${nextRoleAr}» (محاكاة) مع إبقاء دوره التاريخي ثابتاً في كافة الأحداث السابقة.`;
          break;
        }

        case "SIMULATE_STATION_DURATION_CHANGE": {
          await createSimEvent({
            suffix: "STN",
            eventType: "station.duration_updated",
            eventCategory: "CATALOG_RULES",
            operationGroup: "UPDATE",
            eventStatus: "SIMULATION",
            actorId: perms.actorId,
            actorName: perms.actorName,
            actorRole: "factory_manager",
            actorRoleLabelAr: "مدير المصنع",
            entityType: "STATION",
            entityId: "AUTO_LINE",
            entityLabel: "محطة الخط الآلي (المحطة 3)",
            operation: "محاكاة تعديل مدة محطة",
            summary:
              "محاكاة تعديل المدة المرجعية لمحطة الخط الآلي من 18 دقيقة إلى 20 دقيقة (محاكاة محلية).",
            before: { referenceMinutes: 18 },
            after: { referenceMinutes: 20 },
            hasFullSnapshot: true,
          });
          messageAr = "تم إلحاق حدث محاكاة تعديل مدة محطة الخط الآلي بنجاح.";
          break;
        }

        case "SIMULATE_PENDING_PAYMENT": {
          await createSimEvent({
            suffix: "PAYP",
            eventType: "payment.recorded",
            eventCategory: "FINANCE",
            operationGroup: "COLLECT",
            eventStatus: "SIMULATION",
            actorId: "USR-REP-KHALID",
            actorName: "خالد العتيبي",
            actorRole: "sales_rep",
            actorRoleLabelAr: "مندوب مبيعات",
            entityType: "PAYMENT",
            entityId: `PAY-SIM-${stamp}`,
            entityLabel: `دفعة تجريبية PAY-SIM-${stamp} (2,500 ر.س)`,
            relatedOrderId: "ORD-2026-0058",
            operation: "محاكاة تسجيل دفعة معلقة",
            summary:
              "محاكاة تسجيل دفعة نقدية بمبلغ 2,500 ر.س بانتظار تأكيد الاستلام (لا تخفض الرصيد قبل التأكيد).",
            before: null,
            after: { paymentStatus: "بانتظار التأكيد", amountSar: 2500 },
            hasFullSnapshot: false,
          });
          messageAr = "تم إلحاق حدث محاكاة تسجيل دفعة معلقة.";
          break;
        }

        case "SIMULATE_CONFIRM_PAYMENT": {
          await createSimEvent({
            suffix: "PAYC",
            eventType: "payment.confirmed",
            eventCategory: "FINANCE",
            operationGroup: "COLLECT",
            eventStatus: "SIMULATION",
            actorId: "USR-FIN-SARA",
            actorName: "أ. سارة العجلان",
            actorRole: "finance_officer",
            actorRoleLabelAr: "مسؤول المالية",
            entityType: "PAYMENT",
            entityId: `PAY-SIM-CONF-${stamp}`,
            entityLabel: `تأكيد دفعة تجريبية PAY-SIM-CONF-${stamp}`,
            relatedOrderId: "ORD-2026-0058",
            operation: "محاكاة تأكيد دفعة",
            summary:
              "محاكاة تأكيد استلام دفعة معلقة بواسطة مسؤول المالية المخول (محاكاة محلية).",
            before: { paymentStatus: "بانتظار التأكيد", amountSar: 3000 },
            after: { paymentStatus: "مؤكدة الاستلام", amountSar: 3000 },
            hasFullSnapshot: true,
          });
          messageAr = "تم إلحاق حدث محاكاة تأكيد دفعة مالية.";
          break;
        }

        case "SIMULATE_REJECTED_UNAUTHORIZED_ATTEMPT": {
          await createSimEvent({
            suffix: "REJ",
            eventType: "security.unauthorized_attempt",
            eventCategory: "USERS_SECURITY",
            operationGroup: "REJECT",
            eventStatus: "REJECTED",
            actorId: "USR-REP-KHALID",
            actorName: "خالد العتيبي",
            actorRole: "sales_rep",
            actorRoleLabelAr: "مندوب مبيعات",
            entityType: "USER",
            entityId: "USR-FIN-SARA",
            entityLabel: "حساب مسؤول المالية — أ. سارة العجلان",
            operation: "محاولة تعطيل حساب غير مخولة (محاكاة)",
            summary:
              "رُفضت محاولة تجريبية لتعطيل حساب مستخدم بدون صلاحية مدير المصنع ولم يتغير أي حساب.",
            reason: "سياسة الصلاحيات تمنع غير مدير المصنع من إدارة الحسابات",
            metadata: {
              "الإجراء المطلوب": "تعطيل حساب مستخدم",
              "النتيجة": "مرفوض — غير مخول",
              "التأثير على البيانات": "لا يوجد أي تغيير فعلي",
            },
            hasFullSnapshot: false,
          });
          messageAr = "تم تسجيل محاولة غير مخولة مرفوضة في سجل المحاكاة.";
          break;
        }

        case "SIMULATE_WHATSAPP_TEST": {
          await createSimEvent({
            suffix: "WA",
            eventType: "comms.whatsapp_simulated",
            eventCategory: "COMMUNICATIONS",
            operationGroup: "OPERATE",
            eventStatus: "SIMULATION",
            actorId: "USR-CRD-REEM",
            actorName: "أ. ريم الشهري",
            actorRole: "coordinator",
            actorRoleLabelAr: "منسق طلبات",
            entityType: "TEMPLATE",
            entityId: "TPL-WA-ORDER-READY",
            entityLabel: "محاكاة إرسال واتساب تجريبية",
            relatedOrderId: "ORD-2026-0052",
            operation: "محاكاة إرسال واتساب",
            summary:
              "تم إنشاء محاولة إرسال تجريبية لقالب واتساب (محاكاة محلية — لم تُرسل رسالة حقيقية).",
            metadata: {
              "القناة": "محاكاة محلية فقط",
              "الرسالة الفعلية": "لم يُرسل أي إشعار خارجي",
            },
            hasFullSnapshot: false,
          });
          messageAr = "تم إلحاق حدث محاكاة إرسال واتساب تجريبية.";
          break;
        }
      }

      const workspace = await getAuditWorkspace(payload.role);
      return { workspace, messageAr, appendedEventIds };
    }

    case "RESET_DEMO_SIMULATION": {
      if (!perms.canUseDemoTools) {
        throw new AuditServiceError(
          "إعادة تهيئة بيانات العرض التجريبي متاحة لمدير المصنع فقط.",
          403,
          "FORBIDDEN_RESET"
        );
      }

      await seedAuditData(prisma, true);
      const workspace = await getAuditWorkspace(payload.role);
      return {
        workspace,
        messageAr:
          "تمت إعادة تهيئة بيانات العرض التجريبي والمحاكاة مع الاحتفاظ بكافة أحداث المنصة الحية (LIVE_SYNC).",
      };
    }

    default:
      throw new AuditServiceError("إجراء غير مدعوم.", 400, "UNSUPPORTED_ACTION");
  }
}
