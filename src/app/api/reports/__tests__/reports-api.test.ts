// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "../route";
import { POST } from "../actions/route";
import { prisma } from "@/lib/db/prisma";
import { seedReportsData } from "../../../../../prisma/seed-reports";
import { REPORTS_SCHEMA_VERSION } from "@/domain/reports/types";

async function getReports(query = "") {
  const res = await GET(new Request(`http://localhost:3000/api/reports${query}`));
  const body = await res.json();
  return { status: res.status, body };
}

async function postReportsAction(payload: Record<string, unknown>) {
  const res = await POST(
    new Request("http://localhost:3000/api/reports/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
  const body = await res.json();
  return { status: res.status, body };
}

describe("Screen 22 — PostgreSQL API Integration & Server-Side RBAC (/api/reports)", () => {
  beforeAll(async () => {
    await seedReportsData(prisma, true);
  });

  afterAll(async () => {
    await seedReportsData(prisma, true);
  });

  it("loads complete multi-period analytics data including canonical ORD-2026-0042 for factory_manager", async () => {
    const { status, body } = await getReports("?role=factory_manager");
    expect(status).toBe(200);
    expect(body.accessDenied).toBe(false);
    expect(body.permissions.allowedSections).toHaveLength(8);
    expect(body.orders.length).toBeGreaterThanOrEqual(12);
    expect(body.operations.length).toBeGreaterThanOrEqual(30);
    expect(body.inspections.length).toBeGreaterThanOrEqual(25);

    const ord42 = body.orders.find(
      (o: { orderId: string }) => o.orderId === "ORD-2026-0042"
    );
    expect(ord42).toBeDefined();
    expect(ord42.readyAt).toBeNull();
    expect(ord42.approvedTotalMinor).toBe(2602450);

    const ord58 = body.orders.find(
      (o: { orderId: string }) => o.orderId === "ORD-2026-0058"
    );
    expect(ord58).toBeDefined();
    expect(ord58.readyAt).not.toBeNull();
  });

  it("Scenario 27: enforces server-side RBAC for production_manager, warehouse_manager, sales_rep, distributor, and customer", async () => {
    // Production Manager: sees operational sections, NEVER sees commercial financial totals!
    const pm = await getReports("?role=production_manager");
    expect(pm.status).toBe(200);
    expect(pm.body.accessDenied).toBe(false);
    expect(pm.body.permissions.canViewCommercialValues).toBe(false);
    expect(pm.body.permissions.allowedSections).toContain("stations");
    expect(pm.body.permissions.allowedSections).not.toContain("sales");
    expect(
      pm.body.orders.every(
        (o: { approvedTotalMinor: number | null }) =>
          o.approvedTotalMinor === null
      )
    ).toBe(true);

    // Production Manager CANNOT import JSON or reset demo -> 403!
    const pmDeny = await postReportsAction({
      action: "RESET_DEMO_DATA",
      role: "production_manager",
    });
    expect(pmDeny.status).toBe(403);

    // Warehouse Manager: receives materials & waste only, no operations or commercial totals
    const wm = await getReports("?role=warehouse_manager");
    expect(wm.status).toBe(200);
    expect(wm.body.permissions.allowedSections).toEqual(["overview", "materials"]);
    expect(wm.body.operations).toEqual([]);
    expect(wm.body.materialMovements.length).toBeGreaterThan(0);

    // External & Sales Rep blocked server-side!
    for (const blockedRole of ["sales_rep", "distributor", "customer"]) {
      const res = await getReports(`?role=${blockedRole}`);
      expect(res.status).toBe(200);
      expect(res.body.accessDenied).toBe(true);
      expect(res.body.orders).toEqual([]);
      expect(res.body.operations).toEqual([]);

      const act = await postReportsAction({
        action: "REFRESH_SNAPSHOT",
        role: blockedRole,
      });
      expect(act.status).toBe(403);
    }
  });

  it("Scenario 25 & Refresh Honesty: REFRESH_SNAPSHOT creates zero fake records; IMPORT_JSON persists once and rejects duplicate re-import", async () => {
    const before = await getReports("?role=factory_manager");
    const initialOrderCount = before.body.orders.length;

    // Refresh must NEVER fabricate new records
    const refreshRes = await postReportsAction({
      action: "REFRESH_SNAPSHOT",
      role: "factory_manager",
    });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.messageAr).toContain("أُعيد حساب التقارير");
    expect(refreshRes.body.workspace.orders.length).toBe(initialOrderCount);

    const nowIso = new Date().toISOString();
    const validImportPayload = JSON.stringify({
      schemaVersion: REPORTS_SCHEMA_VERSION,
      orders: [
        {
          orderId: "ORD-TEST-API-9991",
          customerId: "CUST-RAWABI",
          customerName: "عميل اختبار استيراد API",
          distributorId: "DIST-NAJD",
          distributorName: "شركة نجد للحلول المعمارية — الرياض",
          salesRepresentativeId: "REP-KHALID",
          salesRepresentativeName: "خالد العتيبي",
          city: "الرياض",
          status: "READY",
          specVersion: "SPEC-V1",
          createdAt: nowIso,
          submittedAt: nowIso,
          approvedAt: nowIso,
          readyAt: nowIso,
          deliveredAt: null,
          baseApprovedTotalMinor: 1150000,
          approvedRevisionDeltaMinor: 0,
          approvedTotalMinor: 1150000,
          vatRateBps: 1500,
          confirmedPaidMinor: 1150000,
          pendingPaidMinor: 0,
          doorCount: 1,
          hasRework: false,
          hasMaterialShortageNote: false,
          revisions: [],
          doors: [
            {
              doorId: "DR-TEST-API-9991",
              orderId: "ORD-TEST-API-9991",
              modelId: "FLAT",
              finishId: "light_oak",
              createdModelId: "FLAT",
              createdFinishId: "light_oak",
              manufacturedModelId: "FLAT",
              manufacturedFinishId: "light_oak",
              approvedSpecificationVersion: "SPEC-V1",
              currentProductionLocation: "جاهز",
              qualityStatus: "PASSED",
              readyAt: nowIso,
            },
          ],
        },
      ],
      operations: [],
      inspections: [],
      materialMovements: [],
      materialConsumptions: [],
    });

    // First import succeeds
    const imp1 = await postReportsAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJson: validImportPayload,
    });
    expect(imp1.status).toBe(200);
    expect(imp1.body.workspace.orders.length).toBe(initialOrderCount + 1);

    // Second import of identical file MUST fail with 400 duplicate conflict (zero duplication!)
    const imp2 = await postReportsAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJson: validImportPayload,
    });
    expect(imp2.status).toBe(400);
    expect(imp2.body.code).toBe("IMPORT_VALIDATION_FAILED");
  });
});
