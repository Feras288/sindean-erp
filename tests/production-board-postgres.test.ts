import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/production-board/route";
import { POST } from "@/app/api/production-board/actions/route";
import type { ProductionBoardWorkspaceResponse } from "@/domain/production-board/types";

function postAction(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/production-board/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 10 Production Board — PostgreSQL API Integration", () => {
  beforeAll(async () => {
    await postAction({
      action: "RESET_DEMO_DATA",
      role: "production_manager",
    });
  });

  afterAll(async () => {
    await postAction({
      action: "RESET_DEMO_DATA",
      role: "production_manager",
    });
  });

  it("Scenario 1 & 2: serves full seeded board with canonical ORD-2026-0042 (12 doors: 7 ready + 5 active) and zero duplicate IDs", async () => {
    const res = await GET(
      new Request("http://localhost/api/production-board?role=production_manager")
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as ProductionBoardWorkspaceResponse;

    expect(data.restrictedExternalRole).toBe(false);
    expect(data.doors.length).toBeGreaterThanOrEqual(31);
    const uniqueCodes = new Set(data.doors.map((d) => d.doorCode));
    expect(uniqueCodes.size).toBe(data.doors.length);

    const ord42 = data.doors.filter((d) => d.orderCode === "ORD-2026-0042");
    expect(ord42).toHaveLength(12);
    expect(ord42.filter((d) => d.locationKind === "ready")).toHaveLength(7);
    expect(ord42.find((d) => d.doorCode === "DR-000488")?.locationStation).toBe(
      "AUTO_LINE"
    );
    expect(ord42.find((d) => d.doorCode === "DR-000491")?.isStopped).toBe(true);
    expect(ord42.find((d) => d.doorCode === "DR-000492")?.isRework).toBe(true);
  });

  it("Enforces server-side RBAC: blocks distributor & customer with zero internal doors, blocks station_worker mutations with 403", async () => {
    // External role distributor -> restricted
    const distRes = await GET(
      new Request("http://localhost/api/production-board?role=distributor")
    );
    expect(distRes.status).toBe(200);
    const distData = (await distRes.json()) as ProductionBoardWorkspaceResponse;
    expect(distData.restrictedExternalRole).toBe(true);
    expect(distData.doors).toHaveLength(0);

    // External role customer -> restricted
    const custRes = await GET(
      new Request("http://localhost/api/production-board?role=customer")
    );
    const custData = (await custRes.json()) as ProductionBoardWorkspaceResponse;
    expect(custData.restrictedExternalRole).toBe(true);
    expect(custData.doors).toHaveLength(0);

    // station_worker can read board, but CANNOT execute simulation mutations (403)
    const workerGet = await GET(
      new Request("http://localhost/api/production-board?role=station_worker")
    );
    const workerData = (await workerGet.json()) as ProductionBoardWorkspaceResponse;
    expect(workerData.restrictedExternalRole).toBe(false);
    expect(workerData.doors.length).toBeGreaterThanOrEqual(31);

    const workerPost = await postAction({
      action: "SIM_COMPLETE_OPERATION",
      role: "station_worker",
      doorCode: "DR-000540",
    });
    expect(workerPost.status).toBe(403);
  });

  it("Scenario 14: completes running operation (DR-000540 PACKAGING -> quality_queue) without duplication and blocks completing stopped DR-000491 with 409", async () => {
    // Stopped door cannot be completed before resume!
    const blockedRes = await postAction({
      action: "SIM_COMPLETE_OPERATION",
      role: "production_manager",
      doorCode: "DR-000491",
    });
    expect(blockedRes.status).toBe(409);

    // Running door DR-000540 in PACKAGING completes -> moves to quality_queue (independent QC gate!)
    const okRes = await postAction({
      action: "SIM_COMPLETE_OPERATION",
      role: "production_manager",
      doorCode: "DR-000540",
    });
    expect(okRes.status).toBe(200);
    const payload = (await okRes.json()) as {
      workspace: ProductionBoardWorkspaceResponse;
      messageAr: string;
    };
    const dr540List = payload.workspace.doors.filter(
      (d) => d.doorCode === "DR-000540"
    );
    expect(dr540List).toHaveLength(1);
    expect(dr540List[0]?.locationKind).toBe("quality_queue");
    expect(dr540List[0]?.locationStation).toBeNull();
    expect(
      dr540List[0]?.events.some(
        (e) => e.type === "OPERATION_COMPLETED" && e.stationCode === "PACKAGING"
      )
    ).toBe(true);
  });

  it("Scenario 15: QC Pass moves DR-000541 to ready, QC Fail sends DR-000542 to rework preserving failed QC record, and non-QC door returns 409", async () => {
    // Cannot QC-pass a door still inside a station!
    const badQc = await postAction({
      action: "SIM_QC_PASS",
      role: "production_manager",
      doorCode: "DR-000488",
    });
    expect(badQc.status).toBe(409);

    // QC Pass on DR-000541 -> ready
    const passRes = await postAction({
      action: "SIM_QC_PASS",
      role: "production_manager",
      doorCode: "DR-000541",
    });
    expect(passRes.status).toBe(200);
    const passJson = (await passRes.json()) as {
      workspace: ProductionBoardWorkspaceResponse;
    };
    const dr541 = passJson.workspace.doors.find((d) => d.doorCode === "DR-000541")!;
    expect(dr541.locationKind).toBe("ready");
    expect(dr541.qualityStatus).toBe("PASSED");
    expect(dr541.qualityRecords.some((q) => q.result === "PASSED")).toBe(true);

    // QC Fail on DR-000542 -> rework in FRAMES with failed QC record preserved
    const failRes = await postAction({
      action: "SIM_QC_FAIL_REWORK",
      role: "production_manager",
      doorCode: "DR-000542",
      targetStationCode: "FRAMES",
      findingsAr: "عدم تطابق خلوص البرواز — يلزم ضبط بالحلوق",
    });
    expect(failRes.status).toBe(200);
    const failJson = (await failRes.json()) as {
      workspace: ProductionBoardWorkspaceResponse;
    };
    const dr542 = failJson.workspace.doors.find((d) => d.doorCode === "DR-000542")!;
    expect(dr542.locationKind).toBe("station");
    expect(dr542.locationStation).toBe("FRAMES");
    expect(dr542.isRework).toBe(true);
    expect(dr542.qualityStatus).toBe("FAILED_REWORK");
    expect(dr542.qualityRecords.some((q) => q.result === "FAILED_REWORK")).toBe(true);
  });

  it("Persists central config updates and honest commercial-only JSON imports, then cleanly resets demo state", async () => {
    const cfgRes = await postAction({
      action: "UPDATE_CONFIG",
      role: "factory_manager",
      staleThresholdHours: 36,
      stationsPatch: {
        AUTO_LINE: { referenceMinutes: 20, referenceCapacity: 4 },
      },
    });
    expect(cfgRes.status).toBe(200);
    const cfgJson = (await cfgRes.json()) as {
      workspace: ProductionBoardWorkspaceResponse;
    };
    expect(cfgJson.workspace.config.staleThresholdHours).toBe(36);
    expect(cfgJson.workspace.config.stations.AUTO_LINE.referenceMinutes).toBe(20);

    const impRes = await postAction({
      action: "IMPORT_JSON",
      role: "production_manager",
      rawJson: JSON.stringify({
        orderCode: "ORD-2026-8888",
        customer: { name: "شركة المدار للبناء" },
        generatedDoors: [
          {
            doorId: "DR-008881",
            modelCode: "FLAT",
            colorCode: "snow_white",
            widthMm: 900,
            heightMm: 2100,
          },
        ],
      }),
    });
    expect(impRes.status).toBe(200);
    const impJson = (await impRes.json()) as {
      workspace: ProductionBoardWorkspaceResponse;
    };
    const impDoor = impJson.workspace.doors.find((d) => d.doorCode === "DR-008881")!;
    expect(impDoor.locationKind).toBe("preproduction_queue");
    expect(impDoor.events).toHaveLength(0);

    // Reset restores staleThresholdHours=48 and removes IMPORTED_JSON demo door
    const resetRes = await postAction({
      action: "RESET_DEMO_DATA",
      role: "production_manager",
    });
    expect(resetRes.status).toBe(200);
    const resetJson = (await resetRes.json()) as {
      workspace: ProductionBoardWorkspaceResponse;
    };
    expect(resetJson.workspace.config.staleThresholdHours).toBe(48);
    expect(
      resetJson.workspace.doors.find((d) => d.doorCode === "DR-008881")
    ).toBeUndefined();
  });
});
