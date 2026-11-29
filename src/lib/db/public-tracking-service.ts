import { Prisma } from "@prisma/client";
import type { DoorColorCode, DoorModelCode } from "@/domain/cpq/types";
import {
  PUBLIC_DEMO_CONFIGURED_WHATSAPP_NUMBER,
  PUBLIC_DEMO_SCENARIOS,
  PUBLIC_EXPIRED_LINK_MESSAGE_AR,
  PUBLIC_EXPIRED_LINK_TITLE_AR,
  PUBLIC_FACTORY_DISPLAY_NAME_AR,
  PUBLIC_FACTORY_SUBTITLE_AR,
  PUBLIC_INVALID_LINK_MESSAGE_AR,
  PUBLIC_INVALID_LINK_TITLE_AR,
  PUBLIC_MISSING_TOKEN_MESSAGE_AR,
  PUBLIC_MISSING_TOKEN_TITLE_AR,
  PUBLIC_RATE_LIMITED_MESSAGE_AR,
  PUBLIC_RATE_LIMITED_TITLE_AR,
  PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR,
} from "@/domain/public-tracking/config";
import {
  buildPublicTrackingView,
  composeWhatsAppContact,
  isDoorOfficiallyReady,
} from "@/domain/public-tracking/engine";
import {
  PUBLIC_TRACKING_SCHEMA_VERSION,
  type ExpectedDateConfidence,
  type PublicDoorLocationKey,
  type PublicOrderLifecycleState,
  type PublicTrackingApiResponse,
  type PublicTrackingFactoryBannerDto,
  type PublicTrackingStageTimestamps,
  type PublicTrackingUnitInput,
  type StationVisibilityPolicy,
} from "@/domain/public-tracking/types";
import {
  buildNonSecretTokenPrefix,
  generateSecureTrackingToken,
  hashTrackingToken,
} from "@/lib/security/tracking-token";
import { seedProductionBoardData } from "../../../prisma/seed-production-board";
import { seedPublicTrackingData } from "../../../prisma/seed-public-tracking";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

/**
 * PostgreSQL Service for SINDEAN Screen 21 — Public Order Tracking (/track).
 *
 * Security & Privacy Invariants:
 * 1. Token hash lookup ONLY (`PublicTrackingLink.tokenHash`) — never accepts `orderId` as bypass.
 * 2. Never sends other orders or financial/internal columns to the public client.
 * 3. Rate-limits brute-force token probing per client key.
 * 4. Reconciles canonical `ORD-2026-0042` live with PostgreSQL `ProductionBoardDoor` + `DeliveryPermitRecord`
 *    while stripping ALL internal staff, stop reasons, QC defect texts, and financial amounts.
 * 5. Enforces server-side RBAC (`403`) for staff link issuance/revocation actions.
 * 6. Demo resets preserve all `source: "LIVE"` links & snapshots.
 */

export class PublicTrackingServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST") {
    super(message);
    this.name = "PublicTrackingServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

const STAFF_LINK_MANAGEMENT_ROLES = new Set([
  "factory_manager",
  "production_manager",
  "coordinator",
  "sales_rep",
]);

let ensureSeededPromise: Promise<void> | null = null;

async function ensurePublicTrackingSeeded(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (!ensureSeededPromise) {
    ensureSeededPromise = seedPublicTrackingData(prisma, false).finally(() => {
      ensureSeededPromise = null;
    });
  }
  await ensureSeededPromise;
}

async function getConfig() {
  await ensurePublicTrackingSeeded();
  const cfg = await prisma.publicTrackingConfig.findUnique({
    where: { id: "singleton" },
  });
  return (
    cfg ?? {
      id: "singleton",
      factoryDisplayNameAr: PUBLIC_FACTORY_DISPLAY_NAME_AR,
      factorySubtitleAr: PUBLIC_FACTORY_SUBTITLE_AR,
      factoryWhatsAppNumber: null,
      factoryWhatsAppMode: "UNCONFIGURED",
      defaultTokenTtlDays: 30,
      rateLimitMaxPerMinute: 60,
      unifyInvalidAndExpiredErrors: false,
    }
  );
}

function buildFactoryBanner(
  cfg: Awaited<ReturnType<typeof getConfig>>
): PublicTrackingFactoryBannerDto {
  const effectivePhone =
    cfg.factoryWhatsAppMode === "CONFIGURED" ? cfg.factoryWhatsAppNumber : null;
  const supportContact = composeWhatsAppContact({
    orderDisplayId: null,
    factoryWhatsAppNumber: effectivePhone,
  });

  return {
    factoryDisplayName: cfg.factoryDisplayNameAr,
    factorySubtitleAr: cfg.factorySubtitleAr,
    factoryWhatsAppAvailable: supportContact.available,
    supportWhatsAppUrl: supportContact.whatsappUrl,
    newLinkRequestMessageAr: supportContact.inquiryMessageAr,
    unavailableWhatsAppNoticeAr: PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR,
    demoWhatsAppConfigured: cfg.factoryWhatsAppMode === "CONFIGURED",
  };
}

/**
 * Sliding-window rate limiter protecting `/api/public-tracking` against enumeration/brute-force.
 */
async function checkAndConsumeRateLimit(
  clientKey: string,
  maxPerMinute: number
): Promise<boolean> {
  if (!clientKey || clientKey === "internal-ssr") return true;

  const now = new Date();
  const windowMs = 60_000;
  const existing = await prisma.publicTrackingRateLimit.findUnique({
    where: { key: clientKey },
  });

  if (existing?.blockedUntil && existing.blockedUntil.getTime() > now.getTime()) {
    return false;
  }

  if (
    !existing ||
    now.getTime() - existing.windowStartedAt.getTime() > windowMs
  ) {
    await prisma.publicTrackingRateLimit.upsert({
      where: { key: clientKey },
      update: {
        attempts: 1,
        windowStartedAt: now,
        blockedUntil: null,
      },
      create: {
        key: clientKey,
        attempts: 1,
        windowStartedAt: now,
        blockedUntil: null,
      },
    });
    return true;
  }

  const nextAttempts = existing.attempts + 1;
  const exceeded = nextAttempts > maxPerMinute;
  await prisma.publicTrackingRateLimit.update({
    where: { key: clientKey },
    data: {
      attempts: nextAttempts,
      blockedUntil: exceeded ? new Date(now.getTime() + 60_000) : null,
    },
  });

  return !exceeded;
}

/**
 * Maps a live `ProductionBoardDoor` row strictly into a sanitized, zero-internal-detail
 * `PublicTrackingUnitInput` — NEVER exposes worker names, stop reasons, or QC defects!
 */
function mapProductionBoardDoorToPublicUnit(row: {
  doorCode: string;
  modelCode: string;
  colorCode: string;
  locationKind: string;
  locationStation: string | null;
  isStopped: boolean;
  isRework: boolean;
  qualityStatus: string;
  delivered: boolean;
}): PublicTrackingUnitInput {
  const modelCode: DoorModelCode =
    row.modelCode === "FLAT" ||
    row.modelCode === "LINE-H" ||
    row.modelCode === "GLASS-S"
      ? row.modelCode
      : "FLAT";
  const finishCode: DoorColorCode =
    row.colorCode === "snow_white" ||
    row.colorCode === "light_oak" ||
    row.colorCode === "natural_teak" ||
    row.colorCode === "charcoal_gray" ||
    row.colorCode === "dark_walnut"
      ? row.colorCode
      : "light_oak";

  if (row.delivered) {
    return {
      unitKey: row.doorCode,
      modelCode,
      finishCode,
      publicLocationKey: "DELIVERED",
      qcPassed: true,
      delivered: true,
    };
  }

  // Strictly READY only if passed QC AND in ready location (never packaging alone!)
  if (row.locationKind === "ready" && row.qualityStatus === "PASSED") {
    return {
      unitKey: row.doorCode,
      modelCode,
      finishCode,
      publicLocationKey: "READY",
      qcPassed: true,
      delivered: false,
    };
  }

  // Rework or stopped doors are unified into customer-safe IN_PROCESSING (never expose internal failure/stop details)
  if (row.isStopped || row.isRework || row.locationKind === "quality_hold") {
    return {
      unitKey: row.doorCode,
      modelCode,
      finishCode,
      publicLocationKey: "IN_PROCESSING",
      qcPassed: false,
      delivered: false,
    };
  }

  if (row.locationKind === "quality_queue") {
    return {
      unitKey: row.doorCode,
      modelCode,
      finishCode,
      publicLocationKey: "AWAITING_QC",
      qcPassed: false,
      delivered: false,
    };
  }

  // Queued doors waiting for next station are NEVER misrepresented as active station work (Section 14)
  if (row.locationKind === "interstation_queue") {
    return {
      unitKey: row.doorCode,
      modelCode,
      finishCode,
      publicLocationKey: "QUEUED_NEXT",
      qcPassed: false,
      delivered: false,
    };
  }

  if (row.locationKind === "station") {
    const stationMap: Record<string, PublicDoorLocationKey> = {
      CLADDING: "CLADDING",
      CUTTING: "CUTTING",
      AUTO_LINE: "AUTO_LINE",
      FRAMES: "FRAMES",
      PACKAGING: "PACKAGING",
    };
    return {
      unitKey: row.doorCode,
      modelCode,
      finishCode,
      publicLocationKey:
        (row.locationStation && stationMap[row.locationStation]) || "UNKNOWN",
      qcPassed: false,
      delivered: false,
    };
  }

  return {
    unitKey: row.doorCode,
    modelCode,
    finishCode,
    publicLocationKey: "UNKNOWN",
    qcPassed: false,
    delivered: false,
  };
}

/**
 * Resolves a public tracking token and returns strictly minimal public tracking data.
 *
 * Notice: `orderId` or `code` query parameters are NOT accepted here by design!
 */
export async function resolvePublicTrackingByToken(params: {
  rawToken: string | null | undefined;
  clientKey?: string;
  includeDemoCatalog?: boolean;
}): Promise<PublicTrackingApiResponse> {
  await ensurePublicTrackingSeeded();
  const cfg = await getConfig();
  const factory = buildFactoryBanner(cfg);
  const generatedAt = new Date().toISOString();
  const demoCatalog = params.includeDemoCatalog
    ? PUBLIC_DEMO_SCENARIOS
    : undefined;

  const cleanedToken = params.rawToken?.trim() ?? "";

  // 1. Missing token -> safe prompt asking for valid link (ZERO order data, ZERO search by orderId!)
  if (!cleanedToken) {
    return {
      ok: false,
      schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
      generatedAt,
      state: "MISSING_TOKEN",
      errorTitleAr: PUBLIC_MISSING_TOKEN_TITLE_AR,
      errorMessageAr: PUBLIC_MISSING_TOKEN_MESSAGE_AR,
      tracking: null,
      factory,
      ...(demoCatalog ? { demoCatalog } : {}),
    };
  }

  // 2. Rate limiting guard against enumeration / automated guessing
  const allowed = await checkAndConsumeRateLimit(
    params.clientKey ?? "internal-ssr",
    cfg.rateLimitMaxPerMinute
  );
  if (!allowed) {
    return {
      ok: false,
      schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
      generatedAt,
      state: "RATE_LIMITED",
      errorTitleAr: PUBLIC_RATE_LIMITED_TITLE_AR,
      errorMessageAr: PUBLIC_RATE_LIMITED_MESSAGE_AR,
      tracking: null,
      factory,
      ...(demoCatalog ? { demoCatalog } : {}),
    };
  }

  // 3. Cryptographic hash lookup ONLY
  const tokenHash = hashTrackingToken(cleanedToken);
  const link = await prisma.publicTrackingLink.findUnique({
    where: { tokenHash },
  });

  if (!link) {
    return {
      ok: false,
      schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
      generatedAt,
      state: "INVALID_TOKEN",
      errorTitleAr: PUBLIC_INVALID_LINK_TITLE_AR,
      errorMessageAr: PUBLIC_INVALID_LINK_MESSAGE_AR,
      tracking: null,
      factory,
      ...(demoCatalog ? { demoCatalog } : {}),
    };
  }

  const now = new Date();

  // 4. Revoked link check (ZERO order data returned!)
  if (link.revokedAt !== null) {
    return {
      ok: false,
      schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
      generatedAt,
      state: cfg.unifyInvalidAndExpiredErrors
        ? "INVALID_TOKEN"
        : "REVOKED_TOKEN",
      errorTitleAr: PUBLIC_INVALID_LINK_TITLE_AR,
      errorMessageAr: PUBLIC_INVALID_LINK_MESSAGE_AR,
      tracking: null,
      factory,
      ...(demoCatalog ? { demoCatalog } : {}),
    };
  }

  // 5. Expiry check (ZERO order data returned!)
  if (link.expiresAt.getTime() <= now.getTime()) {
    if (cfg.unifyInvalidAndExpiredErrors) {
      return {
        ok: false,
        schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
        generatedAt,
        state: "INVALID_TOKEN",
        errorTitleAr: PUBLIC_INVALID_LINK_TITLE_AR,
        errorMessageAr: PUBLIC_INVALID_LINK_MESSAGE_AR,
        tracking: null,
        factory,
        ...(demoCatalog ? { demoCatalog } : {}),
      };
    }
    return {
      ok: false,
      schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
      generatedAt,
      state: "EXPIRED_TOKEN",
      errorTitleAr: PUBLIC_EXPIRED_LINK_TITLE_AR,
      errorMessageAr: PUBLIC_EXPIRED_LINK_MESSAGE_AR,
      tracking: null,
      factory,
      ...(demoCatalog ? { demoCatalog } : {}),
    };
  }

  // 6. Load ONLY the single linked order snapshot (never loads other orders!)
  const snapshot = await prisma.publicTrackingOrderSnapshot.findUnique({
    where: { orderCode: link.orderCode },
  });

  if (!snapshot) {
    return {
      ok: false,
      schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
      generatedAt,
      state: "INVALID_TOKEN",
      errorTitleAr: PUBLIC_INVALID_LINK_TITLE_AR,
      errorMessageAr: PUBLIC_INVALID_LINK_MESSAGE_AR,
      tracking: null,
      factory,
      ...(demoCatalog ? { demoCatalog } : {}),
    };
  }

  // Record access telemetry without ever creating fake production events (Section 30)
  await prisma.publicTrackingLink
    .update({
      where: { id: link.id },
      data: {
        lastAccessedAt: now,
        accessCount: { increment: 1 },
      },
    })
    .catch(() => null);

  let units = (snapshot.doorUnitsJson as unknown as PublicTrackingUnitInput[]) ?? [];
  const timestamps: PublicTrackingStageTimestamps = {
    ...(snapshot.stageTimestampsJson as unknown as PublicTrackingStageTimestamps),
  };
  let declaredLifecycleState =
    snapshot.overallLifecycleState as PublicOrderLifecycleState;
  let lastPublicUpdateAt = snapshot.lastPublicUpdateAt?.toISOString() ?? null;

  // 7. Live PostgreSQL reconciliation for ORD-2026-0042 (Screens 10 / 11 / 12 / 16)
  if (snapshot.reconcileWithProductionBoard) {
    const boardCount = await prisma.productionBoardDoor.count({
      where: { orderCode: snapshot.orderCode },
    });
    if (boardCount === 0) {
      if (!isAutoSeedDisabled()) {
        await seedProductionBoardData(prisma, false).catch(() => null);
      }
    }

    const [liveDoors, liveDelivery] = await Promise.all([
      prisma.productionBoardDoor.findMany({
        where: { orderCode: snapshot.orderCode },
        select: {
          doorCode: true,
          modelCode: true,
          colorCode: true,
          locationKind: true,
          locationStation: true,
          isStopped: true,
          isRework: true,
          qualityStatus: true,
          delivered: true,
          lastProgressAt: true,
        },
        orderBy: { doorCode: "asc" },
      }),
      // Latest ACTIVE permit (cancelled permits are kept as history since P1).
      prisma.deliveryPermitRecord.findFirst({
        where: { orderCode: snapshot.orderCode, status: { not: "CANCELLED" } },
        orderBy: { issuedAt: "desc" },
        select: {
          status: true,
          deliveredAt: true,
        },
      }),
    ]);

    if (liveDoors.length > 0) {
      units = liveDoors.map(mapProductionBoardDoorToPublicUnit);

      // Compute documented last update strictly from latest door progress or delivery timestamp
      let latestMs = snapshot.lastPublicUpdateAt?.getTime() ?? 0;
      for (const d of liveDoors) {
        const ms = d.lastProgressAt.getTime();
        if (ms > latestMs) latestMs = ms;
      }
      if (liveDelivery?.deliveredAt) {
        const delMs = liveDelivery.deliveredAt.getTime();
        if (delMs > latestMs) latestMs = delMs;
      }
      if (latestMs > 0) {
        lastPublicUpdateAt = new Date(latestMs).toISOString();
      }
    }

    if (liveDelivery?.status === "DELIVERED" && liveDelivery.deliveredAt) {
      declaredLifecycleState = "DELIVERED";
      timestamps.deliveredAt = liveDelivery.deliveredAt.toISOString();
      units = units.map((u) => ({
        ...u,
        publicLocationKey: "DELIVERED",
        qcPassed: true,
        delivered: true,
      }));
    }
  }

  const effectiveWhatsAppNumber =
    cfg.factoryWhatsAppMode === "CONFIGURED" ? cfg.factoryWhatsAppNumber : null;

  const tracking = buildPublicTrackingView({
    orderCode: snapshot.orderCode,
    rawCustomerName: snapshot.rawCustomerName,
    declaredLifecycleState,
    stationVisibilityPolicy:
      snapshot.stationVisibilityPolicy as StationVisibilityPolicy,
    units,
    timestamps,
    expectedReadyAt: snapshot.expectedReadyAt?.toISOString() ?? null,
    expectedReadyConfidence:
      snapshot.expectedReadyConfidence as ExpectedDateConfidence,
    expectedDeliveryAt: snapshot.expectedDeliveryAt?.toISOString() ?? null,
    expectedDeliveryConfidence:
      snapshot.expectedDeliveryConfidence as ExpectedDateConfidence,
    lastPublicUpdateAt,
    specialNoticeAr: snapshot.specialNoticeAr,
    factoryDisplayName: cfg.factoryDisplayNameAr,
    factorySubtitleAr: cfg.factorySubtitleAr,
    factoryWhatsAppNumber: effectiveWhatsAppNumber,
    canSimulateDemoProgress:
      !snapshot.reconcileWithProductionBoard && link.isDemoLink,
  });

  return {
    ok: true,
    schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
    generatedAt,
    state: "VALID",
    errorTitleAr: null,
    errorMessageAr: null,
    tracking,
    factory,
    ...(demoCatalog ? { demoCatalog } : {}),
  };
}

export type PublicTrackingActionPayload =
  | {
      action: "ISSUE_SECURE_LINK";
      role: string;
      orderCode: string;
      ttlDays?: number;
      actorName?: string;
    }
  | {
      action: "REVOKE_TRACKING_LINK";
      role: string;
      trackingLinkId: string;
      reasonAr?: string;
      actorName?: string;
    }
  | {
      action: "RENEW_TRACKING_LINK";
      role: string;
      trackingLinkId: string;
      ttlDays?: number;
      actorName?: string;
    }
  | {
      action: "DEMO_ADVANCE_DOOR_READY";
      demoToken: string;
    }
  | {
      action: "DEMO_COMPLETE_ALL_READY";
      demoToken: string;
    }
  | {
      action: "DEMO_RECORD_DELIVERY";
      demoToken: string;
    }
  | {
      action: "DEMO_TOGGLE_WHATSAPP_CONFIG";
      configured: boolean;
      phoneNumber?: string;
    }
  | {
      action: "DEMO_RESET";
    };

export async function executePublicTrackingAction(
  payload: PublicTrackingActionPayload
): Promise<Record<string, unknown>> {
  await ensurePublicTrackingSeeded();

  if (payload.action === "ISSUE_SECURE_LINK") {
    if (!STAFF_LINK_MANAGEMENT_ROLES.has(payload.role)) {
      throw new PublicTrackingServiceError(
        "غير مصرح لهذا الدور بإصدار روابط تتبع عامة للطلبات.",
        403,
        "FORBIDDEN_ROLE"
      );
    }

    const orderCode = payload.orderCode.trim().toUpperCase();
    if (!orderCode) {
      throw new PublicTrackingServiceError("رقم الطلب مطلوب.", 400, "MISSING_ORDER");
    }

    // Ensure a sanitized public snapshot exists for the target order (pulling from ManagedOrder/PortalOrder if needed)
    let snapshot = await prisma.publicTrackingOrderSnapshot.findUnique({
      where: { orderCode },
    });

    if (!snapshot) {
      const managed = await prisma.managedOrder.findUnique({
        where: { orderCode },
        select: {
          orderCode: true,
          customerName: true,
          status: true,
          totalDoors: true,
          deliveryDate: true,
          deliveredAt: true,
          orderCreatedAt: true,
          lastActivityAt: true,
        },
      });
      if (!managed) {
        throw new PublicTrackingServiceError(
          `لم يتم العثور على الطلب ${orderCode} لإصدار رابط تتبع.`,
          404,
          "ORDER_NOT_FOUND"
        );
      }

      const defaultUnits: PublicTrackingUnitInput[] = Array.from(
        { length: Math.max(1, managed.totalDoors) },
        (_, idx) => ({
          unitKey: `${orderCode}-U${String(idx + 1).padStart(2, "0")}`,
          modelCode: "FLAT",
          finishCode: "light_oak",
          publicLocationKey:
            managed.status === "DELIVERED"
              ? "DELIVERED"
              : managed.status === "READY"
                ? "READY"
                : managed.status === "IN_PRODUCTION"
                  ? "CUTTING"
                  : "AWAITING_START",
          qcPassed: managed.status === "READY" || managed.status === "DELIVERED",
          delivered: managed.status === "DELIVERED",
        })
      );

      snapshot = await prisma.publicTrackingOrderSnapshot.create({
        data: {
          orderCode: managed.orderCode,
          rawCustomerName: managed.customerName,
          overallLifecycleState:
            managed.status === "SUBMITTED" ? "RECEIVED" : managed.status,
          stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
          reconcileWithProductionBoard: false,
          expectedReadyAt: managed.deliveryDate,
          expectedReadyConfidence: managed.deliveryDate
            ? "ESTIMATED"
            : "UNAVAILABLE",
          expectedDeliveryAt: null,
          expectedDeliveryConfidence: "UNAVAILABLE",
          lastPublicUpdateAt: managed.lastActivityAt,
          stageTimestampsJson: {
            receivedAt: managed.orderCreatedAt.toISOString(),
            reviewedAt: null,
            approvedAt: null,
            productionStartedAt: null,
            readyAt: null,
            deliveredAt: managed.deliveredAt?.toISOString() ?? null,
          } as unknown as Prisma.InputJsonValue,
          specialNoticeAr: null,
          doorUnitsJson: defaultUnits as unknown as Prisma.InputJsonValue,
          source: "LIVE",
        },
      });
    }

    const ttlDays = Math.min(365, Math.max(1, Math.round(payload.ttlDays ?? 30)));
    const rawToken = generateSecureTrackingToken();
    const tokenHash = hashTrackingToken(rawToken);
    const trackingLinkId = `TRK-LIVE-${Date.now().toString(36).toUpperCase()}`;
    const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);

    await prisma.publicTrackingLink.create({
      data: {
        trackingLinkId,
        orderCode: snapshot.orderCode,
        tokenHash,
        tokenPrefix: buildNonSecretTokenPrefix(rawToken),
        allowedScope: "PUBLIC_ORDER_TRACKING",
        isDemoLink: false,
        issuedBy: payload.actorName?.trim() || payload.role,
        expiresAt,
        source: "LIVE",
      },
    });

    return {
      ok: true,
      trackingLinkId,
      orderCode: snapshot.orderCode,
      token: rawToken, // Returned ONCE upon issuance; DB retains ONLY tokenHash!
      relativeTrackUrl: `/track?t=${encodeURIComponent(rawToken)}`,
      expiresAt: expiresAt.toISOString(),
      entropyBits: 192,
      messageAr:
        "تم إصدار رابط تتبع عام عشوائي غير قابل للتخمين (192-bit CSPRNG) وحفظ بصمته المشفرة فقط.",
    };
  }

  if (payload.action === "REVOKE_TRACKING_LINK") {
    if (!STAFF_LINK_MANAGEMENT_ROLES.has(payload.role)) {
      throw new PublicTrackingServiceError(
        "غير مصرح لهذا الدور بإلغاء روابط التتبع.",
        403,
        "FORBIDDEN_ROLE"
      );
    }

    const link = await prisma.publicTrackingLink.findUnique({
      where: { trackingLinkId: payload.trackingLinkId },
    });
    if (!link) {
      throw new PublicTrackingServiceError(
        "لم يتم العثور على رابط التتبع المطلوب.",
        404,
        "LINK_NOT_FOUND"
      );
    }

    const revokedAt = new Date();
    await prisma.publicTrackingLink.update({
      where: { id: link.id },
      data: {
        revokedAt,
        revokedBy: payload.actorName?.trim() || payload.role,
        revokeReasonAr: payload.reasonAr?.trim() || "إلغاء إداري للرابط.",
      },
    });

    return {
      ok: true,
      trackingLinkId: link.trackingLinkId,
      revokedAt: revokedAt.toISOString(),
    };
  }

  if (payload.action === "RENEW_TRACKING_LINK") {
    if (!STAFF_LINK_MANAGEMENT_ROLES.has(payload.role)) {
      throw new PublicTrackingServiceError(
        "غير مصرح لهذا الدور بتجديد روابط التتبع.",
        403,
        "FORBIDDEN_ROLE"
      );
    }

    const oldLink = await prisma.publicTrackingLink.findUnique({
      where: { trackingLinkId: payload.trackingLinkId },
    });
    if (!oldLink) {
      throw new PublicTrackingServiceError(
        "لم يتم العثور على رابط التتبع المراد تجديده.",
        404,
        "LINK_NOT_FOUND"
      );
    }

    const now = new Date();
    const ttlDays = Math.min(365, Math.max(1, Math.round(payload.ttlDays ?? 30)));
    const newRawToken = generateSecureTrackingToken();
    const newHash = hashTrackingToken(newRawToken);
    const newLinkId = `TRK-LIVE-${Date.now().toString(36).toUpperCase()}`;
    const expiresAt = new Date(now.getTime() + ttlDays * 86_400_000);

    await prisma.$transaction([
      prisma.publicTrackingLink.update({
        where: { id: oldLink.id },
        data: {
          revokedAt: now,
          revokedBy: payload.actorName?.trim() || payload.role,
          revokeReasonAr: `تم التجديد وإصدار رابط بديل (${newLinkId}).`,
        },
      }),
      prisma.publicTrackingLink.create({
        data: {
          trackingLinkId: newLinkId,
          orderCode: oldLink.orderCode,
          tokenHash: newHash,
          tokenPrefix: buildNonSecretTokenPrefix(newRawToken),
          allowedScope: "PUBLIC_ORDER_TRACKING",
          isDemoLink: false,
          issuedBy: payload.actorName?.trim() || payload.role,
          expiresAt,
          source: "LIVE",
        },
      }),
    ]);

    return {
      ok: true,
      previousTrackingLinkId: oldLink.trackingLinkId,
      trackingLinkId: newLinkId,
      orderCode: oldLink.orderCode,
      token: newRawToken,
      relativeTrackUrl: `/track?t=${encodeURIComponent(newRawToken)}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  // ---- DEMO-ONLY SIMULATION ACTIONS (invoked strictly from ?demo=1 tools) ----

  if (payload.action === "DEMO_TOGGLE_WHATSAPP_CONFIG") {
    const configured = Boolean(payload.configured);
    const phone = configured
      ? payload.phoneNumber?.trim() || PUBLIC_DEMO_CONFIGURED_WHATSAPP_NUMBER
      : null;

    await prisma.publicTrackingConfig.upsert({
      where: { id: "singleton" },
      update: {
        factoryWhatsAppMode: configured ? "CONFIGURED" : "UNCONFIGURED",
        factoryWhatsAppNumber: phone,
      },
      create: {
        id: "singleton",
        factoryDisplayNameAr: PUBLIC_FACTORY_DISPLAY_NAME_AR,
        factorySubtitleAr: PUBLIC_FACTORY_SUBTITLE_AR,
        factoryWhatsAppMode: configured ? "CONFIGURED" : "UNCONFIGURED",
        factoryWhatsAppNumber: phone,
      },
    });

    return {
      ok: true,
      configured,
      messageAr: configured
        ? "تم تفعيل رقم واتساب المصنع في وضع العرض التجريبي."
        : "تم إلغاء تهيئة رقم واتساب المصنع لاختبار رسالة البديل ونسخ الاستفسار.",
    };
  }

  if (payload.action === "DEMO_RESET") {
    await seedPublicTrackingData(prisma, true);
    return {
      ok: true,
      messageAr:
        "تمت إعادة ضبط بيانات العرض التجريبي لصفحة التتبع بنجاح مع الحفاظ على الروابط الحية.",
    };
  }

  // Demo progress actions require a valid demo token pointing to a non-board-locked demo snapshot
  const tokenHash = hashTrackingToken(payload.demoToken);
  const link = await prisma.publicTrackingLink.findUnique({
    where: { tokenHash },
  });
  if (!link || !link.isDemoLink || link.revokedAt || link.expiresAt <= new Date()) {
    throw new PublicTrackingServiceError(
      "أدوات المحاكاة متاحة فقط لروابط العرض التجريبي الصالحة.",
      400,
      "INVALID_DEMO_TOKEN"
    );
  }

  const snapshot = await prisma.publicTrackingOrderSnapshot.findUnique({
    where: { orderCode: link.orderCode },
  });
  if (!snapshot) {
    throw new PublicTrackingServiceError(
      "سجل الطلب التجريبي غير موجود.",
      404,
      "SNAPSHOT_NOT_FOUND"
    );
  }
  if (snapshot.reconcileWithProductionBoard) {
    throw new PublicTrackingServiceError(
      "الطلب المرجعي ORD-2026-0042 مرتبط حياً بلوحة الإنتاج (10) والجودة (12) — جرّب المحاكاة على طلب التوزيع التجريبي ORD-2026-0048 أو الطلب الجاهز ORD-2026-0072.",
      400,
      "LIVE_RECONCILED_ORDER"
    );
  }

  const units = [
    ...((snapshot.doorUnitsJson as unknown as PublicTrackingUnitInput[]) ?? []),
  ];
  const timestamps: PublicTrackingStageTimestamps = {
    ...(snapshot.stageTimestampsJson as unknown as PublicTrackingStageTimestamps),
  };
  const now = new Date();
  const nowIso = now.toISOString();

  if (payload.action === "DEMO_ADVANCE_DOOR_READY") {
    const nextIdx = units.findIndex(
      (u) => !u.delivered && !isDoorOfficiallyReady(u)
    );
    if (nextIdx === -1) {
      throw new PublicTrackingServiceError(
        "جميع أبواب هذا الطلب التجريبي جاهزة بالفعل.",
        400,
        "ALREADY_ALL_READY"
      );
    }

    // Must explicitly pass QC to become READY (Section 30 & Scenario 7/8)
    units[nextIdx] = {
      ...units[nextIdx]!,
      publicLocationKey: "READY",
      qcPassed: true,
      delivered: false,
    };

    const allReady = units.every((u) => isDoorOfficiallyReady(u));
    if (!timestamps.approvedAt) timestamps.approvedAt = nowIso;
    if (!timestamps.productionStartedAt) timestamps.productionStartedAt = nowIso;
    if (allReady) timestamps.readyAt = nowIso;

    await prisma.publicTrackingOrderSnapshot.update({
      where: { id: snapshot.id },
      data: {
        overallLifecycleState: allReady ? "READY" : "IN_PRODUCTION",
        lastPublicUpdateAt: now,
        stageTimestampsJson: timestamps as unknown as Prisma.InputJsonValue,
        doorUnitsJson: units as unknown as Prisma.InputJsonValue,
      },
    });

    const refreshed = await resolvePublicTrackingByToken({
      rawToken: payload.demoToken,
      includeDemoCatalog: true,
    });
    return {
      ok: true,
      messageAr: allReady
        ? "اجتاز آخر باب فحص الجودة النهائي — انتقل الطلب إلى مرحلة «جاهز» (دون تسجيل تسليم تلقائي)."
        : "تم تسجيل اجتياز باب إضافي لفحص الجودة النهائي وانتقاله إلى «جاهزة».",
      response: refreshed,
    };
  }

  if (payload.action === "DEMO_COMPLETE_ALL_READY") {
    const updatedUnits = units.map((u) => ({
      ...u,
      publicLocationKey: "READY" as const,
      qcPassed: true,
      delivered: false,
    }));
    if (!timestamps.receivedAt) timestamps.receivedAt = nowIso;
    if (!timestamps.reviewedAt) timestamps.reviewedAt = nowIso;
    if (!timestamps.approvedAt) timestamps.approvedAt = nowIso;
    if (!timestamps.productionStartedAt) timestamps.productionStartedAt = nowIso;
    timestamps.readyAt = nowIso;
    timestamps.deliveredAt = null;

    await prisma.publicTrackingOrderSnapshot.update({
      where: { id: snapshot.id },
      data: {
        overallLifecycleState: "READY",
        lastPublicUpdateAt: now,
        stageTimestampsJson: timestamps as unknown as Prisma.InputJsonValue,
        doorUnitsJson: updatedUnits as unknown as Prisma.InputJsonValue,
      },
    });

    const refreshed = await resolvePublicTrackingByToken({
      rawToken: payload.demoToken,
      includeDemoCatalog: true,
    });
    return {
      ok: true,
      messageAr:
        "اكتملت جاهزية جميع الأبواب بعد اجتياز فحص الجودة — المرحلة العامة الآن «جاهز» ولم يُسجّل تسليم بعد.",
      response: refreshed,
    };
  }

  if (payload.action === "DEMO_RECORD_DELIVERY") {
    const allReadyOrDelivered = units.every(
      (u) => u.delivered || isDoorOfficiallyReady(u)
    );
    if (!allReadyOrDelivered) {
      throw new PublicTrackingServiceError(
        "لا يمكن تسجيل حدث تسليم فعلي قبل اكتمال جاهزية جميع أبواب الطلب واجتيازها لفحص الجودة.",
        400,
        "NOT_ALL_DOORS_READY"
      );
    }

    const deliveredUnits = units.map((u) => ({
      ...u,
      publicLocationKey: "DELIVERED" as const,
      qcPassed: true,
      delivered: true,
    }));
    if (!timestamps.readyAt) timestamps.readyAt = nowIso;
    timestamps.deliveredAt = nowIso;

    await prisma.publicTrackingOrderSnapshot.update({
      where: { id: snapshot.id },
      data: {
        overallLifecycleState: "DELIVERED",
        lastPublicUpdateAt: now,
        specialNoticeAr:
          "تم تسجيل حدث التسليم الميداني الموثق لجميع أبواب الطلب بنجاح.",
        stageTimestampsJson: timestamps as unknown as Prisma.InputJsonValue,
        doorUnitsJson: deliveredUnits as unknown as Prisma.InputJsonValue,
      },
    });

    const refreshed = await resolvePublicTrackingByToken({
      rawToken: payload.demoToken,
      includeDemoCatalog: true,
    });
    return {
      ok: true,
      messageAr: "تم توثيق حدث التسليم الفعلي للطلب واكتمل المسار بالكامل.",
      response: refreshed,
    };
  }

  throw new PublicTrackingServiceError("إجراء غير معروف.", 400, "UNKNOWN_ACTION");
}
