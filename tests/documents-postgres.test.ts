import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/documents/route";
import { POST } from "@/app/api/documents/actions/route";
import { DELIVERY_PERMIT_BLOCKED_MESSAGE_AR } from "@/domain/documents/config";
import type { DocumentWorkspaceResponse } from "@/domain/documents/types";

function postAction(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/documents/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 09 Documents & Print Center — PostgreSQL API Integration", () => {
  beforeAll(async () => {
    await postAction({ action: "RESET_DOCUMENTS_DEMO", role: "factory_manager" });
  });

  afterAll(async () => {
    await postAction({ action: "RESET_DOCUMENTS_DEMO", role: "factory_manager" });
  });

  it("Scenario 1, 2, 7, 8: serves ORD-2026-0042 with real scannable QR SVGs on order & all 12 doors, R00/R01/R02 snapshots, and blocked Delivery Permit", async () => {
    const res = await GET(
      new Request("http://localhost/api/documents?orderId=ORD-2026-0042&role=factory_manager")
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as DocumentWorkspaceResponse;

    expect(data.activeOrder.orderCode).toBe("ORD-2026-0042");
    expect(data.activeOrder.orderQrPayload).toBe("SINDEAN:ORDER:ORD-2026-0042");
    expect(data.activeOrder.orderQrSvg).toContain("<svg");
    expect(data.activeOrder.orderQrSvg).not.toContain("file://");

    // 3 snapshots (R02 current, R01 historical, R00 historical baseline)
    expect(data.activeOrder.snapshots.map((s) => s.revisionCode)).toEqual([
      "R02",
      "R01",
      "R00",
    ]);
    const currentSnap = data.activeOrder.snapshots[0]!;
    expect(currentSnap.isCurrent).toBe(true);
    expect(currentSnap.doors).toHaveLength(12);
    // Every single door has a unique QR payload & real SVG
    const uniquePayloads = new Set(currentSnap.doors.map((d) => d.qrPayload));
    expect(uniquePayloads.size).toBe(12);
    for (const door of currentSnap.doors) {
      expect(door.qrPayload).toBe(`SINDEAN:DOOR:${door.doorId}`);
      expect(door.qrSvg).toContain("<svg");
    }

    // Account statement totals match Screen 06 exactly (pending 5,000 SAR NOT deducted)
    expect(data.activeOrder.accountStatement.grandTotalHalala).toBe(2602450);
    expect(data.activeOrder.accountStatement.confirmedPaidHalala).toBe(1000000);
    expect(data.activeOrder.accountStatement.pendingPaidHalala).toBe(500000);
    expect(data.activeOrder.accountStatement.unpaidBalanceHalala).toBe(1602450);

    // Delivery Permit strictly blocked on 7/12 ready + unpaid balance > 0
    expect(data.activeOrder.deliveryPermit.eligible).toBe(false);
    expect(data.activeOrder.deliveryPermit.readyDoorCount).toBe(7);
    expect(data.activeOrder.deliveryPermit.notReadyCount).toBe(5);
    expect(data.activeOrder.deliveryPermit.requiredBannerAr).toBe(
      DELIVERY_PERMIT_BLOCKED_MESSAGE_AR
    );
  });

  it("Scenario 5: serves 20-door ORD-2026-0051 with 20 unique QR labels and exact 20/80/108(18 short)/126m BOM", async () => {
    const res = await GET(
      new Request("http://localhost/api/documents?orderId=ORD-2026-0051&role=factory_manager")
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as DocumentWorkspaceResponse;

    const snap = data.activeOrder.snapshots[0]!;
    expect(snap.doors).toHaveLength(20);
    expect(snap.doors[0]?.doorId).toBe("DR-000801");
    expect(snap.doors[19]?.doorId).toBe("DR-000820");
    expect(snap.doors[19]?.qrSvg).toContain("<svg");

    const byCode = new Map(snap.materialIssue.items.map((i) => [i.materialCode, i]));
    expect(byCode.get("MAT-LOCK-STD")?.totalRequired).toBe(20);
    expect(byCode.get("MAT-HINGE-HD")?.totalRequired).toBe(80);
    expect(byCode.get("MAT-ARCH-WPC")?.totalRequired).toBe(108);
    expect(byCode.get("MAT-ARCH-WPC")?.shortageQty).toBe(18);
    expect(byCode.get("MAT-RUBBER-SEAL")?.totalRequired).toBe(126);
  });

  it("Non-default Delivery Eligibility Scenario: ORD-2026-0060 dynamically unlocks when 6/6 ready + QC passed + 0 unpaid", async () => {
    const res = await GET(
      new Request("http://localhost/api/documents?orderId=ORD-2026-0060&role=factory_manager")
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as DocumentWorkspaceResponse;

    expect(data.activeOrder.deliveryPermit.eligible).toBe(true);
    expect(data.activeOrder.deliveryPermit.readyDoorCount).toBe(6);
    expect(data.activeOrder.deliveryPermit.unpaidBalanceHalala).toBe(0);
  });

  it("Server-side RBAC: redacts financial account statement for warehouse_manager and production_manager", async () => {
    const res = await GET(
      new Request("http://localhost/api/documents?orderId=ORD-2026-0042&role=warehouse_manager")
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as DocumentWorkspaceResponse;

    expect(data.activeOrder.accountStatement.redactedForRole).toBe(true);
    expect(data.activeOrder.accountStatement.lines).toHaveLength(0);
    expect(data.activeOrder.accountStatement.confirmedPayments).toHaveLength(0);
    expect(data.activeOrder.accountStatement.grandTotalHalala).toBe(0);
  });

  it("Honest Print Log & Scenario 9 JSON Import persist cleanly in PostgreSQL without fabricating missing data", async () => {
    const logRes = await postAction({
      action: "LOG_PRINT_OPEN",
      role: "production_manager",
      orderCode: "ORD-2026-0042",
      documentType: "qr_labels",
      documentRef: "QR-ORD-2026-0042",
      specVersion: "SPEC-V2",
      labelSizeMm: "70×40 مم",
      printMode: "thermal_roll",
      selectedDoorCount: 3,
      copiesPerLabel: 1,
    });
    expect(logRes.status).toBe(200);
    const logJson = (await logRes.json()) as {
      ok: boolean;
      workspace: DocumentWorkspaceResponse;
    };
    expect(logJson.ok).toBe(true);
    expect(logJson.workspace.printLogs[0]?.eventKind).toBe("PRINT_DIALOG_OPENED");
    expect(logJson.workspace.printLogs[0]?.eventLabelAr).toContain("فتح معاينة / نافذة الطباعة");

    const importRes = await postAction({
      action: "IMPORT_ORDER_JSON",
      role: "coordinator",
      rawJson: JSON.stringify({
        orderCode: "ORD-2026-0099",
        status: "DRAFT",
        customer: { name: "اختبار نقص البيانات" },
        lines: [{ lineId: "LN-01", quantity: 2, configuration: { model: "FLAT" } }],
      }),
      sourceLabel: "scenario-9-test.json",
    });
    expect(importRes.status).toBe(200);
    const importJson = (await importRes.json()) as {
      ok: boolean;
      warningsAr: string[];
      workspace: DocumentWorkspaceResponse;
    };
    expect(importJson.ok).toBe(true);
    expect(importJson.warningsAr.length).toBeGreaterThanOrEqual(3);
    expect(importJson.workspace.activeOrder.orderCode).toBe("ORD-2026-0099");
    expect(importJson.workspace.activeOrder.completeness.hasDoorIds).toBe(false);
    expect(importJson.workspace.activeOrder.completeness.hasApprovedSpecs).toBe(false);
  });

  it("Dynamic Cross-Screen Deep-Link Resolution: resolves live ORD-2026-0052 (from Screen 08) directly in /api/documents with real QR SVGs", async () => {
    const res = await GET(
      new Request("http://localhost/api/documents?orderId=ORD-2026-0052&role=factory_manager")
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as DocumentWorkspaceResponse;

    expect(data.activeOrder.orderCode).toBe("ORD-2026-0052");
    expect(data.activeOrder.sourceKind).toBe("live_db");
    expect(data.activeOrder.orderQrPayload).toBe("SINDEAN:ORDER:ORD-2026-0052");
    expect(data.activeOrder.orderQrSvg).toContain("<svg");
    const snap = data.activeOrder.snapshots[0]!;
    expect(snap.doors.length).toBeGreaterThan(0);
    expect(snap.doors[0]?.qrSvg).toContain("<svg");
  });
});
