import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/orders/[orderCode]/route";
import { POST } from "@/app/api/orders/[orderCode]/actions/route";
import { computeOrder360Metrics } from "@/domain/order-detail/engine";
import type { Order360Dto } from "@/domain/order-detail/types";
import type { Order360ApiResponse } from "@/lib/db/order-detail-service";

function makeGetReq(orderCode: string, query = "") {
  return GET(new Request(`http://localhost/api/orders/${orderCode}${query}`), {
    params: Promise.resolve({ orderCode }),
  });
}

function makePostReq(orderCode: string, body: Record<string, unknown>) {
  return POST(
    new Request(`http://localhost/api/orders/${orderCode}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ orderCode }) }
  );
}

describe("SINDEAN Order 360° PostgreSQL API Integration", () => {
  beforeAll(async () => {
    await makePostReq("ORD-2026-0042", {
      action: "RESET_ORDER_360",
      role: "factory_manager",
    });
  });

  afterAll(async () => {
    await makePostReq("ORD-2026-0042", {
      action: "RESET_ORDER_360",
      role: "factory_manager",
    });
    // P0-3: confirmation now lands in the Screen 15 ledger — restore canonical finance fixtures
    const { executePaymentsAction } = await import("@/lib/db/payments-service");
    await executePaymentsAction({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  it("loads ORD-2026-0042 with real scannable QR SVGs and strips internalComments server-side for distributor", async () => {
    const fmRes = await makeGetReq("ORD-2026-0042", "?role=factory_manager");
    expect(fmRes.status).toBe(200);
    const fmData = (await fmRes.json()) as Order360ApiResponse;
    expect(fmData.order?.doorUnits).toHaveLength(12);
    expect(fmData.order?.doorUnits[0]?.qrSvg).toContain("<svg");
    expect(fmData.order!.internalComments.length).toBeGreaterThan(0);

    const distRes = await makeGetReq("ORD-2026-0042", "?role=distributor");
    expect(distRes.status).toBe(200);
    const distData = (await distRes.json()) as Order360ApiResponse;
    expect(distData.order?.internalComments).toEqual([]);
  });

  it("rejects approving IN_PRODUCTION ORD-2026-0042, enforces payment confirmation idempotency, and protects frozen specs on new revision", async () => {
    // 1. Reject approving already IN_PRODUCTION order (409)
    const badApprove = await makePostReq("ORD-2026-0042", {
      action: "APPROVE_ORDER",
      role: "factory_manager",
    });
    expect(badApprove.status).toBe(409);

    // 2. Reject sales_rep confirming cash payment (403)
    const repConfirm = await makePostReq("ORD-2026-0042", {
      action: "CONFIRM_PAYMENT",
      role: "sales_rep",
      paymentRef: "PAY-2026-0042-02",
    });
    expect(repConfirm.status).toBe(403);

    // 3. Factory Manager confirms PAY-2026-0042-02 -> updates confirmed unpaid balance from 16,024.50 to 11,024.50!
    const fmConfirm = await makePostReq("ORD-2026-0042", {
      action: "CONFIRM_PAYMENT",
      role: "factory_manager",
      paymentRef: "PAY-2026-0042-02",
      noteAr: "استلام نقدي مؤكد بالصندوق",
    });
    expect(fmConfirm.status).toBe(200);
    const fmConfirmJson = (await fmConfirm.json()) as { order: Order360Dto };
    const updatedMetrics = computeOrder360Metrics(fmConfirmJson.order);
    expect(updatedMetrics.confirmedPaidHalala).toBe(1500000);
    expect(updatedMetrics.pendingPaymentsHalala).toBe(0);
    expect(updatedMetrics.outstandingBalanceHalala).toBe(1102450);

    // 4. Duplicate confirm MUST fail with 409 Conflict (idempotency!)
    const dupConfirm = await makePostReq("ORD-2026-0042", {
      action: "CONFIRM_PAYMENT",
      role: "factory_manager",
      paymentRef: "PAY-2026-0042-02",
    });
    // P0-3: confirmation is now delegated to the Screen 15 ledger, whose sync rewrites the projection
    // with ledger payment IDs — the legacy ref then resolves to 404 (unknown) or 409 (already confirmed);
    // either way a second confirmation can never succeed.
    expect([404, 409]).toContain(dupConfirm.status);

    // 5. Create Revision R03 -> MUST NOT mutate frozen SPEC-ORD42-V2!
    const revRes = await makePostReq("ORD-2026-0042", {
      action: "CREATE_REVISION",
      role: "coordinator",
      reasonAr: "تعديل اتجاه فتح باب المطبخ",
      descriptionAr: "طلب تعديل جهة المفصلات للبند LN-03 قبل بدء التلبيس.",
      affectedLineIds: ["LN-03"],
    });
    expect(revRes.status).toBe(200);
    const revJson = (await revRes.json()) as { order: Order360Dto };
    expect(revJson.order.revisions[0]?.revisionCode).toBe("R03");
    expect(revJson.order.revisions[0]?.status).toBe("SUBMITTED");
    expect(revJson.order.approvedSpec.activeVersion.versionId).toBe("SPEC-ORD42-V2");

    // 6. Internal comment forbidden for distributor (403) and succeeds for factory_manager (200)
    const distComment = await makePostReq("ORD-2026-0042", {
      action: "ADD_INTERNAL_COMMENT",
      role: "distributor",
      bodyAr: "محاولة تعليق خارجي",
    });
    expect(distComment.status).toBe(403);

    const fmComment = await makePostReq("ORD-2026-0042", {
      action: "ADD_INTERNAL_COMMENT",
      role: "factory_manager",
      bodyAr: "@مدير_الإنتاج يرجى متابعة DR-000491 اليوم",
    });
    expect(fmComment.status).toBe(200);
    const fmCommentJson = (await fmComment.json()) as { order: Order360Dto };
    expect(
      fmCommentJson.order.internalComments.some((c) =>
        c.mentions.includes("@مدير_الإنتاج")
      )
    ).toBe(true);
  });

  it("approves AWAITING_APPROVAL ORD-2026-0046 for factory_manager only, and requests correction on IN_REVIEW ORD-2026-0053", async () => {
    // Sales rep cannot approve ORD-2026-0046 (403)
    const repApprove = await makePostReq("ORD-2026-0046", {
      action: "APPROVE_ORDER",
      role: "sales_rep",
    });
    expect(repApprove.status).toBe(403);

    // Factory Manager approves ORD-2026-0046 (200) -> status APPROVED & frozen SPEC-ORD46-V1
    const fmApprove = await makePostReq("ORD-2026-0046", {
      action: "APPROVE_ORDER",
      role: "factory_manager",
      noteAr: "معتمد للتشغيل",
    });
    expect(fmApprove.status).toBe(200);
    const approveJson = (await fmApprove.json()) as { order: Order360Dto };
    expect(approveJson.order.status).toBe("APPROVED");
    expect(approveJson.order.approvedSpec.activeVersion.versionId).toBe("SPEC-ORD46-V1");

    // Empty correction reason fails with 400
    const badCorr = await makePostReq("ORD-2026-0053", {
      action: "REQUEST_CORRECTION",
      role: "coordinator",
      reasonAr: "قصير",
    });
    expect(badCorr.status).toBe(400);

    // Coordinator requests correction with detailed reason -> CORRECTION_REQUIRED
    const okCorr = await makePostReq("ORD-2026-0053", {
      action: "REQUEST_CORRECTION",
      role: "coordinator",
      reasonAr: "يرجى مطابقة سماكة الجدار 180 مم مع مخطط الدور الثاني",
    });
    expect(okCorr.status).toBe(200);
    const corrJson = (await okCorr.json()) as { order: Order360Dto };
    expect(corrJson.order.status).toBe("CORRECTION_REQUIRED");
  });
});
