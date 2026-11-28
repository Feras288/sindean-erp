import { afterEach, describe, expect, it } from "vitest";
import { POST as demoLoginPost } from "@/app/api/auth/demo-login/route";
import { POST as paymentsActionPost } from "@/app/api/payments/actions/route";
import { POST as portalActionPost } from "@/app/api/portal/actions/route";
import { GET as publicTrackingGet } from "@/app/api/public-tracking/route";
import { POST as publicTrackingActionPost } from "@/app/api/public-tracking/actions/route";
import { POST as workflowActionPost } from "@/app/api/workflow/actions/route";
import {
  isDemoOnlyActionName,
  isDemoToolsDisabled,
  resolveDemoFlag,
} from "../demo-guard";

describe("SINDEAN Production Demo-Tools Guard (SINDEAN_DISABLE_DEMO_TOOLS)", () => {
  const origServerFlag = process.env.SINDEAN_DISABLE_DEMO_TOOLS;
  const origPublicFlag = process.env.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS;

  afterEach(() => {
    if (origServerFlag === undefined) {
      delete process.env.SINDEAN_DISABLE_DEMO_TOOLS;
    } else {
      process.env.SINDEAN_DISABLE_DEMO_TOOLS = origServerFlag;
    }
    if (origPublicFlag === undefined) {
      delete process.env.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS;
    } else {
      process.env.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS = origPublicFlag;
    }
  });

  it("defaults to enabled when env var is unset and accurately classifies demo vs real operational actions", () => {
    delete process.env.SINDEAN_DISABLE_DEMO_TOOLS;
    delete process.env.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS;

    expect(isDemoToolsDisabled()).toBe(false);
    expect(resolveDemoFlag("1")).toBe(true);
    expect(resolveDemoFlag("true", true)).toBe(true);
    expect(resolveDemoFlag("0")).toBe(false);

    // Demo-only actions MUST be classified as demo
    expect(isDemoOnlyActionName("DEMO_RESET_PORTAL")).toBe(true);
    expect(isDemoOnlyActionName("RESET_DEMO_DATA")).toBe(true);
    expect(isDemoOnlyActionName("RESET_APPROVAL_DEMO")).toBe(true);
    expect(isDemoOnlyActionName("DEMO_SIMULATE_ORDER_PROGRESS")).toBe(true);
    expect(isDemoOnlyActionName("SIMULATE_STATION_ALERT")).toBe(true);
    expect(isDemoOnlyActionName("DEMO_RESET")).toBe(true);
    // P0-4: shop-floor simulation shortcuts fabricate history and are demo-only
    expect(isDemoOnlyActionName("SIM_START_OPERATION")).toBe(true);
    expect(isDemoOnlyActionName("SIM_QC_PASS")).toBe(true);
    expect(isDemoOnlyActionName("SIM_RECORD_SCAN")).toBe(true);
    expect(isDemoOnlyActionName("SIM_COMPLETE_REWORK_TO_REINSPECTION")).toBe(true);

    // Legitimate operational mutations MUST NEVER be blocked
    expect(isDemoOnlyActionName("CONFIRM_PAYMENT")).toBe(false);
    expect(isDemoOnlyActionName("REGISTER_PAYMENT")).toBe(false);
    expect(isDemoOnlyActionName("APPROVE_ORDER")).toBe(false);
    expect(isDemoOnlyActionName("PASS_INSPECTION")).toBe(false);
    expect(isDemoOnlyActionName("RELEASE_WORK_ORDER")).toBe(false);
    expect(isDemoOnlyActionName("ISSUE_DELIVERY_PERMIT")).toBe(false);
    expect(isDemoOnlyActionName("PUBLISH_CATALOG")).toBe(false);
  });

  it("blocks demo-login, demo resets/simulations with HTTP 403 and neutralizes ?demo=1 when SINDEAN_DISABLE_DEMO_TOOLS=true", async () => {
    process.env.SINDEAN_DISABLE_DEMO_TOOLS = "true";

    expect(isDemoToolsDisabled()).toBe(true);
    expect(resolveDemoFlag("1")).toBe(false);
    expect(resolveDemoFlag("true", true)).toBe(false);

    // 1. /api/auth/demo-login -> 403 DEMO_TOOLS_DISABLED
    const loginRes = await demoLoginPost(
      new Request("http://localhost:3000/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "factory_manager" }),
      })
    );
    expect(loginRes.status).toBe(403);
    const loginJson = (await loginRes.json()) as { code?: string };
    expect(loginJson.code).toBe("DEMO_TOOLS_DISABLED");

    // 2. /api/portal/actions DEMO_RESET_PORTAL & DEMO_SIMULATE_ORDER_PROGRESS -> 403
    const portalResetRes = await portalActionPost(
      new Request("http://localhost:3000/api/portal/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEMO_RESET_PORTAL",
          role: "distributor",
          userId: "USR-DIST-001",
        }),
      })
    );
    expect(portalResetRes.status).toBe(403);
    expect(((await portalResetRes.json()) as { code?: string }).code).toBe(
      "DEMO_TOOLS_DISABLED"
    );

    // 3. /api/payments/actions RESET_DEMO_DATA -> 403
    const payResetRes = await paymentsActionPost(
      new Request("http://localhost:3000/api/payments/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESET_DEMO_DATA",
          role: "finance_officer",
        }),
      })
    );
    expect(payResetRes.status).toBe(403);

    // 4. /api/workflow/actions RESET_DEMO_DATA -> 403
    const wfResetRes = await workflowActionPost(
      new Request("http://localhost:3000/api/workflow/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESET_DEMO_DATA",
          role: "factory_manager",
        }),
      })
    );
    expect(wfResetRes.status).toBe(403);

    // 5. /api/public-tracking/actions DEMO_RESET -> 403
    const trackResetRes = await publicTrackingActionPost(
      new Request("http://localhost:3000/api/public-tracking/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DEMO_RESET" }),
      })
    );
    expect(trackResetRes.status).toBe(403);

    // 6. GET /api/public-tracking?t=DEMO-VALID-0042&demo=1 strips demo catalog when disabled
    const trackGetRes = await publicTrackingGet(
      new Request(
        "http://localhost:3000/api/public-tracking?t=DEMO-VALID-0042&demo=1"
      )
    );
    expect(trackGetRes.status).toBe(200);
    const trackGetJson = (await trackGetRes.json()) as {
      demoCatalog?: unknown[] | null;
    };
    expect(trackGetJson.demoCatalog ?? []).toHaveLength(0);
  });
});
