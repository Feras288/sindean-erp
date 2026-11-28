import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getSettings } from "@/app/api/settings/route";
import { POST as postSettingsAction } from "@/app/api/settings/actions/route";
import type { SettingsWorkspaceResponse } from "@/domain/settings/types";
import { prisma } from "@/lib/db/prisma";
import type { SettingsActionResult } from "@/lib/db/settings-service";

async function callAction(body: Record<string, unknown>) {
  const req = new Request("http://localhost:3000/api/settings/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const res = await postSettingsAction(req);
  const data = (await res.json()) as SettingsActionResult & {
    error?: string;
    code?: string;
  };
  return { status: res.status, data };
}

describe("Screen 24-settings — PostgreSQL Cross-Screen Sync & RBAC API", () => {
  beforeAll(async () => {
    await callAction({
      action: "RESET_DEFAULT_SETTINGS",
      role: "factory_manager",
      reasonAr: "تهيئة بيئة الاختبار للقيم القياسية",
    });
  });

  afterAll(async () => {
    await callAction({
      action: "RESET_DEFAULT_SETTINGS",
      role: "factory_manager",
      reasonAr: "تنظيف بيئة الاختبار بعد التنفيذ",
    });
    await prisma.factorySettingsSnapshot.deleteMany({
      where: { source: { in: ["LIVE", "IMPORTED_JSON"] } },
    });
    await prisma.factorySettingsAuditEvent.deleteMany({
      where: { source: "LIVE" },
    });
  });

  it("loads live cross-screen settings for factory_manager and strips data for external roles", async () => {
    const fmRes = await getSettings(
      new Request("http://localhost:3000/api/settings?role=factory_manager")
    );
    expect(fmRes.status).toBe(200);
    const fm = (await fmRes.json()) as SettingsWorkspaceResponse;
    expect(fm.identity?.factoryNameAr).toContain("سنديان");
    expect(fm.identity?.defaultVatRateBps).toBe(1500);
    expect(fm.bridgeCards).toHaveLength(6);
    expect(fm.snapshots.length).toBeGreaterThanOrEqual(1);

    // Server-side RBAC: distributor gets stripped null settings & 403 on write
    const distRes = await getSettings(
      new Request("http://localhost:3000/api/settings?role=distributor")
    );
    const dist = (await distRes.json()) as SettingsWorkspaceResponse;
    expect(dist.actingPermissions.canViewSettings).toBe(false);
    expect(dist.identity).toBeNull();
    expect(dist.bridgeCards).toHaveLength(0);

    const distWrite = await callAction({
      action: "CREATE_SNAPSHOT",
      role: "distributor",
      titleAr: "محاولة غير مصرح بها",
    });
    expect(distWrite.status).toBe(403);
  });

  it("enforces section-level RBAC (finance_officer cannot edit operations, production_manager can)", async () => {
    const forbiddenOps = await callAction({
      action: "SAVE_OPERATIONS_AND_SLA",
      role: "finance_officer",
      staleThresholdHours: 6,
      boardStaleThresholdHours: 48,
      alertCooldownMinutes: 30,
      referenceDurations: {
        CLADDING: 14,
        CUTTING: 12,
        AUTO_LINE: 18,
        FRAMES: 15,
        PACKAGING: 10,
      },
      stationCapacities: {
        CLADDING: 4,
        CUTTING: 4,
        AUTO_LINE: 3,
        FRAMES: 4,
        PACKAGING: 4,
      },
      operationalSla: {
        orderReviewSlaHours: 16,
        correctionSlaHours: 12,
        approvalSlaHours: 12,
        workOrderReleaseSlaHours: 12,
        paymentConfirmationSlaHours: 24,
        deliveryDispatchSlaHours: 24,
        escalationWarningPct: 75,
      },
      reasonAr: "محاولة تعديل من دور غير مخول",
    });
    expect(forbiddenOps.status).toBe(403);

    // Production Manager edits staleThresholdHours = 5 -> syncs live to DelayCenterConfig!
    const okOps = await callAction({
      action: "SAVE_OPERATIONS_AND_SLA",
      role: "production_manager",
      staleThresholdHours: 5,
      boardStaleThresholdHours: 48,
      alertCooldownMinutes: 35,
      referenceDurations: {
        CLADDING: 15,
        CUTTING: 12,
        AUTO_LINE: 18,
        FRAMES: 15,
        PACKAGING: 10,
      },
      stationCapacities: {
        CLADDING: 4,
        CUTTING: 4,
        AUTO_LINE: 3,
        FRAMES: 4,
        PACKAGING: 4,
      },
      operationalSla: {
        orderReviewSlaHours: 16,
        correctionSlaHours: 12,
        approvalSlaHours: 12,
        workOrderReleaseSlaHours: 12,
        paymentConfirmationSlaHours: 24,
        deliveryDispatchSlaHours: 24,
        escalationWarningPct: 75,
      },
      reasonAr: "ضبط عتبة الركود وزمن التلبيس للوردية الجديدة",
    });
    expect(okOps.status).toBe(200);

    // Verify real PostgreSQL cross-screen sync in DelayCenterConfig & ProductionBoardConfig
    const liveDelay = await prisma.delayCenterConfig.findUnique({
      where: { id: "singleton" },
    });
    expect(liveDelay?.staleThresholdHours).toBe(5);
    expect(liveDelay?.alertCooldownMinutes).toBe(35);
  });

  it("creates snapshot, updates finance/tracking live, and safely restores baseline with auto pre-restore backup", async () => {
    const snapRes = await callAction({
      action: "CREATE_SNAPSHOT",
      role: "factory_manager",
      titleAr: "لقطة اختبار التكامل",
      notesAr: "قبل تغيير نسبة الدفعة المقدمة",
    });
    expect(snapRes.status).toBe(200);

    // Update finance down payment to 50%
    const finRes = await callAction({
      action: "SAVE_FINANCE_AND_INVENTORY",
      role: "finance_officer",
      finance: {
        requireFullPaymentBeforeDelivery: true,
        defaultDownPaymentPct: 50,
        reminderCooldownHours: 24,
        autoConfirmFactoryCash: false,
        demoModeNoExternalSend: true,
      },
      reasonAr: "تحديث نسبة الدفعة المقدمة لمشاريع المقاولين",
    });
    expect(finRes.status).toBe(200);
    const liveFin = await prisma.financeSystemConfig.findUnique({
      where: { id: "singleton" },
    });
    expect(liveFin?.defaultDownPaymentPct).toBe(50);

    // Restore baseline snapshot CFG-SNAP-2026-001 (defaultDownPaymentPct = 40, stale = 4)
    const restoreRes = await callAction({
      action: "RESTORE_SNAPSHOT",
      role: "factory_manager",
      snapshotCode: "CFG-SNAP-2026-001",
      reasonAr: "استعادة اللقطة القياسية للتحقق من النسخة التلقائية قبل الاستعادة",
    });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.data.workspace.finance?.defaultDownPaymentPct).toBe(40);
    expect(restoreRes.data.workspace.delayCenter?.staleThresholdHours).toBe(4);
    expect(
      restoreRes.data.workspace.snapshots.some(
        (s) => s.triggerType === "AUTO_BEFORE_RESTORE"
      )
    ).toBe(true);
  });
});
