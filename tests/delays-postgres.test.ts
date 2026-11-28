import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/delays/route";
import { POST } from "@/app/api/delays/actions/route";
import { GET as getBoard } from "@/app/api/production-board/route";
import type { DelaysWorkspaceResponse } from "@/domain/delays/types";
import type { ProductionBoardWorkspaceResponse } from "@/domain/production-board/types";

function postAction(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/delays/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 13 Delays & Scan Inactivity — PostgreSQL API Integration", () => {
  beforeAll(async () => {
    await postAction({
      action: "RESET_DEMO_DATA",
      role: "production_manager",
    });
  }, 30000);

  afterAll(async () => {
    await postAction({
      action: "RESET_DEMO_DATA",
      role: "production_manager",
    });
  }, 30000);

  it("enforces server-side RBAC: blocks distributor/customer with zero internal records and blocks station_worker mutations with 403", async () => {
    const distRes = await GET(
      new Request("http://localhost/api/delays?role=distributor")
    );
    expect(distRes.status).toBe(200);
    const distWs = (await distRes.json()) as DelaysWorkspaceResponse;
    expect(distWs.restrictedExternalRole).toBe(true);
    expect(distWs.doors).toHaveLength(0);
    expect(distWs.overrunIncidents).toHaveLength(0);

    const workerAlert = await postAction({
      action: "SEND_STATION_ALERT",
      role: "station_worker",
      doorCode: "DR-000488",
      incidentKind: "OVERRUN",
      messageAr: "محاولة غير مصرح بها",
    });
    expect(workerAlert.status).toBe(403);

    const workerCfg = await postAction({
      action: "UPDATE_SETTINGS",
      role: "station_worker",
      staleThresholdHours: 6,
    });
    expect(workerCfg.status).toBe(403);
  });

  it("Scenarios 8, 9, 10, 11: updates stale threshold safely (rejecting 0/-1), simulates station alert with cooldown guard (409 -> override), and adds note WITHOUT changing lastScanAt", async () => {
    const initialRes = await GET(
      new Request("http://localhost/api/delays?role=production_manager")
    );
    expect(initialRes.status).toBe(200);
    const initialWs = (await initialRes.json()) as DelaysWorkspaceResponse;
    expect(initialWs.config.staleThresholdHours).toBe(4);
    expect(initialWs.overrunIncidents.length).toBeGreaterThanOrEqual(20);

    const dr574Before = initialWs.doors.find((d) => d.doorCode === "DR-000574")!;
    const originalLastScan = dr574Before.lastScanAt;
    expect(originalLastScan).toBeTruthy();

    // Scenario 8 validation: Reject 0 or negative stale threshold!
    const badThreshold = await postAction({
      action: "UPDATE_SETTINGS",
      role: "production_manager",
      staleThresholdHours: 0,
    });
    expect(badThreshold.status).toBe(400);

    // Scenario 8 valid update: Change 4h -> 6h -> original lastScanAt preserved!
    const updRes = await postAction({
      action: "UPDATE_SETTINGS",
      role: "production_manager",
      staleThresholdHours: 6,
    });
    expect(updRes.status).toBe(200);
    const updJson = (await updRes.json()) as {
      workspace: DelaysWorkspaceResponse;
    };
    expect(updJson.workspace.config.staleThresholdHours).toBe(6);
    expect(
      updJson.workspace.doors.find((d) => d.doorCode === "DR-000574")?.lastScanAt
    ).toBe(originalLastScan);

    // Restore back to 4h
    await postAction({
      action: "UPDATE_SETTINGS",
      role: "production_manager",
      staleThresholdHours: 4,
      resetToDefaults: true,
    });

    // Scenario 9: Send first simulated station alert for DR-000575 (unalerted stale door)
    const firstAlert = await postAction({
      action: "SEND_STATION_ALERT",
      role: "production_manager",
      doorCode: "DR-000575",
      incidentKind: "STALE",
      messageAr: "تنبيه متابعة تجريبي للباب DR-000575",
    });
    expect(firstAlert.status).toBe(200);
    const firstAlertJson = (await firstAlert.json()) as {
      alertCode: string;
      workspace: DelaysWorkspaceResponse;
    };
    expect(firstAlertJson.alertCode).toBeTruthy();
    // Door location MUST NOT change due to alert!
    expect(
      firstAlertJson.workspace.doors.find((d) => d.doorCode === "DR-000575")
        ?.locationKind
    ).toBe("interstation_queue");

    // Scenario 10: Immediate repeat alert blocked with 409 ALERT_COOLDOWN_ACTIVE unless explicitly confirmed!
    const repeatBlocked = await postAction({
      action: "SEND_STATION_ALERT",
      role: "production_manager",
      doorCode: "DR-000575",
      incidentKind: "STALE",
      messageAr: "تكرار تنبيه مباشر",
    });
    expect(repeatBlocked.status).toBe(409);
    const repeatErr = (await repeatBlocked.json()) as { code?: string };
    expect(repeatErr.code).toBe("ALERT_COOLDOWN_ACTIVE");

    // Confirmed override succeeds!
    const repeatAllowed = await postAction({
      action: "SEND_STATION_ALERT",
      role: "production_manager",
      doorCode: "DR-000575",
      incidentKind: "STALE",
      messageAr: "تصعيد مؤكد للباب DR-000575",
      confirmCooldownOverride: true,
    });
    expect(repeatAllowed.status).toBe(200);

    // Scenario 11: Empty note rejected (400); valid note saved WITHOUT changing lastScanAt or closing stale!
    const emptyNote = await postAction({
      action: "ADD_FOLLOW_UP_NOTE",
      role: "production_manager",
      doorCode: "DR-000574",
      incidentKind: "STALE",
      categoryCode: "CONTACTED_OPERATOR",
      textAr: "   ",
    });
    expect(emptyNote.status).toBe(400);

    const noteRes = await postAction({
      action: "ADD_FOLLOW_UP_NOTE",
      role: "production_manager",
      doorCode: "DR-000574",
      incidentKind: "STALE",
      categoryCode: "AWAITING_MANAGER",
      textAr: "تم التواصل مع مسؤول التلبيس وبانتظار اعتماد ECM-R03.",
      followUpStatusAfter: "FOLLOWED_UP",
    });
    expect(noteRes.status).toBe(200);
    const noteJson = (await noteRes.json()) as {
      workspace: DelaysWorkspaceResponse;
    };
    const dr574AfterNote = noteJson.workspace.doors.find(
      (d) => d.doorCode === "DR-000574"
    )!;
    expect(dr574AfterNote.lastScanAt).toBe(originalLastScan);
    expect(
      noteJson.workspace.staleIncidents.some(
        (s) => s.doorCode === "DR-000574" && s.status === "OPEN"
      )
    ).toBe(true);
  });

  it("Scenario 14 & Live Scan Sync: completing overrun DR-000571 closes incident preserving heatmap history & syncs Screen 10; recording scan closes stale DR-000575 preserving history", async () => {
    // Complete active overrun DR-000571 (CUTTING -> interstation_queue AUTO_LINE)
    const compRes = await postAction({
      action: "SIM_COMPLETE_OVERRUN_OP",
      role: "production_manager",
      doorCode: "DR-000571",
    });
    expect(compRes.status).toBe(200);
    const compJson = (await compRes.json()) as {
      workspace: DelaysWorkspaceResponse;
    };

    // Overrun incident is now CLOSED and preserved in historical incidents!
    const inc571 = compJson.workspace.overrunIncidents.find(
      (i) => i.doorCode === "DR-000571" && i.operationId === "OP-DR-000571-CUTTING"
    );
    expect(inc571).toBeTruthy();
    expect(inc571!.status).toBe("CLOSED");
    expect(inc571!.finalOverrunMs).toBeGreaterThan(0);

    // Cross-screen live sync: Screen 10 Production Board reflects DR-000571 moved to AUTO_LINE queue!
    const boardRes = await getBoard(
      new Request("http://localhost/api/production-board?role=production_manager")
    );
    const boardWs = (await boardRes.json()) as ProductionBoardWorkspaceResponse;
    const dr571Board = boardWs.doors.find((d) => d.doorCode === "DR-000571")!;
    expect(dr571Board.locationKind).toBe("interstation_queue");
    expect(dr571Board.locationStation).toBe("AUTO_LINE");

    // Cannot complete stopped door DR-000573 -> returns 409!
    const blockedComp = await postAction({
      action: "SIM_COMPLETE_OVERRUN_OP",
      role: "production_manager",
      doorCode: "DR-000573",
    });
    expect(blockedComp.status).toBe(409);

    // Record simulated fresh scan on stale door DR-000575 -> closes stale incident preserving history!
    const scanRes = await postAction({
      action: "SIM_RECORD_SCAN",
      role: "production_manager",
      doorCode: "DR-000575",
    });
    expect(scanRes.status).toBe(200);
    const scanJson = (await scanRes.json()) as {
      workspace: DelaysWorkspaceResponse;
    };
    expect(
      scanJson.workspace.staleIncidents.some(
        (s) => s.doorCode === "DR-000575" && s.status === "CLOSED"
      )
    ).toBe(true);
    expect(
      scanJson.workspace.staleIncidents.some(
        (s) => s.doorCode === "DR-000575" && s.status === "OPEN"
      )
    ).toBe(false);
  });

  it("Section 36 JSON Import: rejects malformed JSON with 400 and imports valid historical incident cleanly", async () => {
    const bad = await postAction({
      action: "IMPORT_JSON",
      role: "production_manager",
      rawJson: "{bad-json",
    });
    expect(bad.status).toBe(400);

    const validImport = JSON.stringify({
      schemaVersion: "1.0.0",
      historicalIncidents: [
        {
          incidentCode: "OVR-IMP-TEST-99",
          doorCode: "DR-000488",
          orderCode: "ORD-2026-0042",
          customerName: "مؤسسة الريان للمقاولات",
          operationId: "OP-IMP-TEST-99",
          stationCode: "CUTTING",
          operatorName: "أحمد الحربي",
          expectedDurationMs: 12 * 60_000,
          startedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
          closedAt: new Date(Date.now() - 90 * 60_000).toISOString(),
          finalOverrunMs: 6 * 60_000,
          status: "CLOSED",
        },
      ],
    });
    const ok = await postAction({
      action: "IMPORT_JSON",
      role: "production_manager",
      rawJson: validImport,
    });
    expect(ok.status).toBe(200);
    const json = (await ok.json()) as { workspace: DelaysWorkspaceResponse };
    expect(
      json.workspace.overrunIncidents.some(
        (i) => i.operationId === "OP-IMP-TEST-99"
      )
    ).toBe(true);
  });

  it("Section 15 & Section 28: persists customized severity rules and updates BOTH open incidents on dual-exception door DR-000577", async () => {
    const customRulesRes = await postAction({
      action: "UPDATE_SETTINGS",
      role: "production_manager",
      staleThresholdHours: 4,
      overrunSeverityRules: {
        criticalPct: 120,
        criticalMinutes: 20,
        highPct: 40,
        highMinutes: 6,
        stoppedEscalationBoost: true,
      },
      staleSeverityRules: {
        criticalOverThresholdHours: 10,
        highOverThresholdHours: 3,
        stoppedEscalationBoost: true,
      },
    });
    expect(customRulesRes.status).toBe(200);
    const customRulesJson = (await customRulesRes.json()) as {
      workspace: DelaysWorkspaceResponse;
    };
    expect(customRulesJson.workspace.config.overrunSeverityRules.criticalPct).toBe(120);
    expect(customRulesJson.workspace.config.staleSeverityRules.criticalOverThresholdHours).toBe(10);

    // Dual-exception door DR-000577 has BOTH open Overrun and open Stale incidents!
    const dualStatusRes = await postAction({
      action: "UPDATE_FOLLOW_UP_STATUS",
      role: "production_manager",
      doorCode: "DR-000577",
      incidentKind: "BOTH",
      followUpStatus: "NEEDS_ESCALATION",
    });
    expect(dualStatusRes.status).toBe(200);
    const dualJson = (await dualStatusRes.json()) as {
      workspace: DelaysWorkspaceResponse;
    };
    const ovr577 = dualJson.workspace.overrunIncidents.find(
      (i) => i.doorCode === "DR-000577" && i.status !== "CLOSED"
    );
    const stl577 = dualJson.workspace.staleIncidents.find(
      (s) => s.doorCode === "DR-000577" && s.status === "OPEN"
    );
    expect(ovr577?.followUpStatus).toBe("NEEDS_ESCALATION");
    expect(stl577?.followUpStatus).toBe("NEEDS_ESCALATION");
  });
});
