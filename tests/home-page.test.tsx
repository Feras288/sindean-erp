import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HomePlatformClient } from "@/components/home/HomePlatformClient";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

// Mock next/image cleanly for jsdom testing
vi.mock("next/image", () => ({
  default: (
    props: React.ImgHTMLAttributes<HTMLImageElement> & {
      fill?: boolean;
      priority?: boolean;
    }
  ) => {
    const rest = { ...props };
    delete rest.fill;
    delete rest.priority;
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...rest} alt={props.alt ?? ""} />;
  },
}));

describe("SINDEAN Home Page Integration Flows", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    global.fetch = vi.fn(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/rfq")) {
        return new Response(
          JSON.stringify({
            ok: true,
            referenceId: "SND-RFQ-2026-1042",
            status: "assigned_sales_engineer",
            estimatedQuantity: 50,
            tier: {
              id: "contractors",
              name: {
                ar: "شريحة شركات المقاولات والتطوير العقاري",
                en: "Contractors & Real Estate Developers",
              },
              discountPercentage: 22,
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ ok: false }), { status: 200 });
    }) as typeof fetch;
  });

  it("renders in Arabic RTL by default and toggles cleanly to English LTR", async () => {
    const user = userEvent.setup();
    render(<HomePlatformClient />);

    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("ar");
    expect(
      screen.getByRole("heading", { level: 1 })
    ).toHaveTextContent(/أبواب WPC بهندسة سعودية/);

    const langBtn = screen.getByRole("button", { name: /Switch to English/i });
    await user.click(langBtn);

    expect(document.documentElement.dir).toBe("ltr");
    expect(document.documentElement.lang).toBe("en");
    expect(
      screen.getByRole("heading", { level: 1 })
    ).toHaveTextContent(/Saudi-Engineered WPC Doors/);
  });

  it("switches B2C to B2B mode and dynamically adapts hero anchor pricing & studio tier", async () => {
    const user = userEvent.setup();
    render(<HomePlatformClient />);

    const initialPrice = screen.getByTestId("hero-anchor-price").textContent;
    expect(initialPrice).toContain("1,090");

    const b2bButtons = screen.getAllByRole("button", {
      name: /أعمال ومقاولون \(B2B\)/i,
    });
    await user.click(b2bButtons[0]!);

    expect(screen.getByTestId("hero-anchor-price").textContent).toContain("752");
    expect(screen.getByTestId("studio-active-tier-badge")).toHaveTextContent("-22%");
  });

  it("filters WPC door collections by architectural category", async () => {
    const user = userEvent.setup();
    render(<HomePlatformClient />);

    expect(screen.getByTestId("door-card-najd-classic")).toBeInTheDocument();
    expect(screen.getByTestId("door-card-tuwaiq-frameless")).toBeInTheDocument();

    const framelessTab = screen.getByRole("tab", { name: /مخفي Frameless/i });
    await user.click(framelessTab);

    expect(screen.getByTestId("door-card-tuwaiq-frameless")).toBeInTheDocument();
    expect(screen.queryByTestId("door-card-najd-classic")).not.toBeInTheDocument();
  });

  it("updates tiered pricing dynamically and unlocks Combined Quote Cart volume tier", async () => {
    const user = userEvent.setup();
    render(<HomePlatformClient />);

    // Click Distributors tier card (200+ doors) inside Tiered Pricing Studio
    await user.click(screen.getByTestId("tier-card-distributors"));
    expect(screen.getByTestId("studio-active-tier-badge")).toHaveTextContent("-31%");
    expect(screen.getByTestId("studio-total-savings")).toBeInTheDocument();

    // Add configured 200 doors to Quote Cart
    await user.click(screen.getByTestId("studio-add-to-cart"));
    expect(screen.getByTestId("cart-door-count")).toHaveTextContent("200");

    // Open Quote Cart Drawer and verify combined totals
    await user.click(screen.getByTestId("open-quote-cart"));
    expect(screen.getByTestId("quote-cart-drawer")).toBeInTheDocument();
    expect(screen.getByTestId("cart-grand-total")).toBeInTheDocument();
  });

  it("submits Quick RFQ form to /api/rfq and shows official reference ticket", async () => {
    const user = userEvent.setup();
    render(<HomePlatformClient />);

    await user.type(screen.getByLabelText(/الاسم الكامل/i), "م. سارة القحطاني");
    await user.type(screen.getByLabelText(/رقم الجوال السعودي/i), "+966 50 987 6543");
    await user.type(screen.getByLabelText(/البريد الإلكتروني/i), "sara@riyadh-dev.sa");

    await user.click(screen.getByTestId("rfq-submit-button"));

    await waitFor(() => {
      expect(screen.getByTestId("rfq-success-card")).toBeInTheDocument();
    });
    expect(screen.getByTestId("rfq-reference-id")).toHaveTextContent(
      "SND-RFQ-2026-1042"
    );
  });
});
