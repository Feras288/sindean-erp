import { describe, expect, it } from "vitest";
import { buildSeededInventoryData } from "../prisma/seed-inventory";
import {
  buildMaterialsCsv,
  calculateBomRequirementWithWaste,
  computeAllMaterialBalances,
  computeFilmAvailabilities,
  computeInventoryAlerts,
  computeIssueOrders,
  deriveIssueOrderStatus,
  escapeCsvCellSafe,
  evaluateFilmOrderSufficiency,
  validateInventoryImportJson,
  validateQuantityForUnit,
} from "@/domain/inventory/engine";
import type {
  InventoryIssueOrderDto,
  InventoryIssueOrderItemDto,
  InventoryMaterialCatalogDto,
  InventoryReservationEventDto,
  InventoryStockMovementDto,
} from "@/domain/inventory/types";

function seededDtos() {
  const fixedNow = new Date("2026-11-24T12:00:00.000Z");
  const raw = buildSeededInventoryData(fixedNow);
  const materials: InventoryMaterialCatalogDto[] = raw.materials.map((m) => ({
    ...m,
    category: m.category as InventoryMaterialCatalogDto["category"],
    unitKind: m.unitKind as InventoryMaterialCatalogDto["unitKind"],
    visualPattern: (m.visualPattern as InventoryMaterialCatalogDto["visualPattern"]) ?? null,
    source: "SEEDED",
    createdAt: fixedNow.toISOString(),
    updatedAt: fixedNow.toISOString(),
  }));
  const stockMovements: InventoryStockMovementDto[] = raw.stockMovements.map((m) => ({
    ...m,
    movementType: m.movementType as InventoryStockMovementDto["movementType"],
    legacyInterpretation: null,
    source: "SEEDED",
    createdAt: m.createdAt.toISOString(),
  }));
  const reservationEvents: InventoryReservationEventDto[] = raw.reservationEvents.map((r) => ({
    ...r,
    eventType: r.eventType as InventoryReservationEventDto["eventType"],
    source: "SEEDED",
    createdAt: r.createdAt.toISOString(),
  }));
  const issueOrders: InventoryIssueOrderDto[] = raw.issueOrders.map((io) => ({
    ...io,
    cancelledAt: io.cancelledAt ? io.cancelledAt.toISOString() : null,
    items: io.itemsJson as unknown as InventoryIssueOrderItemDto[],
    source: "SEEDED",
    createdAt: io.createdAt.toISOString(),
    updatedAt: fixedNow.toISOString(),
  }));

  return { materials, stockMovements, reservationEvents, issueOrders };
}

describe("SINDEAN Screen 14 Inventory — Pure Domain Engine Unit Tests", () => {
  it("derives exact On-Hand, Reserved, Available, and Shortages strictly from ledger & reservation events (Scenarios 1, 2, 5)", () => {
    const data = seededDtos();
    const { balances, balanceById, reservationsByOrderMaterial } =
      computeAllMaterialBalances({
        materials: data.materials,
        stockMovements: data.stockMovements,
        reservationEvents: data.reservationEvents,
      });

    // Section 8 / Scenario 7 reference: MAT-LOCK-001 = 120 on-hand, 35 reserved, 85 available (NORMAL > 40)
    const lock = balanceById.get("MAT-LOCK-001")!;
    expect(lock.onHand).toBe(120);
    expect(lock.reserved).toBe(35);
    expect(lock.available).toBe(85);
    expect(lock.stockStatus).toBe("NORMAL");

    // Scenario 2 reference: MAT-WPC-001 = 65 on-hand, 40 reserved, 25 available <= 40 reorder -> LOW_STOCK
    const wpc = balanceById.get("MAT-WPC-001")!;
    expect(wpc.onHand).toBe(65);
    expect(wpc.reserved).toBe(40);
    expect(wpc.available).toBe(25);
    expect(wpc.stockStatus).toBe("LOW_STOCK");

    // Scenario 5 reference (ORD-2026-0051, 20 doors -> 108 required, 90 allocated, 18 shortage!)
    const arch = balanceById.get("MAT-ARCH-001")!;
    expect(arch.onHand).toBe(150);
    expect(arch.reserved).toBe(150);
    expect(arch.available).toBe(0);
    expect(arch.openShortageQty).toBe(18);
    expect(arch.stockStatus).toBe("ZERO_AVAILABLE");

    // Scenario 3 reference: MAT-FRAME-001 = 100 on-hand, 20 reserved, 80 available
    const frame = balanceById.get("MAT-FRAME-001")!;
    expect(frame.onHand).toBe(100);
    expect(frame.reserved).toBe(20);
    expect(frame.available).toBe(80);

    // Issue orders derived statuses
    const computedIssues = computeIssueOrders({
      issueOrders: data.issueOrders,
      balanceById,
      reservationsByOrderMaterial,
    });
    const iss51 = computedIssues.find((i) => i.order.issueOrderId === "ISS-2026-0051-01")!;
    const iss54 = computedIssues.find((i) => i.order.issueOrderId === "ISS-2026-0054-01")!;
    const iss42 = computedIssues.find((i) => i.order.issueOrderId === "ISS-2026-0042-01")!;
    const iss39 = computedIssues.find((i) => i.order.issueOrderId === "ISS-2026-0039-01")!;

    expect(iss51.derivedStatus).toBe("NEEDS_MATERIALS");
    expect(iss54.derivedStatus).toBe("AWAITING_EXECUTION");
    expect(iss42.derivedStatus).toBe("PARTIALLY_ISSUED");
    expect(iss39.derivedStatus).toBe("FULLY_ISSUED");

    // Dynamic alerts include ORDER_SHORTAGE for MAT-ARCH-001, FILM_UNAVAILABLE for MAT-FILM-DW05, BELOW_REORDER for MAT-WPC-001
    const films = computeFilmAvailabilities(balances);
    const alerts = computeInventoryAlerts({ balances, films, computedIssueOrders: computedIssues });
    expect(alerts.some((a) => a.kind === "ORDER_SHORTAGE" && a.materialId === "MAT-ARCH-001")).toBe(true);
    expect(alerts.some((a) => a.kind === "FILM_UNAVAILABLE" && a.materialId === "MAT-FILM-DW05")).toBe(true);
    expect(alerts.some((a) => a.kind === "BELOW_REORDER" && a.materialId === "MAT-WPC-001")).toBe(true);
  });

  it("enforces unit quantity validation (rejects 2.5 pieces, <= 0, allows decimals for meters) & waste BOM calculation", () => {
    expect(
      validateQuantityForUnit({ quantity: 2.5, unit: "قطعة", unitKind: "PIECE" }).ok
    ).toBe(false);
    expect(
      validateQuantityForUnit({ quantity: 0, unit: "قطعة", unitKind: "PIECE" }).ok
    ).toBe(false);
    expect(
      validateQuantityForUnit({ quantity: -5, unit: "متر", unitKind: "CONTINUOUS" }).ok
    ).toBe(false);
    expect(
      validateQuantityForUnit({ quantity: 12.75, unit: "متر", unitKind: "CONTINUOUS" })
    ).toEqual({ ok: true, normalized: 12.75 });

    // Section 10 & 31 BOM waste: 100 pcs + 8% = 108 pcs; 120m + 5% = 126m
    expect(
      calculateBomRequirementWithWaste({ baseQuantity: 100, wasteRate: 0.08, unitKind: "PIECE" })
    ).toEqual({ baseQuantity: 100, wasteQuantity: 8, totalRequired: 108 });
    expect(
      calculateBomRequirementWithWaste({ baseQuantity: 120, wasteRate: 0.05, unitKind: "CONTINUOUS" })
    ).toEqual({ baseQuantity: 120, wasteQuantity: 6, totalRequired: 126 });
  });

  it("NEVER silently clamps negative available to zero — flags DATA_INCONSISTENCY visibly", () => {
    const data = seededDtos();
    const extraRsv: InventoryReservationEventDto = {
      eventId: "RSV-OVER-1",
      idempotencyKey: null,
      reservationId: "RSV-OVER",
      materialId: "MAT-LOCK-001",
      orderId: "ORD-2026-9999",
      eventType: "APPROVAL_RESERVATION",
      signedReservationDelta: 100, // pushes reserved 35 -> 135 > 120 onHand => -15 available!
      shortageDelta: 0,
      quantity: 100,
      unit: "قطعة",
      relatedApprovalId: null,
      relatedRevisionId: null,
      relatedIssueOrderId: null,
      relatedMovementId: null,
      reasonAr: "حجز متعارض مستورد",
      actorId: "IMPORT",
      actorName: "استيراد",
      actorRole: "استيراد",
      source: "IMPORTED_JSON",
      createdAt: new Date().toISOString(),
    };

    const { balanceById } = computeAllMaterialBalances({
      materials: data.materials,
      stockMovements: data.stockMovements,
      reservationEvents: [...data.reservationEvents, extraRsv],
    });
    const lock = balanceById.get("MAT-LOCK-001")!;
    expect(lock.available).toBe(-15);
    expect(lock.hasDataInconsistency).toBe(true);
    expect(lock.stockStatus).toBe("DATA_INCONSISTENCY");
  });

  it("evaluates Decorative Film availability independently from Reorder Point AND preserves GLASS-S + dark_walnut incompatibility even with huge stock (Sections 14 & 15)", () => {
    const data = seededDtos();
    const { balances } = computeAllMaterialBalances({
      materials: data.materials,
      stockMovements: data.stockMovements,
      reservationEvents: data.reservationEvents,
    });
    const films = computeFilmAvailabilities(balances);

    // Light Oak: 120 on-hand - 45 reserved = 75 available >= 20 threshold -> Available
    const oak = films.find((f) => f.finishCode === "light_oak")!;
    expect(oak.availableForNewOrders).toBe(true);
    expect(oak.materialBalance.available).toBe(75);
    // Large order (30 doors * 4.5 * 1.06 = 143.1 m² > 75 m²) -> insufficient even though visible!
    const oak30 = evaluateFilmOrderSufficiency({ film: oak, doorCount: 30, modelCode: "FLAT" });
    expect(oak30.isModelCompatible).toBe(true);
    expect(oak30.isStockSufficient).toBe(false);
    expect(oak30.canProceed).toBe(false);

    // Dark Walnut: 30 on-hand - 24 reserved = 6 available < 15 threshold -> Unavailable
    const walnut = films.find((f) => f.finishCode === "dark_walnut")!;
    expect(walnut.availableForNewOrders).toBe(false);

    // Even if we add +200 m² to Dark Walnut so stock is abundant, GLASS-S MUST STILL BE BLOCKED!
    const boostedWalnut = {
      ...walnut,
      availableForNewOrders: true,
      blockingReasonAr: null,
      materialBalance: { ...walnut.materialBalance, available: 206 },
    };
    const glassCheck = evaluateFilmOrderSufficiency({
      film: boostedWalnut,
      doorCount: 2,
      modelCode: "GLASS-S",
    });
    expect(glassCheck.isModelCompatible).toBe(false);
    expect(glassCheck.canProceed).toBe(false);

    // Natural Teak: available 16 < reorderPoint 25 (LOW_STOCK), YET 16 >= customerThreshold 10 -> Available for new orders!
    const teak = films.find((f) => f.finishCode === "natural_teak")!;
    expect(teak.materialBalance.stockStatus).toBe("LOW_STOCK");
    expect(teak.availableForNewOrders).toBe(true);
  });

  it("handles historical «خصم اعتماد» without double deduction on import & protects CSV against formula injection", () => {
    const legacyJson = JSON.stringify({
      schemaVersion: "1.0.0",
      materials: [
        {
          materialId: "MAT-T1",
          code: "MAT-T1",
          nameAr: "=SUM(A1:A2) قفل اختبار",
          category: "LOCKS",
          unit: "قطعة",
          openingBalance: 50,
          reorderPoint: 10,
          targetStockLevel: 80,
          wasteRate: 0,
        },
      ],
      stockMovements: [
        {
          movementId: "MOV-OLD-1",
          materialId: "MAT-T1",
          movementType: "خصم اعتماد",
          quantity: 12,
          unit: "قطعة",
          reasonAr: "قيد قديم غير محدد النوع",
        },
      ],
      reservationEvents: [],
      materialIssueOrders: [],
    });

    const res = validateInventoryImportJson(legacyJson);
    expect(res.ok).toBe(true);
    expect(res.summary.legacyApprovalMovementsCount).toBe(1);
    expect(res.conflicts.some((c) => c.kind === "AMBIGUOUS_LEGACY_MOVEMENT")).toBe(true);

    // Derived physical balance MUST remain 50 (NOT 38) because ambiguous legacy «خصم اعتماد» never auto-deducts!
    const { balanceById } = computeAllMaterialBalances({
      materials: res.normalizedPayload!.materials,
      stockMovements: res.normalizedPayload!.stockMovements,
      reservationEvents: [],
    });
    const mat = balanceById.get("MAT-T1")!;
    expect(mat.onHand).toBe(50);
    expect(mat.hasAmbiguousLegacyMovements).toBe(true);

    // Formula injection protection in CSV
    expect(escapeCsvCellSafe("=SUM(A1:A2)")).toBe(`"'=SUM(A1:A2)"`);
    const csv = buildMaterialsCsv([mat]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=SUM(A1:A2) قفل اختبار"`);

    // Issue status derivation check
    expect(
      deriveIssueOrderStatus({
        issueOrderId: "ISS-X",
        orderId: "ORD-X",
        customerName: "عميل",
        specVersion: "SPEC-V1",
        responsibleAr: "فهد",
        notesAr: null,
        isCancelled: true,
        cancelReasonAr: "ملغى",
        cancelledAt: new Date().toISOString(),
        items: [],
        relatedMovementIds: [],
        source: "LIVE",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    ).toBe("CANCELLED");
  });
});
