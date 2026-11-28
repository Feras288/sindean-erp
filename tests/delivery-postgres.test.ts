import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/delivery/route";
import { POST } from "@/app/api/delivery/actions/route";
import { POST as POST_PAYMENT } from "@/app/api/payments/actions/route";
import type { DeliveryWorkspaceResponse } from "@/domain/delivery/types";
import { prisma } from "@/lib/db/prisma";

function postDelivery(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/delivery/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

function postPayment(body: Record<string, unknown>) {
  return POST_PAYMENT(
    new Request("http://localhost/api/payments/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 16 Delivery — PostgreSQL Integration, Dual-Gate & Live Cross-Screen Sync", () => {
  beforeAll(async () => {
    await postPayment({ action: "RESET_DEMO_DATA", role: "finance_officer" });
    await postDelivery({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  afterAll(async () => {
    await postPayment({ action: "RESET_DEMO_DATA", role: "finance_officer" });
    await postDelivery({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  it("enforces server-side RBAC: restricts external roles, scopes driver to assigned shipments, and blocks unauthorized mutations with 403", async () => {
    const extRes = await GET(new Request("http://localhost/api/delivery?role=customer"));
    expect(extRes.status).toBe(200);
    const extWs = (await extRes.json()) as DeliveryWorkspaceResponse;
    expect(extWs.restrictedExternalRole).toBe(true);
    expect(extWs.permits).toHaveLength(0);

    const drvRes = await GET(new Request("http://localhost/api/delivery?role=driver"));
    expect(drvRes.status).toBe(200);
    const drvWs = (await drvRes.json()) as DeliveryWorkspaceResponse;
    expect(drvWs.scopedDriverId).toBe("DRV-01");
    expect(drvWs.permits.every((p) => p.driverId === "DRV-01")).toBe(true);

    // Warehouse officer CANNOT issue delivery permits (403)
    const whIssue = await postDelivery({
      action: "ISSUE_DELIVERY_PERMIT",
      role: "warehouse_officer",
      orderCode: "ORD-2026-0063",
      siteAddress: "الرياض",
      recipientContactName: "مستلم",
    });
    expect(whIssue.status).toBe(403);

    // Finance officer CANNOT dispatch trucks (403)
    const finDispatch = await postDelivery({
      action: "DISPATCH_SHIPMENT",
      role: "finance_officer",
      permitCode: "DP-2026-0041",
      driverId: "DRV-01",
    });
    expect(finDispatch.status).toBe(403);
  });

  it("enforces live Dual-Gate against Screen 15 (/payments): blocks ORD-2026-0042 & ORD-2026-0058, then unlocks ORD-2026-0058 live once confirmed in Screen 15", async () => {
    // Canonical ORD-2026-0042 MUST be blocked (7/12 doors + 16,024.50 unpaid)
    const ord42Blocked = await postDelivery({
      action: "ISSUE_DELIVERY_PERMIT",
      role: "delivery_coordinator",
      orderCode: "ORD-2026-0042",
      siteAddress: "الرياض",
      recipientContactName: "مؤسسة الريان",
    });
    expect(ord42Blocked.status).toBe(409);

    // ORD-2026-0058 is 100% ready (8/8) but owes 3,000 SAR -> BLOCKED (409)
    const ord58Blocked = await postDelivery({
      action: "ISSUE_DELIVERY_PERMIT",
      role: "delivery_coordinator",
      orderCode: "ORD-2026-0058",
      siteAddress: "الرياض — حي الياسمين",
      recipientContactName: "شركة الأفق",
    });
    expect(ord58Blocked.status).toBe(409);

    // Record & confirm the final 3,000 SAR in Screen 15 (/payments)!
    const recPay = await postPayment({
      action: "RECORD_PAYMENT",
      role: "finance_officer",
      orderCode: "ORD-2026-0058",
      amountMinor: 300000,
      method: "BANK_TRANSFER",
      reference: "LIVE-SYNC-DELIVERY-0058",
    });
    expect(recPay.status).toBe(200);
    const recJson = (await recPay.json()) as { meta: { paymentId: string } };

    // Still pending -> MUST STILL BE BLOCKED!
    const stillBlocked = await postDelivery({
      action: "ISSUE_DELIVERY_PERMIT",
      role: "delivery_coordinator",
      orderCode: "ORD-2026-0058",
      siteAddress: "الرياض — حي الياسمين",
      recipientContactName: "شركة الأفق",
    });
    expect(stillBlocked.status).toBe(409);

    // Confirm payment in Screen 15 -> balance hits 0 SAR!
    const confPay = await postPayment({
      action: "CONFIRM_PAYMENT",
      role: "finance_officer",
      paymentId: recJson.meta.paymentId,
      verificationAcknowledged: true,
    });
    expect(confPay.status).toBe(200);

    // NOW Screen 16 live reads unpaidBalance === 0 and issues the Delivery Permit!
    const ord58Issued = await postDelivery({
      action: "ISSUE_DELIVERY_PERMIT",
      role: "delivery_coordinator",
      idempotencyKey: "TEST-ISSUE-0058",
      orderCode: "ORD-2026-0058",
      siteAddress: "الرياض — حي الياسمين",
      recipientContactName: "م. فهد الأفق",
    });
    expect(ord58Issued.status).toBe(200);
    const issuedJson = (await ord58Issued.json()) as {
      meta: { permitCode: string };
    };
    expect(issuedJson.meta.permitCode).toMatch(/^DP-2026-/);
  });

  it("enforces 100% QR door loading manifest before truck dispatch on DP-2026-0041 (ORD-2026-0068)", async () => {
    // Only 2/4 doors scanned -> dispatch MUST be blocked (409)
    const prematureDispatch = await postDelivery({
      action: "DISPATCH_SHIPMENT",
      role: "delivery_coordinator",
      permitCode: "DP-2026-0041",
      driverId: "DRV-01",
    });
    expect(prematureDispatch.status).toBe(409);

    // Scanning wrong door code MUST fail (400)
    const wrongDoor = await postDelivery({
      action: "SCAN_DOOR_FOR_LOADING",
      role: "warehouse_officer",
      permitCode: "DP-2026-0041",
      doorCode: "DR-000481",
    });
    expect(wrongDoor.status).toBe(400);

    // Scan remaining 2 doors (supports raw QR prefix SINDEAN:DOOR:...)
    const scan3 = await postDelivery({
      action: "SCAN_DOOR_FOR_LOADING",
      role: "warehouse_officer",
      permitCode: "DP-2026-0041",
      doorCode: "SINDEAN:DOOR:DR-000683",
    });
    expect(scan3.status).toBe(200);

    const scan4 = await postDelivery({
      action: "SCAN_DOOR_FOR_LOADING",
      role: "warehouse_officer",
      permitCode: "DP-2026-0041",
      doorCode: "DR-000684",
    });
    expect(scan4.status).toBe(200);

    // Now 4/4 loaded -> Dispatch succeeds!
    const okDispatch = await postDelivery({
      action: "DISPATCH_SHIPMENT",
      role: "delivery_coordinator",
      permitCode: "DP-2026-0041",
      driverId: "DRV-02",
      etaHours: 3,
    });
    expect(okDispatch.status).toBe(200);
  });

  it("handles field exception -> resolve -> Field Handover and flips ProductionBoardDoor.delivered = true on DP-2026-0040 (ORD-2026-0069)", async () => {
    // 1. Driver reports field exception
    const repEx = await postDelivery({
      action: "REPORT_DELIVERY_EXCEPTION",
      role: "driver",
      permitCode: "DP-2026-0040",
      reasonCode: "SITE_NOT_READY",
      notesAr: "بوابة الفيلا مغلقة مؤقتاً لمدة 20 دقيقة",
    });
    expect(repEx.status).toBe(200);

    // 2. Coordinator resolves exception back to DISPATCHED
    const resEx = await postDelivery({
      action: "RESOLVE_DELIVERY_EXCEPTION",
      role: "delivery_coordinator",
      permitCode: "DP-2026-0040",
      targetStatus: "DISPATCHED",
      resolutionNoteAr: "تم فتح البوابة وحضور المالك",
    });
    expect(resEx.status).toBe(200);

    // 3. Driver completes Field Handover with digital signature
    const handover = await postDelivery({
      action: "COMPLETE_FIELD_HANDOVER",
      role: "driver",
      permitCode: "DP-2026-0040",
      handoverRecipientName: "د. ناصر العبدالكريم",
      handoverRecipientMobile: "+966553318870",
      handoverSignatureName: "د. ناصر العبدالكريم",
      handoverConditionOk: true,
      handoverNotesAr: "تم التسليم بحالة ممتازة",
    });
    expect(handover.status).toBe(200);

    // 4. VERIFY LIVE CROSS-SCREEN SYNC: All 4 ProductionBoardDoor rows for ORD-2026-0069 now have delivered = true!
    const boardDoors = await prisma.productionBoardDoor.findMany({
      where: { orderCode: "ORD-2026-0069" },
    });
    expect(boardDoors).toHaveLength(4);
    expect(boardDoors.every((d) => d.delivered === true)).toBe(true);

    // 5. Double handover attempt blocked (409)
    const dupHandover = await postDelivery({
      action: "COMPLETE_FIELD_HANDOVER",
      role: "driver",
      permitCode: "DP-2026-0040",
      handoverRecipientName: "د. ناصر",
      handoverRecipientMobile: "+966553318870",
      handoverSignatureName: "د. ناصر",
      handoverConditionOk: true,
    });
    expect(dupHandover.status).toBe(409);
  });
});
