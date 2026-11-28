import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { buildSeededProductionBoardDoors } from "../prisma/seed-production-board";
import { DelaysWorkspaceClient } from "@/components/delays/DelaysWorkspaceClient";
import {
  DEFAULT_DELAY_CENTER_CONFIG,
  DELAYS_SCREEN_DESTINATIONS,
} from "@/domain/delays/config";
import { buildRiyadhWeekDays } from "@/domain/delays/engine";
import {
  DELAYS_SCHEMA_VERSION,
  type DelaysWorkspaceResponse,
} from "@/domain/delays/types";

function buildMockWorkspace(restricted = false): DelaysWorkspaceResponse {
  const fixedNow = new Date("2026-11-24T11:30:00.000Z"); // Tue 14:30 Riyadh
  const nowMs = fixedNow.getTime();
  const week = buildRiyadhWeekDays(nowMs, 0);
  const monKey = week.days[1]!.dayKey;

  const doors = restricted
    ? []
    : buildSeededProductionBoardDoors(fixedNow).map((d, i) => ({
        ...d,
        id: `d-${i}`,
        lastScanAt: d.lastScanAt !== undefined ? d.lastScanAt : d.lastProgressAt,
      }));

  return {
    schemaVersion: DELAYS_SCHEMA_VERSION,
    generatedAt: fixedNow.toISOString(),
    role: restricted ? "distributor" : "production_manager",
    restrictedExternalRole: restricted,
    config: DEFAULT_DELAY_CENTER_CONFIG,
    doors,
    scanEvents: [],
    overrunIncidents: restricted
      ? []
      : [
          {
            id: "inc-mon-1",
            incidentCode: "OVR-MON-1",
            doorCode: "DR-000486",
            orderCode: "ORD-2026-0042",
            customerName: "مؤسسة الريان للمقاولات",
            operationId: "OP-MON-CUT-1",
            stationCode: "CUTTING",
            operatorName: "أحمد الحربي",
            isReworkOperation: false,
            expectedDurationMs: 12 * 60_000,
            startedAt: `${monKey}T07:30:00.000Z`,
            closedAt: `${monKey}T07:38:00.000Z`,
            finalOverrunMs: 8 * 60_000,
            status: "CLOSED",
            followUpStatus: "FOLLOWED_UP",
            source: "SEEDED",
          },
          {
            id: "inc-live-571",
            incidentCode: "OVR-LIVE-0571",
            doorCode: "DR-000571",
            orderCode: "ORD-2026-0058",
            customerName: "شركة مدار البناء للمقاولات",
            operationId: "OP-DR-000571-CUTTING",
            stationCode: "CUTTING",
            operatorName: "أحمد الحربي",
            isReworkOperation: false,
            expectedDurationMs: 12 * 60_000,
            startedAt: new Date(nowMs - 8 * 60_000).toISOString(),
            closedAt: null,
            finalOverrunMs: null,
            status: "OPEN",
            followUpStatus: "NEW",
            source: "SEEDED",
          },
        ],
    staleIncidents: [],
    alerts: [],
    notes: [],
    auditEvents: [],
    availableOrders: [
      {
        orderCode: "ORD-2026-0042",
        customerName: "مؤسسة الريان للمقاولات",
        totalDoors: 12,
        readyDoors: 7,
        plannedDeliveryAt: null,
      },
      {
        orderCode: "ORD-2026-0058",
        customerName: "شركة مدار البناء للمقاولات",
        totalDoors: 4,
        readyDoors: 0,
        plannedDeliveryAt: null,
      },
    ],
  };
}

describe("SINDEAN Screen 13 Delays Control Center — React UI Tests", () => {
  it("renders stale policy bar, KPIs, Overrun & Stale tabs, handles Screen 17 notice, opens Door Drawer & Heatmap cell drilldown", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(buildMockWorkspace(false)), { status: 200 })
    );

    render(<DelaysWorkspaceClient initialWorkspace={buildMockWorkspace(false)} />);

    // 1. Stale rule policy bar text visible
    expect(screen.getByTestId("stale-policy-bar")).toHaveTextContent(
      "يُعتبر الباب راكداً بعد"
    );

    // 2. Screen 17 Station Settings link now navigates live to /rules?tab=stations
    const screen17Link = screen.getByTestId("screen-17-settings-link");
    expect(screen17Link).toHaveAttribute(
      "href",
      DELAYS_SCREEN_DESTINATIONS.stationSettingsScreen17.href
    );

    // 3. Default Overrun tab shows DR-000488, DR-000571, DR-000573, DR-000577
    expect(screen.getByTestId("overrun-row-DR-000488")).toBeInTheDocument();
    expect(screen.getByTestId("overrun-row-DR-000571")).toBeInTheDocument();
    expect(screen.getByTestId("overrun-row-DR-000573")).toBeInTheDocument();

    // 4. Switch to Stale tab without reload -> shows DR-000574, DR-000575, DR-000576, DR-000577, DR-000578!
    await user.click(screen.getByTestId("tab-stale"));
    expect(screen.getByTestId("stale-row-DR-000574")).toBeInTheDocument();
    expect(screen.getByTestId("stale-row-DR-000576")).toBeInTheDocument();
    expect(screen.getByTestId("stale-row-DR-000578")).toHaveTextContent(
      "لم يُسجل مسح — الوقت محسوب منذ دخول الموقع."
    );

    // 5. Click DR-000574 row -> opens Door Detail Drawer with ECM revision hold notice!
    await user.click(screen.getByTestId("stale-row-DR-000574"));
    const drawer = screen.getByTestId("door-detail-drawer");
    expect(drawer).toHaveTextContent("DR-000574");
    expect(drawer).toHaveTextContent("ECM-R03");

    // Close drawer with Escape
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("door-detail-drawer")).not.toBeInTheDocument();

    // 6. Scenario 13: Click Monday CUTTING heatmap cell -> shows closed historical incident DR-000486!
    const week = buildRiyadhWeekDays(
      Date.parse("2026-11-24T11:30:00.000Z"),
      0
    );
    const monKey = week.days[1]!.dayKey;
    const monCuttingCell = screen.getByTestId(
      `heatmap-cell-CUTTING-${monKey}`
    );
    await user.click(monCuttingCell);
    const drilldown = screen.getByTestId("heatmap-cell-drilldown");
    expect(within(drilldown).getByText("DR-000486")).toBeInTheDocument();
    expect(drilldown).toHaveTextContent("تاريخية مغلقة");

    // 7. Section 26: Custom date range toggle opens Riyadh custom date filter bar
    await user.click(screen.getByTestId("heatmap-custom-range-toggle"));
    expect(screen.getByTestId("heatmap-custom-range-bar")).toBeInTheDocument();

    // 8. Section 15: Settings modal exposes editable Overrun & Stale severity rules
    await user.click(within(screen.getByTestId("stale-policy-bar")).getByRole("button", { name: "تعديل" }));
    const settingsModal = screen.getByTestId("delay-settings-modal");
    expect(settingsModal).toHaveTextContent("قواعد تصنيف الخطورة القابلة للتعديل");
    expect(within(settingsModal).getByLabelText(/حرج: نسبة التجاوز/)).toHaveValue(100);
  });

  it("renders strict RBAC restriction panel when server returns restrictedExternalRole=true", () => {
    render(<DelaysWorkspaceClient initialWorkspace={buildMockWorkspace(true)} />);
    expect(screen.getByTestId("restricted-role-view")).toHaveTextContent(
      "وصول مقيد"
    );
    expect(screen.queryByTestId("overrun-table")).not.toBeInTheDocument();
  });
});
