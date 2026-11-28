import { describe, expect, it } from "vitest";
import {
  DEMO_TRACKING_LINK_UNAVAILABLE_AR,
  PHONE_PREVIEW_WARNING_AR,
  SIMULATION_CHANNEL_BADGE_AR,
  SIMULATION_CHANNEL_BANNER_AR,
  SIMULATION_SUCCESS_RESULT_AR,
  resolveActingPersona,
} from "../config";
import {
  buildLogicalAttemptKey,
  detectUnsafeContent,
  evaluateOrderEventEligibility,
  filterNotificationsForUser,
  formatHalalaSar,
  resolveTemplateVariablesSafely,
  validateCommunicationsImportJson,
  validateWhatsAppTemplate,
} from "../engine";
import type {
  CommsUserNotificationDto,
  SampleOrderContextDto,
} from "../types";

const ORD_0042_CANONICAL: SampleOrderContextDto = {
  orderCode: "ORD-2026-0042",
  customerName: "مؤسسة الريان للمقاولات",
  customerPartyId: "BP-CUST-RAYYAN",
  distributorName: "معرض الأبواب الحديثة — جدة",
  distributorPartyId: "BP-DIST-MODERN",
  salesRepName: "خالد العتيبي",
  salesRepId: "USR-SR-001",
  orderStatus: "IN_PRODUCTION",
  orderStatusLabelAr: "قيد الإنتاج",
  totalDoors: 12,
  readyDoors: 7,
  allDoorsReady: false,
  allQcPassed: false,
  grandTotalHalala: 2602450,
  confirmedPaidHalala: 1000000,
  pendingPaidHalala: 500000,
  unpaidBalanceHalala: 1602450,
  hasDocumentedDeliveryEvent: false,
  deliveredAt: null,
  readyCompletedAt: null,
  trackingLinkAvailable: true,
  trackingPreviewToken: "DEMO-TRK-0042",
  correctionReasonAr: null,
  commercialRejectionReasonExternalAr: null,
  commercialRejectionReasonInternalAr: null,
  revisionCode: "R02",
  revisionStatus: "APPROVED",
  revisionStatusLabelAr: "معتمدة",
  revisionSummaryAr: "ترقية أقفال خدمة شاقة",
  nextAvailableRevisionCode: "R03",
  recipientMaskedContact: "+9665****30",
  hasRecipientPhone: true,
  recipientContactLabelAr: "مؤسسة الريان للمقاولات",
  scenarioHintAr: "الطلب المرجعي",
};

const ORD_0058_READY_UNPAID: SampleOrderContextDto = {
  ...ORD_0042_CANONICAL,
  orderCode: "ORD-2026-0058",
  customerName: "شركة الأفق للمشاريع السكنية",
  customerPartyId: "BP-CUST-OFOQ",
  orderStatus: "READY",
  orderStatusLabelAr: "جاهز",
  totalDoors: 8,
  readyDoors: 8,
  allDoorsReady: true,
  allQcPassed: true,
  unpaidBalanceHalala: 300000,
  readyCompletedAt: "2026-11-22T10:00:00.000Z",
};

const ORD_0070_DELIVERED: SampleOrderContextDto = {
  ...ORD_0058_READY_UNPAID,
  orderCode: "ORD-2026-0070",
  orderStatus: "DELIVERED",
  orderStatusLabelAr: "تم التسليم",
  totalDoors: 3,
  readyDoors: 3,
  unpaidBalanceHalala: 0,
  hasDocumentedDeliveryEvent: true,
  deliveredAt: "2026-11-24T12:00:00.000Z",
};

const ORD_0064_PENDING_REV: SampleOrderContextDto = {
  ...ORD_0042_CANONICAL,
  orderCode: "ORD-2026-0064",
  revisionCode: "R01",
  revisionStatus: "AWAITING_APPROVAL",
  revisionStatusLabelAr: "بانتظار الموافقة",
};

const ORD_0062_NO_TRACKING: SampleOrderContextDto = {
  ...ORD_0042_CANONICAL,
  orderCode: "ORD-2026-0062",
  orderStatus: "APPROVED",
  orderStatusLabelAr: "معتمد",
  trackingLinkAvailable: false,
  trackingPreviewToken: null,
};

describe("Screen 19 — Communications & WhatsApp Template Engine", () => {
  it("preserves mandatory verbatim simulation safety strings", () => {
    expect(SIMULATION_CHANNEL_BANNER_AR).toBe(
      "القناة الحالية: وضع تجريبي – لا تُرسل رسائل حقيقية"
    );
    expect(SIMULATION_CHANNEL_BADGE_AR).toBe("محاكاة فقط");
    expect(PHONE_PREVIEW_WARNING_AR).toBe("معاينة تجريبية — لم تُرسل هذه الرسالة");
    expect(SIMULATION_SUCCESS_RESULT_AR).toBe(
      "تم تسجيل محاولة إرسال وهمية — لم تُرسل رسالة حقيقية."
    );
  });

  it("formats integer halalas accurately into SAR currency", () => {
    expect(formatHalalaSar(2602450)).toBe("26,024.50 ر.س");
    expect(formatHalalaSar(300000)).toBe("3,000.00 ر.س");
    expect(formatHalalaSar(0)).toBe("0.00 ر.س");
  });

  it("detects unsafe HTML/JS content and blocks activation", () => {
    const unsafe = detectUnsafeContent(
      "مرحباً <script>alert(1)</script> {رقم_الطلب}"
    );
    expect(unsafe.length).toBeGreaterThan(0);

    const validation = validateWhatsAppTemplate({
      templateCode: "WA-XSS",
      nameAr: "قالب اختبار أمان",
      eventType: "order.approved",
      recipientType: "CUSTOMER",
      body: "مرحباً <img src=x onerror=alert(1)> لطلبكم {رقم_الطلب}",
    });
    expect(validation.status).toBe("INVALID");
    expect(validation.isValidForActivation).toBe(false);
  });

  it("Scenario 10: rejects unknown variables and event-incompatible variables", () => {
    const unknownRes = validateWhatsAppTemplate({
      templateCode: "WA-TEST",
      nameAr: "قالب اختبار متغير مجهول",
      eventType: "order.approved",
      recipientType: "CUSTOMER",
      body: "مرحباً {اسم_العميل} طلبكم {رقم_الطلب} {متغير_غير_معروف}",
    });
    expect(unknownRes.status).toBe("INVALID");
    expect(unknownRes.unknownVariables).toContain("{متغير_غير_معروف}");

    const incompatRes = validateWhatsAppTemplate({
      templateCode: "WA-SUB-BAD",
      nameAr: "قالب إرسال بمتغير تسليم",
      eventType: "order.submitted",
      recipientType: "CUSTOMER",
      body: "تم استلام طلبكم {رقم_الطلب} وتاريخ التسليم {تاريخ_التسليم}",
    });
    expect(incompatRes.status).toBe("INVALID");
    expect(incompatRes.incompatibleVariables).toContain("{تاريخ_التسليم}");

    const preview = resolveTemplateVariablesSafely({
      body: "مرحباً {اسم_العميل} {رقم_الطلب} {متغير_غير_معروف}",
      order: ORD_0042_CANONICAL,
      eventType: "order.approved",
    });
    expect(preview.testStatus).toBe("FAILED_VARIABLE");
    expect(preview.canSimulateSuccess).toBe(false);
  });

  it("Scenario 9 & 11: resolves variables cleanly and shows honest unavailable demo tracking link", () => {
    const preview = resolveTemplateVariablesSafely({
      body: "مرحباً {اسم_العميل}، تم اعتماد طلبكم {رقم_الطلب} ({عدد_الأبواب} باب). رابط المتابعة: {رابط_التتبع}",
      order: ORD_0062_NO_TRACKING,
      eventType: "order.approved",
      trackingLinkMode: "NONE",
    });

    expect(preview.renderedText).toContain("مؤسسة الريان للمقاولات");
    expect(preview.renderedText).toContain("ORD-2026-0062");
    expect(preview.renderedText).toContain(DEMO_TRACKING_LINK_UNAVAILABLE_AR);
    expect(preview.renderedText).not.toContain("file://");
    expect(preview.renderedText).not.toContain("https://sindean");
    expect(preview.trackingLinkState).toBe("UNAVAILABLE_DEMO");
    expect(preview.testStatus).toBe("WARNING");
  });

  it("Scenario 19: strictly blocks ORD-2026-0042 (7/12 ready, 5 unready) from order.ready event", () => {
    const elig = evaluateOrderEventEligibility("order.ready", ORD_0042_CANONICAL);
    expect(elig.eligible).toBe(false);
    expect(elig.blockerCode).toBe("ORDER_NOT_FULLY_READY");
    expect(elig.messageAr).toContain("5");
    expect(elig.messageAr).toContain("ORD-2026-0042");
  });

  it("Scenario 20: allows order.ready for ORD-2026-0058 (8/8 ready) with explicit unpaid balance hold separation", () => {
    const elig = evaluateOrderEventEligibility("order.ready", ORD_0058_READY_UNPAID);
    expect(elig.eligible).toBe(true);
    expect(elig.severity).toBe("warning");
    expect(elig.paymentHoldNoteAr).toContain("3,000.00 ر.س");
  });

  it("Scenario 21: requires documented field delivery for order.delivered (blocks ready-only orders)", () => {
    const blocked = evaluateOrderEventEligibility(
      "order.delivered",
      ORD_0058_READY_UNPAID
    );
    expect(blocked.eligible).toBe(false);
    expect(blocked.blockerCode).toBe("NO_DOCUMENTED_DELIVERY_EVENT");

    const allowed = evaluateOrderEventEligibility(
      "order.delivered",
      ORD_0070_DELIVERED
    );
    expect(allowed.eligible).toBe(true);
  });

  it("Scenario 22: prevents pending revision R01 from using revision.approved sub-event", () => {
    const blocked = evaluateOrderEventEligibility(
      "revision.updated",
      ORD_0064_PENDING_REV,
      "revision.approved"
    );
    expect(blocked.eligible).toBe(false);
    expect(blocked.blockerCode).toBe("REVISION_STATUS_MISMATCH");

    const allowed = evaluateOrderEventEligibility(
      "revision.updated",
      ORD_0042_CANONICAL,
      "revision.approved"
    );
    expect(allowed.eligible).toBe(true);
  });

  it("Scenario 17: generates deterministic deduplication key across event, channel, recipient, version", () => {
    const k1 = buildLogicalAttemptKey({
      eventId: "EVT-2026-0911",
      channel: "WHATSAPP_SIMULATION",
      recipientRef: "BP-CUST-RAYYAN",
      templateVersionId: "WA-APPROVED-V1",
    });
    const k2 = buildLogicalAttemptKey({
      eventId: "evt-2026-0911",
      channel: "WHATSAPP_SIMULATION",
      recipientRef: "bp-cust-rayyan",
      templateVersionId: "wa-approved-v1",
    });
    expect(k1).toBe(k2);
  });

  it("Scenario 1 & 24: enforces strict per-user & cross-distributor notification scope isolation", () => {
    const dist1 = resolveActingPersona("distributor", "USR-DIST-001");
    const dist2 = resolveActingPersona("distributor", "USR-DIST-NAJD");

    const items: CommsUserNotificationDto[] = [
      {
        notificationId: "N-1",
        eventId: "E-1",
        eventType: "order.approved",
        recipientUserId: "USR-DIST-001",
        recipientRole: "distributor",
        linkedDistributorId: "BP-DIST-MODERN",
        linkedCustomerId: null,
        salesScopeId: null,
        stationScopeCode: null,
        category: "orders",
        severity: "normal",
        titleAr: "طلب معرض الأبواب الحديثة",
        messageAr: "تفاصيل",
        orderCode: "ORD-2026-0042",
        doorCode: null,
        revisionCode: null,
        sourceLabelAr: "سنديان",
        actionType: "OPEN_TRACK",
        actionLabelAr: "فتح",
        actionTarget: "/track",
        requiresAction: false,
        actionState: "COMPLETED",
        isSimulated: false,
        readAt: null,
        createdAt: "2026-11-25T02:00:00.000Z",
        source: "SEEDED",
      },
      {
        notificationId: "N-2",
        eventId: "E-2",
        eventType: "order.approved",
        recipientUserId: "USR-DIST-NAJD",
        recipientRole: "distributor",
        linkedDistributorId: "BP-DIST-NAJD",
        linkedCustomerId: null,
        salesScopeId: null,
        stationScopeCode: null,
        category: "orders",
        severity: "normal",
        titleAr: "طلب معرض نجد",
        messageAr: "تفاصيل",
        orderCode: "ORD-2026-0067",
        doorCode: null,
        revisionCode: null,
        sourceLabelAr: "سنديان",
        actionType: "OPEN_TRACK",
        actionLabelAr: "فتح",
        actionTarget: "/track",
        requiresAction: false,
        actionState: "COMPLETED",
        isSimulated: false,
        readAt: null,
        createdAt: "2026-11-25T02:00:00.000Z",
        source: "SEEDED",
      },
    ];

    const visibleForDist1 = filterNotificationsForUser(items, dist1);
    const visibleForDist2 = filterNotificationsForUser(items, dist2);

    expect(visibleForDist1.map((n) => n.notificationId)).toEqual(["N-1"]);
    expect(visibleForDist2.map((n) => n.notificationId)).toEqual(["N-2"]);
  });

  it("Scenario 25: validates JSON import, detects duplicates & flags imported sent records", () => {
    const sample = JSON.stringify({
      schemaVersion: "1.0.0",
      templates: [
        {
          templateId: "TPL-WA-APPROVED",
          templateCode: "WA-APPROVED",
          eventType: "order.approved",
          draftBody: "مرحباً {رقم_الطلب}",
        },
      ],
      deliveryAttempts: [
        {
          attemptId: "ATT-IMP-99",
          orderCode: "ORD-2026-0070",
          renderedMessage: "تم التسليم",
          status: "SENT_EXAMPLE",
        },
      ],
    });

    const result = validateCommunicationsImportJson(sample, {
      templateIds: new Set(["TPL-WA-APPROVED"]),
      templateCodes: new Set(["WA-APPROVED"]),
      versionIds: new Set(),
      notificationIds: new Set(),
      attemptIds: new Set(),
    });

    expect(result.valid).toBe(true);
    expect(result.duplicateSummary.existingTemplateIds).toContain("TPL-WA-APPROVED");
    expect(result.duplicateSummary.unverifiedSentImportedCount).toBe(1);
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
  });
});
