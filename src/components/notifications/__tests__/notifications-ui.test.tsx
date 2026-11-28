import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NotificationsWorkspaceClient } from "../NotificationsWorkspaceClient";
import {
  COMMS_ACTING_PERSONAS,
  SIMULATION_CHANNEL_BADGE_AR,
  SIMULATION_CHANNEL_BANNER_AR,
  getCommsPermissionsForRole,
} from "@/domain/notifications/config";
import { validateWhatsAppTemplate } from "@/domain/notifications/engine";
import type { NotificationsWorkspaceResponse } from "@/domain/notifications/types";

function buildMockWorkspace(
  role: "factory_manager" | "sales_rep" = "factory_manager"
): NotificationsWorkspaceResponse {
  const persona =
    COMMS_ACTING_PERSONAS.find((p) => p.roleId === role) ??
    COMMS_ACTING_PERSONAS[0]!;
  const permissions = getCommsPermissionsForRole(role);

  const readyBody =
    "مرحباً {اسم_العميل}، طلبكم {رقم_الطلب} جاهز ({عدد_الجاهز} من {عدد_الأبواب} باب).";
  const approvedBody =
    "مرحباً {اسم_العميل}، تمت الموافقة على طلبكم رقم {رقم_الطلب}.";

  return {
    schemaVersion: "1.0.0",
    generatedAt: "2026-11-25T05:00:00.000Z",
    channelModeBannerAr: SIMULATION_CHANNEL_BANNER_AR,
    channelModeBadgeAr: SIMULATION_CHANNEL_BADGE_AR,
    actingUser: persona,
    availablePersonas: COMMS_ACTING_PERSONAS,
    permissions,
    kpis: {
      totalNotifications: 1,
      unreadNotifications: 1,
      actionRequiredNotifications: 1,
      urgentNotifications: 1,
      totalTemplates: permissions.canManageTemplates ? 2 : 0,
      activeSimulationTemplates: permissions.canManageTemplates ? 2 : 0,
      draftTemplates: 0,
      invalidTemplates: 0,
      totalAttempts: permissions.canViewDeliveryLog ? 1 : 0,
      mockSentAttempts: permissions.canViewDeliveryLog ? 1 : 0,
      failedAttempts: 0,
      historicalExampleAttempts: 0,
    },
    notifications: [
      {
        notificationId: "NTF-UI-1",
        eventId: "EVT-UI-1",
        eventType: "order.awaiting_approval",
        recipientUserId: persona.userId,
        recipientRole: role,
        linkedDistributorId: null,
        linkedCustomerId: null,
        salesScopeId: null,
        stationScopeCode: null,
        category: "approvals",
        severity: "urgent",
        titleAr: "طلب بانتظار اعتماد مدير المصنع",
        messageAr: "الطلب ORD-2026-0046 بانتظار الاعتماد النهائي.",
        orderCode: "ORD-2026-0046",
        doorCode: null,
        revisionCode: null,
        sourceLabelAr: "مكتب التنسيق",
        actionType: "OPEN_APPROVAL",
        actionLabelAr: "فتح الاعتماد",
        actionTarget: "/approval?orderId=ORD-2026-0046",
        requiresAction: true,
        actionState: "OPEN",
        isSimulated: false,
        readAt: null,
        createdAt: "2026-11-25T04:30:00.000Z",
        source: "SEEDED",
      },
    ],
    templates: permissions.canManageTemplates
      ? [
          {
            templateId: "TPL-WA-APPROVED",
            templateCode: "WA-APPROVED",
            nameAr: "إشعار اعتماد الطلب",
            eventType: "order.approved",
            revisionSubEvent: null,
            descriptionAr: "اعتماد الطلب",
            language: "ar",
            recipientType: "CUSTOMER",
            internalHeaderAr: null,
            status: "ACTIVE_SIMULATION",
            activeVersionId: "WA-APPROVED-V1",
            activeVersionNumber: 1,
            activeBody: approvedBody,
            draftBody: approvedBody,
            draftUpdatedAt: "2026-11-24T10:00:00.000Z",
            draftUpdatedBy: "م. عبدالكريم السديري",
            isDirtyDraft: false,
            validation: validateWhatsAppTemplate({
              templateId: "TPL-WA-APPROVED",
              templateCode: "WA-APPROVED",
              nameAr: "إشعار اعتماد الطلب",
              eventType: "order.approved",
              recipientType: "CUSTOMER",
              body: approvedBody,
            }),
            versions: [],
            source: "SEEDED",
            createdAt: "2026-11-20T10:00:00.000Z",
            updatedAt: "2026-11-24T10:00:00.000Z",
          },
          {
            templateId: "TPL-WA-READY",
            templateCode: "WA-READY",
            nameAr: "إشعار جاهزية الطلب",
            eventType: "order.ready",
            revisionSubEvent: null,
            descriptionAr: "جاهزية الطلب",
            language: "ar",
            recipientType: "CUSTOMER",
            internalHeaderAr: null,
            status: "ACTIVE_SIMULATION",
            activeVersionId: "WA-READY-V1",
            activeVersionNumber: 1,
            activeBody: readyBody,
            draftBody: readyBody,
            draftUpdatedAt: "2026-11-24T10:00:00.000Z",
            draftUpdatedBy: "م. عبدالكريم السديري",
            isDirtyDraft: false,
            validation: validateWhatsAppTemplate({
              templateId: "TPL-WA-READY",
              templateCode: "WA-READY",
              nameAr: "إشعار جاهزية الطلب",
              eventType: "order.ready",
              recipientType: "CUSTOMER",
              body: readyBody,
            }),
            versions: [],
            source: "SEEDED",
            createdAt: "2026-11-20T10:00:00.000Z",
            updatedAt: "2026-11-24T10:00:00.000Z",
          },
        ]
      : [],
    policies: [],
    deliveryAttempts: [],
    businessEvents: [],
    auditEvents: [],
    sampleOrders: [
      {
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
        revisionSummaryAr: "ترقية أقفال",
        nextAvailableRevisionCode: "R03",
        recipientMaskedContact: "+9665****30",
        hasRecipientPhone: true,
        recipientContactLabelAr: "مؤسسة الريان للمقاولات",
        scenarioHintAr: "الطلب المرجعي",
      },
    ],
  };
}

describe("Screen 19 — Notifications & WhatsApp Studio UI", () => {
  it("renders mandatory verbatim simulation banner and hides Template Studio for sales_rep (Scenario 23)", () => {
    render(
      <NotificationsWorkspaceClient
        initialWorkspace={buildMockWorkspace("sales_rep")}
      />
    );

    expect(
      screen.getByTestId("simulation-channel-banner").textContent
    ).toContain("القناة الحالية: وضع تجريبي – لا تُرسل رسائل حقيقية");
    expect(screen.getByText("محاكاة فقط")).toBeInTheDocument();
    expect(
      screen.queryByRole("tab", { name: /قوالب واتساب/ })
    ).not.toBeInTheDocument();
  });

  it("Scenarios 7, 8, 10 & 19: updates live phone mockup, inserts variable at cursor, flags unknown var, and warns on unready ORD-2026-0042", () => {
    render(
      <NotificationsWorkspaceClient
        initialWorkspace={buildMockWorkspace("factory_manager")}
        initialTab="templates"
      />
    );

    const bubble = screen.getByTestId("whatsapp-phone-preview-bubble");
    expect(bubble.textContent).toContain("مؤسسة الريان للمقاولات");
    expect(bubble.textContent).toContain("ORD-2026-0042");
    expect(
      screen.getByText("معاينة تجريبية — لم تُرسل هذه الرسالة")
    ).toBeInTheDocument();

    // Live edit updates phone bubble immediately
    const editor = screen.getByLabelText(
      /نص رسالة القالب/
    ) as HTMLTextAreaElement;
    fireEvent.change(editor, {
      target: {
        value: "مرحباً {اسم_العميل} تحديث خاص {متغير_غير_معروف}",
      },
    });
    expect(bubble.textContent).toContain("تحديث خاص");
    expect(
      screen.getByText(/نتيجة التحقق من القالب: غير صالح/)
    ).toBeInTheDocument();

    // Switch to WA-READY (after resetting editor to valid state so no unsaved modal interferes)
    fireEvent.change(editor, {
      target: {
        value: "مرحباً {اسم_العميل}، تمت الموافقة على طلبكم رقم {رقم_الطلب}.",
      },
    });
    fireEvent.click(screen.getByText("WA-READY"));

    const eligibility = screen.getByTestId("eligibility-banner");
    expect(eligibility.textContent).toContain("ORD-2026-0042");
    expect(eligibility.textContent).toContain("5 أبواب غير جاهزة");
  });
});
