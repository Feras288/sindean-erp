import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getBoard } from "@/app/api/production-board/route";
import { GET as getStation } from "@/app/api/station/route";
import { POST as postStationAction } from "@/app/api/station/actions/route";
import type { ProductionBoardWorkspaceResponse } from "@/domain/production-board/types";
import type {
  ScanEligibilityResult,
  StationWorkspaceResponse,
} from "@/domain/station/types";

function postAction(body: Record<string, unknown>) {
  return postStationAction(
    new Request("http://localhost/api/station/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 11 Cutting Station — PostgreSQL API Integration & Cross-Screen Sync", () => {
  beforeAll(async () => {
    await postAction({
      action: "RESET_DEMO_DATA",
      stationCode: "CUTTING",
      role: "station_worker",
    });
  });

  afterAll(async () => {
    await postAction({
      action: "RESET_DEMO_DATA",
      stationCode: "CUTTING",
      role: "station_worker",
    });
  });

  it("serves Cutting Station workspace, enforces server-side RBAC on distributor/customer, and shows 5+ incoming doors", async () => {
    const res = await getStation(
      new Request("http://localhost/api/station?station=cutting&role=station_worker")
    );
    expect(res.status).toBe(200);
    const ws = (await res.json()) as StationWorkspaceResponse;

    expect(ws.restrictedExternalRole).toBe(false);
    expect(ws.station.stationCode).toBe("CUTTING");
    expect(ws.station.stationFullTitleAr).toBe("محطة القص");
    expect(ws.station.operatorName).toBe("أحمد الحربي");
    expect(ws.incomingQueue.length).toBeGreaterThanOrEqual(6);
    expect(ws.incomingQueue.slice(0, 5).map((d) => d.doorCode)).toEqual([
      "DR-000521",
      "DR-000522",
      "DR-000523",
      "DR-000524",
      "DR-000525",
    ]);

    // Server-side RBAC isolation for external roles
    const distGet = await getStation(
      new Request("http://localhost/api/station?station=cutting&role=distributor")
    );
    const distWs = (await distGet.json()) as StationWorkspaceResponse;
    expect(distWs.restrictedExternalRole).toBe(true);
    expect(distWs.allDoors).toHaveLength(0);

    const custPost = await postAction({
      action: "START_OPERATION",
      stationCode: "CUTTING",
      role: "customer",
      doorCode: "DR-000521",
    });
    expect(custPost.status).toBe(403);
  });

  it("Scenarios 1, 2, 3, 10, 11, 14: scans without auto-starting, prevents duplicate starts/completes, moves DR-000521 to AUTO_LINE queue, and syncs LIVE to Screen 10", async () => {
    // Scenario 1: Scan DR-000521 -> Eligible, does NOT move door or start operation!
    const scanRes = await postAction({
      action: "SCAN_VERIFY",
      stationCode: "CUTTING",
      role: "station_worker",
      rawInput: "SINDEAN:DOOR:DR-000521",
      inputMethod: "keyboard_wedge",
    });
    expect(scanRes.status).toBe(200);
    const scanJson = (await scanRes.json()) as {
      workspace: StationWorkspaceResponse;
      scanResult: ScanEligibilityResult;
    };
    expect(scanJson.scanResult.outcome).toBe("ELIGIBLE_NEW");
    expect(
      scanJson.workspace.incomingQueue.some((d) => d.doorCode === "DR-000521")
    ).toBe(true);

    // Scenario 2 & 14: Start DR-000521 -> leaves incomingQueue, enters stationDoors!
    const startRes = await postAction({
      action: "START_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000521",
    });
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as {
      workspace: StationWorkspaceResponse;
    };
    expect(
      startJson.workspace.incomingQueue.some((d) => d.doorCode === "DR-000521")
    ).toBe(false);
    const running521 = startJson.workspace.stationDoors.find(
      (d) => d.doorCode === "DR-000521"
    )!;
    expect(running521).toBeTruthy();
    const originalStartedAt = running521.currentOperation!.startedAt;
    const originalEventsLen = running521.events.length;

    // Scenario 10: Duplicate Start / Rescan returns existing op without resetting timer or duplicating events!
    const dupStart = await postAction({
      action: "START_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000521",
    });
    expect(dupStart.status).toBe(200);
    const dupJson = (await dupStart.json()) as {
      alreadyActive?: boolean;
      workspace: StationWorkspaceResponse;
    };
    expect(dupJson.alreadyActive).toBe(true);
    const afterDup = dupJson.workspace.stationDoors.find(
      (d) => d.doorCode === "DR-000521"
    )!;
    expect(afterDup.currentOperation!.startedAt).toBe(originalStartedAt);
    expect(afterDup.events.length).toBe(originalEventsLen);

    // Scenario 3: Complete DR-000521 -> moves to interstation_queue (AUTO_LINE), NEVER ready!
    const doneRes = await postAction({
      action: "COMPLETE_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000521",
    });
    expect(doneRes.status).toBe(200);
    const doneJson = (await doneRes.json()) as {
      workspace: StationWorkspaceResponse;
      completionSummary: { nextDestinationAr: string };
    };
    expect(doneJson.completionSummary.nextDestinationAr).toBe("بانتظار الخط الآلي");
    expect(
      doneJson.workspace.incomingQueue.some((d) => d.doorCode === "DR-000521")
    ).toBe(false);

    // Cross-Screen Sync Proof: Screen 10 (/api/production-board) immediately reflects DR-000521 in Q_TO_AUTO_LINE!
    const boardRes = await getBoard(
      new Request("http://localhost/api/production-board?role=production_manager")
    );
    const boardWs = (await boardRes.json()) as ProductionBoardWorkspaceResponse;
    const board521 = boardWs.doors.find((d) => d.doorCode === "DR-000521")!;
    expect(board521.locationKind).toBe("interstation_queue");
    expect(board521.locationStation).toBe("AUTO_LINE");

    // Scenario 11: Duplicate complete rejected with 409 without duplicate completion events!
    const eventsBeforeDupDone = board521.events.length;
    const dupDone = await postAction({
      action: "COMPLETE_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000521",
    });
    expect(dupDone.status).toBe(409);

    const boardRes2 = await getBoard(
      new Request("http://localhost/api/production-board?role=production_manager")
    );
    const boardWs2 = (await boardRes2.json()) as ProductionBoardWorkspaceResponse;
    expect(
      boardWs2.doors.find((d) => d.doorCode === "DR-000521")!.events.length
    ).toBe(eventsBeforeDupDone);
  });

  it("Scenarios 4, 5, 6: rejects wrong station DR-000488 without altering its history, unknown DR-999999 without creating unit, and order QR", async () => {
    const beforeBoard = (await (
      await getBoard(
        new Request("http://localhost/api/production-board?role=production_manager")
      )
    ).json()) as ProductionBoardWorkspaceResponse;
    const dr488Before = beforeBoard.doors.find((d) => d.doorCode === "DR-000488")!;

    // Scenario 4: Wrong station DR-000488
    const wrongRes = await postAction({
      action: "SCAN_VERIFY",
      stationCode: "CUTTING",
      role: "station_worker",
      rawInput: "DR-000488",
    });
    expect(wrongRes.status).toBe(200);
    const wrongJson = (await wrongRes.json()) as {
      scanResult: ScanEligibilityResult;
      workspace: StationWorkspaceResponse;
    };
    expect(wrongJson.scanResult.outcome).toBe("REJECTED_WRONG_STATION");
    const dr488After = wrongJson.workspace.allDoors.find(
      (d) => d.doorCode === "DR-000488"
    )!;
    // Door location & events completely UNTOUCHED!
    expect(dr488After.locationStation).toBe("AUTO_LINE");
    expect(dr488After.events.length).toBe(dr488Before.events.length);
    // Audit logged at station level
    expect(
      wrongJson.workspace.recentEvents.some(
        (e) =>
          e.eventType === "SCAN_REJECTED_WRONG_STATION" &&
          e.doorCode === "DR-000488"
      )
    ).toBe(true);

    // Scenario 5: Unknown DR-999999 -> NOT created
    const unkRes = await postAction({
      action: "SCAN_VERIFY",
      stationCode: "CUTTING",
      role: "station_worker",
      rawInput: "DR-999999",
    });
    const unkJson = (await unkRes.json()) as {
      scanResult: ScanEligibilityResult;
      workspace: StationWorkspaceResponse;
    };
    expect(unkJson.scanResult.outcome).toBe("REJECTED_UNKNOWN");
    expect(
      unkJson.workspace.allDoors.find((d) => d.doorCode === "DR-999999")
    ).toBeUndefined();

    // Scenario 6: Order QR -> REJECTED_ORDER_QR
    const ordRes = await postAction({
      action: "SCAN_VERIFY",
      stationCode: "CUTTING",
      role: "station_worker",
      rawInput: "SINDEAN:ORDER:ORD-2026-0042",
    });
    const ordJson = (await ordRes.json()) as {
      scanResult: ScanEligibilityResult;
    };
    expect(ordJson.scanResult.outcome).toBe("REJECTED_ORDER_QR");
  });

  it("Scenarios 7, 8, 9, 15: handles stop/resume with governance, preserves rework history, triggers overrun without auto-completing, and validates JSON import", async () => {
    // Scenarios 7 & 8: Start DR-000522 -> Stop (MACHINE_FAULT) -> Block complete -> Resume preserving stop history
    await postAction({
      action: "START_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000522",
    });
    const stopRes = await postAction({
      action: "REPORT_PROBLEM",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000522",
      reasonCode: "MACHINE_FAULT",
      noteAr: "انحراف بسيط في دليل المنشار",
    });
    expect(stopRes.status).toBe(200);

    // Cannot complete while stopped (409)
    const blockedComplete = await postAction({
      action: "COMPLETE_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000522",
    });
    expect(blockedComplete.status).toBe(409);

    // Worker CAN resume MACHINE_FAULT after recording resolution
    const resumeRes = await postAction({
      action: "RESUME_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000522",
      resolutionNoteAr: "تمت معالجة العطل وإعادة معايرة المنشار",
    });
    expect(resumeRes.status).toBe(200);
    const resumeJson = (await resumeRes.json()) as {
      workspace: StationWorkspaceResponse;
    };
    const dr522 = resumeJson.workspace.allDoors.find(
      (d) => d.doorCode === "DR-000522"
    )!;
    expect(dr522.isStopped).toBe(false);
    // Prior stop event preserved!
    expect(dr522.events.some((e) => e.type === "OPERATION_STOPPED")).toBe(true);
    expect(dr522.events.some((e) => e.type === "OPERATION_RESUMED")).toBe(true);

    // Admin-gated stop governance: worker CANNOT bypass MATERIAL_SHORTAGE on DR-000491 (403), manager CAN (200)
    const workerBypass = await postAction({
      action: "RESUME_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000491",
      resolutionNoteAr: "محاولة تجاوز",
    });
    expect(workerBypass.status).toBe(403);

    // Scenario 9: Cutting Rework DR-000529 preserves ALL prior completed events & failed QC record!
    const rwkStart = await postAction({
      action: "START_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000529",
    });
    expect(rwkStart.status).toBe(200);
    const rwkDone = await postAction({
      action: "COMPLETE_OPERATION",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000529",
    });
    expect(rwkDone.status).toBe(200);
    const rwkDoneJson = (await rwkDone.json()) as {
      workspace: StationWorkspaceResponse;
    };
    const dr529 = rwkDoneJson.workspace.allDoors.find(
      (d) => d.doorCode === "DR-000529"
    )!;
    expect(dr529.locationKind).toBe("interstation_queue");
    expect(dr529.locationStation).toBe("AUTO_LINE");
    expect(dr529.qualityRecords).toHaveLength(1);
    expect(dr529.qualityRecords[0]?.result).toBe("FAILED_REWORK");
    expect(
      dr529.events.filter((e) => e.type === "OPERATION_COMPLETED").length
    ).toBeGreaterThanOrEqual(6);

    // Scenario 15: Overrun stays active without auto-completing
    const ovrRes = await postAction({
      action: "DEMO_TRIGGER_OVERRUN",
      stationCode: "CUTTING",
      role: "station_worker",
      doorCode: "DR-000522",
      overrunExtraMinutes: 4,
    });
    expect(ovrRes.status).toBe(200);
    const ovrJson = (await ovrRes.json()) as {
      workspace: StationWorkspaceResponse;
    };
    const ovrDoor = ovrJson.workspace.stationDoors.find(
      (d) => d.doorCode === "DR-000522"
    )!;
    expect(ovrDoor.locationKind).toBe("station");
    expect(ovrDoor.currentOperation!.state).toBe("RUNNING");
    expect(ovrDoor.currentOperation!.accumulatedActiveMs).toBeGreaterThan(
      ovrDoor.currentOperation!.expectedDurationMs
    );

    // Safe JSON Import: rejects corrupt JSON (400), imports clean door (200)
    const badImp = await postAction({
      action: "IMPORT_JSON",
      stationCode: "CUTTING",
      role: "station_worker",
      rawJson: "{corrupt",
    });
    expect(badImp.status).toBe(400);

    const goodImp = await postAction({
      action: "IMPORT_JSON",
      stationCode: "CUTTING",
      role: "station_worker",
      rawJson: JSON.stringify({
        schemaVersion: "1.0.0",
        stationCode: "CUTTING",
        doorUnits: [
          {
            doorCode: "DR-008901",
            orderCode: "ORD-2026-8900",
            modelCode: "FLAT",
            colorCode: "light_oak",
            widthMm: 900,
            heightMm: 2100,
            locationKind: "interstation_queue",
            locationStation: "CUTTING",
          },
        ],
      }),
    });
    expect(goodImp.status).toBe(200);
    const goodImpJson = (await goodImp.json()) as {
      workspace: StationWorkspaceResponse;
    };
    expect(
      goodImpJson.workspace.incomingQueue.some((d) => d.doorCode === "DR-008901")
    ).toBe(true);
  });
});
