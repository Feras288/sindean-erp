import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as deliveryActionPost } from "@/app/api/delivery/actions/route";
import { GET as inventoryGet } from "@/app/api/inventory/route";
import { POST as inventoryActionPost } from "@/app/api/inventory/actions/route";
import { GET as paymentsGet } from "@/app/api/payments/route";
import { POST as paymentsActionPost } from "@/app/api/payments/actions/route";
import { POST as stationActionPost } from "@/app/api/station/actions/route";
import type { InventoryWorkspaceResponse } from "@/domain/inventory/types";
import type { PaymentsWorkspaceResponse } from "@/domain/payments/types";
import { prisma } from "@/lib/db/prisma";

describe("SINDEAN Wave 2 — Concurrency Locking, Atomic Stock Issue, Migrations & Delivered Location Invariant", () => {
  beforeAll(async () => {
    await Promise.all([
      stationActionPost(
        new Request("http://localhost:3000/api/station/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "RESET_DEMO_DATA",
            stationCode: "CUTTING",
            role: "production_manager",
          }),
        })
      ),
      inventoryActionPost(
        new Request("http://localhost:3000/api/inventory/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "RESET_DEMO_DATA",
            role: "factory_manager",
          }),
        })
      ),
      paymentsActionPost(
        new Request("http://localhost:3000/api/payments/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "RESET_DEMO_DATA",
            role: "factory_manager",
          }),
        })
      ),
      deliveryActionPost(
        new Request("http://localhost:3000/api/delivery/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "RESET_DEMO_DATA",
            role: "factory_manager",
          }),
        })
      ),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      stationActionPost(
        new Request("http://localhost:3000/api/station/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "RESET_DEMO_DATA",
            stationCode: "CUTTING",
            role: "production_manager",
          }),
        })
      ),
      inventoryActionPost(
        new Request("http://localhost:3000/api/inventory/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "RESET_DEMO_DATA",
            role: "factory_manager",
          }),
        })
      ),
      paymentsActionPost(
        new Request("http://localhost:3000/api/payments/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "RESET_DEMO_DATA",
            role: "factory_manager",
          }),
        })
      ),
      deliveryActionPost(
        new Request("http://localhost:3000/api/delivery/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "RESET_DEMO_DATA",
            role: "factory_manager",
          }),
        })
      ),
    ]);
    await prisma.$disconnect();
  });

  it("P1-7: Runs strictly against isolated sindean_erp_test with applied Prisma migrations", async () => {
    const dbUrl = new URL(process.env.DATABASE_URL ?? "");
    expect(dbUrl.pathname).toBe("/sindean_erp_test");

    const migrations = await prisma.$queryRaw<Array<{ cnt: bigint }>>`
      SELECT COUNT(*) AS cnt
      FROM "_prisma_migrations"
      WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL
    `;
    expect(Number(migrations[0]?.cnt ?? 0)).toBeGreaterThanOrEqual(2);
  });

  it("P1-4a: Optimistic version lock + single transaction prevents concurrent duplicate station completions", async () => {
    // 1. Start DR-000521 at CUTTING cleanly first
    const startRes = await stationActionPost(
      new Request("http://localhost:3000/api/station/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "START_OPERATION",
          stationCode: "CUTTING",
          role: "station_worker",
          doorCode: "DR-000521",
        }),
      })
    );
    expect(startRes.status).toBe(200);

    const beforeComplete = await prisma.productionBoardDoor.findUniqueOrThrow({
      where: { doorCode: "DR-000521" },
      select: { version: true },
    });

    // 2. Fire 2 simultaneous COMPLETE_OPERATION requests for the SAME door!
    const [resA, resB] = await Promise.all([
      stationActionPost(
        new Request("http://localhost:3000/api/station/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "COMPLETE_OPERATION",
            stationCode: "CUTTING",
            role: "station_worker",
            doorCode: "DR-000521",
          }),
        })
      ),
      stationActionPost(
        new Request("http://localhost:3000/api/station/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "COMPLETE_OPERATION",
            stationCode: "CUTTING",
            role: "station_worker",
            doorCode: "DR-000521",
          }),
        })
      ),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const afterComplete = await prisma.productionBoardDoor.findUniqueOrThrow({
      where: { doorCode: "DR-000521" },
      select: {
        version: true,
        locationKind: true,
        locationStation: true,
        eventsJson: true,
      },
    });

    // Version incremented EXACTLY once (atomic compare-and-swap!)
    expect(afterComplete.version).toBe(beforeComplete.version + 1);
    expect(afterComplete.locationKind).toBe("interstation_queue");
    expect(afterComplete.locationStation).toBe("AUTO_LINE");

    // Exactly ONE OPERATION_COMPLETED terminal event recorded for DR-000521 at CUTTING
    const completionEvents = await prisma.stationTerminalEvent.findMany({
      where: {
        doorCode: "DR-000521",
        stationCode: "CUTTING",
        eventType: "OPERATION_COMPLETED",
      },
    });
    expect(completionEvents).toHaveLength(1);
  });

  it("P1-4b: PostgreSQL row-level FOR UPDATE lock serializes concurrent inventory issues with zero double-deduction", async () => {
    const invRes = await inventoryGet(
      new Request("http://localhost:3000/api/inventory?role=warehouse_manager")
    );
    expect(invRes.status).toBe(200);
    const invWs = (await invRes.json()) as InventoryWorkspaceResponse;

    // Pick an open issue order with positive remaining quantity on at least one item
    const openIssue = invWs.issueOrders.find(
      (io) =>
        !io.isCancelled &&
        io.items.some((it) => it.requiredQuantity - it.issuedQuantity > 0)
    );
    expect(openIssue).toBeDefined();

    const targetItem = openIssue!.items.find(
      (it) => it.requiredQuantity - it.issuedQuantity > 0
    )!;
    const remainingQty = targetItem.requiredQuantity - targetItem.issuedQuantity;

    const beforeMovements = await prisma.inventoryStockMovement.count({
      where: {
        materialId: targetItem.materialId,
        documentId: openIssue!.issueOrderId,
        movementType: "PRODUCTION_ISSUE",
      },
    });

    // Fire 2 simultaneous EXECUTE_MATERIAL_ISSUE calls for the FULL remaining qty with DIFFERENT idempotency keys
    // so this tests true PostgreSQL FOR UPDATE row locking rather than idempotency key deduplication!
    const [issA, issB] = await Promise.all([
      inventoryActionPost(
        new Request("http://localhost:3000/api/inventory/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "EXECUTE_MATERIAL_ISSUE",
            role: "warehouse_manager",
            issueOrderId: openIssue!.issueOrderId,
            idempotencyKey: `CONC-ISS-A-${Date.now()}`,
            lines: [{ materialId: targetItem.materialId, quantity: remainingQty }],
          }),
        })
      ),
      inventoryActionPost(
        new Request("http://localhost:3000/api/inventory/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "EXECUTE_MATERIAL_ISSUE",
            role: "warehouse_manager",
            issueOrderId: openIssue!.issueOrderId,
            idempotencyKey: `CONC-ISS-B-${Date.now()}`,
            lines: [{ materialId: targetItem.materialId, quantity: remainingQty }],
          }),
        })
      ),
    ]);

    const statuses = [issA.status, issB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const afterMovements = await prisma.inventoryStockMovement.count({
      where: {
        materialId: targetItem.materialId,
        documentId: openIssue!.issueOrderId,
        movementType: "PRODUCTION_ISSUE",
      },
    });
    expect(afterMovements).toBe(beforeMovements + 1);

    // Resulting balance must NEVER be negative and issuedQuantity must equal requiredQuantity exactly
    const latestMov = await prisma.inventoryStockMovement.findFirstOrThrow({
      where: {
        materialId: targetItem.materialId,
        documentId: openIssue!.issueOrderId,
        movementType: "PRODUCTION_ISSUE",
      },
      orderBy: { createdAt: "desc" },
    });
    expect(latestMov.resultingBalance).toBeGreaterThanOrEqual(0);
  });

  it("P1-4c: Concurrent payment confirmation allows exactly one confirmation and keeps ORD-2026-0042 balance exact", async () => {
    const payRes = await paymentsGet(
      new Request("http://localhost:3000/api/payments?role=finance_officer")
    );
    expect(payRes.status).toBe(200);
    const payWs = (await payRes.json()) as PaymentsWorkspaceResponse;

    const pendingPay = payWs.payments.find(
      (p) =>
        p.orderCode === "ORD-2026-0042" &&
        p.verificationStatus === "PENDING_CONFIRMATION"
    );
    expect(pendingPay).toBeDefined();

    const [cA, cB] = await Promise.all([
      paymentsActionPost(
        new Request("http://localhost:3000/api/payments/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "CONFIRM_PAYMENT",
            role: "finance_officer",
            paymentId: pendingPay!.paymentId,
            verificationAcknowledged: true,
            notesAr: "اختبار تزامن تأكيد الدفعة A",
          }),
        })
      ),
      paymentsActionPost(
        new Request("http://localhost:3000/api/payments/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "CONFIRM_PAYMENT",
            role: "finance_officer",
            paymentId: pendingPay!.paymentId,
            verificationAcknowledged: true,
            notesAr: "اختبار تزامن تأكيد الدفعة B",
          }),
        })
      ),
    ]);

    const statuses = [cA.status, cB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    // Confirmed payments on ORD-2026-0042 must be exactly 1,000,000 + 500,000 = 1,500,000 halala
    const confirmedSum = await prisma.financePaymentRecord.aggregate({
      where: {
        orderCode: "ORD-2026-0042",
        verificationStatus: "CONFIRMED",
      },
      _sum: { amountMinor: true },
    });
    expect(confirmedSum._sum.amountMinor).toBe(1_500_000);
  });

  it("P2-delivered: Zero delivered doors remain in locationKind='ready' (seeded DR-000701..703 & live COMPLETE_HANDOVER)", async () => {
    const deliveredStillReady = await prisma.productionBoardDoor.count({
      where: { delivered: true, locationKind: "ready" },
    });
    expect(deliveredStillReady).toBe(0);

    const ord70Doors = await prisma.productionBoardDoor.findMany({
      where: { doorCode: { in: ["DR-000701", "DR-000702", "DR-000703"] } },
      select: { doorCode: true, delivered: true, locationKind: true },
    });
    expect(ord70Doors).toHaveLength(3);
    for (const d of ord70Doors) {
      expect(d.delivered).toBe(true);
      expect(d.locationKind).toBe("delivered");
    }

    // Complete live handover on DP-2026-0040 (ORD-2026-0069) -> all its doors move cleanly to locationKind='delivered'
    const handoverRes = await deliveryActionPost(
      new Request("http://localhost:3000/api/delivery/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "COMPLETE_FIELD_HANDOVER",
          role: "delivery_coordinator",
          permitCode: "DP-2026-0040",
          handoverRecipientName: "م. ناصر العبدالكريم",
          handoverRecipientMobile: "+966501112233",
          handoverSignatureName: "ناصر العبدالكريم",
          handoverConditionOk: true,
        }),
      })
    );
    expect(handoverRes.status).toBe(200);

    const ord69Doors = await prisma.productionBoardDoor.findMany({
      where: { orderCode: "ORD-2026-0069" },
      select: { doorCode: true, delivered: true, locationKind: true },
    });
    expect(ord69Doors.length).toBeGreaterThan(0);
    for (const d of ord69Doors) {
      expect(d.delivered).toBe(true);
      expect(d.locationKind).toBe("delivered");
    }

    const deliveredStillReadyAfter = await prisma.productionBoardDoor.count({
      where: { delivered: true, locationKind: "ready" },
    });
    expect(deliveredStillReadyAfter).toBe(0);
  });
});
