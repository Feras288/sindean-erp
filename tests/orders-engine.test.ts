import { describe, expect, it } from "vitest";
import { BLANK_ORDERS_FILTER } from "@/domain/orders/constants";
import {
  applyRoleScope,
  buildOrdersCsv,
  computeOrderDerivedMetrics,
  enrichOrders,
  escapeExcelSafeCsvCell,
  evaluateKanbanDropAttempt,
  parseImportedScreen04OrderJson,
  queryOrders,
} from "@/domain/orders/engine";
import type { ManagedOrderDto } from "@/domain/orders/types";

const NOW = new Date("2026-11-22T12:00:00Z");

function makeOrder(overrides: Partial<ManagedOrderDto> = {}): ManagedOrderDto {
  return {
    id: "ord-1",
    orderCode: "ORD-2026-0042",
    status: "IN_PRODUCTION",
    priority: "high",
    customerName: "مؤسسة الريان للمقاولات",
    customerMobile: "0504421100",
    customerCity: "جدة",
    projectName: "مجمع الريان",
    distributorName: "معرض الأبواب الحديثة — جدة",
    salesRepId: "rep-khaled",
    salesRepName: "خالد العتيبي",
    totalLines: 3,
    totalDoors: 12,
    doors: [
      ...Array.from({ length: 7 }, (_, i) => ({
        doorCode: `DR-000${481 + i}`,
        modelCode: "FLAT" as const,
        colorNameAr: "بلوط فاتح",
        widthMm: 900,
        heightMm: 2100,
        status: "READY" as const,
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        doorCode: `DR-000${488 + i}`,
        modelCode: "LINE-H" as const,
        colorNameAr: "ساج طبيعي",
        widthMm: 1000,
        heightMm: 2200,
        status: "IN_STATION" as const,
      })),
      {
        doorCode: "DR-000492",
        modelCode: "GLASS-S" as const,
        colorNameAr: "أبيض ثلجي",
        widthMm: 900,
        heightMm: 2100,
        status: "REWORK" as const,
      },
    ],
    subtotalHalala: 2263000,
    vatHalala: 339450,
    totalHalala: 2602450,
    confirmedPaymentsHalala: 1000000,
    pendingPaymentsHalala: 500000, // MUST NOT reduce confirmed unpaid balance!
    paymentDueDate: "2026-11-25T12:00:00Z",
    paymentNoteAr: null,
    orderCreatedAt: "2026-11-18T10:00:00Z",
    deliveryDate: "2026-11-26T12:00:00Z",
    deliveredAt: null,
    lastActivityAt: "2026-11-22T10:00:00Z",
    lastActivityTitleAr: "نشاط حديث",
    lastActivityActor: "م. نورة",
    hasQualityIssue: false,
    hasRevisionPending: false,
    issueSummaryAr: null,
    source: "SEEDED",
    ...overrides,
  };
}

describe("SINDEAN Orders Management Engine (Screen 05)", () => {
  it("computes 7/12 = 58.3% readiness, keeps confirmed unpaid balance ignoring pending cash, and flags Overdue + Stagnant independently without flagging DELIVERED orders", () => {
    const ord42 = makeOrder();
    const m42 = computeOrderDerivedMetrics(ord42, NOW);
    expect(m42.readyDoors).toBe(7);
    expect(m42.readinessPct).toBe(58.3);
    // Outstanding = 26,024.50 - 10,000.00 = 16,024.50 (5,000 pending NOT subtracted!)
    expect(m42.outstandingBalanceHalala).toBe(1602450);
    expect(m42.isOverdue).toBe(false);
    expect(m42.isStagnant).toBe(false);
    expect(m42.isPaymentDue).toBe(false); // due date is Nov 25 > Nov 22

    // Overdue + Stagnant + Payment Due simultaneously
    const ord47 = makeOrder({
      orderCode: "ORD-2026-0047",
      status: "IN_PRODUCTION",
      deliveryDate: "2026-11-18T12:00:00Z",
      lastActivityAt: "2026-11-19T00:00:00Z", // 84h ago (> 48h!)
      paymentDueDate: "2026-11-20T12:00:00Z",
    });
    const m47 = computeOrderDerivedMetrics(ord47, NOW);
    expect(m47.isOverdue).toBe(true);
    expect(m47.isStagnant).toBe(true);
    expect(m47.isPaymentDue).toBe(true);
    expect(m47.hasProblem).toBe(true);

    // Delivered order with past deliveryDate MUST NOT be marked active Overdue!
    const deliveredPast = makeOrder({
      orderCode: "ORD-2026-0035",
      status: "DELIVERED",
      deliveryDate: "2026-11-10T12:00:00Z",
      deliveredAt: "2026-11-10T15:00:00Z",
    });
    expect(computeOrderDerivedMetrics(deliveredPast, NOW).isOverdue).toBe(false);
  });

  it("strictly isolates Sales Rep scope BEFORE search/filters & supports AND/OR multi-filtering + doorCode search", () => {
    const list = [
      makeOrder({ id: "1", orderCode: "ORD-K1", salesRepId: "rep-khaled", status: "IN_PRODUCTION" }),
      makeOrder({ id: "2", orderCode: "ORD-K2", salesRepId: "rep-khaled", status: "READY" }),
      makeOrder({ id: "3", orderCode: "ORD-S1", salesRepId: "rep-saad", salesRepName: "سعد القحطاني", status: "IN_PRODUCTION" }),
    ];

    const repScoped = applyRoleScope(list, "sales_rep", "rep-khaled");
    expect(repScoped.map((o) => o.orderCode)).toEqual(["ORD-K1", "ORD-K2"]);

    // OR inside statuses (IN_PRODUCTION or READY) + AND with rep
    const enriched = enrichOrders(list, NOW);
    const queried = queryOrders({
      scopedOrders: enriched,
      filters: {
        ...BLANK_ORDERS_FILTER,
        statuses: ["IN_PRODUCTION", "READY"],
        salesRepId: "rep-khaled",
      },
      sortBy: "orderCreatedAt",
      sortDir: "desc",
      role: "factory_manager",
      now: NOW,
    });
    expect(queried.map((o) => o.orderCode)).toEqual(["ORD-K1", "ORD-K2"]);

    // Search by individual door serial DR-000492
    const byDoor = queryOrders({
      scopedOrders: enriched,
      filters: { ...BLANK_ORDERS_FILTER, search: "DR-000492" },
      sortBy: "orderCreatedAt",
      sortDir: "desc",
      role: "factory_manager",
      now: NOW,
    });
    expect(byDoor).toHaveLength(3);
  });

  it("enforces strictly read-only Kanban drop rules with exact Arabic domain explanations", () => {
    const submittedOrder = makeOrder({ status: "SUBMITTED" });
    const illegalJump = evaluateKanbanDropAttempt(submittedOrder, "IN_PRODUCTION");
    expect(illegalJump.allowed).toBe(false);
    expect(illegalJump.isWorkflowViolation).toBe(true);
    expect(illegalJump.messageAr).toBe(
      "لا يمكن بدء الإنتاج قبل استكمال المراجعة والاعتماد."
    );

    const approvedOrder = makeOrder({ status: "APPROVED" });
    const validWorkflowStep = evaluateKanbanDropAttempt(approvedOrder, "IN_PRODUCTION");
    expect(validWorkflowStep.allowed).toBe(false);
    expect(validWorkflowStep.isWorkflowViolation).toBe(false);
    expect(validWorkflowStep.messageAr).toBe(
      "لوحة الكانبان للعرض فقط. استخدم إجراءات الطلب المعتمدة لتغيير حالته."
    );
  });

  it("generates UTF-8 BOM CSV with Excel formula injection neutralization & parses Screen 04 JSON cleanly", () => {
    expect(escapeExcelSafeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeExcelSafeCsvCell('+1+1, "quote"')).toBe('"\'+1+1, ""quote"""');

    const enriched = enrichOrders([makeOrder({ customerName: "=EVIL, Co" })], NOW);
    const csv = buildOrdersCsv(enriched);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("رقم الطلب");
    expect(csv).toContain('"\'=EVIL, Co"');

    // Screen 04 exported JSON import
    const screen04Json = JSON.stringify({
      schemaVersion: "1.0.0",
      orderId: "ORD-2026-9901",
      status: "submitted",
      customer: { name: "شركة نجم الرياض", mobile: "0501112233", city: "الرياض" },
      salesRepName: "خالد العتيبي",
      lines: [
        {
          lineId: "LN-01",
          quantity: 4,
          configuration: { model: "FLAT", color: "light_oak", openingWidthMm: 900, openingHeightMm: 2100 },
        },
      ],
      pricingSummary: {
        subtotalHalala: 500000,
        vatHalala: 75000,
        grandTotalHalala: 575000,
        confirmedPaidHalala: 0,
        recordedDepositHalala: 100000,
      },
    });

    const parsed = parseImportedScreen04OrderJson(screen04Json, new Set(["ORD-2026-0042"]));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.isDuplicate).toBe(false);
      expect(parsed.order.orderCode).toBe("ORD-2026-9901");
      expect(parsed.order.totalDoors).toBe(4);
      expect(parsed.order.confirmedPaymentsHalala).toBe(0);
      expect(parsed.order.pendingPaymentsHalala).toBe(100000);
      expect(parsed.order.deliveryDate).toBeNull(); // Never fabricates delivery date!
    }

    // Invalid JSON rejected cleanly
    expect(parseImportedScreen04OrderJson("{broken", new Set()).ok).toBe(false);
  });
});
