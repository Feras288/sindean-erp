import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExecutiveDashboardClient } from "@/components/dashboard/ExecutiveDashboardClient";
import {
  DEFAULT_WIDGET_ORDER,
  type ExecutiveDashboardSnapshot,
} from "@/domain/dashboard/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const MOCK_SNAPSHOT: ExecutiveDashboardSnapshot = {
  generatedAt: new Date().toISOString(),
  riyadhGreetingAr: "صباح الخير",
  riyadhDateAr: "الأحد 15 نوفمبر 2026 — 10:42 ص",
  executiveSummaryAr:
    "لديك الآن 2 طلبات بانتظار الاعتماد، و1 أبواب متوقفة تحتاج إلى متابعة تنفيذية.",
  hasCriticalAttention: true,
  kpis: [
    {
      id: "orders_today",
      titleAr: "طلبات اليوم",
      valueDisplay: "3",
      numericValue: 3,
      subDetailAr: "2 بانتظار الاعتماد",
      comparisonPeriodAr: "مقارنة بالأمس",
      changeLabelAr: "+50%",
      sentiment: "good",
      sparkline: [
        { label: "أمس", value: 2 },
        { label: "اليوم", value: 3 },
      ],
    },
    {
      id: "doors_in_production",
      titleAr: "أبواب قيد الإنتاج",
      valueDisplay: "18",
      numericValue: 18,
      subDetailAr: "تشمل 2 متوقفة",
      comparisonPeriodAr: "مقارنة بالوردية السابقة",
      changeLabelAr: "+12%",
      sentiment: "warn",
      sparkline: [
        { label: "قبل", value: 16 },
        { label: "الآن", value: 18 },
      ],
    },
    {
      id: "doors_ready",
      titleAr: "أبواب جاهزة",
      valueDisplay: "4",
      numericValue: 4,
      subDetailAr: "اجتازت الجودة",
      comparisonPeriodAr: "مقارنة بالأمس",
      changeLabelAr: "+33%",
      sentiment: "good",
      sparkline: [
        { label: "أمس", value: 3 },
        { label: "الآن", value: 4 },
      ],
    },
    {
      id: "rework_this_week",
      titleAr: "حالات إعادة العمل هذا الأسبوع",
      valueDisplay: "2",
      numericValue: 2,
      subDetailAr: "2 سجل (2 أبواب متأثرة)",
      comparisonPeriodAr: "مقارنة بالأسبوع السابق",
      changeLabelAr: "لا توجد مقارنة متاحة",
      sentiment: "bad",
      sparkline: [
        { label: "سابق", value: 0 },
        { label: "حالي", value: 2 },
      ],
    },
    {
      id: "pending_collections",
      titleAr: "مبالغ بانتظار تأكيد الاستلام",
      valueDisplay: "45,435.00 ر.س",
      numericValue: 45435,
      subDetailAr: "3 دفعات قيد التحقق",
      comparisonPeriodAr: "مقارنة بالأمس",
      changeLabelAr: "+8%",
      sentiment: "warn",
      sparkline: [
        { label: "أمس", value: 42000 },
        { label: "الآن", value: 45435 },
      ],
    },
  ],
  decisions: {
    approvals: [
      {
        id: "ord-47",
        orderCode: "ORD-2026-0047",
        customerName: "شركة بوابة الشرقية",
        distributorName: null,
        salesRepName: "سعد القحطاني",
        city: "الخبر",
        status: "AWAITING_APPROVAL",
        priority: "high",
        totalDoors: 18,
        subtotalSar: 29700,
        vatSar: 4455,
        grandTotalSar: 34155,
        specsComplete: false,
        missingRequirements: "ينقص تأكيد اتجاه فتح الأبواب.",
        reviewNotes: null,
        waitingHours: 2,
        submittedAt: new Date().toISOString(),
        plannedDeliveryDate: new Date().toISOString(),
        lines: [],
      },
    ],
    pendingReviews: [],
    onHoldDoors: [
      {
        id: "dr-488",
        doorCode: "DR-000488",
        orderCode: "ORD-2026-0042",
        customerName: "مؤسسة الريان للمقاولات",
        distributorName: "معرض الأبواب الحديثة — جدة",
        modelNameAr: "خطوط أفقية — LINE-H",
        colorNameAr: "جوز داكن",
        dimensionsMm: "900 × 2100 مم",
        currentStation: "CUTTING",
        stationTitleAr: "القص",
        status: "ON_HOLD",
        statusTitleAr: "متوقف",
        holdReason: "تباين سماكة الجدار",
        holdHours: 14,
        holdResolutionNote: null,
        reworkCount: 0,
        isDelayed: true,
        isStagnant: true,
        overdueHours: 12,
        stagnantHours: 26,
        priority: "high",
        lastActivityAt: new Date().toISOString(),
        plannedDueAt: new Date().toISOString(),
      },
    ],
    pendingPayments: [],
    totalDecisionCount: 2,
  },
  productionFlow: {
    stations: [
      {
        stationId: "CLADDING",
        stepNumber: 1,
        titleAr: "التلبيس",
        inProgressCount: 2,
        queuedCount: 0,
        onHoldCount: 0,
        reworkCount: 1,
        totalLoad: 3,
        referenceCapacity: 6,
        pressurePct: 50,
        isBottleneck: false,
        bottleneckReasonAr: null,
        doors: [],
      },
      {
        stationId: "CUTTING",
        stepNumber: 2,
        titleAr: "القص",
        inProgressCount: 2,
        queuedCount: 4,
        onHoldCount: 1,
        reworkCount: 0,
        totalLoad: 7,
        referenceCapacity: 5,
        pressurePct: 140,
        isBottleneck: true,
        bottleneckReasonAr: "محطة القص تعاني من أعلى ضغط تشغيلي.",
        doors: [],
      },
      {
        stationId: "AUTO_LINE",
        stepNumber: 3,
        titleAr: "الخط الآلي",
        inProgressCount: 2,
        queuedCount: 1,
        onHoldCount: 1,
        reworkCount: 0,
        totalLoad: 4,
        referenceCapacity: 6,
        pressurePct: 67,
        isBottleneck: false,
        bottleneckReasonAr: null,
        doors: [],
      },
      {
        stationId: "FRAMES",
        stepNumber: 4,
        titleAr: "الحلوق والبراويز",
        inProgressCount: 1,
        queuedCount: 1,
        onHoldCount: 0,
        reworkCount: 1,
        totalLoad: 3,
        referenceCapacity: 6,
        pressurePct: 50,
        isBottleneck: false,
        bottleneckReasonAr: null,
        doors: [],
      },
      {
        stationId: "PACKAGING",
        stepNumber: 5,
        titleAr: "التغليف",
        inProgressCount: 1,
        queuedCount: 1,
        onHoldCount: 0,
        reworkCount: 0,
        totalLoad: 2,
        referenceCapacity: 6,
        pressurePct: 33,
        isBottleneck: false,
        bottleneckReasonAr: null,
        doors: [],
      },
    ],
    qualityGate: {
      readyDoorsCount: 4,
      reworkIncidentsThisWeek: 2,
      affectedReworkDoorsCount: 2,
    },
  },
  delayedAndStagnantDoors: [],
  totalDelayedAndStagnantCount: 0,
  inventoryAlerts: [],
  allMaterialsCount: 5,
  activities: [],
  notifications: [],
  searchIndex: [
    {
      kind: "order",
      id: "ord-42",
      code: "ORD-2026-0042",
      titleAr: "ORD-2026-0042 — مؤسسة الريان للمقاولات",
      subtitleAr: "12 باباً • جدة",
      statusAr: "قيد الإنتاج",
    },
  ],
  preferences: {
    cardOrder: DEFAULT_WIDGET_ORDER,
    hiddenCards: [],
    theme: "light",
  },
};

describe("SINDEAN Executive Command Center (/dashboard) UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    global.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    ) as typeof fetch;
  });

  it("renders 5 KPIs, blocks incomplete order approval in drawer, toggles dark theme, opens Command Palette & customizes layout", async () => {
    const user = userEvent.setup();
    render(
      <ExecutiveDashboardClient
        initialSnapshot={MOCK_SNAPSHOT}
        viewerName="م. عبدالكريم السديري"
        isDemoSession={false}
      />
    );

    expect(screen.getByTestId("kpi-value-orders_today")).toHaveTextContent("3");
    expect(screen.getByTestId("bottleneck-badge-CUTTING")).toHaveTextContent(
      "عنق زجاجة"
    );

    // Toggle Dark Theme
    await user.click(screen.getByTestId("dashboard-theme-toggle"));
    expect(screen.getByTestId("executive-dashboard-root")).toHaveAttribute(
      "data-theme",
      "dark"
    );

    // Open Approval Drawer for incomplete order ORD-2026-0047 -> Approve disabled!
    await user.click(screen.getByTestId("review-approve-btn-ORD-2026-0047"));
    expect(screen.getByTestId("executive-detail-drawer")).toBeInTheDocument();
    expect(
      screen.getByTestId("order-missing-specs-warning")
    ).toBeInTheDocument();
    expect(screen.getByTestId("drawer-approve-order-btn")).toBeDisabled();

    // Close drawer via Escape
    await user.keyboard("{Escape}");
    expect(
      screen.queryByTestId("executive-detail-drawer")
    ).not.toBeInTheDocument();

    // Open Command Palette & search ORD-2026-0042
    await user.click(screen.getByTestId("open-command-palette"));
    expect(screen.getByTestId("command-palette-modal")).toBeInTheDocument();
    await user.type(screen.getByTestId("command-palette-input"), "0042");
    expect(screen.getByTestId("command-palette-modal")).toHaveTextContent(
      "مؤسسة الريان للمقاولات"
    );
    await user.keyboard("{Escape}");

    // Customize Dashboard: hide inventory_alerts widget then restore default
    await user.click(screen.getByTestId("open-customize-drawer"));
    expect(screen.getByTestId("customize-dashboard-drawer")).toBeInTheDocument();
    await user.click(screen.getByTestId("toggle-visibility-inventory_alerts"));
    expect(
      screen.queryByTestId("widget-inventory-alerts")
    ).not.toBeInTheDocument();
    await user.click(screen.getByTestId("restore-default-layout-btn"));
    expect(screen.getByTestId("widget-inventory-alerts")).toBeInTheDocument();
  });
});
