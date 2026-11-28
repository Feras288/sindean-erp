// @vitest-environment node
import { afterAll, describe, expect, it } from "vitest";
import { EXECUTIVE_NAV_REGISTRY } from "@/components/dashboard/navigation-registry";
import { APPROVAL_NAV_REGISTRY } from "@/domain/approval/config";
import { DOCUMENTS_NAV_REGISTRY } from "@/domain/documents/config";
import { ORDER_DETAIL_NAV_REGISTRY } from "@/domain/order-detail/constants";
import { ORDER_REVIEW_NAV_REGISTRY } from "@/domain/order-review/engine";
import { ORDERS_NAV_REGISTRY } from "@/domain/orders/constants";
import { PRODUCTION_BOARD_NAV_REGISTRY } from "@/domain/production-board/config";
import { WO_CROSS_SCREEN_LINKS } from "@/domain/work-orders/constants";
import { getAuditWorkspace } from "@/lib/db/audit-service";
import { emitLiveBusinessNotification } from "@/lib/db/notifications-event-bridge";
import { getNotificationsWorkspace } from "@/lib/db/notifications-service";
import { prisma } from "@/lib/db/prisma";
import {
  executeStationAction,
  getStationWorkspace,
  StationServiceError,
} from "@/lib/db/station-service";
import { getIamUsersWorkspace } from "@/lib/db/users-service";

const TEST_PREFIX = "HYGIENE_TEST_9977";

async function cleanupTelemetryTestRows() {
  await prisma.centralAuditEvent.deleteMany({
    where: {
      OR: [
        { eventId: { contains: TEST_PREFIX } },
        { sourceEventId: { contains: TEST_PREFIX } },
      ],
    },
  });
  await prisma.deliveryAuditEvent.deleteMany({
    where: { eventId: { contains: TEST_PREFIX } },
  });
  await prisma.qualityAuditEvent.deleteMany({
    where: { eventCode: { contains: TEST_PREFIX } },
  });
  await prisma.delayAuditEvent.deleteMany({
    where: { eventCode: { contains: TEST_PREFIX } },
  });
  await prisma.catalogStudioAuditEvent.deleteMany({
    where: { eventId: { contains: TEST_PREFIX } },
  });
  await prisma.rulesStudioAuditEvent.deleteMany({
    where: { eventId: { contains: TEST_PREFIX } },
  });
  await prisma.commsUserNotification.deleteMany({
    where: { notificationId: { contains: TEST_PREFIX } },
  });
  await prisma.commsBusinessEvent.deleteMany({
    where: { eventId: { contains: TEST_PREFIX } },
  });
}

describe("Cross-Screen Hygiene, Unified Audit/Notifications Telemetry & Station 11-18 IAM", () => {
  afterAll(async () => {
    await cleanupTelemetryTestRows();
  });

  it("enforces zero legacy /admin/mes links and accurate /portal + complete screen registries", () => {
    const allRegistries = [
      ...EXECUTIVE_NAV_REGISTRY.map((i) => ({ id: i.screenCode, href: i.href })),
      ...DOCUMENTS_NAV_REGISTRY.map((i) => ({ id: i.id, href: i.href })),
      ...APPROVAL_NAV_REGISTRY.map((i) => ({ id: i.id, href: i.href })),
      ...ORDER_DETAIL_NAV_REGISTRY.map((i) => ({ id: i.id, href: i.href })),
      ...ORDERS_NAV_REGISTRY.map((i) => ({ id: i.screenCode, href: i.href })),
      ...ORDER_REVIEW_NAV_REGISTRY.map((i) => ({ id: i.screenCode, href: i.href })),
      ...PRODUCTION_BOARD_NAV_REGISTRY.map((i) => ({ id: i.screenCode, href: i.href })),
      ...WO_CROSS_SCREEN_LINKS.map((i) => ({ id: i.screenCode, href: i.href })),
    ];

    // No registry item points to legacy /admin/mes
    expect(allRegistries.filter((r) => r.href === "/admin/mes")).toHaveLength(0);

    // Every 10-production-board entry points to /production-board
    const prodItems = allRegistries.filter((r) => r.id === "10-production-board");
    expect(prodItems.length).toBeGreaterThanOrEqual(7);
    expect(prodItems.every((r) => r.href === "/production-board")).toBe(true);

    // Every 20-portal entry points strictly to /portal (NEVER /track!)
    const portalItems = allRegistries.filter((r) => r.id === "20-portal");
    expect(portalItems.length).toBeGreaterThanOrEqual(7);
    expect(portalItems.every((r) => r.href === "/portal")).toBe(true);

    // PRODUCTION_BOARD_NAV_REGISTRY now includes 24-work-orders, 03, 04, 07
    const pbCodes = new Set(PRODUCTION_BOARD_NAV_REGISTRY.map((n) => n.screenCode));
    expect(pbCodes.has("24-work-orders")).toBe(true);
    expect(pbCodes.has("03-configurator")).toBe(true);
    expect(pbCodes.has("04-order-review")).toBe(true);
    expect(pbCodes.has("07-approval")).toBe(true);

    // WO_CROSS_SCREEN_LINKS now includes 01-login, 04-order-review, 05-orders
    const woCodes = new Set(WO_CROSS_SCREEN_LINKS.map((n) => n.screenCode));
    expect(woCodes.has("01-login")).toBe(true);
    expect(woCodes.has("04-order-review")).toBe(true);
    expect(woCodes.has("05-orders")).toBe(true);
  });

  it("ingests live events from Delivery (16), Quality (12), Delays (13), Catalog (16-catalog), and Rules (17) into Central Audit (23) idempotently", async () => {
    await cleanupTelemetryTestRows();
    const now = new Date();

    await Promise.all([
      prisma.deliveryAuditEvent.create({
        data: {
          eventId: `DEL-${TEST_PREFIX}`,
          eventType: "PERMIT_ISSUED",
          permitCode: `PRM-${TEST_PREFIX}`,
          orderCode: "ORD-2026-0042",
          actorId: "USR-CO-001",
          actorName: "أ. ريم الشهري",
          actorRole: "منسق الطلبات",
          previousState: "ELIGIBLE",
          nextState: "PERMIT_ISSUED",
          reasonAr: "اختبار استيراد سجل التسليم للتدقيق المركزي",
          source: "LIVE",
          occurredAt: now,
        },
      }),
      prisma.qualityAuditEvent.create({
        data: {
          eventCode: `QC-${TEST_PREFIX}`,
          doorCode: "DR-000488",
          orderCode: "ORD-2026-0042",
          inspectionCode: `INS-${TEST_PREFIX}`,
          eventType: "INSPECTION_PASSED",
          actorId: "USR-QI-001",
          actorName: "م. نورة الدوسري",
          actorRole: "مسؤول الجودة",
          beforeState: "quality_queue",
          afterState: "ready",
          source: "LIVE_QUALITY",
          occurredAt: now,
        },
      }),
      prisma.delayAuditEvent.create({
        data: {
          eventCode: `DLY-${TEST_PREFIX}`,
          eventType: "ALERT_SENT",
          doorCode: "DR-000488",
          orderCode: "ORD-2026-0042",
          incidentCode: `INC-${TEST_PREFIX}`,
          titleAr: "متابعة تجاوز زمني للاختبار",
          descriptionAr: "توثيق متابعة تأخير محطة الخط الآلي",
          actorName: "م. راشد القحطاني",
          actorRole: "مدير الإنتاج",
          source: "LIVE",
          occurredAt: now,
        },
      }),
      prisma.catalogStudioAuditEvent.create({
        data: {
          eventId: `CAT-${TEST_PREFIX}`,
          entityType: "MODEL",
          entityId: "MOD-FLAT",
          entityCode: "FLAT",
          changeType: "PUBLISH_VERSION",
          oldValueAr: "CAT-V2",
          newValueAr: "CAT-V3",
          reasonAr: "نشر اختباري للكتالوج",
          versionOrDraftRef: "CAT-V3",
          actorId: "USR-FM-001",
          actorName: "م. عبدالكريم السديري",
          actorRole: "مدير المصنع",
          source: "LIVE",
          occurredAt: now,
        },
      }),
      prisma.rulesStudioAuditEvent.create({
        data: {
          eventId: `RUL-${TEST_PREFIX}`,
          entityType: "RULE",
          entityId: "RULE-W-01",
          entityCode: "RULE-W-01",
          action: "PUBLISH_VERSION",
          previousValueAr: "RULES-V2",
          nextValueAr: "RULES-V3",
          reasonAr: "نشر اختباري لقواعد التشغيل",
          versionOrDraftRef: "RULES-V3",
          actorId: "USR-FM-001",
          actorName: "م. عبدالكريم السديري",
          actorRole: "مدير المصنع",
          source: "LIVE",
          occurredAt: now,
        },
      }),
    ]);

    const ws1 = await getAuditWorkspace("factory_manager");
    const ids1 = new Set(ws1.events.map((e) => e.eventId));
    expect(ids1.has(`LIVE-DEL-DEL-${TEST_PREFIX}`)).toBe(true);
    expect(ids1.has(`LIVE-QC-QC-${TEST_PREFIX}`)).toBe(true);
    expect(ids1.has(`LIVE-DLY-DLY-${TEST_PREFIX}`)).toBe(true);
    expect(ids1.has(`LIVE-CAT-CAT-${TEST_PREFIX}`)).toBe(true);
    expect(ids1.has(`LIVE-RUL-RUL-${TEST_PREFIX}`)).toBe(true);

    // Calling again MUST NOT duplicate (dedupeKey idempotency!)
    const ws2 = await getAuditWorkspace("factory_manager");
    const matching = ws2.events.filter((e) => e.eventId.includes(TEST_PREFIX));
    expect(matching).toHaveLength(5);
  });

  it("emits deduplicated live internal notifications into Screen 19 without fabricating WhatsApp attempts", async () => {
    await cleanupTelemetryTestRows();
    const attemptsBefore = await prisma.commsMessageAttempt.count();

    await emitLiveBusinessNotification({
      dedupeSlug: TEST_PREFIX,
      eventType: "order.approved",
      entityType: "ORDER",
      entityId: "ORD-2026-0042",
      orderCode: "ORD-2026-0042",
      category: "approvals",
      severity: "important",
      titleAr: "إشعار اختبار جسر حي للاعتماد",
      messageAr: "تم اعتماد الطلب ومزامنة الإشعار الداخلي الحي في الشاشة 19.",
      sourceLabelAr: "المراجعة والاعتماد (07)",
      actionType: "OPEN_WORK_ORDERS",
      actionLabelAr: "فتح أوامر التشغيل (24)",
      actionTarget: "/work-orders?orderId=ORD-2026-0042",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "مدير المصنع",
      recipients: [{ recipientUserId: "USR-FM-001", recipientRole: "factory_manager" }],
    });

    // Retry with exact same dedupeSlug -> MUST NOT duplicate!
    await emitLiveBusinessNotification({
      dedupeSlug: TEST_PREFIX,
      eventType: "order.approved",
      entityType: "ORDER",
      entityId: "ORD-2026-0042",
      orderCode: "ORD-2026-0042",
      category: "approvals",
      severity: "important",
      titleAr: "إشعار اختبار جسر حي للاعتماد",
      messageAr: "تم اعتماد الطلب ومزامنة الإشعار الداخلي الحي في الشاشة 19.",
      sourceLabelAr: "المراجعة والاعتماد (07)",
      actionType: "OPEN_WORK_ORDERS",
      actionLabelAr: "فتح أوامر التشغيل (24)",
      actionTarget: "/work-orders?orderId=ORD-2026-0042",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "مدير المصنع",
      recipients: [{ recipientUserId: "USR-FM-001", recipientRole: "factory_manager" }],
    });

    const notifWs = await getNotificationsWorkspace("factory_manager", "USR-FM-001");
    const hits = notifWs.notifications.filter((n) =>
      n.notificationId.includes(TEST_PREFIX)
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.isSimulated).toBe(false);
    expect(hits[0]?.source).toBe("LIVE");

    const attemptsAfter = await prisma.commsMessageAttempt.count();
    expect(attemptsAfter).toBe(attemptsBefore);
  });

  it("enforces live Screen 18 IAM station worker binding inside Screen 11 station actions", async () => {
    const iamWs = await getIamUsersWorkspace("factory_manager");
    const stationWs = await getStationWorkspace({
      stationCode: "CUTTING",
      role: "station_worker",
    });

    // Workspace exposes authorized IAM operators for CUTTING
    expect(Array.isArray(stationWs.authorizedOperators)).toBe(true);

    // Find an active worker assigned to a DIFFERENT station (not CUTTING) or a disabled worker
    const wrongStationWorker = iamWs.users.find(
      (u) =>
        u.roleId === "station_worker" &&
        (u.status !== "active" ||
          (u.assignedStationCode && u.assignedStationCode !== "CUTTING"))
    );
    expect(wrongStationWorker).toBeDefined();

    await expect(
      executeStationAction({
        action: "SCAN_VERIFY",
        stationCode: "CUTTING",
        role: "station_worker",
        rawInput: "DR-000491",
        operatorUserId: wrongStationWorker!.userId,
      })
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof StationServiceError &&
        err.statusCode === 403 &&
        err.code === "IAM_STATION_ACCESS_DENIED"
    );
  });
});
