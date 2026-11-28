import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MesAdminClient } from "@/components/admin/MesAdminClient";
import { TrackPortalClient } from "@/components/track/TrackPortalClient";
import { PlatformProvider } from "@/context/PlatformContext";
import type { TrackingResultDto } from "@/lib/db/mes-repository";

vi.mock("next/navigation", () => ({
  usePathname: () => "/track",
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

const MOCK_TRACKING: TrackingResultDto = {
  orderNumber: "SND-ORD-2026-0811",
  rfqReferenceId: "SND-RFQ-2026-0988",
  customerName: "م. بندر السبيعي",
  companyName: "شركة تلال النرجس",
  customerTrack: "developer",
  city: "الرياض",
  projectName: "مجمع تلال النرجس السكني",
  finishCode: "SND-01",
  coreSpec: "acoustic-45",
  dimensionSpec: "100x220",
  frameSpec: "wpc-standard",
  totalDoors: 60,
  appliedTierId: "contractors",
  grandTotalSar: 82287.6,
  priority: "priority_b2b",
  targetDeliveryDate: new Date().toISOString(),
  currentStage: "LASER_QC",
  createdAt: new Date().toISOString(),
  doorSeries: {
    id: "najd-classic",
    sku: "SND-NJD-45",
    slug: "najd-classic-oak",
    nameAr: "سلسلة نجد — كلاسيك مودرن",
    nameEn: "Najd Series — Neo-Classic",
    image: "/images/door-najd.jpg",
  },
  batches: [
    {
      id: "batch-1",
      batchCode: "MES-RYD-2026-8841",
      qrSerial: "SND-QR-2026-8841-A01",
      qrSvg: "<svg><rect width='10' height='10'/></svg>",
      productionLine: "EXT-LINE-02 • CNC-04",
      roomTag: "الفلل 12–20",
      doorCount: 60,
      currentStage: "LASER_QC",
      qcLaserPassed: true,
      qcDensityKgM3: 694,
      qcMoisturePct: 0.31,
      warrantyActivatedAt: null,
      warrantyExpiresAt: null,
      events: [
        {
          id: "ev-1",
          stage: "LASER_QC",
          station: "Optical Metrology Station QC-1",
          operatorName: "م. نورة الدوسري",
          notesAr: "اجتياز الفحص الليزري",
          notesEn: "Passed optical laser QC",
          qcMetric: "Tolerance ±0.11mm",
          recordedAt: new Date().toISOString(),
        },
      ],
    },
  ],
};

describe("SINDEAN MES Tracking & Factory Admin UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders TrackPortalClient with 7-stage pipeline, scannable QR SVG, and audit timeline", () => {
    render(
      <PlatformProvider>
        <TrackPortalClient
          initialCode="SND-ORD-2026-0811"
          initialTracking={MOCK_TRACKING}
          initialSamples={[]}
        />
      </PlatformProvider>
    );

    expect(screen.getByTestId("tracked-order-number")).toHaveTextContent(
      "SND-ORD-2026-0811"
    );
    expect(screen.getByTestId("tracked-progress-pct")).toHaveTextContent("64%");
    expect(screen.getByTestId("tracked-qr-serial")).toHaveTextContent(
      "SND-QR-2026-8841-A01"
    );
    expect(screen.getByTestId("mes-qr-svg").innerHTML).toContain("<svg");
    expect(screen.getByTestId("stage-pill-LASER_QC")).toBeInTheDocument();
    expect(screen.getByTestId("mes-audit-timeline")).toHaveTextContent(
      "م. نورة الدوسري"
    );
  });

  it("authenticates operator on MesAdminClient and displays live MES batches & RFQ queue", async () => {
    const user = userEvent.setup();

    global.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/admin/mes/auth") && (!init || init.method !== "POST")) {
        return new Response(JSON.stringify({ authenticated: false }), {
          status: 200,
        });
      }
      if (url.includes("/api/admin/mes/auth") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            ok: true,
            authenticated: true,
            operatorName: "م. راشد القحطاني",
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/admin/mes/dashboard")) {
        return new Response(
          JSON.stringify({
            ok: true,
            operatorName: "م. راشد القحطاني",
            kpis: {
              activeBatches: 1,
              totalDoorsInPipeline: 60,
              qcPassRatePct: 100,
              installedBatches: 0,
              pendingRfqsCount: 1,
              catalogSeriesCount: 6,
              pricingTiersCount: 4,
            },
            batches: [
              {
                id: "batch-1",
                batchCode: "MES-RYD-2026-8841",
                qrSerial: "SND-QR-2026-8841-A01",
                productionLine: "EXT-LINE-02",
                roomTag: "الفلل 12–20",
                doorCount: 60,
                currentStage: "LASER_QC",
                qcLaserPassed: true,
                qcDensityKgM3: 694,
                qcMoisturePct: 0.31,
                warrantyActivatedAt: null,
                order: {
                  orderNumber: "SND-ORD-2026-0811",
                  customerName: "م. بندر السبيعي",
                  companyName: "شركة تلال النرجس",
                  customerTrack: "developer",
                  city: "الرياض",
                  projectName: "مجمع تلال النرجس السكني",
                  totalDoors: 60,
                  appliedTierId: "contractors",
                  grandTotalSar: 82287.6,
                  doorSeries: {
                    id: "najd-classic",
                    sku: "SND-NJD-45",
                    nameAr: "سلسلة نجد",
                    nameEn: "Najd Series",
                  },
                },
                latestEvent: null,
              },
            ],
            rfqs: [
              {
                id: "rfq-1",
                referenceId: "SND-RFQ-2026-1038",
                fullName: "م. وليد الشمراني",
                companyName: "أركان الغربية",
                phone: "+966 54 881 2290",
                email: "waleed@arkan.sa",
                city: "جدة",
                customerTrack: "contractor",
                estimatedQuantity: 85,
                doorModelId: "neom-aquashield",
                tierId: "contractors",
                estimatedTotalSar: 94834.15,
                status: "assigned_sales_engineer",
                convertedOrderNumber: null,
                notes: null,
                createdAt: new Date().toISOString(),
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    render(
      <PlatformProvider>
        <MesAdminClient />
      </PlatformProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("mes-login-form")).toBeInTheDocument();
    });

    await user.type(screen.getByTestId("mes-pin-input"), "2026");
    await user.click(screen.getByTestId("mes-login-submit"));

    await waitFor(() => {
      expect(
        screen.getByTestId("admin-batch-card-SND-ORD-2026-0811")
      ).toBeInTheDocument();
    });

    // Open Advance Stage modal
    await user.click(screen.getByTestId("advance-btn-SND-ORD-2026-0811"));
    expect(screen.getByTestId("advance-stage-modal")).toBeInTheDocument();

    // Switch to RFQs tab
    await user.click(screen.getByTestId("admin-tab-rfqs"));
    expect(
      screen.getByTestId("admin-rfq-row-SND-RFQ-2026-1038")
    ).toBeInTheDocument();
  });
});
