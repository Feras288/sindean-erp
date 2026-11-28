import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApprovalWorkspaceClient } from "@/components/approval/ApprovalWorkspaceClient";
import {
  buildSeededApprovalOrders,
  SEEDED_APPROVAL_MATERIALS,
} from "../prisma/seed-approval";
import type { ApprovalWorkspaceResponse } from "@/domain/approval/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/approval",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

function buildMockWorkspace(): ApprovalWorkspaceResponse {
  return {
    generatedAt: new Date("2026-11-22T18:00:00Z").toISOString(),
    role: "factory_manager",
    requireDepositPolicy: false,
    lastIssuedDoorSerial: 800,
    materialStocks: SEEDED_APPROVAL_MATERIALS,
    orders: buildSeededApprovalOrders(new Date("2026-11-22T18:00:00Z")),
  };
}

describe("SINDEAN Intelligent Order Review & Approval UI (/approval)", () => {
  it("renders 20-door ORD-2026-0051 with exact 108 architraves & 18 shortage, enforces unchecked acknowledgment in Impact Modal, and supports J/K shortcuts without hijacking inputs", async () => {
    const user = userEvent.setup();
    render(
      <ApprovalWorkspaceClient
        initialWorkspace={buildMockWorkspace()}
        initialRole="factory_manager"
        initialOrderCode="ORD-2026-0051"
        initialDemoMode={true}
      />
    );

    // 1. Verify ORD-2026-0051 exact BOM (108 total, 18 shortage)
    expect(screen.getByTestId("selected-order-code")).toHaveTextContent("ORD-2026-0051");
    expect(screen.getByTestId("bom-total-MAT-ARCH-WPC")).toHaveTextContent("108 قطعة");
    expect(screen.getByTestId("bom-shortage-MAT-ARCH-WPC")).toHaveTextContent("18 قطعة");

    // 2. Open Approve-with-Shortage modal -> Confirm MUST start disabled until checkbox checked!
    await user.click(screen.getByTestId("btn-manager-approve-shortage"));
    expect(screen.getByTestId("approval-impact-modal")).toBeInTheDocument();
    const confirmBtn = screen.getByTestId("confirm-final-approval-btn");
    expect(confirmBtn).toBeDisabled();
    await user.click(screen.getByTestId("ack-shortage-checkbox"));
    expect(confirmBtn).not.toBeDisabled();

    // Press Escape -> modal closes cleanly
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("approval-impact-modal")).not.toBeInTheDocument();

    // 3. Test J / K keyboard navigation across visible queue!
    // Oldest order is ORD-2026-0059 (3 days ago), then ORD-2026-0051 (38h ago), then ORD-2026-0054 (26h ago)
    fireEvent.keyDown(window, { key: "j" });
    expect(screen.getByTestId("selected-order-code")).toHaveTextContent("ORD-2026-0054");
    fireEvent.keyDown(window, { key: "k" });
    expect(screen.getByTestId("selected-order-code")).toHaveTextContent("ORD-2026-0051");

    // 4. Typing "j" inside queue search input MUST NOT navigate away!
    const searchInput = screen.getByTestId("queue-search-input");
    await user.click(searchInput);
    fireEvent.keyDown(searchInput, { key: "j" });
    expect(screen.getByTestId("selected-order-code")).toHaveTextContent("ORD-2026-0051");
  });

  it("enforces Coordinator vs Factory Manager role boundaries and blocks technical errors on ORD-2026-0056", async () => {
    const user = userEvent.setup();
    render(
      <ApprovalWorkspaceClient
        initialWorkspace={buildMockWorkspace()}
        initialRole="coordinator"
        initialOrderCode="ORD-2026-0055"
        initialDemoMode={false}
      />
    );

    // Coordinator sees Start Review & Correction on SUBMITTED ORD-2026-0055, NEVER Approve!
    expect(screen.getByTestId("btn-coordinator-start-review")).toBeInTheDocument();
    expect(screen.queryByTestId("btn-manager-approve-clean")).not.toBeInTheDocument();

    // Select ORD-2026-0056 (1300mm + dark_walnut GLASS-S) -> 2 blocking errors, Forward disabled!
    await user.click(screen.getByTestId("queue-card-ORD-2026-0056"));
    expect(screen.getByTestId("tech-blocking-count")).toHaveTextContent("2");
    expect(screen.getByTestId("btn-coordinator-forward")).toBeDisabled();

    // Switch to Factory Manager -> Approve-with-shortage MUST NOT appear for technical errors!
    await user.selectOptions(screen.getByTestId("approval-role-switcher"), "factory_manager");
    expect(screen.getByTestId("manager-tech-block-guard")).toBeInTheDocument();
    expect(screen.queryByTestId("btn-manager-approve-shortage")).not.toBeInTheDocument();
  });
});
