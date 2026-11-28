import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogPageClient } from "@/components/catalog/CatalogPageClient";
import { ProductDetailClient } from "@/components/product/ProductDetailClient";
import { PlatformProvider } from "@/context/PlatformContext";
import { DOOR_CATALOG } from "@/data/catalog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/catalog",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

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

describe("SINDEAN Advanced Catalog & Product Configurator UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("filters catalog by engineering specs, simulates 60-door tier pricing, and compares 2 doors side-by-side", async () => {
    const user = userEvent.setup();
    render(
      <PlatformProvider>
        <CatalogPageClient />
      </PlatformProvider>
    );

    expect(screen.getByTestId("catalog-results-count")).toHaveTextContent("6");

    // Simulate 60 doors -> unlocks Contractors (-22%) across entire catalog
    await user.click(screen.getByRole("button", { name: /60 باب/i }));
    expect(screen.getByTestId("catalog-active-tier-badge")).toHaveTextContent(
      "-22%"
    );

    // Filter acoustic >= 37 dB -> narrows to Tuwaiq & Al-Sarawat (2 doors)
    await user.click(screen.getByTestId("filter-acoustic-37"));
    expect(screen.getByTestId("catalog-results-count")).toHaveTextContent("2");
    expect(screen.getByTestId("catalog-card-tuwaiq-frameless")).toBeInTheDocument();
    expect(screen.getByTestId("catalog-card-sarawat-acoustic")).toBeInTheDocument();

    // Pin both doors for Side-by-Side Comparison
    await user.click(screen.getByTestId("compare-toggle-tuwaiq-frameless"));
    await user.click(screen.getByTestId("compare-toggle-sarawat-acoustic"));
    expect(screen.getByTestId("comparison-tray")).toBeInTheDocument();

    await user.click(screen.getByTestId("open-comparison-modal"));
    expect(screen.getByTestId("comparison-modal")).toBeInTheDocument();
  });

  it("configures door visually on Product Detail page, updates tiered pricing & PDF link, and persists to Quote Cart", async () => {
    const user = userEvent.setup();
    const door = DOOR_CATALOG[0]!; // Najd Classic

    render(
      <PlatformProvider>
        <ProductDetailClient door={door} />
      </PlatformProvider>
    );

    // Switch visual stage to Live Architectural Elevation SVG and Wall Section SVG
    await user.click(screen.getByTestId("visualizer-tab-elevation"));
    expect(screen.getByTestId("live-elevation-svg")).toBeInTheDocument();

    await user.click(screen.getByTestId("visualizer-tab-section"));
    expect(screen.getByTestId("wall-section-svg")).toBeInTheDocument();

    // Select Champagne Gold handle & jump to 200 doors (-31% Distributors tier)
    await user.click(screen.getByTestId("product-handle-champagne-gold-mag"));
    await user.click(screen.getByTestId("product-qty-preset-200"));

    expect(screen.getByTestId("product-active-discount-badge")).toHaveTextContent(
      "-31%"
    );

    // Verify dynamic PDF spec sheet link carries exact selected configuration params
    const pdfHref = screen
      .getByTestId("download-spec-sheet-pdf")
      .getAttribute("href");
    expect(pdfHref).toContain(`/api/products/${door.slug}/spec-sheet`);
    expect(pdfHref).toContain("handleId=champagne-gold-mag");
    expect(pdfHref).toContain("qty=200");

    // Add configured 200 doors into persistent Platform Quote Cart
    await user.click(screen.getByTestId("product-add-to-cart"));
    expect(screen.getByTestId("cart-door-count")).toHaveTextContent("200");
  });
});
