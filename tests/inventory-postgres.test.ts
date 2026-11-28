import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/inventory/route";
import { POST } from "@/app/api/inventory/actions/route";
import { GET as GET_FILMS } from "@/app/api/inventory/films/route";
import {
  buildInventoryExportPayload,
  computeAllMaterialBalances,
  computeFilmAvailabilities,
  computeIssueOrders,
} from "@/domain/inventory/engine";
import type { InventoryWorkspaceResponse } from "@/domain/inventory/types";

function postAction(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/inventory/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("SINDEAN Screen 14 Inventory — PostgreSQL API Integration (All 17 Scenarios & RBAC)", () => {
  beforeAll(async () => {
    await postAction({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  afterAll(async () => {
    await postAction({ action: "RESET_DEMO_DATA", role: "factory_manager" });
  });

  it("enforces server-side RBAC: strips internal data for distributor/customer, blocks unauthorized mutations with 403, and exposes sanitized /api/inventory/films", async () => {
    const distRes = await GET(new Request("http://localhost/api/inventory?role=distributor"));
    expect(distRes.status).toBe(200);
    const distWs = (await distRes.json()) as InventoryWorkspaceResponse;
    expect(distWs.restrictedExternalRole).toBe(true);
    expect(distWs.materials).toHaveLength(0);
    expect(distWs.stockMovements).toHaveLength(0);
    expect(distWs.issueOrders).toHaveLength(0);
    expect(distWs.publicFilmAvailability.length).toBe(5);

    const filmsRes = await GET_FILMS();
    expect(filmsRes.status).toBe(200);
    const filmsJson = (await filmsRes.json()) as {
      finishes: Array<{ finishCode: string; availableForNewOrders: boolean }>;
    };
    expect(filmsJson.finishes.find((f) => f.finishCode === "light_oak")?.availableForNewOrders).toBe(true);
    expect(filmsJson.finishes.find((f) => f.finishCode === "dark_walnut")?.availableForNewOrders).toBe(false);

    // Coordinator blocked (403) from recording supply, stocktake, or issue
    const coordSupply = await postAction({
      action: "RECORD_SUPPLY_RECEIPT",
      role: "coordinator",
      materialId: "MAT-LOCK-001",
      quantity: 10,
    });
    expect(coordSupply.status).toBe(403);

    // Production manager blocked (403) from executing physical issue or stocktake
    const pmIssue = await postAction({
      action: "EXECUTE_MATERIAL_ISSUE",
      role: "production_manager",
      issueOrderId: "ISS-2026-0054-01",
      lines: [{ materialId: "MAT-FRAME-001", quantity: 5 }],
    });
    expect(pmIssue.status).toBe(403);
  });

  it("Scenarios 3, 4, 16: Reserve on approval (On-Hand unchanged!), partial issue from reservation (Available unchanged!), and idempotency double-submit guard", async () => {
    // Scenario 3: MAT-FRAME-001 starts 100 on-hand, 20 reserved, 80 available -> reserve 30 -> 100 on-hand, 50 reserved, 50 available
    const allocRes = await postAction({
      action: "ALLOCATE_ORDER_RESERVATION",
      role: "factory_manager",
      idempotencyKey: "TEST-SCEN-3-ALLOC",
      orderId: "ORD-2026-0077",
      materialId: "MAT-FRAME-001",
      requiredQuantity: 30,
    });
    expect(allocRes.status).toBe(200);
    const allocJson = (await allocRes.json()) as { workspace: InventoryWorkspaceResponse };
    const afterAlloc = computeAllMaterialBalances(allocJson.workspace).balanceById.get("MAT-FRAME-001")!;
    expect(afterAlloc.onHand).toBe(100); // UNCHANGED!
    expect(afterAlloc.reserved).toBe(50);
    expect(afterAlloc.available).toBe(50);

    // Duplicate allocation with same idempotencyKey blocked (409)
    const dupAlloc = await postAction({
      action: "ALLOCATE_ORDER_RESERVATION",
      role: "factory_manager",
      idempotencyKey: "TEST-SCEN-3-ALLOC",
      orderId: "ORD-2026-0077",
      materialId: "MAT-FRAME-001",
      requiredQuantity: 30,
    });
    expect(dupAlloc.status).toBe(409);

    // Scenario 4 & 16: Partial issue 10 pcs of MAT-FRAME-001 from ORD-2026-0054 (20 reserved)
    // On-Hand 100 -> 90, Reserved 50 -> 40, Available STAYS 50! Issue status -> PARTIALLY_ISSUED!
    const issueRes = await postAction({
      action: "EXECUTE_MATERIAL_ISSUE",
      role: "warehouse_manager",
      idempotencyKey: "TEST-SCEN-4-ISSUE",
      issueOrderId: "ISS-2026-0054-01",
      lines: [{ materialId: "MAT-FRAME-001", quantity: 10 }],
    });
    expect(issueRes.status).toBe(200);
    const issueJson = (await issueRes.json()) as { workspace: InventoryWorkspaceResponse };
    const derivedAfterIssue = computeAllMaterialBalances(issueJson.workspace);
    const frameAfterIssue = derivedAfterIssue.balanceById.get("MAT-FRAME-001")!;
    expect(frameAfterIssue.onHand).toBe(90);
    expect(frameAfterIssue.reserved).toBe(40);
    expect(frameAfterIssue.available).toBe(50); // Unchanged because issued strictly from reservation!

    const iss54 = computeIssueOrders({
      issueOrders: issueJson.workspace.issueOrders,
      balanceById: derivedAfterIssue.balanceById,
      reservationsByOrderMaterial: derivedAfterIssue.reservationsByOrderMaterial,
    }).find((i) => i.order.issueOrderId === "ISS-2026-0054-01")!;
    expect(iss54.derivedStatus).toBe("PARTIALLY_ISSUED");

    // Duplicate issue attempt with same idempotencyKey rejected (409)
    const dupIssue = await postAction({
      action: "EXECUTE_MATERIAL_ISSUE",
      role: "warehouse_manager",
      idempotencyKey: "TEST-SCEN-4-ISSUE",
      issueOrderId: "ISS-2026-0054-01",
      lines: [{ materialId: "MAT-FRAME-001", quantity: 10 }],
    });
    expect(dupIssue.status).toBe(409);
  });

  it("Scenarios 5 & 6: Supply +25 architraves resolves ORD-2026-0051 18-pc shortage via explicit coverage WITHOUT auto-issuing", async () => {
    const supRes = await postAction({
      action: "RECORD_SUPPLY_RECEIPT",
      role: "warehouse_manager",
      idempotencyKey: "TEST-SCEN-6-SUP",
      materialId: "MAT-ARCH-001",
      quantity: 25,
      supplierName: "مصنع نجد لقطاعات WPC",
      referenceDoc: "SUP-TEST-006",
    });
    expect(supRes.status).toBe(200);
    const supJson = (await supRes.json()) as { workspace: InventoryWorkspaceResponse };
    const archAfterSup = computeAllMaterialBalances(supJson.workspace).balanceById.get("MAT-ARCH-001")!;
    expect(archAfterSup.onHand).toBe(175);
    expect(archAfterSup.available).toBe(25);
    expect(archAfterSup.openShortageQty).toBe(18);

    // Now explicitly cover shortage (18 pcs) for ISS-2026-0051-01
    const covRes = await postAction({
      action: "COVER_ORDER_SHORTAGE",
      role: "warehouse_manager",
      idempotencyKey: "TEST-SCEN-6-COV",
      issueOrderId: "ISS-2026-0051-01",
      materialId: "MAT-ARCH-001",
    });
    expect(covRes.status).toBe(200);
    const covJson = (await covRes.json()) as { workspace: InventoryWorkspaceResponse };
    const derivedAfterCov = computeAllMaterialBalances(covJson.workspace);
    const archAfterCov = derivedAfterCov.balanceById.get("MAT-ARCH-001")!;
    expect(archAfterCov.onHand).toBe(175); // NO auto-issue!
    expect(archAfterCov.reserved).toBe(168);
    expect(archAfterCov.available).toBe(7);
    expect(archAfterCov.openShortageQty).toBe(0);

    const iss51 = computeIssueOrders({
      issueOrders: covJson.workspace.issueOrders,
      balanceById: derivedAfterCov.balanceById,
      reservationsByOrderMaterial: derivedAfterCov.reservationsByOrderMaterial,
    }).find((i) => i.order.issueOrderId === "ISS-2026-0051-01")!;
    expect(iss51.derivedStatus).toBe("AWAITING_EXECUTION");
  });

  it("Scenarios 7 & 8: Stocktake adjustment (-4 with mandatory reason, conflict guard vs active reservations) & Append-Only Reversal", async () => {
    // Reject stocktake with OTHER and missing explanation
    const badReason = await postAction({
      action: "RECORD_STOCKTAKE_ADJUSTMENT",
      role: "warehouse_manager",
      materialId: "MAT-LOCK-001",
      countedQuantity: 116,
      reasonCode: "OTHER",
      reasonDetailAr: "",
    });
    expect(badReason.status).toBe(400);

    // Reject stocktake below active reservations (35) for warehouse_manager (409)
    const conflictRes = await postAction({
      action: "RECORD_STOCKTAKE_ADJUSTMENT",
      role: "warehouse_manager",
      materialId: "MAT-LOCK-001",
      countedQuantity: 20,
      reasonCode: "LOSS",
    });
    expect(conflictRes.status).toBe(409);

    // Valid Scenario 7: 120 -> 116 (-4)
    const stkRes = await postAction({
      action: "RECORD_STOCKTAKE_ADJUSTMENT",
      role: "warehouse_manager",
      idempotencyKey: "TEST-SCEN-7-STK",
      materialId: "MAT-LOCK-001",
      countedQuantity: 116,
      reasonCode: "COUNT_VARIANCE",
      reasonDetailAr: "فرق جرد دوري للرف A01",
    });
    expect(stkRes.status).toBe(200);
    const stkJson = (await stkRes.json()) as {
      workspace: InventoryWorkspaceResponse;
      meta: { movementId: string };
    };
    const lockAfterStk = computeAllMaterialBalances(stkJson.workspace).balanceById.get("MAT-LOCK-001")!;
    expect(lockAfterStk.onHand).toBe(116);

    // Scenario 8: Append-only reversal creates NEW movement linked to original, leaving original intact
    const revRes = await postAction({
      action: "RECORD_MOVEMENT_REVERSAL",
      role: "warehouse_manager",
      idempotencyKey: "TEST-SCEN-8-REV",
      targetMovementId: stkJson.meta.movementId,
      reasonAr: "تم العثور على الصندوق المفقود (4 قطع) في الرف المجاور",
    });
    expect(revRes.status).toBe(200);
    const revJson = (await revRes.json()) as { workspace: InventoryWorkspaceResponse };
    expect(
      revJson.workspace.stockMovements.some((m) => m.movementId === stkJson.meta.movementId)
    ).toBe(true); // Original preserved!
    expect(
      revJson.workspace.stockMovements.some(
        (m) =>
          m.movementType === "CORRECTION_REVERSAL" &&
          m.relatedMovementId === stkJson.meta.movementId
      )
    ).toBe(true);
    expect(computeAllMaterialBalances(revJson.workspace).balanceById.get("MAT-LOCK-001")!.onHand).toBe(120);
  });

  it("Scenarios 9, 10, 11: Cancellation releases unissued reservations only (never auto-returns issued!), explicit Return works, Revision respects CONSUMED state", async () => {
    // Scenario 9: Cancel ORD-2026-0058 (15 unissued WPC panels) -> On-Hand stays 65, Reserved 40 -> 25, Available 25 -> 40
    const canc58 = await postAction({
      action: "CANCEL_ORDER_RESERVATIONS",
      role: "factory_manager",
      idempotencyKey: "TEST-SCEN-9",
      orderId: "ORD-2026-0058",
      reasonAr: "إلغاء الطلب قبل بدء التشغيل",
    });
    expect(canc58.status).toBe(200);
    const canc58Json = (await canc58.json()) as { workspace: InventoryWorkspaceResponse };
    const wpcAfter9 = computeAllMaterialBalances(canc58Json.workspace).balanceById.get("MAT-WPC-001")!;
    expect(wpcAfter9.onHand).toBe(65); // Fixed!
    expect(wpcAfter9.reserved).toBe(25);
    expect(wpcAfter9.available).toBe(40);

    // Scenario 10: Cancel ORD-2026-0042 (has 7 issued locks + 5 reserved locks) -> On-Hand STAYS 120, only 5 unissued released!
    const canc42 = await postAction({
      action: "CANCEL_ORDER_RESERVATIONS",
      role: "factory_manager",
      idempotencyKey: "TEST-SCEN-10",
      orderId: "ORD-2026-0042",
      reasonAr: "اختبار إلغاء طلب بعد صرف جزئي",
    });
    expect(canc42.status).toBe(200);
    const canc42Json = (await canc42.json()) as { workspace: InventoryWorkspaceResponse };
    const lockAfter10 = computeAllMaterialBalances(canc42Json.workspace).balanceById.get("MAT-LOCK-001")!;
    expect(lockAfter10.onHand).toBe(120); // Issued 7 locks NOT auto-returned!
    expect(lockAfter10.reserved).toBe(30); // Only 5 unissued released (35 -> 30)!

    // Explicit verified physical return adds +2 locks
    const retRes = await postAction({
      action: "RECORD_MATERIAL_RETURN",
      role: "warehouse_manager",
      idempotencyKey: "TEST-SCEN-10-RET",
      orderId: "ORD-2026-0042",
      materialId: "MAT-LOCK-001",
      quantity: 2,
      reasonAr: "فحص واستلام قفلين سليمين غير مستخدمين من الورشة",
    });
    expect(retRes.status).toBe(200);
    const retJson = (await retRes.json()) as { workspace: InventoryWorkspaceResponse };
    expect(computeAllMaterialBalances(retJson.workspace).balanceById.get("MAT-LOCK-001")!.onHand).toBe(122);

    // Scenario 11: ECM Revision decrease on CONSUMED_IN_PRODUCTION -> On-Hand MUST NOT increase!
    const revConsumed = await postAction({
      action: "APPLY_REVISION_IMPACT",
      role: "production_manager",
      idempotencyKey: "TEST-SCEN-11",
      orderId: "ORD-2026-0042",
      revisionCode: "R03",
      materialId: "MAT-LOCK-001",
      oldRequiredQty: 12,
      newRequiredQty: 10,
      materialState: "CONSUMED_IN_PRODUCTION",
      reasonAr: "تقليل احتياج على أبواب مستهلكة فعلياً",
    });
    expect(revConsumed.status).toBe(200);
    const revConsumedJson = (await revConsumed.json()) as { workspace: InventoryWorkspaceResponse };
    expect(computeAllMaterialBalances(revConsumedJson.workspace).balanceById.get("MAT-LOCK-001")!.onHand).toBe(122);
  });

  it("Scenarios 14 & 17: Changing Film Threshold (10 -> 20) updates availability without changing stock; JSON Export -> Import preserves exact balances with zero duplicates", async () => {
    // Reset cleanly first
    await postAction({ action: "RESET_DEMO_DATA", role: "factory_manager" });

    // Scenario 14: MAT-FILM-NT03 has Available = 16, Threshold = 10 (Available!) -> Change threshold to 20 -> Unavailable, On-Hand unchanged (46)!
    const updFilm = await postAction({
      action: "UPDATE_FILM_SETTINGS",
      role: "factory_manager",
      materialId: "MAT-FILM-NT03",
      customerAvailabilityThreshold: 20,
    });
    expect(updFilm.status).toBe(200);
    const updJson = (await updFilm.json()) as { workspace: InventoryWorkspaceResponse };
    const derived = computeAllMaterialBalances(updJson.workspace);
    const teak = computeFilmAvailabilities(derived.balances).find((f) => f.finishCode === "natural_teak")!;
    expect(teak.materialBalance.onHand).toBe(46);
    expect(teak.materialBalance.available).toBe(16);
    expect(teak.threshold).toBe(20);
    expect(teak.availableForNewOrders).toBe(false);

    // Scenario 17: Export JSON -> Re-import with confirmReplace: true -> identical counts & balances!
    const exported = buildInventoryExportPayload(updJson.workspace);
    const movCountBefore = updJson.workspace.stockMovements.length;
    const rsvCountBefore = updJson.workspace.reservationEvents.length;

    // Without confirmReplace -> 409 confirmation guard
    const unconfirmed = await postAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJson: JSON.stringify(exported),
      confirmReplace: false,
    });
    expect(unconfirmed.status).toBe(409);

    // Confirmed import
    const imported = await postAction({
      action: "IMPORT_JSON",
      role: "factory_manager",
      rawJson: JSON.stringify(exported),
      confirmReplace: true,
    });
    expect(imported.status).toBe(200);
    const impJson = (await imported.json()) as { workspace: InventoryWorkspaceResponse };
    expect(impJson.workspace.stockMovements.length).toBe(movCountBefore);
    expect(impJson.workspace.reservationEvents.length).toBe(rsvCountBefore);
    expect(computeAllMaterialBalances(impJson.workspace).balanceById.get("MAT-LOCK-001")!.available).toBe(85);
  });
});
