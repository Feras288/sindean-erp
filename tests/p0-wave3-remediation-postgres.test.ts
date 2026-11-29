import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { POST as approvalActionPost } from "@/app/api/approval/actions/route";
import { POST as changePasswordPost } from "@/app/api/auth/change-password/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as mesAuthPost } from "@/app/api/admin/mes/auth/route";
import { GET as readyGet } from "@/app/api/health/ready/route";
import { validateNewPassword } from "@/domain/auth/password-policy";
import {
  buildOwnerWhere,
  canAccessOwnedRecord,
  resolveCommercialDataScope,
  type CommercialDataScope,
} from "@/lib/auth/data-scope";
import { resolvePageAuthDecision } from "@/lib/auth/page-guard";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  PLATFORM_SESSION_COOKIE,
  signPlatformSession,
  type PlatformSessionPayload,
} from "@/lib/auth/session";
import {
  casUpdateBoardDoor,
  claimBoardDoorVersion,
  ConcurrentDoorModificationError,
} from "@/lib/db/board-door-cas";
import {
  ConfiguratorScopeError,
  createTemplateRecord,
  deleteTemplateRecord,
  getConfiguratorBootstrap,
  upsertConfiguratorDraft,
} from "@/lib/db/configurator-service";
import { getDocumentsWorkspace } from "@/lib/db/documents-service";
import { getOrderReviewBootstrap } from "@/lib/db/order-review-service";
import { prisma } from "@/lib/db/prisma";
import { getProductionBoardWorkspace } from "@/lib/db/production-board-service";
import { computeLockDurationMs } from "@/lib/security/auth-throttle";
import { resolveTrustedClientIp } from "@/lib/security/client-ip";
import type { CpqDraft } from "@/domain/cpq/types";

/**
 * P0 Wave 3 remediation regression suite (independent production-readiness audit):
 *   P0-1 cross-tenant isolation · P0-2 password change & mustChangePassword
 *   P0-3 finance-ledger single source of truth · P0-4 door optimistic locking
 *   P0-5 atomic approval · P0-6 brute-force throttling & legacy MES lockdown · P0-7 readiness
 */

const SCOPE_A: CommercialDataScope = {
  kind: "ACCOUNT",
  ownerAccountId: "BP-TEST-P0-ALPHA",
  ownerUserId: "USR-TEST-P0-ALPHA",
};
const SCOPE_B: CommercialDataScope = {
  kind: "ACCOUNT",
  ownerAccountId: "BP-TEST-P0-BRAVO",
  ownerUserId: "USR-TEST-P0-BRAVO",
};
const DRAFT_A = "DFT-P0W3-ALPHA";
const DRAFT_B = "DFT-P0W3-BRAVO";
const DRAFT_STAFF = "DFT-P0W3-STAFF";
const SUB_B = "ORD-2026-P0W3B";
const TEST_DOOR = "DR-P0W3-CAS-01";
const PW_USER_EMAIL = "p0w3-password-probe@sindean.sa";
const PW_USER_PHONE = "+966500009931";
const XFF_PROBE = "xff-rotation-probe@sindean.sa";

function draftRow(code: string, owner: CommercialDataScope | null, customerName: string) {
  return {
    draftCode: code,
    roleContext: owner ? "distributor" : "coordinator",
    customerSnapshotJson: {
      id: `cust-${code}`,
      customerCode: "CUST-P0",
      name: customerName,
      mobile: "0500000000",
      city: "الرياض",
      address: "عنوان اختبار",
      segment: "contractor",
      isSeeded: false,
    } as Prisma.InputJsonValue,
    linesJson: [] as Prisma.InputJsonValue,
    attachmentsMetaJson: [] as Prisma.InputJsonValue,
    status: "DRAFT",
    ownerAccountId: owner && owner.kind === "ACCOUNT" ? owner.ownerAccountId : null,
    ownerUserId: owner && owner.kind === "ACCOUNT" ? owner.ownerUserId : null,
  };
}

async function cleanup() {
  await prisma.configuratorDraft.deleteMany({
    where: {
      OR: [
        { draftCode: { in: [DRAFT_A, DRAFT_B, DRAFT_STAFF] } },
        { ownerAccountId: { in: ["BP-TEST-P0-ALPHA", "BP-TEST-P0-BRAVO"] } },
      ],
    },
  });
  await prisma.orderSubmission.deleteMany({ where: { orderCode: SUB_B } });
  await prisma.doorTemplate.deleteMany({
    where: { ownerAccountId: { in: ["BP-TEST-P0-ALPHA", "BP-TEST-P0-BRAVO"] } },
  });
  await prisma.doorTemplate.deleteMany({ where: { name: "قالب اختبار P0 مشترك" } });
  await prisma.productionBoardDoor.deleteMany({ where: { doorCode: TEST_DOOR } });
  await prisma.user.deleteMany({ where: { email: PW_USER_EMAIL } });
  await prisma.loginThrottle.deleteMany({
    where: {
      OR: [
        { key: { contains: XFF_PROBE } },
        { key: { contains: "pwchange:user:" } },
        { key: { startsWith: "mes-pin:" } },
      ],
    },
  });
  await prisma.authAuditLog.deleteMany({
    where: { identifier: { in: [XFF_PROBE, PW_USER_EMAIL] } },
  });
}

describe("P0 Wave 3 — independent audit remediation (PostgreSQL)", () => {
  beforeAll(async () => {
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  // ---------------------------------------------------------------------------
  // P0-1 Cross-tenant isolation
  // ---------------------------------------------------------------------------
  it("P0-1a: resolves strict ownership scopes for external actors only", () => {
    const staff = resolveCommercialDataScope({
      role: "coordinator",
      iamUserId: "USR-CO-001",
      userId: "u1",
      linkedDistributorId: null,
      linkedCustomerId: null,
    });
    expect(staff.kind).toBe("ALL");

    const dist = resolveCommercialDataScope({
      role: "distributor",
      iamUserId: "USR-DIST-001",
      userId: "u2",
      linkedDistributorId: "BP-DIST-MODERN",
      linkedCustomerId: null,
    });
    expect(dist).toEqual({
      kind: "ACCOUNT",
      ownerAccountId: "BP-DIST-MODERN",
      ownerUserId: "USR-DIST-001",
    });
    expect(canAccessOwnedRecord(dist, { ownerAccountId: "BP-DIST-MODERN" })).toBe(true);
    expect(canAccessOwnedRecord(dist, { ownerAccountId: "BP-CUST-RAYYAN" })).toBe(false);
    // Legacy rows without an owner are NEVER visible to external accounts
    expect(canAccessOwnedRecord(dist, { ownerAccountId: null, ownerUserId: null })).toBe(false);
    // External account with no identity at all gets an impossible filter
    expect(
      buildOwnerWhere({ kind: "ACCOUNT", ownerAccountId: null, ownerUserId: null })
    ).toEqual({ ownerUserId: "__NO_EXTERNAL_IDENTITY__" });
  });

  it("P0-1b: order-review & configurator never return another account's drafts, submissions or customers", async () => {
    await prisma.configuratorDraft.createMany({
      data: [
        draftRow(DRAFT_A, SCOPE_A, "عميل ألفا"),
        draftRow(DRAFT_B, SCOPE_B, "عميل برافو السري"),
        draftRow(DRAFT_STAFF, null, "عميل داخلي للمنسق"),
      ],
    });
    await prisma.orderSubmission.create({
      data: {
        orderCode: SUB_B,
        draftCode: DRAFT_B,
        idempotencyKey: `idem-${SUB_B}`,
        customerName: "عميل برافو السري",
        customerMobile: "0555555555",
        customerCity: "جدة",
        customerAddress: "عنوان برافو",
        totalLines: 1,
        totalDoors: 1,
        subtotalHalala: 100000,
        vatHalala: 15000,
        grandTotalHalala: 115000,
        linesSnapshotJson: [],
        pricingSummaryJson: {},
        declarationsJson: {},
        activityLogJson: [],
        ownerAccountId: "BP-TEST-P0-BRAVO",
        ownerUserId: "USR-TEST-P0-BRAVO",
      },
    });

    // Order review bootstrap scoped to account A
    const reviewA = await getOrderReviewBootstrap({ role: "distributor", scope: SCOPE_A });
    const draftCodesA = reviewA.recentDrafts.map((d) => d.draftCode);
    expect(draftCodesA).toContain(DRAFT_A);
    expect(draftCodesA).not.toContain(DRAFT_B);
    expect(draftCodesA).not.toContain(DRAFT_STAFF);
    expect(reviewA.recentSubmissions.map((s) => s.orderCode)).not.toContain(SUB_B);
    // No canonical ORD-2026-0042 reference demo (another customer's PII) for external accounts
    expect(reviewA.initialDraft.isReferenceScenario).toBe(false);
    expect(JSON.stringify(reviewA)).not.toContain("0504421100");

    // Direct object reference to B's draft / order is treated as not found
    const foreignDraft = await getOrderReviewBootstrap({
      role: "distributor",
      draftCode: DRAFT_B,
      scope: SCOPE_A,
    });
    expect(foreignDraft.initialDraft.draftId).not.toBe(DRAFT_B);
    expect(JSON.stringify(foreignDraft)).not.toContain("عميل برافو السري");
    const foreignOrder = await getOrderReviewBootstrap({
      role: "distributor",
      orderId: SUB_B,
      scope: SCOPE_A,
    });
    expect(foreignOrder.alreadySubmittedOrder).toBeNull();

    // Configurator bootstrap: no customer directory, no foreign drafts
    const cfgA = await getConfiguratorBootstrap(DRAFT_B, SCOPE_A);
    expect(cfgA.customers).toHaveLength(0);
    expect(cfgA.activeDraft.draftId).not.toBe(DRAFT_B);
    expect(cfgA.recentDrafts.map((d) => d.draftCode)).not.toContain(DRAFT_B);
    expect(JSON.stringify(cfgA)).not.toContain("عميل برافو السري");

    // Internal staff still see everything (no regression for factory roles)
    const staffReview = await getOrderReviewBootstrap({ role: "coordinator", draftCode: DRAFT_B });
    expect(staffReview.initialDraft.draftId).toBe(DRAFT_B);
  });

  it("P0-1c: an external account can never overwrite a foreign draft or mutate shared templates", async () => {
    const hijack: CpqDraft = {
      schemaVersion: "1.0.0",
      draftId: DRAFT_B,
      roleContext: "coordinator",
      customer: null,
      lines: [],
      attachments: [],
      paymentInfo: {
        hasPreliminaryDeposit: false,
        depositAmountSar: null,
        paymentMethod: "bank_transfer",
        referenceCode: "",
        collectionNote: "",
      } as unknown as CpqDraft["paymentInfo"],
      notes: "محاولة استيلاء",
      updatedAt: new Date().toISOString(),
    };
    const saved = await upsertConfiguratorDraft(hijack, "DRAFT", SCOPE_A);
    expect(saved.draft.draftId).not.toBe(DRAFT_B); // forked into a new owned draft
    expect(saved.draft.roleContext).toBe("distributor");
    const original = await prisma.configuratorDraft.findUnique({ where: { draftCode: DRAFT_B } });
    expect(original?.notes).not.toBe("محاولة استيلاء");
    expect(original?.ownerAccountId).toBe("BP-TEST-P0-BRAVO");
    const forked = await prisma.configuratorDraft.findUnique({
      where: { draftCode: saved.draft.draftId },
    });
    expect(forked?.ownerAccountId).toBe("BP-TEST-P0-ALPHA");

    // Shared (internal) template cannot be deleted by an external account
    const shared = await createTemplateRecord({
      name: "قالب اختبار P0 مشترك",
      configuration: {} as never,
    });
    await expect(deleteTemplateRecord(shared.id, SCOPE_A)).rejects.toBeInstanceOf(
      ConfiguratorScopeError
    );
    // Private template of account B cannot be deleted by account A
    const privateB = await createTemplateRecord(
      { name: "قالب برافو الخاص", configuration: {} as never },
      SCOPE_B
    );
    await expect(deleteTemplateRecord(privateB.id, SCOPE_A)).rejects.toBeInstanceOf(
      ConfiguratorScopeError
    );
    await expect(deleteTemplateRecord(privateB.id, SCOPE_B)).resolves.toBeUndefined();
    await deleteTemplateRecord(shared.id); // internal staff may manage shared templates
  });

  // ---------------------------------------------------------------------------
  // P0-2 Credentials
  // ---------------------------------------------------------------------------
  it("P0-2a: password policy rejects the published Demo@1234 and weak passwords", () => {
    expect(validateNewPassword("Demo@1234").ok).toBe(false);
    expect(validateNewPassword("short1").ok).toBe(false);
    expect(validateNewPassword("onlyletterspassword").ok).toBe(false);
    expect(
      validateNewPassword("waleed2026Doors", { personalTokens: ["waleed@moderndoors.sa"] }).ok
    ).toBe(false);
    expect(validateNewPassword("Riyadh-Oak-7731-Door").ok).toBe(true);
  });

  it("P0-2b: enforced mode redirects mustChangePassword sessions to /account/password before any workspace", () => {
    const session = {
      userId: "u",
      email: "x@sindean.sa",
      fullName: "x",
      organization: null,
      role: "production_manager",
      prismaRole: "PRODUCTION_MANAGER",
      isDemoSession: false,
      mustChangePassword: true,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60_000,
    } as unknown as PlatformSessionPayload;

    const blocked = resolvePageAuthDecision(
      session,
      { currentPath: "/dashboard", defaultRole: "factory_manager" },
      true
    );
    expect(blocked).toEqual({
      action: "redirect",
      destination: "/account/password?next=%2Fdashboard",
    });

    const allowed = resolvePageAuthDecision(
      session,
      {
        currentPath: "/account/password",
        defaultRole: "factory_manager",
        allowPendingPasswordChange: true,
      },
      true
    );
    expect(allowed.action).toBe("allow");
  });

  it("P0-2c: self-service change-password verifies the current password, enforces policy and rotates the hash", async () => {
    const user = await prisma.user.create({
      data: {
        email: PW_USER_EMAIL,
        phone: PW_USER_PHONE,
        fullName: "مستخدم اختبار تغيير كلمة المرور",
        role: "COORDINATOR",
        passwordHash: hashPassword("Initial-Pass-2026"),
      },
    });
    const token = signPlatformSession({
      userId: user.id,
      iamUserId: null,
      sessionId: null,
      email: PW_USER_EMAIL,
      fullName: user.fullName,
      organization: null,
      role: "coordinator",
      prismaRole: "COORDINATOR",
      isDemoSession: false,
      mustChangePassword: true,
    });
    const call = (body: unknown) =>
      changePasswordPost(
        new Request("http://localhost/api/auth/change-password", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            cookie: `${PLATFORM_SESSION_COOKIE}=${token}`,
          },
          body: JSON.stringify(body),
        })
      );

    const unauth = await changePasswordPost(
      new Request("http://localhost/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: "x", newPassword: "y" }),
      })
    );
    expect(unauth.status).toBe(401);

    const wrongCurrent = await call({
      currentPassword: "Not-The-Password-1",
      newPassword: "Riyadh-Oak-7731-Door",
    });
    expect(wrongCurrent.status).toBe(400);
    expect((await wrongCurrent.json()).error).toBe("INVALID_CURRENT_PASSWORD");

    const weak = await call({ currentPassword: "Initial-Pass-2026", newPassword: "Demo@1234" });
    expect(weak.status).toBe(400);
    expect((await weak.json()).error).toBe("PASSWORD_POLICY_FAILED");

    const ok = await call({
      currentPassword: "Initial-Pass-2026",
      newPassword: "Riyadh-Oak-7731-Door",
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie") ?? "").toContain(`${PLATFORM_SESSION_COOKIE}=`);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(verifyPassword("Riyadh-Oak-7731-Door", after.passwordHash)).toBe(true);
    expect(verifyPassword("Initial-Pass-2026", after.passwordHash)).toBe(false);
  });

  // ---------------------------------------------------------------------------
  // P0-3 Finance ledger single source of truth
  // ---------------------------------------------------------------------------
  it("P0-3: Documents statement for ORD-2026-0042 follows the finance ledger even if the JSON projection drifts", async () => {
    const detail = await prisma.orderDetailRecord.findUnique({
      where: { orderCode: "ORD-2026-0042" },
      select: { paymentsJson: true },
    });
    expect(detail).toBeTruthy();
    const original = detail!.paymentsJson;
    const drifted = (Array.isArray(original) ? original : []).map((p) => ({
      ...(p as Record<string, unknown>),
      status: "CONFIRMED", // simulate the live drift found in the audit
    }));

    try {
      await prisma.orderDetailRecord.update({
        where: { orderCode: "ORD-2026-0042" },
        data: { paymentsJson: drifted as Prisma.InputJsonValue },
      });
      const ws = await getDocumentsWorkspace({
        orderCode: "ORD-2026-0042",
        role: "factory_manager",
      });
      const st = ws.activeOrder.accountStatement;
      expect(st.confirmedPaidHalala).toBe(1_000_000);
      expect(st.pendingPaidHalala).toBe(500_000);
      expect(st.unpaidBalanceHalala).toBe(1_602_450); // 16,024.50 SAR — pending never reduces it
      expect(ws.activeOrder.deliveryPermit.eligible).toBe(false);
      expect(ws.activeOrder.deliveryPermit.unpaidBalanceHalala).toBe(1_602_450);
    } finally {
      await prisma.orderDetailRecord.update({
        where: { orderCode: "ORD-2026-0042" },
        data: { paymentsJson: original as Prisma.InputJsonValue },
      });
    }
  });

  // ---------------------------------------------------------------------------
  // P0-4 Door optimistic locking
  // ---------------------------------------------------------------------------
  it("P0-4: concurrent door writers — exactly one wins, the stale writer gets 409 instead of overwriting", async () => {
    // A fresh database (CI) has no board rows until the board is first materialized.
    await getProductionBoardWorkspace("production_manager");
    const template = await prisma.productionBoardDoor.findFirstOrThrow({
      where: { doorCode: "DR-000490" },
    });
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = template;
    void _id;
    void _c;
    void _u;
    await prisma.productionBoardDoor.create({
      data: {
        ...(rest as unknown as Prisma.ProductionBoardDoorUncheckedCreateInput),
        doorCode: TEST_DOOR,
        orderCode: "ORD-2026-P0W3",
        version: 1,
        source: "SEEDED",
        currentOperationJson: rest.currentOperationJson ?? Prisma.JsonNull,
        activeStopJson: rest.activeStopJson ?? Prisma.JsonNull,
        activeReworkJson: rest.activeReworkJson ?? Prisma.JsonNull,
        eventsJson: rest.eventsJson ?? [],
        qualityRecordsJson: rest.qualityRecordsJson ?? [],
      },
    });

    // Two actors loaded version 1 at the same time and race
    const results = await Promise.allSettled([
      claimBoardDoorVersion(TEST_DOOR, 1),
      claimBoardDoorVersion(TEST_DOOR, 1),
      claimBoardDoorVersion(TEST_DOOR, 1),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(rejected).toHaveLength(2);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(ConcurrentDoorModificationError);
    }

    // A stale full-row write can no longer clobber location/history
    await expect(
      casUpdateBoardDoor(TEST_DOOR, 1, { locationKind: "ready" })
    ).rejects.toBeInstanceOf(ConcurrentDoorModificationError);
    const newVersion = await casUpdateBoardDoor(TEST_DOOR, 2, {
      locationKind: "interstation_queue",
    });
    expect(newVersion).toBe(3);
    const row = await prisma.productionBoardDoor.findUniqueOrThrow({
      where: { doorCode: TEST_DOOR },
    });
    expect(row.version).toBe(3);
    expect(row.locationKind).toBe("interstation_queue");
  });

  // ---------------------------------------------------------------------------
  // P0-5 Atomic approval
  // ---------------------------------------------------------------------------
  it("P0-5: two simultaneous approvals of the same order → one 200 + one 409, no duplicate door serials or double allocation", async () => {
    const approve = () =>
      approvalActionPost(
        new Request("http://localhost/api/approval/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "APPROVE_ORDER",
            role: "factory_manager",
            orderCode: "ORD-2026-0051",
            withShortage: true,
            shortageAcknowledged: true,
            shortageHandlingNoteAr: "اختبار تزامن P0-5",
          }),
        })
      );
    const reset = () =>
      approvalActionPost(
        new Request("http://localhost/api/approval/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "RESET_APPROVAL_DEMO", role: "factory_manager" }),
        })
      );

    expect((await reset()).status).toBe(200);
    try {
      const before = await prisma.approvalSystemState.findUnique({ where: { id: "singleton" } });
      const archBefore = await prisma.approvalMaterialStock.findUniqueOrThrow({
        where: { materialCode: "MAT-ARCH-WPC" },
      });

      const [r1, r2] = await Promise.all([approve(), approve()]);
      const statuses = [r1.status, r2.status].sort();
      expect(statuses).toEqual([200, 409]);

      const after = await prisma.approvalSystemState.findUniqueOrThrow({
        where: { id: "singleton" },
      });
      // Exactly ONE reservation of 20 serials
      expect(after.lastIssuedDoorSerial - (before?.lastIssuedDoorSerial ?? 800)).toBe(20);

      const archAfter = await prisma.approvalMaterialStock.findUniqueOrThrow({
        where: { materialCode: "MAT-ARCH-WPC" },
      });
      expect(archAfter.physicalStock).toBe(archBefore.physicalStock); // never deducted
      expect(archAfter.reservedOtherOrders).toBeLessThanOrEqual(archAfter.physicalStock);

      const record = await prisma.approvalOrderRecord.findUniqueOrThrow({
        where: { orderCode: "ORD-2026-0051" },
      });
      const doors = (record.generatedDoorsJson as Array<{ doorId: string }> | null) ?? [];
      expect(doors).toHaveLength(20);
      expect(new Set(doors.map((d) => d.doorId)).size).toBe(20);
    } finally {
      await reset();
    }
  });

  // ---------------------------------------------------------------------------
  // P0-6 Brute force & legacy MES
  // ---------------------------------------------------------------------------
  it("P0-6a: rotating X-Forwarded-For can no longer reset the per-account login throttle", async () => {
    let lastStatus = 0;
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      const res = await loginPost(
        new Request("http://localhost:3000/api/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": `203.0.113.${attempt}`,
          },
          body: JSON.stringify({ identifier: XFF_PROBE, password: "WrongPassword123" }),
        })
      );
      lastStatus = res.status;
      if (attempt < 5) expect(res.status).toBe(401);
    }
    expect(lastStatus).toBe(429);
  });

  it("P0-6b: exponential backoff and spoof-proof client IP resolution", () => {
    expect(computeLockDurationMs(4, 5)).toBe(0);
    expect(computeLockDurationMs(5, 5)).toBe(30_000);
    expect(computeLockDurationMs(6, 5)).toBe(60_000);
    expect(computeLockDurationMs(9, 5)).toBe(480_000);
    expect(computeLockDurationMs(40, 5)).toBe(15 * 60_000);

    const spoofed = new Request("http://localhost/", {
      headers: { "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8" },
    });
    expect(resolveTrustedClientIp(spoofed)).toBeNull(); // no trusted proxy configured

    const prevHops = process.env.SINDEAN_TRUSTED_PROXY_HOPS;
    process.env.SINDEAN_TRUSTED_PROXY_HOPS = "1";
    try {
      const viaProxy = new Request("http://localhost/", {
        headers: { "x-forwarded-for": "6.6.6.6, 198.51.100.7" },
      });
      // Only the entry appended by OUR proxy is trusted; the client-supplied prefix is ignored
      expect(resolveTrustedClientIp(viaProxy)).toBe("198.51.100.7");
    } finally {
      if (prevHops === undefined) delete process.env.SINDEAN_TRUSTED_PROXY_HOPS;
      else process.env.SINDEAN_TRUSTED_PROXY_HOPS = prevHops;
    }
  });

  it("P0-6c: legacy shared-PIN MES console is unavailable when production auth is enforced", async () => {
    const env = process.env as Record<string, string | undefined>;
    const prev = env.SINDEAN_ENFORCE_AUTH;
    env.SINDEAN_ENFORCE_AUTH = "true";
    try {
      const res = await mesAuthPost(
        new Request("http://localhost/api/admin/mes/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin: "000000" }),
        })
      );
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe("LEGACY_MES_DISABLED");
    } finally {
      if (prev === undefined) delete env.SINDEAN_ENFORCE_AUTH;
      else env.SINDEAN_ENFORCE_AUTH = prev;
    }
  });

  // ---------------------------------------------------------------------------
  // P0-7 Readiness
  // ---------------------------------------------------------------------------
  it("P0-7: readiness probe reports ready only with a reachable, migrated database", async () => {
    const res = await readyGet();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("ready");
    expect(json.migrationsApplied).toBeGreaterThanOrEqual(3);
    // never exposes business data
    expect(JSON.stringify(json)).not.toMatch(/order|rfq|customer/i);
  });

  it("P0-1d: middleware keeps external accounts away from internal pages but allows /account/password", async () => {
    const { middleware } = await import("@/middleware");
    const env = process.env as Record<string, string | undefined>;
    const prev = env.SINDEAN_ENFORCE_AUTH;
    env.SINDEAN_ENFORCE_AUTH = "true";
    try {
      const token = signPlatformSession({
        userId: "u-dist",
        iamUserId: "USR-DIST-001",
        sessionId: null,
        email: "dist@sindean.sa",
        fullName: "موزع",
        organization: null,
        role: "distributor",
        prismaRole: "DISTRIBUTOR",
        isDemoSession: false,
      });
      const pageReq = new NextRequest("http://localhost:3000/account/password", {
        headers: { cookie: `${PLATFORM_SESSION_COOKIE}=${token}` },
      });
      const res = await middleware(pageReq);
      expect(res.status).toBe(200);
      const dash = await middleware(
        new NextRequest("http://localhost:3000/dashboard", {
          headers: { cookie: `${PLATFORM_SESSION_COOKIE}=${token}` },
        })
      );
      expect(dash.headers.get("location")).toContain("/portal");
    } finally {
      if (prev === undefined) delete env.SINDEAN_ENFORCE_AUTH;
      else env.SINDEAN_ENFORCE_AUTH = prev;
    }
  });
});
