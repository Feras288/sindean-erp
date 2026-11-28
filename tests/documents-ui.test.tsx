import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentsWorkspaceClient } from "@/components/documents/DocumentsWorkspaceClient";
import {
  DELIVERY_PERMIT_BLOCKED_MESSAGE_AR,
  HISTORICAL_WATERMARK_AR,
  MATERIAL_ISSUE_DISCLAIMER_AR,
} from "@/domain/documents/config";
import { getDocumentsWorkspace } from "@/lib/db/documents-service";

vi.mock("next/navigation", () => ({
  usePathname: () => "/documents",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

afterEach(() => {
  cleanup();
});

describe("SINDEAN Screen 09 — Manufacturing Documents & Print Center UI", () => {
  it("renders all 4 tabs, Work Order with 12 door IDs + real QR + 5 stations, historical R00 watermark, QR label size/selection/thermal switching, Material Issue, Account Statement, and blocked Delivery Permit", async () => {
    const user = userEvent.setup();
    const ws = await getDocumentsWorkspace({
      orderCode: "ORD-2026-0042",
      role: "factory_manager",
    });

    render(<DocumentsWorkspaceClient initialWorkspace={ws} />);

    // 1. Work Order active by default with dynamic SPEC-V2 / R02 badge & real QR SVG & all 12 doors
    expect(screen.getByTestId("work-order-document")).toBeTruthy();
    expect(screen.getByTestId("approved-snapshot-badge").textContent).toContain("SPEC-V2 / R02");
    expect(screen.getByTestId("work-order-qr-svg").innerHTML).toContain("<svg");
    expect(screen.getByText("DR-000481")).toBeTruthy();
    expect(screen.getByText("DR-000492")).toBeTruthy();
    expect(screen.getByText(/فحص الجودة النهائي/)).toBeTruthy();

    // 2. Delivery Permit strictly disabled on ORD-2026-0042 with exact required Arabic message
    const deliveryBtn = screen.getByTestId("delivery-permit-action-btn") as HTMLButtonElement;
    expect(deliveryBtn.disabled).toBe(true);
    expect(screen.getByTestId("delivery-permit-banner").textContent).toContain(
      DELIVERY_PERMIT_BLOCKED_MESSAGE_AR
    );

    // Open Unmet Reasons modal
    await user.click(screen.getByTestId("delivery-permit-reasons-btn"));
    expect(screen.getByTestId("delivery-permit-modal")).toBeTruthy();
    expect(
      within(screen.getByTestId("delivery-permit-modal")).getByText(/يتبقى 5 أبواب/i)
    ).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("delivery-permit-modal")).toBeNull();

    // 3. Scenario 7: Switch Approved Snapshot to Historical R00 -> shows explicit historical watermark!
    await user.selectOptions(screen.getByTestId("snapshot-switcher"), "SPEC-V0");
    expect(screen.getByTestId("historical-watermark-banner").textContent).toContain(
      HISTORICAL_WATERMARK_AR
    );
    // Switch back to active SPEC-V2
    await user.selectOptions(screen.getByTestId("snapshot-switcher"), "SPEC-V2");

    // 4. Scenario 2 & 3: Switch to QR Labels tab -> 12 labels, change size 50x30 -> 70x40, select 3 doors only, switch to Thermal Roll
    await user.click(screen.getByTestId("doc-tab-qr_labels"));
    expect(screen.getByTestId("qr-labels-document")).toBeTruthy();
    expect(screen.getByTestId("selected-labels-summary").textContent).toContain("12 ملصق");

    await user.click(screen.getByTestId("label-size-btn-50x30"));
    expect(screen.getByTestId("qr-label-card-DR-000481").getAttribute("data-label-size")).toBe(
      "50x30"
    );
    await user.click(screen.getByTestId("label-size-btn-70x40"));
    expect(screen.getByTestId("qr-label-card-DR-000481").getAttribute("data-label-size")).toBe(
      "70x40"
    );

    // Select 3 doors only -> only 3 label cards rendered in print output!
    await user.click(screen.getByTestId("clear-all-doors-btn"));
    await user.click(screen.getByTestId("door-checkbox-DR-000481"));
    await user.click(screen.getByTestId("door-checkbox-DR-000482"));
    await user.click(screen.getByTestId("door-checkbox-DR-000483"));
    expect(screen.getByTestId("selected-labels-summary").textContent).toContain("3 ملصق");
    expect(screen.queryByTestId("qr-label-card-DR-000484")).toBeNull();
    expect(screen.getByTestId("door-qr-svg-DR-000481").innerHTML).toContain("<svg");

    // Switch to Thermal Roll mode -> 3 independent thermal label pages!
    await user.click(screen.getByTestId("print-mode-thermal"));
    expect(screen.getByTestId("thermal-roll-container")).toBeTruthy();
    expect(screen.getByTestId("thermal-label-page-3")).toBeTruthy();

    // 5. Scenario 4: Material Issue tab -> shortage banner + mandatory disclaimer
    await user.click(screen.getByTestId("doc-tab-material_issue"));
    expect(screen.getByTestId("material-issue-document")).toBeTruthy();
    expect(screen.getByTestId("material-shortage-callout")).toBeTruthy();
    expect(screen.getByTestId("material-issue-disclaimer").textContent).toContain(
      MATERIAL_ISSUE_DISCLAIMER_AR
    );

    // 6. Scenario 6: Account Statement tab -> Non-ZATCA notice + pending cash separated + exact unpaid balance
    await user.click(screen.getByTestId("doc-tab-account_statement"));
    expect(screen.getByTestId("account-statement-document")).toBeTruthy();
    expect(screen.getByTestId("non-zatca-notice").textContent).toContain("ZATCA");
    expect(screen.getByTestId("pending-payments-section").textContent).toContain(
      "النقد مع المندوب"
    );
    expect(screen.getByTestId("statement-unpaid-balance").textContent).toContain("16,024.50");
  });
});
