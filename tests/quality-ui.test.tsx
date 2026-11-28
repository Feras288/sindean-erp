// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QualityWorkspaceClient } from "@/components/quality/QualityWorkspaceClient";
import { DEFECT_REASON_MAP } from "@/domain/quality/config";
import { buildReworkRouteSteps } from "@/domain/quality/engine";
import {
  QUALITY_SCHEMA_VERSION,
  type QualityDefectDto,
  type QualityInspectionDto,
  type QualityReworkPlanDto,
  type QualityWorkspaceResponse,
} from "@/domain/quality/types";
import { buildSeededProductionBoardDoors } from "../prisma/seed-production-board";
import { buildSeededQualityDataset } from "../prisma/seed-quality";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function buildMockWorkspace(
  restricted = false
): QualityWorkspaceResponse {
  const fixedNow = new Date("2026-11-24T12:00:00.000Z");
  if (restricted) {
    return {
      schemaVersion: QUALITY_SCHEMA_VERSION,
      generatedAt: fixedNow.toISOString(),
      role: "customer",
      restrictedExternalRole: true,
      doors: [],
      inspections: [],
      defects: [],
      reworkPlans: [],
      events: [],
    };
  }

  const doors = buildSeededProductionBoardDoors(fixedNow).map((d, i) => ({
    ...d,
    id: `d-${i + 1}`,
  }));
  const specs = buildSeededQualityDataset(fixedNow);
  const inspections: QualityInspectionDto[] = [];
  const defects: QualityDefectDto[] = [];
  const reworkPlans: QualityReworkPlanDto[] = [];
  let seq = 1;

  for (const s of specs) {
    const iso = new Date(
      fixedNow.getTime() - (s.minutesAgoOverride ?? s.daysAgo * 1440) * 60_000
    ).toISOString();
    const inspDefs: QualityDefectDto[] = (s.defects ?? []).map((d) => {
      const m = DEFECT_REASON_MAP[d.reasonCode]!;
      const dto: QualityDefectDto = {
        id: `def-${seq}`,
        defectCode: `DEF-${seq++}`,
        inspectionCode: s.inspectionCode,
        doorCode: s.doorCode,
        orderCode: s.orderCode,
        modelCode: s.modelCode,
        colorCode: s.colorCode,
        checkType: d.checkType,
        reasonCode: d.reasonCode,
        reasonDescriptionAr: m.labelAr,
        suggestedResponsibleStation: m.suggestedResponsibleStation,
        responsibleStation: d.responsibleStation ?? m.suggestedResponsibleStation,
        attributionOverrideReason: null,
        suggestedReturnStation: m.suggestedReturnStation,
        returnStation: d.returnStation ?? m.suggestedReturnStation,
        requiresEngineeringRevision: false,
        photoMetadata: null,
        notesAr: d.notesAr ?? null,
        source: "SEEDED",
        createdAt: iso,
      };
      defects.push(dto);
      return dto;
    });

    if (s.reworkPlan) {
      reworkPlans.push({
        id: `rp-${s.reworkPlan.reworkPlanCode}`,
        reworkPlanCode: s.reworkPlan.reworkPlanCode,
        doorCode: s.doorCode,
        orderCode: s.orderCode,
        sourceInspectionCode: s.inspectionCode,
        status: s.reworkPlan.status,
        targetStation: s.reworkPlan.targetStation,
        requiredOperations: buildReworkRouteSteps(s.reworkPlan.targetStation),
        completedOperations: s.reworkPlan.completedOperations,
        affectedDefectCodes: inspDefs.map((x) => x.defectCode),
        responsibleStations: Array.from(
          new Set(inspDefs.map((x) => x.responsibleStation))
        ),
        reasonAr: s.reworkPlan.reasonAr,
        overrideWarningAccepted: false,
        approvedBy: s.reworkPlan.approvedBy,
        approvedAt: s.reworkPlan.approvedBy ? iso : null,
        startedAt: null,
        completedAt: s.reworkPlan.status === "COMPLETED" ? iso : null,
        source: "SEEDED",
        createdAt: iso,
      });
    }

    inspections.push({
      id: `i-${s.inspectionCode}`,
      inspectionCode: s.inspectionCode,
      doorCode: s.doorCode,
      orderCode: s.orderCode,
      customerName: s.customerName,
      modelCode: s.modelCode,
      colorCode: s.colorCode,
      colorNameAr: s.colorCode,
      attemptNumber: s.attemptNumber,
      inspectionType: s.inspectionType,
      status: s.result,
      inspectorId: s.inspectorId,
      inspectorName: s.inspectorName,
      specVersion: s.specVersion,
      queueEnteredAt: iso,
      startedAt: iso,
      completedAt: iso,
      result: s.result,
      checklist: [],
      defects: inspDefs,
      summaryNoteAr: s.summaryNoteAr,
      linkedReworkPlanCode: s.reworkPlan?.reworkPlanCode ?? null,
      source: "SEEDED",
    });
  }

  return {
    schemaVersion: QUALITY_SCHEMA_VERSION,
    generatedAt: fixedNow.toISOString(),
    role: "production_manager",
    restrictedExternalRole: false,
    doors,
    inspections,
    defects,
    reworkPlans,
    events: [],
  };
}

describe("SINDEAN Screen 12 — Quality Workspace React UI", () => {
  it("renders FIFO queue with DR-000531 selected, approved door SVG, reinspection context on DR-000564, analytics Pareto & station toggle, and RBAC restriction", () => {
    const ws = buildMockWorkspace(false);
    render(<QualityWorkspaceClient initialWorkspace={ws} />);

    // Default FIFO #1 door DR-000531 selected with SVG & Start button
    expect(screen.getByTestId("selected-door-code").textContent).toBe(
      "DR-000531"
    );
    expect(screen.getByTestId("quality-door-svg")).toBeTruthy();
    expect(screen.getByTestId("btn-start-inspection")).toBeTruthy();

    // Selecting Reinspection door DR-000564 shows prior failed inspection context banner
    fireEvent.click(screen.getByTestId("queue-item-DR-000564"));
    expect(screen.getByTestId("reinspection-context-banner")).toBeTruthy();

    // Switch to Tab 2: Rework Analytics -> Pareto SVG, Station Attribution/Rework toggle, Weekly Trend SVG
    fireEvent.click(screen.getByTestId("tab-rework-analytics"));
    expect(screen.getByTestId("quality-analytics-tab")).toBeTruthy();
    expect(screen.getByTestId("pareto-svg")).toBeTruthy();
    expect(screen.getByTestId("weekly-trend-svg")).toBeTruthy();

    // Toggle station metric mode between attributed defects & rework starts
    fireEvent.click(screen.getByTestId("station-metric-rework-starts"));
    expect(screen.getByTestId("station-row-CUTTING")).toBeTruthy();

    // Clean render of restricted external role view
    cleanup();
    render(<QualityWorkspaceClient initialWorkspace={buildMockWorkspace(true)} />);
    expect(screen.getByTestId("quality-restricted-view")).toBeTruthy();
  });
});
