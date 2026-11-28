import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postStationAction } from "@/app/api/station/actions/route";
import { StationTerminalClient } from "@/components/station/StationTerminalClient";
import { getStationWorkspace } from "@/lib/db/station-service";

vi.mock("next/navigation", () => ({
  usePathname: () => "/station",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

beforeEach(async () => {
  await postStationAction(
    new Request("http://localhost/api/station/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RESET_DEMO_DATA",
        stationCode: "CUTTING",
        role: "station_worker",
      }),
    })
  );

  // Wire fetch directly to real Next.js Route Handler for true full-stack React testing!
  global.fetch = vi.fn(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("/api/station/actions")) {
      return postStationAction(
        new Request("http://localhost/api/station/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: typeof init?.body === "string" ? init.body : "{}",
        })
      );
    }
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
  }) as typeof fetch;
});

afterEach(() => {
  cleanup();
});

describe("SINDEAN Screen 11 — Industrial Cutting Station Terminal UI", () => {
  it("renders Cutting Station header, 5 incoming doors + expand rework, completes full keyboard-wedge Scan -> Start -> Complete flow, rejects wrong-station DR-000488, handles camera fallback & offline overlay", async () => {
    const user = userEvent.setup();
    const initialWs = await getStationWorkspace({
      stationCode: "CUTTING",
      role: "station_worker",
    });

    render(<StationTerminalClient initialWorkspace={initialWs} />);

    // 1. Header & Industrial Identity
    expect(screen.getByTestId("station-header-title").textContent).toBe(
      "محطة القص"
    );
    expect(screen.getByTestId("station-operator-name").textContent).toBe(
      "أحمد الحربي"
    );
    expect(screen.getByTestId("station-riyadh-clock")).toBeTruthy();
    expect(screen.getByTestId("station-connectivity-pill").textContent).toContain(
      "جاهز للعمل"
    );

    // 2. Scenario 14: Incoming queue shows 5 doors by default, expanding reveals rework DR-000529
    const queuePanel = screen.getByTestId("incoming-queue-panel");
    expect(within(queuePanel).getByTestId("incoming-door-DR-000521")).toBeTruthy();
    expect(within(queuePanel).getByTestId("incoming-door-DR-000525")).toBeTruthy();
    expect(within(queuePanel).queryByTestId("incoming-door-DR-000529")).toBeNull();
    await user.click(screen.getByTestId("toggle-more-incoming-btn"));
    expect(within(queuePanel).getByTestId("incoming-door-DR-000529")).toBeTruthy();

    // 3. Scenario 1: Keyboard Wedge scan DR-000521 -> shows Door Card (does NOT auto-start!)
    const wedge = screen.getByTestId("scanner-wedge-input");
    await user.clear(wedge);
    await user.type(wedge, "DR-000521{Enter}");

    await waitFor(() => {
      expect(screen.getByTestId("state-door-ready")).toBeTruthy();
    });
    expect(screen.getByTestId("door-card-code").textContent).toBe("DR-000521");
    expect(screen.getByTestId("door-card-dimensions").textContent).toContain(
      "900 × 2100"
    );
    expect(screen.getByTestId("door-card-important-note").textContent).toContain(
      "تحقق من المقاس المعتمد"
    );

    // 4. Scenario 2: Start Operation -> Active Work timer + Complete button + leaves incoming queue
    await user.click(screen.getByTestId("station-start-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("state-active-work")).toBeTruthy();
    });
    expect(screen.getByTestId("active-timer-display")).toBeTruthy();
    expect(within(queuePanel).queryByTestId("incoming-door-DR-000521")).toBeNull();

    // 5. Scenario 12: Simulated Offline Overlay preserves active work & blocks actions
    await user.click(screen.getByTestId("open-tools-drawer-btn"));
    await user.click(screen.getByTestId("demo-toggle-offline-btn"));
    await user.click(screen.getByTestId("close-tools-drawer-btn"));
    expect(screen.getByTestId("station-offline-overlay").textContent).toContain(
      "انقطع الاتصال — لا تمسح الآن"
    );
    await user.click(screen.getByTestId("offline-restore-btn"));
    expect(screen.queryByTestId("station-offline-overlay")).toBeNull();
    // Still in active work for DR-000521!
    expect(screen.getByTestId("state-active-work")).toBeTruthy();

    // 6. Scenario 3: Complete Operation -> Huge Success confirmation -> Manual Next returns to Waiting Scan
    await user.click(screen.getByTestId("station-complete-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("state-success")).toBeTruthy();
    });
    expect(screen.getByTestId("success-destination-line").textContent).toContain(
      "DR-000521"
    );
    expect(screen.getByTestId("success-destination-line").textContent).toContain(
      "بانتظار الخط الآلي"
    );
    await user.click(screen.getByTestId("success-next-btn"));
    expect(screen.getByTestId("state-waiting-scan")).toBeTruthy();

    // 7. Scenario 4: Wrong-station scan DR-000488 -> Red Rejection Overlay with zero Start button!
    await user.click(screen.getByTestId("open-manual-btn"));
    await user.type(screen.getByTestId("manual-door-input"), "DR-000488");
    await user.click(screen.getByTestId("manual-verify-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("state-rejected")).toBeTruthy();
    });
    expect(screen.getByTestId("rejected-headline").textContent).toBe(
      "هذا الباب ليس لمحطتك"
    );
    expect(screen.getByTestId("rejected-location-line").textContent).toContain(
      "الخط الآلي"
    );
    expect(screen.queryByTestId("station-start-btn")).toBeNull();
    await user.click(screen.getByTestId("rejected-scan-another-btn"));

    // 8. Scenario 13: Camera Unsupported Fallback displays explicit honest Arabic guidance
    await user.click(screen.getByTestId("open-camera-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("camera-unsupported-banner")).toBeTruthy();
    });
    expect(
      screen.getByTestId("camera-unsupported-banner").textContent
    ).toContain("مسح QR بالكاميرا غير مدعوم في هذا المتصفح");
    await user.click(screen.getByTestId("camera-close-btn"));
    expect(screen.queryByTestId("camera-qr-modal")).toBeNull();
  });
});
