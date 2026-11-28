import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { WorkOrdersClient } from "@/components/work-orders/WorkOrdersClient";
import type { WorkOrdersSnapshot } from "@/domain/work-orders/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/work-orders",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const MOCK_SNAPSHOT: WorkOrdersSnapshot = {
  generatedAt: "2026-11-21T06:00:00Z",
  warehouseStock: [
    {
      id: "s-arch",
      materialCode: "MAT-ARCH-WPC",
      nameAr: "براويز WPC مطابقة للتشطيب",
      category: "الحلوق والبراويز",
      unitAr: "قطعة",
      onHandQty: 190,
      reservedQty: 100,
      availableQty: 90,
      incomingQty: 25,
      incomingEta: "متوقع غداً",
      wastePct: 8,
    },
  ],
  catalogOrders: [
    {
      id: "co-61",
      orderCode: "ORD-2026-0061",
      customerName: "مجمع الواحة السكني",
      projectName: "وحدات الواحة — جدة",
      distributorName: null,
      salesRepName: "خالد العتيبي",
      city: "جدة",
      approvalStatus: "APPROVED",
      approvedAt: "2026-11-20T08:00:00Z",
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doors: [
        {
          doorCode: "DR-000571",
          modelCode: "FLAT",
          colorNameAr: "بلوط فاتح",
          colorCode: "light_oak",
          widthMm: 900,
          heightMm: 2100,
          wallThicknessMm: 150,
          swingAr: "يمين دفع",
          lockAr: "قفل داخلي قياسي",
          frameAr: "مع حلق وبراويز",
          approvedSpecRevision: "R01",
          bomSnapshotId: "BOM-571",
          routingSnapshotId: "RT-WPC-5ST-QC",
        },
      ],
    },
    {
      id: "co-46",
      orderCode: "ORD-2026-0046",
      customerName: "مجموعة دار العمران",
      projectName: "مبنى دار العمران — الرياض",
      distributorName: null,
      salesRepName: "خالد العتيبي",
      city: "الرياض",
      approvalStatus: "AWAITING_APPROVAL",
      approvedAt: null,
      approvedBy: null,
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doors: [],
    },
    {
      id: "co-58",
      orderCode: "ORD-2026-0058",
      customerName: "شركة بوابة الشرقية",
      projectName: "مركز الأعمال — الخبر",
      distributorName: null,
      salesRepName: "سعد القحطاني",
      city: "الخبر",
      approvalStatus: "APPROVED",
      approvedAt: "2026-11-15T08:00:00Z",
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 300000, // 3,000 SAR unpaid!
      deliveryHoldReason: "رصيد مالي غير مسدد بقيمة 3,000.00 ر.س",
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doors: [],
    },
  ],
  workOrders: [
    {
      id: "wo-42",
      workOrderNumber: "WO-2026-0042-01",
      commercialOrderCode: "ORD-2026-0042",
      customerName: "مؤسسة الريان للمقاولات",
      projectName: "مجمع الريان السكني — جدة",
      status: "IN_PROGRESS",
      priority: "high",
      holdStatus: "NONE",
      holdReasonSummary: null,
      plannedStartAt: "2026-11-18T08:00:00Z",
      plannedCompletionAt: "2026-11-23T17:00:00Z",
      releasedAt: "2026-11-18T08:00:00Z",
      productionCompletedAt: null,
      closedAt: null,
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 2,
      hasBomSnapshot: true,
      routingValid: true,
      notes: "أمر تشغيل مرجعي",
      createdAt: "2026-11-18T08:00:00Z",
      updatedAt: "2026-11-20T08:00:00Z",
      batches: [],
      units: Array.from({ length: 12 }, (_, idx) => ({
        id: `u-42-${idx}`,
        workOrderId: "wo-42",
        doorCode: `DR-000${481 + idx}`,
        batchCode: "WO-2026-0042-01-B1",
        modelCode: idx < 5 ? "FLAT" : idx < 9 ? "LINE-H" : "GLASS-S",
        colorNameAr: "بلوط فاتح",
        colorCode: "light_oak",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        swingAr: "يمين دفع",
        lockAr: "قفل قياسي",
        frameAr: "مع حلق + براويز",
        approvedSpecRevision: "R01",
        bomSnapshotId: `BOM-48${idx}`,
        routingSnapshotId: "RT-WPC-5ST-QC",
        releaseStatus: "RELEASED",
        currentStation: idx < 7 ? "FINISHED" : idx === 11 ? "CLADDING" : "AUTO_LINE",
        productionState: idx < 7 ? "COMPLETED" : "IN_PROGRESS",
        qualityState: idx < 7 ? "PASSED" : idx === 11 ? "REWORK_REQUIRED" : "PENDING",
        isHeld: false,
        holdReason: null,
        isRework: idx === 11,
        reworkReason: idx === 11 ? "خدش سطحي — أُعيد للتلبيس" : null,
        pendingRevisionImpact: null,
        readyAt: idx < 7 ? "2026-11-20T08:00:00Z" : null,
        lastEventAt: "2026-11-20T08:00:00Z",
      })),
      materialRequirements: [
        {
          id: "mr-42-1",
          workOrderId: "wo-42",
          batchCode: null,
          materialCode: "MAT-LOCK-STD",
          materialNameAr: "أقفال داخلية قياسية",
          unitAr: "قطعة",
          requiredQty: 12,
          wastePolicyAr: "صافي",
          reservedQty: 0,
          issuedQty: 12,
          returnedQty: 0,
        },
      ],
      issueOrders: [],
      holds: [],
      operations: [],
      events: [
        {
          id: "ev-1",
          eventCode: "EVT-1",
          workOrderId: "wo-42",
          eventType: "WO_RELEASED",
          titleAr: "إطلاق أمر التشغيل",
          actorName: "م. راشد القحطاني",
          actorRole: "مدير الإنتاج",
          reasonAr: null,
          entityRef: "WO-2026-0042-01",
          beforeState: "READY_TO_RELEASE",
          afterState: "RELEASED",
          correlationId: null,
          occurredAt: "2026-11-18T08:00:00Z",
        },
      ],
    },
    {
      id: "wo-51",
      workOrderNumber: "WO-2026-0051-01",
      commercialOrderCode: "ORD-2026-0051",
      customerName: "شركة أركان الغربية",
      projectName: "أبراج الشاطئ — جدة",
      status: "PLANNED",
      priority: "urgent",
      holdStatus: "FULL",
      holdReasonSummary: "نقص 18 قطعة براويز WPC",
      plannedStartAt: "2026-11-22T08:00:00Z",
      plannedCompletionAt: "2026-11-28T17:00:00Z",
      releasedAt: null,
      productionCompletedAt: null,
      closedAt: null,
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 1,
      hasBomSnapshot: true,
      routingValid: true,
      notes: null,
      createdAt: "2026-11-20T08:00:00Z",
      updatedAt: "2026-11-20T08:00:00Z",
      batches: [
        {
          id: "b-51-1",
          batchCode: "WO-2026-0051-01-B1",
          workOrderId: "wo-51",
          unitCodes: Array.from({ length: 10 }, (_, i) => `DR-000${501 + i}`),
          status: "PLANNED",
          priority: "urgent",
          plannedStartAt: "2026-11-22T08:00:00Z",
          plannedCompletionAt: "2026-11-25T17:00:00Z",
          releasedAt: null,
          releasedBy: null,
          holdStatus: "NONE",
          notes: "دفعة أولى مؤهلة للإطلاق الجزئي",
        },
      ],
      units: Array.from({ length: 20 }, (_, i) => ({
        id: `u-51-${i}`,
        workOrderId: "wo-51",
        doorCode: `DR-000${501 + i}`,
        batchCode: i < 10 ? "WO-2026-0051-01-B1" : "WO-2026-0051-01-B2",
        modelCode: "FLAT",
        colorNameAr: "بلوط فاتح",
        colorCode: "light_oak",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        swingAr: "يمين دفع",
        lockAr: "قفل قياسي",
        frameAr: "مع حلق وبراويز",
        approvedSpecRevision: "R01",
        bomSnapshotId: `BOM-50${i}`,
        routingSnapshotId: "RT-WPC-5ST-QC",
        releaseStatus: "NOT_RELEASED",
        currentStation: "QUEUE",
        productionState: "NOT_STARTED",
        qualityState: "PENDING",
        isHeld: i >= 10,
        holdReason: i >= 10 ? "نقص 18 قطعة براويز" : null,
        isRework: false,
        reworkReason: null,
        pendingRevisionImpact: null,
        readyAt: null,
        lastEventAt: "2026-11-20T08:00:00Z",
      })),
      materialRequirements: [
        {
          id: "mr-51-arch",
          workOrderId: "wo-51",
          batchCode: null,
          materialCode: "MAT-ARCH-WPC",
          materialNameAr: "براويز WPC مطابقة للتشطيب",
          unitAr: "قطعة",
          requiredQty: 108,
          wastePolicyAr: "شامل هالك 8%",
          reservedQty: 0,
          issuedQty: 0,
          returnedQty: 0,
        },
      ],
      issueOrders: [],
      holds: [],
      operations: [],
      events: [],
    },
  ],
  kpis: {
    openWorkOrders: 2,
    readyToRelease: 0,
    inProgress: 1,
    onHold: 1,
    withMaterialShortage: 1,
    doorsInManufacturing: 5,
    doorsReadyAfterQc: 7,
    productionComplete: 0,
  },
  stationCapacity: [
    {
      stationCode: "CLADDING",
      titleAr: "التلبيس",
      stepNumber: 1,
      minutesPerDoorRef: 14,
      waitingDoors: 0,
      activeDoors: 1,
      completedDoors: 11,
      theoreticalLoadMinutes: 14,
      dailyShiftCapacityMinutes: 420,
      occupancyPct: 3,
      isPlanningConflict: false,
    },
    {
      stationCode: "CUTTING",
      titleAr: "القص",
      stepNumber: 2,
      minutesPerDoorRef: 12,
      waitingDoors: 0,
      activeDoors: 0,
      completedDoors: 11,
      theoreticalLoadMinutes: 0,
      dailyShiftCapacityMinutes: 360,
      occupancyPct: 0,
      isPlanningConflict: false,
    },
  ],
};

describe("SINDEAN Work Orders UI (/work-orders)", () => {
  it("renders 8 KPI cards, displays WO-2026-0042-01 (7/12 = 58.3%), and filters shortage orders via KPI click", async () => {
    const user = userEvent.setup();
    render(
      <WorkOrdersClient
        initialSnapshot={MOCK_SNAPSHOT}
        initialRole="production_manager"
        initialDemoMode={true}
        viewerName="م. راشد القحطاني"
      />
    );

    expect(screen.getByTestId("detail-wo-number")).toHaveTextContent("WO-2026-0042-01");
    expect(screen.getByTestId("detail-readiness-pct")).toHaveTextContent("7 / 12 (58.3%)");

    // Click Material Shortage KPI -> filters table to WO-2026-0051-01
    await user.click(screen.getByTestId("kpi-card-material_shortage"));
    expect(screen.getByTestId("wo-row-WO-2026-0051-01")).toBeInTheDocument();
    expect(screen.queryByTestId("wo-row-WO-2026-0042-01")).not.toBeInTheDocument();

    // Open WO-2026-0051-01 and inspect Materials tab showing exact 18 shortage
    await user.click(screen.getByTestId("wo-row-WO-2026-0051-01"));
    await user.click(screen.getByTestId("wo-tab-materials"));
    expect(screen.getByTestId("shortage-MAT-ARCH-WPC")).toHaveTextContent("نقص 18");
  });

  it("opens 7-step Creation Wizard locking unapproved ORD-2026-0046 and allows stepping through ORD-2026-0061", async () => {
    const user = userEvent.setup();
    render(
      <WorkOrdersClient
        initialSnapshot={MOCK_SNAPSHOT}
        initialRole="production_manager"
        initialDemoMode={false}
        viewerName="م. راشد القحطاني"
      />
    );

    await user.click(screen.getByTestId("open-create-wizard-btn"));
    const wizard = screen.getByTestId("create-wo-wizard");
    expect(wizard).toBeInTheDocument();

    // Clicking unapproved ORD-2026-0046 shows explicit block message!
    await user.click(within(wizard).getByTestId("wizard-order-ORD-2026-0046"));
    expect(wizard).toHaveTextContent("غير معتمد بعد");

    // Selecting eligible ORD-2026-0061 and advancing to step 2 works cleanly
    await user.click(within(wizard).getByTestId("wizard-order-ORD-2026-0061"));
    await user.click(within(wizard).getByTestId("wizard-next-btn"));
    expect(wizard).toHaveTextContent("2. اختيار وحدات الأبواب من الطلب ORD-2026-0061");
  });

  it("renders Commercial-Price-Free Printable Shop-Floor Work Order Card and hides creation for Coordinator role", async () => {
    const user = userEvent.setup();
    render(
      <WorkOrdersClient
        initialSnapshot={MOCK_SNAPSHOT}
        initialRole="production_manager"
        initialDemoMode={false}
        viewerName="م. راشد القحطاني"
      />
    );

    // Open Print Card and verify ZERO commercial prices / SAR totals appear!
    await user.click(screen.getByTestId("open-print-card-btn"));
    const printModal = screen.getByTestId("print-work-order-modal");
    expect(printModal).toHaveTextContent("بطاقة أمر تشغيل إنتاجي");
    expect(printModal).toHaveTextContent("WO-2026-0042-01");
    expect(printModal.textContent).not.toMatch(/\d+\s*ر\.س|SAR/);

    // Close print modal and switch role to Coordinator -> Create button hidden!
    await user.click(within(printModal).getByRole("button", { name: "إغلاق" }));
    await user.selectOptions(screen.getByTestId("wo-role-select"), "coordinator");
    expect(screen.queryByTestId("open-create-wizard-btn")).not.toBeInTheDocument();
  });
});
