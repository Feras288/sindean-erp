import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as ordersGet, POST as ordersImportPost } from "@/app/api/orders/route";
import {
  DELETE as viewsDelete,
  PATCH as viewsPatch,
  POST as viewsPost,
} from "@/app/api/orders/views/route";
import type { OrdersWorkspaceSnapshot } from "@/domain/orders/types";
import { prisma } from "@/lib/db/prisma";
import { seedManagedOrdersData } from "../prisma/seed-orders";

describe("SINDEAN Orders Management (/orders) — PostgreSQL Role Scope, JSON Import & Saved Views", () => {
  beforeAll(async () => {
    await seedManagedOrdersData(prisma, true);
  });

  afterAll(async () => {
    await prisma.managedOrder.deleteMany({
      where: { orderCode: { startsWith: "ORD-2026-99" } },
    });
    await prisma.savedOrderView.deleteMany({
      where: { isDefault: false },
    });
    await prisma.$disconnect();
  });

  it("returns all 20 orders for Factory Manager and strictly isolates Khaled Al-Otaibi orders for Sales Rep (blocking out-of-scope orderId)", async () => {
    const fmRes = await ordersGet(
      new Request("http://localhost:3000/api/orders?role=factory_manager")
    );
    expect(fmRes.status).toBe(200);
    const fmSnap = (await fmRes.json()) as OrdersWorkspaceSnapshot;
    expect(fmSnap.orders.length).toBeGreaterThanOrEqual(20);
    expect(fmSnap.orders.some((o) => o.orderCode === "ORD-2026-0042")).toBe(true);
    expect(fmSnap.orders.some((o) => o.orderCode === "ORD-2026-0049")).toBe(true); // Saad's order

    // Sales Rep (Khaled Al-Otaibi) MUST ONLY see rep-khaled orders + get outOfScope flag for Saad's ORD-2026-0049!
    const repRes = await ordersGet(
      new Request("http://localhost:3000/api/orders?role=sales_rep&orderId=ORD-2026-0049")
    );
    expect(repRes.status).toBe(200);
    const repSnap = (await repRes.json()) as OrdersWorkspaceSnapshot;
    expect(repSnap.orders.length).toBeGreaterThan(0);
    expect(repSnap.orders.every((o) => o.salesRepId === "rep-khaled")).toBe(true);
    expect(repSnap.orders.some((o) => o.orderCode === "ORD-2026-0042")).toBe(true);
    expect(repSnap.orders.some((o) => o.orderCode === "ORD-2026-0049")).toBe(false);
    expect(repSnap.outOfScopeRequestedOrder).toBe("ORD-2026-0049");
  });

  it("imports a Screen 04 JSON order into PostgreSQL and detects duplicates safely (409)", async () => {
    const rawJson = JSON.stringify({
      schemaVersion: "1.0.0",
      orderId: "ORD-2026-9955",
      status: "submitted",
      customer: { name: "شركة الشموخ للتعمير", mobile: "0508889900", city: "الرياض" },
      salesRepName: "خالد العتيبي",
      lines: [
        {
          lineId: "LN-01",
          quantity: 5,
          configuration: { model: "LINE-H", color: "natural_teak", openingWidthMm: 900, openingHeightMm: 2100 },
        },
      ],
      pricingSummary: {
        subtotalHalala: 800000,
        vatHalala: 120000,
        grandTotalHalala: 920000,
        confirmedPaidHalala: 0,
        recordedDepositHalala: 200000,
      },
    });

    const first = await ordersImportPost(
      new Request("http://localhost:3000/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawJson, role: "factory_manager" }),
      })
    );
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody.imported.orderCode).toBe("ORD-2026-9955");
    expect(firstBody.imported.totalDoors).toBe(5);

    // Duplicate without replaceDuplicate -> 409!
    const dup = await ordersImportPost(
      new Request("http://localhost:3000/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawJson, role: "factory_manager" }),
      })
    );
    expect(dup.status).toBe(409);
  });

  it("creates, renames, and deletes Custom Saved Views in PostgreSQL while protecting default views", async () => {
    const createdRes = await viewsPost(
      new Request("http://localhost:3000/api/orders/views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nameAr: "طلبات جدة قيد الإنتاج",
          ownerRole: "factory_manager",
          viewMode: "kanban",
          filters: { statuses: ["IN_PRODUCTION"] },
          sortBy: "deliveryDate",
          sortDir: "asc",
        }),
      })
    );
    expect(createdRes.status).toBe(201);
    const createdBody = await createdRes.json();
    const customId = createdBody.view.id as string;

    const patchRes = await viewsPatch(
      new Request("http://localhost:3000/api/orders/views", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: customId, nameAr: "جدة — إنتاج عاجل" }),
      })
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).view.nameAr).toBe("جدة — إنتاج عاجل");

    // Attempt to delete a protected default view -> 400!
    const defaultView = await prisma.savedOrderView.findFirst({
      where: { isDefault: true },
    });
    const delDefault = await viewsDelete(
      new Request(`http://localhost:3000/api/orders/views?id=${defaultView!.id}`, {
        method: "DELETE",
      })
    );
    expect(delDefault.status).toBe(400);

    // Deleting custom view succeeds!
    const delCustom = await viewsDelete(
      new Request(`http://localhost:3000/api/orders/views?id=${customId}`, {
        method: "DELETE",
      })
    );
    expect(delCustom.status).toBe(200);
  });
});
