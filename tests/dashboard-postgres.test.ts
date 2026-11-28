import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as dashboardActionPost } from "@/app/api/dashboard/actions/route";
import { PUT as dashboardPrefsPut } from "@/app/api/dashboard/preferences/route";
import { GET as dashboardGet } from "@/app/api/dashboard/route";
import { prisma } from "@/lib/db/prisma";

describe("SINDEAN Executive Command Center (/dashboard) — PostgreSQL & Business Rules", () => {
  beforeAll(async () => {
    // Keep canonical seeded rework record within the rolling 7-day window so the test is date-deterministic
    await prisma.qualityRecord.updateMany({
      where: { recordCode: "QC-2026-0191" },
      data: { createdAt: new Date(Date.now() - 2 * 3_600_000) },
    });
  });

  afterAll(async () => {
    // Restore any test mutations cleanly so seeded demo data remains pristine
    await prisma.inventoryMaterial.updateMany({
      where: { materialCode: "MAT-WPC-45" },
      data: {
        reorderRequested: false,
        reorderRequestedAt: null,
        reorderQtyRequested: null,
      },
    });
    await prisma.factoryActivityLog.deleteMany({
      where: { titleAr: { contains: "ألواح WPC خام" } },
    });
    await prisma.dashboardPreference.deleteMany({
      where: { userId: "default_factory_manager" },
    });
    await prisma.$disconnect();
  });

  it("derives mathematically consistent KPIs, 5-station flow, and CUTTING bottleneck from PostgreSQL", async () => {
    const res = await dashboardGet(new Request("http://localhost:3000/api/dashboard"));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);

    const snap = json.snapshot;
    expect(snap.kpis).toHaveLength(5);
    expect(snap.productionFlow.stations).toHaveLength(5);

    // Zero double-counting invariant: sum of all 5 stations' loads === doors_in_production KPI
    const inProdKpi = snap.kpis.find(
      (k: { id: string }) => k.id === "doors_in_production"
    );
    const totalAcrossStations = snap.productionFlow.stations.reduce(
      (acc: number, s: { totalLoad: number }) => acc + s.totalLoad,
      0
    );
    expect(totalAcrossStations).toBe(inProdKpi.numericValue);

    // Reference order ORD-2026-0042 & doors DR-000481..DR-000492 indexed cleanly
    expect(
      snap.searchIndex.some(
        (e: { code: string }) => e.code === "ORD-2026-0042"
      )
    ).toBe(true);
    expect(
      snap.searchIndex.some((e: { code: string }) => e.code === "DR-000488")
    ).toBe(true);

    // Mathematical bottleneck detection identifies CUTTING (القص)
    const cutting = snap.productionFlow.stations.find(
      (s: { stationId: string }) => s.stationId === "CUTTING"
    );
    expect(cutting.isBottleneck).toBe(true);
    expect(cutting.bottleneckReasonAr).toContain("القص");

    // Rework KPI uses inverted semantic polarity (bad/warn when >= 1)
    const reworkKpi = snap.kpis.find(
      (k: { id: string }) => k.id === "rework_this_week"
    );
    expect(["bad", "warn"]).toContain(reworkKpi.sentiment);
  });

  it("blocks approving an order with missing specs (ORD-2026-0047 precondition rule)", async () => {
    const incompleteOrder = await prisma.commercialOrder.findUnique({
      where: { orderCode: "ORD-2026-0047" },
    });
    expect(incompleteOrder).not.toBeNull();
    expect(incompleteOrder?.specsComplete).toBe(false);

    const res = await dashboardActionPost(
      new Request("http://localhost:3000/api/dashboard/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_order",
          orderId: incompleteOrder!.id,
        }),
      })
    );
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toBe("PRECONDITION_FAILED");
  });

  it("rejects confirming a payment without receipt reference proof", async () => {
    const payment = await prisma.paymentCollection.findFirst({
      where: { status: "PENDING_CONFIRMATION" },
    });
    expect(payment).not.toBeNull();

    const res = await dashboardActionPost(
      new Request("http://localhost:3000/api/dashboard/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm_payment",
          paymentId: payment!.id,
          receiptReference: "",
          receiptDate: "2026-11-21",
        }),
      })
    );

    expect(res.status).toBe(400);
  });

  it("records inventory restock request WITHOUT falsely marking stock as available", async () => {
    const matBefore = await prisma.inventoryMaterial.findUnique({
      where: { materialCode: "MAT-WPC-45" },
    });
    expect(matBefore).not.toBeNull();

    const res = await dashboardActionPost(
      new Request("http://localhost:3000/api/dashboard/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_restock",
          materialId: matBefore!.id,
          requestedQty: 120,
        }),
      })
    );
    expect(res.status).toBe(200);

    const matAfter = await prisma.inventoryMaterial.findUnique({
      where: { materialCode: "MAT-WPC-45" },
    });
    expect(matAfter?.reorderRequested).toBe(true);
    expect(matAfter?.reorderQtyRequested).toBe(120);
    // Crucial business rule: currentStock MUST NOT change upon request!
    expect(matAfter?.currentStock).toBe(matBefore?.currentStock);
  });

  it("persists customized widget order and dark theme to PostgreSQL", async () => {
    const res = await dashboardPrefsPut(
      new Request("http://localhost:3000/api/dashboard/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardOrder: [
            "production_flow",
            "decisions",
            "delayed_doors",
            "inventory_alerts",
            "activity_timeline",
          ],
          hiddenCards: ["inventory_alerts"],
          theme: "dark",
        }),
      })
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.preferences.theme).toBe("dark");
    expect(json.preferences.cardOrder[0]).toBe("production_flow");
  });
});
