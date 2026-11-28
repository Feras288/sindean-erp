import { Prisma, type PrismaClient } from "@prisma/client";
import {
  PUBLIC_FACTORY_DISPLAY_NAME_AR,
  PUBLIC_FACTORY_SUBTITLE_AR,
} from "../src/domain/public-tracking/config";
import type {
  PublicTrackingStageTimestamps,
  PublicTrackingUnitInput,
} from "../src/domain/public-tracking/types";
import {
  buildNonSecretTokenPrefix,
  hashTrackingToken,
} from "../src/lib/security/tracking-token";

/**
 * Concurrency-safe, idempotent seed for SINDEAN Screen 21 — Public Order Tracking (/track).
 *
 * Guarantees:
 * - Stores ONLY SHA-256 hashes in `PublicTrackingLink.tokenHash`.
 * - Seeds all 8 required customer scenarios (including canonical ORD-2026-0042 live-reconciled
 *   with ProductionBoardDoor + separate 7/3/2 split demo order ORD-2026-0048) plus expired & revoked links.
 * - Deterministic static timestamps (never shifts randomly on page reload).
 * - Demo reset strictly preserves `source: "LIVE"` user/staff-issued links and snapshots.
 */

interface SeedOrderSpec {
  orderCode: string;
  rawCustomerName: string;
  overallLifecycleState: string;
  stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS" | "SIMPLIFIED_PRODUCTION";
  reconcileWithProductionBoard: boolean;
  expectedReadyAt: Date | null;
  expectedReadyConfidence: "ESTIMATED" | "CONFIRMED" | "UNAVAILABLE";
  expectedDeliveryAt: Date | null;
  expectedDeliveryConfidence: "ESTIMATED" | "CONFIRMED" | "UNAVAILABLE";
  lastPublicUpdateAt: Date | null;
  stageTimestamps: PublicTrackingStageTimestamps;
  specialNoticeAr: string | null;
  doorUnits: PublicTrackingUnitInput[];
}

function buildOrder42FallbackUnits(): PublicTrackingUnitInput[] {
  return [
    { unitKey: "DR-000481", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "DR-000482", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "DR-000483", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "DR-000484", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "DR-000485", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "DR-000486", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "DR-000487", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "DR-000488", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "AUTO_LINE", qcPassed: false, delivered: false },
    { unitKey: "DR-000489", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "FRAMES", qcPassed: false, delivered: false },
    { unitKey: "DR-000490", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "QUEUED_NEXT", qcPassed: false, delivered: false },
    { unitKey: "DR-000491", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "IN_PROCESSING", qcPassed: false, delivered: false },
    { unitKey: "DR-000492", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "IN_PROCESSING", qcPassed: false, delivered: false },
  ];
}

/**
 * Dedicated separate demo order ORD-2026-0048 implementing the exact 7 / 3 / 2 split (Sections 13 & 15):
 * - 7 Ready (3 FLAT, 2 LINE-H, 2 GLASS-S — all passed QC)
 * - 3 Packaging (2 LINE-H, 1 GLASS-S — NOT passed QC yet -> strictly NOT counted ready!)
 * - 2 Cutting (1 FLAT, 1 GLASS-S)
 * Total = 12 doors.
 */
function buildOrder48Split732Units(): PublicTrackingUnitInput[] {
  return [
    // 7 Ready (3 FLAT, 2 LINE-H, 2 GLASS-S)
    { unitKey: "U48-01", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "U48-02", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "U48-03", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "U48-04", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "U48-05", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "U48-06", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "READY", qcPassed: true, delivered: false },
    { unitKey: "U48-07", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "READY", qcPassed: true, delivered: false },
    // 3 Packaging (pending final QC — never counted ready!)
    { unitKey: "U48-08", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "PACKAGING", qcPassed: false, delivered: false },
    { unitKey: "U48-09", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "PACKAGING", qcPassed: false, delivered: false },
    { unitKey: "U48-10", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "PACKAGING", qcPassed: false, delivered: false },
    // 2 Cutting
    { unitKey: "U48-11", modelCode: "FLAT", finishCode: "charcoal_gray", publicLocationKey: "CUTTING", qcPassed: false, delivered: false },
    { unitKey: "U48-12", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "CUTTING", qcPassed: false, delivered: false },
  ];
}

function buildSeededOrderSnapshots(): SeedOrderSpec[] {
  return [
    // 1. Canonical Reference Order ORD-2026-0042 (Live-reconciled with ProductionBoardDoor)
    {
      orderCode: "ORD-2026-0042",
      rawCustomerName: "مؤسسة الريان للمقاولات",
      overallLifecycleState: "IN_PRODUCTION",
      stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
      reconcileWithProductionBoard: true,
      expectedReadyAt: new Date("2026-11-28T16:00:00+03:00"),
      expectedReadyConfidence: "ESTIMATED",
      expectedDeliveryAt: new Date("2026-12-01T11:00:00+03:00"),
      expectedDeliveryConfidence: "ESTIMATED",
      lastPublicUpdateAt: new Date("2026-11-25T06:45:00+03:00"),
      stageTimestamps: {
        receivedAt: "2026-11-19T09:15:00+03:00",
        reviewedAt: "2026-11-20T11:30:00+03:00",
        approvedAt: "2026-11-21T14:00:00+03:00",
        productionStartedAt: "2026-11-22T08:30:00+03:00",
        readyAt: null,
        deliveredAt: null,
      },
      specialNoticeAr: null,
      doorUnits: buildOrder42FallbackUnits(),
    },

    // 2. Dedicated 7/3/2 Split Order ORD-2026-0048
    {
      orderCode: "ORD-2026-0048",
      rawCustomerName: "شركة المدار للتطوير العمراني",
      overallLifecycleState: "IN_PRODUCTION",
      stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
      reconcileWithProductionBoard: false,
      expectedReadyAt: new Date("2026-11-28T15:00:00+03:00"),
      expectedReadyConfidence: "ESTIMATED",
      expectedDeliveryAt: new Date("2026-12-02T10:00:00+03:00"),
      expectedDeliveryConfidence: "ESTIMATED",
      lastPublicUpdateAt: new Date("2026-11-25T06:10:00+03:00"),
      stageTimestamps: {
        receivedAt: "2026-11-18T10:00:00+03:00",
        reviewedAt: "2026-11-19T12:20:00+03:00",
        approvedAt: "2026-11-20T15:45:00+03:00",
        productionStartedAt: "2026-11-21T09:00:00+03:00",
        readyAt: null,
        deliveredAt: null,
      },
      specialNoticeAr: null,
      doorUnits: buildOrder48Split732Units(),
    },

    // 3. Fully Ready Order ORD-2026-0072 (5/5 passed QC, NOT yet delivered)
    {
      orderCode: "ORD-2026-0072",
      rawCustomerName: "مؤسسة تلال الغربية",
      overallLifecycleState: "READY",
      stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
      reconcileWithProductionBoard: false,
      expectedReadyAt: new Date("2026-11-24T14:00:00+03:00"),
      expectedReadyConfidence: "CONFIRMED",
      expectedDeliveryAt: new Date("2026-11-27T11:00:00+03:00"),
      expectedDeliveryConfidence: "ESTIMATED",
      lastPublicUpdateAt: new Date("2026-11-24T14:15:00+03:00"),
      stageTimestamps: {
        receivedAt: "2026-11-11T09:00:00+03:00",
        reviewedAt: "2026-11-12T10:30:00+03:00",
        approvedAt: "2026-11-13T13:15:00+03:00",
        productionStartedAt: "2026-11-15T08:00:00+03:00",
        readyAt: "2026-11-24T14:15:00+03:00",
        deliveredAt: null,
      },
      specialNoticeAr: null,
      doorUnits: [
        { unitKey: "U72-01", modelCode: "LINE-H", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
        { unitKey: "U72-02", modelCode: "LINE-H", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
        { unitKey: "U72-03", modelCode: "LINE-H", finishCode: "light_oak", publicLocationKey: "READY", qcPassed: true, delivered: false },
        { unitKey: "U72-04", modelCode: "FLAT", finishCode: "snow_white", publicLocationKey: "READY", qcPassed: true, delivered: false },
        { unitKey: "U72-05", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "READY", qcPassed: true, delivered: false },
      ],
    },

    // 4. Delivered Order ORD-2026-0054 (Documented handover event)
    {
      orderCode: "ORD-2026-0054",
      rawCustomerName: "مجموعة الروافد السكنية",
      overallLifecycleState: "DELIVERED",
      stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
      reconcileWithProductionBoard: false,
      expectedReadyAt: new Date("2026-11-10T15:00:00+03:00"),
      expectedReadyConfidence: "CONFIRMED",
      expectedDeliveryAt: new Date("2026-11-12T15:40:00+03:00"),
      expectedDeliveryConfidence: "CONFIRMED",
      lastPublicUpdateAt: new Date("2026-11-12T15:40:00+03:00"),
      stageTimestamps: {
        receivedAt: "2026-10-30T09:30:00+03:00",
        reviewedAt: "2026-10-31T11:00:00+03:00",
        approvedAt: "2026-11-01T14:20:00+03:00",
        productionStartedAt: "2026-11-03T08:00:00+03:00",
        readyAt: "2026-11-10T15:00:00+03:00",
        deliveredAt: "2026-11-12T15:40:00+03:00",
      },
      specialNoticeAr:
        "شكراً لاختياركم مصنع سنديان — تم توثيق تسليم جميع أبواب طلبكم بنجاح.",
      doorUnits: [
        { unitKey: "U54-01", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "DELIVERED", qcPassed: true, delivered: true },
        { unitKey: "U54-02", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "DELIVERED", qcPassed: true, delivered: true },
        { unitKey: "U54-03", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "DELIVERED", qcPassed: true, delivered: true },
        { unitKey: "U54-04", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "DELIVERED", qcPassed: true, delivered: true },
      ],
    },

    // 5. Order In Review ORD-2026-0051 (Not yet approved; expected date unavailable)
    {
      orderCode: "ORD-2026-0051",
      rawCustomerName: "شركة آفاق الإنشاء الحديثة",
      overallLifecycleState: "IN_REVIEW",
      stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
      reconcileWithProductionBoard: false,
      expectedReadyAt: null,
      expectedReadyConfidence: "UNAVAILABLE",
      expectedDeliveryAt: null,
      expectedDeliveryConfidence: "UNAVAILABLE",
      lastPublicUpdateAt: new Date("2026-11-24T17:20:00+03:00"),
      stageTimestamps: {
        receivedAt: "2026-11-24T14:00:00+03:00",
        reviewedAt: null,
        approvedAt: null,
        productionStartedAt: null,
        readyAt: null,
        deliveredAt: null,
      },
      specialNoticeAr:
        "طلبكم مسجل لدى فريق التنسيق الفني حالياً، وسيتم تحديث الموعد المتوقع فور صدور قرار الاعتماد.",
      doorUnits: [
        { unitKey: "U51-01", modelCode: "FLAT", finishCode: "snow_white", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U51-02", modelCode: "FLAT", finishCode: "snow_white", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U51-03", modelCode: "FLAT", finishCode: "snow_white", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U51-04", modelCode: "LINE-H", finishCode: "light_oak", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U51-05", modelCode: "LINE-H", finishCode: "light_oak", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U51-06", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
      ],
    },

    // 6. Correction Required ORD-2026-0039
    {
      orderCode: "ORD-2026-0039",
      rawCustomerName: "شركة أبحر العقارية",
      overallLifecycleState: "CORRECTION_REQUIRED",
      stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
      reconcileWithProductionBoard: false,
      expectedReadyAt: null,
      expectedReadyConfidence: "UNAVAILABLE",
      expectedDeliveryAt: null,
      expectedDeliveryConfidence: "UNAVAILABLE",
      lastPublicUpdateAt: new Date("2026-11-24T11:05:00+03:00"),
      stageTimestamps: {
        receivedAt: "2026-11-23T09:10:00+03:00",
        reviewedAt: "2026-11-24T11:05:00+03:00",
        approvedAt: null,
        productionStartedAt: null,
        readyAt: null,
        deliveredAt: null,
      },
      specialNoticeAr:
        "يتطلب الطلب استكمال بعض البيانات الفنية قبل إتمام الاعتماد والانتقال إلى التصنيع. يمكنك التواصل معنا عبر واتساب للمتابعة السريعة.",
      doorUnits: [
        { unitKey: "U39-01", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U39-02", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U39-03", modelCode: "LINE-H", finishCode: "natural_teak", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U39-04", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
      ],
    },

    // 7. Rejected at Review ORD-2026-0068
    {
      orderCode: "ORD-2026-0068",
      rawCustomerName: "مؤسسة الأفق للمشاريع",
      overallLifecycleState: "REJECTED",
      stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
      reconcileWithProductionBoard: false,
      expectedReadyAt: null,
      expectedReadyConfidence: "UNAVAILABLE",
      expectedDeliveryAt: null,
      expectedDeliveryConfidence: "UNAVAILABLE",
      lastPublicUpdateAt: new Date("2026-11-22T16:30:00+03:00"),
      stageTimestamps: {
        receivedAt: "2026-11-21T10:00:00+03:00",
        reviewedAt: "2026-11-22T16:30:00+03:00",
        approvedAt: null,
        productionStartedAt: null,
        readyAt: null,
        deliveredAt: null,
      },
      specialNoticeAr:
        "توقف الطلب عند مرحلة المراجعة دون اعتماد. للاستفسار أو تقديم طلب بديل يرجى التواصل مع مصنع سنديان.",
      doorUnits: [
        { unitKey: "U68-01", modelCode: "FLAT", finishCode: "charcoal_gray", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U68-02", modelCode: "FLAT", finishCode: "charcoal_gray", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
      ],
    },

    // 8. Cancelled Order ORD-2026-0069
    {
      orderCode: "ORD-2026-0069",
      rawCustomerName: "شركة السديم للتطوير",
      overallLifecycleState: "CANCELLED",
      stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
      reconcileWithProductionBoard: false,
      expectedReadyAt: null,
      expectedReadyConfidence: "UNAVAILABLE",
      expectedDeliveryAt: null,
      expectedDeliveryConfidence: "UNAVAILABLE",
      lastPublicUpdateAt: new Date("2026-11-23T13:00:00+03:00"),
      stageTimestamps: {
        receivedAt: "2026-11-20T09:00:00+03:00",
        reviewedAt: "2026-11-21T10:00:00+03:00",
        approvedAt: null,
        productionStartedAt: null,
        readyAt: null,
        deliveredAt: null,
      },
      specialNoticeAr:
        "تم إلغاء هذا الطلب ولا توجد عمليات تصنيع جارية له حالياً.",
      doorUnits: [
        { unitKey: "U69-01", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U69-02", modelCode: "GLASS-S", finishCode: "snow_white", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
        { unitKey: "U69-03", modelCode: "FLAT", finishCode: "light_oak", publicLocationKey: "AWAITING_START", qcPassed: false, delivered: false },
      ],
    },
  ];
}

interface SeedLinkSpec {
  trackingLinkId: string;
  orderCode: string;
  demoRawToken: string;
  scenarioKey: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokeReasonAr: string | null;
}

function buildSeededTrackingLinks(): SeedLinkSpec[] {
  const futureExpiry = new Date("2027-06-30T23:59:59+03:00");
  const pastExpiry = new Date("2026-10-01T00:00:00+03:00");

  return [
    {
      trackingLinkId: "TRK-DEMO-0042",
      orderCode: "ORD-2026-0042",
      demoRawToken: "DEMO-VALID-0042",
      scenarioKey: "canonical_0042",
      expiresAt: futureExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    // Compatibility alias for Screen 19 Notifications preview token
    {
      trackingLinkId: "TRK-DEMO-0042-COMMS",
      orderCode: "ORD-2026-0042",
      demoRawToken: "DEMO-TRK-0042",
      scenarioKey: "canonical_0042_comms",
      expiresAt: futureExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    {
      trackingLinkId: "TRK-DEMO-0048-732",
      orderCode: "ORD-2026-0048",
      demoRawToken: "DEMO-VALID-732",
      scenarioKey: "split_732",
      expiresAt: futureExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    {
      trackingLinkId: "TRK-DEMO-0072-READY",
      orderCode: "ORD-2026-0072",
      demoRawToken: "DEMO-VALID-READY",
      scenarioKey: "fully_ready",
      expiresAt: futureExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    {
      trackingLinkId: "TRK-DEMO-0054-DELIVERED",
      orderCode: "ORD-2026-0054",
      demoRawToken: "DEMO-VALID-DELIVERED",
      scenarioKey: "delivered",
      expiresAt: futureExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    {
      trackingLinkId: "TRK-DEMO-0051-REVIEW",
      orderCode: "ORD-2026-0051",
      demoRawToken: "DEMO-VALID-REVIEW",
      scenarioKey: "in_review",
      expiresAt: futureExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    {
      trackingLinkId: "TRK-DEMO-0039-CORRECTION",
      orderCode: "ORD-2026-0039",
      demoRawToken: "DEMO-VALID-CORRECTION",
      scenarioKey: "correction_required",
      expiresAt: futureExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    {
      trackingLinkId: "TRK-DEMO-0068-REJECTED",
      orderCode: "ORD-2026-0068",
      demoRawToken: "DEMO-VALID-REJECTED",
      scenarioKey: "rejected",
      expiresAt: futureExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    {
      trackingLinkId: "TRK-DEMO-0069-CANCELLED",
      orderCode: "ORD-2026-0069",
      demoRawToken: "DEMO-VALID-CANCELLED",
      scenarioKey: "cancelled",
      expiresAt: futureExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    {
      trackingLinkId: "TRK-DEMO-EXPIRED",
      orderCode: "ORD-2026-0042",
      demoRawToken: "DEMO-EXPIRED",
      scenarioKey: "expired",
      expiresAt: pastExpiry,
      revokedAt: null,
      revokeReasonAr: null,
    },
    {
      trackingLinkId: "TRK-DEMO-REVOKED",
      orderCode: "ORD-2026-0042",
      demoRawToken: "DEMO-REVOKED",
      scenarioKey: "revoked",
      expiresAt: futureExpiry,
      revokedAt: new Date("2026-11-20T12:00:00+03:00"),
      revokeReasonAr: "تم استبدال الرابط برابط تتبع أحدث.",
    },
  ];
}

export async function seedPublicTrackingData(
  prisma: PrismaClient,
  forceResetDemo = false
): Promise<void> {
  if (!forceResetDemo) {
    const [linkCount, snapshotCount] = await Promise.all([
      prisma.publicTrackingLink.count(),
      prisma.publicTrackingOrderSnapshot.count(),
    ]);
    if (linkCount > 0 && snapshotCount > 0) return;
  }

  if (forceResetDemo) {
    await prisma.$transaction([
      prisma.publicTrackingLink.deleteMany({
        where: { source: "SEEDED" },
      }),
      prisma.publicTrackingOrderSnapshot.deleteMany({
        where: { source: "SEEDED" },
      }),
      prisma.publicTrackingRateLimit.deleteMany({}),
    ]);
  }

  // Upsert singleton config (unconfigured WhatsApp by default — never invents fake numbers!)
  await prisma.publicTrackingConfig.upsert({
    where: { id: "singleton" },
    update: forceResetDemo
      ? {
          factoryDisplayNameAr: PUBLIC_FACTORY_DISPLAY_NAME_AR,
          factorySubtitleAr: PUBLIC_FACTORY_SUBTITLE_AR,
          factoryWhatsAppNumber: null,
          factoryWhatsAppMode: "UNCONFIGURED",
          unifyInvalidAndExpiredErrors: false,
        }
      : {},
    create: {
      id: "singleton",
      factoryDisplayNameAr: PUBLIC_FACTORY_DISPLAY_NAME_AR,
      factorySubtitleAr: PUBLIC_FACTORY_SUBTITLE_AR,
      factoryWhatsAppNumber: null,
      factoryWhatsAppMode: "UNCONFIGURED",
      defaultTokenTtlDays: 30,
      rateLimitMaxPerMinute: 60,
      unifyInvalidAndExpiredErrors: false,
    },
  });

  const snapshots = buildSeededOrderSnapshots();
  for (const snap of snapshots) {
    await prisma.publicTrackingOrderSnapshot.upsert({
      where: { orderCode: snap.orderCode },
      update: forceResetDemo
        ? {
            rawCustomerName: snap.rawCustomerName,
            overallLifecycleState: snap.overallLifecycleState,
            stationVisibilityPolicy: snap.stationVisibilityPolicy,
            reconcileWithProductionBoard: snap.reconcileWithProductionBoard,
            expectedReadyAt: snap.expectedReadyAt,
            expectedReadyConfidence: snap.expectedReadyConfidence,
            expectedDeliveryAt: snap.expectedDeliveryAt,
            expectedDeliveryConfidence: snap.expectedDeliveryConfidence,
            lastPublicUpdateAt: snap.lastPublicUpdateAt,
            stageTimestampsJson:
              snap.stageTimestamps as unknown as Prisma.InputJsonValue,
            specialNoticeAr: snap.specialNoticeAr,
            doorUnitsJson: snap.doorUnits as unknown as Prisma.InputJsonValue,
          }
        : {},
      create: {
        orderCode: snap.orderCode,
        rawCustomerName: snap.rawCustomerName,
        overallLifecycleState: snap.overallLifecycleState,
        stationVisibilityPolicy: snap.stationVisibilityPolicy,
        reconcileWithProductionBoard: snap.reconcileWithProductionBoard,
        expectedReadyAt: snap.expectedReadyAt,
        expectedReadyConfidence: snap.expectedReadyConfidence,
        expectedDeliveryAt: snap.expectedDeliveryAt,
        expectedDeliveryConfidence: snap.expectedDeliveryConfidence,
        lastPublicUpdateAt: snap.lastPublicUpdateAt,
        stageTimestampsJson:
          snap.stageTimestamps as unknown as Prisma.InputJsonValue,
        specialNoticeAr: snap.specialNoticeAr,
        doorUnitsJson: snap.doorUnits as unknown as Prisma.InputJsonValue,
        source: "SEEDED",
      },
    });
  }

  const links = buildSeededTrackingLinks();
  for (const link of links) {
    const tokenHash = hashTrackingToken(link.demoRawToken);
    await prisma.publicTrackingLink.upsert({
      where: { trackingLinkId: link.trackingLinkId },
      update: forceResetDemo
        ? {
            orderCode: link.orderCode,
            tokenHash,
            tokenPrefix: buildNonSecretTokenPrefix(link.demoRawToken),
            scenarioKey: link.scenarioKey,
            expiresAt: link.expiresAt,
            revokedAt: link.revokedAt,
            revokeReasonAr: link.revokeReasonAr,
          }
        : {},
      create: {
        trackingLinkId: link.trackingLinkId,
        orderCode: link.orderCode,
        tokenHash,
        tokenPrefix: buildNonSecretTokenPrefix(link.demoRawToken),
        scenarioKey: link.scenarioKey,
        allowedScope: "PUBLIC_ORDER_TRACKING",
        isDemoLink: true,
        issuedBy: "SEED_SYSTEM",
        expiresAt: link.expiresAt,
        revokedAt: link.revokedAt,
        revokeReasonAr: link.revokeReasonAr,
        source: "SEEDED",
      },
    });
  }
}
