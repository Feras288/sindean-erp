import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getBoard } from "@/app/api/production-board/route";
import { GET as getQuality } from "@/app/api/quality/route";
import { POST as postQualityAction } from "@/app/api/quality/actions/route";
import { GET as getStation } from "@/app/api/station/route";
import type { ProductionBoardWorkspaceResponse } from "@/domain/production-board/types";
import type {
  QualityChecklistItem,
  QualityInspectionDto,
  QualityWorkspaceResponse,
} from "@/domain/quality/types";
import type { StationWorkspaceResponse } from "@/domain/station/types";

function postAction(body: Record<string, unknown>) {
  return postQualityAction(
    new Request("http://localhost/api/quality/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

function allPassChecklist(insp: QualityInspectionDto): QualityChecklistItem[] {
  return insp.checklist.map((item) => ({ ...item, status: "PASS" }));
}

describe("SINDEAN Screen 12 Quality Control — PostgreSQL API Integration & Cross-Screen Sync", () => {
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

  it("enforces server-side RBAC (blocks distributor/customer with zero data, blocks station_worker mutations with 403)", async () => {
    const distRes = await getQuality(
      new Request("http://localhost/api/quality?role=distributor")
    );
    expect(distRes.status).toBe(200);
    const distWs = (await distRes.json()) as QualityWorkspaceResponse;
    expect(distWs.restrictedExternalRole).toBe(true);
    expect(distWs.doors).toHaveLength(0);
    expect(distWs.inspections).toHaveLength(0);

    const workerMut = await postAction({
      action: "START_INSPECTION",
      role: "station_worker",
      doorCode: "DR-000531",
    });
    expect(workerMut.status).toBe(403);
  });

  it("Scenarios 1, 2, 14, 15: rejects ineligible DR-000488, blocks incomplete pass, passes DR-000531 to Ready, blocks duplicate pass, and syncs live to Screen 10", async () => {
    // Scenario 14: Ineligible door DR-000488 (in AUTO_LINE) rejected with 409!
    const inelig = await postAction({
      action: "START_INSPECTION",
      role: "production_manager",
      doorCode: "DR-000488",
    });
    expect(inelig.status).toBe(409);

    // Scenario 1: Start inspection on DR-000531 (all 6 items start UNCHECKED)
    const startRes = await postAction({
      action: "START_INSPECTION",
      role: "production_manager",
      doorCode: "DR-000531",
    });
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as {
      inspection: QualityInspectionDto;
    };
    const insp531 = startJson.inspection;
    expect(insp531.status).toBe("IN_PROGRESS");
    expect(insp531.checklist).toHaveLength(6);
    expect(insp531.checklist.every((c) => c.status === "UNCHECKED")).toBe(true);

    // Duplicate start returns same active inspection cleanly (alreadyInProgress: true)
    const dupStart = await postAction({
      action: "START_INSPECTION",
      role: "production_manager",
      doorCode: "DR-000531",
    });
    expect(dupStart.status).toBe(200);
    const dupStartJson = (await dupStart.json()) as {
      alreadyInProgress?: boolean;
      inspection: QualityInspectionDto;
    };
    expect(dupStartJson.alreadyInProgress).toBe(true);
    expect(dupStartJson.inspection.inspectionCode).toBe(insp531.inspectionCode);

    // Scenario 2: Incomplete checklist (only 4/6 PASS) blocked with 400!
    const partialChecklist = insp531.checklist.map((item, idx) => ({
      ...item,
      status: idx < 4 ? ("PASS" as const) : ("UNCHECKED" as const),
    }));
    const incompletePass = await postAction({
      action: "PASS_INSPECTION",
      role: "production_manager",
      inspectionCode: insp531.inspectionCode,
      checklist: partialChecklist,
    });
    expect(incompletePass.status).toBe(400);

    // Scenario 1: Pass with 6/6 PASS -> moves DR-000531 to READY!
    const passRes = await postAction({
      action: "PASS_INSPECTION",
      role: "production_manager",
      inspectionCode: insp531.inspectionCode,
      checklist: allPassChecklist(insp531),
    });
    expect(passRes.status).toBe(200);

    // Scenario 15: Attempting duplicate PASS returns 409 ALREADY_DECIDED!
    const dupPass = await postAction({
      action: "PASS_INSPECTION",
      role: "production_manager",
      inspectionCode: insp531.inspectionCode,
      checklist: allPassChecklist(insp531),
    });
    expect(dupPass.status).toBe(409);

    // Cross-Screen Sync Proof: Screen 10 Production Board immediately sees DR-000531 as READY!
    const boardRes = await getBoard(
      new Request("http://localhost/api/production-board?role=production_manager")
    );
    const boardWs = (await boardRes.json()) as ProductionBoardWorkspaceResponse;
    const dr531Board = boardWs.doors.find((d) => d.doorCode === "DR-000531")!;
    expect(dr531Board.locationKind).toBe("ready");
    expect(dr531Board.qualityStatus).toBe("PASSED");
  });

  it("Scenarios 3, 4, 5, 6, 8: handles multi-defect fail, enforces station override justification, routes Cutting rework live to Screen 11, and packaging-only rework to Packaging", async () => {
    // Start DR-000532 for multi-defect + station attribution override test (Scenarios 3, 5, 6)
    const start532 = (await (
      await postAction({
        action: "START_INSPECTION",
        role: "production_manager",
        doorCode: "DR-000532",
      })
    ).json()) as { inspection: QualityInspectionDto };
    const insp532 = start532.inspection;

    const failChecklist532 = insp532.checklist.map((item) => ({
      ...item,
      status:
        item.checkType === "dimensions" || item.checkType === "finishing"
          ? ("FAIL" as const)
          : ("PASS" as const),
    }));

    // Scenario 6: Changing responsibleStation without attributionOverrideReason is rejected (400)!
    const missingOverride = await postAction({
      action: "FAIL_INSPECTION",
      role: "production_manager",
      inspectionCode: insp532.inspectionCode,
      checklist: failChecklist532,
      defects: [
        {
          checkType: "dimensions",
          reasonCode: "DIM_WIDTH_MISMATCH",
          responsibleStation: "AUTO_LINE", // changed from suggested CUTTING without reason!
          returnStation: "CUTTING",
        },
        {
          checkType: "finishing",
          reasonCode: "FIN_SCRATCHES",
          responsibleStation: "CLADDING",
          returnStation: "CUTTING",
        },
      ],
      resolutionMode: "APPROVE_AND_ROUTE_REWORK",
      targetStation: "CUTTING",
      reworkReasonAr: "إعادة القص ومعالجة الخدش",
    });
    expect(missingOverride.status).toBe(400);

    // Valid multi-defect FAIL routing to CUTTING -> appears LIVE in Screen 11 Cutting Queue!
    const failOk = await postAction({
      action: "FAIL_INSPECTION",
      role: "production_manager",
      inspectionCode: insp532.inspectionCode,
      checklist: failChecklist532,
      defects: [
        {
          checkType: "dimensions",
          reasonCode: "DIM_WIDTH_MISMATCH",
          responsibleStation: "AUTO_LINE",
          attributionOverrideReason: "تأكيد انحراف التوجيه بالخط الآلي",
          returnStation: "CUTTING",
        },
        {
          checkType: "finishing",
          reasonCode: "FIN_SCRATCHES",
          responsibleStation: "FRAMES",
          attributionOverrideReason: "حدث الخدش أثناء تداول التجميع بالحلوق",
          returnStation: "CUTTING",
        },
      ],
      resolutionMode: "APPROVE_AND_ROUTE_REWORK",
      targetStation: "CUTTING",
      reworkReasonAr: "إعادة القص واستكمال المراحل اللاحقة",
    });
    expect(failOk.status).toBe(200);

    // Cross-Screen Sync Proof: Screen 11 Cutting Station immediately sees DR-000532 in incomingQueue with isRework=true!
    const stRes = await getStation(
      new Request("http://localhost/api/station?station=cutting&role=station_worker")
    );
    const stWs = (await stRes.json()) as StationWorkspaceResponse;
    const dr532InCutting = stWs.incomingQueue.find(
      (d) => d.doorCode === "DR-000532"
    );
    expect(dr532InCutting).toBeTruthy();
    expect(dr532InCutting?.isRework).toBe(true);

    // Scenario 4: Packaging-only defect on DR-000533 routes to PACKAGING (NOT Cutting!)
    const start533 = (await (
      await postAction({
        action: "START_INSPECTION",
        role: "quality_inspector",
        doorCode: "DR-000533",
      })
    ).json()) as { inspection: QualityInspectionDto };
    const insp533 = start533.inspection;

    const failPkgRes = await postAction({
      action: "FAIL_INSPECTION",
      role: "quality_inspector",
      inspectionCode: insp533.inspectionCode,
      checklist: insp533.checklist.map((c) => ({
        ...c,
        status: c.checkType === "packaging" ? ("FAIL" as const) : ("PASS" as const),
      })),
      defects: [
        {
          checkType: "packaging",
          reasonCode: "PKG_DAMAGE_DURING_PACK",
          responsibleStation: "PACKAGING",
          returnStation: "PACKAGING",
        },
      ],
      resolutionMode: "APPROVE_AND_ROUTE_REWORK",
      targetStation: "PACKAGING",
      reworkReasonAr: "إعادة التغليف فقط دون إعادة القص",
    });
    expect(failPkgRes.status).toBe(200);
    const failPkgJson = (await failPkgRes.json()) as {
      workspace: QualityWorkspaceResponse;
    };
    const dr533 = failPkgJson.workspace.doors.find(
      (d) => d.doorCode === "DR-000533"
    )!;
    expect(dr533.locationKind).toBe("interstation_queue");
    expect(dr533.locationStation).toBe("PACKAGING");

    // Approve Quality Hold plan RWKP-2026-0013 on DR-000565 -> routes to CLADDING!
    const holdApp = await postAction({
      action: "APPROVE_HOLD_REWORK_PLAN",
      role: "production_manager",
      reworkPlanCode: "RWKP-2026-0013",
    });
    expect(holdApp.status).toBe(200);
    const holdJson = (await holdApp.json()) as {
      workspace: QualityWorkspaceResponse;
    };
    const dr565 = holdJson.workspace.doors.find(
      (d) => d.doorCode === "DR-000565"
    )!;
    expect(dr565.locationKind).toBe("interstation_queue");
    expect(dr565.locationStation).toBe("CLADDING");
    expect(dr565.isRework).toBe(true);
  });

  it("Scenarios 9 & 10: creates independent Attempt #2 reinspection records (passing DR-000564 & repeat-failing DR-000566) without erasing Attempt #1 history", async () => {
    // Scenario 9: DR-000564 reinspection PASS -> becomes ready while Attempt #1 QINSP-2026-0041 stays FAILED!
    const start564 = (await (
      await postAction({
        action: "START_INSPECTION",
        role: "production_manager",
        doorCode: "DR-000564",
      })
    ).json()) as { inspection: QualityInspectionDto };
    expect(start564.inspection.attemptNumber).toBe(2);
    expect(start564.inspection.inspectionType).toBe("REINSPECTION");

    const pass564 = await postAction({
      action: "PASS_INSPECTION",
      role: "production_manager",
      inspectionCode: start564.inspection.inspectionCode,
      checklist: allPassChecklist(start564.inspection),
    });
    expect(pass564.status).toBe(200);
    const pass564Json = (await pass564.json()) as {
      workspace: QualityWorkspaceResponse;
    };
    const dr564History = pass564Json.workspace.inspections.filter(
      (i) => i.doorCode === "DR-000564"
    );
    expect(dr564History.some((i) => i.attemptNumber === 1 && i.status === "FAILED")).toBe(
      true
    );
    expect(dr564History.some((i) => i.attemptNumber === 2 && i.status === "PASSED")).toBe(
      true
    );
    expect(
      pass564Json.workspace.doors.find((d) => d.doorCode === "DR-000564")
        ?.locationKind
    ).toBe("ready");

    // Scenario 10: DR-000566 reinspection FAIL again -> creates 2nd rework plan preserving 1st rework plan RWKP-2026-0012!
    const start566 = (await (
      await postAction({
        action: "START_INSPECTION",
        role: "production_manager",
        doorCode: "DR-000566",
      })
    ).json()) as { inspection: QualityInspectionDto };
    expect(start566.inspection.attemptNumber).toBe(2);

    const fail566 = await postAction({
      action: "FAIL_INSPECTION",
      role: "production_manager",
      inspectionCode: start566.inspection.inspectionCode,
      checklist: start566.inspection.checklist.map((c) => ({
        ...c,
        status: c.checkType === "color" ? ("FAIL" as const) : ("PASS" as const),
      })),
      defects: [
        {
          checkType: "color",
          reasonCode: "CLR_MISMATCH",
          responsibleStation: "CLADDING",
          returnStation: "CLADDING",
        },
      ],
      resolutionMode: "APPROVE_AND_ROUTE_REWORK",
      targetStation: "CLADDING",
      reworkReasonAr: "تكرار عدم مطابقة درجة اللون بعد إعادة التلبيس",
    });
    expect(fail566.status).toBe(200);
    const fail566Json = (await fail566.json()) as {
      workspace: QualityWorkspaceResponse;
    };
    const dr566Plans = fail566Json.workspace.reworkPlans.filter(
      (p) => p.doorCode === "DR-000566"
    );
    expect(dr566Plans.length).toBeGreaterThanOrEqual(2);
    expect(
      dr566Plans.some((p) => p.reworkPlanCode === "RWKP-2026-0012")
    ).toBe(true);
  });
});
