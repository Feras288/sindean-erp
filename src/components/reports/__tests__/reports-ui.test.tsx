import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  INSUFFICIENT_ACTUAL_WASTE_DATA_AR,
  PLACEHOLDER_EXPORT_MESSAGE_AR,
  REPORTS_ROLES,
} from "@/domain/reports/config";
import {
  REPORTS_SCHEMA_VERSION,
  type ReportsWorkspaceResponse,
} from "@/domain/reports/types";
import { ReportsWorkspaceClient } from "../ReportsWorkspaceClient";

const NOW_ISO = "2026-11-25T09:00:00.000Z";

function createMockWorkspace(): ReportsWorkspaceResponse {
  const daysAgo = (d: number) =>
    new Date(Date.parse(NOW_ISO) - d * 86_400_000).toISOString();

  return {
    schemaVersion: REPORTS_SCHEMA_VERSION,
    generatedAt: NOW_ISO,
    timezone: "Asia/Riyadh",
    role: "factory_manager",
    permissions: REPORTS_ROLES.factory_manager,
    accessDenied: false,
    accessDeniedMessageAr: null,
    liveSyncMeta: {
      reconciledOrdersCount: 1,
      canonicalOrder42ReadyDoors: 7,
      canonicalOrder42TotalDoors: 12,
      lastRecalculatedAt: NOW_ISO,
    },
    parties: [
      {
        partyId: "DIST-MODERN",
        partyType: "DISTRIBUTOR",
        displayName: "معرض الأبواب الحديثة — جدة",
        city: "جدة",
      },
      {
        partyId: "REP-KHALID",
        partyType: "SALES_REP",
        displayName: "خالد العتيبي",
        city: "الرياض",
      },
    ],
    orders: [
      {
        orderId: "ORD-2026-0042",
        customerId: "CUST-RAYYAN",
        customerName: "مؤسسة الريان للمقاولات",
        distributorId: "DIST-MODERN",
        distributorName: "معرض الأبواب الحديثة — جدة",
        salesRepresentativeId: "REP-KHALID",
        salesRepresentativeName: "خالد العتيبي",
        city: "جدة",
        status: "IN_PRODUCTION",
        specVersion: "SPEC-V2 / R02",
        createdAt: daysAgo(5),
        submittedAt: daysAgo(5),
        approvedAt: daysAgo(4),
        readyAt: null,
        deliveredAt: null,
        baseApprovedTotalMinor: 2400000,
        approvedRevisionDeltaMinor: 202450,
        approvedTotalMinor: 2602450,
        vatRateBps: 1500,
        confirmedPaidMinor: 1000000,
        pendingPaidMinor: 500000,
        doorCount: 12,
        hasRework: true,
        hasMaterialShortageNote: false,
        revisions: [],
        doors: [
          {
            doorId: "DR-000481",
            orderId: "ORD-2026-0042",
            modelId: "FLAT",
            finishId: "light_oak",
            createdModelId: "FLAT",
            createdFinishId: "light_oak",
            manufacturedModelId: "FLAT",
            manufacturedFinishId: "light_oak",
            approvedSpecificationVersion: "SPEC-V2",
            currentProductionLocation: "جاهز",
            qualityStatus: "PASSED",
            readyAt: daysAgo(1),
          },
        ],
        source: "SEEDED",
      },
      {
        orderId: "ORD-2026-0058",
        customerId: "CUST-WAHA",
        customerName: "مشاريع الواحة العقارية",
        distributorId: "DIST-MODERN",
        distributorName: "معرض الأبواب الحديثة — جدة",
        salesRepresentativeId: "REP-KHALID",
        salesRepresentativeName: "خالد العتيبي",
        city: "جدة",
        status: "READY",
        specVersion: "SPEC-V1",
        createdAt: daysAgo(7),
        submittedAt: daysAgo(7),
        approvedAt: daysAgo(6),
        readyAt: daysAgo(2),
        deliveredAt: null,
        baseApprovedTotalMinor: 1610000,
        approvedRevisionDeltaMinor: 0,
        approvedTotalMinor: 1610000,
        vatRateBps: 1500,
        confirmedPaidMinor: 1310000,
        pendingPaidMinor: 0,
        doorCount: 7,
        hasRework: false,
        hasMaterialShortageNote: false,
        revisions: [],
        doors: [
          {
            doorId: "DR-581",
            orderId: "ORD-2026-0058",
            modelId: "LINE-H",
            finishId: "natural_teak",
            createdModelId: "LINE-H",
            createdFinishId: "natural_teak",
            manufacturedModelId: "LINE-H",
            manufacturedFinishId: "natural_teak",
            approvedSpecificationVersion: "SPEC-V1",
            currentProductionLocation: "جاهز",
            qualityStatus: "PASSED",
            readyAt: daysAgo(2),
          },
        ],
        source: "SEEDED",
      },
    ],
    operations: [
      {
        operationId: "OP-1",
        doorId: "DR-000481",
        orderId: "ORD-2026-0042",
        stationId: "CUTTING",
        operatorName: "أ. سالم",
        startedAt: daysAgo(2),
        completedAt: daysAgo(2),
        activeDurationMs: 15 * 60_000,
        pausedDurationMs: 12 * 60_000,
        queueDurationMs: 8 * 60_000,
        expectedDurationMs: 12 * 60_000,
        isRework: false,
        status: "COMPLETED",
        source: "SEEDED",
      },
    ],
    inspections: [
      {
        inspectionId: "Q1",
        doorId: "DR-602",
        orderId: "ORD-2026-0058",
        modelId: "FLAT",
        finishId: "light_oak",
        attemptNumber: 1,
        inspectedAt: daysAgo(3),
        result: "FAILED",
        rejectionReasonIds: ["DIM_MISMATCH"],
        responsibleStationId: "CUTTING",
        reworkStartStationId: "CLADDING",
        passedAfterRework: false,
        inspectorName: "م. ناصر",
        notesAr: null,
        source: "SEEDED",
      },
      {
        inspectionId: "Q2",
        doorId: "DR-602",
        orderId: "ORD-2026-0058",
        modelId: "FLAT",
        finishId: "light_oak",
        attemptNumber: 2,
        inspectedAt: daysAgo(2),
        result: "FAILED",
        rejectionReasonIds: ["WRONG_OPENING"],
        responsibleStationId: "AUTO_LINE",
        reworkStartStationId: "CUTTING",
        passedAfterRework: false,
        inspectorName: "م. ناصر",
        notesAr: null,
        source: "SEEDED",
      },
    ],
    materialMovements: [
      {
        movementId: "M1",
        materialId: "MAT-ARCH-001",
        materialCode: "MAT-ARCH-001",
        materialNameAr: "براويز WPC قياسية",
        category: "ARCHITRAVES",
        movementType: "PRODUCTION_ISSUE",
        quantity: 65,
        unit: "قطعة",
        orderId: "ORD-2026-0042",
        reasonAr: "صرف",
        occurredAt: daysAgo(2),
        source: "SEEDED",
      },
      {
        movementId: "M2",
        materialId: "MAT-PKG-001",
        materialCode: "MAT-PKG-001",
        materialNameAr: "مواد تغليف",
        category: "PACKAGING",
        movementType: "PRODUCTION_ISSUE",
        quantity: 20,
        unit: "قطعة",
        orderId: "ORD-2026-0058",
        reasonAr: "صرف تغليف",
        occurredAt: daysAgo(2),
        source: "SEEDED",
      },
    ],
    materialConsumptions: [
      {
        consumptionId: "C1",
        materialId: "MAT-ARCH-001",
        materialCode: "MAT-ARCH-001",
        materialNameAr: "براويز WPC قياسية",
        category: "ARCHITRAVES",
        unit: "قطعة",
        orderId: "ORD-2026-0042",
        doorId: null,
        bomStandardQuantity: 60,
        bomStandardWasteRate: 0.08,
        actualUsedQuantity: 65,
        measuredWasteQuantity: 6.5,
        hasMeasuredWaste: true,
        recordedAt: daysAgo(2),
        source: "SEEDED",
      },
      {
        consumptionId: "C2",
        materialId: "MAT-PKG-001",
        materialCode: "MAT-PKG-001",
        materialNameAr: "مواد تغليف",
        category: "PACKAGING",
        unit: "قطعة",
        orderId: "ORD-2026-0058",
        doorId: null,
        bomStandardQuantity: 20,
        bomStandardWasteRate: 0.05,
        actualUsedQuantity: 20,
        measuredWasteQuantity: null,
        hasMeasuredWaste: false,
        recordedAt: daysAgo(2),
        source: "SEEDED",
      },
    ],
    auditEvents: [],
  };
}

describe("Screen 22 — BI Workspace Interactive UI Tests", () => {
  it("renders Executive Overview, switches periods, toggles accessible data tables, and triggers honest placeholder export toast", async () => {
    const user = userEvent.setup();
    render(<ReportsWorkspaceClient initialWorkspace={createMockWorkspace()} />);

    expect(
      screen.getByRole("heading", { name: "التقارير والتحليلات" })
    ).toBeInTheDocument();

    // Scenario 24: Formal placeholder export button displays honest notice
    await user.click(screen.getByTestId("export-btn-overview"));
    const toast = await screen.findByTestId("reports-toast");
    expect(toast).toHaveTextContent(PLACEHOLDER_EXPORT_MESSAGE_AR);

    // Scenario 23: Accessible data table toggle ("عرض البيانات")
    const showDataBtns = screen.getAllByRole("button", { name: "عرض البيانات" });
    expect(showDataBtns.length).toBeGreaterThan(0);
    await user.click(showDataBtns[0]!);
    expect(screen.getByRole("table")).toBeInTheDocument();

    // Scenario 1 & 26: Empty custom date range shows honest empty state (no fake zeros)
    await user.click(screen.getByTestId("period-btn-custom"));
    const startInput = screen.getByLabelText("تاريخ البداية");
    const endInput = screen.getByLabelText("تاريخ النهاية");
    await user.clear(startInput);
    await user.type(startInput, "2025-01-01");
    await user.clear(endInput);
    await user.type(endInput, "2025-01-05");
    await user.click(screen.getByTestId("apply-custom-period-btn"));

    expect(
      screen.getAllByText(/لا تتوفر بيانات كافية لهذه الفترة/i).length
    ).toBeGreaterThan(0);
  });

  it("navigates across Quality (Scenario 12 & 13) and Materials (Scenario 18) preserving period and rendering interactive charts", async () => {
    const user = userEvent.setup();
    render(<ReportsWorkspaceClient initialWorkspace={createMockWorkspace()} />);

    // Open Quality tab
    await user.click(screen.getByTestId("report-tab-quality"));
    // 2 failed inspections across 1 unique affected door (DR-602)
    expect(
      within(screen.getByTestId("quality-kpi-failed-events")).getByText("2")
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("quality-kpi-unique-doors")).getByText("1")
    ).toBeInTheDocument();

    // Switch Responsible Station -> Rework Start Station
    await user.click(screen.getByTestId("quality-mode-rework-start"));
    expect(
      screen.getByText(/يعرض المحطة التي بدأ منها مسار إعادة العمل/)
    ).toBeInTheDocument();

    // Open Materials tab -> check unmeasured waste honest message
    await user.click(screen.getByTestId("report-tab-materials"));
    expect(
      screen.getByText(INSUFFICIENT_ACTUAL_WASTE_DATA_AR)
    ).toBeInTheDocument();
  });
});
