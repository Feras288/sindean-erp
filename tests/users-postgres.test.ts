import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getUsersWorkspace } from "@/app/api/users/route";
import { POST as postUsersAction } from "@/app/api/users/actions/route";
import { GET as getStationCheck } from "@/app/api/users/station-check/route";
import type { IamUsersWorkspaceResponse } from "@/domain/users/types";
import { prisma } from "@/lib/db/prisma";
import type { IamUsersActionResult } from "@/lib/db/users-service";

async function callAction(body: Record<string, unknown>) {
  const req = new Request("http://localhost:3000/api/users/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const res = await postUsersAction(req);
  const data = (await res.json()) as IamUsersActionResult & {
    error?: string;
    code?: string;
  };
  return { status: res.status, data };
}

describe("Screen 18 — IAM Users PostgreSQL API Integration", () => {
  const createdLiveUserIds: string[] = [];

  beforeAll(async () => {
    await callAction({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  afterAll(async () => {
    // Clean up test-created LIVE users so DB remains clean for other suites & live QA
    if (createdLiveUserIds.length > 0) {
      await prisma.iamAuditEvent.deleteMany({
        where: { targetUserId: { in: createdLiveUserIds } },
      });
      await prisma.iamUser.deleteMany({
        where: { userId: { in: createdLiveUserIds } },
      });
    }
    await callAction({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  it("loads full seeded directory for factory_manager and strips staff data on server for external roles", async () => {
    const fmRes = await getUsersWorkspace(
      new Request("http://localhost:3000/api/users?role=factory_manager")
    );
    expect(fmRes.status).toBe(200);
    const fmData = (await fmRes.json()) as IamUsersWorkspaceResponse;
    expect(fmData.users.length).toBeGreaterThanOrEqual(18);
    expect(fmData.stations).toHaveLength(5);
    expect(fmData.actingPermissions.canManageUsers).toBe(true);

    // Server-side RBAC: distributor gets ZERO internal users/sessions/audit
    const distRes = await getUsersWorkspace(
      new Request("http://localhost:3000/api/users?role=distributor")
    );
    expect(distRes.status).toBe(200);
    const distData = (await distRes.json()) as IamUsersWorkspaceResponse;
    expect(distData.actingPermissions.canViewUsers).toBe(false);
    expect(distData.users).toHaveLength(0);
    expect(distData.auditEvents).toHaveLength(0);

    // Non-admin mutation blocked with 403
    const forbidden = await callAction({
      action: "RESET_PASSWORD",
      role: "sales_rep",
      targetUserId: "USR-SW-002",
    });
    expect(forbidden.status).toBe(403);
  });

  it("creates worker with one-time temp password (never in DB plaintext/audit/export) and blocks duplicates & missing bindings", async () => {
    // Scenario 3: missing station -> 400
    const badWorker = await callAction({
      action: "CREATE_USER",
      role: "factory_manager",
      fullName: "عامل بدون محطة",
      mobile: "0508880001",
      roleId: "station_worker",
    });
    expect(badWorker.status).toBe(400);

    // Scenario 6: distributor without commercial account -> 400
    const badDist = await callAction({
      action: "CREATE_USER",
      role: "factory_manager",
      fullName: "موزع بدون حساب",
      mobile: "0508880002",
      roleId: "distributor",
    });
    expect(badDist.status).toBe(400);

    // Scenario 2 & 7 & 23: create valid worker in CUTTING
    const idemKey = `test-create-worker-${Date.now()}`;
    const created = await callAction({
      action: "CREATE_USER",
      role: "factory_manager",
      idempotencyKey: idemKey,
      fullName: "فني اختبار القص",
      mobile: "0508880010",
      roleId: "station_worker",
      assignedStationCode: "CUTTING",
    });
    expect(created.status).toBe(200);
    expect(created.data.oneTimeTempPassword).toBeTruthy();
    const tempPw = created.data.oneTimeTempPassword!;
    const newId = created.data.affectedUserId!;
    createdLiveUserIds.push(newId);

    // Check DB row: tempPasswordHash is hashed (NOT plaintext) and lastLoginAt is null
    const dbUser = await prisma.iamUser.findUnique({ where: { userId: newId } });
    expect(dbUser).not.toBeNull();
    expect(dbUser?.status).toBe("pending_activation");
    expect(dbUser?.mustChangePassword).toBe(true);
    expect(dbUser?.lastLoginAt).toBeNull();
    expect(dbUser?.tempPasswordHash).not.toBe(tempPw);
    expect(dbUser?.tempPasswordHash).toContain(":");

    // Audit log MUST NOT contain tempPw
    const auditLogs = await prisma.iamAuditEvent.findMany({
      where: { targetUserId: newId },
    });
    expect(JSON.stringify(auditLogs)).not.toContain(tempPw);

    // Scenario 24: duplicate equivalent Saudi mobile (+966508880010) -> 409
    const dup = await callAction({
      action: "CREATE_USER",
      role: "factory_manager",
      fullName: "مكرر الصيغة",
      mobile: "+966 50 888 0010",
      roleId: "coordinator",
    });
    expect(dup.status).toBe(409);
    expect(dup.data.code).toBe("DUPLICATE_MOBILE");

    // Scenario 10: transfer worker from CUTTING to PACKAGING preserves historical CUTTING binding
    const transfer = await callAction({
      action: "UPDATE_USER",
      role: "factory_manager",
      targetUserId: newId,
      fullName: "فني اختبار القص",
      mobile: "0508880010",
      roleId: "station_worker",
      assignedStationCode: "PACKAGING",
      changeReasonAr: "نقل تشغيلي إلى التغليف",
    });
    expect(transfer.status).toBe(200);
    const bindings = await prisma.iamUserBinding.findMany({
      where: { userId: newId, bindingType: "STATION" },
    });
    expect(bindings.filter((b) => b.isCurrent)).toHaveLength(1);
    expect(bindings.find((b) => b.isCurrent)?.entityCode).toBe("PACKAGING");
    expect(bindings.some((b) => !b.isCurrent && b.entityCode === "CUTTING")).toBe(
      true
    );

    // Scenario 8: Password reset -> generates new one-time password & requires change
    const reset = await callAction({
      action: "RESET_PASSWORD",
      role: "factory_manager",
      targetUserId: newId,
      reasonAr: "اختبار إعادة التعيين",
    });
    expect(reset.status).toBe(200);
    expect(reset.data.oneTimeTempPassword).toBeTruthy();
    expect(reset.data.oneTimeTempPassword).not.toBe(tempPw);

    // Scenario 12: Disable without valid OTHER explanation -> 400
    const badDisable = await callAction({
      action: "DISABLE_USER",
      role: "factory_manager",
      targetUserId: newId,
      reasonCode: "OTHER",
      reasonDetailsAr: "",
    });
    expect(badDisable.status).toBe(400);

    // Scenario 11: Disable with valid reason preserves record
    const goodDisable = await callAction({
      action: "DISABLE_USER",
      role: "factory_manager",
      targetUserId: newId,
      reasonCode: "ADMIN_DECISION",
      reasonDetailsAr: "اختبار تعطيل",
    });
    expect(goodDisable.status).toBe(200);
    const disabledRow = await prisma.iamUser.findUnique({ where: { userId: newId } });
    expect(disabledRow?.status).toBe("disabled");
  });

  it("enforces Last Admin Protection, Station 11 check, Session Revocation, Reactivation, and zero-secret Export/Import", async () => {
    // Scenarios 13 & 14: Sole active admin (USR-FM-001) cannot be disabled or demoted
    const blockDisable = await callAction({
      action: "DISABLE_USER",
      role: "factory_manager",
      targetUserId: "USR-FM-001",
      reasonCode: "ADMIN_DECISION",
    });
    expect(blockDisable.status).toBe(409);

    const blockDemote = await callAction({
      action: "UPDATE_USER",
      role: "factory_manager",
      targetUserId: "USR-FM-001",
      fullName: "م. عبدالكريم السديري",
      mobile: "0501000001",
      roleId: "coordinator",
    });
    expect(blockDemote.status).toBe(409);
    expect(blockDemote.data.code).toBe("LAST_ADMIN_PROTECTED");

    // Scenario 15: Revoke all sessions of USR-CO-001 without disabling account
    const revokeAll = await callAction({
      action: "REVOKE_ALL_SESSIONS",
      role: "factory_manager",
      targetUserId: "USR-CO-001",
      reasonAr: "إجراء أمني تجريبي",
    });
    expect(revokeAll.status).toBe(200);
    const coord = revokeAll.data.workspace.users.find(
      (u) => u.userId === "USR-CO-001"
    );
    expect(coord?.status).toBe("active");
    expect(coord?.activeSessionsCount).toBe(0);

    // Duplicate revoke-all when 0 active sessions -> blocked 409
    const revokeAgain = await callAction({
      action: "REVOKE_ALL_SESSIONS",
      role: "factory_manager",
      targetUserId: "USR-CO-001",
    });
    expect(revokeAgain.status).toBe(409);

    // Scenario 16: Reactivate disabled user (USR-FM-002) without restoring old revoked sessions
    const reactivate = await callAction({
      action: "REACTIVATE_USER",
      role: "factory_manager",
      targetUserId: "USR-FM-002",
      reasonAr: "انتهاء الانتداب",
    });
    expect(reactivate.status).toBe(200);
    const fm2 = reactivate.data.workspace.users.find(
      (u) => u.userId === "USR-FM-002"
    );
    expect(fm2?.status).toBe("active");
    expect(fm2?.activeSessionsCount).toBe(0);
    expect(fm2?.mustChangePassword).toBe(true);

    // Station 11 live check endpoint for أحمد الحربي (CUTTING vs AUTO_LINE)
    const stDenyRes = await getStationCheck(
      new Request(
        "http://localhost:3000/api/users/station-check?userId=USR-SW-002&stationCode=AUTO_LINE"
      )
    );
    expect(stDenyRes.status).toBe(200);
    const stDeny = (await stDenyRes.json()) as { allowed: boolean; messageAr: string };
    expect(stDeny.allowed).toBe(false);
    expect(stDeny.messageAr).toContain("محطته الحالية: القص");

    // Scenario 25: Export JSON contains ZERO secrets and re-importing duplicates ZERO users/audits
    const exp = await callAction({
      action: "EXPORT_JSON",
      role: "factory_manager",
      mode: "STANDARD",
    });
    expect(exp.status).toBe(200);
    const bundle = exp.data.exportBundle!;
    expect(bundle.containsSecrets).toBe(false);
    const rawJson = JSON.stringify(bundle);
    expect(rawJson).not.toContain("tempPasswordHash");

    const beforeUsersCount = exp.data.workspace.users.length;
    const beforeAuditCount = exp.data.workspace.auditEvents.length;

    const reimport = await callAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJsonText: rawJson,
    });
    expect(reimport.status).toBe(200);
    expect(reimport.data.importSummary?.newUsersCount).toBe(0);
    expect(reimport.data.importSummary?.newAuditEventsCount).toBe(0);
    expect(reimport.data.workspace.users.length).toBe(beforeUsersCount);
    expect(reimport.data.workspace.auditEvents.length).toBe(beforeAuditCount);
  });
});
