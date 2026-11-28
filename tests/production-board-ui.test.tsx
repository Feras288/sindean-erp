import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ProductionBoardClient } from "@/components/production-board/ProductionBoardClient";
import {
  executeProductionBoardAction,
  getProductionBoardWorkspace,
} from "@/lib/db/production-board-service";

vi.mock("next/navigation", () => ({
  usePathname: () => "/production-board",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

beforeAll(async () => {
  await executeProductionBoardAction({
    action: "RESET_DEMO_DATA",
    role: "production_manager",
  });
});

afterEach(() => {
  cleanup();
});

describe("SINDEAN Screen 10 — Live Production Control Tower UI", () => {
  it("renders all 5 stations, 4 queues, independent QC gate, Ready column, AUTO_LINE bottleneck, ORD-2026-0042 pin highlighting, DR-000488 Journey Drawer, DR-000511 Late/Stale modal, Wallboard mode, and anti-drag guard", async () => {
    const user = userEvent.setup();
    const ws = await getProductionBoardWorkspace("production_manager");

    render(<ProductionBoardClient initialWorkspace={ws} />);

    // 1. All 5 stations + 4 queues + independent Quality Gate + Ready column present!
    expect(screen.getByTestId("station-col-CLADDING")).toBeTruthy();
    expect(screen.getByTestId("station-col-CUTTING")).toBeTruthy();
    expect(screen.getByTestId("station-col-AUTO_LINE")).toBeTruthy();
    expect(screen.getByTestId("station-col-FRAMES")).toBeTruthy();
    expect(screen.getByTestId("station-col-PACKAGING")).toBeTruthy();
    expect(screen.getByTestId("queue-col-CUTTING")).toBeTruthy();
    expect(screen.getByTestId("queue-col-AUTO_LINE")).toBeTruthy();
    expect(screen.getByTestId("queue-col-FRAMES")).toBeTruthy();
    expect(screen.getByTestId("queue-col-PACKAGING")).toBeTruthy();
    expect(screen.getByTestId("col-quality-queue")).toBeTruthy();
    expect(screen.getByTestId("col-ready")).toBeTruthy();

    // 2. AUTO_LINE shows data-driven Bottleneck badge
    expect(screen.getByTestId("bottleneck-badge-AUTO_LINE")).toBeTruthy();
    expect(screen.getByTestId("overview-bottleneck-pill").textContent).toContain(
      "الخط الآلي"
    );

    // 3. Pin Order Highlighting on DR-000488 -> shows exact summary for ORD-2026-0042 (12 doors: 7 ready, 5 active)
    await user.click(screen.getByTestId("pin-order-DR-000488"));
    const highlightBanner = screen.getByTestId("order-highlight-banner");
    expect(highlightBanner.textContent).toContain("ORD-2026-0042");
    expect(highlightBanner.textContent).toContain("12 باباً");
    expect(highlightBanner.textContent).toContain("7 جاهزة");
    expect(highlightBanner.textContent).toContain("5 قيد المتابعة");
    await user.click(screen.getByTestId("unpin-order-btn"));

    // 4. Filter by ORD-2026-0042 -> visible/total counts update cleanly
    await user.selectOptions(
      screen.getByTestId("filter-order-select"),
      "ORD-2026-0042"
    );
    expect(screen.getByTestId("ready-column-count").textContent).toContain("7/");
    await user.click(screen.getByTestId("clear-all-filters-btn"));

    // 5. Click DR-000488 -> opens Door Journey Drawer with Screen 06 deep link & Screen 11 handoff modal
    await user.click(screen.getByTestId("open-door-DR-000488"));
    const drawer = screen.getByTestId("production-door-journey-drawer");
    expect(within(drawer).getByTestId("journey-door-code").textContent).toBe(
      "DR-000488"
    );
    const link06 = within(drawer).getByTestId(
      "journey-open-order-06-link"
    ) as HTMLAnchorElement;
    expect(link06.getAttribute("href")).toContain("/orders/ORD-2026-0042");
    await user.click(within(drawer).getByTestId("close-journey-drawer-btn"));
    expect(screen.queryByTestId("production-door-journey-drawer")).toBeNull();

    // 6. Click Late & Stale badges on DR-000511 -> opens independent explanation modal
    await user.click(screen.getByTestId("badge-late-DR-000511"));
    expect(screen.getByTestId("exception-detail-modal").textContent).toContain(
      "تفاصيل التأخير — DR-000511"
    );
    await user.click(within(screen.getByTestId("exception-detail-modal")).getByText("إغلاق"));

    await user.click(screen.getByTestId("badge-stale-DR-000511"));
    expect(screen.getByTestId("exception-detail-modal").textContent).toContain(
      "تفاصيل الركود التشغيلي — DR-000511"
    );
    await user.click(within(screen.getByTestId("exception-detail-modal")).getByText("إغلاق"));

    // 7. Anti-Drag Guard: attempting to drag a door card displays the exact required toast!
    fireEvent.dragStart(screen.getByTestId("door-card-DR-000488"));
    expect(screen.getByTestId("production-board-toast").textContent).toContain(
      "تحديث مرحلة الباب يتم عبر تسجيل العملية في محطة العمل"
    );

    // 8. Wallboard Mode + Independent Auto-Scroll Toggle + Clean Exit
    await user.click(screen.getByTestId("enter-wallboard-btn"));
    expect(
      screen.getByTestId("production-board-root").getAttribute("data-wallboard")
    ).toBe("true");
    expect(screen.getByTestId("wallboard-header")).toBeTruthy();
    expect(screen.getByTestId("wallboard-riyadh-clock")).toBeTruthy();

    await user.click(screen.getByTestId("wallboard-autoscroll-toggle"));
    expect(
      screen.getByTestId("wallboard-autoscroll-toggle").textContent
    ).toContain("إيقاف التمرير التلقائي");

    await user.click(screen.getByTestId("exit-wallboard-btn"));
    expect(
      screen.getByTestId("production-board-root").getAttribute("data-wallboard")
    ).toBe("false");
  });
});
