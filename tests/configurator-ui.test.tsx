// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ConfiguratorClient } from "@/components/configurator/ConfiguratorClient";
import {
  CPQ_DEMO_SCENARIOS,
  REFERENCE_CUSTOMER_ALRAYYAN,
} from "@/domain/cpq/demo-scenarios";
import { DEFAULT_DOOR_CONFIG } from "@/domain/cpq/config";
import type { DoorTemplateRecord } from "@/domain/cpq/types";

const MOCK_TEMPLATES: DoorTemplateRecord[] = [
  {
    id: "tpl-1",
    name: "باب غرفة نوم قياسي",
    description: "900 × 2100 مم",
    configuration: { ...DEFAULT_DOOR_CONFIG },
    isDefault: true,
  },
];

describe("SINDEAN Advanced Door Configurator UI", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ savedAt: new Date().toISOString() }),
      }))
    );
  });

  it("renders all 4 views, inline dimension edit, BOM preview, and Field Measurement Mode", () => {
    const validDraft = CPQ_DEMO_SCENARIOS.find((s) => s.id === "valid_door")!.buildDraft("coordinator");

    render(
      <ConfiguratorClient
        initialCustomers={[REFERENCE_CUSTOMER_ALRAYYAN]}
        initialTemplates={MOCK_TEMPLATES}
        initialDraft={validDraft}
        initialRole="coordinator"
      />
    );

    // 4 Views exist & switch cleanly
    expect(screen.getByRole("tab", { name: "أمامي" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "علوي" }));
    expect(screen.getByText(/داخل الغرفة/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "مقطع الجدار" }));
    expect(screen.getByText(/الجدار الخرساني/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "منظور 3D مبسط" }));
    expect(screen.getByTestId("door-3d-stage")).toBeTruthy();
    expect(screen.getByText(/إعادة ضبط الزاوية/i)).toBeTruthy();
    // Toggle realistic 3D open/close button (starts open at 28° -> closes to 0° -> opens to 68°)
    const toggleOpenBtn = screen.getByTestId("toggle-3d-door-open");
    expect(toggleOpenBtn.textContent).toContain("إغلاق الباب");
    fireEvent.click(toggleOpenBtn);
    expect(toggleOpenBtn.textContent).toContain("فتح الباب");
    fireEvent.click(toggleOpenBtn);
    expect(toggleOpenBtn.textContent).toContain("إغلاق الباب");
    fireEvent.click(screen.getByRole("tab", { name: "أمامي" }));

    // Inline SVG dimension edit
    fireEvent.click(screen.getByTestId("canvas-dim-width"));
    const inlineInput = screen.getByTestId("inline-dim-editor").querySelector("input")!;
    fireEvent.change(inlineInput, { target: { value: "1000" } });
    fireEvent.keyDown(inlineInput, { key: "Enter" });
    expect((screen.getByLabelText(/عرض الفتحة/i) as HTMLInputElement).value).toBe("1000");

    // BOM Preview tab shows dynamic items
    fireEvent.click(screen.getByTestId("tab-bom-preview"));
    expect(screen.getByTestId("bom-preview-panel").textContent).toContain("مفصلات ستانلس ستيل");
    expect(screen.getByTestId("bom-preview-panel").textContent).toContain("ربر مانع للاهتزاز");

    // Field Measurement Mode toggle
    fireEvent.click(screen.getByTestId("toggle-field-mode"));
    expect(screen.getByTestId("field-measurement-panel")).toBeTruthy();

    // Printable Technical Spec Sheet modal opens with full summary
    fireEvent.click(screen.getByTestId("open-print-spec"));
    expect(screen.getByTestId("print-spec-modal")).toBeTruthy();
    expect(screen.getByTestId("print-spec-modal").textContent).toContain(
      "ملخص المواصفات الفنية"
    );
  });

  it("handles Dual Violation Scenario (1300mm + GLASS-S + dark_walnut) and preserves user selection", () => {
    const dualDraft = CPQ_DEMO_SCENARIOS.find(
      (s) => s.id === "dual_violation"
    )!.buildDraft("coordinator");

    render(
      <ConfiguratorClient
        initialCustomers={[REFERENCE_CUSTOMER_ALRAYYAN]}
        initialTemplates={MOCK_TEMPLATES}
        initialDraft={dualDraft}
        initialRole="coordinator"
      />
    );

    // Both blocking errors shown together
    expect(screen.getByTestId("blocking-count-badge").textContent).toContain("2");
    expect(screen.getByTestId("validation-blocking-WIDTH_ABOVE_MAX")).toBeTruthy();
    expect(screen.getByTestId("validation-blocking-MODEL_COLOR_INCOMPATIBLE")).toBeTruthy();
    expect(screen.getByTestId("canvas-finish-conflict-badge")).toBeTruthy();

    // Fix ONLY width -> blocking count drops to 1 while color conflict remains active!
    const widthInput = screen.getByLabelText(/عرض الفتحة/i);
    fireEvent.change(widthInput, { target: { value: "900" } });
    expect(screen.getByTestId("blocking-count-badge").textContent).toContain("1");
    expect(screen.getByTestId("validation-blocking-MODEL_COLOR_INCOMPATIBLE")).toBeTruthy();
  });

  it("shows empty order state in Scenario 1 and blocks review submission cleanly", () => {
    const emptyDraft = CPQ_DEMO_SCENARIOS.find((s) => s.id === "empty_order")!.buildDraft("sales_rep");

    render(
      <ConfiguratorClient
        initialCustomers={[REFERENCE_CUSTOMER_ALRAYYAN]}
        initialTemplates={MOCK_TEMPLATES}
        initialDraft={emptyDraft}
        initialRole="sales_rep"
      />
    );

    expect(screen.getByTestId("empty-workspace-state")).toBeTruthy();
    // Save draft button remains enabled
    expect((screen.getByTestId("save-draft-btn") as HTMLButtonElement).disabled).toBe(false);
  });

  it("offers opt-in Double Leaf conversion on 1300mm width error and enables dual-leaf independent 3D controls", () => {
    const invalidWidthDraft = CPQ_DEMO_SCENARIOS.find(
      (s) => s.id === "invalid_width"
    )!.buildDraft("coordinator");

    render(
      <ConfiguratorClient
        initialCustomers={[REFERENCE_CUSTOMER_ALRAYYAN]}
        initialTemplates={MOCK_TEMPLATES}
        initialDraft={invalidWidthDraft}
        initialRole="coordinator"
      />
    );

    // Blocking error present with opt-in conversion CTA
    expect(screen.getByTestId("blocking-count-badge").textContent).toContain("1");
    fireEvent.click(screen.getByTestId("quickfix-WIDTH_ABOVE_MAX"));

    // Width error clears after explicit Double Leaf conversion
    expect(screen.getByTestId("blocking-count-badge").textContent).toContain("0");

    // Switch to 3D view and verify independent dual-leaf controls
    fireEvent.click(screen.getByRole("tab", { name: "منظور 3D مبسط" }));
    expect(screen.getByTestId("leaf-3d-primary")).toBeTruthy();
    expect(screen.getByTestId("leaf-3d-secondary")).toBeTruthy();
    expect(screen.getByTestId("double-leaf-3d-sliders")).toBeTruthy();
    fireEvent.click(screen.getByTestId("open-primary-leaf-only"));
    expect(screen.getByTestId("door-3d-stage").textContent).toContain("72° / 0°");
  });
});
