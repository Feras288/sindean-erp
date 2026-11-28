import { describe, expect, it } from "vitest";
import { PRODUCTION_STATIONS_5 } from "@/domain/work-orders/constants";
import {
  assessMaterialReadiness,
  checkClosureEligibility,
  checkProductionCompletion,
  computeStationCapacity,
  computeUnitReadiness,
  computeWorkOrdersKpis,
  evaluateReleaseGate,
  isUnitReadyAfterQc,
  validateWorkOrderJsonImport,
} from "@/domain/work-orders/engine";
import {
  WO_SCHEMA_VERSION,
  type WarehouseStockDto,
  type WorkOrderCatalogOrderDto,
  type WorkOrderDto,
  type WorkOrderUnitDto,
} from "@/domain/work-orders/types";

function makeUnit(overrides: Partial<WorkOrderUnitDto> & { doorCode: string }): WorkOrderUnitDto {
  return {
    id: `u-${overrides.doorCode}`,
    workOrderId: "wo-1",
    batchCode: "WO-B1",
    modelCode: "FLAT",
    colorNameAr: "بلوط فاتح",
    colorCode: "light_oak",
    widthMm: 900,
    heightMm: 2100,
    wallThicknessMm: 150,
    swingAr: "يمين دفع",
    lockAr: "قفل قياسي",
    frameAr: "مع حلق وبراويز",
    approvedSpecRevision: "R01",
    bomSnapshotId: `BOM-${overrides.doorCode}`,
    routingSnapshotId: "RT-WPC-5ST-QC",
    releaseStatus: "NOT_RELEASED",
    currentStation: "QUEUE",
    productionState: "NOT_STARTED",
    qualityState: "PENDING",
    isHeld: false,
    holdReason: null,
    isRework: false,
    reworkReason: null,
    pendingRevisionImpact: null,
    readyAt: null,
    lastEventAt: "2026-11-20T08:00:00Z",
    ...overrides,
  };
}

function makeBaseWo(overrides: Partial<WorkOrderDto> = {}): WorkOrderDto {
  return {
    id: "wo-1",
    workOrderNumber: "WO-2026-0051-01",
    commercialOrderCode: "ORD-2026-0051",
    customerName: "شركة أركان الغربية",
    projectName: "أبراج الشاطئ",
    status: "PLANNED",
    priority: "urgent",
    holdStatus: "NONE",
    holdReasonSummary: null,
    plannedStartAt: "2026-11-21T08:00:00Z",
    plannedCompletionAt: "2026-11-27T17:00:00Z",
    releasedAt: null,
    productionCompletedAt: null,
    closedAt: null,
    createdBy: "م. راشد القحطاني",
    productionManagerName: "م. راشد القحطاني",
    revisionNumber: 1,
    hasBomSnapshot: true,
    routingValid: true,
    notes: null,
    createdAt: "2026-11-20T08:00:00Z",
    updatedAt: "2026-11-20T08:00:00Z",
    batches: [],
    units: [],
    materialRequirements: [],
    issueOrders: [],
    holds: [],
    operations: [],
    events: [],
    ...overrides,
  };
}

describe("SINDEAN Work Orders Engine — Manufacturing Domain Invariants (Prompt 24)", () => {
  it("enforces Packaging ≠ Ready before Quality Check & computes 7/12 = 58.3% on ORD-2026-0042", () => {
    const units: WorkOrderUnitDto[] = Array.from({ length: 12 }, (_, idx) => {
      const code = `DR-000${481 + idx}`;
      if (idx < 7) {
        return makeUnit({
          doorCode: code,
          releaseStatus: "RELEASED",
          currentStation: "FINISHED",
          productionState: "COMPLETED",
          qualityState: "PASSED",
        });
      }
      if (idx === 10) {
        // Packaging done, waiting for Quality Check -> MUST NOT count as Ready!
        return makeUnit({
          doorCode: code,
          releaseStatus: "RELEASED",
          currentStation: "QUALITY_CHECK",
          productionState: "IN_PROGRESS",
          qualityState: "PENDING",
        });
      }
      if (idx === 11) {
        // Rework unit DR-000492 -> MUST NOT count as Ready!
        return makeUnit({
          doorCode: code,
          releaseStatus: "RELEASED",
          currentStation: "CLADDING",
          productionState: "IN_PROGRESS",
          qualityState: "REWORK_REQUIRED",
          isRework: true,
        });
      }
      return makeUnit({
        doorCode: code,
        releaseStatus: "RELEASED",
        currentStation: "AUTO_LINE",
        productionState: "IN_PROGRESS",
      });
    });

    const wo42 = makeBaseWo({
      workOrderNumber: "WO-2026-0042-01",
      commercialOrderCode: "ORD-2026-0042",
      status: "IN_PROGRESS",
      units,
    });

    expect(isUnitReadyAfterQc(units[10]!)).toBe(false);
    expect(isUnitReadyAfterQc(units[11]!)).toBe(false);
    const readiness = computeUnitReadiness(wo42);
    expect(readiness.total).toBe(12);
    expect(readiness.readyCount).toBe(7);
    expect(readiness.reworkCount).toBe(1);
    expect(readiness.readinessPct).toBe(58.3);
  });

  it("computes exact 18-piece architrave shortage on ORD-2026-0051 ignoring 25 incoming pieces & allows qualified 10-door partial batch release", () => {
    const stock: WarehouseStockDto[] = [
      {
        id: "st-arch",
        materialCode: "MAT-ARCH-WPC",
        nameAr: "براويز WPC",
        category: "الحلوق والبراويز",
        unitAr: "قطعة",
        onHandQty: 190,
        reservedQty: 100,
        availableQty: 90, // Strictly 190 - 100 = 90; incoming 25 IGNORED!
        incomingQty: 25,
        incomingEta: "متوقع غداً",
        wastePct: 8,
      },
    ];

    const units20 = Array.from({ length: 20 }, (_, i) =>
      makeUnit({
        doorCode: `DR-000${501 + i}`,
        batchCode: i < 10 ? "WO-2026-0051-01-B1" : "WO-2026-0051-01-B2",
      })
    );

    const wo51 = makeBaseWo({
      units: units20,
      materialRequirements: [
        {
          id: "req-arch",
          workOrderId: "wo-1",
          batchCode: null,
          materialCode: "MAT-ARCH-WPC",
          materialNameAr: "براويز WPC",
          unitAr: "قطعة",
          requiredQty: 108, // 20 * 5 * 1.08
          wastePolicyAr: "شامل هالك 8%",
          reservedQty: 0,
          issuedQty: 0,
          returnedQty: 0,
        },
      ],
    });

    const fullMat = assessMaterialReadiness(wo51, stock);
    expect(fullMat.overallStatus).toBe("PARTIAL");
    expect(fullMat.totalShortageItems).toBe(1);
    expect(fullMat.rows[0]!.shortageQty).toBe(18);
    expect(fullMat.rows[0]!.incomingQty).toBe(25);
    expect(fullMat.maxCoverableDoors).toBe(16);

    // Full 20-door Release Gate MUST BLOCK on MATERIALS_ELIGIBLE!
    const fullGate = evaluateReleaseGate({
      workOrder: wo51,
      catalogOrder: undefined,
      allWorkOrders: [wo51],
      warehouseStock: stock,
      role: "production_manager",
    });
    expect(fullGate.canRelease).toBe(false);
    expect(
      fullGate.checks.find((c) => c.code === "MATERIALS_ELIGIBLE")?.status
    ).toBe("BLOCKING");

    // Batch 1 (10 doors -> needs 54 <= 90) MUST PASS ALL 10 CHECKS!
    const batch1Gate = evaluateReleaseGate({
      workOrder: wo51,
      catalogOrder: undefined,
      allWorkOrders: [wo51],
      warehouseStock: stock,
      role: "production_manager",
      batchCode: "WO-2026-0051-01-B1",
      targetDoorCodes: units20.slice(0, 10).map((u) => u.doorCode),
    });
    expect(batch1Gate.canRelease).toBe(true);
    expect(batch1Gate.blockingCount).toBe(0);
    expect(batch1Gate.checks).toHaveLength(10);
  });

  it("blocks Release Gate on unapproved order, duplicate door, unresolved revision, missing BOM, and unauthorized role", () => {
    const unapprovedOrder: WorkOrderCatalogOrderDto = {
      id: "co-46",
      orderCode: "ORD-2026-0046",
      customerName: "دار العمران",
      projectName: "الرياض",
      distributorName: null,
      salesRepName: "خالد",
      city: "الرياض",
      approvalStatus: "AWAITING_APPROVAL",
      approvedAt: null,
      approvedBy: null,
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doors: [],
    };

    const existingActiveWo = makeBaseWo({
      id: "wo-existing",
      workOrderNumber: "WO-2026-0001-01",
      status: "IN_PROGRESS",
      units: [makeUnit({ doorCode: "DR-DUP-01" })],
    });

    const candidateWo = makeBaseWo({
      id: "wo-bad",
      commercialOrderCode: "ORD-2026-0046",
      hasBomSnapshot: false,
      plannedStartAt: "2026-11-28T08:00:00Z",
      plannedCompletionAt: "2026-11-25T08:00:00Z", // invalid date order
      units: [
        makeUnit({
          doorCode: "DR-DUP-01",
          pendingRevisionImpact: "R02 معلقة",
        }),
      ],
    });

    const gate = evaluateReleaseGate({
      workOrder: candidateWo,
      catalogOrder: unapprovedOrder,
      allWorkOrders: [existingActiveWo, candidateWo],
      warehouseStock: [],
      role: "coordinator", // NOT authorized to release!
    });

    expect(gate.canRelease).toBe(false);
    const byCode = Object.fromEntries(gate.checks.map((c) => [c.code, c.status]));
    expect(byCode.ORDER_APPROVED).toBe("BLOCKING");
    expect(byCode.UNITS_UNIQUE).toBe("BLOCKING");
    expect(byCode.REVISIONS_RESOLVED).toBe("BLOCKING");
    expect(byCode.BOM_SNAPSHOT).toBe("BLOCKING");
    expect(byCode.RELEASE_SCOPE_CLEAR).toBe("BLOCKING");
    expect(byCode.ROLE_AUTHORITY).toBe("BLOCKING");
  });

  it("allows PRODUCTION_COMPLETE and CLOSED on ORD-2026-0058 independent of unpaid financial balance", () => {
    const readyUnits = Array.from({ length: 6 }, (_, i) =>
      makeUnit({
        doorCode: `DR-000${551 + i}`,
        releaseStatus: "RELEASED",
        currentStation: "FINISHED",
        productionState: "COMPLETED",
        qualityState: "PASSED",
      })
    );
    const wo58 = makeBaseWo({
      workOrderNumber: "WO-2026-0058-01",
      commercialOrderCode: "ORD-2026-0058",
      status: "PRODUCTION_COMPLETE",
      units: readyUnits,
    });

    expect(checkProductionCompletion(wo58).eligible).toBe(true);
    expect(checkClosureEligibility(wo58, "production_manager").eligible).toBe(true);
    expect(checkClosureEligibility(wo58, "coordinator").eligible).toBe(false);
  });

  it("estimates 144 theoretical cutting minutes for 12 doors & excludes CLOSED orders from KPIs", () => {
    const cuttingRef = PRODUCTION_STATIONS_5.find((s) => s.code === "CUTTING")!;
    expect(cuttingRef.minutesPerDoorRef * 12).toBe(144);

    const woActive = makeBaseWo({
      id: "wo-act",
      status: "IN_PROGRESS",
      units: Array.from({ length: 12 }, (_, i) =>
        makeUnit({
          doorCode: `DR-CUT-${i}`,
          releaseStatus: "RELEASED",
          currentStation: "CUTTING",
          productionState: "IN_PROGRESS",
        })
      ),
    });
    const woClosed = makeBaseWo({
      id: "wo-cls",
      workOrderNumber: "WO-CLOSED",
      status: "CLOSED",
      units: [
        makeUnit({
          doorCode: "DR-CLS-1",
          releaseStatus: "RELEASED",
          currentStation: "FINISHED",
          productionState: "COMPLETED",
          qualityState: "PASSED",
        }),
      ],
    });

    const capacity = computeStationCapacity([woActive, woClosed]);
    const cutMetric = capacity.find((c) => c.stationCode === "CUTTING")!;
    expect(cutMetric.theoreticalLoadMinutes).toBe(144);

    const kpis = computeWorkOrdersKpis([woActive, woClosed], []);
    expect(kpis.openWorkOrders).toBe(1);
    expect(kpis.doorsInManufacturing).toBe(12);
    expect(kpis.doorsReadyAfterQc).toBe(0);
  });

  it("validates JSON imports safely, skipping existing orders idempotently and rejecting bad schemas", () => {
    const existing = [
      makeBaseWo({
        workOrderNumber: "WO-2026-0042-01",
        status: "IN_PROGRESS",
        units: [makeUnit({ doorCode: "DR-000481" })],
      }),
    ];

    // Malformed JSON
    expect(validateWorkOrderJsonImport("{broken", existing).ok).toBe(false);

    // Wrong schema version
    expect(
      validateWorkOrderJsonImport(
        JSON.stringify({ schemaVersion: "9.9.9", workOrders: [] }),
        existing
      ).ok
    ).toBe(false);

    // Idempotent re-import of existing order
    const reimport = validateWorkOrderJsonImport(
      JSON.stringify({
        schemaVersion: WO_SCHEMA_VERSION,
        workOrders: existing,
      }),
      existing
    );
    expect(reimport.ok).toBe(true);
    expect(reimport.importableOrders).toHaveLength(0);
    expect(reimport.skippedDuplicates).toEqual(["WO-2026-0042-01"]);

    // Conflicting door in new order
    const conflict = validateWorkOrderJsonImport(
      JSON.stringify({
        schemaVersion: WO_SCHEMA_VERSION,
        workOrders: [
          makeBaseWo({
            workOrderNumber: "WO-NEW-CONFLICT",
            status: "PLANNED",
            units: [makeUnit({ doorCode: "DR-000481" })],
          }),
        ],
      }),
      existing
    );
    expect(conflict.ok).toBe(false);
    expect(conflict.errorsAr[0]).toContain("DR-000481");
  });
});
