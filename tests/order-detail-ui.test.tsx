import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Order360Client } from "@/components/order-detail/Order360Client";
import { buildSeededOrder360Records } from "../prisma/seed-order-detail";
import type { Order360ApiResponse } from "@/lib/db/order-detail-service";

vi.mock("next/navigation", () => ({
  usePathname: () => "/orders/ORD-2026-0042",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

function buildMockResponse(): Order360ApiResponse {
  const [ord42, ord46, ord53] = buildSeededOrder360Records(
    new Date("2026-11-22T15:00:00Z")
  );
  // Populate inline SVG QR on each door for testing Documents -> QR Labels modal
  const withQr = {
    ...ord42!,
    doorUnits: ord42!.doorUnits.map((d) => ({
      ...d,
      qrSvg: `<svg viewBox="0 0 21 21"><rect width="21" height="21" fill="#fff"/></svg>`,
    })),
  };

  return {
    order: withQr,
    outOfScope: false,
    outOfScopeMessageAr: null,
    notFound: false,
    availableScenarioOrders: [
      { orderCode: ord42!.orderCode, status: ord42!.status, customerName: ord42!.customer.name, labelAr: "42" },
      { orderCode: ord46!.orderCode, status: ord46!.status, customerName: ord46!.customer.name, labelAr: "46" },
      { orderCode: ord53!.orderCode, status: ord53!.status, customerName: ord53!.customer.name, labelAr: "53" },
    ],
  };
}

describe("SINDEAN Order 360° Detail UI (/orders/[orderCode])", () => {
  it("renders ORD-2026-0042 (7/12 = 58.3%), hides Approve button on IN_PRODUCTION, opens DR-000488 Door Journey (+6 min & ongoing op), and navigates Specs/Revisions/Documents/Attachments", async () => {
    const user = userEvent.setup();
    render(
      <Order360Client
        initialResponse={buildMockResponse()}
        initialRole="factory_manager"
        initialTab="doors"
        initialDoorId={null}
        initialDemoMode={true}
      />
    );

    // Header KPIs & Strict No-Approve Guard on IN_PRODUCTION ORD-2026-0042!
    expect(screen.getByTestId("header-order-code")).toHaveTextContent("ORD-2026-0042");
    expect(screen.getByTestId("header-readiness-kpi")).toHaveTextContent("7 / 12");
    expect(screen.getByTestId("header-readiness-kpi")).toHaveTextContent("58.3%");
    expect(screen.queryByTestId("action-approve-order-btn")).not.toBeInTheDocument();
    expect(screen.getByTestId("stock-shortage-banner")).toHaveTextContent(
      "اعتماد الطلب التجاري سارٍ ولم يُلغَ"
    );

    // Open DR-000488 Door Journey Drawer -> verify +6 min variance & ongoing op!
    await user.click(screen.getByTestId("open-door-journey-DR-000488"));
    const drawer = screen.getByTestId("door-journey-drawer");
    expect(drawer).toHaveTextContent("DR-000488");
    expect(drawer).toHaveTextContent("+6 دقيقة فوق المدة المرجعية");
    expect(within(drawer).getByTestId("op-end-OP-DR-000488-4")).toHaveTextContent(
      "جارية الآن (لم تنتهِ بعد)"
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByTestId("door-journey-drawer")).not.toBeInTheDocument();

    // Tab 2: Approved Specifications (frozen SPEC-ORD42-V2 + switch to historical SPEC-ORD42-V1)
    await user.click(screen.getByTestId("tab-btn-specs"));
    expect(screen.getByTestId("frozen-spec-badge")).toHaveTextContent(
      "لقطة معتمدة — غير قابلة للتعديل المباشر"
    );
    expect(screen.getByTestId("active-spec-version-id")).toHaveTextContent("SPEC-ORD42-V2");
    await user.click(screen.getByTestId("spec-version-btn-SPEC-ORD42-V1"));
    expect(screen.getByTestId("spec-line-LN-02")).toHaveTextContent("950 × 2200");

    // Tab 3: Revisions -> Side-by-Side Diff Modal for R02
    await user.click(screen.getByTestId("tab-btn-revisions"));
    await user.click(screen.getByTestId("compare-revision-btn-R02"));
    const diffModal = screen.getByTestId("revision-diff-modal");
    expect(diffModal).toHaveTextContent("950 مم");
    expect(diffModal).toHaveTextContent("1000 مم");
    await user.click(screen.getByTestId("close-revision-diff-btn"));

    // Tab 5: Attachments -> Honest demo missing preview notice
    await user.click(screen.getByTestId("tab-btn-attachments"));
    expect(screen.getByTestId("tab-panel-attachments")).toHaveTextContent(
      "الملف غير متاح للمعاينة في النموذج التجريبي."
    );

    // Tab 6: Documents -> Real Scannable QR Labels modal
    await user.click(screen.getByTestId("tab-btn-documents"));
    await user.click(screen.getByTestId("open-qr-labels-modal-btn"));
    const qrModal = screen.getByTestId("qr-labels-modal");
    expect(within(qrModal).getByTestId("qr-label-DR-000481").innerHTML).toContain("<svg");
    await user.click(screen.getByTestId("close-qr-modal-btn"));
  });

  it("shows @ mention autocomplete for internal staff and completely hides internal comments panel for distributor", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <Order360Client
        initialResponse={buildMockResponse()}
        initialRole="factory_manager"
        initialTab="doors"
        initialDoorId={null}
        initialDemoMode={false}
      />
    );

    expect(screen.getByTestId("internal-comments-panel")).toBeInTheDocument();
    const textarea = screen.getByTestId("internal-comment-textarea");
    await user.type(textarea, "متابعة عاجلة @");
    expect(screen.getByTestId("mention-autocomplete-dropdown")).toBeInTheDocument();
    await user.click(screen.getByTestId("mention-option-@مدير_الإنتاج"));
    expect(textarea).toHaveValue("متابعة عاجلة @مدير_الإنتاج ");

    unmount();

    // Render as distributor -> Internal Comments panel & toggle MUST NOT exist!
    render(
      <Order360Client
        initialResponse={buildMockResponse()}
        initialRole="distributor"
        initialTab="doors"
        initialDoorId={null}
        initialDemoMode={false}
      />
    );
    expect(screen.queryByTestId("internal-comments-panel")).not.toBeInTheDocument();
    expect(screen.queryByTestId("toggle-internal-comments-btn")).not.toBeInTheDocument();
    expect(screen.getByTestId("external-role-notice")).toBeInTheDocument();
  });
});
