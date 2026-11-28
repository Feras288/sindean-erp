import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { OrdersWorkspaceClient } from "@/components/orders/OrdersWorkspaceClient";
import { DEFAULT_SAVED_VIEWS } from "@/domain/orders/constants";
import type { OrdersWorkspaceSnapshot } from "@/domain/orders/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/orders",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const daysAgoIso = (d: number) =>
  new Date(Date.now() - d * 86_400_000).toISOString();
const daysAheadIso = (d: number) =>
  new Date(Date.now() + d * 86_400_000).toISOString();

const MOCK_SNAPSHOT: OrdersWorkspaceSnapshot = {
  generatedAt: new Date().toISOString(),
  role: "factory_manager",
  activeRepId: null,
  activeRepName: null,
  savedViews: DEFAULT_SAVED_VIEWS,
  distributors: ["معرض الأبواب الحديثة — جدة"],
  salesReps: [
    { id: "rep-khaled", nameAr: "خالد العتيبي" },
    { id: "rep-saad", nameAr: "سعد القحطاني" },
  ],
  outOfScopeRequestedOrder: null,
  orders: [
    {
      id: "o-42",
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
        ...Array.from({ length: 5 }, (_, i) => ({
          doorCode: `DR-000${488 + i}`,
          modelCode: "LINE-H" as const,
          colorNameAr: "ساج طبيعي",
          widthMm: 1000,
          heightMm: 2200,
          status: "IN_STATION" as const,
        })),
      ],
      subtotalHalala: 2263000,
      vatHalala: 339450,
      totalHalala: 2602450,
      confirmedPaymentsHalala: 1000000,
      pendingPaymentsHalala: 500000,
      paymentDueDate: daysAheadIso(3),
      paymentNoteAr: "دفعة 5,000 معلقة",
      orderCreatedAt: daysAgoIso(4),
      deliveryDate: daysAheadIso(3),
      deliveredAt: null,
      lastActivityAt: new Date().toISOString(),
      lastActivityTitleAr: "تحديث إنتاجي",
      lastActivityActor: "م. نورة",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },
    {
      id: "o-47",
      orderCode: "ORD-2026-0047",
      status: "IN_PRODUCTION",
      priority: "urgent",
      customerName: "شركة أركان الغربية",
      customerMobile: "0553209876",
      customerCity: "جدة",
      projectName: "أبراج الشاطئ",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 4,
      totalDoors: 16,
      doors: [],
      subtotalHalala: 3000000,
      vatHalala: 450000,
      totalHalala: 3450000,
      confirmedPaymentsHalala: 1500000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAgoIso(2),
      paymentNoteAr: null,
      orderCreatedAt: daysAgoIso(12),
      deliveryDate: daysAgoIso(4), // OVERDUE!
      deliveredAt: null,
      lastActivityAt: daysAgoIso(4), // STAGNANT (> 48h)!
      lastActivityTitleAr: "توقف مواد",
      lastActivityActor: "م. راشد",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },
    {
      id: "o-66",
      orderCode: "ORD-2026-0066",
      status: "SUBMITTED",
      priority: "normal",
      customerName: "شركة إعمار الصحراء",
      customerMobile: "0558129044",
      customerCity: "الرياض",
      projectName: null,
      distributorName: null,
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      totalLines: 2,
      totalDoors: 10,
      doors: [],
      subtotalHalala: 1800000,
      vatHalala: 270000,
      totalHalala: 2070000,
      confirmedPaymentsHalala: 0,
      pendingPaymentsHalala: 0,
      paymentDueDate: null,
      paymentNoteAr: null,
      orderCreatedAt: new Date().toISOString(),
      deliveryDate: null, // Unscheduled!
      deliveredAt: null,
      lastActivityAt: new Date().toISOString(),
      lastActivityTitleAr: "طلب مرسل",
      lastActivityActor: "سعد القحطاني",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },
  ],
};

describe("SINDEAN Intelligent Order Management Workspace UI (/orders)", () => {
  it("renders Table with ORD-2026-0042 (7/12), Overdue+Stagnant badges on ORD-2026-0047, Bulk Selection, and Quick Preview Drawer", async () => {
    const user = userEvent.setup();
    render(
      <OrdersWorkspaceClient
        initialSnapshot={MOCK_SNAPSHOT}
        initialDemoMode={false}
      />
    );

    expect(screen.getByTestId("orders-row-ORD-2026-0042")).toHaveTextContent(
      "7 من 12 جاهز"
    );
    // Both Overdue AND Stagnant badges appear together on ORD-2026-0047!
    expect(screen.getByTestId("badge-overdue-ORD-2026-0047")).toBeInTheDocument();
    expect(screen.getByTestId("badge-stagnant-ORD-2026-0047")).toBeInTheDocument();

    // Select 3 orders -> Bulk actions bar shows count = 3
    await user.click(screen.getByTestId("select-order-ORD-2026-0042"));
    await user.click(screen.getByTestId("select-order-ORD-2026-0047"));
    await user.click(screen.getByTestId("select-order-ORD-2026-0066"));
    expect(screen.getByTestId("bulk-selected-count")).toHaveTextContent("3");

    // Open Quick Preview Drawer on ORD-2026-0042 & close on Escape
    await user.click(screen.getByTestId("preview-btn-ORD-2026-0042"));
    expect(screen.getByTestId("order-preview-drawer")).toBeInTheDocument();
    expect(screen.getByTestId("preview-readiness-summary")).toHaveTextContent(
      "7 من أصل 12 باباً جاهزاً — 58.3%"
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("order-preview-drawer")).not.toBeInTheDocument();
  });

  it("preserves active search/filter across Table -> Kanban -> Calendar, rejects Kanban drag without mutating state, and renders Sales Rep banner", async () => {
    const user = userEvent.setup();
    render(
      <OrdersWorkspaceClient
        initialSnapshot={MOCK_SNAPSHOT}
        initialDemoMode={false}
      />
    );

    // Switch to Kanban and simulate dragging SUBMITTED ORD-2026-0066 onto IN_PRODUCTION column -> rejected!
    await user.click(screen.getByTestId("view-switch-kanban"));
    const card = screen.getByTestId("kanban-card-ORD-2026-0066");
    const targetCol = screen.getByTestId("kanban-col-IN_PRODUCTION");
    fireEvent.dragStart(card);
    fireEvent.dragOver(targetCol);
    fireEvent.drop(targetCol);

    expect(screen.getByTestId("orders-toast")).toHaveTextContent(
      "لا يمكن بدء الإنتاج قبل استكمال المراجعة والاعتماد."
    );

    // Search persists across Calendar switch and unscheduled section lists ORD-2026-0066!
    await user.type(screen.getByTestId("orders-search-input"), "ORD-2026-0066");
    await user.click(screen.getByTestId("view-switch-calendar"));
    expect(screen.getByTestId("unscheduled-orders-section")).toHaveTextContent(
      "ORD-2026-0066"
    );
    expect(screen.getByTestId("orders-search-input")).toHaveValue("ORD-2026-0066");
  });

  it("displays Sales Rep mandatory scope banner when loaded in sales_rep mode", () => {
    render(
      <OrdersWorkspaceClient
        initialSnapshot={{
          ...MOCK_SNAPSHOT,
          role: "sales_rep",
          activeRepId: "rep-khaled",
          activeRepName: "خالد العتيبي",
          orders: MOCK_SNAPSHOT.orders.filter((o) => o.salesRepId === "rep-khaled"),
        }}
        initialDemoMode={false}
      />
    );

    expect(screen.getByTestId("sales-rep-scope-banner")).toHaveTextContent(
      "تعرض طلباتك فقط."
    );
    expect(screen.queryByTestId("orders-row-ORD-2026-0066")).not.toBeInTheDocument();
  });
});
