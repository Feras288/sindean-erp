import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getWorkflow } from "@/app/api/workflow/route";
import { POST as postWorkflowAction } from "@/app/api/workflow/actions/route";
import { buildWorkflowExportPayload } from "@/domain/workflow/engine";
import type { WorkflowWorkspaceResponse } from "@/domain/workflow/types";
import { prisma } from "@/lib/db/prisma";
import type { WorkflowActionResult } from "@/lib/db/workflow-service";

async function callAction(body: Record<string, unknown>) {
  const req = new Request("http://localhost:3000/api/workflow/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const res = await postWorkflowAction(req);
  const data = (await res.json()) as WorkflowActionResult & {
    error?: string;
    code?: string;
  };
  return { status: res.status, data };
}

describe("Screen 25 — Workflow Control Center PostgreSQL API Integration", () => {
  beforeAll(async () => {
    await callAction({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  afterAll(async () => {
    await prisma.workflowEvent.deleteMany({ where: { source: "LIVE" } });
    await callAction({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  it("loads all canonical reference orders with accurate non-contradicting facts (Scenarios 4-8, 12, 21, 23)", async () => {
    const res = await getWorkflow(
      new Request("http://localhost:3000/api/workflow?role=factory_manager")
    );
    expect(res.status).toBe(200);
    const ws = (await res.json()) as WorkflowWorkspaceResponse;

    expect(ws.instances.length).toBeGreaterThanOrEqual(11);
    expect(ws.activeDefinition.version).toBe("2.1.0");

    // ORD-2026-0042: In Production, 7/12 ready, DR-000488 in AUTO_LINE, DR-000492 in Rework
    const ord42 = ws.instances.find((i) => i.commercialOrderId === "ORD-2026-0042");
    expect(ord42).toBeDefined();
    expect(ord42!.overallStatus).toBe("IN_PRODUCTION");
    expect(ord42!.readyDoors).toBe(7);
    expect(ord42!.totalDoors).toBe(12);
    expect(ord42!.workOrderIds).toContain("WO-2026-0042-01");
    expect(
      ord42!.doorBreakdown.find((d) => d.doorCode === "DR-000488")?.currentStation
    ).toBe("AUTO_LINE");
    expect(
      ord42!.doorBreakdown.find((d) => d.doorCode === "DR-000492")?.isRework
    ).toBe(true);
    expect(
      ord42!.doorBreakdown.find((d) => d.doorCode === "DR-000492")?.isReady
    ).toBe(false);

    // ORD-2026-0039: Correction Required in REVIEW
    const ord39 = ws.instances.find((i) => i.commercialOrderId === "ORD-2026-0039");
    expect(ord39!.overallStatus).toBe("CORRECTION_REQUIRED");
    expect(ord39!.currentMajorStage).toBe("REVIEW");
    expect(
      ord39!.stages.find((s) => s.stageCode === "APPROVAL")?.status
    ).not.toBe("COMPLETED");

    // ORD-2026-0051: 18 architraves shortage (108 required, 90 available, 25 incoming unreceived)
    const ord51 = ws.instances.find((i) => i.commercialOrderId === "ORD-2026-0051");
    expect(ord51!.materialSnapshot?.shortageQty).toBe(18);
    expect(ord51!.materialSnapshot?.incomingReceived).toBe(false);

    // ORD-2026-0052: Pending post-approval revision R02 does not mutate R01
    const ord52 = ws.instances.find((i) => i.commercialOrderId === "ORD-2026-0052");
    expect(ord52!.revisionSnapshot?.status).toBe("PENDING_APPROVAL");
    expect(ord52!.revisionSnapshot?.appliedToProduction).toBe(false);

    // ORD-2026-0058: 6/6 Ready production-wise, 3,000 SAR unpaid -> delivery blocker only!
    const ord58 = ws.instances.find((i) => i.commercialOrderId === "ORD-2026-0058");
    expect(ord58!.readyDoors).toBe(6);
    expect(ord58!.totalDoors).toBe(6);
    expect(ord58!.financialSnapshot.unpaidBalanceHalala).toBe(300000);
    expect(ord58!.deliveryEligibility.allDoorsReady).toBe(true);
    expect(ord58!.deliveryEligibility.eligibleForDelivery).toBe(false);

    // ORD-2026-0070: Preserves historical workflow definition v1.4.0!
    const ord70 = ws.instances.find((i) => i.commercialOrderId === "ORD-2026-0070");
    expect(ord70!.workflowDefinitionVersion).toBe("1.4.0");
  });

  it("enforces server-side RBAC for external & station roles and blocks unauthorized reassignment (Scenarios 15, 16, 29)", async () => {
    // External role (distributor) gets ZERO internal workflow data
    const distRes = await getWorkflow(
      new Request("http://localhost:3000/api/workflow?role=distributor")
    );
    const distWs = (await distRes.json()) as WorkflowWorkspaceResponse;
    expect(distWs.actingPermissions.canViewControlCenter).toBe(false);
    expect(distWs.instances).toHaveLength(0);
    expect(distWs.tasks).toHaveLength(0);

    // Distributor POST mutation strictly rejected with 403
    const distMut = await callAction({
      action: "REFRESH_LIVE_SYNC",
      role: "distributor",
    });
    expect(distMut.status).toBe(403);

    // Scenario 16: Assigning payment confirmation task to coordinator -> 403 FORBIDDEN!
    const badAssign = await callAction({
      action: "REASSIGN_TASK",
      role: "factory_manager",
      taskId: "TSK-0058-01",
      targetUserId: "USR-CO-002",
      reasonAr: "محاولة اختبار إسناد مهمة مالية لمنسق غير مخول",
    });
    expect(badAssign.status).toBe(403);
    expect(badAssign.data.code).toBe("INSUFFICIENT_TARGET_PERMISSION");

    // Scenario 15: Valid reassignment of coordinator review task to second active coordinator -> 200 OK + logged!
    const goodAssign = await callAction({
      action: "REASSIGN_TASK",
      role: "factory_manager",
      taskId: "TSK-0067-01",
      targetUserId: "USR-CO-002",
      reasonAr: "توزيع ضغط المراجعة بين المنسقين",
    });
    expect(goodAssign.status).toBe(200);
    const updatedTask = goodAssign.data.workspace.tasks.find(
      (t) => t.taskId === "TSK-0067-01"
    );
    expect(updatedTask?.assignedUserName).toBe("أ. نواف السبيعي");
    expect(
      goodAssign.data.workspace.events.some(
        (e) =>
          e.eventType === "TASK_REASSIGNED" &&
          e.taskId === "TSK-0067-01" &&
          e.reasonAr?.includes("توزيع ضغط المراجعة")
      )
    ).toBe(true);
  });

  it("blocks manual bypass completion, unverified blocker closure, and preserves schedule edit history (Scenarios 13, 18)", async () => {
    // Manual close guard -> 403
    const manualClose = await callAction({
      action: "ATTEMPT_CLOSE_TASK_MANUAL",
      role: "factory_manager",
      taskId: "TSK-0064-01",
    });
    expect(manualClose.status).toBe(403);
    expect(manualClose.data.code).toBe("BUSINESS_EVENT_REQUIRED");

    // Scenario 13: Cannot resolve ORD-2026-0051 shortage while incoming is unreceived -> 409!
    const unverifiedShortage = await callAction({
      action: "RESOLVE_BLOCKER_VERIFIED",
      role: "factory_manager",
      blockerId: "BLK-0051-MAT",
      resolutionNoteAr: "محاولة إغلاق اعتماداً على التوريد المرتقب",
    });
    expect(unverifiedShortage.status).toBe(409);
    expect(unverifiedShortage.data.code).toBe("SHORTAGE_UNVERIFIED");

    // Scenario 18: Schedule edit preserves previous due date & reason in WorkflowEvent
    const schedEdit = await callAction({
      action: "UPDATE_TASK_SCHEDULE",
      role: "factory_manager",
      taskId: "TSK-0067-01",
      priority: "high",
      dueAt: "2026-12-01T10:00:00.000Z",
      reasonAr: "تعديل أولوية المتابعة لطلب عميل استراتيجي",
    });
    expect(schedEdit.status).toBe(200);
    expect(
      schedEdit.data.workspace.events.some(
        (e) =>
          e.eventType === "TASK_SCHEDULE_UPDATED" && e.taskId === "TSK-0067-01"
      )
    ).toBe(true);
  });

  it("runs single-source-of-truth demo simulations without violating invariants (Scenarios 9, 10, 14, 22, 24, 28)", async () => {
    // Scenario 9: Completing correction on ORD-2026-0039 returns to IN_REVIEW (NOT APPROVED!)
    const corrRes = await callAction({
      action: "SIMULATE_EVENT",
      role: "factory_manager",
      simulationKind: "COMPLETE_CORRECTION",
      orderCode: "ORD-2026-0039",
    });
    expect(corrRes.status).toBe(200);
    const ord39 = corrRes.data.workspace.instances.find(
      (i) => i.commercialOrderId === "ORD-2026-0039"
    );
    expect(ord39?.overallStatus).toBe("IN_REVIEW");
    expect(ord39?.currentMajorStage).toBe("REVIEW");

    // Scenario 10: Approving ORD-2026-0064 unlocks dependent WO planning task
    const aprRes = await callAction({
      action: "SIMULATE_EVENT",
      role: "factory_manager",
      simulationKind: "RECORD_APPROVAL",
      orderCode: "ORD-2026-0064",
    });
    expect(aprRes.status).toBe(200);
    const woPlanTask = aprRes.data.workspace.tasks.find(
      (t) => t.taskId === "TSK-0064-02"
    );
    expect(woPlanTask?.status).toBe("READY");

    // Scenario 14: Documented material receipt resolves ORD-2026-0051 shortage blocker while keeping history!
    const matRes = await callAction({
      action: "SIMULATE_EVENT",
      role: "factory_manager",
      simulationKind: "SIMULATE_MATERIAL_RECEIPT_AND_RESOLVE",
      orderCode: "ORD-2026-0051",
    });
    expect(matRes.status).toBe(200);
    const blk51 = matRes.data.workspace.blockers.find(
      (b) => b.blockerId === "BLK-0051-MAT"
    );
    expect(blk51?.status).toBe("RESOLVED");
    expect(blk51?.resolvedAt).not.toBeNull();

    // Scenario 24: Pending payment on ORD-2026-0058 does NOT reduce 3,000 SAR balance or lift hold!
    const pendPay = await callAction({
      action: "SIMULATE_EVENT",
      role: "factory_manager",
      simulationKind: "SIMULATE_PAYMENT_PENDING",
      orderCode: "ORD-2026-0058",
    });
    expect(pendPay.status).toBe(200);
    const ord58AfterPending = pendPay.data.workspace.instances.find(
      (i) => i.commercialOrderId === "ORD-2026-0058"
    );
    expect(ord58AfterPending?.financialSnapshot.unpaidBalanceHalala).toBe(300000);
    expect(ord58AfterPending?.deliveryEligibility.eligibleForDelivery).toBe(false);

    // Scenario 28: Re-importing exported JSON skips all duplicates without duplicating tasks or events!
    const exportPayload = buildWorkflowExportPayload(pendPay.data.workspace);
    const taskCountBefore = pendPay.data.workspace.tasks.length;
    const eventCountBefore = pendPay.data.workspace.events.length;

    const reimportRes = await callAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJson: JSON.stringify(exportPayload),
    });
    expect(reimportRes.status).toBe(200);
    expect(reimportRes.data.importReport?.valid).toBe(true);
    expect(reimportRes.data.importReport?.importedTasks).toBe(0);
    expect(reimportRes.data.importReport?.importedEvents).toBe(0);
    expect(reimportRes.data.importReport?.skippedDuplicates).toBeGreaterThan(0);
    expect(reimportRes.data.workspace.tasks.length).toBe(taskCountBefore);
    expect(reimportRes.data.workspace.events.length).toBe(eventCountBefore);
  });
});
