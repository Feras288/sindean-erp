import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

const { mockCookiesStore, mockRedirect } = vi.hoisted(() => {
  const store = { cookieValue: undefined as string | undefined };
  const redirectFn = vi.fn((url: string) => {
    const err = new Error(`NEXT_REDIRECT:${url}`) as Error & {
      redirectUrl?: string;
    };
    err.redirectUrl = url;
    throw err;
  });
  return { mockCookiesStore: store, mockRedirect: redirectFn };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) =>
      name === "sindean_session" && mockCookiesStore.cookieValue
        ? { name, value: mockCookiesStore.cookieValue }
        : undefined,
  })),
}));

vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
  usePathname: () => "/login",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import DashboardPage from "@/app/dashboard/page";
import InventoryPage from "@/app/inventory/page";
import PaymentsPage from "@/app/payments/page";
import PortalPage from "@/app/portal/page";
import StationPage from "@/app/station/page";
import UsersPage from "@/app/users/page";
import { POST as approvalActionPost } from "@/app/api/approval/actions/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as changePasswordPost } from "@/app/api/auth/change-password/route";
import { GET as configuratorCustomersGet } from "@/app/api/configurator/customers/route";
import { GET as dashboardGet } from "@/app/api/dashboard/route";
import { GET as inventoryGet } from "@/app/api/inventory/route";
import { POST as inventoryActionPost } from "@/app/api/inventory/actions/route";
import { GET as paymentsGet } from "@/app/api/payments/route";
import { POST as paymentsActionPost } from "@/app/api/payments/actions/route";
import { GET as portalOrderGet } from "@/app/api/portal/orders/[orderCode]/route";
import { GET as portalGet } from "@/app/api/portal/route";
import { GET as qualityGet } from "@/app/api/quality/route";
import { GET as usersGet } from "@/app/api/users/route";
import { isEdgeAuthEnforced } from "@/lib/auth/edge-session";
import { PLATFORM_SESSION_COOKIE } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { executeIamUsersAction } from "@/lib/db/users-service";
import {
  isAutoSeedDisabled,
  isDemoToolsDisabled,
  isProductionAuthEnforced,
} from "@/lib/runtime/demo-guard";
import { assertProductionRuntimeConfiguration } from "@/lib/runtime/production-boot-guard";

const STRONG_PROD_SECRET =
  "sindean-wave1-prod-secret-0123456789abcdef0123456789abcdef012345";

async function expectRedirectTo(
  fn: () => Promise<unknown>,
  expectedPrefix: string
) {
  let caught: (Error & { redirectUrl?: string }) | null = null;
  try {
    await fn();
  } catch (err) {
    caught = err as Error & { redirectUrl?: string };
  }
  expect(caught, `Expected redirect starting with ${expectedPrefix}`).not.toBeNull();
  expect(caught?.redirectUrl).toBeDefined();
  expect(caught?.redirectUrl?.startsWith(expectedPrefix)).toBe(true);
}

describe("SINDEAN Wave 1 Security Hardening (P0-1 through P0-5 + P1-1)", () => {
  const origEnv = {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PHASE: process.env.NEXT_PHASE,
    SINDEAN_ENFORCE_AUTH: process.env.SINDEAN_ENFORCE_AUTH,
    NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH:
      process.env.NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH,
    SINDEAN_DISABLE_DEMO_TOOLS: process.env.SINDEAN_DISABLE_DEMO_TOOLS,
    NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS:
      process.env.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS,
    SINDEAN_DISABLE_AUTO_SEED: process.env.SINDEAN_DISABLE_AUTO_SEED,
    SINDEAN_ALLOW_DEMO_MODE: process.env.SINDEAN_ALLOW_DEMO_MODE,
    NEXT_PUBLIC_SINDEAN_ALLOW_DEMO_MODE:
      process.env.NEXT_PUBLIC_SINDEAN_ALLOW_DEMO_MODE,
    SINDEAN_SESSION_SECRET: process.env.SINDEAN_SESSION_SECRET,
    MES_SESSION_SECRET: process.env.MES_SESSION_SECRET,
    MES_ADMIN_PIN: process.env.MES_ADMIN_PIN,
  };

  const createdIamUserIds: string[] = [];
  const createdPhones: string[] = [];
  const createdPartyIds: string[] = [];

  async function ensureTestCustomerParty(partyId: string, displayName: string) {
    await prisma.financeBillingParty.upsert({
      where: { partyId },
      update: { displayName },
      create: {
        partyId,
        partyType: "DIRECT_CUSTOMER",
        displayName,
        city: "الرياض",
        mobile: "+966559990001",
        email: `${partyId.toLowerCase()}@example.sa`,
        whatsappVerified: false,
        contactStatus: "UNVERIFIED",
        paymentResponsibilityAr: "عميل مباشر — اختبار عزل أمني",
        source: "SEEDED",
      },
    });
    if (!createdPartyIds.includes(partyId)) {
      createdPartyIds.push(partyId);
    }
  }

  function restoreEnv() {
    mockCookiesStore.cookieValue = undefined;
    mockRedirect.mockClear();
    const envObj = process.env as Record<string, string | undefined>;
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete envObj[k];
      else envObj[k] = v;
    }
  }

  async function createAndLoginIamUser(params: {
    roleId:
      | "station_worker"
      | "finance_officer"
      | "quality_inspector"
      | "warehouse_officer"
      | "sales_rep"
      | "customer";
    fullName: string;
    mobilePrefix: string;
    assignedStationCode?: "CLADDING" | "CUTTING" | "AUTO_LINE" | "FRAMES" | "PACKAGING";
    linkedCustomerId?: string;
    salesScopeId?: string;
  }) {
    const suffix = String(Math.floor(1000 + Math.random() * 8999));
    const mobile = `${params.mobilePrefix}${suffix}`;
    createdPhones.push(`+966${mobile.slice(1)}`);

    const prevEnforce = process.env.SINDEAN_ENFORCE_AUTH;
    delete process.env.SINDEAN_ENFORCE_AUTH;

    const created = await executeIamUsersAction({
      action: "CREATE_USER",
      role: "factory_manager",
      fullName: params.fullName,
      mobile,
      email: `${params.roleId}.${suffix}@sindean.sa`,
      roleId: params.roleId,
      assignedStationCode: params.assignedStationCode,
      linkedCustomerId: params.linkedCustomerId,
      salesScopeId: params.salesScopeId,
    });
    createdIamUserIds.push(created.affectedUserId!);

    if (prevEnforce !== undefined) {
      process.env.SINDEAN_ENFORCE_AUTH = prevEnforce;
    }

    const loginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: mobile,
          password: created.oneTimeTempPassword,
        }),
      })
    );
    expect(loginRes.status).toBe(200);
    const tempCookiePair = (loginRes.headers.get("set-cookie") ?? "").split(";")[0]!;

    // P0-2 (Wave 3): a one-time temporary credential must be replaced before the account can
    // reach any business API or SSR workspace — complete the mandatory change like a real user.
    const changeRes = await changePasswordPost(
      new Request("http://localhost:3000/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: tempCookiePair },
        body: JSON.stringify({
          currentPassword: created.oneTimeTempPassword,
          newPassword: `Wave1-Secure-${suffix}-Door`,
        }),
      })
    );
    expect(changeRes.status).toBe(200);
    const setCookie = changeRes.headers.get("set-cookie") ?? "";
    const cookiePair = setCookie.split(";")[0]!;
    const rawToken = decodeURIComponent(
      cookiePair.slice(`${PLATFORM_SESSION_COOKIE}=`.length)
    );
    return {
      userId: created.affectedUserId!,
      cookiePair,
      rawToken,
      mobile,
    };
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
    if (createdPartyIds.length > 0) {
      await prisma.financeBillingParty.deleteMany({
        where: { partyId: { in: createdPartyIds } },
      });
    }
    if (createdPhones.length > 0) {
      await prisma.loginThrottle.deleteMany({
        where: { OR: createdPhones.map((p) => ({ key: { contains: p } })) },
      });
      await prisma.authAuditLog.deleteMany({
        where: { identifier: { in: createdPhones } },
      });
      // Unified login identities materialized by the mandatory password change (Wave 3)
      const materializedUsers = await prisma.user.findMany({
        where: { phone: { in: createdPhones } },
        select: { id: true },
      });
      const materializedIds = materializedUsers.map((u) => u.id);
      if (materializedIds.length > 0) {
        await prisma.authAuditLog.deleteMany({ where: { userId: { in: materializedIds } } });
        await prisma.user.deleteMany({ where: { id: { in: materializedIds } } });
      }
    }
    await prisma.$disconnect();
  });

  it("P0-1: NODE_ENV=production fails closed automatically without env flags and refuses boot with weak secrets/PIN", () => {
    const envObj = process.env as Record<string, string | undefined>;
    envObj.NODE_ENV = "production";
    delete envObj.NEXT_PHASE;
    delete envObj.SINDEAN_ENFORCE_AUTH;
    delete envObj.NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH;
    delete envObj.SINDEAN_DISABLE_DEMO_TOOLS;
    delete envObj.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS;
    delete envObj.SINDEAN_DISABLE_AUTO_SEED;
    delete envObj.SINDEAN_ALLOW_DEMO_MODE;
    delete envObj.NEXT_PUBLIC_SINDEAN_ALLOW_DEMO_MODE;

    // Missing flags in NODE_ENV=production MUST fail closed!
    expect(isProductionAuthEnforced()).toBe(true);
    expect(isEdgeAuthEnforced()).toBe(true);
    expect(isDemoToolsDisabled()).toBe(true);
    expect(isAutoSeedDisabled()).toBe(true);

    // Boot guard refuses startup with weak secret or default PIN
    envObj.SINDEAN_SESSION_SECRET = "short";
    envObj.MES_ADMIN_PIN = "2026";
    expect(() => assertProductionRuntimeConfiguration()).toThrow(
      /PRODUCTION_SECRET_MISCONFIGURED/
    );

    // P0-6: the legacy shared-PIN MES console is disabled by default in production,
    // so a weak PIN no longer matters unless the console is deliberately re-enabled.
    envObj.SINDEAN_SESSION_SECRET = STRONG_PROD_SECRET;
    delete envObj.SINDEAN_ENABLE_LEGACY_MES;
    expect(() => assertProductionRuntimeConfiguration()).not.toThrow();

    envObj.SINDEAN_ENABLE_LEGACY_MES = "true";
    expect(() => assertProductionRuntimeConfiguration()).toThrow(
      /PRODUCTION_PIN_MISCONFIGURED/
    );

    // Succeeds when strong secret (>=32) & strong non-default PIN (>=6) are set
    envObj.MES_ADMIN_PIN = "94827163";
    expect(() => assertProductionRuntimeConfiguration()).not.toThrow();
    delete envObj.SINDEAN_ENABLE_LEGACY_MES;

    // Explicit SINDEAN_ENFORCE_AUTH=true ALWAYS beats SINDEAN_ALLOW_DEMO_MODE=true
    envObj.SINDEAN_ENFORCE_AUTH = "true";
    envObj.SINDEAN_ALLOW_DEMO_MODE = "true";
    expect(isProductionAuthEnforced()).toBe(true);
    expect(isEdgeAuthEnforced()).toBe(true);
  });

  it("P0-4: Eliminates fallbackRole privilege escalation across API routes (station_worker, finance_officer, quality_inspector, warehouse_officer, customer)", async () => {
    process.env.SINDEAN_ENFORCE_AUTH = "true";
    process.env.SINDEAN_DISABLE_DEMO_TOOLS = "true";
    process.env.SINDEAN_SESSION_SECRET = STRONG_PROD_SECRET;

    const worker = await createAndLoginIamUser({
      roleId: "station_worker",
      fullName: "عامل اختبار تصعيد",
      mobilePrefix: "055810",
      assignedStationCode: "CUTTING",
    });
    const finance = await createAndLoginIamUser({
      roleId: "finance_officer",
      fullName: "مالية اختبار تصعيد",
      mobilePrefix: "055820",
    });
    const qc = await createAndLoginIamUser({
      roleId: "quality_inspector",
      fullName: "جودة اختبار تصعيد",
      mobilePrefix: "055830",
    });
    const warehouse = await createAndLoginIamUser({
      roleId: "warehouse_officer",
      fullName: "مستودع اختبار تصعيد",
      mobilePrefix: "055840",
    });
    await ensureTestCustomerParty(
      "BP-CUST-ISOLATED-TEST",
      "شركة الأفق الجديد للمقاولات"
    );
    const cust = await createAndLoginIamUser({
      roleId: "customer",
      fullName: "عميل اختبار عزل",
      mobilePrefix: "055850",
      linkedCustomerId: "BP-CUST-ISOLATED-TEST",
    });

    // 1. station_worker MUST receive 403 FORBIDDEN_ROLE on payments, inventory, approval, dashboard
    const workerPayGet = await paymentsGet(
      new Request("http://localhost:3000/api/payments?role=finance_officer", {
        headers: { cookie: worker.cookiePair },
      })
    );
    expect(workerPayGet.status).toBe(403);
    expect(((await workerPayGet.json()) as { code: string }).code).toBe("FORBIDDEN_ROLE");

    const workerPayPost = await paymentsActionPost(
      new Request("http://localhost:3000/api/payments/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: worker.cookiePair },
        body: JSON.stringify({
          action: "CONFIRM_PAYMENT",
          role: "finance_officer",
          paymentId: "PAY-001",
        }),
      })
    );
    expect(workerPayPost.status).toBe(403);

    const workerInvPost = await inventoryActionPost(
      new Request("http://localhost:3000/api/inventory/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: worker.cookiePair },
        body: JSON.stringify({
          action: "EXECUTE_ISSUE_ORDER",
          role: "warehouse_manager",
          issueOrderId: "ISS-001",
        }),
      })
    );
    expect(workerInvPost.status).toBe(403);

    const workerApprPost = await approvalActionPost(
      new Request("http://localhost:3000/api/approval/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: worker.cookiePair },
        body: JSON.stringify({
          action: "APPROVE_ORDER",
          role: "factory_manager",
          orderCode: "ORD-2026-0051",
        }),
      })
    );
    expect(workerApprPost.status).toBe(403);

    const workerDashGet = await dashboardGet(
      new Request("http://localhost:3000/api/dashboard", {
        headers: { cookie: worker.cookiePair },
      })
    );
    expect(workerDashGet.status).toBe(403);

    // 2. finance_officer MUST be blocked from inventory & approval (403), but allowed on payments (200)
    const finInvPost = await inventoryActionPost(
      new Request("http://localhost:3000/api/inventory/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: finance.cookiePair },
        body: JSON.stringify({
          action: "EXECUTE_ISSUE_ORDER",
          role: "warehouse_manager",
          issueOrderId: "ISS-001",
        }),
      })
    );
    expect(finInvPost.status).toBe(403);

    const finPayGet = await paymentsGet(
      new Request("http://localhost:3000/api/payments", {
        headers: { cookie: finance.cookiePair },
      })
    );
    expect(finPayGet.status).toBe(200);

    // 3. quality_inspector MUST be blocked from payments (403), allowed on quality (200)
    const qcPayGet = await paymentsGet(
      new Request("http://localhost:3000/api/payments", {
        headers: { cookie: qc.cookiePair },
      })
    );
    expect(qcPayGet.status).toBe(403);

    const qcQualGet = await qualityGet(
      new Request("http://localhost:3000/api/quality", {
        headers: { cookie: qc.cookiePair },
      })
    );
    expect(qcQualGet.status).toBe(200);

    // 4. warehouse_officer MUST be blocked from payments (403), allowed on inventory via canonical alias (200)
    const whPayGet = await paymentsGet(
      new Request("http://localhost:3000/api/payments", {
        headers: { cookie: warehouse.cookiePair },
      })
    );
    expect(whPayGet.status).toBe(403);

    const whInvGet = await inventoryGet(
      new Request("http://localhost:3000/api/inventory", {
        headers: { cookie: warehouse.cookiePair },
      })
    );
    expect(whInvGet.status).toBe(200);

    // 5. External customer MUST be blocked with 403 FORBIDDEN_EXTERNAL_ROLE on internal APIs & sees 0 directory entries
    for (const res of await Promise.all([
      paymentsGet(
        new Request("http://localhost:3000/api/payments?role=finance_officer", {
          headers: { cookie: cust.cookiePair },
        })
      ),
      usersGet(
        new Request("http://localhost:3000/api/users?role=factory_manager", {
          headers: { cookie: cust.cookiePair },
        })
      ),
      inventoryGet(
        new Request("http://localhost:3000/api/inventory?role=warehouse_manager", {
          headers: { cookie: cust.cookiePair },
        })
      ),
    ])) {
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe(
        "FORBIDDEN_EXTERNAL_ROLE"
      );
    }

    const custDirRes = await configuratorCustomersGet(
      new Request("http://localhost:3000/api/configurator/customers", {
        headers: { cookie: cust.cookiePair },
      }) as never
    );
    expect(custDirRes.status).toBe(200);
    const custDirJson = (await custDirRes.json()) as { customers: unknown[] };
    expect(custDirJson.customers).toHaveLength(0);
  });

  it("P0-2 + P1-1: SSR pages reject unauthenticated users, ignore ?role=, block unauthorized roles, and honor instant DB revocation", async () => {
    process.env.SINDEAN_ENFORCE_AUTH = "true";
    process.env.SINDEAN_DISABLE_DEMO_TOOLS = "true";
    process.env.SINDEAN_SESSION_SECRET = STRONG_PROD_SECRET;

    // 1. Unauthenticated SSR requests -> redirect to /login?next=...
    mockCookiesStore.cookieValue = undefined;
    await expectRedirectTo(
      () => PaymentsPage({ searchParams: Promise.resolve({ role: "finance_officer" }) }),
      "/login?next=%2Fpayments"
    );
    await expectRedirectTo(
      () => UsersPage({ searchParams: Promise.resolve({ role: "factory_manager" }) }),
      "/login?next=%2Fusers"
    );
    await expectRedirectTo(() => DashboardPage(), "/login?next=%2Fdashboard");
    await expectRedirectTo(
      () => PortalPage({ searchParams: Promise.resolve({ userId: "USR-DIST-001" }) }),
      "/login?next=%2Fportal"
    );
    await expectRedirectTo(
      () => InventoryPage({ searchParams: Promise.resolve({ role: "warehouse_manager" }) }),
      "/login?next=%2Finventory"
    );

    // 2. Authenticated quality_inspector trying /payments?role=finance_officer -> redirected to /quality!
    const qc = await createAndLoginIamUser({
      roleId: "quality_inspector",
      fullName: "مراقب جودة SSR",
      mobilePrefix: "055860",
    });
    mockCookiesStore.cookieValue = qc.rawToken;
    await expectRedirectTo(
      () => PaymentsPage({ searchParams: Promise.resolve({ role: "finance_officer" }) }),
      "/quality"
    );

    // 3. Authenticated finance_officer trying /users?role=factory_manager -> redirected to /payments!
    const fin = await createAndLoginIamUser({
      roleId: "finance_officer",
      fullName: "مسؤول مالية SSR",
      mobilePrefix: "055870",
    });
    mockCookiesStore.cookieValue = fin.rawToken;
    await expectRedirectTo(
      () => UsersPage({ searchParams: Promise.resolve({ role: "factory_manager" }) }),
      "/payments"
    );

    // finance_officer CAN render /payments (ignoring ?role=factory_manager)
    const payElement = await PaymentsPage({
      searchParams: Promise.resolve({ role: "factory_manager" }),
    });
    expect(payElement.props.initialWorkspace.role).toBe("finance_officer");

    // 4. station_worker on /station?station=AUTO_LINE&role=factory_manager stays locked to CUTTING + station_worker!
    const worker = await createAndLoginIamUser({
      roleId: "station_worker",
      fullName: "عامل قص SSR",
      mobilePrefix: "055880",
      assignedStationCode: "CUTTING",
    });
    mockCookiesStore.cookieValue = worker.rawToken;
    const stElement = await StationPage({
      searchParams: Promise.resolve({ station: "AUTO_LINE", role: "factory_manager" }),
    });
    expect(stElement.props.initialWorkspace.role).toBe("station_worker");
    expect(stElement.props.initialWorkspace.station.stationCode).toBe("CUTTING");

    // 5. P1-1 Instant DB Revocation on SSR: disable finance_officer -> valid HMAC cookie immediately redirects to /login!
    delete process.env.SINDEAN_ENFORCE_AUTH;
    await executeIamUsersAction({
      action: "DISABLE_USER",
      role: "factory_manager",
      targetUserId: fin.userId,
      reasonCode: "ROLE_TRANSFER",
      reasonDetailsAr: "اختبار الإبطال الفوري على SSR",
    });
    process.env.SINDEAN_ENFORCE_AUTH = "true";
    mockCookiesStore.cookieValue = fin.rawToken;
    await expectRedirectTo(() => DashboardPage(), "/login?next=%2Fdashboard");
    await expectRedirectTo(
      () => PaymentsPage({ searchParams: Promise.resolve({}) }),
      "/login?next=%2Fpayments"
    );
  });

  it("P0-3: Portal ignores ?userId= spoofing, dynamically isolates new IamUser customers with zero fallback leakage, and hides demo switcher", async () => {
    process.env.SINDEAN_ENFORCE_AUTH = "true";
    process.env.SINDEAN_DISABLE_DEMO_TOOLS = "true";
    process.env.SINDEAN_SESSION_SECRET = STRONG_PROD_SECRET;

    // Create a brand-new real customer NOT in PORTAL_DEMO_USERS and NOT linked to Rayyan or Modern Doors
    await ensureTestCustomerParty(
      "BP-CUST-ISOLATED-TEST",
      "شركة الأفق الجديد للمقاولات"
    );
    const freshCust = await createAndLoginIamUser({
      roleId: "customer",
      fullName: "شركة الأفق الجديد للمقاولات",
      mobilePrefix: "055890",
      linkedCustomerId: "BP-CUST-ISOLATED-TEST",
    });

    // 1. API call attempting to spoof ?userId=USR-DIST-001&role=distributor
    const apiRes = await portalGet(
      new Request(
        "http://localhost:3000/api/portal?userId=USR-DIST-001&role=distributor",
        { headers: { cookie: freshCust.cookiePair } }
      )
    );
    expect(apiRes.status).toBe(200);
    const apiWs = (await apiRes.json()) as {
      portalUser: { userId: string; roleId: string };
      linkedAccount: { accountId: string; displayName: string };
      orders: unknown[];
      demoAccounts: unknown[];
      statement: { unpaidBalanceMinor: number };
    };
    expect(apiWs.portalUser.userId).toBe(freshCust.userId);
    expect(apiWs.portalUser.roleId).toBe("customer");
    expect(apiWs.linkedAccount.accountId).toBe("BP-CUST-ISOLATED-TEST");
    expect(apiWs.orders).toHaveLength(0); // ZERO leakage of ORD-2026-0042 or distributor orders!
    expect(apiWs.statement.unpaidBalanceMinor).toBe(0);
    expect(apiWs.demoAccounts).toHaveLength(0); // Demo account switcher strictly hidden!

    // 2. Direct order fetch for ORD-2026-0042 while spoofing ?userId=USR-DIST-001 -> 403 ORDER_OUT_OF_SCOPE
    const orderRes = await portalOrderGet(
      new Request(
        "http://localhost:3000/api/portal/orders/ORD-2026-0042?userId=USR-DIST-001",
        { headers: { cookie: freshCust.cookiePair } }
      ),
      { params: Promise.resolve({ orderCode: "ORD-2026-0042" }) }
    );
    expect(orderRes.status).toBe(403);

    // 3. SSR PortalPage attempting to spoof ?userId=USR-DIST-001&role=distributor -> strictly isolated!
    mockCookiesStore.cookieValue = freshCust.rawToken;
    const portalEl = await PortalPage({
      searchParams: Promise.resolve({
        userId: "USR-DIST-001",
        role: "distributor",
        demo: "1",
      }),
    });
    expect(portalEl.props.initialWorkspace.portalUser.userId).toBe(
      freshCust.userId
    );
    expect(portalEl.props.initialWorkspace.linkedAccount.accountId).toBe(
      "BP-CUST-ISOLATED-TEST"
    );
    expect(portalEl.props.initialWorkspace.orders).toHaveLength(0);
    expect(portalEl.props.initialWorkspace.demoAccounts).toHaveLength(0);
    expect(portalEl.props.showDemoPanelInitially).toBe(false);
  });
});
