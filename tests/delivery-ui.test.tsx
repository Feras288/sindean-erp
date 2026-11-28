import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DeliveryWorkspaceClient } from "@/components/delivery/DeliveryWorkspaceClient";
import {
  DELIVERY_SCHEMA_VERSION,
  type DeliveryWorkspaceResponse,
} from "@/domain/delivery/types";

function buildMockDeliveryWorkspace(
  overrides: Partial<DeliveryWorkspaceResponse> = {}
): DeliveryWorkspaceResponse {
  const nowIso = "2026-11-25T09:00:00.000Z";
  return {
    schemaVersion: DELIVERY_SCHEMA_VERSION,
    generatedAt: nowIso,
    role: "delivery_coordinator",
    actorName: "أ. طلال الحربي",
    actorTitleAr: "مسؤول التسليم والشحن",
    scopedDriverId: null,
    scopedDriverName: null,
    restrictedExternalRole: false,
    restrictedMessageAr: null,
    drivers: [
      {
        driverId: "DRV-01",
        fullName: "ف. محمد الزهراني",
        mobile: "+966552104488",
        vehiclePlate: "أ ب ج 4821",
        vehicleModelAr: "شاحنة سنديان #02",
        capacityDoors: 36,
        regionAr: "الرياض",
        isActive: true,
      },
    ],
    candidates: [
      {
        orderCode: "ORD-2026-0063",
        customerName: "شركة دار المعمار للتطوير",
        distributorName: null,
        billingPartyName: "شركة دار المعمار للتطوير",
        city: "الرياض",
        siteAddress: "الرياض — حي الملقا",
        recipientMobile: "+966562291188",
        orderStatus: "READY",
        totalDoors: 5,
        readyDoors: 5,
        deliveredDoorsCount: 0,
        allDoorsReady: true,
        allQcPassed: true,
        hasOperationalHold: false,
        operationalHoldReasonAr: null,
        doorCodes: ["DR-6301", "DR-6302", "DR-6303", "DR-6304", "DR-6305"],
        approvedTotalMinor: 1150000,
        netConfirmedPaidMinor: 1150000,
        pendingPaymentsMinor: 0,
        unpaidBalanceMinor: 0,
        requireFullPaymentBeforeDelivery: true,
        readyCompletedAt: nowIso,
      },
      {
        orderCode: "ORD-2026-0058",
        customerName: "شركة الأفق للمشاريع السكنية",
        distributorName: null,
        billingPartyName: "شركة الأفق للمشاريع السكنية",
        city: "الرياض",
        siteAddress: "الرياض",
        recipientMobile: "+966501148890",
        orderStatus: "READY",
        totalDoors: 8,
        readyDoors: 8,
        deliveredDoorsCount: 0,
        allDoorsReady: true,
        allQcPassed: true,
        hasOperationalHold: false,
        operationalHoldReasonAr: null,
        doorCodes: ["DR-5801"],
        approvedTotalMinor: 1500000,
        netConfirmedPaidMinor: 1200000,
        pendingPaymentsMinor: 0,
        unpaidBalanceMinor: 300000,
        requireFullPaymentBeforeDelivery: true,
        readyCompletedAt: nowIso,
      },
      {
        orderCode: "ORD-2026-0042",
        customerName: "مؤسسة الريان للمقاولات",
        distributorName: "معرض الأبواب الحديثة — جدة",
        billingPartyName: "مؤسسة الريان للمقاولات",
        city: "الرياض",
        siteAddress: "الرياض",
        recipientMobile: "+966554821930",
        orderStatus: "IN_PRODUCTION",
        totalDoors: 12,
        readyDoors: 7,
        deliveredDoorsCount: 0,
        allDoorsReady: false,
        allQcPassed: false,
        hasOperationalHold: false,
        operationalHoldReasonAr: null,
        doorCodes: ["DR-000481"],
        approvedTotalMinor: 2602450,
        netConfirmedPaidMinor: 1000000,
        pendingPaymentsMinor: 500000,
        unpaidBalanceMinor: 1602450,
        requireFullPaymentBeforeDelivery: true,
        readyCompletedAt: null,
      },
    ],
    permits: [
      {
        permitCode: "DP-2026-0041",
        orderCode: "ORD-2026-0068",
        customerName: "شركة تلال النرجس",
        distributorName: null,
        billingPartyName: "شركة تلال النرجس",
        city: "الرياض",
        siteAddress: "حي النرجس",
        recipientContactName: "م. بندر السبيعي",
        recipientMobile: "+966509981144",
        status: "LOADING",
        totalDoors: 4,
        doorCodes: ["DR-000681", "DR-000682", "DR-000683", "DR-000684"],
        scannedDoorCodes: ["DR-000681", "DR-000682"],
        approvedTotalHalala: 860000,
        confirmedPaidHalalaSnapshot: 860000,
        unpaidBalanceHalalaSnapshot: 0,
        issuedBy: "أ. طلال الحربي",
        issuedByRole: "مسؤول التسليم",
        issuedAt: nowIso,
        shipmentCode: null,
        driverId: null,
        driverName: null,
        vehiclePlate: null,
        scheduledDispatchAt: null,
        dispatchedBy: null,
        dispatchedAt: null,
        etaAt: null,
        deliveredAt: null,
        handoverRecipientName: null,
        handoverRecipientIdLast4: null,
        handoverRecipientMobile: null,
        handoverSignatureName: null,
        handoverConditionOk: true,
        handoverNotesAr: null,
        podPhotoMetadata: null,
        warrantyActivatedAt: null,
        exceptionReasonCode: null,
        exceptionNotesAr: null,
        exceptionReportedAt: null,
        source: "SEEDED",
      },
      {
        permitCode: "DP-2026-0040",
        orderCode: "ORD-2026-0069",
        customerName: "فيلا د. ناصر العبدالكريم",
        distributorName: null,
        billingPartyName: "فيلا د. ناصر العبدالكريم",
        city: "الرياض",
        siteAddress: "حي حطين",
        recipientContactName: "د. ناصر العبدالكريم",
        recipientMobile: "+966553318870",
        status: "DISPATCHED",
        totalDoors: 4,
        doorCodes: ["DR-000691", "DR-000692", "DR-000693", "DR-000694"],
        scannedDoorCodes: ["DR-000691", "DR-000692", "DR-000693", "DR-000694"],
        approvedTotalHalala: 920000,
        confirmedPaidHalalaSnapshot: 920000,
        unpaidBalanceHalalaSnapshot: 0,
        issuedBy: "أ. طلال الحربي",
        issuedByRole: "مسؤول التسليم",
        issuedAt: nowIso,
        shipmentCode: "SHP-2026-0018",
        driverId: "DRV-01",
        driverName: "ف. محمد الزهراني",
        vehiclePlate: "أ ب ج 4821",
        scheduledDispatchAt: nowIso,
        dispatchedBy: "أ. طلال الحربي",
        dispatchedAt: nowIso,
        etaAt: nowIso,
        deliveredAt: null,
        handoverRecipientName: null,
        handoverRecipientIdLast4: null,
        handoverRecipientMobile: null,
        handoverSignatureName: null,
        handoverConditionOk: true,
        handoverNotesAr: null,
        podPhotoMetadata: null,
        warrantyActivatedAt: null,
        exceptionReasonCode: null,
        exceptionNotesAr: null,
        exceptionReportedAt: null,
        source: "SEEDED",
      },
    ],
    auditEvents: [],
    ...overrides,
  };
}

describe("SINDEAN Screen 16 — DeliveryWorkspaceClient UI", () => {
  it("renders Dual-Gate eligibility list: enables issue button ONLY for fully ready & paid ORD-2026-0063, never for ORD-2026-0058 or ORD-2026-0042", () => {
    render(
      <DeliveryWorkspaceClient
        initialWorkspace={buildMockDeliveryWorkspace()}
        initialTab="eligibility"
      />
    );

    expect(screen.getByTestId("kpi-eligible-orders")).toHaveTextContent("1");
    expect(screen.getByTestId("issue-permit-btn-ORD-2026-0063")).toBeInTheDocument();
    expect(screen.queryByTestId("issue-permit-btn-ORD-2026-0058")).not.toBeInTheDocument();
    expect(screen.queryByTestId("issue-permit-btn-ORD-2026-0042")).not.toBeInTheDocument();
  });

  it("opens Issue Permit modal cleanly for eligible order ORD-2026-0063", async () => {
    const user = userEvent.setup();
    render(
      <DeliveryWorkspaceClient
        initialWorkspace={buildMockDeliveryWorkspace()}
        initialTab="eligibility"
      />
    );

    await user.click(screen.getByTestId("issue-permit-btn-ORD-2026-0063"));
    expect(screen.getByTestId("issue-permit-submit-btn")).toBeInTheDocument();
    await user.keyboard("{Escape}");
  });

  it("disables Dispatch on partially loaded DP-2026-0041 and opens Field Handover modal on in-transit DP-2026-0040", async () => {
    const user = userEvent.setup();
    render(
      <DeliveryWorkspaceClient
        initialWorkspace={buildMockDeliveryWorkspace()}
        initialTab="dispatch"
      />
    );

    expect(screen.getByTestId("open-dispatch-btn-DP-2026-0041")).toBeDisabled();

    await user.click(screen.getByTestId("delivery-tab-handover"));
    await user.click(screen.getByTestId("open-handover-btn-DP-2026-0040"));
    expect(screen.getByTestId("handover-signature-input")).toBeInTheDocument();
  });

  it("enforces driver scope banner and blocks external customer role cleanly", () => {
    const { unmount } = render(
      <DeliveryWorkspaceClient
        initialWorkspace={buildMockDeliveryWorkspace({
          role: "driver",
          scopedDriverId: "DRV-01",
          scopedDriverName: "ف. محمد الزهراني",
        })}
        initialTab="handover"
      />
    );
    expect(screen.getByTestId("driver-scope-banner")).toBeInTheDocument();
    unmount();

    render(
      <DeliveryWorkspaceClient
        initialWorkspace={buildMockDeliveryWorkspace({
          role: "customer",
          restrictedExternalRole: true,
          restrictedMessageAr: "مقيد داخلياً",
          permits: [],
          candidates: [],
        })}
      />
    );
    expect(screen.getByTestId("delivery-restricted-banner")).toBeInTheDocument();
  });
});
