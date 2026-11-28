import { describe, expect, it } from "vitest";
import { FALLBACK_COMMERCIAL_ACCOUNTS } from "../prisma/seed-users";
import { CANONICAL_RULES_STATIONS } from "@/domain/rules-studio/config";
import { IAM_ROLE_ORDER } from "@/domain/users/config";
import {
  canPerform,
  checkLastAdminProtection,
  computeRoleChangeImpact,
  computeUserOverviewKpis,
  evaluateStationWorkerAccess,
  formatRiyadhLastLogin,
  getRolePermissionDecision,
  normalizeSaudiMobile,
  validateRoleBindings,
  validateUsersImportJson,
} from "@/domain/users/engine";
import {
  IAM_USERS_SCHEMA_VERSION,
  type IamCommercialAccountRef,
  type IamFactoryStationRef,
  type IamUserDto,
  type IamUserSessionDto,
} from "@/domain/users/types";

const STATIONS: IamFactoryStationRef[] = CANONICAL_RULES_STATIONS.map((s) => ({
  stationId: s.stationId,
  stationCode: s.stationCode,
  stationNameAr: s.stationNameAr,
  sequence: s.standardOrder,
  expectedDurationMinutes: s.illustrativeMinutes,
  activeStatus: "ACTIVE",
  teamNameAr: s.teamNameAr,
  assignedWorkersCount: 1,
}));

const ACCOUNTS: IamCommercialAccountRef[] = FALLBACK_COMMERCIAL_ACCOUNTS.map(
  (a) => ({
    ...a,
    linkedUsersCount: 1,
  })
);

describe("Screen 18 — IAM Users, Roles & Access Engine", () => {
  it("normalizes equivalent Saudi mobile formats and Arabic-Indic numerals identically", () => {
    const a = normalizeSaudiMobile("0501000102");
    const b = normalizeSaudiMobile("+966 50-100-0102");
    const c = normalizeSaudiMobile("٠٥٠١٠٠٠١٠٢");
    expect(a?.normalized).toBe("+966501000102");
    expect(b?.normalized).toBe("+966501000102");
    expect(c?.normalized).toBe("+966501000102");
    expect(a?.masked).toBe("050 •••• 102");
    expect(normalizeSaudiMobile("12345")).toBeNull();
  });

  it("enforces mandatory station binding for station_worker and commercial account for distributor/customer", () => {
    // Scenario 3: station_worker without station -> blocked
    const missingStation = validateRoleBindings(
      {
        fullName: "فني جديد",
        mobile: "0501234567",
        roleId: "station_worker",
      },
      STATIONS,
      ACCOUNTS
    );
    expect(missingStation.valid).toBe(false);
    expect(missingStation.errors[0]).toContain("محطة");

    // Scenario 2: valid station_worker bound to CUTTING
    const validWorker = validateRoleBindings(
      {
        fullName: "أحمد الحربي",
        mobile: "0501234567",
        roleId: "station_worker",
        assignedStationCode: "CUTTING",
      },
      STATIONS,
      ACCOUNTS
    );
    expect(validWorker.valid).toBe(true);
    expect(validWorker.resolvedStation?.stationId).toBe("ST-CUTTING");

    // Scenario 6: distributor without commercial account -> blocked
    const missingDist = validateRoleBindings(
      {
        fullName: "مستخدم موزع",
        mobile: "0501234568",
        roleId: "distributor",
      },
      STATIONS,
      ACCOUNTS
    );
    expect(missingDist.valid).toBe(false);
    expect(missingDist.errors[0]).toContain("موزع");

    // Customer bound to distributor account -> rejected (wrong account type)
    const wrongType = validateRoleBindings(
      {
        fullName: "عميل خطأ",
        mobile: "0501234569",
        roleId: "customer",
        linkedCustomerId: "BP-DIST-MODERN",
      },
      STATIONS,
      ACCOUNTS
    );
    expect(wrongType.valid).toBe(false);

    // Scenario 5: valid customer bound to مؤسسة الريان للمقاولات
    const validCust = validateRoleBindings(
      {
        fullName: "م. بندر",
        mobile: "0501234569",
        roleId: "customer",
        linkedCustomerId: "BP-CUST-RAYYAN",
      },
      STATIONS,
      ACCOUNTS
    );
    expect(validCust.valid).toBe(true);
    expect(validCust.accountType).toBe("EXTERNAL");
  });

  it("enforces Separation of Duties across all 10 official SINDEAN roles", () => {
    expect(IAM_ROLE_ORDER).toHaveLength(10);

    // Scenario 19: sales_rep can record pending payments but CANNOT confirm them
    expect(getRolePermissionDecision("sales_rep", "payments.record").level).toBe(
      "ALLOW_SCOPED"
    );
    expect(getRolePermissionDecision("sales_rep", "payments.confirm").level).toBe(
      "DENY"
    );
    expect(getRolePermissionDecision("sales_rep", "orders.view_all").level).toBe(
      "DENY"
    );

    // Scenario 20: station_worker operates assigned station only, cannot approve orders or edit rules
    expect(getRolePermissionDecision("station_worker", "station.operate").level).toBe(
      "ALLOW_SCOPED"
    );
    expect(getRolePermissionDecision("station_worker", "orders.approve").level).toBe(
      "DENY"
    );
    expect(getRolePermissionDecision("station_worker", "rules.edit").level).toBe(
      "DENY"
    );

    // Scenario 21: distributor scoped to linked distributor account only
    expect(getRolePermissionDecision("distributor", "orders.view_scoped").level).toBe(
      "ALLOW_SCOPED"
    );
    expect(getRolePermissionDecision("distributor", "orders.view_all").level).toBe(
      "DENY"
    );

    // Finance confirms payments, cannot publish rules
    expect(getRolePermissionDecision("finance_officer", "payments.confirm").level).toBe(
      "ALLOW_ALL"
    );
    expect(getRolePermissionDecision("finance_officer", "rules.publish").level).toBe(
      "DENY"
    );

    // Warehouse executes physical stock issue; factory_manager does not (SoD)
    expect(
      getRolePermissionDecision("warehouse_officer", "inventory.execute_issue").level
    ).toBe("ALLOW_ALL");
    expect(
      getRolePermissionDecision("factory_manager", "inventory.execute_issue").level
    ).toBe("DENY");
  });

  it("enforces runtime scope boundaries in canPerform and Station 11 eligibility", () => {
    const worker = {
      userId: "USR-SW-002",
      fullName: "أحمد الحربي",
      roleId: "station_worker" as const,
      status: "active" as const,
      assignedStationCode: "CUTTING" as const,
      linkedDistributorId: null,
      linkedCustomerId: null,
    };

    // Allowed on CUTTING, blocked on AUTO_LINE with exact expected message
    const allowedCheck = evaluateStationWorkerAccess(worker, "CUTTING", STATIONS);
    expect(allowedCheck.allowed).toBe(true);

    const deniedCheck = evaluateStationWorkerAccess(worker, "AUTO_LINE", STATIONS);
    expect(deniedCheck.allowed).toBe(false);
    expect(deniedCheck.messageAr).toContain(
      "هذا المستخدم غير مخوّل للعمل في محطة الخط الآلي. محطته الحالية: القص."
    );

    // Distributor cannot view another distributor's orders
    const dist = {
      userId: "USR-DIST-001",
      fullName: "أ. وليد باوزير",
      roleId: "distributor" as const,
      status: "active" as const,
      assignedStationCode: null,
      linkedDistributorId: "BP-DIST-MODERN",
      linkedCustomerId: null,
    };
    expect(
      canPerform(dist, "orders.view_scoped", { distributorId: "BP-DIST-MODERN" })
        .allowed
    ).toBe(true);
    expect(
      canPerform(dist, "orders.view_scoped", { distributorId: "BP-DIST-NAJD" })
        .allowed
    ).toBe(false);

    // Self-confirmation SoD guard even for finance officer
    const finance = {
      userId: "USR-FO-001",
      fullName: "أ. سارة العجلان",
      roleId: "finance_officer" as const,
      status: "active" as const,
      assignedStationCode: null,
      linkedDistributorId: null,
      linkedCustomerId: null,
    };
    expect(
      canPerform(finance, "payments.confirm", { recordedByUserId: "USR-FO-001" })
        .allowed
    ).toBe(false);
    expect(
      canPerform(finance, "payments.confirm", { recordedByUserId: "USR-SR-001" })
        .allowed
    ).toBe(true);
  });

  it("enforces Last Administrator Protection on both disable and role demotion (Scenarios 13 & 14)", () => {
    const singleAdminRoster = [
      { userId: "USR-FM-001", roleId: "factory_manager" as const, status: "active" as const },
      { userId: "USR-FM-002", roleId: "factory_manager" as const, status: "disabled" as const },
      { userId: "USR-SR-001", roleId: "sales_rep" as const, status: "active" as const },
    ];

    const disableGuard = checkLastAdminProtection({
      users: singleAdminRoster,
      targetUserId: "USR-FM-001",
      operation: "DISABLE",
    });
    expect(disableGuard.blocked).toBe(true);
    expect(disableGuard.messageAr).toContain("آخر حساب إداري نشط");

    const demoteGuard = checkLastAdminProtection({
      users: singleAdminRoster,
      targetUserId: "USR-FM-001",
      operation: "CHANGE_ROLE",
      nextRoleId: "coordinator",
    });
    expect(demoteGuard.blocked).toBe(true);

    // Scenario 9: Changing sales_rep -> coordinator computes permission delta & warnings
    const impact = computeRoleChangeImpact({
      user: {
        userId: "USR-SR-001",
        roleId: "sales_rep",
        status: "active",
        assignedStationCode: null,
        assignedStationNameAr: null,
        linkedDistributorId: null,
        linkedDistributorNameAr: null,
        linkedCustomerId: null,
        linkedCustomerNameAr: null,
      },
      nextRoleId: "coordinator",
      allUsers: singleAdminRoster,
    });
    expect(impact.blockedByLastAdmin).toBe(false);
    expect(impact.addedPermissions.some((p) => p.permissionId === "orders.review")).toBe(
      true
    );
    expect(
      impact.removedPermissions.some((p) => p.permissionId === "payments.record")
    ).toBe(true);
  });

  it("formats Riyadh lastLogin honestly and derives KPIs accurately without mixing stations/workers", () => {
    const refMs = Date.parse("2026-11-25T10:00:00.000Z"); // 13:00 Riyadh
    expect(formatRiyadhLastLogin(null, refMs)).toBe("لم يسجل دخولاً بعد");
    expect(formatRiyadhLastLogin("2026-11-25T06:42:00.000Z", refMs)).toContain("اليوم");
    expect(formatRiyadhLastLogin("2026-11-24T12:18:00.000Z", refMs)).toContain("أمس");

    const fakeUsers = [
      { userId: "U1", roleId: "factory_manager", status: "active", assignedStationCode: null },
      { userId: "U2", roleId: "station_worker", status: "active", assignedStationCode: "CUTTING" },
      { userId: "U3", roleId: "station_worker", status: "pending_activation", assignedStationCode: "CUTTING" },
      { userId: "U4", roleId: "distributor", status: "disabled", assignedStationCode: null },
    ] as unknown as IamUserDto[];

    const fakeSessions = [
      { sessionId: "S1", userId: "U1", status: "active" },
      { sessionId: "S2", userId: "U1", status: "active" },
      { sessionId: "S3", userId: "U4", status: "revoked" },
    ] as unknown as IamUserSessionDto[];

    const kpis = computeUserOverviewKpis(fakeUsers, fakeSessions, 5);
    expect(kpis.totalUsers).toBe(4);
    expect(kpis.activeUsers).toBe(2);
    expect(kpis.disabledUsers).toBe(1);
    expect(kpis.pendingActivationUsers).toBe(1);
    expect(kpis.stationWorkersAssigned).toBe(2);
    expect(kpis.canonicalStationsCount).toBe(5);
    expect(kpis.usersWithActiveSessions).toBe(1);
    expect(kpis.totalActiveSessions).toBe(2);
  });

  it("rejects exposed secrets and conflicts during JSON import validation", () => {
    const badSecretJson = JSON.stringify({
      schemaVersion: IAM_USERS_SCHEMA_VERSION,
      users: [
        {
          userId: "USR-NEW-1",
          fullName: "حساب مخالف",
          mobile: "0509999991",
          roleId: "coordinator",
          status: "active",
          tempPassword: "PLAINTEXT-LEAK-123",
        },
      ],
    });
    const res = validateUsersImportJson({
      rawJsonText: badSecretJson,
      existingUsers: [
        {
          userId: "USR-FM-001",
          normalizedMobile: "+966501000001",
          roleId: "factory_manager",
          status: "active",
        },
      ],
      existingAuditEventIds: new Set(),
      existingSessionIds: new Set(),
      stations: STATIONS,
      accounts: ACCOUNTS,
    });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes("tempPassword"))).toBe(true);
  });
});
