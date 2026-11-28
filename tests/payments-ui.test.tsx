import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PaymentsWorkspaceClient } from "@/components/payments/PaymentsWorkspaceClient";
import {
  DEFAULT_FINANCE_CONFIG,
  NO_VERIFIED_WHATSAPP_MESSAGE_AR,
  RECEIPT_MISSING_MESSAGE_AR,
  SALES_REP_SCOPE_BANNER_AR,
} from "@/domain/payments/config";
import {
  PAYMENTS_SCHEMA_VERSION,
  type PaymentsWorkspaceResponse,
} from "@/domain/payments/types";

function buildMockPaymentsWorkspace(
  overrides: Partial<PaymentsWorkspaceResponse> = {}
): PaymentsWorkspaceResponse {
  const nowIso = "2026-11-24T09:00:00.000Z";
  return {
    schemaVersion: PAYMENTS_SCHEMA_VERSION,
    generatedAt: nowIso,
    role: "finance_officer",
    actorName: "أ. سارة العجلان",
    actorTitleAr: "مسؤول المالية والتحصيل",
    scopedSalesRepId: null,
    scopedSalesRepName: null,
    restrictedExternalRole: false,
    restrictedMessageAr: null,
    config: DEFAULT_FINANCE_CONFIG,
    billingParties: [
      {
        partyId: "BP-CUST-RAYYAN",
        partyType: "CUSTOMER",
        displayName: "مؤسسة الريان للمقاولات",
        mobile: "+966554821930",
        whatsappVerified: true,
        contactStatus: "VERIFIED",
        city: "الرياض",
        email: "accounts@alrayyan.sa",
        paymentResponsibilityAr: "عميل مباشر",
        notesAr: null,
        source: "SEEDED",
      },
      {
        partyId: "BP-DIST-MODERN",
        partyType: "DISTRIBUTOR",
        displayName: "معرض الأبواب الحديثة — جدة",
        mobile: "+966559012340",
        whatsappVerified: true,
        contactStatus: "VERIFIED",
        city: "جدة",
        email: "fin@moderndoors.sa",
        paymentResponsibilityAr: "الموزع هو الجهة الملزمة بالسداد",
        notesAr: null,
        source: "SEEDED",
      },
      {
        partyId: "BP-CUST-BAINA",
        partyType: "CUSTOMER",
        displayName: "مجموعة البناء المتقدم",
        mobile: null,
        whatsappVerified: false,
        contactStatus: "MISSING",
        city: "جدة",
        email: null,
        paymentResponsibilityAr: "عميل نهائي فقط",
        notesAr: null,
        source: "SEEDED",
      },
      {
        partyId: "BP-CUST-NOKHBA",
        partyType: "CUSTOMER",
        displayName: "مؤسسة النخبة للتشطيبات",
        mobile: null,
        whatsappVerified: false,
        contactStatus: "MISSING",
        city: "الدمام",
        email: null,
        paymentResponsibilityAr: "عميل مباشر بلا رقم واتساب",
        notesAr: null,
        source: "SEEDED",
      },
    ],
    orders: [
      {
        orderCode: "ORD-2026-0042",
        customerPartyId: "BP-CUST-RAYYAN",
        customerName: "مؤسسة الريان للمقاولات",
        distributorPartyId: "BP-DIST-MODERN",
        distributorName: "معرض الأبواب الحديثة — جدة",
        billingPartyId: "BP-CUST-RAYYAN",
        billingPartyType: "CUSTOMER",
        salesRepId: "rep-khaled",
        salesRepName: "خالد العتيبي",
        orderStatus: "IN_PRODUCTION",
        approvedRevisionCode: "R02",
        baseTotalHalala: 2452450,
        approvedRevisionDeltaHalala: 150000,
        approvedTotalHalala: 2602450,
        vatRateBps: 1500,
        paymentTermsAr: "مقدم + مرحلي + نهائي",
        downPaymentRequiredHalala: 1000000,
        requireConfirmedDownPayment: true,
        totalDoors: 12,
        readyDoors: 7,
        allDoorsReady: false,
        allQcPassed: false,
        hasOperationalHold: false,
        operationalHoldReasonAr: null,
        readyCompletedAt: null,
        paymentSchedule: [
          {
            dueId: "DUE-42-1",
            titleAr: "مقدم",
            amountMinor: 1000000,
            dueAt: "2026-11-18T09:00:00.000Z",
            conditionType: "ADVANCE_DEPOSIT",
            conditionLabelAr: "عند الاعتماد",
          },
          {
            dueId: "DUE-42-2",
            titleAr: "منتصف الإنتاج",
            amountMinor: 800000,
            dueAt: "2026-11-22T09:00:00.000Z",
            conditionType: "PRODUCTION_MILESTONE",
            conditionLabelAr: "مستحقة الآن",
          },
          {
            dueId: "DUE-42-3",
            titleAr: "نهائي",
            amountMinor: 802450,
            dueAt: "2026-12-01T09:00:00.000Z",
            conditionType: "ON_READY",
            conditionLabelAr: "عند الجاهزية",
          },
        ],
        revisionAdjustments: [],
        source: "SEEDED",
        createdAt: "2026-11-18T09:00:00.000Z",
        updatedAt: nowIso,
      },
      {
        orderCode: "ORD-2026-0058",
        customerPartyId: "BP-CUST-NOKHBA",
        customerName: "مؤسسة النخبة للتشطيبات",
        distributorPartyId: null,
        distributorName: null,
        billingPartyId: "BP-CUST-NOKHBA",
        billingPartyType: "CUSTOMER",
        salesRepId: "rep-khaled",
        salesRepName: "خالد العتيبي",
        orderStatus: "READY",
        approvedRevisionCode: "R01",
        baseTotalHalala: 1500000,
        approvedRevisionDeltaHalala: 0,
        approvedTotalHalala: 1500000,
        vatRateBps: 1500,
        paymentTermsAr: "قبل التسليم",
        downPaymentRequiredHalala: 600000,
        requireConfirmedDownPayment: true,
        totalDoors: 8,
        readyDoors: 8,
        allDoorsReady: true,
        allQcPassed: true,
        hasOperationalHold: false,
        operationalHoldReasonAr: null,
        readyCompletedAt: "2026-11-21T09:00:00.000Z",
        paymentSchedule: [
          {
            dueId: "DUE-58-1",
            titleAr: "مقدم",
            amountMinor: 1200000,
            dueAt: "2026-11-10T09:00:00.000Z",
            conditionType: "ADVANCE_DEPOSIT",
            conditionLabelAr: "عند الاعتماد",
          },
          {
            dueId: "DUE-58-2",
            titleAr: "نهائي",
            amountMinor: 300000,
            dueAt: "2026-11-21T09:00:00.000Z",
            conditionType: "ON_READY",
            conditionLabelAr: "عند الجاهزية",
          },
        ],
        revisionAdjustments: [],
        source: "SEEDED",
        createdAt: "2026-11-10T09:00:00.000Z",
        updatedAt: nowIso,
      },
      {
        orderCode: "ORD-2026-0061",
        customerPartyId: "BP-CUST-BAINA",
        customerName: "مجموعة البناء المتقدم",
        distributorPartyId: "BP-DIST-MODERN",
        distributorName: "معرض الأبواب الحديثة — جدة",
        billingPartyId: "BP-DIST-MODERN",
        billingPartyType: "DISTRIBUTOR",
        salesRepId: "rep-khaled",
        salesRepName: "خالد العتيبي",
        orderStatus: "READY",
        approvedRevisionCode: "R01",
        baseTotalHalala: 1500000,
        approvedRevisionDeltaHalala: 0,
        approvedTotalHalala: 1500000,
        vatRateBps: 1500,
        paymentTermsAr: "حساب موزع",
        downPaymentRequiredHalala: 900000,
        requireConfirmedDownPayment: true,
        totalDoors: 6,
        readyDoors: 6,
        allDoorsReady: true,
        allQcPassed: true,
        hasOperationalHold: false,
        operationalHoldReasonAr: null,
        readyCompletedAt: "2026-11-22T09:00:00.000Z",
        paymentSchedule: [],
        revisionAdjustments: [],
        source: "SEEDED",
        createdAt: "2026-10-15T09:00:00.000Z",
        updatedAt: nowIso,
      },
    ],
    payments: [
      {
        paymentId: "PAY-2026-0101",
        orderCode: "ORD-2026-0042",
        payerPartyId: "BP-CUST-RAYYAN",
        payerName: "مؤسسة الريان للمقاولات",
        recordedBy: "خالد العتيبي",
        recordedByRole: "مندوب المبيعات",
        salesRepId: "rep-khaled",
        salesRepName: "خالد العتيبي",
        amountMinor: 1000000,
        currency: "SAR",
        method: "BANK_TRANSFER",
        reference: "RJ-2026-881042",
        recordedAt: "2026-11-18T09:00:00.000Z",
        paidAt: "2026-11-18T09:00:00.000Z",
        verificationStatus: "CONFIRMED",
        confirmedBy: "أ. سارة العجلان",
        confirmedByRole: "مسؤول المالية والتحصيل",
        confirmedAt: "2026-11-19T09:00:00.000Z",
        confirmationReference: "FIN-CONF-0101",
        verificationAcknowledged: true,
        rejectedBy: null,
        rejectedByRole: null,
        rejectedAt: null,
        rejectionReasonCode: null,
        rejectionReasonAr: null,
        rejectionNotesAr: null,
        cancelledBy: null,
        cancelledAt: null,
        cancellationReasonAr: null,
        receiptMetadata: null,
        notesAr: null,
        source: "SEEDED",
      },
      {
        paymentId: "PAY-2026-0102",
        orderCode: "ORD-2026-0058",
        payerPartyId: "BP-CUST-NOKHBA",
        payerName: "مؤسسة النخبة للتشطيبات",
        recordedBy: "خالد العتيبي",
        recordedByRole: "مندوب المبيعات",
        salesRepId: "rep-khaled",
        salesRepName: "خالد العتيبي",
        amountMinor: 1200000,
        currency: "SAR",
        method: "BANK_TRANSFER",
        reference: "RYB-2026-0058",
        recordedAt: "2026-11-12T09:00:00.000Z",
        paidAt: "2026-11-12T09:00:00.000Z",
        verificationStatus: "CONFIRMED",
        confirmedBy: "أ. سارة العجلان",
        confirmedByRole: "مسؤول المالية والتحصيل",
        confirmedAt: "2026-11-13T09:00:00.000Z",
        confirmationReference: "FIN-CONF-0102",
        verificationAcknowledged: true,
        rejectedBy: null,
        rejectedByRole: null,
        rejectedAt: null,
        rejectionReasonCode: null,
        rejectionReasonAr: null,
        rejectionNotesAr: null,
        cancelledBy: null,
        cancelledAt: null,
        cancellationReasonAr: null,
        receiptMetadata: null,
        notesAr: null,
        source: "SEEDED",
      },
      {
        paymentId: "PAY-2026-0107",
        orderCode: "ORD-2026-0042",
        payerPartyId: "BP-CUST-RAYYAN",
        payerName: "مؤسسة الريان للمقاولات",
        recordedBy: "خالد العتيبي",
        recordedByRole: "مندوب المبيعات",
        salesRepId: "rep-khaled",
        salesRepName: "خالد العتيبي",
        amountMinor: 500000,
        currency: "SAR",
        method: "CASH_WITH_REP",
        reference: "CASH-REP-0042-02",
        recordedAt: "2026-11-24T05:00:00.000Z",
        paidAt: "2026-11-24T05:00:00.000Z",
        verificationStatus: "PENDING_CONFIRMATION",
        confirmedBy: null,
        confirmedByRole: null,
        confirmedAt: null,
        confirmationReference: null,
        verificationAcknowledged: false,
        rejectedBy: null,
        rejectedByRole: null,
        rejectedAt: null,
        rejectionReasonCode: null,
        rejectionReasonAr: null,
        rejectionNotesAr: null,
        cancelledBy: null,
        cancelledAt: null,
        cancellationReasonAr: null,
        receiptMetadata: null, // Intentionally missing for Scenario 7 UI test!
        notesAr: "نقدي مع المندوب بانتظار التأكيد",
        source: "SEEDED",
      },
    ],
    allocations: [
      {
        allocationId: "ALLOC-1",
        paymentId: "PAY-2026-0101",
        orderCode: "ORD-2026-0042",
        amountMinor: 1000000,
        createdBy: "أ. سارة العجلان",
        createdAt: "2026-11-19T09:00:00.000Z",
      },
      {
        allocationId: "ALLOC-2",
        paymentId: "PAY-2026-0102",
        orderCode: "ORD-2026-0058",
        amountMinor: 1200000,
        createdBy: "أ. سارة العجلان",
        createdAt: "2026-11-13T09:00:00.000Z",
      },
    ],
    adjustments: [],
    reminders: [],
    auditEvents: [],
    ...overrides,
  };
}

describe("SINDEAN Screen 15 — PaymentsWorkspaceClient UI", () => {
  it("renders all 4 financial KPIs, opens missing-receipt drawer honestly (Scenario 7), and enforces mandatory rejection reason (Scenario 6)", async () => {
    const user = userEvent.setup();
    render(
      <PaymentsWorkspaceClient
        initialWorkspace={buildMockPaymentsWorkspace()}
        initialTab="pending"
      />
    );

    expect(screen.getByTestId("kpi-collected-month")).toHaveTextContent("22,000.00");
    expect(screen.getByTestId("kpi-pending-confirmation")).toHaveTextContent("5,000.00");
    expect(screen.getByTestId("kpi-ready-unpaid")).toHaveTextContent("2");

    // Scenario 7: Open PAY-2026-0107 receipt preview -> explicit missing receipt notice
    await user.click(screen.getByTestId("inspect-btn-PAY-2026-0107"));
    expect(screen.getByTestId("receipt-missing-notice")).toHaveTextContent(
      RECEIPT_MISSING_MESSAGE_AR
    );

    // Close drawer via Escape
    await user.keyboard("{Escape}");

    // Scenario 6: Click Reject and attempt submit without reason -> blocked with clear validation error
    await user.click(screen.getByTestId("reject-btn-PAY-2026-0107"));
    await user.click(screen.getByTestId("reject-payment-submit-btn"));
    expect(screen.getByTestId("reject-validation-error")).toHaveTextContent(
      "سبب الرفض إلزامي"
    );
  });

  it("displays Distributor billing party isolation in Statements (Scenario 9) and missing WhatsApp notice on Ready & Unpaid (Scenarios 10, 13, 14)", async () => {
    const user = userEvent.setup();
    render(
      <PaymentsWorkspaceClient
        initialWorkspace={buildMockPaymentsWorkspace()}
        initialTab="pending"
      />
    );

    // Switch to Account Statements tab -> pick End Customer BP-CUST-BAINA -> sees 0 debt + commercial reference only!
    await user.click(screen.getByTestId("tab-btn-statements"));
    await user.click(screen.getByTestId("party-card-BP-CUST-BAINA"));
    expect(screen.getByTestId("commercial-reference-only-section")).toHaveTextContent(
      "ORD-2026-0061"
    );

    // Click Ready & Unpaid KPI -> navigates to Tab 4, shows ORD-2026-0058 (NOT ORD-2026-0042!)
    await user.click(screen.getByTestId("kpi-ready-unpaid"));
    expect(screen.getByTestId("ready-hold-card-ORD-2026-0058")).toBeInTheDocument();
    expect(
      screen.queryByTestId("ready-hold-card-ORD-2026-0042")
    ).not.toBeInTheDocument();

    // Scenario 13 & 14: Open WhatsApp reminder for ORD-2026-0058 (missing phone)
    await user.click(screen.getByTestId("whatsapp-btn-ORD-2026-0058"));
    const textarea = screen.getByTestId(
      "whatsapp-message-textarea"
    ) as HTMLTextAreaElement;
    expect(textarea.value).toContain("ORD-2026-0058");
    expect(textarea.value).toContain("3,000.00 ر.س");
    expect(screen.getByTestId("whatsapp-contact-notice")).toHaveTextContent(
      NO_VERIFIED_WHATSAPP_MESSAGE_AR
    );
    expect(screen.queryByTestId("whatsapp-open-btn")).not.toBeInTheDocument();
  });

  it("renders Sales Rep scope banner and hides Confirm/Reject buttons for sales_rep role", () => {
    render(
      <PaymentsWorkspaceClient
        initialWorkspace={buildMockPaymentsWorkspace({
          role: "sales_rep",
          actorName: "خالد العتيبي",
          actorTitleAr: "مندوب المبيعات",
          scopedSalesRepId: "rep-khaled",
          scopedSalesRepName: "خالد العتيبي",
        })}
        initialTab="pending"
      />
    );

    expect(screen.getByTestId("sales-rep-scope-banner")).toHaveTextContent(
      SALES_REP_SCOPE_BANNER_AR
    );
    expect(screen.queryByTestId("confirm-btn-PAY-2026-0107")).not.toBeInTheDocument();
    expect(screen.queryByTestId("reject-btn-PAY-2026-0107")).not.toBeInTheDocument();
  });

  it("shows Documented Adjustment button (never direct Reject) for Confirmed payments in Ledger (Scenario 17)", async () => {
    const user = userEvent.setup();
    render(
      <PaymentsWorkspaceClient
        initialWorkspace={buildMockPaymentsWorkspace()}
        initialTab="ledger"
      />
    );

    // Click confirmed payment PAY-2026-0101 in desktop table
    const links = screen.getAllByText("PAY-2026-0101");
    await user.click(links[0]!);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTestId("drawer-adjustment-btn")).toBeInTheDocument();
    expect(within(dialog).queryByText("رفض")).not.toBeInTheDocument();
  });

  it("blocks external roles cleanly with restricted banner", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(
      <PaymentsWorkspaceClient
        initialWorkspace={buildMockPaymentsWorkspace({
          role: "distributor",
          restrictedExternalRole: true,
          restrictedMessageAr: "سجل التحصيلات الداخلي محجوب.",
          orders: [],
          payments: [],
        })}
      />
    );
    expect(
      screen.getByTestId("restricted-external-role-banner")
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
