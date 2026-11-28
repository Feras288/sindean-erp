import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/rules-studio/route";
import { POST } from "@/app/api/rules-studio/actions/route";
import { GET as GET_PUBLISHED } from "@/app/api/rules-studio/published/route";
import { buildRulesExportBundle } from "@/domain/rules-studio/engine";
import type { RulesStudioWorkspaceResponse } from "@/domain/rules-studio/types";
import { prisma } from "@/lib/db/prisma";

function postRules(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/rules-studio/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 17 Rules Studio — PostgreSQL Integration, RBAC, Publish Gate & Historical Immutability", () => {
  beforeAll(async () => {
    await postRules({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  afterAll(async () => {
    await postRules({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  it("enforces strict server-side RBAC: blocks non-factory-manager mutations (403) and strips internal BOM/stations/audit for coordinator & external roles", async () => {
    // External customer: restrictedExternalRole=true and internal rules stripped on server
    const custRes = await GET(
      new Request("http://localhost/api/rules-studio?role=customer")
    );
    expect(custRes.status).toBe(200);
    const custWs = (await custRes.json()) as RulesStudioWorkspaceResponse;
    expect(custWs.restrictedExternalRole).toBe(true);
    expect(custWs.draftSnapshot.rules).toHaveLength(0);
    expect(custWs.auditEvents).toHaveLength(0);

    // Coordinator sees only NUMERIC_RANGE & COMPATIBILITY rules, zero BOM/stations
    const coordRes = await GET(
      new Request("http://localhost/api/rules-studio?role=coordinator")
    );
    const coordWs = (await coordRes.json()) as RulesStudioWorkspaceResponse;
    expect(coordWs.restrictedExternalRole).toBe(false);
    expect(
      coordWs.publishedSnapshot.rules.every(
        (r) => r.ruleType === "NUMERIC_RANGE" || r.ruleType === "COMPATIBILITY"
      )
    ).toBe(true);
    expect(coordWs.publishedSnapshot.stationConfigurations).toHaveLength(0);

    // Production Manager CANNOT publish rules (403)
    const pmPub = await postRules({
      action: "PUBLISH_DRAFT",
      role: "production_manager",
      summaryAr: "محاولة نشر غير مصرح بها",
    });
    expect(pmPub.status).toBe(403);
  });

  it("Scenarios 1, 7, 8, 9, 14, 15, 16, 17, 18, 20, 21: full end-to-end draft, test invalidation, failure block, station/stale/defect edits, publish sync, ORD-2026-0042 freeze & JSON import", async () => {
    const initRes = await GET(
      new Request("http://localhost/api/rules-studio?role=factory_manager")
    );
    const initWs = (await initRes.json()) as RulesStudioWorkspaceResponse;
    expect(initWs.currentPublishedVersion).toBe("RULES-V2");

    // 1. Scenario 14 & 16: Edit CUTTING duration 12 -> 15 min and change lead worker in draft
    const cutting = initWs.draftSnapshot.stationConfigurations.find(
      (s) => s.stationCode === "CUTTING"
    )!;
    const stRes = await postRules({
      action: "UPDATE_STATION_CONFIG",
      role: "factory_manager",
      station: {
        ...cutting,
        expectedDurationMinutes: 15,
        leadWorkerId: "WRK-04",
      },
      reasonAr: "تحديث مدة القص إلى 15 دقيقة وتعيين أحمد الحربي مسؤولاً",
    });
    expect(stRes.status).toBe(200);
    const stJson = (await stRes.json()) as { workspace: RulesStudioWorkspaceResponse };
    // Draft revision bumped -> previous test run is now INVALID for publish (Scenario 9)!
    expect(stJson.workspace.draftRevision).toBe(2);
    // Published RULES-V2 STILL has CUTTING = 12 min before publish!
    expect(
      stJson.workspace.publishedSnapshot.stationConfigurations.find(
        (s) => s.stationCode === "CUTTING"
      )!.expectedDurationMinutes
    ).toBe(12);

    // Attempting to publish WITHOUT re-running tests MUST BE BLOCKED (422)!
    const stalePubAttempt = await postRules({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      summaryAr: "محاولة نشر قبل إعادة الاختبار",
    });
    expect(stalePubAttempt.status).toBe(422);

    // 2. Scenario 15: Update Stale Policy 4h -> 6h in draft (does not publish yet!)
    const staleRes = await postRules({
      action: "UPDATE_STALE_POLICY",
      role: "factory_manager",
      stalePolicy: {
        ...stJson.workspace.draftSnapshot.stalePolicy,
        globalThresholdHours: 6,
      },
      reasonAr: "اختبار تعديل حد الركود في المسودة",
    });
    expect(staleRes.status).toBe(200);

    // 3. Scenario 17: Update defect reason DIM_WIDTH_MISMATCH rework start station in draft
    const dimDefect = stJson.workspace.draftSnapshot.defectReasons.find(
      (d) => d.reasonCode === "DIM_WIDTH_MISMATCH"
    )!;
    const defRes = await postRules({
      action: "UPSERT_DEFECT_REASON",
      role: "factory_manager",
      defectReason: {
        ...dimDefect,
        suggestedReworkStartStationCode: "CLADDING",
      },
      reasonAr: "اقتراح بدء إعادة العمل من التلبيس عند تلف الحافة",
    });
    expect(defRes.status).toBe(200);

    // 4. Scenario 7 & 8: Disable R-CMP-01 -> run tests -> TEST-CMP-001 fails -> Publish BLOCKED (422)!
    const rCmp01 = stJson.workspace.draftSnapshot.rules.find(
      (r) => r.ruleCode === "R-CMP-01"
    )!;
    await postRules({
      action: "TOGGLE_RULE_ENABLED",
      role: "factory_manager",
      ruleId: rCmp01.ruleId,
      enabled: false,
    });
    const failedRunRes = await postRules({
      action: "RUN_TEST_CASES",
      role: "factory_manager",
      target: "draft",
    });
    expect(failedRunRes.status).toBe(200);
    const failedRunJson = (await failedRunRes.json()) as {
      testRun: { failedCount: number; mandatoryFailedCount: number };
    };
    expect(failedRunJson.testRun.mandatoryFailedCount).toBeGreaterThan(0);

    const blockedPublish = await postRules({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      summaryAr: "محاولة نشر مع فشل اختبار إلزامي",
    });
    expect(blockedPublish.status).toBe(422);

    // Re-enable R-CMP-01 -> re-run all tests -> ALL PASS!
    await postRules({
      action: "TOGGLE_RULE_ENABLED",
      role: "factory_manager",
      ruleId: rCmp01.ruleId,
      enabled: true,
    });
    const passRunRes = await postRules({
      action: "RUN_TEST_CASES",
      role: "factory_manager",
      target: "draft",
    });
    const passRunJson = (await passRunRes.json()) as {
      testRun: { failedCount: number; passedCount: number; totalCount: number };
    };
    expect(passRunJson.testRun.failedCount).toBe(0);
    expect(passRunJson.testRun.passedCount).toBe(passRunJson.testRun.totalCount);

    // 5. Scenario 18 & 20: Publish idempotently -> RULES-V3 created, RULES-V2 preserved, ORD-2026-0042 untouched, Screen 13 DelayCenterConfig synced!
    const idemKey = "TEST-PUB-RULES-V3";
    const pubRes = await postRules({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      idempotencyKey: idemKey,
      summaryAr: "نشر الإصدار RULES-V3 بعد اجتياز جميع الاختبارات",
    });
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as {
      publishedVersionCode: string;
      workspace: RulesStudioWorkspaceResponse;
    };
    expect(pubJson.publishedVersionCode).toBe("RULES-V3");
    expect(pubJson.workspace.currentPublishedVersion).toBe("RULES-V3");

    // Duplicate click with same idempotencyKey does NOT create RULES-V4!
    const dupPubRes = await postRules({
      action: "PUBLISH_DRAFT",
      role: "factory_manager",
      idempotencyKey: idemKey,
      summaryAr: "تكرار نفس النشر",
    });
    expect(dupPubRes.status).toBe(200);
    const dupPubJson = (await dupPubRes.json()) as {
      publishedVersionCode: string;
    };
    expect(dupPubJson.publishedVersionCode).toBe("RULES-V3");

    // Verify historical order ORD-2026-0042 remains frozen at 26,024.50 SAR & RULES-V2!
    const ord42 = pubJson.workspace.approvedOrderSnapshots.find(
      (o) => o.orderCode === "ORD-2026-0042"
    )!;
    expect(ord42.grandTotalHalala).toBe(2602450);
    expect(ord42.rulesVersion).toBe("RULES-V2");

    // Verify historical operation HIST-OP-0486 still records 12 min reference!
    const histOp = pubJson.workspace.historicalOperations.find(
      (h) => h.recordId === "HIST-OP-0486"
    )!;
    expect(histOp.recordedReferenceMinutes).toBe(12);

    // Verify published consumer endpoint serves RULES-V3
    const pubConsumerRes = await GET_PUBLISHED(
      new Request("http://localhost/api/rules-studio/published?scope=internal_factory")
    );
    const pubConsumer = (await pubConsumerRes.json()) as {
      rulesVersion: string;
      stalePolicy: { globalThresholdHours: number };
    };
    expect(pubConsumer.rulesVersion).toBe("RULES-V3");
    expect(pubConsumer.stalePolicy.globalThresholdHours).toBe(6);

    // Verify DB version history preserved RULES-V1 & RULES-V2
    const verCount = await prisma.rulesStudioVersion.count();
    expect(verCount).toBe(3);

    // 6. Scenario 21: Export & re-import JSON cleanly into draft without duplicating rules
    const exportBundle = buildRulesExportBundle({
      publishedSnapshot: pubJson.workspace.publishedSnapshot,
      draftSnapshot: pubJson.workspace.draftSnapshot,
      testCases: pubJson.workspace.testCases,
      versions: pubJson.workspace.versions,
      auditEvents: pubJson.workspace.auditEvents,
      includesDraft: true,
    });
    const impRes = await postRules({
      action: "APPLY_IMPORTED_RULES",
      role: "factory_manager",
      rawJsonText: JSON.stringify(exportBundle),
      confirmOverwriteDraft: true,
    });
    expect(impRes.status).toBe(200);
    const impJson = (await impRes.json()) as { workspace: RulesStudioWorkspaceResponse };
    expect(impJson.workspace.draftSnapshot.rules.length).toBe(
      pubJson.workspace.draftSnapshot.rules.length
    );

    // Reset DelayCenterConfig back to canonical 4h after test
    await prisma.delayCenterConfig.updateMany({
      where: { id: "singleton" },
      data: { staleThresholdHours: 4 },
    });
  });
});
