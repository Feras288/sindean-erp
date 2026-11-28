// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "../route";
import { POST } from "../actions/route";
import { prisma } from "@/lib/db/prisma";
import { seedNotificationsData } from "../../../../../prisma/seed-notifications";

async function getWorkspace(query = "") {
  const res = await GET(
    new Request(`http://localhost:3000/api/notifications${query}`)
  );
  const body = await res.json();
  return { status: res.status, body };
}

async function postAction(payload: Record<string, unknown>) {
  const res = await POST(
    new Request("http://localhost:3000/api/notifications/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
  const body = await res.json();
  return { status: res.status, body };
}

describe("Screen 19 — PostgreSQL API Integration & RBAC (/api/notifications)", () => {
  beforeAll(async () => {
    await prisma.commsAuditEvent.deleteMany({});
    await prisma.commsMessageAttempt.deleteMany({});
    await prisma.commsUserNotification.deleteMany({});
    await prisma.commsBusinessEvent.deleteMany({});
    await prisma.commsTemplateVersion.deleteMany({});
    await prisma.commsWhatsappTemplate.deleteMany({});
    await seedNotificationsData(prisma, true);
  });

  afterAll(async () => {
    // Restore clean seeded baseline after API tests
    await prisma.commsAuditEvent.deleteMany({});
    await prisma.commsMessageAttempt.deleteMany({});
    await prisma.commsUserNotification.deleteMany({});
    await prisma.commsBusinessEvent.deleteMany({});
    await prisma.commsTemplateVersion.deleteMany({});
    await prisma.commsWhatsappTemplate.deleteMany({});
    await seedNotificationsData(prisma, true);
  });

  it("loads all 7 core WhatsApp templates, scoped notifications, and delivery log for factory_manager", async () => {
    const { status, body } = await getWorkspace("?role=factory_manager");
    expect(status).toBe(200);
    expect(body.channelModeBannerAr).toBe(
      "القناة الحالية: وضع تجريبي – لا تُرسل رسائل حقيقية"
    );
    expect(body.permissions.canManageTemplates).toBe(true);
    expect(body.templates.length).toBeGreaterThanOrEqual(7);
    expect(
      body.notifications.every(
        (n: { recipientUserId: string }) => n.recipientUserId === "USR-FM-001"
      )
    ).toBe(true);
    expect(body.deliveryAttempts.length).toBeGreaterThanOrEqual(5);
  });

  it("Scenario 23 & 24: enforces server-side RBAC for sales_rep and cross-distributor isolation", async () => {
    const rep = await getWorkspace("?role=sales_rep");
    expect(rep.status).toBe(200);
    expect(rep.body.permissions.canManageTemplates).toBe(false);
    expect(rep.body.templates).toEqual([]);
    expect(rep.body.deliveryAttempts).toEqual([]);
    expect(
      rep.body.notifications.every(
        (n: { recipientUserId: string }) => n.recipientUserId === "USR-SR-001"
      )
    ).toBe(true);

    // Server MUST reject unauthorized template mutation with 403
    const denied = await postAction({
      action: "SAVE_TEMPLATE_DRAFT",
      role: "sales_rep",
      userId: "USR-SR-001",
      templateId: "TPL-WA-APPROVED",
      templateCode: "WA-APPROVED",
      nameAr: "محاولة غير مصرح بها",
      eventType: "order.approved",
      descriptionAr: "test",
      recipientType: "CUSTOMER",
      draftBody: "مرحباً {رقم_الطلب}",
    });
    expect(denied.status).toBe(403);

    // Cross-distributor isolation (BP-DIST-MODERN vs BP-DIST-NAJD)
    const dist1 = await getWorkspace("?role=distributor&userId=USR-DIST-001");
    const dist2 = await getWorkspace("?role=distributor&userId=USR-DIST-NAJD");
    expect(dist1.body.notifications.length).toBeGreaterThan(0);
    expect(dist2.body.notifications.length).toBeGreaterThan(0);
    expect(
      dist1.body.notifications.some(
        (n: { orderCode: string }) => n.orderCode === "ORD-2026-0067"
      )
    ).toBe(false);
    expect(
      dist2.body.notifications.some(
        (n: { orderCode: string }) => n.orderCode === "ORD-2026-0042"
      )
    ).toBe(false);
  });

  it("Scenarios 2 & 3: marks notification read (idempotently) and back to unread while blocking cross-user mutation", async () => {
    const initial = await getWorkspace("?role=factory_manager");
    const unreadNotif = initial.body.notifications.find(
      (n: { readAt: string | null }) => !n.readAt
    );
    expect(unreadNotif).toBeDefined();
    const startUnread = initial.body.kpis.unreadNotifications;

    const readRes = await postAction({
      action: "MARK_READ",
      role: "factory_manager",
      notificationId: unreadNotif.notificationId,
    });
    expect(readRes.status).toBe(200);
    expect(readRes.body.workspace.kpis.unreadNotifications).toBe(startUnread - 1);

    // Repeating MARK_READ does not crash or double-decrement
    const readAgain = await postAction({
      action: "MARK_READ",
      role: "factory_manager",
      notificationId: unreadNotif.notificationId,
    });
    expect(readAgain.status).toBe(200);
    expect(readAgain.body.workspace.kpis.unreadNotifications).toBe(startUnread - 1);

    // Cross-user mark-read MUST be blocked with 403
    const crossUser = await postAction({
      action: "MARK_READ",
      role: "sales_rep",
      userId: "USR-SR-001",
      notificationId: unreadNotif.notificationId,
    });
    expect(crossUser.status).toBe(403);

    // Mark back unread
    const unreadRes = await postAction({
      action: "MARK_UNREAD",
      role: "factory_manager",
      notificationId: unreadNotif.notificationId,
    });
    expect(unreadRes.status).toBe(200);
    expect(unreadRes.body.workspace.kpis.unreadNotifications).toBe(startUnread);
  });

  it("Scenarios 12, 13 & 14: separates draft from active version and preserves historical attempt V1 text after activating V2", async () => {
    const before = await getWorkspace("?role=factory_manager");
    const attBefore = before.body.deliveryAttempts.find(
      (a: { attemptId: string }) => a.attemptId === "ATT-SIM-1001"
    );
    expect(attBefore).toBeDefined();
    expect(attBefore.templateVersionId).toBe("WA-APPROVED-V1");
    const originalV1Rendered = attBefore.renderedMessage;

    // 1. Save draft — active version MUST remain WA-APPROVED-V1!
    const draftBodyV2 =
      "مرحباً {اسم_العميل}، يسعدنا تأكيد اعتماد طلبكم {رقم_الطلب} بإصدار محدث V2 ({عدد_الأبواب} باب).";
    const draftRes = await postAction({
      action: "SAVE_TEMPLATE_DRAFT",
      role: "factory_manager",
      templateId: "TPL-WA-APPROVED",
      templateCode: "WA-APPROVED",
      nameAr: "إشعار اعتماد الطلب تجارياً وفنياً",
      eventType: "order.approved",
      descriptionAr: "محدث للاختبار",
      recipientType: "CUSTOMER",
      draftBody: draftBodyV2,
    });
    expect(draftRes.status).toBe(200);
    const tplAfterDraft = draftRes.body.workspace.templates.find(
      (t: { templateId: string }) => t.templateId === "TPL-WA-APPROVED"
    );
    expect(tplAfterDraft.activeVersionId).toBe("WA-APPROVED-V1");
    expect(tplAfterDraft.isDirtyDraft).toBe(true);

    // 2. Activate new version -> WA-APPROVED-V2
    const actRes = await postAction({
      action: "ACTIVATE_TEMPLATE_VERSION",
      role: "factory_manager",
      templateId: "TPL-WA-APPROVED",
      changeNoteAr: "تحديث الصياغة إلى V2",
    });
    expect(actRes.status).toBe(200);
    const tplAfterAct = actRes.body.workspace.templates.find(
      (t: { templateId: string }) => t.templateId === "TPL-WA-APPROVED"
    );
    expect(tplAfterAct.activeVersionId).toBe("WA-APPROVED-V2");
    expect(tplAfterAct.versions.length).toBeGreaterThanOrEqual(2);

    // 3. Historical attempt ATT-SIM-1001 MUST still show exact V1 text untouched!
    const attAfter = actRes.body.workspace.deliveryAttempts.find(
      (a: { attemptId: string }) => a.attemptId === "ATT-SIM-1001"
    );
    expect(attAfter.templateVersionId).toBe("WA-APPROVED-V1");
    expect(attAfter.renderedMessage).toBe(originalV1Rendered);
  });

  it("Scenarios 15, 16, 17, 18 & 19: blocks unready ORD-2026-0042, creates MOCK_SENT, blocks duplicates, records FAILED & retries explicitly", async () => {
    // Scenario 19: ORD-2026-0042 (7/12 ready) MUST be blocked for WA-READY
    const blockedReady = await postAction({
      action: "SIMULATE_SEND",
      role: "factory_manager",
      templateId: "TPL-WA-READY",
      orderCode: "ORD-2026-0042",
    });
    expect(blockedReady.status).toBe(422);
    expect(blockedReady.body.code).toBe("ORDER_NOT_FULLY_READY");

    // Scenario 15: Valid eligible simulation on ORD-2026-0063 -> MOCK_SENT (never SENT_EXAMPLE!)
    const simOk = await postAction({
      action: "SIMULATE_SEND",
      role: "factory_manager",
      templateId: "TPL-WA-READY",
      orderCode: "ORD-2026-0063",
    });
    expect(simOk.status).toBe(200);
    expect(simOk.body.createdAttempt.status).toBe("MOCK_SENT");
    expect(simOk.body.messageAr).toBe(
      "تم تسجيل محاولة إرسال وهمية — لم تُرسل رسالة حقيقية."
    );

    // Scenario 17: Repeating exact same simulation MUST detect duplicate and NOT create a second row!
    const attemptsCountBeforeDup = simOk.body.workspace.deliveryAttempts.length;
    const dupRes = await postAction({
      action: "SIMULATE_SEND",
      role: "factory_manager",
      templateId: "TPL-WA-READY",
      orderCode: "ORD-2026-0063",
    });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.duplicateAttempt).toBeDefined();
    expect(dupRes.body.workspace.deliveryAttempts.length).toBe(
      attemptsCountBeforeDup
    );

    // Scenario 16: Deterministic failure scenario -> FAILED with documented reason
    const failRes = await postAction({
      action: "SIMULATE_SEND",
      role: "factory_manager",
      templateId: "TPL-WA-SUBMITTED",
      orderCode: "ORD-2026-0051",
      failureScenario: "SIMULATED_PROVIDER_FAILURE",
    });
    expect(failRes.status).toBe(200);
    expect(failRes.body.createdAttempt.status).toBe("FAILED");
    expect(failRes.body.createdAttempt.failureReasonCode).toBe(
      "SIMULATED_PROVIDER_FAILURE"
    );

    // Scenario 18: Explicit retry creates new attempt referencing previousAttemptId & keeps original failed row
    const failedId = failRes.body.createdAttempt.attemptId;
    const retryRes = await postAction({
      action: "RETRY_ATTEMPT",
      role: "factory_manager",
      previousAttemptId: failedId,
      retryReasonAr: "تأكيد استقرار البوابة وإعادة المحاولة التجريبية",
      failureScenario: "NONE",
    });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.createdAttempt.previousAttemptId).toBe(failedId);
    expect(retryRes.body.createdAttempt.status).toBe("MOCK_SENT");
    const stillHasFailed = retryRes.body.workspace.deliveryAttempts.some(
      (a: { attemptId: string; status: string }) =>
        a.attemptId === failedId && a.status === "FAILED"
    );
    expect(stillHasFailed).toBe(true);
  });

  it("Scenario 25: exports full JSON without API secrets and re-imports without duplicating records", async () => {
    const expRes = await postAction({
      action: "EXPORT_JSON",
      role: "factory_manager",
      scope: "FULL",
    });
    expect(expRes.status).toBe(200);
    expect(expRes.body.exportBundle.containsApiSecrets).toBe(false);
    expect(expRes.body.exportBundle.contactsMasked).toBe(true);

    const beforeNotifs = expRes.body.workspace.notifications.length;
    const beforeAttempts = expRes.body.workspace.deliveryAttempts.length;

    const impRes = await postAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJsonText: JSON.stringify(expRes.body.exportBundle),
    });
    expect(impRes.status).toBe(200);
    expect(impRes.body.importSummary.skippedDuplicates).toBeGreaterThan(0);
    expect(impRes.body.workspace.notifications.length).toBe(beforeNotifs);
    expect(impRes.body.workspace.deliveryAttempts.length).toBe(beforeAttempts);
  });
});
