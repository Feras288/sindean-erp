import { describe, expect, it } from "vitest";
import { DEFAULT_FINANCE_CONFIG } from "@/domain/payments/config";
import {
  buildDefaultWhatsAppReminderText,
  buildPaymentsExportPayload,
  buildPaymentsLedgerCsv,
  buildWhatsAppLaunchUrl,
  checkReminderCooldown,
  computePaymentsModel,
  formatSarMinor,
  parseSarToMinor,
  sanitizeCsvCell,
  validatePaymentsImportJson,
} from "@/domain/payments/engine";
import type {
  BillingPartyDto,
  FinanceCollectionReminderDto,
  FinanceOrderAccountDto,
  FinancePaymentAdjustmentDto,
  FinancePaymentAllocationDto,
  FinancePaymentRecordDto,
} from "@/domain/payments/types";

function makeBaseDataset() {
  // Anchored on 2026-11-24 12:00:00 Asia/Riyadh (09:00 UTC)
  const nowMs = Date.parse("2026-11-24T09:00:00.000Z");

  const billingParties: BillingPartyDto[] = [
    {
      partyId: "BP-CUST-1",
      partyType: "CUSTOMER",
      displayName: "مؤسسة النخبة",
      mobile: null,
      whatsappVerified: false,
      contactStatus: "MISSING",
      city: "الرياض",
      email: null,
      paymentResponsibilityAr: "عميل مباشر",
      notesAr: null,
      source: "SEEDED",
    },
    {
      partyId: "BP-CUST-END",
      partyType: "CUSTOMER",
      displayName: "مجموعة البناء المتقدم",
      mobile: "+966537741220",
      whatsappVerified: true,
      contactStatus: "VERIFIED",
      city: "جدة",
      email: null,
      paymentResponsibilityAr: "عميل نهائي فقط",
      notesAr: null,
      source: "SEEDED",
    },
    {
      partyId: "BP-DIST-1",
      partyType: "DISTRIBUTOR",
      displayName: "معرض الأبواب الحديثة — جدة",
      mobile: "+966559012340",
      whatsappVerified: true,
      contactStatus: "VERIFIED",
      city: "جدة",
      email: null,
      paymentResponsibilityAr: "الموزع الملزم بالسداد",
      notesAr: null,
      source: "SEEDED",
    },
  ];

  const orders: FinanceOrderAccountDto[] = [
    // Scenario 8: 20,000 total, 8,000 confirmed -> 12,000 unpaid, 4,000 currently due, 8,000 future!
    {
      orderCode: "ORD-2026-0059",
      customerPartyId: "BP-CUST-1",
      customerName: "مؤسسة النخبة",
      distributorPartyId: null,
      distributorName: null,
      billingPartyId: "BP-CUST-1",
      billingPartyType: "CUSTOMER",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      orderStatus: "IN_PRODUCTION",
      approvedRevisionCode: "R01",
      baseTotalHalala: 2000000,
      approvedRevisionDeltaHalala: 0,
      approvedTotalHalala: 2000000,
      vatRateBps: 1500,
      paymentTermsAr: "مقدم + مرحلي + نهائي",
      downPaymentRequiredHalala: 800000,
      requireConfirmedDownPayment: true,
      totalDoors: 10,
      readyDoors: 4,
      allDoorsReady: false,
      allQcPassed: false,
      hasOperationalHold: false,
      operationalHoldReasonAr: null,
      readyCompletedAt: null,
      paymentSchedule: [
        {
          dueId: "D1",
          titleAr: "مقدم",
          amountMinor: 800000,
          dueAt: "2026-11-05T09:00:00.000Z",
          conditionType: "ADVANCE_DEPOSIT",
          conditionLabelAr: "عند الاعتماد",
        },
        {
          dueId: "D2",
          titleAr: "مرحلية",
          amountMinor: 400000,
          dueAt: "2026-11-20T09:00:00.000Z",
          conditionType: "PRODUCTION_MILESTONE",
          conditionLabelAr: "مستحقة الآن",
        },
        {
          dueId: "D3",
          titleAr: "نهائية",
          amountMinor: 800000,
          dueAt: "2026-12-10T09:00:00.000Z",
          conditionType: "ON_READY",
          conditionLabelAr: "مستقبلية",
        },
      ],
      revisionAdjustments: [],
      source: "SEEDED",
      createdAt: "2026-11-01T09:00:00.000Z",
      updatedAt: "2026-11-01T09:00:00.000Z",
    },
    // Scenario 9 + 10 + 11: Distributor is sole billing party (15,000 SAR), all doors ready!
    {
      orderCode: "ORD-2026-0061",
      customerPartyId: "BP-CUST-END",
      customerName: "مجموعة البناء المتقدم",
      distributorPartyId: "BP-DIST-1",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-DIST-1",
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
      paymentSchedule: [
        {
          dueId: "D61-1",
          titleAr: "مقدم",
          amountMinor: 1200000,
          dueAt: "2026-10-20T09:00:00.000Z",
          conditionType: "ADVANCE_DEPOSIT",
          conditionLabelAr: "مقدم",
        },
        {
          dueId: "D61-2",
          titleAr: "نهائي",
          amountMinor: 300000,
          dueAt: "2026-11-22T09:00:00.000Z",
          conditionType: "ON_READY",
          conditionLabelAr: "عند الجاهزية",
        },
      ],
      revisionAdjustments: [],
      source: "SEEDED",
      createdAt: "2026-10-15T09:00:00.000Z",
      updatedAt: "2026-11-22T09:00:00.000Z",
    },
  ];

  const payments: FinancePaymentRecordDto[] = [
    // Cross-month confirmedAt test: Recorded Oct 29 (prev month), Confirmed Nov 2 (CURRENT Riyadh month!)
    {
      paymentId: "PAY-1",
      orderCode: "ORD-2026-0059",
      payerPartyId: "BP-CUST-1",
      payerName: "مؤسسة النخبة",
      recordedBy: "خالد العتيبي",
      recordedByRole: "مندوب",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      amountMinor: 800000,
      currency: "SAR",
      method: "BANK_TRANSFER",
      reference: "REF-1",
      recordedAt: "2026-10-29T18:00:00.000Z",
      paidAt: "2026-10-29T18:00:00.000Z",
      verificationStatus: "CONFIRMED",
      confirmedBy: "أ. سارة العجلان",
      confirmedByRole: "مسؤول المالية",
      confirmedAt: "2026-11-02T08:00:00.000Z",
      confirmationReference: "CONF-1",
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
    // Rejected payment (NEVER included in confirmed OR pending!)
    {
      paymentId: "PAY-2-REJ",
      orderCode: "ORD-2026-0059",
      payerPartyId: "BP-CUST-1",
      payerName: "مؤسسة النخبة",
      recordedBy: "خالد العتيبي",
      recordedByRole: "مندوب",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      amountMinor: 400000,
      currency: "SAR",
      method: "BANK_TRANSFER",
      reference: "REF-BAD",
      recordedAt: "2026-11-20T09:00:00.000Z",
      paidAt: "2026-11-20T09:00:00.000Z",
      verificationStatus: "REJECTED",
      confirmedBy: null,
      confirmedByRole: null,
      confirmedAt: null,
      confirmationReference: null,
      verificationAcknowledged: false,
      rejectedBy: "أ. سارة العجلان",
      rejectedByRole: "مسؤول المالية",
      rejectedAt: "2026-11-21T09:00:00.000Z",
      rejectionReasonCode: "INVALID_TRANSFER_REF",
      rejectionReasonAr: "مرجع التحويل البنكي غير صحيح",
      rejectionNotesAr: null,
      cancelledBy: null,
      cancelledAt: null,
      cancellationReasonAr: null,
      receiptMetadata: null,
      notesAr: null,
      source: "SEEDED",
    },
    // Confirmed in PREVIOUS month (Oct 25) -> MUST NOT count in November collections!
    {
      paymentId: "PAY-3-OCT",
      orderCode: "ORD-2026-0061",
      payerPartyId: "BP-DIST-1",
      payerName: "معرض الأبواب الحديثة — جدة",
      recordedBy: "خالد العتيبي",
      recordedByRole: "مندوب",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      amountMinor: 1200000,
      currency: "SAR",
      method: "BANK_TRANSFER",
      reference: "REF-OCT",
      recordedAt: "2026-10-24T09:00:00.000Z",
      paidAt: "2026-10-24T09:00:00.000Z",
      verificationStatus: "CONFIRMED",
      confirmedBy: "أ. سارة العجلان",
      confirmedByRole: "مسؤول المالية",
      confirmedAt: "2026-10-25T10:00:00.000Z",
      confirmationReference: "CONF-OCT",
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
    // Pending payment covering remaining 3,000 SAR on Ready order -> MUST NOT lift hold!
    {
      paymentId: "PAY-4-PEND",
      orderCode: "ORD-2026-0061",
      payerPartyId: "BP-DIST-1",
      payerName: "معرض الأبواب الحديثة — جدة",
      recordedBy: "خالد العتيبي",
      recordedByRole: "مندوب",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      amountMinor: 300000,
      currency: "SAR",
      method: "CASH_WITH_REP",
      reference: "REF-PEND",
      recordedAt: "2026-11-24T06:00:00.000Z",
      paidAt: "2026-11-24T06:00:00.000Z",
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
      receiptMetadata: null,
      notesAr: null,
      source: "SEEDED",
    },
  ];

  const allocations: FinancePaymentAllocationDto[] = [
    {
      allocationId: "A1",
      paymentId: "PAY-1",
      orderCode: "ORD-2026-0059",
      amountMinor: 800000,
      createdBy: "أ. سارة العجلان",
      createdAt: "2026-11-02T08:00:00.000Z",
    },
    {
      allocationId: "A3",
      paymentId: "PAY-3-OCT",
      orderCode: "ORD-2026-0061",
      amountMinor: 1200000,
      createdBy: "أ. سارة العجلان",
      createdAt: "2026-10-25T10:00:00.000Z",
    },
  ];

  return { nowMs, billingParties, orders, payments, allocations };
}

describe("Screen 15 — Payments & Receivables Financial Engine", () => {
  it("parses and formats integer halalas accurately without floating-point drift", () => {
    expect(parseSarToMinor("26024.50")).toEqual({ ok: true, minor: 2602450 });
    expect(parseSarToMinor("0")).toMatchObject({ ok: false });
    expect(parseSarToMinor("-500")).toMatchObject({ ok: false });
    expect(parseSarToMinor("12.345")).toMatchObject({ ok: false });
    expect(formatSarMinor(2602450)).toBe("26,024.50 ر.س");
    expect(formatSarMinor(300000)).toBe("3,000.00 ر.س");
  });

  it("computes monthly collections strictly by confirmedAt in Asia/Riyadh (not recordedAt) and excludes rejected/pending", () => {
    const { nowMs, billingParties, orders, payments, allocations } = makeBaseDataset();
    const model = computePaymentsModel({
      orders,
      billingParties,
      payments,
      allocations,
      adjustments: [],
      reminders: [],
      config: DEFAULT_FINANCE_CONFIG,
      nowMs,
    });

    // PAY-1 was recorded Oct 29, confirmed Nov 2 -> MUST be included in Nov (8,000 SAR = 800,000 halala)
    // PAY-3-OCT confirmed Oct 25 -> MUST NOT be included in Nov
    // PAY-2-REJ rejected, PAY-4-PEND pending -> MUST NOT be included
    expect(model.kpis.collectedThisMonthMinor).toBe(800000);
    expect(model.kpis.collectedThisMonthCount).toBe(1);
    expect(model.kpis.pendingConfirmationMinor).toBe(300000);
    expect(model.kpis.pendingConfirmationCount).toBe(1);
  });

  it("strictly separates unpaid balance (12,000), currently due (4,000), and future not-yet-due (8,000) — Scenario 8", () => {
    const { nowMs, billingParties, orders, payments, allocations } = makeBaseDataset();
    const model = computePaymentsModel({
      orders,
      billingParties,
      payments,
      allocations,
      adjustments: [],
      reminders: [],
      config: DEFAULT_FINANCE_CONFIG,
      nowMs,
    });

    const ord59 = model.orderByCode.get("ORD-2026-0059")!;
    expect(ord59.approvedTotalMinor).toBe(2000000);
    expect(ord59.netConfirmedPaidMinor).toBe(800000);
    expect(ord59.unpaidBalanceMinor).toBe(1200000);
    expect(ord59.currentlyDueMinor).toBe(400000);
    expect(ord59.overdueMinor).toBe(400000);
    expect(ord59.futureNotYetDueMinor).toBe(800000);
    // Rejected payment MUST NOT reduce unpaid balance
    expect(ord59.rejectedPaymentsMinor).toBe(400000);
  });

  it("attributes distributor-billed order debt ONLY to the Distributor and never duplicates on End Customer — Scenario 9", () => {
    const { nowMs, billingParties, orders, payments, allocations } = makeBaseDataset();
    const model = computePaymentsModel({
      orders,
      billingParties,
      payments,
      allocations,
      adjustments: [],
      reminders: [],
      config: DEFAULT_FINANCE_CONFIG,
      nowMs,
    });

    const distStmt = model.statementByPartyId.get("BP-DIST-1")!;
    const endCustStmt = model.statementByPartyId.get("BP-CUST-END")!;

    expect(distStmt.responsibleOrdersCount).toBe(1);
    expect(distStmt.totalApprovedOrdersMinor).toBe(1500000);
    expect(distStmt.totalConfirmedPaidMinor).toBe(1200000);
    expect(distStmt.totalUnpaidBalanceMinor).toBe(300000);

    // End customer sees 0 SAR debt & 1 commercial reference only order!
    expect(endCustStmt.responsibleOrdersCount).toBe(0);
    expect(endCustStmt.totalUnpaidBalanceMinor).toBe(0);
    expect(endCustStmt.commercialReferenceOnlyOrders).toHaveLength(1);
  });

  it("keeps Ready order on Delivery Payment Hold while full payment is still PENDING, and unlocks only after CONFIRMED — Scenarios 10-12", () => {
    const { nowMs, billingParties, orders, payments, allocations } = makeBaseDataset();
    const modelPending = computePaymentsModel({
      orders,
      billingParties,
      payments,
      allocations,
      adjustments: [],
      reminders: [],
      config: DEFAULT_FINANCE_CONFIG,
      nowMs,
    });

    const ord61Pending = modelPending.orderByCode.get("ORD-2026-0061")!;
    expect(ord61Pending.isReadyUnpaidHold).toBe(true);
    expect(ord61Pending.deliveryEligibility).toBe("HOLD_UNPAID");
    expect(modelPending.readyUnpaidOrders.map((o) => o.order.orderCode)).toEqual([
      "ORD-2026-0061",
    ]);

    // Now confirm PAY-4-PEND
    const confirmedPayments = payments.map((p) =>
      p.paymentId === "PAY-4-PEND"
        ? {
            ...p,
            verificationStatus: "CONFIRMED" as const,
            confirmedAt: "2026-11-24T08:30:00.000Z",
            confirmedBy: "أ. سارة العجلان",
          }
        : p
    );
    const modelConfirmed = computePaymentsModel({
      orders,
      billingParties,
      payments: confirmedPayments,
      allocations: [
        ...allocations,
        {
          allocationId: "A4",
          paymentId: "PAY-4-PEND",
          orderCode: "ORD-2026-0061",
          amountMinor: 300000,
          createdBy: "أ. سارة العجلان",
          createdAt: "2026-11-24T08:30:00.000Z",
        },
      ],
      adjustments: [],
      reminders: [],
      config: DEFAULT_FINANCE_CONFIG,
      nowMs,
    });

    const ord61After = modelConfirmed.orderByCode.get("ORD-2026-0061")!;
    expect(ord61After.unpaidBalanceMinor).toBe(0);
    expect(ord61After.isReadyUnpaidHold).toBe(false);
    expect(ord61After.deliveryEligibility).toBe("ELIGIBLE");
    expect(modelConfirmed.readyUnpaidOrders).toHaveLength(0);
  });

  it("handles documented financial adjustment reversals & price-reduction overpayments transparently without deleting history", () => {
    const { nowMs, billingParties, orders, payments, allocations } = makeBaseDataset();

    // 1. Reversal adjustment on PAY-1 (-200,000 halala)
    const adjustments: FinancePaymentAdjustmentDto[] = [
      {
        adjustmentId: "ADJ-1",
        originalPaymentId: "PAY-1",
        orderCode: "ORD-2026-0059",
        adjustmentType: "REVERSAL_ERRONEOUS_CONFIRMATION",
        signedAmountMinor: -200000,
        targetOrderCode: null,
        reasonAr: "عكس جزء مؤكد بالخطأ",
        notesAr: null,
        approvedBy: "أ. سارة العجلان",
        approvedByRole: "مسؤول المالية",
        createdAt: "2026-11-24T08:00:00.000Z",
      },
    ];
    const modelAdj = computePaymentsModel({
      orders,
      billingParties,
      payments,
      allocations,
      adjustments,
      reminders: [],
      config: DEFAULT_FINANCE_CONFIG,
      nowMs,
    });
    const ord59 = modelAdj.orderByCode.get("ORD-2026-0059")!;
    expect(ord59.netConfirmedPaidMinor).toBe(600000);
    expect(ord59.unpaidBalanceMinor).toBe(1400000);
    expect(modelAdj.ledgerByPaymentId.get("PAY-1")?.effectiveDisplayStatus).toBe(
      "CONFIRMED_ADJUSTED"
    );
    // Current month collections also reflect the current-month reversal!
    expect(modelAdj.kpis.collectedThisMonthMinor).toBe(600000);

    // 2. Price reduction making confirmed paid > approved total -> transparent creditOverpaymentMinor
    const discountedOrders = orders.map((o) =>
      o.orderCode === "ORD-2026-0061" ? { ...o, approvedTotalHalala: 1000000 } : o
    );
    const modelCredit = computePaymentsModel({
      orders: discountedOrders,
      billingParties,
      payments,
      allocations,
      adjustments: [],
      reminders: [],
      config: DEFAULT_FINANCE_CONFIG,
      nowMs,
    });
    const ord61Credit = modelCredit.orderByCode.get("ORD-2026-0061")!;
    expect(ord61Credit.unpaidBalanceMinor).toBe(0);
    expect(ord61Credit.creditOverpaymentMinor).toBe(200000); // 12,000 paid - 10,000 total = 2,000 SAR credit!
  });

  it("composes dynamic WhatsApp reminders, blocks missing numbers, and detects duplicate cooldown — Scenarios 13-15", () => {
    const { nowMs, billingParties, orders, payments, allocations } = makeBaseDataset();
    const model = computePaymentsModel({
      orders,
      billingParties,
      payments,
      allocations,
      adjustments: [],
      reminders: [],
      config: DEFAULT_FINANCE_CONFIG,
      nowMs,
    });

    const ord61 = model.orderByCode.get("ORD-2026-0061")!;
    const msg = buildDefaultWhatsAppReminderText(ord61);
    expect(msg).toContain("ORD-2026-0061");
    expect(msg).toContain("3,000.00 ر.س");
    expect(msg).toContain("معرض الأبواب الحديثة — جدة");

    // Missing phone party -> blocked cleanly without inventing any phone number
    const missingCheck = buildWhatsAppLaunchUrl({
      billingParty: billingParties[0]!,
      messageAr: msg,
      demoModeNoExternalSend: false,
    });
    expect(missingCheck.canOpenWhatsApp).toBe(false);
    expect(missingCheck.waUrl).toBeNull();
    expect(missingCheck.blockReasonAr).toContain("لا يوجد رقم واتساب معتمد");

    // Verified phone with demoModeNoExternalSend=false -> valid wa.me URL
    const validCheck = buildWhatsAppLaunchUrl({
      billingParty: billingParties[2]!,
      messageAr: msg,
      demoModeNoExternalSend: false,
    });
    expect(validCheck.canOpenWhatsApp).toBe(true);
    expect(validCheck.waUrl).toContain("https://wa.me/966559012340?text=");

    // Cooldown detection
    const recentRem: FinanceCollectionReminderDto[] = [
      {
        reminderId: "REM-1",
        orderCode: "ORD-2026-0061",
        recipientPartyId: "BP-DIST-1",
        recipientName: "معرض الأبواب الحديثة",
        recipientPhone: "+966559012340",
        channel: "WHATSAPP",
        messageAr: msg,
        createdBy: "أ. سارة العجلان",
        createdByRole: "مالية",
        createdAt: "2026-11-24T07:00:00.000Z", // 2 hours ago
        whatsappOpenedAt: null,
        actionStatus: "TEXT_COPIED",
        repeatConfirmed: false,
      },
    ];
    const cooldown = checkReminderCooldown({
      orderReminders: recentRem,
      cooldownHours: 24,
      nowMs,
    });
    expect(cooldown.withinCooldown).toBe(true);
    expect(cooldown.lastReminder?.reminderId).toBe("REM-1");
  });

  it("exports UTF-8 BOM formula-safe CSV and validates JSON import round-trip without auto-confirming pending — Scenario 18", () => {
    const { nowMs, billingParties, orders, payments, allocations } = makeBaseDataset();
    const model = computePaymentsModel({
      orders,
      billingParties,
      payments,
      allocations,
      adjustments: [],
      reminders: [],
      config: DEFAULT_FINANCE_CONFIG,
      nowMs,
    });

    // CSV formula injection defense
    expect(sanitizeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(sanitizeCsvCell("+SUM(A1:A5)")).toBe("'+SUM(A1:A5)");
    const csv = buildPaymentsLedgerCsv(model.ledgerRows);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("PAY-1");

    // JSON export -> import validation round-trip
    const payload = buildPaymentsExportPayload({
      orders,
      payments,
      allocations,
      billingParties,
      adjustments: [],
      reminders: [],
      auditEvents: [],
    });
    const res = validatePaymentsImportJson(JSON.stringify(payload));
    expect(res.ok).toBe(true);
    expect(res.summary?.ordersCount).toBe(2);
    expect(res.summary?.paymentsCount).toBe(4);
    expect(res.summary?.pendingPaymentsCount).toBe(1);
    expect(
      res.parsed?.payments.find((p) => p.paymentId === "PAY-4-PEND")
        ?.verificationStatus
    ).toBe("PENDING_CONFIRMATION");

    // Corrupt JSON rejected cleanly
    expect(validatePaymentsImportJson("{bad json").ok).toBe(false);
    // Over-allocated payment rejected cleanly
    const badAlloc = {
      ...payload,
      paymentAllocations: [
        ...payload.paymentAllocations,
        {
          allocationId: "A-OVER",
          paymentId: "PAY-1",
          orderCode: "ORD-2026-0059",
          amountMinor: 500000,
          createdBy: "x",
          createdAt: "2026-11-24T09:00:00.000Z",
        },
      ],
    };
    expect(validatePaymentsImportJson(JSON.stringify(badAlloc)).ok).toBe(false);
  });
});
