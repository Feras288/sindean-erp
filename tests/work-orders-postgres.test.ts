import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as workOrdersGet, POST as workOrdersPost } from "@/app/api/work-orders/route";
import { POST as workOrdersActionPost } from "@/app/api/work-orders/actions/route";
import { WO_SCHEMA_VERSION, type WorkOrdersSnapshot } from "@/domain/work-orders/types";
import { prisma } from "@/lib/db/prisma";
import { seedWorkOrdersData } from "../prisma/seed-work-orders";

async function postAction(body: Record<string, unknown>) {
  const res = await workOrdersActionPost(
    new Request("http://localhost:3000/api/work-orders/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
  return { status: res.status, json: await res.json() };
}

describe("SINDEAN Work Orders (/work-orders) — PostgreSQL End-to-End Lifecycle & Guards", () => {
  beforeAll(async () => {
    await seedWorkOrdersData(prisma, true);
  });

  afterAll(async () => {
    // Restore canonical seed state so live DB remains pristine after tests
    await seedWorkOrdersData(prisma, true);
    await prisma.$disconnect();
  });

  it("loads all 8 canonical seeded work orders, KPIs, and stock from PostgreSQL", async () => {
    const res = await workOrdersGet(new Request("http://localhost:3000/api/work-orders"));
    const snap = (await res.json()) as WorkOrdersSnapshot;

    expect(res.status).toBe(200);
    expect(snap.workOrders).toHaveLength(8);
    expect(snap.kpis.openWorkOrders).toBe(7); // 8 total minus CLOSED WO-2026-0039-01
    expect(snap.kpis.readyToRelease).toBe(1); // WO-2026-0059-01
    expect(snap.kpis.productionComplete).toBe(1); // WO-2026-0058-01
    expect(snap.kpis.withMaterialShortage).toBe(1); // WO-2026-0051-01

    const archStock = snap.warehouseStock.find(
      (s) => s.materialCode === "MAT-ARCH-WPC"
    )!;
    expect(archStock.onHandQty).toBe(190);
    expect(archStock.reservedQty).toBe(100);
    expect(archStock.availableQty).toBe(90); // 25 incoming strictly excluded!
    expect(archStock.incomingQty).toBe(25);
  });

  it("blocks creating a Work Order from unapproved ORD-2026-0046", async () => {
    const res = await workOrdersPost(
      new Request("http://localhost:3000/api/work-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "production_manager",
          commercialOrderCode: "ORD-2026-0046",
          selectedDoorCodes: ["DR-000611", "DR-000612"],
          priority: "high",
          plannedStartAt: "2026-11-22T08:00:00Z",
          plannedCompletionAt: "2026-11-26T17:00:00Z",
        }),
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("غير معتمد");
  });

  it("creates WO from eligible ORD-2026-0061 (2 batches, NOT auto-released), prevents double-assignment, reserves without stock deduction, and enforces Warehouse-only idempotent issue", async () => {
    const beforeSnap = (await (await workOrdersGet(new Request("http://localhost:3000/api/work-orders"))).json()) as WorkOrdersSnapshot;
    const lockBefore = beforeSnap.warehouseStock.find(
      (s) => s.materialCode === "MAT-LOCK-STD"
    )!;

    // 1. Create WO from ORD-2026-0061 (10 doors split into 5 + 5)
    const createRes = await workOrdersPost(
      new Request("http://localhost:3000/api/work-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "production_manager",
          commercialOrderCode: "ORD-2026-0061",
          selectedDoorCodes: [
            "DR-000571",
            "DR-000572",
            "DR-000573",
            "DR-000574",
            "DR-000575",
            "DR-000576",
            "DR-000577",
            "DR-000578",
            "DR-000579",
            "DR-000580",
          ],
          priority: "high",
          plannedStartAt: "2026-11-22T08:00:00Z",
          plannedCompletionAt: "2026-11-28T17:00:00Z",
          initialStatus: "PLANNED",
          splitIntoTwoBatches: true,
          batch1Size: 5,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    const newWoId = createdBody.created.id as string;
    expect(createdBody.created.status).toBe("PLANNED"); // NEVER auto-released!
    expect(createdBody.created.batches).toHaveLength(2);
    expect(createdBody.created.units.every((u: { releaseStatus: string }) => u.releaseStatus === "NOT_RELEASED")).toBe(true);

    // 2. Duplicate assignment MUST return 409 Conflict!
    const dupRes = await workOrdersPost(
      new Request("http://localhost:3000/api/work-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: "production_manager",
          commercialOrderCode: "ORD-2026-0061",
          selectedDoorCodes: ["DR-000571"],
          priority: "normal",
          plannedStartAt: "2026-11-22T08:00:00Z",
          plannedCompletionAt: "2026-11-28T17:00:00Z",
        }),
      })
    );
    expect(dupRes.status).toBe(409);

    // 3. Reserve materials -> reservedQty increases, onHandQty MUST NOT change!
    const resv = await postAction({
      action: "RESERVE_MATERIALS",
      role: "production_manager",
      workOrderId: newWoId,
    });
    expect(resv.status).toBe(200);
    const lockAfterResv = (resv.json.snapshot as WorkOrdersSnapshot).warehouseStock.find(
      (s) => s.materialCode === "MAT-LOCK-STD"
    )!;
    expect(lockAfterResv.onHandQty).toBe(lockBefore.onHandQty); // ZERO physical deduction!
    expect(lockAfterResv.reservedQty).toBe(lockBefore.reservedQty + 10);

    // 4. Request Material Issue -> still ZERO physical deduction!
    const reqIssue = await postAction({
      action: "REQUEST_MATERIAL_ISSUE",
      role: "production_manager",
      workOrderId: newWoId,
    });
    expect(reqIssue.status).toBe(200);
    const updatedWo = (reqIssue.json.snapshot as WorkOrdersSnapshot).workOrders.find(
      (w) => w.id === newWoId
    )!;
    const issueId = updatedWo.issueOrders[0]!.id;

    // 5. Production Manager CANNOT execute physical warehouse issue (403)!
    const forbiddenExec = await postAction({
      action: "EXECUTE_MATERIAL_ISSUE",
      role: "production_manager",
      workOrderId: newWoId,
      issueId,
    });
    expect(forbiddenExec.status).toBe(403);

    // 6. Warehouse Officer executes issue ONCE -> deducts physical onHandQty cleanly!
    const execOk = await postAction({
      action: "EXECUTE_MATERIAL_ISSUE",
      role: "warehouse_officer",
      workOrderId: newWoId,
      issueId,
    });
    expect(execOk.status).toBe(200);
    const lockAfterExec = (execOk.json.snapshot as WorkOrdersSnapshot).warehouseStock.find(
      (s) => s.materialCode === "MAT-LOCK-STD"
    )!;
    expect(lockAfterExec.onHandQty).toBe(lockBefore.onHandQty - 10);

    // 7. Re-executing the SAME issue MUST FAIL (409 Idempotency — no double deduction!)
    const execAgain = await postAction({
      action: "EXECUTE_MATERIAL_ISSUE",
      role: "warehouse_officer",
      workOrderId: newWoId,
      issueId,
    });
    expect(execAgain.status).toBe(409);

    // 8. Release new WO -> enters QUEUED at CLADDING (NOT IN_PROGRESS!) & second release is blocked!
    const rel1 = await postAction({
      action: "RELEASE_WORK_ORDER",
      role: "production_manager",
      workOrderId: newWoId,
    });
    expect(rel1.status).toBe(200);
    const releasedWo = (rel1.json.snapshot as WorkOrdersSnapshot).workOrders.find(
      (w) => w.id === newWoId
    )!;
    expect(releasedWo.status).toBe("RELEASED");
    expect(releasedWo.units.every((u) => u.productionState === "QUEUED" && u.currentStation === "CLADDING")).toBe(true);

    const relDup = await postAction({
      action: "RELEASE_WORK_ORDER",
      role: "production_manager",
      workOrderId: newWoId,
    });
    expect(relDup.status).toBe(400);
  });

  it("blocks full release of WO-2026-0051-01 due to 18-pc shortage, but succeeds on Qualified Partial Batch Release of B1", async () => {
    // Re-seed pristine warehouse stock (90 free architraves) so prior physical issue test doesn't deplete MAT-ARCH-WPC
    await seedWorkOrdersData(prisma, true);
    const snap = (await (await workOrdersGet(new Request("http://localhost:3000/api/work-orders"))).json()) as WorkOrdersSnapshot;
    const wo51 = snap.workOrders.find((w) => w.workOrderNumber === "WO-2026-0051-01")!;

    // Full release MUST block
    const fullAttempt = await postAction({
      action: "RELEASE_WORK_ORDER",
      role: "production_manager",
      workOrderId: wo51.id,
    });
    expect(fullAttempt.status).toBe(400);

    // Partial Batch 1 (10 doors) MUST succeed while B2 stays held!
    const partialB1 = await postAction({
      action: "RELEASE_WORK_ORDER",
      role: "production_manager",
      workOrderId: wo51.id,
      batchCode: "WO-2026-0051-01-B1",
    });
    expect(partialB1.status).toBe(200);
    const updated51 = (partialB1.json.snapshot as WorkOrdersSnapshot).workOrders.find(
      (w) => w.id === wo51.id
    )!;
    expect(updated51.status).toBe("RELEASED");
    expect(updated51.holdStatus).toBe("PARTIAL");
    expect(updated51.units.filter((u) => u.releaseStatus === "RELEASED")).toHaveLength(10);
    expect(updated51.units.filter((u) => u.releaseStatus === "NOT_RELEASED" && u.isHeld)).toHaveLength(10);
  });

  it("handles Revision R02 cleanly on WO-2026-0052-01 (blocks silent overwrite of started DR-000546, updates unstarted DR-000547) and enforces QC gate on WO-2026-0057-01", async () => {
    const snap = (await (await workOrdersGet(new Request("http://localhost:3000/api/work-orders"))).json()) as WorkOrdersSnapshot;
    const wo52 = snap.workOrders.find((w) => w.workOrderNumber === "WO-2026-0052-01")!;

    // Attempting APPLY_UNSTARTED on already-started DR-000546 MUST BLOCK!
    const badRev = await postAction({
      action: "HANDLE_REVISION",
      role: "production_manager",
      workOrderId: wo52.id,
      doorCode: "DR-000546",
      decision: "APPLY_UNSTARTED",
    });
    expect(badRev.status).toBe(400);

    // Controlled Rework preserves historical R01!
    const goodRevStarted = await postAction({
      action: "HANDLE_REVISION",
      role: "production_manager",
      workOrderId: wo52.id,
      doorCode: "DR-000546",
      decision: "REWORK_NEW_SPEC",
    });
    expect(goodRevStarted.status).toBe(200);
    const u546 = (goodRevStarted.json.snapshot as WorkOrdersSnapshot).workOrders
      .find((w) => w.id === wo52.id)!
      .units.find((u) => u.doorCode === "DR-000546")!;
    expect(u546.approvedSpecRevision).toBe("R01"); // Historical spec NOT overwritten!
    expect(u546.isRework).toBe(true);

    // Unstarted DR-000547 CAN adopt R02!
    const goodRevUnstarted = await postAction({
      action: "HANDLE_REVISION",
      role: "production_manager",
      workOrderId: wo52.id,
      doorCode: "DR-000547",
      decision: "APPLY_UNSTARTED",
    });
    expect(goodRevUnstarted.status).toBe(200);
    const u547 = (goodRevUnstarted.json.snapshot as WorkOrdersSnapshot).workOrders
      .find((w) => w.id === wo52.id)!
      .units.find((u) => u.doorCode === "DR-000547")!;
    expect(u547.approvedSpecRevision).toBe("R02");

    // WO-2026-0057-01: Completing PACKAGING on DR-000535 moves to QUALITY_CHECK (NOT Ready!), then Quality Inspector passes it!
    const wo57 = snap.workOrders.find((w) => w.workOrderNumber === "WO-2026-0057-01")!;
    const pkgDone = await postAction({
      action: "RECORD_SHOP_FLOOR_EVENT",
      role: "station_worker",
      workOrderId: wo57.id,
      doorCode: "DR-000535",
      eventKind: "COMPLETE_STATION",
    });
    expect(pkgDone.status).toBe(200);
    const u535AfterPkg = (pkgDone.json.snapshot as WorkOrdersSnapshot).workOrders
      .find((w) => w.id === wo57.id)!
      .units.find((u) => u.doorCode === "DR-000535")!;
    expect(u535AfterPkg.currentStation).toBe("QUALITY_CHECK");
    expect(u535AfterPkg.qualityState).toBe("PENDING");

    // Station worker CANNOT pass quality (403)
    const workerQc = await postAction({
      action: "RECORD_SHOP_FLOOR_EVENT",
      role: "station_worker",
      workOrderId: wo57.id,
      doorCode: "DR-000535",
      eventKind: "PASS_QUALITY",
    });
    expect(workerQc.status).toBe(403);

    // Quality inspector passes QC -> now READY!
    const qcPass = await postAction({
      action: "RECORD_SHOP_FLOOR_EVENT",
      role: "quality_inspector",
      workOrderId: wo57.id,
      doorCode: "DR-000535",
      eventKind: "PASS_QUALITY",
    });
    expect(qcPass.status).toBe(200);
    const u535Ready = (qcPass.json.snapshot as WorkOrdersSnapshot).workOrders
      .find((w) => w.id === wo57.id)!
      .units.find((u) => u.doorCode === "DR-000535")!;
    expect(u535Ready.qualityState).toBe("PASSED");
    expect(u535Ready.currentStation).toBe("FINISHED");
  });

  it("supports Hold/Resume preserving history, Closure on WO-2026-0058-01 despite unpaid balance, and idempotent JSON import", async () => {
    const snap = (await (await workOrdersGet(new Request("http://localhost:3000/api/work-orders"))).json()) as WorkOrdersSnapshot;
    const wo56 = snap.workOrders.find((w) => w.workOrderNumber === "WO-2026-0056-01")!;

    // Resume existing partial hold on WO-2026-0056-01 -> preserves closed hold record!
    const resumed = await postAction({
      action: "RESUME_WORK_ORDER",
      role: "production_manager",
      workOrderId: wo56.id,
      resumeNoteAr: "تمت معايرة منشار القص الدقيق بنجاح.",
    });
    expect(resumed.status).toBe(200);
    const updated56 = (resumed.json.snapshot as WorkOrdersSnapshot).workOrders.find(
      (w) => w.id === wo56.id
    )!;
    expect(updated56.holdStatus).toBe("NONE");
    expect(updated56.holds.length).toBeGreaterThanOrEqual(1);
    expect(updated56.holds[0]!.endedAt).not.toBeNull(); // Preserved in history!

    // Close WO-2026-0058-01 (PRODUCTION_COMPLETE with 3,000 SAR unpaid balance) -> SUCCEEDS!
    const wo58 = snap.workOrders.find((w) => w.workOrderNumber === "WO-2026-0058-01")!;
    const closed = await postAction({
      action: "CLOSE_WORK_ORDER",
      role: "production_manager",
      workOrderId: wo58.id,
      closureNoteAr: "إغلاق تشغيلي مكتمل ومستقل عن التحصيل التجاري.",
    });
    expect(closed.status).toBe(200);
    const updated58 = (closed.json.snapshot as WorkOrdersSnapshot).workOrders.find(
      (w) => w.id === wo58.id
    )!;
    expect(updated58.status).toBe("CLOSED");

    // Idempotent JSON re-import skips existing orders without duplicating!
    const importRes = await postAction({
      action: "IMPORT_JSON",
      role: "production_manager",
      rawJson: JSON.stringify({
        schemaVersion: WO_SCHEMA_VERSION,
        workOrders: [wo58],
      }),
    });
    expect(importRes.status).toBe(200);
    expect(importRes.json.meta.importedCount).toBe(0);
    expect(importRes.json.meta.skippedDuplicates).toContain("WO-2026-0058-01");
  });
});
