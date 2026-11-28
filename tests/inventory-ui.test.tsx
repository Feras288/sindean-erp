import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { buildSeededInventoryData } from "../prisma/seed-inventory";
import { InventoryWorkspaceClient } from "@/components/inventory/InventoryWorkspaceClient";
import { DEFAULT_INVENTORY_CONFIG } from "@/domain/inventory/config";
import {
  buildPublicFilmAvailabilityList,
  computeAllMaterialBalances,
  computeFilmAvailabilities,
} from "@/domain/inventory/engine";
import {
  INVENTORY_SCHEMA_VERSION,
  type InventoryAuditEventDto,
  type InventoryIssueOrderDto,
  type InventoryIssueOrderItemDto,
  type InventoryMaterialCatalogDto,
  type InventoryReservationEventDto,
  type InventoryStockMovementDto,
  type InventoryWorkspaceResponse,
} from "@/domain/inventory/types";

function buildMockWorkspace(restricted = false): InventoryWorkspaceResponse {
  const fixedNow = new Date("2026-11-24T12:00:00.000Z");
  const raw = buildSeededInventoryData(fixedNow);

  const materials: InventoryMaterialCatalogDto[] = raw.materials.map((m) => ({
    ...m,
    category: m.category as InventoryMaterialCatalogDto["category"],
    unitKind: m.unitKind as InventoryMaterialCatalogDto["unitKind"],
    visualPattern: (m.visualPattern as InventoryMaterialCatalogDto["visualPattern"]) ?? null,
    source: "SEEDED",
    createdAt: fixedNow.toISOString(),
    updatedAt: fixedNow.toISOString(),
  }));
  const stockMovements: InventoryStockMovementDto[] = raw.stockMovements.map((m) => ({
    ...m,
    movementType: m.movementType as InventoryStockMovementDto["movementType"],
    legacyInterpretation: null,
    source: "SEEDED",
    createdAt: m.createdAt.toISOString(),
  }));
  const reservationEvents: InventoryReservationEventDto[] = raw.reservationEvents.map((r) => ({
    ...r,
    eventType: r.eventType as InventoryReservationEventDto["eventType"],
    source: "SEEDED",
    createdAt: r.createdAt.toISOString(),
  }));
  const issueOrders: InventoryIssueOrderDto[] = raw.issueOrders.map((io) => ({
    ...io,
    cancelledAt: io.cancelledAt ? io.cancelledAt.toISOString() : null,
    items: io.itemsJson as unknown as InventoryIssueOrderItemDto[],
    source: "SEEDED",
    createdAt: io.createdAt.toISOString(),
    updatedAt: fixedNow.toISOString(),
  }));
  const auditEvents: InventoryAuditEventDto[] = raw.auditEvents.map((a) => ({
    ...a,
    details: (a.detailsJson as Record<string, unknown>) ?? null,
    source: "SEEDED",
    occurredAt: a.occurredAt.toISOString(),
  }));

  const { balances } = computeAllMaterialBalances({
    materials,
    stockMovements,
    reservationEvents,
  });
  const films = computeFilmAvailabilities(balances);
  const publicFilmAvailability = buildPublicFilmAvailabilityList(
    films,
    DEFAULT_INVENTORY_CONFIG
  );

  return {
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    generatedAt: fixedNow.toISOString(),
    role: restricted ? "distributor" : "warehouse_manager",
    restrictedExternalRole: restricted,
    config: DEFAULT_INVENTORY_CONFIG,
    materials: restricted ? [] : materials,
    stockMovements: restricted ? [] : stockMovements,
    reservationEvents: restricted ? [] : reservationEvents,
    issueOrders: restricted ? [] : issueOrders,
    stocktakeAdjustments: [],
    auditEvents: restricted ? [] : auditEvents,
    publicFilmAvailability,
  };
}

describe("SINDEAN Screen 14 Inventory Control Center — React UI Tests", () => {
  it("renders KPI overview, shortage alerts banner, materials table, Material Detail Drawer, Films Swatches + GLASS-S checker, Append-Only Ledger (no delete/edit), and Issue Order Drawer", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(buildMockWorkspace(false)), { status: 200 })
    );

    render(<InventoryWorkspaceClient initialWorkspace={buildMockWorkspace(false)} />);

    // 1. Overview KPIs & Shortage Banner
    expect(screen.getByTestId("kpi-active-materials")).toHaveTextContent("14");
    expect(screen.getByTestId("shortage-alerts-banner")).toHaveTextContent("MAT-ARCH-001");

    // 2. Materials table exact derived cells
    expect(screen.getByTestId("cell-onhand-MAT-LOCK-001")).toHaveTextContent("120");
    expect(screen.getByTestId("cell-reserved-MAT-LOCK-001")).toHaveTextContent("35");
    expect(screen.getByTestId("cell-available-MAT-LOCK-001")).toHaveTextContent("85");

    // 3. Open Material Details Drawer & close via Escape
    await user.click(screen.getByTestId("material-row-MAT-ARCH-001"));
    const drawer = screen.getByTestId("material-detail-drawer");
    expect(within(drawer).getByTestId("drawer-onhand-val")).toHaveTextContent("150");
    expect(within(drawer).getByTestId("drawer-available-val")).toHaveTextContent("0");
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("material-detail-drawer")).not.toBeInTheDocument();

    // 4. Switch to Tab 2: Decorative Films & verify swatches + GLASS-S incompatibility checker
    await user.click(screen.getByTestId("inventory-tab-films"));
    expect(screen.getByTestId("film-status-MAT-FILM-LO02")).toHaveTextContent(
      "متوفر للطلبات الجديدة"
    );
    expect(screen.getByTestId("film-status-MAT-FILM-DW05")).toHaveTextContent(
      "غير متاح حالياً للطلبات الجديدة"
    );
    await user.selectOptions(screen.getByTestId("sim-film-select"), "MAT-FILM-DW05");
    await user.selectOptions(screen.getByTestId("sim-model-select"), "GLASS-S");
    expect(screen.getByTestId("sim-sufficiency-result")).toHaveTextContent(
      "تعارض هندسي مستقل عن المخزون"
    );

    // 5. Switch to Tab 3: Append-Only Ledger -> verify ZERO edit/delete buttons & open read-only detail modal
    await user.click(screen.getByTestId("inventory-tab-ledger"));
    expect(screen.queryByText("حذف الحركة")).not.toBeInTheDocument();
    expect(screen.queryByText("تعديل الحركة")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("ledger-row-MOV-2026-0110"));
    expect(screen.getByTestId("movement-detail-modal")).toHaveTextContent("قيد تاريخي محمي");
    await user.keyboard("{Escape}");

    // 6. Switch to Tab 4: Issue Orders -> verify statuses & Issue Drawer with Print link
    await user.click(screen.getByTestId("inventory-tab-issues"));
    expect(screen.getByTestId("issue-status-ISS-2026-0051-01")).toHaveTextContent(
      "يحتاج إلى استكمال مواد"
    );
    expect(screen.getByTestId("issue-status-ISS-2026-0054-01")).toHaveTextContent(
      "بانتظار التنفيذ"
    );
    await user.click(screen.getByTestId("issue-row-ISS-2026-0051-01"));
    expect(screen.getByTestId("issue-order-drawer")).toHaveTextContent("طباعة أمر الصرف (شاشة 09)");
    expect(screen.getByTestId("issue-order-drawer")).toHaveTextContent("لا تُنفّذ صرفاً فعلياً");
  });

  it("renders restricted external view for distributor/customer exposing ONLY public film availability without internal balances or ledger", () => {
    render(<InventoryWorkspaceClient initialWorkspace={buildMockWorkspace(true)} />);

    expect(screen.getByTestId("restricted-external-view")).toBeInTheDocument();
    expect(screen.queryByTestId("materials-table")).not.toBeInTheDocument();
    expect(screen.queryByTestId("inventory-tab-ledger")).not.toBeInTheDocument();
    expect(screen.getByText("بلوط فاتح")).toBeInTheDocument();
    expect(screen.getByText("جوز داكن")).toBeInTheDocument();
  });
});
