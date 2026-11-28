import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PublicTrackingClient } from "@/components/public-tracking/PublicTrackingClient";
import {
  PUBLIC_DEMO_SCENARIOS,
  PUBLIC_EXPIRED_LINK_MESSAGE_AR,
  PUBLIC_EXPIRED_LINK_TITLE_AR,
  PUBLIC_FACTORY_DISPLAY_NAME_AR,
  PUBLIC_FACTORY_SUBTITLE_AR,
  PUBLIC_INVALID_LINK_MESSAGE_AR,
  PUBLIC_INVALID_LINK_TITLE_AR,
  PUBLIC_MISSING_TOKEN_MESSAGE_AR,
  PUBLIC_MISSING_TOKEN_TITLE_AR,
  PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR,
} from "@/domain/public-tracking/config";
import { buildPublicTrackingView } from "@/domain/public-tracking/engine";
import {
  PUBLIC_TRACKING_SCHEMA_VERSION,
  type PublicTrackingApiResponse,
} from "@/domain/public-tracking/types";

const BASE_FACTORY = {
  factoryDisplayName: PUBLIC_FACTORY_DISPLAY_NAME_AR,
  factorySubtitleAr: PUBLIC_FACTORY_SUBTITLE_AR,
  factoryWhatsAppAvailable: false,
  supportWhatsAppUrl: null,
  newLinkRequestMessageAr:
    "مرحباً مصنع سنديان، أرغب في الحصول على رابط تتبع جديد لطلبي.",
  unavailableWhatsAppNoticeAr: PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR,
  demoWhatsAppConfigured: false,
};

function makeOrd42ValidResponse(whatsAppPhone: string | null = null): PublicTrackingApiResponse {
  const tracking = buildPublicTrackingView({
    orderCode: "ORD-2026-0042",
    rawCustomerName: "مؤسسة الريان للمقاولات",
    declaredLifecycleState: "IN_PRODUCTION",
    stationVisibilityPolicy: "SHOW_ALLOWED_STATIONS",
    units: [
      ...Array.from({ length: 5 }, (_, i) => ({
        unitKey: `DR-00048${i + 1}`,
        modelCode: "FLAT" as const,
        finishCode: "light_oak" as const,
        publicLocationKey: "READY" as const,
        qcPassed: true,
        delivered: false,
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        unitKey: `DR-00048${i + 6}`,
        modelCode: "LINE-H" as const,
        finishCode: "natural_teak" as const,
        publicLocationKey: "READY" as const,
        qcPassed: true,
        delivered: false,
      })),
      {
        unitKey: "DR-000488",
        modelCode: "LINE-H",
        finishCode: "natural_teak",
        publicLocationKey: "AUTO_LINE",
        qcPassed: false,
        delivered: false,
      },
      {
        unitKey: "DR-000489",
        modelCode: "LINE-H",
        finishCode: "natural_teak",
        publicLocationKey: "FRAMES",
        qcPassed: false,
        delivered: false,
      },
      {
        unitKey: "DR-000490",
        modelCode: "GLASS-S",
        finishCode: "snow_white",
        publicLocationKey: "QUEUED_NEXT",
        qcPassed: false,
        delivered: false,
      },
      {
        unitKey: "DR-000491",
        modelCode: "GLASS-S",
        finishCode: "snow_white",
        publicLocationKey: "IN_PROCESSING",
        qcPassed: false,
        delivered: false,
      },
      {
        unitKey: "DR-000492",
        modelCode: "GLASS-S",
        finishCode: "snow_white",
        publicLocationKey: "IN_PROCESSING",
        qcPassed: false,
        delivered: false,
      },
    ],
    timestamps: {
      receivedAt: "2026-11-19T09:15:00+03:00",
      reviewedAt: "2026-11-20T11:30:00+03:00",
      approvedAt: "2026-11-21T14:00:00+03:00",
      productionStartedAt: "2026-11-22T08:30:00+03:00",
      readyAt: null,
      deliveredAt: null,
    },
    expectedReadyAt: "2026-11-28T16:00:00+03:00",
    expectedReadyConfidence: "ESTIMATED",
    expectedDeliveryAt: "2026-12-01T11:00:00+03:00",
    expectedDeliveryConfidence: "ESTIMATED",
    lastPublicUpdateAt: "2026-11-25T06:45:00+03:00",
    specialNoticeAr: null,
    factoryWhatsAppNumber: whatsAppPhone,
  });

  return {
    ok: true,
    schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
    generatedAt: "2026-11-25T07:00:00+03:00",
    state: "VALID",
    errorTitleAr: null,
    errorMessageAr: null,
    tracking,
    factory: {
      ...BASE_FACTORY,
      factoryWhatsAppAvailable: Boolean(whatsAppPhone),
      demoWhatsAppConfigured: Boolean(whatsAppPhone),
    },
  };
}

describe("SINDEAN Screen 21 — Public Order Tracking UI", () => {
  it("renders canonical ORD-2026-0042 with 6-stage timeline, 7/12 progress, distinct door SVGs, zero financials, and hidden demo drawer by default (Scenarios 1, 2, 3, 6, 15, 16, 18)", () => {
    const response = makeOrd42ValidResponse(null);
    const { container } = render(
      <PublicTrackingClient
        initialResponse={response}
        initialToken="DEMO-VALID-0042"
        isDemoMode={false}
      />
    );

    expect(screen.getByTestId("public-order-id")).toHaveTextContent(
      "ORD-2026-0042"
    );
    expect(screen.getByTestId("public-masked-customer")).toHaveTextContent(
      "مؤسسة الر... للمقاولات"
    );
    expect(screen.getByTestId("door-progress-headline")).toHaveTextContent(
      "7 من أصل 12 باباً جاهزة"
    );
    expect(screen.getByTestId("door-readiness-pct")).toHaveTextContent("58.3%");

    // 6-stage timeline states
    expect(screen.getByTestId("timeline-stage-MANUFACTURING")).toHaveAttribute(
      "data-stage-state",
      "CURRENT"
    );
    expect(screen.getByTestId("timeline-stage-READY")).toHaveAttribute(
      "data-stage-state",
      "UPCOMING"
    );

    // Distinct door SVG variants rendered for FLAT, LINE-H, GLASS-S
    expect(container.querySelector('[data-svg-variant="FLAT"]')).not.toBeNull();
    expect(
      container.querySelector('[data-svg-variant="LINE-H"]')
    ).not.toBeNull();
    expect(
      container.querySelector('[data-svg-variant="GLASS-S"]')
    ).not.toBeNull();

    // Unconfigured WhatsApp fallback with inquiry preview & copy button (never exposes token!)
    expect(screen.getByTestId("whatsapp-unavailable-message")).toHaveTextContent(
      PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR
    );
    expect(screen.getByTestId("whatsapp-inquiry-preview")).toHaveTextContent(
      "ORD-2026-0042"
    );
    expect(screen.getByTestId("whatsapp-inquiry-preview")).not.toHaveTextContent(
      "DEMO-VALID-0042"
    );
    expect(screen.getByTestId("copy-inquiry-btn")).toBeInTheDocument();

    // Demo panel MUST NOT appear in regular customer view
    expect(
      screen.queryByTestId("public-tracking-demo-panel")
    ).not.toBeInTheDocument();

    // Zero financials, zero login/search forms, zero full customer name
    const fullText = container.textContent ?? "";
    expect(fullText).not.toContain("26,024");
    expect(fullText).not.toContain("16,024");
    expect(fullText).not.toContain("ر.س");
    expect(fullText).not.toContain("كشف الحساب");
    expect(fullText).not.toContain("تسجيل الدخول");
    expect(fullText).not.toContain("مؤسسة الريان للمقاولات");
    expect(container.querySelector('input[type="search"]')).toBeNull();
  });

  it("renders official WhatsApp launch link without tracking token when configured (Scenario 17)", () => {
    const response = makeOrd42ValidResponse("+966500000000");
    render(
      <PublicTrackingClient
        initialResponse={response}
        initialToken="DEMO-VALID-0042"
        isDemoMode={false}
      />
    );

    const waLink = screen.getByTestId("whatsapp-contact-link");
    expect(waLink).toHaveAttribute("target", "_blank");
    expect(waLink.getAttribute("href")).toContain("https://wa.me/966500000000");
    expect(waLink.getAttribute("href")).not.toContain("DEMO-VALID-0042");
  });

  it("renders safe missing, invalid, and expired states with zero order leakage (Scenarios 11, 12, 13)", () => {
    const missingResponse: PublicTrackingApiResponse = {
      ok: false,
      schemaVersion: PUBLIC_TRACKING_SCHEMA_VERSION,
      generatedAt: "2026-11-25T07:00:00+03:00",
      state: "MISSING_TOKEN",
      errorTitleAr: PUBLIC_MISSING_TOKEN_TITLE_AR,
      errorMessageAr: PUBLIC_MISSING_TOKEN_MESSAGE_AR,
      tracking: null,
      factory: BASE_FACTORY,
    };

    const { rerender, container } = render(
      <PublicTrackingClient
        initialResponse={missingResponse}
        initialToken=""
        isDemoMode={false}
      />
    );
    expect(screen.getByTestId("state-card-title")).toHaveTextContent(
      PUBLIC_MISSING_TOKEN_TITLE_AR
    );
    expect(container.textContent).not.toContain("ORD-2026-0042");
    expect(container.querySelector("input")).toBeNull();

    // Expired state
    rerender(
      <PublicTrackingClient
        initialResponse={{
          ...missingResponse,
          state: "EXPIRED_TOKEN",
          errorTitleAr: PUBLIC_EXPIRED_LINK_TITLE_AR,
          errorMessageAr: PUBLIC_EXPIRED_LINK_MESSAGE_AR,
        }}
        initialToken="DEMO-EXPIRED"
        isDemoMode={false}
      />
    );
    expect(screen.getByTestId("state-card-title")).toHaveTextContent(
      PUBLIC_EXPIRED_LINK_TITLE_AR
    );
    expect(container.textContent).not.toContain("ORD-2026-0042");

    // Invalid state
    rerender(
      <PublicTrackingClient
        initialResponse={{
          ...missingResponse,
          state: "INVALID_TOKEN",
          errorTitleAr: PUBLIC_INVALID_LINK_TITLE_AR,
          errorMessageAr: PUBLIC_INVALID_LINK_MESSAGE_AR,
        }}
        initialToken="DEMO-INVALID"
        isDemoMode={false}
      />
    );
    expect(screen.getByTestId("state-card-title")).toHaveTextContent(
      PUBLIC_INVALID_LINK_TITLE_AR
    );
    expect(container.textContent).not.toContain("ORD-2026-0042");
  });

  it("mounts demo scenario switcher ONLY when demo=1 is enabled", () => {
    const response: PublicTrackingApiResponse = {
      ...makeOrd42ValidResponse(null),
      demoCatalog: PUBLIC_DEMO_SCENARIOS,
    };
    render(
      <PublicTrackingClient
        initialResponse={response}
        initialToken="DEMO-VALID-0042"
        isDemoMode={true}
      />
    );

    expect(screen.getByTestId("public-tracking-demo-panel")).toBeInTheDocument();
    expect(screen.getByTestId("demo-scenario-split_732")).toBeInTheDocument();
    expect(screen.getByTestId("demo-scenario-expired")).toBeInTheDocument();
  });
});
