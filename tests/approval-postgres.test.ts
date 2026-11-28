import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/approval/route";
import { POST } from "@/app/api/approval/actions/route";
import { GET as GET_ORDER_360 } from "@/app/api/orders/[orderCode]/route";
import type {
  ApprovalOrderDto,
  ApprovalWorkspaceResponse,
} from "@/domain/approval/types";
import type { Order360ApiResponse } from "@/lib/db/order-detail-service";

function postAction(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/approval/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 07 Review & Approval — PostgreSQL API Integration", () => {
  beforeAll(async () => {
    await postAction({ action: "RESET_APPROVAL_DEMO", role: "factory_manager" });
  });

  afterAll(async () => {
    await postAction({ action: "RESET_APPROVAL_DEMO", role: "factory_manager" });
  });

  it("Scenario 1 & 2 & 7: blocks direct approval of SUBMITTED order, executes Coordinator review->forward, blocks technical error bypass, and executes correction request", async () => {
    // Manager CANNOT approve SUBMITTED ORD-2026-0055 directly (409)
    const premApprove = await postAction({
      action: "APPROVE_ORDER",
      role: "factory_manager",
      orderCode: "ORD-2026-0055",
    });
    expect(premApprove.status).toBe(409);

    // Coordinator starts review -> IN_REVIEW -> forwards -> AWAITING_APPROVAL
    const startRes = await postAction({
      action: "START_REVIEW",
      role: "coordinator",
      orderCode: "ORD-2026-0055",
    });
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as { affectedOrder: ApprovalOrderDto };
    expect(startJson.affectedOrder.status).toBe("IN_REVIEW");

    const fwdRes = await postAction({
      action: "FORWARD_TO_APPROVAL",
      role: "coordinator",
      orderCode: "ORD-2026-0055",
      coordinatorNoteForManagerAr: "مكتمل فنياً",
    });
    expect(fwdRes.status).toBe(200);
    const fwdJson = (await fwdRes.json()) as { affectedOrder: ApprovalOrderDto };
    expect(fwdJson.affectedOrder.status).toBe("AWAITING_APPROVAL");

    // Coordinator CANNOT approve final (403)
    const coordApprove = await postAction({
      action: "APPROVE_ORDER",
      role: "coordinator",
      orderCode: "ORD-2026-0055",
    });
    expect(coordApprove.status).toBe(403);

    // Scenario 7: ORD-2026-0056 has 1300mm + dark_walnut GLASS-S -> Coordinator cannot forward (409)
    const badFwd = await postAction({
      action: "FORWARD_TO_APPROVAL",
      role: "coordinator",
      orderCode: "ORD-2026-0056",
    });
    expect(badFwd.status).toBe(409);

    // Coordinator requests correction -> empty reason fails (400), detailed reason succeeds (200)
    const emptyCorr = await postAction({
      action: "REQUEST_CORRECTION",
      role: "coordinator",
      orderCode: "ORD-2026-0056",
      affectedLineIds: ["LN-01"],
      issueTypeAr: "تعارض مقاسات",
      reasonAr: "قصير",
    });
    expect(emptyCorr.status).toBe(400);

    const okCorr = await postAction({
      action: "REQUEST_CORRECTION",
      role: "coordinator",
      orderCode: "ORD-2026-0056",
      affectedLineIds: ["LN-01", "LN-02"],
      issueTypeAr: "تعارض مقاسات خارج النطاق المسموح",
      reasonAr: "عرض 1300 مم يتجاوز الحد ولون الجوز الداكن غير متوافق مع GLASS-S",
    });
    expect(okCorr.status).toBe(200);
    const corrJson = (await okCorr.json()) as { affectedOrder: ApprovalOrderDto };
    expect(corrJson.affectedOrder.status).toBe("CORRECTION_REQUIRED");
  });

  it("Scenario 4 (20-door ORD-2026-0051 with 18-pc shortage) & Scenario 3 (clean) & Scenario 8 (duplicate guard): allocates without touching physicalStock, generates unique non-repeating QR doors, and syncs to Screen 06", async () => {
    // 1. ORD-2026-0051 requires explicit shortageAcknowledged (400 without it)
    const noAck = await postAction({
      action: "APPROVE_ORDER",
      role: "factory_manager",
      orderCode: "ORD-2026-0051",
      withShortage: true,
      shortageAcknowledged: false,
    });
    expect(noAck.status).toBe(400);

    // 2. Approve ORD-2026-0051 WITH shortage acknowledgment -> 20 unique doors, allocates ONLY 90 architraves, physicalStock STAYS 150!
    const apr51 = await postAction({
      action: "APPROVE_ORDER",
      role: "factory_manager",
      orderCode: "ORD-2026-0051",
      withShortage: true,
      shortageAcknowledged: true,
      shortageHandlingNoteAr: "طلب شراء تكميلي لـ 18 بروازاً",
    });
    expect(apr51.status).toBe(200);
    const apr51Json = (await apr51.json()) as {
      workspace: ApprovalWorkspaceResponse;
      affectedOrder: ApprovalOrderDto;
    };

    expect(apr51Json.affectedOrder.status).toBe("APPROVED"); // NEVER auto IN_PRODUCTION!
    expect(apr51Json.affectedOrder.generatedDoors).toHaveLength(20);
    expect(apr51Json.affectedOrder.generatedDoors?.[0]?.doorId).toBe("DR-000801");
    expect(apr51Json.affectedOrder.generatedDoors?.[0]?.qrSvg).toContain("<svg");
    expect(apr51Json.affectedOrder.materialIssueOrder?.status).toBe(
      "NEEDS_MATERIAL_COMPLETION"
    );
    expect(apr51Json.affectedOrder.shortageRecords?.[0]?.shortageQty).toBe(18);

    // Verify physicalStock NEVER decremented (still 150) & reservedOtherOrders == 60 + 90 == 150 (0 negative!)
    const archStock = apr51Json.workspace.materialStocks.find(
      (m) => m.materialCode === "MAT-ARCH-WPC"
    )!;
    expect(archStock.physicalStock).toBe(150);
    expect(archStock.reservedOtherOrders).toBe(150);

    // Verify mirrored LIVE into Screen 06 (/api/orders/ORD-2026-0051)!
    const res360 = await GET_ORDER_360(
      new Request("http://localhost/api/orders/ORD-2026-0051?role=factory_manager"),
      { params: Promise.resolve({ orderCode: "ORD-2026-0051" }) }
    );
    expect(res360.status).toBe(200);
    const data360 = (await res360.json()) as Order360ApiResponse;
    expect(data360.order?.status).toBe("APPROVED");
    expect(data360.order?.doorUnits).toHaveLength(20);

    // 3. Scenario 8: Re-approving ORD-2026-0051 OR already-approved ORD-2026-0059 MUST fail with 409!
    const dup51 = await postAction({
      action: "APPROVE_ORDER",
      role: "factory_manager",
      orderCode: "ORD-2026-0051",
      withShortage: true,
      shortageAcknowledged: true,
    });
    expect(dup51.status).toBe(409);

    const dup59 = await postAction({
      action: "APPROVE_ORDER",
      role: "factory_manager",
      orderCode: "ORD-2026-0059",
    });
    expect(dup59.status).toBe(409);
  });

  it("Scenario 5 (Reject with mandatory reason) & GET /api/approval snapshot", async () => {
    const emptyRej = await postAction({
      action: "REJECT_ORDER",
      role: "factory_manager",
      orderCode: "ORD-2026-0058",
      reasonAr: "لا",
    });
    expect(emptyRej.status).toBe(400);

    const okRej = await postAction({
      action: "REJECT_ORDER",
      role: "factory_manager",
      orderCode: "ORD-2026-0058",
      reasonAr: "شروط التسليم خلال 48 ساعة بدون دفعة مقدمة غير متوافقة مع سياسة المصنع",
    });
    expect(okRej.status).toBe(200);
    const rejJson = (await okRej.json()) as { affectedOrder: ApprovalOrderDto };
    expect(rejJson.affectedOrder.status).toBe("REJECTED");
    expect(rejJson.affectedOrder.generatedDoors).toBeNull();
    expect(rejJson.affectedOrder.materialIssueOrder).toBeNull();

    const getRes = await GET(new Request("http://localhost/api/approval?role=factory_manager"));
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as ApprovalWorkspaceResponse;
    expect(getData.orders.length).toBeGreaterThanOrEqual(7);
  });
});
