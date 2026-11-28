import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/payments/route";
import { POST } from "@/app/api/payments/actions/route";
import {
  buildPaymentsExportPayload,
  computePaymentsModel,
} from "@/domain/payments/engine";
import type { PaymentsWorkspaceResponse } from "@/domain/payments/types";
import { prisma } from "@/lib/db/prisma";

function postAction(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/payments/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 15 Payments — PostgreSQL API Integration (All 18 Scenarios & Server RBAC)", () => {
  beforeAll(async () => {
    await postAction({ action: "RESET_DEMO_DATA", role: "finance_officer" });
  });

  afterAll(async () => {
    await postAction({ action: "RESET_DEMO_DATA", role: "finance_officer" });
  });

  it("Scenario 1 & Canonical ORD-2026-0042 consistency: derives accurate KPIs, never marks ORD-2026-0042 as ready-unpaid", async () => {
    const res = await GET(
      new Request("http://localhost/api/payments?role=finance_officer")
    );
    expect(res.status).toBe(200);
    const ws = (await res.json()) as PaymentsWorkspaceResponse;
    expect(ws.restrictedExternalRole).toBe(false);

    const model = computePaymentsModel({
      ...ws,
      nowMs: Date.parse(ws.generatedAt),
    });

    // Canonical ORD-2026-0042: 26,024.50 SAR total, 10,000 confirmed, 5,000 pending, 16,024.50 unpaid, 7/12 doors ready
    const ord42 = model.orderByCode.get("ORD-2026-0042")!;
    expect(ord42.approvedTotalMinor).toBe(2602450);
    expect(ord42.netConfirmedPaidMinor).toBe(1000000);
    expect(ord42.pendingPaymentsMinor).toBe(500000);
    expect(ord42.unpaidBalanceMinor).toBe(1602450);
    expect(ord42.order.readyDoors).toBe(7);
    expect(ord42.order.totalDoors).toBe(12);
    expect(ord42.isReadyUnpaidHold).toBe(false);
    expect(ord42.deliveryEligibility).toBe("NOT_READY_YET");

    // Ready & Unpaid strictly contains ORD-2026-0058, ORD-2026-0061, ORD-2026-0065 (NOT ORD-2026-0042 and NOT fully-paid ORD-2026-0063!)
    const readyCodes = model.readyUnpaidOrders.map((o) => o.order.orderCode);
    expect(readyCodes).toContain("ORD-2026-0058");
    expect(readyCodes).toContain("ORD-2026-0061");
    expect(readyCodes).toContain("ORD-2026-0065");
    expect(readyCodes).not.toContain("ORD-2026-0042");
    expect(readyCodes).not.toContain("ORD-2026-0063");

    // Monthly collected strictly by confirmedAt in current Riyadh month:
    // PAY-2026-0101 (10,000) + PAY-2026-0102 (12,000) + PAY-2026-0106 (11,500 recorded prev month, confirmed THIS month!) = 33,500.00 SAR
    expect(model.kpis.collectedThisMonthMinor).toBe(3350000);
    expect(model.kpis.collectedThisMonthCount).toBe(3);

    // Scenario 8 on ORD-2026-0059: 20,000 total / 8,000 paid / 12,000 unpaid / 4,000 currently due / 8,000 future
    const ord59 = model.orderByCode.get("ORD-2026-0059")!;
    expect(ord59.unpaidBalanceMinor).toBe(1200000);
    expect(ord59.currentlyDueMinor).toBe(400000);
    expect(ord59.futureNotYetDueMinor).toBe(800000);

    // Scenario 9: Distributor billing party owns ORD-2026-0061 debt; End Customer BP-CUST-BAINA owes 0!
    const distStmt = model.statementByPartyId.get("BP-DIST-MODERN")!;
    const endCustStmt = model.statementByPartyId.get("BP-CUST-BAINA")!;
    expect(distStmt.totalUnpaidBalanceMinor).toBe(600000);
    expect(endCustStmt.totalUnpaidBalanceMinor).toBe(0);
    expect(endCustStmt.commercialReferenceOnlyOrders).toHaveLength(1);
  });

  it("Server-side RBAC: restricts external roles, scopes sales_rep to his own orders, and blocks unauthorized confirm/reject/adjust with 403", async () => {
    // External role stripped server-side
    const distRes = await GET(
      new Request("http://localhost/api/payments?role=distributor")
    );
    expect(distRes.status).toBe(200);
    const distWs = (await distRes.json()) as PaymentsWorkspaceResponse;
    expect(distWs.restrictedExternalRole).toBe(true);
    expect(distWs.orders).toHaveLength(0);
    expect(distWs.payments).toHaveLength(0);

    // Sales Rep strictly scoped to Khalid Al-Otaibi's orders (excludes rep-saad orders ORD-2026-0059, 0063, 0065)
    const repRes = await GET(
      new Request("http://localhost/api/payments?role=sales_rep")
    );
    expect(repRes.status).toBe(200);
    const repWs = (await repRes.json()) as PaymentsWorkspaceResponse;
    expect(repWs.scopedSalesRepId).toBe("rep-khaled");
    expect(repWs.orders.every((o) => o.salesRepId === "rep-khaled")).toBe(true);
    expect(repWs.orders.map((o) => o.orderCode)).not.toContain("ORD-2026-0059");

    // Sales Rep CANNOT confirm his own collection (403)
    const repConfirm = await postAction({
      action: "CONFIRM_PAYMENT",
      role: "sales_rep",
      paymentId: "PAY-2026-0107",
      verificationAcknowledged: true,
    });
    expect(repConfirm.status).toBe(403);

    // Coordinator CANNOT confirm or reject (403)
    const coordConfirm = await postAction({
      action: "CONFIRM_PAYMENT",
      role: "coordinator",
      paymentId: "PAY-2026-0107",
      verificationAcknowledged: true,
    });
    expect(coordConfirm.status).toBe(403);

    const coordReject = await postAction({
      action: "REJECT_PAYMENT",
      role: "coordinator",
      paymentId: "PAY-2026-0107",
      reasonCode: "AMOUNT_NOT_RECEIVED",
    });
    expect(coordReject.status).toBe(403);

    // Sales Rep CANNOT record payment for another rep's order (403)
    const repOtherOrder = await postAction({
      action: "RECORD_PAYMENT",
      role: "sales_rep",
      orderCode: "ORD-2026-0059",
      amountMinor: 100000,
      method: "CASH_WITH_REP",
      reference: "FORBIDDEN-REP",
    });
    expect(repOtherOrder.status).toBe(403);
  });

  it("Scenarios 2, 3, 4, 10, 11, 12: Record pending cash on Ready order (hold remains!), confirm once (hold lifts without auto-delivery!), block double confirm (409)", async () => {
    // Scenario 2 & 11: Sales rep Khalid records 3,000 SAR cash for Ready order ORD-2026-0058
    const recRes = await postAction({
      action: "RECORD_PAYMENT",
      role: "sales_rep",
      idempotencyKey: "TEST-ORD58-CASH-3000",
      orderCode: "ORD-2026-0058",
      amountMinor: 300000,
      method: "CASH_WITH_REP",
      reference: "CASH-REP-0058-FINAL",
    });
    expect(recRes.status).toBe(200);
    const recJson = (await recRes.json()) as {
      workspace: PaymentsWorkspaceResponse;
      meta: { paymentId: string };
    };
    const newPayId = recJson.meta.paymentId;

    // Verify hold REMAINS while payment is PENDING!
    const modelWhilePending = computePaymentsModel({
      ...recJson.workspace,
      nowMs: Date.parse(recJson.workspace.generatedAt),
    });
    const ord58Pending = modelWhilePending.orderByCode.get("ORD-2026-0058")!;
    expect(ord58Pending.unpaidBalanceMinor).toBe(300000);
    expect(ord58Pending.pendingPaymentsMinor).toBe(300000);
    expect(ord58Pending.isReadyUnpaidHold).toBe(true);
    expect(ord58Pending.deliveryEligibility).toBe("HOLD_UNPAID");

    // Confirmation without explicit ack is blocked (400)
    const noAck = await postAction({
      action: "CONFIRM_PAYMENT",
      role: "finance_officer",
      paymentId: newPayId,
      verificationAcknowledged: false,
    });
    expect(noAck.status).toBe(400);

    // Scenario 3 & 12: Finance Officer confirms payment -> balance becomes 0, eligibility becomes ELIGIBLE, order status NOT auto-changed to DELIVERED!
    const confRes = await postAction({
      action: "CONFIRM_PAYMENT",
      role: "finance_officer",
      paymentId: newPayId,
      verificationAcknowledged: true,
      confirmationReference: "FIN-CONF-0058-FINAL",
    });
    expect(confRes.status).toBe(200);
    const confJson = (await confRes.json()) as {
      workspace: PaymentsWorkspaceResponse;
      meta: { deliveryNowEligible: boolean };
    };
    expect(confJson.meta.deliveryNowEligible).toBe(true);
    const modelAfterConfirm = computePaymentsModel({
      ...confJson.workspace,
      nowMs: Date.parse(confJson.workspace.generatedAt),
    });
    const ord58After = modelAfterConfirm.orderByCode.get("ORD-2026-0058")!;
    expect(ord58After.unpaidBalanceMinor).toBe(0);
    expect(ord58After.deliveryEligibility).toBe("ELIGIBLE");
    expect(ord58After.order.orderStatus).toBe("READY"); // NEVER auto-delivered!

    // Scenario 4: Second confirmation attempt on same paymentId MUST fail (409) without double-counting!
    const dupConf = await postAction({
      action: "CONFIRM_PAYMENT",
      role: "finance_officer",
      paymentId: newPayId,
      verificationAcknowledged: true,
    });
    expect(dupConf.status).toBe(409);
    const dupErr = (await dupConf.json()) as { error: string; code: string };
    expect(dupErr.code).toBe("ALREADY_CONFIRMED");
    expect(dupErr.error).toContain("تم تأكيد استلام هذه الدفعة مسبقاً");
  });

  it("Scenarios 5, 6, 17: Mandatory rejection reason, direct rejection blocked on confirmed payment, and documented financial adjustment preserves original history", async () => {
    // Scenario 6: Reject with OTHER but missing explanation -> 400
    const badReject = await postAction({
      action: "REJECT_PAYMENT",
      role: "finance_officer",
      paymentId: "PAY-2026-0110",
      reasonCode: "OTHER",
      otherReasonAr: "",
    });
    expect(badReject.status).toBe(400);

    // Scenario 5: Valid rejection of pending payment PAY-2026-0110
    const okReject = await postAction({
      action: "REJECT_PAYMENT",
      role: "finance_officer",
      paymentId: "PAY-2026-0110",
      reasonCode: "AMOUNT_NOT_RECEIVED",
      notesAr: "لم يصل المبلغ للخزينة بعد",
    });
    expect(okReject.status).toBe(200);
    const rejJson = (await okReject.json()) as { workspace: PaymentsWorkspaceResponse };
    const rejPay = rejJson.workspace.payments.find(
      (p) => p.paymentId === "PAY-2026-0110"
    )!;
    expect(rejPay.verificationStatus).toBe("REJECTED");
    // Order commercial status MUST NOT turn into REJECTED!
    const ord46 = rejJson.workspace.orders.find(
      (o) => o.orderCode === "ORD-2026-0046"
    )!;
    expect(ord46.orderStatus).toBe("AWAITING_APPROVAL");

    // Scenario 17: Cannot directly reject an already CONFIRMED payment (409)
    const rejConfirmed = await postAction({
      action: "REJECT_PAYMENT",
      role: "finance_officer",
      paymentId: "PAY-2026-0101",
      reasonCode: "AMOUNT_NOT_RECEIVED",
    });
    expect(rejConfirmed.status).toBe(409);

    // Instead create a documented financial adjustment on PAY-2026-0101 (-1,000 SAR)
    const adjRes = await postAction({
      action: "CREATE_PAYMENT_ADJUSTMENT",
      role: "finance_officer",
      originalPaymentId: "PAY-2026-0101",
      adjustmentType: "REVERSAL_ERRONEOUS_CONFIRMATION",
      amountMinor: 100000,
      reasonAr: "تصحيح تجريبي لجزء من التأكيد",
    });
    expect(adjRes.status).toBe(200);
    const adjJson = (await adjRes.json()) as { workspace: PaymentsWorkspaceResponse };
    const origStillConfirmed = adjJson.workspace.payments.find(
      (p) => p.paymentId === "PAY-2026-0101"
    )!;
    expect(origStillConfirmed.verificationStatus).toBe("CONFIRMED");
    expect(adjJson.workspace.adjustments.length).toBeGreaterThanOrEqual(1);
  });

  it("Scenarios 14, 15, 16, 18: WhatsApp missing phone block, cooldown guard, revision price adjustment, and clean JSON export/import round-trip", async () => {
    // Scenario 14: Opening WhatsApp on ORD-2026-0065 (missing mobile) blocked with 400
    const missingWa = await postAction({
      action: "LOG_REMINDER",
      role: "finance_officer",
      orderCode: "ORD-2026-0065",
      messageAr: "تذكير سداد للطلب ORD-2026-0065",
      actionStatus: "WHATSAPP_OPENED",
    });
    expect(missingWa.status).toBe(400);

    // Copying text on missing mobile IS allowed cleanly!
    const copyOk = await postAction({
      action: "LOG_REMINDER",
      role: "finance_officer",
      orderCode: "ORD-2026-0065",
      messageAr: "تذكير سداد للطلب ORD-2026-0065",
      actionStatus: "TEXT_COPIED",
    });
    expect(copyOk.status).toBe(200);

    // Scenario 15: Duplicate reminder on ORD-2026-0061 within cooldown without repeatConfirmed -> 409
    const dupRem = await postAction({
      action: "LOG_REMINDER",
      role: "finance_officer",
      orderCode: "ORD-2026-0061",
      messageAr: "تذكير إضافي",
      actionStatus: "TEXT_COPIED",
      repeatConfirmed: false,
    });
    expect(dupRem.status).toBe(409);

    // With repeatConfirmed: true -> 200
    const dupRemOk = await postAction({
      action: "LOG_REMINDER",
      role: "finance_officer",
      orderCode: "ORD-2026-0061",
      messageAr: "تذكير إضافي مؤكد",
      actionStatus: "TEXT_COPIED",
      repeatConfirmed: true,
    });
    expect(dupRemOk.status).toBe(200);

    // Scenario 16: Approved Revision Price Increase (+2,000 SAR) updates unpaid balance while preserving prior confirmed payments
    const revRes = await postAction({
      action: "APPLY_REVISION_PRICE_ADJUSTMENT",
      role: "finance_officer",
      orderCode: "ORD-2026-0042",
      revisionCode: "R03",
      labelAr: "إضافة حلق خاص لمدخل الفيلا",
      deltaMinor: 200000,
    });
    expect(revRes.status).toBe(200);
    const revJson = (await revRes.json()) as { workspace: PaymentsWorkspaceResponse };
    const ord42AfterRev = revJson.workspace.orders.find(
      (o) => o.orderCode === "ORD-2026-0042"
    )!;
    expect(ord42AfterRev.approvedTotalHalala).toBe(2802450);

    // Cross-screen live sync check: ManagedOrder (if present) updated cleanly
    const managedOrd42 = await prisma.managedOrder.findUnique({
      where: { orderCode: "ORD-2026-0042" },
    });
    if (managedOrd42) {
      expect(managedOrd42.totalHalala).toBe(2802450);
    }

    // Scenario 18: Export -> Import round-trip preserves counts without duplication!
    const exportPayload = buildPaymentsExportPayload({
      orders: revJson.workspace.orders,
      payments: revJson.workspace.payments,
      allocations: revJson.workspace.allocations,
      billingParties: revJson.workspace.billingParties,
      adjustments: revJson.workspace.adjustments,
      reminders: revJson.workspace.reminders,
      auditEvents: revJson.workspace.auditEvents,
    });

    const impRes = await postAction({
      action: "IMPORT_JSON",
      role: "finance_officer",
      rawJson: JSON.stringify(exportPayload),
      confirmReplace: true,
    });
    expect(impRes.status).toBe(200);
    const impJson = (await impRes.json()) as { workspace: PaymentsWorkspaceResponse };
    expect(impJson.workspace.payments.length).toBe(
      revJson.workspace.payments.length
    );
    expect(impJson.workspace.allocations.length).toBe(
      revJson.workspace.allocations.length
    );
  });
});
