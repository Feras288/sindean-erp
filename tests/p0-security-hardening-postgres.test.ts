import React from "react";
import { render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { POST as demoLoginPost } from "@/app/api/auth/demo-login/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as changePasswordPost } from "@/app/api/auth/change-password/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { POST as dashboardActionPost } from "@/app/api/dashboard/actions/route";
import { POST as documentsActionPost } from "@/app/api/documents/actions/route";
import { GET as orderDetailGet } from "@/app/api/orders/[orderCode]/route";
import { POST as orderDetailActionPost } from "@/app/api/orders/[orderCode]/actions/route";
import { GET as paymentsGet } from "@/app/api/payments/route";
import { POST as paymentsActionPost } from "@/app/api/payments/actions/route";
import { GET as settingsGet } from "@/app/api/settings/route";
import { GET as trackGet } from "@/app/api/track/route";
import { GET as usersGet } from "@/app/api/users/route";
import { POST as usersActionPost } from "@/app/api/users/actions/route";
import { LoginExperienceClient } from "@/components/auth/LoginExperienceClient";
import { SINDEAN_ROLES } from "@/domain/auth/roles";
import { getConfiguredAdminPin } from "@/lib/auth/mes-session";
import {
  getSessionSecret,
  PLATFORM_SESSION_COOKIE,
  resolveCookieSecureFlag,
  signPlatformSession,
} from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { executeIamUsersAction } from "@/lib/db/users-service";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { middleware } from "@/middleware";

vi.mock("next/navigation", () => ({
  usePathname: () => "/login",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const STRONG_PROD_SECRET =
  "sindean-test-prod-secret-9f8e7d6c5b4a3210fedcba9876543210abcdef12";

describe("SINDEAN P0 Production Security Hardening — Auth, Unified IAM, Revocation & Middleware", () => {
  const origEnv = {
    SINDEAN_ENFORCE_AUTH: process.env.SINDEAN_ENFORCE_AUTH,
    NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH:
      process.env.NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH,
    SINDEAN_DISABLE_DEMO_TOOLS: process.env.SINDEAN_DISABLE_DEMO_TOOLS,
    NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS:
      process.env.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS,
    SINDEAN_DISABLE_AUTO_SEED: process.env.SINDEAN_DISABLE_AUTO_SEED,
    SINDEAN_SESSION_SECRET: process.env.SINDEAN_SESSION_SECRET,
    MES_SESSION_SECRET: process.env.MES_SESSION_SECRET,
    MES_ADMIN_PIN: process.env.MES_ADMIN_PIN,
  };

  const createdIamUserIds: string[] = [];
  const createdTestPhones: string[] = [];

  function restoreEnv() {
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  /** P0-2 (Wave 3): replace the one-time credential like a real first sign-in; returns the new cookie. */
  async function completeMandatoryPasswordChange(
    tempCookiePair: string,
    tempPassword: string
  ): Promise<string> {
    const res = await changePasswordPost(
      new Request("http://localhost:3000/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: tempCookiePair },
        body: JSON.stringify({
          currentPassword: tempPassword,
          newPassword: `Hardening-${Math.floor(100000 + Math.random() * 899999)}-Door`,
        }),
      })
    );
    expect(res.status).toBe(200);
    return (res.headers.get("set-cookie") ?? "").split(";")[0]!;
  }

  afterEach(() => {
    restoreEnv();
  });

  afterAll(async () => {
    restoreEnv();
    if (createdIamUserIds.length > 0) {
      await prisma.iamUser.deleteMany({
        where: { userId: { in: createdIamUserIds } },
      });
    }
    if (createdTestPhones.length > 0) {
      await prisma.loginThrottle.deleteMany({
        where: {
          OR: createdTestPhones.map((p) => ({ key: { contains: p } })),
        },
      });
      await prisma.authAuditLog.deleteMany({
        where: { identifier: { in: createdTestPhones } },
      });
      // Unified login identities materialized by the mandatory password change (Wave 3)
      const materialized = await prisma.user.findMany({
        where: { phone: { in: createdTestPhones } },
        select: { id: true },
      });
      const ids = materialized.map((u) => u.id);
      if (ids.length > 0) {
        await prisma.authAuditLog.deleteMany({ where: { userId: { in: ids } } });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
    }
    await prisma.$disconnect();
  });

  it("1. Fixes broken role routing & 5-station invariant in SINDEAN_ROLES and hides Demo Explorer on /login when demo tools are disabled", () => {
    expect(SINDEAN_ROLES.production_manager.targetRoute).toBe("/production-board");
    expect(SINDEAN_ROLES.production_manager.routeImplemented).toBe(true);
    expect(SINDEAN_ROLES.production_manager.description.ar).not.toContain("المحطات الست");
    expect(SINDEAN_ROLES.production_manager.description.en).not.toContain("6 stations");
    expect(SINDEAN_ROLES.coordinator.routeImplemented).toBe(true);
    expect(SINDEAN_ROLES.sales_rep.routeImplemented).toBe(true);

    // Render /login with demoToolsDisabled=true -> ZERO demo explorer or Demo@1234 leaks
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    const { container } = render(
      React.createElement(LoginExperienceClient, { demoToolsDisabled: true })
    );
    expect(screen.queryByTestId("demo-role-explorer")).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("Demo@1234");
  });

  it("2. Enforces fail-fast session secrets/PIN, auto-seed guard, and reverse-proxy HTTPS cookie detection", () => {
    process.env.SINDEAN_ENFORCE_AUTH = "true";
    process.env.SINDEAN_SESSION_SECRET = "change-me-in-production-to-64-char-random-hex";
    process.env.MES_SESSION_SECRET = "short";
    process.env.MES_ADMIN_PIN = "2026";

    expect(() => getSessionSecret()).toThrow(/PRODUCTION_SECRET_MISCONFIGURED/);
    expect(() => getConfiguredAdminPin()).toThrow(/PRODUCTION_PIN_MISCONFIGURED/);
    expect(isAutoSeedDisabled()).toBe(true);

    process.env.SINDEAN_SESSION_SECRET = STRONG_PROD_SECRET;
    process.env.MES_ADMIN_PIN = "88442299";
    expect(getSessionSecret()).toBe(STRONG_PROD_SECRET);
    expect(getConfiguredAdminPin()).toBe("88442299");

    // Reverse proxy HTTPS header triggers Secure cookie even without process.env.HTTPS
    const proxyReq = new Request("http://internal-app:3000/api/auth/login", {
      headers: { "x-forwarded-proto": "https" },
    });
    expect(resolveCookieSecureFlag(proxyReq)).toBe(true);

    const localReq = new Request("http://localhost:3000/api/auth/login");
    expect(resolveCookieSecureFlag(localReq)).toBe(false);
  });

  it("3. Blocks all unauthenticated internal APIs (401), demo mutations (403), and legacy /api/track?samples=1 in enforced production mode", async () => {
    process.env.SINDEAN_ENFORCE_AUTH = "true";
    process.env.SINDEAN_DISABLE_DEMO_TOOLS = "true";
    process.env.SINDEAN_SESSION_SECRET = STRONG_PROD_SECRET;

    const unauthGets = await Promise.all([
      paymentsGet(new Request("http://localhost:3000/api/payments?role=finance_officer")),
      usersGet(new Request("http://localhost:3000/api/users?role=factory_manager")),
      settingsGet(new Request("http://localhost:3000/api/settings?role=factory_manager")),
    ]);
    for (const res of unauthGets) {
      expect(res.status).toBe(401);
      const j = (await res.json()) as { code?: string };
      expect(j.code).toBe("UNAUTHORIZED");
    }

    const unauthDashAction = await dashboardActionPost(
      new Request("http://localhost:3000/api/dashboard/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request_restock", materialId: "m1", requestedQty: 10 }),
      })
    );
    expect(unauthDashAction.status).toBe(401);

    // Demo login & demo-only actions across previously unguarded routes -> 403 DEMO_TOOLS_DISABLED
    const demoLoginRes = await demoLoginPost(
      new Request("http://localhost:3000/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "factory_manager" }),
      })
    );
    expect(demoLoginRes.status).toBe(403);

    const docResetRes = await documentsActionPost(
      new Request("http://localhost:3000/api/documents/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESET_DOCUMENTS_DEMO", role: "factory_manager" }),
      })
    );
    expect(docResetRes.status).toBe(403);

    const orderSimNotifRes = await orderDetailActionPost(
      new Request("http://localhost:3000/api/orders/ORD-2026-0042/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SIMULATE_NOTIFICATION", role: "factory_manager" }),
      }),
      { params: Promise.resolve({ orderCode: "ORD-2026-0042" }) }
    );
    expect(orderSimNotifRes.status).toBe(403);

    // Legacy /api/track?samples=1 blocked without ?t= token
    const legacyTrackRes = await trackGet(
      new Request("http://localhost:3000/api/track?samples=1")
    );
    expect(legacyTrackRes.status).toBe(400);
  });

  it("4. Enforces Edge Middleware route guards: redirects unauthenticated pages, returns 401 on APIs, and isolates external & station_worker roles", async () => {
    process.env.SINDEAN_ENFORCE_AUTH = "true";
    process.env.SINDEAN_SESSION_SECRET = STRONG_PROD_SECRET;

    // Public routes remain accessible
    const homeRes = await middleware(new NextRequest("http://localhost:3000/"));
    expect(homeRes.status).toBe(200);
    const healthRes = await middleware(new NextRequest("http://localhost:3000/api/health"));
    expect(healthRes.status).toBe(200);

    // Unauthenticated internal page -> redirect to /login?next=...
    const dashUnauth = await middleware(new NextRequest("http://localhost:3000/dashboard"));
    expect(dashUnauth.status).toBe(307);
    expect(dashUnauth.headers.get("location")).toContain("/login?next=%2Fdashboard");

    // Unauthenticated internal API -> 401
    const apiUnauth = await middleware(
      new NextRequest("http://localhost:3000/api/payments?role=finance_officer")
    );
    expect(apiUnauth.status).toBe(401);

    // Authenticated external customer trying to visit /users -> redirected to /portal; hitting /api/users -> 403
    const custToken = signPlatformSession({
      userId: "cust-1",
      iamUserId: "USR-CUST-001",
      email: "alrayyan@sindean.sa",
      fullName: "مؤسسة الريان للمقاولات",
      organization: "مؤسسة الريان",
      role: "customer",
      prismaRole: "CUSTOMER",
      isDemoSession: false,
    });

    const custUsersPage = await middleware(
      new NextRequest("http://localhost:3000/users", {
        headers: { cookie: `${PLATFORM_SESSION_COOKIE}=${custToken}` },
      })
    );
    expect(custUsersPage.status).toBe(307);
    expect(custUsersPage.headers.get("location")).toContain("/portal");

    const custUsersApi = await middleware(
      new NextRequest("http://localhost:3000/api/users?role=factory_manager", {
        headers: { cookie: `${PLATFORM_SESSION_COOKIE}=${custToken}` },
      })
    );
    expect(custUsersApi.status).toBe(403);

    // Station worker trying to visit /payments -> redirected to /station
    const workerToken = signPlatformSession({
      userId: "sw-1",
      iamUserId: "USR-SW-001",
      email: "station@sindean.sa",
      fullName: "ف. سلمان العتيبي",
      organization: "محطة القص",
      role: "station_worker",
      prismaRole: "STATION_WORKER",
      isDemoSession: false,
    });
    const workerPayPage = await middleware(
      new NextRequest("http://localhost:3000/payments", {
        headers: { cookie: `${PLATFORM_SESSION_COOKIE}=${workerToken}` },
      })
    );
    expect(workerPayPage.status).toBe(307);
    expect(workerPayPage.headers.get("location")).toContain("/station");
  });

  it("5. Unifies Screen 18 IamUser -> /api/auth/login (all 10 roles), prevents ?role= spoofing, enforces instant revocation on disable, and applies dynamic sales_rep scoping", async () => {
    const suffix = String(Math.floor(1000 + Math.random() * 8999));
    const finMobile = `055910${suffix}`;
    const finNormalized = `+966${finMobile.slice(1)}`;
    createdTestPhones.push(finNormalized);

    // 5a. Create a brand-new finance_officer directly in Screen 18 IAM (NOT in legacy User table!)
    const created = await executeIamUsersAction({
      action: "CREATE_USER",
      role: "factory_manager",
      fullName: "أ. بدر القحطاني — اختبار مالية",
      mobile: finMobile,
      email: `badr.fin.${suffix}@sindean.sa`,
      roleId: "finance_officer",
    });
    expect(created.affectedUserId).toBeTruthy();
    expect(created.oneTimeTempPassword).toBeTruthy();
    createdIamUserIds.push(created.affectedUserId!);

    // Enable strict production auth mode
    process.env.SINDEAN_ENFORCE_AUTH = "true";
    process.env.SINDEAN_SESSION_SECRET = STRONG_PROD_SECRET;

    // 5b. Login via /api/auth/login with newly created IAM user's mobile + one-time temp password
    const loginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: finMobile,
          password: created.oneTimeTempPassword,
        }),
      })
    );
    expect(loginRes.status).toBe(200);
    const loginJson = await loginRes.json();
    expect(loginJson.user.role).toBe("finance_officer");
    expect(loginJson.destination.route).toBe("/payments");

    const tempCookiePair = (loginRes.headers.get("set-cookie") ?? "").split(";")[0]!;
    expect(tempCookiePair).toContain(`${PLATFORM_SESSION_COOKIE}=`);

    // P0-2 (Wave 3): a one-time temporary credential cannot reach business APIs until changed
    const blockedBeforeChange = await paymentsGet(
      new Request("http://localhost:3000/api/payments", {
        headers: { cookie: tempCookiePair },
      })
    );
    expect(blockedBeforeChange.status).toBe(403);
    expect((await blockedBeforeChange.json()).code).toBe("PASSWORD_CHANGE_REQUIRED");
    const cookiePair = await completeMandatoryPasswordChange(
      tempCookiePair,
      created.oneTimeTempPassword!
    );

    // 5c. Attempt ?role=factory_manager spoofing as finance_officer -> server strictly ignores ?role= and enforces finance_officer!
    const spoofUsersRes = await usersGet(
      new Request("http://localhost:3000/api/users?role=factory_manager", {
        headers: { cookie: cookiePair },
      })
    );
    expect(spoofUsersRes.status).toBe(200);
    const spoofUsersJson = (await spoofUsersRes.json()) as {
      actingRole: string;
      users: unknown[];
    };
    expect(spoofUsersJson.actingRole).toBe("finance_officer");
    expect(spoofUsersJson.users).toHaveLength(0); // finance_officer cannot view IAM directory!

    // Also attempt POST /api/users/actions with spoofed body.role="factory_manager" -> 403 FORBIDDEN_ROLE
    const spoofUsersWrite = await usersActionPost(
      new Request("http://localhost:3000/api/users/actions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookiePair,
        },
        body: JSON.stringify({
          action: "DISABLE_USER",
          role: "factory_manager",
          targetUserId: "USR-CO-001",
          reasonCode: "ROLE_TRANSFER",
        }),
      })
    );
    expect(spoofUsersWrite.status).toBe(403);

    // 5d. Disable the finance_officer in Screen 18 -> IMMEDIATELY revokes live session & blocks login!
    await executeIamUsersAction({
      action: "DISABLE_USER",
      role: "factory_manager",
      targetUserId: created.affectedUserId!,
      reasonCode: "ROLE_TRANSFER",
      reasonDetailsAr: "اختبار إبطال الجلسة الفوري",
    });

    const meAfterDisable = await meGet(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { cookie: cookiePair },
      })
    );
    const meJson = (await meAfterDisable.json()) as { authenticated: boolean };
    expect(meJson.authenticated).toBe(false);

    const payAfterDisable = await paymentsGet(
      new Request("http://localhost:3000/api/payments", {
        headers: { cookie: cookiePair },
      })
    );
    expect(payAfterDisable.status).toBe(401);

    const reloginDisabled = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: finMobile,
          password: created.oneTimeTempPassword,
        }),
      })
    );
    expect(reloginDisabled.status).toBe(401);

    // 5e. Dynamic multi-rep scoping: a second sales_rep with scope SALES-SECOND-REP must NOT see Khaled's orders!
    const repSuffix = String(Math.floor(1000 + Math.random() * 8999));
    const repMobile = `055920${repSuffix}`;
    createdTestPhones.push(`+966${repMobile.slice(1)}`);
    const createdRep = await executeIamUsersAction({
      action: "CREATE_USER",
      role: "factory_manager",
      fullName: "سعد الحربي — مندوب ثانٍ",
      mobile: repMobile,
      email: `saad.rep.${repSuffix}@sindean.sa`,
      roleId: "sales_rep",
      salesScopeId: "REP-SAAD-TEST",
    });
    createdIamUserIds.push(createdRep.affectedUserId!);

    const repLoginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: repMobile,
          password: createdRep.oneTimeTempPassword,
        }),
      })
    );
    expect(repLoginRes.status).toBe(200);
    const repCookie = await completeMandatoryPasswordChange(
      (repLoginRes.headers.get("set-cookie") ?? "").split(";")[0]!,
      createdRep.oneTimeTempPassword!
    );

    const repPayRes = await paymentsGet(
      new Request("http://localhost:3000/api/payments?role=finance_officer", {
        headers: { cookie: repCookie },
      })
    );
    expect(repPayRes.status).toBe(200);
    const repPayJson = (await repPayRes.json()) as {
      role: string;
      scopedSalesRepId: string | null;
      orders: unknown[];
    };
    expect(repPayJson.role).toBe("sales_rep");
    expect(repPayJson.scopedSalesRepId).toBe("REP-SAAD-TEST");
    expect(repPayJson.orders).toHaveLength(0); // Zero leakage of REP-KHALID's orders!

    // Order 360 Detail also enforces dynamic salesRepId scope -> outOfScope: true on Khaled's ORD-2026-0042!
    const repOrderRes = await orderDetailGet(
      new Request("http://localhost:3000/api/orders/ORD-2026-0042?role=factory_manager", {
        headers: { cookie: repCookie },
      }),
      { params: Promise.resolve({ orderCode: "ORD-2026-0042" }) }
    );
    expect(repOrderRes.status).toBe(200);
    const repOrderJson = (await repOrderRes.json()) as {
      outOfScope: boolean;
      order: unknown;
    };
    expect(repOrderJson.outOfScope).toBe(true);
    expect(repOrderJson.order).toBeNull();

    // Logout revokes the live PostgreSQL IamUserSession immediately
    const logoutRes = await logoutPost(
      new Request("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: { cookie: repCookie },
      })
    );
    expect(logoutRes.status).toBe(200);

    const postLogoutPay = await paymentsActionPost(
      new Request("http://localhost:3000/api/payments/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: repCookie },
        body: JSON.stringify({
          action: "RECORD_PAYMENT",
          role: "sales_rep",
          orderCode: "ORD-2026-0042",
          amountMinor: 10000,
          method: "BANK_TRANSFER",
        }),
      })
    );
    expect(postLogoutPay.status).toBe(401);
  });
});
