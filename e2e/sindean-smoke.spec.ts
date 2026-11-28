import { expect, test, type Page } from "@playwright/test";

/**
 * SINDEAN Multi-Screen End-to-End Smoke & Production Security Suite (`pnpm test:e2e`)
 *
 * Verifies the live Next.js + PostgreSQL production server in strict fail-closed auth mode:
 *  - Unauthenticated access to internal pages/APIs & Portal is blocked (401 / redirect to /login)
 *  - `/login` leaks ZERO `Demo@1234` credentials or demo role explorer
 *  - Server-side RBAC blocks cross-role escalation (`station_worker` -> 403 on payments; external -> 403 on internal APIs)
 *  - Authenticated `factory_manager` core lifecycle sweep (13 screens): HTTP 200, 0 errors, 0px overflow
 *  - Live Executive Dashboard operational reconciliation & Command Palette
 *  - Authenticated Distributor & Customer Portal isolation (1440px & 390px) with `?userId=` spoofing neutralized
 *  - Public tracking zero-financial privacy contract & append-only audit guard
 */

interface PageErrorCollector {
  consoleErrors: string[];
  pageErrors: string[];
  httpErrors: string[];
}

const E2E_PASSWORD = process.env.SINDEAN_DEMO_PASSWORD ?? "Demo@1234";

function attachStrictMonitors(page: Page): PageErrorCollector {
  const collector: PageErrorCollector = {
    consoleErrors: [],
    pageErrors: [],
    httpErrors: [],
  };

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      collector.consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    collector.pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      collector.httpErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return collector;
}

async function loginAs(page: Page, identifier: string) {
  const res = await page.request.post("/api/auth/login", {
    data: { identifier, password: E2E_PASSWORD, remember: false },
  });
  expect(
    res.status(),
    `Expected HTTP 200 login for ${identifier}`
  ).toBe(200);
}

async function assertCleanRtlAndZeroOverflow(
  page: Page,
  collector: PageErrorCollector,
  routeLabel: string
) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    dir: document.documentElement.dir || document.body.dir || "rtl",
    bodyLen: document.body.innerText.trim().length,
  }));

  expect(
    metrics.bodyLen,
    `Expected non-empty rendered content on ${routeLabel}`
  ).toBeGreaterThan(80);
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected on ${routeLabel} (scrollWidth=${metrics.scrollWidth}, clientWidth=${metrics.clientWidth})`
  ).toBeLessThanOrEqual(metrics.clientWidth);
  expect(
    collector.httpErrors,
    `HTTP >= 400 responses on ${routeLabel}: ${collector.httpErrors.join(" | ")}`
  ).toHaveLength(0);
  expect(
    collector.consoleErrors,
    `Console errors on ${routeLabel}: ${collector.consoleErrors.join(" | ")}`
  ).toHaveLength(0);
  expect(
    collector.pageErrors,
    `Uncaught page errors on ${routeLabel}: ${collector.pageErrors.join(" | ")}`
  ).toHaveLength(0);
}

test.describe("SINDEAN Full-Stack Production Security & E2E Smoke Suite", () => {
  test("0. Production Security Lockdown: unauth blocked (401/redirect), /login hides Demo@1234, station_worker 403 on payments", async ({
    page,
    request,
    playwright,
  }) => {
    // Unauthenticated API requests MUST fail closed with 401 and zero customer PII
    const unauthPayApi = await request.get("/api/payments");
    expect(unauthPayApi.status()).toBe(401);
    const unauthPayText = await unauthPayApi.text();
    expect(unauthPayText).not.toContain("الريان");
    expect(unauthPayText).not.toContain("+966");

    // Unauthenticated SSR pages MUST redirect to /login with zero financial/customer HTML leak
    const unauthPayPage = await request.get("/payments", { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(unauthPayPage.status());
    expect(unauthPayPage.headers()["location"]).toContain("/login");
    expect(await unauthPayPage.text()).not.toContain("16,024.50");

    const unauthPortalPage = await request.get("/portal?userId=USR-DIST-001", {
      maxRedirects: 0,
    });
    expect([302, 303, 307, 308]).toContain(unauthPortalPage.status());
    expect(unauthPortalPage.headers()["location"]).toContain("/login");
    expect(await unauthPortalPage.text()).not.toContain("16,024.50");

    // /login MUST NOT expose Demo@1234 or demo-role-explorer in production
    const loginCollector = attachStrictMonitors(page);
    const loginRes = await page.goto("/login", { waitUntil: "networkidle" });
    expect(loginRes?.status()).toBe(200);
    const loginText = await page.locator("body").innerText();
    expect(loginText).not.toContain("Demo@1234");
    await expect(page.getByTestId("demo-role-explorer")).toHaveCount(0);
    await assertCleanRtlAndZeroOverflow(page, loginCollector, "/login");

    // station_worker session MUST receive 403 FORBIDDEN_ROLE on POST /api/payments/actions (zero fallbackRole escalation!)
    const workerCtx = await playwright.request.newContext({
      baseURL: "http://localhost:3000",
    });
    try {
      const wLogin = await workerCtx.post("/api/auth/login", {
        data: { identifier: "station@sindean.sa", password: E2E_PASSWORD },
      });
      expect(wLogin.status()).toBe(200);

      const wPayAction = await workerCtx.post("/api/payments/actions", {
        data: {
          action: "CONFIRM_PAYMENT",
          role: "finance_officer",
          paymentId: "PAY-001",
        },
      });
      expect(wPayAction.status()).toBe(403);

      const wPayPage = await workerCtx.get("/payments", { maxRedirects: 0 });
      expect([302, 303, 307, 308]).toContain(wPayPage.status());
      expect(wPayPage.headers()["location"]).toContain("/station");
    } finally {
      await workerCtx.dispose();
    }
  });

  test("1. Core Lifecycle Sweep (authenticated factory_manager across 13 screens): HTTP 200, 0 errors, 0px overflow", async ({
    page,
  }) => {
    await loginAs(page, "manager@sindean.sa");

    const lifecycleRoutes: Array<{ path: string; mustContain: string }> = [
      { path: "/configurator", mustContain: "سنديان" },
      { path: "/order-review", mustContain: "ORD-2026-0042" },
      { path: "/orders", mustContain: "ORD-2026-0042" },
      { path: "/approval", mustContain: "الاعتماد" },
      { path: "/work-orders", mustContain: "أوامر التشغيل" },
      { path: "/production-board", mustContain: "ORD-2026-0042" },
      { path: "/station?station=CUTTING", mustContain: "القص" },
      { path: "/quality?orderId=ORD-2026-0042", mustContain: "الجودة" },
      { path: "/inventory", mustContain: "المخزون" },
      { path: "/payments", mustContain: "ORD-2026-0042" },
      { path: "/delivery", mustContain: "التسليم" },
      { path: "/workflow", mustContain: "ORD-2026-0042" },
      {
        path: "/audit?orderId=ORD-2026-0042",
        mustContain: "السجل غير قابل للتعديل أو الحذف",
      },
    ];

    for (const route of lifecycleRoutes) {
      const collector = attachStrictMonitors(page);
      const response = await page.goto(route.path, {
        waitUntil: "networkidle",
      });
      expect(response?.status(), `HTTP status for ${route.path}`).toBe(200);
      await expect(page.locator("body")).toContainText(route.mustContain);
      await assertCleanRtlAndZeroOverflow(page, collector, route.path);
    }
  });

  test("2. Executive Dashboard (02): Live Operational Reconciliation Panel (6 modules), ORD-2026-0042 (7/12 = 58.3%) & Command Palette", async ({
    page,
  }) => {
    await loginAs(page, "manager@sindean.sa");

    const collector = attachStrictMonitors(page);
    const res = await page.goto("/dashboard", { waitUntil: "networkidle" });
    expect(res?.status()).toBe(200);

    await expect(
      page.getByTestId("executive-live-operations-panel")
    ).toBeVisible();
    await expect(page.getByTestId("live-modules-badge")).toContainText(
      "6 أقسام متصلة"
    );
    await expect(
      page.getByTestId("executive-live-operations-panel")
    ).toContainText("ORD-2026-0042");
    await expect(
      page.getByTestId("executive-live-operations-panel")
    ).toContainText("58.3%");

    for (const tileId of [
      "live-tile-shopfloor",
      "live-tile-workorders",
      "live-tile-finance",
      "live-tile-workflow",
      "live-tile-inventory",
      "live-tile-delivery",
    ]) {
      await expect(page.getByTestId(tileId)).toBeVisible();
    }

    await page.getByTestId("open-command-palette").click();
    await expect(page.getByTestId("command-palette-modal")).toBeVisible();
    await page.getByTestId("command-palette-input").fill("0058");
    await expect(page.getByTestId("command-palette-modal")).toContainText(
      "ORD-2026-0058"
    );
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette-modal")).toBeHidden();

    await assertCleanRtlAndZeroOverflow(page, collector, "/dashboard");
  });

  test("3. Dealer & Customer Portal (20): Authenticated Account Isolation, ?userId= Spoofing Neutralized & Mobile (390x844) Zero-Overflow", async ({
    page,
  }) => {
    // Desktop Distributor (authenticated as USR-DIST-001)
    await loginAs(page, "modern.doors@sindean.sa");
    const distCollector = attachStrictMonitors(page);
    const distRes = await page.goto("/portal?userId=USR-CUST-002", {
      waitUntil: "networkidle",
    });
    expect(distRes?.status()).toBe(200);
    await expect(page.getByTestId("portal-live-sync-badge")).toBeVisible();
    await expect(page.locator("body")).toContainText("معرض الأبواب الحديثة");
    await expect(page.locator("body")).toContainText("ORD-2026-0042");
    await expect(page.locator("body")).toContainText("58.3%");
    await expect(page.locator("body")).toContainText("16,024.50");
    await assertCleanRtlAndZeroOverflow(
      page,
      distCollector,
      "/portal distributor (1440px)"
    );

    // Mobile (390x844) Direct Customer (authenticated as USR-CUST-001, attempting ?userId=USR-DIST-001 spoof!)
    await page.request.post("/api/auth/logout");
    await loginAs(page, "alrayyan@sindean.sa");
    await page.setViewportSize({ width: 390, height: 844 });
    const custCollector = attachStrictMonitors(page);
    const custRes = await page.goto("/portal?userId=USR-DIST-001&role=distributor", {
      waitUntil: "networkidle",
    });
    expect(custRes?.status()).toBe(200);
    await expect(page.getByTestId("portal-live-sync-badge")).toBeVisible();
    await expect(page.locator("body")).toContainText("مؤسسة الريان للمقاولات");
    await expect(page.locator("body")).toContainText("ORD-2026-0042");
    await expect(page.locator("body")).not.toContainText("ORD-2026-0061");
    await expect(page.locator("body")).not.toContainText("ORD-2026-0074");
    await assertCleanRtlAndZeroOverflow(
      page,
      custCollector,
      "/portal customer (390px)"
    );
  });

  test("4. Public Tracking (21) Zero-Financial Privacy & Server-Side RBAC Security Contracts", async ({
    page,
    playwright,
  }) => {
    // Public tracking token works without login and NEVER leaks financial figures
    const trackCollector = attachStrictMonitors(page);
    const trackRes = await page.goto("/track?t=DEMO-VALID-0042", {
      waitUntil: "networkidle",
    });
    expect(trackRes?.status()).toBe(200);
    await expect(page.locator("body")).toContainText("ORD-2026-0042");
    await expect(page.locator("body")).toContainText("58.3%");
    await expect(page.locator("body")).not.toContainText("26,024.50");
    await expect(page.locator("body")).not.toContainText("16,024.50");
    await assertCleanRtlAndZeroOverflow(
      page,
      trackCollector,
      "/track?t=DEMO-VALID-0042"
    );

    // Authenticated Distributor -> 403 on /api/payments AND 403 on self-confirmation in /api/portal/actions
    const distCtx = await playwright.request.newContext({
      baseURL: "http://localhost:3000",
    });
    try {
      const dLogin = await distCtx.post("/api/auth/login", {
        data: { identifier: "modern.doors@sindean.sa", password: E2E_PASSWORD },
      });
      expect(dLogin.status()).toBe(200);

      const payDistRes = await distCtx.get("/api/payments?role=finance_officer");
      expect(payDistRes.status()).toBe(403);

      const selfConfirmRes = await distCtx.post("/api/portal/actions", {
        data: {
          action: "CONFIRM_PAYMENT_SELF",
          role: "distributor",
          userId: "USR-DIST-001",
          targetId: "PAY-PRT-6102",
        },
      });
      expect(selfConfirmRes.status()).toBe(403);
    } finally {
      await distCtx.dispose();
    }

    // Authenticated Factory Manager -> Append-Only Audit Trail deletion still strictly rejected with 403
    const mgrCtx = await playwright.request.newContext({
      baseURL: "http://localhost:3000",
    });
    try {
      const mLogin = await mgrCtx.post("/api/auth/login", {
        data: { identifier: "manager@sindean.sa", password: E2E_PASSWORD },
      });
      expect(mLogin.status()).toBe(200);

      const deleteAuditRes = await mgrCtx.post("/api/audit/actions", {
        data: {
          action: "DELETE_EVENT",
          role: "factory_manager",
          eventId: "CAUD-001",
        },
      });
      expect(deleteAuditRes.status()).toBe(403);
    } finally {
      await mgrCtx.dispose();
    }
  });
});
