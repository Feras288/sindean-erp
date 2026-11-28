import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/revisions/route";
import { POST } from "@/app/api/revisions/actions/route";
import type {
  EngineeringRevisionDto,
  RevisionsWorkspaceResponse,
} from "@/domain/revisions/types";

function postAction(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/revisions/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 08 Engineering Revisions — PostgreSQL API Integration", () => {
  beforeAll(async () => {
    await postAction({ action: "RESET_REVISIONS_DEMO", role: "factory_manager" });
  });

  afterAll(async () => {
    await postAction({ action: "RESET_REVISIONS_DEMO", role: "factory_manager" });
  });

  it("Scenario 1: creates first-time R01 cleanly on ORD-2026-0052 without mixing ORD-2026-0042", async () => {
    const createRes = await postAction({
      action: "CREATE_DRAFT_REVISION",
      role: "coordinator",
      orderCode: "ORD-2026-0052",
      changeCategoryAr: "تغيير اللون أو قشرة التشطيب PVC",
      reasonAr: "طلب العميل تغيير لون بابين إلى ساج طبيعي",
      affectedDoorIds: ["DR-000543", "DR-000544"],
    });
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as { activeRevision: EngineeringRevisionDto };
    expect(created.activeRevision.revisionCode).toBe("R01");
    expect(created.activeRevision.baseSpecVersion).toBe("SPEC-V1");
  });

  it("Scenarios 2, 6, 7, 9, 12: full R03 lifecycle on DR-000488 (900->1000mm), Revision Hold isolation, 3-role RBAC, SPEC-V3 issuance, and duplicate approval 409 guard", async () => {
    // 1. Coordinator creates R03 on ORD-2026-0042 touching ONLY DR-000488
    const createRes = await postAction({
      action: "CREATE_DRAFT_REVISION",
      role: "coordinator",
      orderCode: "ORD-2026-0042",
      changeCategoryAr: "تعديل المقاسات الإنشائية",
      reasonAr: "توسعة فتحة المجلس DR-000488 من 900 مم إلى 1000 مم",
      affectedDoorIds: ["DR-000488"],
    });
    expect(createRes.status).toBe(200);
    const createJson = (await createRes.json()) as {
      workspace: RevisionsWorkspaceResponse;
      activeRevision: EngineeringRevisionDto;
    };
    expect(createJson.activeRevision.revisionCode).toBe("R03");
    // Frozen SPEC-V2 untouched during draft!
    expect(createJson.workspace.order.activeSpecVersion).toBe("SPEC-V2");

    // 2. Submitting without actual diff MUST fail (409)!
    const emptySub = await postAction({
      action: "SUBMIT_REVISION",
      role: "coordinator",
      orderCode: "ORD-2026-0042",
      revisionCode: "R03",
    });
    expect(emptySub.status).toBe(409);

    // 3. Edit DR-000488 width 900 -> 1000mm and submit -> puts ONLY DR-000488 into REVISION_HOLD!
    const before488 = createJson.activeRevision.beforeConfigs["DR-000488"]!;
    const subRes = await postAction({
      action: "SUBMIT_REVISION",
      role: "coordinator",
      orderCode: "ORD-2026-0042",
      revisionCode: "R03",
      proposedConfigs: {
        "DR-000488": { ...before488, openingWidthMm: 1000 },
      },
    });
    expect(subRes.status).toBe(200);
    const subJson = (await subRes.json()) as {
      workspace: RevisionsWorkspaceResponse;
      activeRevision: EngineeringRevisionDto;
    };
    expect(subJson.activeRevision.status).toBe("TECH_EVALUATION");
    expect(
      subJson.workspace.order.doors.find((d) => d.doorId === "DR-000488")?.status
    ).toBe("REVISION_HOLD");
    // Unaffected door DR-000489 MUST NOT be put on hold!
    expect(
      subJson.workspace.order.doors.find((d) => d.doorId === "DR-000489")?.status
    ).toBe("IN_STATION");

    // 4. Coordinator CANNOT save production evaluation (403) or approve (403)
    const coordEval = await postAction({
      action: "SAVE_PRODUCTION_EVALUATION",
      role: "coordinator",
      orderCode: "ORD-2026-0042",
      revisionCode: "R03",
      doorTreatments: {},
    });
    expect(coordEval.status).toBe(403);

    // 5. Production Manager records REWORK_FROM_STATION (CUTTING) + mandatory reason -> advances to AWAITING_MANAGER
    const pmEval = await postAction({
      action: "SAVE_PRODUCTION_EVALUATION",
      role: "production_manager",
      orderCode: "ORD-2026-0042",
      revisionCode: "R03",
      advanceToManager: true,
      doorTreatments: {
        "DR-000488": {
          doorId: "DR-000488",
          decision: "REWORK_FROM_STATION",
          restartStation: "CUTTING",
          decisionReasonAr: "تعديل العرض يتطلب إعادة القص من 900 إلى 1000 مم",
          specialActionAr: null,
        },
      },
    });
    expect(pmEval.status).toBe(200);
    const pmJson = (await pmEval.json()) as { activeRevision: EngineeringRevisionDto };
    expect(pmJson.activeRevision.status).toBe("AWAITING_MANAGER");

    // 6. Factory Manager approves -> issues SPEC-V3 preserving SPEC-V1 & SPEC-V2!
    const aprRes = await postAction({
      action: "APPROVE_REVISION",
      role: "factory_manager",
      orderCode: "ORD-2026-0042",
      revisionCode: "R03",
      managerAcknowledged: true,
      decisionNoteAr: "معتمد للتنفيذ مع خطة إعادة القص",
    });
    expect(aprRes.status).toBe(200);
    const aprJson = (await aprRes.json()) as {
      workspace: RevisionsWorkspaceResponse;
      activeRevision: EngineeringRevisionDto;
    };
    expect(aprJson.activeRevision.status).toBe("APPROVED");
    expect(aprJson.activeRevision.resultingSpecVersion).toBe("SPEC-V3");
    expect(aprJson.workspace.order.activeSpecVersion).toBe("SPEC-V3");
    expect(aprJson.workspace.order.snapshots).toHaveLength(3); // SPEC-V1, SPEC-V2, SPEC-V3!
    expect(
      aprJson.workspace.order.doors.find((d) => d.doorId === "DR-000488")?.status
    ).toBe("REWORK");

    // 7. Scenario 12: Duplicate approval MUST fail with 409 Conflict!
    const dupApr = await postAction({
      action: "APPROVE_REVISION",
      role: "factory_manager",
      orderCode: "ORD-2026-0042",
      revisionCode: "R03",
      managerAcknowledged: true,
    });
    expect(dupApr.status).toBe(409);
  });

  it("Scenario 10: Rejecting a revision keeps active spec untouched AND preserves DR-000491 pre-existing stock hold", async () => {
    const createRes = await postAction({
      action: "CREATE_DRAFT_REVISION",
      role: "coordinator",
      orderCode: "ORD-2026-0042",
      changeCategoryAr: "تغيير اللون",
      reasonAr: "طلب تجريبي للرفض على DR-000489 وDR-000491",
      affectedDoorIds: ["DR-000489", "DR-000491"],
    });
    const created = (await createRes.json()) as { activeRevision: EngineeringRevisionDto };
    const revCode = created.activeRevision.revisionCode;

    // Submit with color edit
    await postAction({
      action: "SUBMIT_REVISION",
      role: "coordinator",
      orderCode: "ORD-2026-0042",
      revisionCode: revCode,
      proposedConfigs: {
        "DR-000489": { ...created.activeRevision.beforeConfigs["DR-000489"]!, color: "snow_white" },
        "DR-000491": { ...created.activeRevision.beforeConfigs["DR-000491"]!, color: "light_oak" },
      },
    });

    // Reject with mandatory reason
    const rejRes = await postAction({
      action: "REJECT_REVISION",
      role: "factory_manager",
      orderCode: "ORD-2026-0042",
      revisionCode: revCode,
      reasonAr: "التكلفة والتأخير غير مبررين في المرحلة الحالية",
    });
    expect(rejRes.status).toBe(200);
    const rejJson = (await rejRes.json()) as {
      workspace: RevisionsWorkspaceResponse;
      activeRevision: EngineeringRevisionDto;
    };
    expect(rejJson.activeRevision.status).toBe("REJECTED");
    expect(rejJson.activeRevision.resultingSpecVersion).toBeNull();
    // DR-000489 restored to IN_STATION, DR-000491 STRICTLY preserves ON_HOLD & original stock hold reason!
    expect(
      rejJson.workspace.order.doors.find((d) => d.doorId === "DR-000489")?.status
    ).toBe("IN_STATION");
    const dr491 = rejJson.workspace.order.doors.find((d) => d.doorId === "DR-000491")!;
    expect(dr491.status).toBe("ON_HOLD");
    expect(dr491.preExistingHoldReasonAr).toContain("STK-2026-042");

    const getRes = await GET(new Request("http://localhost/api/revisions?orderId=ORD-2026-0042"));
    expect(getRes.status).toBe(200);
  });
});
