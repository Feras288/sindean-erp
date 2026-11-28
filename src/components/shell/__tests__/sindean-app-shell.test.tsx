// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SindeanAppShell } from "../SindeanAppShell";
import {
  EXECUTIVE_NAV_REGISTRY,
  NAV_SECTIONS,
} from "@/components/dashboard/navigation-registry";

describe("SindeanAppShell — Unified ERP Layout & Global Command Palette", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it("renders grouped Arabic workflow sections, clean breadcrumbs, and marks the active screen", () => {
    render(
      <SindeanAppShell
        activeNavId="approval"
        breadcrumbs={[{ label: "الاعتماد والمراجعة" }]}
        rootTestId="shell-root"
      >
        <main>محتوى اختباري</main>
      </SindeanAppShell>
    );

    // Every workflow section heading should be visible in the unified sidebar
    for (const sec of NAV_SECTIONS) {
      expect(screen.getByText(sec.labelAr)).toBeTruthy();
    }

    // Active screen should carry aria-current="page"
    const activeLinks = screen
      .getAllByRole("link")
      .filter((el) => el.getAttribute("aria-current") === "page");
    expect(activeLinks.length).toBeGreaterThanOrEqual(1);
    expect(activeLinks[0]?.getAttribute("href")).toBe("/approval");

    // Root breadcrumb + logo brand + workspace content
    expect(screen.getAllByText("سنديان").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("محتوى اختباري")).toBeTruthy();
  });

  it("filters sidebar navigation live using Arabic keywords", () => {
    render(
      <SindeanAppShell
        activeNavId="dashboard"
        breadcrumbs={[{ label: "لوحة القيادة" }]}
      >
        <main>dashboard</main>
      </SindeanAppShell>
    );

    const filterInput = screen.getByLabelText("تصفية شاشات القائمة الجانبية");
    fireEvent.change(filterInput, { target: { value: "المخزون" } });

    expect(screen.getByText("المخزون والمواد")).toBeTruthy();
    // Unrelated item should be filtered out
    expect(screen.queryByText("التقارير والتحليلات")).toBeNull();
  });

  it("persists Light/Dark theme and Sidebar collapse state across screens via localStorage", () => {
    render(
      <SindeanAppShell
        activeNavId="inventory"
        breadcrumbs={[{ label: "المخزون والمواد" }]}
        rootTestId="inventory-shell"
      >
        <main>inventory</main>
      </SindeanAppShell>
    );

    const root = screen.getByTestId("inventory-shell");
    expect(root.getAttribute("data-theme")).toBe("light");

    const themeBtn = screen.getByTestId("sindean-theme-toggle");
    fireEvent.click(themeBtn);

    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(window.localStorage.getItem("sindean_ui_theme_v1")).toBe("dark");

    const collapseBtn = screen.getByTestId("sindean-sidebar-collapse");
    fireEvent.click(collapseBtn);
    expect(window.localStorage.getItem("sindean_sidebar_collapsed_v1")).toBe(
      "1"
    );
  });

  it("opens Global Command Palette on button click or Ctrl+K, searches screens and reference orders, and closes on Escape", () => {
    render(
      <SindeanAppShell
        activeNavId="workflow"
        breadcrumbs={[{ label: "سير العمل والمهام" }]}
      >
        <main>workflow</main>
      </SindeanAppShell>
    );

    expect(screen.queryByTestId("sindean-global-command-palette")).toBeNull();

    // Open via Ctrl+K
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByTestId("sindean-global-command-palette")).toBeTruthy();

    // Search for canonical reference order ORD-2026-0042
    const paletteInput = screen.getByTestId("sindean-command-input");
    fireEvent.change(paletteInput, { target: { value: "0042" } });
    expect(screen.getAllByText(/ORD-2026-0042/).length).toBeGreaterThanOrEqual(
      1
    );

    // Search for a screen by Arabic keyword
    fireEvent.change(paletteInput, { target: { value: "المدفوعات" } });
    expect(screen.getAllByText(/المدفوعات/).length).toBeGreaterThan(0);

    // Close via Escape
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("sindean-global-command-palette")).toBeNull();
  });

  it("supports contextual resolveNavHref for order-linked screens", () => {
    render(
      <SindeanAppShell
        activeNavId="order-detail"
        breadcrumbs={[{ label: "تفاصيل الطلب" }]}
        resolveNavHref={(item) =>
          item.id === "delivery"
            ? "/delivery?orderId=ORD-2026-0042"
            : (item.href ?? "/dashboard")
        }
      >
        <main>order detail</main>
      </SindeanAppShell>
    );

    const deliveryLink = screen
      .getAllByRole("link")
      .find((a) => a.getAttribute("href") === "/delivery?orderId=ORD-2026-0042");
    expect(deliveryLink).toBeTruthy();
    expect(EXECUTIVE_NAV_REGISTRY.length).toBeGreaterThanOrEqual(20);
  });

  it("renders unified Identity & Role Switcher pill, switches roles via popover and sr-only select, and links to /login", () => {
    const onChange = vi.fn();
    render(
      <SindeanAppShell
        activeNavId="orders"
        breadcrumbs={[{ label: "قائمة الطلبات" }]}
        roleSwitcher={{
          value: "coordinator",
          testId: "orders-role-select",
          onChange,
          options: [
            {
              value: "factory_manager",
              labelAr: "مدير المصنع (جميع الطلبات)",
              shortLabelAr: "مدير المصنع",
              actorName: "م. عبدالكريم السديري",
            },
            {
              value: "coordinator",
              labelAr: "منسق الطلبات",
              shortLabelAr: "منسق الطلبات",
              actorName: "أ. ريم الشهري",
            },
          ],
        }}
      >
        <main>orders</main>
      </SindeanAppShell>
    );

    const trigger = screen.getByTestId("sindean-identity-role-trigger");
    expect(trigger.textContent).toContain("منسق الطلبات");

    // Open interactive popover and switch to factory_manager
    fireEvent.click(trigger);
    expect(screen.getByTestId("sindean-identity-role-popover")).toBeTruthy();
    expect(screen.getByText(/تسجيل الدخول بحسابك/)).toBeTruthy();

    const fmMenuItem = screen
      .getAllByRole("menuitemradio")
      .find((el) => el.textContent?.includes("مدير المصنع"));
    expect(fmMenuItem).toBeTruthy();
    fireEvent.click(fmMenuItem!);
    expect(onChange).toHaveBeenCalledWith("factory_manager");

    // Verify sr-only native select mirror remains bound for legacy test contracts
    const nativeSelect = screen.getByTestId("orders-role-select");
    fireEvent.change(nativeSelect, { target: { value: "factory_manager" } });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("renders unified Live Notifications Bell merging screen local alerts with Screen 19 center link", () => {
    const onAlertClick = vi.fn();
    render(
      <SindeanAppShell
        activeNavId="production"
        breadcrumbs={[{ label: "لوحة الإنتاج" }]}
        notifications={{
          localTitleAr: "تنبيهات التشغيل",
          localBadgeCount: 2,
          localAlerts: [
            {
              id: "al-1",
              titleAr: "اختناق في الخط الآلي",
              subtitleAr: "DR-000488 متجاوز للمدة المرجعية",
              severity: "critical",
              badgeAr: "DR-000488",
              onClick: onAlertClick,
            },
          ],
        }}
      >
        <main>production</main>
      </SindeanAppShell>
    );

    const bell = screen.getByTestId("sindean-notifications-bell");
    expect(screen.getByTestId("sindean-notifications-badge").textContent).toBe(
      "2"
    );

    fireEvent.click(bell);
    expect(screen.getByTestId("sindean-notifications-popover")).toBeTruthy();
    expect(screen.getByText("اختناق في الخط الآلي")).toBeTruthy();

    // Footer link to Screen 19 Notifications Center
    const centerLink = screen
      .getAllByRole("link")
      .find((el) => el.getAttribute("href") === "/notifications");
    expect(centerLink).toBeTruthy();

    fireEvent.click(screen.getByText("اختناق في الخط الآلي"));
    expect(onAlertClick).toHaveBeenCalledTimes(1);
  });
});
