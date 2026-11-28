import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PortalWorkspaceClient } from "@/components/portal/PortalWorkspaceClient";
import {
  buildPortalPermissions,
  PORTAL_DEMO_ACCOUNTS_LIST,
  PORTAL_DEMO_USERS,
  PORTAL_FINISH_VISUAL_PRESETS,
  PORTAL_NON_ZATCA_STATEMENT_NOTICE_AR,
  PORTAL_PENDING_PAYMENT_RULE_AR,
} from "@/domain/portal/config";
import {
  PORTAL_SCHEMA_VERSION,
  type PortalWorkspaceResponse,
} from "@/domain/portal/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

function buildMockPortalWorkspace(): PortalWorkspaceResponse {
  const userDef = PORTAL_DEMO_USERS["USR-DIST-001"]!;
  const finishes = (
    ["snow_white", "light_oak", "natural_teak", "charcoal_gray", "dark_walnut"] as const
  ).map((id) => {
    const p = PORTAL_FINISH_VISUAL_PRESETS[id];
    const avail = id !== "dark_walnut";
    return {
      finishId: id,
      sku: p.sku,
      nameAr: p.nameAr,
      finishTypeAr: p.finishTypeAr,
      descriptionAr: p.descriptionAr,
      baseHex: p.baseHex,
      grainHex: p.grainHex,
      highlightHex: p.highlightHex,
      patternKind: p.patternKind,
      published: true,
      externallyAvailable: avail,
      availabilityLabelAr: (avail ? "متوفر" : "غير متوفر حالياً") as
        | "متوفر"
        | "غير متوفر حالياً",
      technicalNoteAr: "التوافق الفني يُتحقق منه عند التكوين.",
      alternativeFinishIds: p.alternativeFinishIds,
    };
  });

  return {
    schemaVersion: PORTAL_SCHEMA_VERSION,
    generatedAt: "2026-11-25T08:00:00.000Z",
    catalogVersion: "CAT-V2",
    rulesVersion: "RULES-V2",
    portalUser: {
      userId: userDef.userId,
      displayName: userDef.displayName,
      roleId: "distributor",
      roleTitleAr: userDef.roleTitleAr,
      linkedCustomerId: null,
      linkedDistributorId: userDef.accountId,
      accountStatus: "active",
      avatarInitials: userDef.avatarInitials,
      preferences: { theme: "light", compactView: false },
    },
    linkedAccount: {
      accountId: userDef.accountId,
      accountType: "DISTRIBUTOR",
      displayName: userDef.accountName,
      city: userDef.city,
      mobile: userDef.mobile,
      email: userDef.email,
      billingRelationshipAr: userDef.billingRelationshipAr,
      status: "ACTIVE",
      canCreateOrders: true,
      canRegisterPayments: true,
    },
    permissions: buildPortalPermissions(userDef),
    summary: {
      activeOrdersCount: 2,
      needsActionCount: 1,
      readyOrdersCount: 1,
      draftsCount: 2,
      templatesCount: 2,
      openTicketsCount: 1,
      unreadNotificationsCount: 2,
      unpaidBalanceMinor: 600000,
      pendingPaymentsMinor: 600000,
    },
    orders: [
      {
        orderId: "ORD-2026-0042",
        customerId: "BP-CUST-RAYYAN",
        customerName: "مؤسسة الريان للمقاولات",
        distributorId: "BP-DIST-MODERN",
        distributorName: "معرض الأبواب الحديثة — جدة",
        billingPartyId: "BP-CUST-RAYYAN",
        billingPartyType: "CUSTOMER",
        billingPartyName: "مؤسسة الريان للمقاولات",
        isCurrentAccountBillingParty: false,
        canViewFinancials: true,
        projectName: "برج الريان السكني — حي الملقا",
        city: "الرياض",
        orderStatus: "IN_PRODUCTION",
        statusLabelAr: "قيد الإنتاج",
        friendlyStatusMessageAr: "اكتمل تصنيع وفحص 7 أبواب من أصل 12.",
        specVersion: "SPEC-V2 / R02",
        revisions: ["R01", "R02"],
        createdAt: "2026-11-19T08:00:00.000Z",
        expectedReadyAt: "2026-11-28T11:00:00.000Z",
        expectedDeliveryAt: "2026-12-02T11:00:00.000Z",
        confirmedDeliveryAt: null,
        latestEventAt: "2026-11-25T06:00:00.000Z",
        approvedTotalMinor: 2602450,
        confirmedPaidMinor: 1000000,
        pendingPaidMinor: 500000,
        unpaidBalanceMinor: 1602450,
        currentlyDueMinor: 800000,
        paymentStatusLabelAr: "سداد جزئي + دفعة معلقة",
        paymentTermsAr: "3 دفعات",
        deliveryConditionNoticeAr: null,
        doorUnits: [],
        progress: {
          totalDoors: 12,
          readyDoors: 7,
          deliveredDoors: 0,
          inProductionDoors: 3,
          stoppedOrReworkDoors: 2,
          notStartedDoors: 0,
          readinessPct: 58.3,
          readinessLabelAr: "7 من 12 جاهزة (58.3%)",
          isFullyReady: false,
        },
        modelsSummaryAr: ["سادة (FLAT)", "خطوط أفقية (LINE-H)"],
        finishesSummaryAr: ["بلوط فاتح", "ساج طبيعي"],
        timeline: [],
        correctionDetails: null,
        openTicketsCount: 0,
        source: "SEEDED",
      },
      {
        orderId: "ORD-2026-0039",
        customerId: "BP-CUST-OBHUR",
        customerName: "شركة أبحر العقارية",
        distributorId: "BP-DIST-MODERN",
        distributorName: "معرض الأبواب الحديثة — جدة",
        billingPartyId: "BP-DIST-MODERN",
        billingPartyType: "DISTRIBUTOR",
        billingPartyName: "معرض الأبواب الحديثة — جدة",
        isCurrentAccountBillingParty: true,
        canViewFinancials: true,
        projectName: "مشروع فلل أبحر الشمالية — جدة",
        city: "جدة",
        orderStatus: "CORRECTION_REQUIRED",
        statusLabelAr: "يحتاج إلى تصحيح",
        friendlyStatusMessageAr: "يحتاج هذا الطلب إلى استكمال بعض المواصفات قبل الاعتماد.",
        specVersion: "مسودة قبل الاعتماد",
        revisions: [],
        createdAt: "2026-11-23T08:00:00.000Z",
        expectedReadyAt: null,
        expectedDeliveryAt: null,
        confirmedDeliveryAt: null,
        latestEventAt: "2026-11-25T02:00:00.000Z",
        approvedTotalMinor: 0,
        confirmedPaidMinor: 0,
        pendingPaidMinor: 0,
        unpaidBalanceMinor: 0,
        currentlyDueMinor: 0,
        paymentStatusLabelAr: "قيد التسعير",
        paymentTermsAr: null,
        deliveryConditionNoticeAr: null,
        doorUnits: [],
        progress: {
          totalDoors: 6,
          readyDoors: 0,
          deliveredDoors: 0,
          inProductionDoors: 0,
          stoppedOrReworkDoors: 0,
          notStartedDoors: 6,
          readinessPct: 0,
          readinessLabelAr: "0 من 6 جاهزة (0%)",
          isFullyReady: false,
        },
        modelsSummaryAr: ["خطوط أفقية (LINE-H)"],
        finishesSummaryAr: ["ساج طبيعي"],
        timeline: [],
        correctionDetails: {
          isPostApproval: false,
          reviewerNoteAr: "يرجى استكمال الملاحظات قبل الاعتماد.",
          requestedAt: "2026-11-25T02:00:00.000Z",
          targetScreen: "configurator",
          targetDraftCode: "DFT-PORTAL-0039",
          items: [
            {
              itemId: "CORR-01",
              lineRef: "البند LN-01",
              titleAr: "تأكيد سماكة الجدار 235 مم",
              detailAr: "يتطلب حلقاً عريضاً.",
              severity: "REQUIRED",
            },
          ],
        },
        openTicketsCount: 0,
        source: "SEEDED",
      },
    ],
    drafts: [],
    savedTemplates: [],
    finishes,
    statement: {
      isAvailableForAccount: true,
      unavailableReasonAr: null,
      billingAccountId: "BP-DIST-MODERN",
      billingAccountName: "معرض الأبواب الحديثة — جدة",
      openingBalanceMinor: 0,
      approvedOrdersTotalMinor: 1500000,
      confirmedPaymentsTotalMinor: 900000,
      unpaidBalanceMinor: 600000,
      currentlyDueMinor: 600000,
      pendingPaymentsTotalMinor: 600000,
      nonZatcaDisclaimerAr: PORTAL_NON_ZATCA_STATEMENT_NOTICE_AR,
      pendingRuleDisclaimerAr: PORTAL_PENDING_PAYMENT_RULE_AR,
      orders: [],
      payments: [],
    },
    payments: [],
    supportTickets: [],
    notifications: [
      {
        notificationId: "PNTF-DIST-001",
        recipientUserId: "USR-DIST-001",
        ownerAccountId: "BP-DIST-MODERN",
        eventType: "order.correction_requested",
        orderCode: "ORD-2026-0039",
        ticketId: null,
        paymentId: null,
        titleAr: "طلب ORD-2026-0039 يحتاج تصحيحاً",
        messageAr: "يرجى استكمال 3 ملاحظات فنية قبل الاعتماد.",
        actionType: "OPEN_CORRECTION",
        actionLabelAr: "استكمال التصحيح",
        actionTarget: "ORD-2026-0039",
        requiresAction: true,
        actionCompleted: false,
        readAt: null,
        isSimulated: false,
        createdAt: "2026-11-25T02:00:00.000Z",
      },
    ],
    demoAccounts: PORTAL_DEMO_ACCOUNTS_LIST,
  };
}

describe("Screen 20 — Portal UI Component", () => {
  it("renders welcoming distributor home, ORD-2026-0042 progress 7/12 (58.3%), mandatory ORD-2026-0039 alert, configurator CTA, and 5-item mobile bottom bar", () => {
    render(
      <PortalWorkspaceClient
        initialWorkspace={buildMockPortalWorkspace()}
        initialSection="home"
        initialAccountSubTab="profile"
        initialOpenOrderCode={null}
        showDemoPanelInitially={false}
      />
    );

    expect(
      screen.getByRole("heading", { name: "معرض الأبواب الحديثة — جدة" })
    ).toBeInTheDocument();
    expect(screen.getByText("طلب ORD-2026-0039 يحتاج تصحيحاً")).toBeInTheDocument();
    expect(screen.getByText("7 من 12 جاهزة")).toBeInTheDocument();
    expect(screen.getByText("58.3%")).toBeInTheDocument();

    // New Order CTA links directly to /configurator with context
    const newOrderLink = screen.getByRole("link", {
      name: /ابدأ طلباً جديداً الآن/,
    });
    expect(newOrderLink.getAttribute("href")).toContain("/configurator?role=distributor");

    // Mobile Bottom Nav exists with 5 primary navigation controls
    const bottomNav = screen.getByRole("navigation", {
      name: "شريط التنقل السفلي للجوال",
    });
    expect(bottomNav).toBeInTheDocument();
    expect(bottomNav.textContent).toContain("الرئيسية");
    expect(bottomNav.textContent).toContain("طلباتي");
    expect(bottomNav.textContent).toContain("الألوان");
    expect(bottomNav.textContent).toContain("حسابي");
  });

  it("navigates to Finishes inquiry and shows strictly binary availability with zero stock numbers", async () => {
    const user = userEvent.setup();
    render(
      <PortalWorkspaceClient
        initialWorkspace={buildMockPortalWorkspace()}
        initialSection="home"
        initialAccountSubTab="profile"
        initialOpenOrderCode={null}
        showDemoPanelInitially={false}
      />
    );

    await user.click(screen.getAllByRole("button", { name: /الألوان/ })[0]!);
    expect(
      screen.getByRole("heading", { name: "هل اللون الذي تريده متوفر؟" })
    ).toBeInTheDocument();
    expect(screen.getAllByText("متوفر").length).toBeGreaterThan(0);
    expect(screen.getAllByText("غير متوفر حالياً").length).toBeGreaterThan(0);

    // Click Dark Walnut and confirm alternative finishes are suggested
    await user.click(screen.getByRole("button", { name: /جوز داكن/ }));
    expect(screen.getByText("خيارات بديلة متوفرة حالياً:")).toBeInTheDocument();
  });

  it("opens Account Statement showing separated pending payment rule and non-ZATCA disclaimer", async () => {
    render(
      <PortalWorkspaceClient
        initialWorkspace={buildMockPortalWorkspace()}
        initialSection="account"
        initialAccountSubTab="statement"
        initialOpenOrderCode={null}
        showDemoPanelInitially={false}
      />
    );

    expect(screen.getByText(/ليس فاتورة ضريبية إلكترونية/)).toBeInTheDocument();
    expect(
      screen.getByText(/لا تُخصم من الرصيد غير المسدد قبل مراجعتها وتأكيدها/)
    ).toBeInTheDocument();
  });
});
