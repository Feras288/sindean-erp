import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OrderReviewClient } from "@/components/order-review/OrderReviewClient";
import { buildReferenceDemoDraft } from "@/domain/order-review/scenarios";
import type {
  OrderReviewBootstrapPayload,
  SubmittedOrderContract,
} from "@/domain/order-review/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/order-review",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const MOCK_BOOTSTRAP: OrderReviewBootstrapPayload = {
  initialDraft: buildReferenceDemoDraft("distributor"),
  alreadySubmittedOrder: null,
  recentDrafts: [],
  recentSubmissions: [],
  publicTrackingBaseUrl: null,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SINDEAN Order Review & Submission UI (/order-review)", () => {
  it("renders ORD-2026-0042 (3 lines / 12 doors), expands full door specs, and unlocks Submit only after both declarations", async () => {
    const user = userEvent.setup();
    render(
      <OrderReviewClient
        bootstrap={MOCK_BOOTSTRAP}
        initialRole="distributor"
        initialDemoMode={true}
      />
    );

    expect(screen.getByTestId("review-line-LN-01")).toBeInTheDocument();
    expect(screen.getByTestId("review-line-LN-02")).toBeInTheDocument();
    expect(screen.getByTestId("review-line-LN-03")).toBeInTheDocument();
    expect(screen.getByTestId("visual-order-items-section")).toHaveTextContent("12");

    // Expand specs drawer on LN-01
    await user.click(screen.getByTestId("expand-specs-LN-01"));
    expect(screen.getByTestId("specs-drawer-LN-01")).toHaveTextContent(
      "مقاس الدرفة الصافي المشتق"
    );

    // Submit button MUST start disabled (both declarations unchecked!)
    const submitBtn = screen.getByTestId("submit-for-review-btn");
    expect(submitBtn).toBeDisabled();
    expect(screen.getByTestId("order-readiness-box")).toHaveTextContent("يتبقى 2 متطلبات");

    await user.click(screen.getByTestId("decl-dimensions-checkbox"));
    expect(submitBtn).toBeDisabled();

    await user.click(screen.getByTestId("decl-colors-checkbox"));
    expect(submitBtn).not.toBeDisabled();
    expect(screen.getByTestId("order-readiness-box")).toHaveTextContent("جاهز للإرسال");
  });

  it("tests Scenario 2 (1300mm blocking), Scenario 4 (Cash with Rep notice & unreduced confirmed balance), and Scenario 5 (missing attachments)", async () => {
    const user = userEvent.setup();
    render(
      <OrderReviewClient
        bootstrap={MOCK_BOOTSTRAP}
        initialRole="distributor"
        initialDemoMode={true}
      />
    );

    // Scenario 2: 1300mm blocking error -> Submit stays disabled even with declarations!
    await user.click(screen.getByTestId("scenario-btn-blocking_width_error"));
    await user.click(screen.getByTestId("decl-dimensions-checkbox"));
    await user.click(screen.getByTestId("decl-colors-checkbox"));
    expect(screen.getByTestId("submit-for-review-btn")).toBeDisabled();
    expect(screen.getByTestId("warnings-errors-panel")).toHaveTextContent("1300 مم");

    // Scenario 4: Cash with Rep -> exact mandatory notice & confirmed unpaid == grand total!
    await user.click(screen.getByTestId("scenario-btn-cash_with_rep"));
    expect(screen.getByTestId("payment-method-notice")).toHaveTextContent(
      "المبلغ المسجل نقداً مع المندوب لا يُحتسب ضمن المبالغ المستلمة حتى يؤكد مدير المصنع أو الجهة المخولة استلامه."
    );
    expect(screen.getByTestId("fin-confirmed-unpaid").textContent).toBe(
      screen.getByTestId("fin-grand-total").textContent
    );

    // Scenario 5: Missing local attachments -> honest missing state & Reattach button!
    await user.click(screen.getByTestId("scenario-btn-missing_attachments"));
    expect(screen.getByTestId("attachments-review-section")).toHaveTextContent(
      "المعاينة غير متاحة حتى يُعاد اختيار الملف"
    );
    expect(screen.getByTestId("reattach-btn-att-json-01")).toBeInTheDocument();
  });

  it("handles Confirmation Modal cancel cleanly, then submits successfully to SubmissionSuccessView with WhatsApp & honest tracking notice", async () => {
    const user = userEvent.setup();
    const mockSubmitted: SubmittedOrderContract = {
      schemaVersion: "1.0.0",
      orderId: "ORD-2026-0042",
      draftId: "DFT-REF-0042",
      submittedAt: "2026-11-22T17:00:00Z",
      submittedAtRiyadhAr: "22 نوفمبر 2026، 08:00 م",
      status: "submitted",
      isReferenceDemo: true,
      customer: MOCK_BOOTSTRAP.initialDraft.customer!,
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "خالد العتيبي",
      lines: MOCK_BOOTSTRAP.initialDraft.lines.map((l) => ({
        ...l,
        pricingSnapshot: { unitTotalHalala: 100000, lineTotalHalala: 100000 * l.quantity },
      })),
      pricingSummary: {
        currency: "SAR",
        vatRate: 0.15,
        subtotalHalala: 1200000,
        vatHalala: 180000,
        grandTotalHalala: 1380000,
        recordedDepositHalala: 0,
        arithmeticRemainingHalala: 1380000,
        confirmedPaidHalala: 0,
        confirmedUnpaidBalanceHalala: 1380000,
        isEstimated: true,
      },
      advancePayment: {
        amountHalala: 0,
        method: "none",
        referenceCode: null,
        repName: null,
        handoverDate: null,
        notes: null,
        verificationStatus: "NO_DEPOSIT",
        verificationStatusLabelAr: "لا توجد دفعة مقدمة مسجلة",
        receiptMetadata: null,
      },
      attachmentsMetadata: [],
      declarations: {
        reviewedDimensionsWithCustomer: true,
        reviewedColorsAndModels: true,
        acknowledgedActiveWarnings: true,
        declaredAt: "2026-11-22T17:00:00Z",
      },
      acknowledgedWarnings: [],
      notes: "",
      activityLog: [],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          submittedOrder: mockSubmitted,
          messageAr: "تم إرسال الطلب ORD-2026-0042 بنجاح.",
        }),
      })
    );
    window.scrollTo = vi.fn();

    render(
      <OrderReviewClient
        bootstrap={MOCK_BOOTSTRAP}
        initialRole="distributor"
        initialDemoMode={false}
      />
    );

    await user.click(screen.getByTestId("decl-dimensions-checkbox"));
    await user.click(screen.getByTestId("decl-colors-checkbox"));
    await user.click(screen.getByTestId("submit-for-review-btn"));

    // Confirmation modal opens; Cancel leaves status unchanged!
    const modal = screen.getByTestId("confirm-submission-modal");
    expect(modal).toHaveTextContent("تأكيد إرسال الطلب");
    await user.click(within(modal).getByTestId("cancel-confirm-modal-btn"));
    expect(screen.queryByTestId("confirm-submission-modal")).not.toBeInTheDocument();
    expect(screen.queryByTestId("submission-success-view")).not.toBeInTheDocument();

    // Open again and Confirm -> transitions to SubmissionSuccessView!
    await user.click(screen.getByTestId("submit-for-review-btn"));
    await user.click(screen.getByTestId("confirm-send-order-btn"));

    const success = await screen.findByTestId("submission-success-view");
    expect(success).toHaveTextContent("تم إرسال طلبك للمراجعة بنجاح");
    expect(screen.getByTestId("submitted-order-id")).toHaveTextContent("ORD-2026-0042");
    expect(screen.getByTestId("whatsapp-share-link")).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/?text=")
    );
    expect(screen.getByTestId("public-tracking-disabled-notice")).toHaveTextContent(
      "رابط التتبع العام غير مفعّل في النموذج التجريبي"
    );
  });
});
