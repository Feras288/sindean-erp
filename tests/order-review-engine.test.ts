import { describe, expect, it } from "vitest";
import {
  buildWhatsAppShareMessage,
  buildWhatsAppShareUrl,
  computeOrderReviewSpecsFingerprint,
  computeReviewFinancials,
  evaluateOrderReview,
  parseOrderReviewImportedJson,
  validateLocalReceiptFile,
} from "@/domain/order-review/engine";
import {
  buildReferenceDemoDraft,
  getOrderReviewScenario,
} from "@/domain/order-review/scenarios";

describe("SINDEAN Order Review Engine (Screen 04) — Validation, Halala Financials & Contracts", () => {
  it("evaluates canonical ORD-2026-0042 reference draft (12 doors in 3 lines) with exact 15% VAT and requires both declarations unchecked by default", () => {
    const draft = buildReferenceDemoDraft("distributor");
    const fp = computeOrderReviewSpecsFingerprint(draft);

    const evalUnchecked = evaluateOrderReview(draft, {
      reviewedDimensionsWithCustomer: false,
      reviewedColorsAndModels: false,
      acknowledgedActiveWarnings: false,
      specsFingerprint: fp,
    });

    expect(evalUnchecked.draftEval.totalLines).toBe(3);
    expect(evalUnchecked.draftEval.totalUnits).toBe(12);
    expect(evalUnchecked.blockingIssues).toHaveLength(0);
    expect(evalUnchecked.activeWarnings).toHaveLength(0);
    expect(evalUnchecked.canSubmit).toBe(false); // Declarations missing!
    expect(evalUnchecked.missingRequirements).toHaveLength(2);

    // Exact integer halala 15% VAT
    const expectedVat = Math.round(evalUnchecked.financials.subtotalHalala * 0.15);
    expect(evalUnchecked.financials.vatHalala).toBe(expectedVat);
    expect(evalUnchecked.financials.grandTotalHalala).toBe(
      evalUnchecked.financials.subtotalHalala + expectedVat
    );

    // Once both declarations checked -> ready to submit!
    const evalChecked = evaluateOrderReview(draft, {
      reviewedDimensionsWithCustomer: true,
      reviewedColorsAndModels: true,
      acknowledgedActiveWarnings: false,
      specsFingerprint: fp,
    });
    expect(evalChecked.canSubmit).toBe(true);

    // If specs change after declarations -> auto-invalidates!
    const modifiedDraft = {
      ...draft,
      lines: draft.lines.map((l, i) =>
        i === 0 ? { ...l, quantity: l.quantity + 1 } : l
      ),
    };
    const evalAfterMutation = evaluateOrderReview(modifiedDraft, {
      reviewedDimensionsWithCustomer: true,
      reviewedColorsAndModels: true,
      acknowledgedActiveWarnings: false,
      specsFingerprint: fp, // stale fingerprint!
    });
    expect(evalAfterMutation.canSubmit).toBe(false);
    expect(evalAfterMutation.declarationsValid).toBe(false);
  });

  it("keeps Confirmed Unpaid Balance unchanged for Cash-with-Rep & blocks deposits exceeding grand total or missing method", () => {
    const finCash = computeReviewFinancials(1000000, 150000, 1150000, {
      amountSar: 5000,
      method: "cash_with_rep",
      referenceCode: "",
      repName: "خالد العتيبي",
      handoverDate: "2026-11-22",
      notes: "",
      receipt: null,
      confirmedPaidHalala: 0,
    });

    expect(finCash.depositErrorAr).toBeNull();
    expect(finCash.recordedDepositHalala).toBe(500000);
    expect(finCash.arithmeticRemainingHalala).toBe(650000);
    // CRITICAL: Cash with rep NEVER reduces confirmed unpaid balance!
    expect(finCash.confirmedUnpaidBalanceHalala).toBe(1150000);
    expect(finCash.paymentStatus).toBe("AWAITING_RECEIPT_CONFIRMATION");

    // Deposit > grand total MUST error and never produce negative remaining!
    const finExcess = computeReviewFinancials(1000000, 150000, 1150000, {
      amountSar: 20000,
      method: "bank_transfer",
      referenceCode: "",
      repName: "",
      handoverDate: "",
      notes: "",
      receipt: null,
      confirmedPaidHalala: 0,
    });
    expect(finExcess.depositErrorAr).toContain("تتجاوز إجمالي الطلب");
    expect(finExcess.arithmeticRemainingHalala).toBe(0);

    // Deposit > 0 without payment method MUST error!
    const finNoMethod = computeReviewFinancials(1000000, 150000, 1150000, {
      amountSar: 2000,
      method: null,
      referenceCode: "",
      repName: "",
      handoverDate: "",
      notes: "",
      receipt: null,
      confirmedPaidHalala: 0,
    });
    expect(finNoMethod.depositErrorAr).toContain("طريقة الدفع");
  });

  it("blocks 1300mm single width, GLASS-S + dark_walnut conflict, and mismatched pricingSnapshot (needsRepricing)", () => {
    const widthErrDraft = getOrderReviewScenario("blocking_width_error").buildDraft("distributor");
    const widthEval = evaluateOrderReview(widthErrDraft, {
      reviewedDimensionsWithCustomer: true,
      reviewedColorsAndModels: true,
      acknowledgedActiveWarnings: true,
      specsFingerprint: computeOrderReviewSpecsFingerprint(widthErrDraft),
    });
    expect(widthEval.canSubmit).toBe(false);
    expect(widthEval.blockingIssues.some((b) => b.code === "WIDTH_ABOVE_MAX")).toBe(true);

    // GLASS-S + dark_walnut conflict
    const conflictDraft = buildReferenceDemoDraft("distributor");
    conflictDraft.lines[2] = {
      ...conflictDraft.lines[2]!,
      configuration: {
        ...conflictDraft.lines[2]!.configuration,
        model: "GLASS-S",
        color: "dark_walnut",
      },
    };
    const conflictEval = evaluateOrderReview(conflictDraft, {
      reviewedDimensionsWithCustomer: true,
      reviewedColorsAndModels: true,
      acknowledgedActiveWarnings: true,
      specsFingerprint: computeOrderReviewSpecsFingerprint(conflictDraft),
    });
    expect(conflictEval.canSubmit).toBe(false);
    expect(
      conflictEval.blockingIssues.some((b) => b.code === "MODEL_COLOR_INCOMPATIBLE")
    ).toBe(true);

    // Mismatched imported pricingSnapshot -> needsRepricing blocks submission!
    const repricingDraft = buildReferenceDemoDraft("distributor");
    repricingDraft.linePricingSnapshots = {
      "LN-01": { unitTotalHalala: 50000, lineTotalHalala: 250000 }, // does not match CPQ price!
    };
    const repricingEval = evaluateOrderReview(repricingDraft, {
      reviewedDimensionsWithCustomer: true,
      reviewedColorsAndModels: true,
      acknowledgedActiveWarnings: true,
      specsFingerprint: computeOrderReviewSpecsFingerprint(repricingDraft),
    });
    expect(repricingEval.needsRepricing).toBe(true);
    expect(repricingEval.canSubmit).toBe(false);
  });

  it("requires warning acknowledgment checkbox ONLY when non-blocking warnings are active", () => {
    const warnDraft = getOrderReviewScenario("non_blocking_warnings").buildDraft("distributor");
    const fp = computeOrderReviewSpecsFingerprint(warnDraft);

    const withoutWarnAck = evaluateOrderReview(warnDraft, {
      reviewedDimensionsWithCustomer: true,
      reviewedColorsAndModels: true,
      acknowledgedActiveWarnings: false,
      specsFingerprint: fp,
    });
    expect(withoutWarnAck.activeWarnings.length).toBeGreaterThan(0);
    expect(withoutWarnAck.canSubmit).toBe(false);

    const withWarnAck = evaluateOrderReview(warnDraft, {
      reviewedDimensionsWithCustomer: true,
      reviewedColorsAndModels: true,
      acknowledgedActiveWarnings: true,
      specsFingerprint: fp,
    });
    expect(withWarnAck.canSubmit).toBe(true);
  });

  it("validates imported JSON safely, validates receipt file types/size, and builds privacy-safe WhatsApp share links", () => {
    expect(parseOrderReviewImportedJson("{bad json").ok).toBe(false);
    expect(
      parseOrderReviewImportedJson(
        JSON.stringify({ schemaVersion: "9.9.9", lines: [] })
      ).ok
    ).toBe(false);

    const refDraft = buildReferenceDemoDraft("distributor");
    const parsed = parseOrderReviewImportedJson(JSON.stringify(refDraft));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.draft.lines).toHaveLength(3);
      expect(parsed.draft.isReferenceScenario).toBe(false); // Imported drafts are NOT the built-in reference demo
    }

    expect(
      validateLocalReceiptFile({ name: "receipt.pdf", type: "application/pdf", size: 500_000 }).ok
    ).toBe(true);
    expect(
      validateLocalReceiptFile({ name: "script.exe", type: "application/octet-stream", size: 100 }).ok
    ).toBe(false);
    expect(
      validateLocalReceiptFile({ name: "huge.png", type: "image/png", size: 9_000_000 }).ok
    ).toBe(false);

    const msg = buildWhatsAppShareMessage("ORD-2026-0042");
    expect(msg).toContain("ORD-2026-0042");
    expect(msg).toContain("مرسل للمراجعة");
    expect(msg).not.toMatch(/ر\.س|SAR|05\d{8}|file:\/\//);
    expect(buildWhatsAppShareUrl("ORD-2026-0042")).toContain("https://wa.me/?text=");
  });
});
