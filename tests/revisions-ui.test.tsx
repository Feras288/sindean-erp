import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RevisionsWorkspaceClient } from "@/components/revisions/RevisionsWorkspaceClient";
import { buildSeededRevisionContexts } from "../prisma/seed-revisions";
import type {
  EngineeringRevisionDto,
  RevisionsWorkspaceResponse,
} from "@/domain/revisions/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/revisions",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

function buildMockWorkspace(includeDraftR03 = false): RevisionsWorkspaceResponse {
  const { orders, revisions } = buildSeededRevisionContexts(
    new Date("2026-11-22T20:00:00Z")
  );
  const ord42 = orders.find((o) => o.orderCode === "ORD-2026-0042")!;
  const dr488 = ord42.doors.find((d) => d.doorId === "DR-000488")!;

  const draftR03: EngineeringRevisionDto = {
    revisionKey: "ORD-2026-0042::R03",
    orderCode: "ORD-2026-0042",
    revisionCode: "R03",
    status: "DRAFT",
    changeCategoryAr: "تعديل المقاسات الإنشائية",
    reasonAr: "توسعة عرض الباب DR-000488 من 900 إلى 1000 مم",
    createdBy: "أ. ريم الشهري",
    createdByRole: "منسق الطلبات",
    createdAt: new Date().toISOString(),
    submittedAt: null,
    evaluatedBy: null,
    evaluatedAt: null,
    decidedBy: null,
    decidedAt: null,
    baseSpecVersion: "SPEC-V2",
    resultingSpecVersion: null,
    affectedDoorIds: ["DR-000488"],
    beforeConfigs: { "DR-000488": { ...dr488.configuration } },
    proposedConfigs: { "DR-000488": { ...dr488.configuration } },
    doorTreatments: {},
    customerAck: { required: false, confirmed: false, confirmedBy: null, confirmedAt: null, noteAr: null },
    historicalSummary: null,
    returnOrRejectReasonAr: null,
    auditEvents: [],
  };

  return {
    generatedAt: new Date("2026-11-22T20:00:00Z").toISOString(),
    role: "coordinator",
    availableOrders: orders.map((o) => ({
      orderCode: o.orderCode,
      customerName: o.customer.name,
      orderStatus: o.orderStatus,
      activeSpecVersion: o.activeSpecVersion,
      doorsCount: o.doors.length,
      revisionsCount: o.orderCode === "ORD-2026-0042" ? 2 : 0,
    })),
    order: ord42,
    revisions: includeDraftR03 ? [...revisions, draftR03] : revisions,
  };
}

describe("SINDEAN Screen 08 Engineering Revisions UI (/revisions)", () => {
  it("Scenario 11: renders historical R01 & R02 timeline and displays frozen R01 vs R02 comparison without mutating approved specs", async () => {
    const user = userEvent.setup();
    render(
      <RevisionsWorkspaceClient
        initialWorkspace={buildMockWorkspace(false)}
        initialRole="factory_manager"
        initialRevisionCode="R02"
        initialComparePair={null}
      />
    );

    expect(screen.getByTestId("ecm-order-code")).toHaveTextContent("ORD-2026-0042");
    expect(screen.getByTestId("ecm-active-spec-badge")).toHaveTextContent("SPEC-V2");
    expect(screen.getByTestId("timeline-rev-R01")).toBeInTheDocument();
    expect(screen.getByTestId("timeline-rev-R02")).toBeInTheDocument();

    await user.click(screen.getByTestId("compare-historical-revs-btn"));
    const histView = screen.getByTestId("historical-comparison-view");
    expect(histView).toHaveTextContent("R01");
    expect(histView).toHaveTextContent("R02");
    expect(histView).toHaveTextContent("569.25");
  });

  it("Scenarios 2 & 4: updates live Before/After SVG & Diff Table on 900->1000mm edit and blocks submit on GLASS-S + dark_walnut", async () => {
    const user = userEvent.setup();
    render(
      <RevisionsWorkspaceClient
        initialWorkspace={buildMockWorkspace(true)}
        initialRole="coordinator"
        initialRevisionCode="R03"
        initialComparePair={null}
      />
    );

    // Initially no diffs -> submit button is disabled!
    expect(screen.getByTestId("submit-revision-btn")).toBeDisabled();

    // Edit width 900 -> 1000mm
    const widthInput = screen.getByTestId("edit-width-input");
    await user.clear(widthInput);
    await user.type(widthInput, "1000");

    expect(screen.getByTestId("diff-row-openingWidthMm")).toHaveTextContent("900 مم");
    expect(screen.getByTestId("diff-row-openingWidthMm")).toHaveTextContent("1000 مم");
    expect(screen.getByTestId("submit-revision-btn")).not.toBeDisabled();

    // Scenario 4: Choose GLASS-S + dark_walnut -> blocking error disables submit!
    await user.selectOptions(screen.getByTestId("edit-model-select"), "GLASS-S");
    await user.selectOptions(screen.getByTestId("edit-color-select"), "dark_walnut");
    expect(screen.getByTestId("revision-validation-panel")).toHaveTextContent("الجوز الداكن");
    expect(screen.getByTestId("submit-revision-btn")).toBeDisabled();
  });
});
