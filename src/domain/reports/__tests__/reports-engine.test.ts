import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCAL_FILTERS,
  INSUFFICIENT_ACTUAL_WASTE_DATA_AR,
  REPORTS_ROLES,
} from "../config";
import {
  calculatePeriodComparison,
  computeAnalyticsBundle,
  getPreviousPeriod,
  resolveDateWindow,
  validateAnalyticsImportJson,
} from "../engine";
import {
  REPORTS_SCHEMA_VERSION,
  type AnalyticsOrderDto,
  type ReportsWorkspaceResponse,
} from "../types";

const NOW_ISO = "2026-11-25T09:00:00.000Z"; // Riyadh: 2026-11-25 12:00

function buildFixtureWorkspace(): ReportsWorkspaceResponse {
  const daysAgo = (d: number) =>
    new Date(Date.parse(NOW_ISO) - d * 86_400_000).toISOString();

  const orders: AnalyticsOrderDto[] = [
    // Canonical ORD-2026-0042 (incomplete 7/12, R01/R02 approved + R03 pending!)
    {
      orderId: "ORD-2026-0042",
      customerId: "CUST-RAYYAN",
      customerName: "مؤسسة الريان للمقاولات",
      distributorId: "DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepresentativeId: "REP-KHALID",
      salesRepresentativeName: "خالد العتيبي",
      city: "جدة",
      status: "IN_PRODUCTION",
      specVersion: "SPEC-V2 / R02",
      createdAt: daysAgo(5),
      submittedAt: daysAgo(5),
      approvedAt: daysAgo(4),
      readyAt: null, // MUST be excluded from completed cycle time!
      deliveredAt: null,
      baseApprovedTotalMinor: 2400000,
      approvedRevisionDeltaMinor: 202450,
      approvedTotalMinor: 2602450,
      vatRateBps: 1500,
      confirmedPaidMinor: 1000000,
      pendingPaidMinor: 500000,
      doorCount: 2,
      hasRework: true,
      hasMaterialShortageNote: false,
      revisions: [
        {
          revisionId: "REV-42-1",
          orderId: "ORD-2026-0042",
          revisionCode: "R01",
          approvedAt: daysAgo(3),
          commercialDeltaMinor: 115000,
          affectedDoorIds: ["DR-000485"],
          summaryAr: "تعديل معتمد",
          status: "APPROVED",
        },
        {
          revisionId: "REV-42-2",
          orderId: "ORD-2026-0042",
          revisionCode: "R02",
          approvedAt: daysAgo(2),
          commercialDeltaMinor: 87450,
          affectedDoorIds: ["DR-000485"],
          summaryAr: "تعديل لون معتمد",
          status: "APPROVED",
        },
        {
          revisionId: "REV-42-3-P",
          orderId: "ORD-2026-0042",
          revisionCode: "R03",
          approvedAt: daysAgo(1),
          commercialDeltaMinor: 500000,
          affectedDoorIds: ["DR-000492"],
          summaryAr: "مراجعة معلقة لا تدخل",
          status: "PENDING",
        },
      ],
      doors: [
        {
          doorId: "DR-000485",
          orderId: "ORD-2026-0042",
          modelId: "FLAT",
          finishId: "light_oak",
          createdModelId: "FLAT",
          createdFinishId: "snow_white",
          manufacturedModelId: "FLAT",
          manufacturedFinishId: "light_oak",
          approvedSpecificationVersion: "SPEC-V2",
          currentProductionLocation: "جاهز بعد الجودة",
          qualityStatus: "PASSED",
          readyAt: daysAgo(1),
        },
        {
          doorId: "DR-000492",
          orderId: "ORD-2026-0042",
          modelId: "GLASS-S",
          finishId: "snow_white",
          createdModelId: "GLASS-S",
          createdFinishId: "snow_white",
          manufacturedModelId: null,
          manufacturedFinishId: null,
          approvedSpecificationVersion: "SPEC-V2",
          currentProductionLocation: "إعادة عمل — التلبيس",
          qualityStatus: "FAILED_REWORK",
          readyAt: null,
        },
      ],
      source: "SEEDED",
    },
    // ORD-2026-0058: Fully Ready (approved 6d ago -> ready 2d ago = 4.0 days), unpaid & undelivered!
    {
      orderId: "ORD-2026-0058",
      customerId: "CUST-WAHA",
      customerName: "مشاريع الواحة العقارية",
      distributorId: "DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepresentativeId: "REP-KHALID",
      salesRepresentativeName: "خالد العتيبي",
      city: "جدة",
      status: "READY",
      specVersion: "SPEC-V1",
      createdAt: daysAgo(7),
      submittedAt: daysAgo(7),
      approvedAt: daysAgo(6),
      readyAt: daysAgo(2),
      deliveredAt: null,
      baseApprovedTotalMinor: 1150000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 1150000,
      vatRateBps: 1500,
      confirmedPaidMinor: 850000,
      pendingPaidMinor: 0,
      doorCount: 20, // 20 FLAT doors in ONE order (Scenario 19!)
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: Array.from({ length: 20 }, (_, i) => ({
        doorId: `DR-58-${i + 1}`,
        orderId: "ORD-2026-0058",
        modelId: "FLAT" as const,
        finishId: "light_oak" as const,
        createdModelId: "FLAT" as const,
        createdFinishId: "light_oak" as const,
        manufacturedModelId: "FLAT" as const,
        manufacturedFinishId: "light_oak" as const,
        approvedSpecificationVersion: "SPEC-V1",
        currentProductionLocation: "جاهز",
        qualityStatus: "PASSED" as const,
        readyAt: daysAgo(2),
      })),
      source: "SEEDED",
    },
    // Delivered order where deliveredAt is 3 days AFTER readyAt + Unassigned party (Scenario 6 & 15)
    {
      orderId: "ORD-2026-0067",
      customerId: "CUST-RAWABI",
      customerName: "مجموعة الروابي للإنشاءات",
      distributorId: null,
      distributorName: null,
      salesRepresentativeId: null,
      salesRepresentativeName: null,
      city: "الرياض",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAt: daysAgo(12),
      submittedAt: daysAgo(12),
      approvedAt: daysAgo(10),
      readyAt: daysAgo(4), // 6.0 days cycle time (NOT 9.0 days to deliveredAt!)
      deliveredAt: daysAgo(1),
      baseApprovedTotalMinor: 575000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 575000,
      vatRateBps: 1500,
      confirmedPaidMinor: 575000,
      pendingPaidMinor: 0,
      doorCount: 1,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: [
        {
          doorId: "DR-67-1",
          orderId: "ORD-2026-0067",
          modelId: "GLASS-S",
          finishId: "snow_white",
          createdModelId: "GLASS-S",
          createdFinishId: "snow_white",
          manufacturedModelId: "GLASS-S",
          manufacturedFinishId: "snow_white",
          approvedSpecificationVersion: "SPEC-V1",
          currentProductionLocation: "مسلّم",
          qualityStatus: "PASSED",
          readyAt: daysAgo(4),
        },
      ],
      source: "SEEDED",
    },
    // Second small GLASS-S order (still 2 GLASS-S orders vs 1 FLAT order of 20 doors!)
    {
      orderId: "ORD-2026-0068",
      customerId: "CUST-NASEEM",
      customerName: "مجمع النسيم السكني",
      distributorId: "DIST-SHARQ",
      distributorName: "موزع الشرقية للأبواب",
      salesRepresentativeId: "REP-FAISAL",
      salesRepresentativeName: "فيصل القحطاني",
      city: "الدمام",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAt: daysAgo(11),
      submittedAt: daysAgo(11),
      approvedAt: daysAgo(9),
      readyAt: daysAgo(7), // 2.0 days cycle time
      deliveredAt: daysAgo(6),
      baseApprovedTotalMinor: 460000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 460000,
      vatRateBps: 1500,
      confirmedPaidMinor: 460000,
      pendingPaidMinor: 0,
      doorCount: 1,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: [
        {
          doorId: "DR-68-1",
          orderId: "ORD-2026-0068",
          modelId: "GLASS-S",
          finishId: "charcoal_gray",
          createdModelId: "GLASS-S",
          createdFinishId: "charcoal_gray",
          manufacturedModelId: "GLASS-S",
          manufacturedFinishId: "charcoal_gray",
          approvedSpecificationVersion: "SPEC-V1",
          currentProductionLocation: "مسلّم",
          qualityStatus: "PASSED",
          readyAt: daysAgo(7),
        },
      ],
      source: "SEEDED",
    },
    // Previous-30d order (38d ago -> ready 35d ago = 3.0 days cycle time)
    {
      orderId: "ORD-2026-0028",
      customerId: "CUST-RAYYAN",
      customerName: "مؤسسة الريان للمقاولات",
      distributorId: "DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepresentativeId: "REP-KHALID",
      salesRepresentativeName: "خالد العتيبي",
      city: "جدة",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAt: daysAgo(40),
      submittedAt: daysAgo(40),
      approvedAt: daysAgo(38),
      readyAt: daysAgo(35), // 3.0 days cycle time
      deliveredAt: daysAgo(34),
      baseApprovedTotalMinor: 1150000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 1150000,
      vatRateBps: 1500,
      confirmedPaidMinor: 1150000,
      pendingPaidMinor: 0,
      doorCount: 5,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: [],
      source: "SEEDED",
    },
  ];

  return {
    schemaVersion: REPORTS_SCHEMA_VERSION,
    generatedAt: NOW_ISO,
    timezone: "Asia/Riyadh",
    role: "factory_manager",
    permissions: REPORTS_ROLES.factory_manager,
    accessDenied: false,
    accessDeniedMessageAr: null,
    liveSyncMeta: {
      reconciledOrdersCount: 1,
      canonicalOrder42ReadyDoors: 7,
      canonicalOrder42TotalDoors: 12,
      lastRecalculatedAt: NOW_ISO,
    },
    parties: [],
    orders,
    operations: [
      // CUTTING op 1: active 15m, paused 20m (MUST NOT enter active!), expected 12m -> +25%
      {
        operationId: "OP-CUT-1",
        doorId: "DR-000485",
        orderId: "ORD-2026-0042",
        stationId: "CUTTING",
        operatorName: "أ. سالم",
        startedAt: daysAgo(3),
        completedAt: daysAgo(3),
        activeDurationMs: 15 * 60_000,
        pausedDurationMs: 20 * 60_000,
        queueDurationMs: 10 * 60_000,
        expectedDurationMs: 12 * 60_000,
        isRework: false,
        status: "COMPLETED",
        source: "SEEDED",
      },
      // CUTTING op 2: rework op 18m vs expected 12m
      {
        operationId: "OP-CUT-2-RW",
        doorId: "DR-000492",
        orderId: "ORD-2026-0042",
        stationId: "CUTTING",
        operatorName: "أ. سالم",
        startedAt: daysAgo(2),
        completedAt: daysAgo(2),
        activeDurationMs: 18 * 60_000,
        pausedDurationMs: 5 * 60_000,
        queueDurationMs: 12 * 60_000,
        expectedDurationMs: 12 * 60_000,
        isRework: true,
        status: "COMPLETED",
        source: "SEEDED",
      },
      // Active non-completed op (MUST be excluded from completed averages!)
      {
        operationId: "OP-CUT-3-ACT",
        doorId: "DR-000491",
        orderId: "ORD-2026-0042",
        stationId: "CUTTING",
        operatorName: "أ. سالم",
        startedAt: daysAgo(0),
        completedAt: null,
        activeDurationMs: 40 * 60_000,
        pausedDurationMs: 0,
        queueDurationMs: 0,
        expectedDurationMs: 12 * 60_000,
        isRework: false,
        status: "ACTIVE",
        source: "SEEDED",
      },
    ],
    inspections: [
      // Door DR-602 rejected TWICE (2 rejections, 1 unique affected door!) with responsible != reworkStart
      {
        inspectionId: "QC-1",
        doorId: "DR-602",
        orderId: "ORD-2026-0058",
        modelId: "FLAT",
        finishId: "light_oak",
        attemptNumber: 1,
        inspectedAt: daysAgo(4),
        result: "FAILED",
        rejectionReasonIds: ["DIM_MISMATCH"],
        responsibleStationId: "CUTTING",
        reworkStartStationId: "CLADDING",
        passedAfterRework: false,
        inspectorName: "م. ناصر",
        notesAr: null,
        source: "SEEDED",
      },
      {
        inspectionId: "QC-2",
        doorId: "DR-602",
        orderId: "ORD-2026-0058",
        modelId: "FLAT",
        finishId: "light_oak",
        attemptNumber: 2,
        inspectedAt: daysAgo(3),
        result: "FAILED",
        rejectionReasonIds: ["WRONG_OPENING"],
        responsibleStationId: "AUTO_LINE",
        reworkStartStationId: "CUTTING",
        passedAfterRework: false,
        inspectorName: "م. ناصر",
        notesAr: null,
        source: "SEEDED",
      },
      {
        inspectionId: "QC-3",
        doorId: "DR-603",
        orderId: "ORD-2026-0058",
        modelId: "FLAT",
        finishId: "light_oak",
        attemptNumber: 1,
        inspectedAt: daysAgo(2),
        result: "FAILED",
        rejectionReasonIds: ["DIM_MISMATCH"],
        responsibleStationId: "CUTTING",
        reworkStartStationId: "CLADDING",
        passedAfterRework: false,
        inspectorName: "م. ناصر",
        notesAr: null,
        source: "SEEDED",
      },
      {
        inspectionId: "QC-4",
        doorId: "DR-604",
        orderId: "ORD-2026-0058",
        modelId: "FLAT",
        finishId: "light_oak",
        attemptNumber: 1,
        inspectedAt: daysAgo(1),
        result: "PASSED",
        rejectionReasonIds: [],
        responsibleStationId: null,
        reworkStartStationId: null,
        passedAfterRework: false,
        inspectorName: "م. ناصر",
        notesAr: null,
        source: "SEEDED",
      },
    ],
    materialMovements: [
      {
        movementId: "MV-1",
        materialId: "MAT-ARCH-001",
        materialCode: "MAT-ARCH-001",
        materialNameAr: "براويز WPC",
        category: "ARCHITRAVES",
        movementType: "PRODUCTION_ISSUE",
        quantity: 100,
        unit: "قطعة",
        orderId: "ORD-2026-0058",
        reasonAr: "صرف",
        occurredAt: daysAgo(4),
        source: "SEEDED",
      },
      {
        movementId: "MV-2",
        materialId: "MAT-ARCH-001",
        materialCode: "MAT-ARCH-001",
        materialNameAr: "براويز WPC",
        category: "ARCHITRAVES",
        movementType: "MATERIAL_RETURN",
        quantity: 10,
        unit: "قطعة",
        orderId: "ORD-2026-0058",
        reasonAr: "مرتجع",
        occurredAt: daysAgo(3),
        source: "SEEDED",
      },
      // RESERVATION_ONLY MUST NEVER enter net consumed!
      {
        movementId: "MV-3-RES",
        materialId: "MAT-ARCH-001",
        materialCode: "MAT-ARCH-001",
        materialNameAr: "براويز WPC",
        category: "ARCHITRAVES",
        movementType: "RESERVATION_ONLY",
        quantity: 50,
        unit: "قطعة",
        orderId: "ORD-2026-0042",
        reasonAr: "حجز فقط",
        occurredAt: daysAgo(3),
        source: "SEEDED",
      },
      // Different unit: متر — MUST NEVER be summed with قطعة!
      {
        movementId: "MV-4-M",
        materialId: "MAT-RUBBER-001",
        materialCode: "MAT-RUBBER-001",
        materialNameAr: "ربر EPDM",
        category: "RUBBER",
        movementType: "PRODUCTION_ISSUE",
        quantity: 200,
        unit: "متر",
        orderId: "ORD-2026-0058",
        reasonAr: "صرف ربر",
        occurredAt: daysAgo(4),
        source: "SEEDED",
      },
    ],
    materialConsumptions: [
      {
        consumptionId: "C-1",
        materialId: "MAT-ARCH-001",
        materialCode: "MAT-ARCH-001",
        materialNameAr: "براويز WPC",
        category: "ARCHITRAVES",
        unit: "قطعة",
        orderId: "ORD-2026-0058",
        doorId: null,
        bomStandardQuantity: 85,
        bomStandardWasteRate: 0.08,
        actualUsedQuantity: 90,
        measuredWasteQuantity: 9,
        hasMeasuredWaste: true,
        recordedAt: daysAgo(3),
        source: "SEEDED",
      },
      // Unmeasured material (BOM 5%, NO measuredWasteQuantity!)
      {
        consumptionId: "C-2",
        materialId: "MAT-PKG-001",
        materialCode: "MAT-PKG-001",
        materialNameAr: "مواد تغليف",
        category: "PACKAGING",
        unit: "قطعة",
        orderId: "ORD-2026-0058",
        doorId: null,
        bomStandardQuantity: 20,
        bomStandardWasteRate: 0.05,
        actualUsedQuantity: 20,
        measuredWasteQuantity: null,
        hasMeasuredWaste: false,
        recordedAt: daysAgo(3),
        source: "SEEDED",
      },
    ],
    auditEvents: [],
  };
}

describe("Screen 22 — Pure Analytics Engine (All Mathematical & Domain Invariants)", () => {
  it("Scenarios 1, 2 & 3: resolves Riyadh date ranges, fair partial-month comparison, custom validation, and zero-previous handling", () => {
    // Reject end < start
    const badCustom = resolveDateWindow({
      preset: "custom",
      customStart: "2026-11-20",
      customEnd: "2026-11-10",
      nowIso: NOW_ISO,
    });
    expect(badCustom.window).toBeNull();
    expect(badCustom.errorAr).toContain("قبل تاريخ البداية");

    // Ongoing this_month compares to elapsed-to-date of previous month (Oct 1-25 vs Nov 1-25)
    const thisMonth = resolveDateWindow({
      preset: "this_month",
      nowIso: NOW_ISO,
    });
    expect(thisMonth.window?.isOngoingPartial).toBe(true);
    const prevThisMonth = getPreviousPeriod(thisMonth.window!);
    expect(prevThisMonth.startDateKey).toBe("2026-10-01");
    expect(prevThisMonth.endDateKey).toBe("2026-10-25");
    expect(prevThisMonth.labelAr).toContain("نفس الجزء المنقضي");

    // Scenario 3: zero previous period NEVER returns Infinity or NaN
    const zeroCmp = calculatePeriodComparison({
      current: 12,
      previous: 0,
      polarity: "higher_is_better",
      metricLabelAr: "الطلبات الجديدة",
      unitAr: "طلب",
    });
    expect(zeroCmp.isPreviousZero).toBe(true);
    expect(zeroCmp.percentChange).toBeNull();
    expect(zeroCmp.delta).toBe(12);
    expect(zeroCmp.zeroPreviousNoteAr).toContain("تساوي صفراً");

    // Polarity check: higher cycle time MUST be negative tone, never green!
    const slowerCycle = calculatePeriodComparison({
      current: 5.2,
      previous: 4.0,
      polarity: "lower_is_better",
      metricLabelAr: "متوسط زمن الدورة",
      unitAr: "يوم",
    });
    expect(slowerCycle.percentChange).toBe(30);
    expect(slowerCycle.tone).toBe("negative");
  });

  it("Scenarios 4, 5, 6 & 7: prevents revision double-counting, excludes pending revisions, separates VAT, and excludes ORD-2026-0042 from completed cycle time", () => {
    const ws = buildFixtureWorkspace();
    const w30 = resolveDateWindow({ preset: "last_30d", nowIso: NOW_ISO }).window!;

    const bundleIncl = computeAnalyticsBundle({
      workspace: ws,
      dateWindow: w30,
      comparisonEnabled: true,
      vatMode: "INCL_VAT",
      localFilters: DEFAULT_LOCAL_FILTERS,
    });
    const bundleExcl = computeAnalyticsBundle({
      workspace: ws,
      dateWindow: w30,
      comparisonEnabled: true,
      vatMode: "EXCL_VAT",
      localFilters: DEFAULT_LOCAL_FILTERS,
    });

    // 4 orders created/approved in last 30d; R01 & R02 do NOT create extra orders; PENDING R03 excluded!
    expect(bundleIncl.orders.approvedOrdersCount.current).toBe(4);
    expect(bundleIncl.orders.periodRevisions).toHaveLength(2);
    expect(bundleIncl.orders.periodApprovedRevisionsDeltaSar).toBe(2024.5);
    expect(bundleIncl.orders.approvedOrdersValueSar?.current).toBe(47874.5);
    // Excl VAT = Incl / 1.15 cleanly
    expect(bundleExcl.orders.approvedOrdersValueSar?.current).toBeLessThan(
      bundleIncl.orders.approvedOrdersValueSar!.current!
    );

    // Cycle time: ORD-2026-0058 (4d), ORD-2026-0067 (6d, NOT 9d delivered!), ORD-2026-0068 (2d)
    // Mean = (4+6+2)/3 = 4.0 days; Median = 4.0 days. ORD-2026-0042 STRICTLY excluded!
    expect(bundleIncl.cycleTime.completedCount).toBe(3);
    expect(
      bundleIncl.cycleTime.completedRows.some(
        (r) => r.orderId === "ORD-2026-0042"
      )
    ).toBe(false);
    expect(
      bundleIncl.cycleTime.openInProgressRows.some(
        (r) => r.orderId === "ORD-2026-0042"
      )
    ).toBe(true);
    expect(bundleIncl.cycleTime.avgCycleDays.current).toBe(4);
    expect(bundleIncl.cycleTime.medianCycleDays.current).toBe(4);
    const ord67 = bundleIncl.cycleTime.completedRows.find(
      (r) => r.orderId === "ORD-2026-0067"
    );
    expect(ord67?.cycleDays).toBe(6);
  });

  it("Scenarios 8, 9, 10, 11, 12 & 13: separates active vs paused station time, rework vs first-pass, Pareto & unique affected doors, and responsible vs rework-start station", () => {
    const ws = buildFixtureWorkspace();
    const w30 = resolveDateWindow({ preset: "last_30d", nowIso: NOW_ISO }).window!;

    const bundle = computeAnalyticsBundle({
      workspace: ws,
      dateWindow: w30,
      comparisonEnabled: true,
      vatMode: "INCL_VAT",
      localFilters: DEFAULT_LOCAL_FILTERS,
    });

    // CUTTING: completed ops = 2 (15m + 18m = 33m active; paused 20m + 5m = 25m SEPARATED; active OP-CUT-3-ACT excluded!)
    const cutting = bundle.stations.stations.find(
      (s) => s.stationId === "CUTTING"
    )!;
    expect(cutting.completedCount).toBe(2);
    expect(cutting.firstPassCompletedCount).toBe(1);
    expect(cutting.reworkCompletedCount).toBe(1);
    expect(cutting.activeNonCompletedCount).toBe(1);
    expect(cutting.avgActiveMinutes).toBe(16.5);
    expect(cutting.avgExpectedMinutes).toBe(12);
    expect(cutting.deviationPct).toBe(37.5);
    expect(cutting.totalPausedMinutes).toBe(25);

    // Filter FIRST_PASS only -> CUTTING drops to 1 op (15m vs 12m = +25%)
    const firstPassOnly = computeAnalyticsBundle({
      workspace: ws,
      dateWindow: w30,
      comparisonEnabled: true,
      vatMode: "INCL_VAT",
      localFilters: {
        ...DEFAULT_LOCAL_FILTERS,
        stations: { ...DEFAULT_LOCAL_FILTERS.stations, passType: "FIRST_PASS" },
      },
    });
    const cutFp = firstPassOnly.stations.stations.find(
      (s) => s.stationId === "CUTTING"
    )!;
    expect(cutFp.completedCount).toBe(1);
    expect(cutFp.avgActiveMinutes).toBe(15);
    expect(cutFp.deviationPct).toBe(25);

    // Quality: 3 FAILED events across 2 unique doors (DR-602 rejected twice + DR-603 once)
    expect(bundle.quality.failedInspectionsCount.current).toBe(3);
    expect(bundle.quality.uniqueAffectedDoorsCount.current).toBe(2);
    expect(bundle.quality.multiRejectedDoorsCount).toBe(1);
    // Pareto sorted descending: DIM_MISMATCH (2 = 66.7%), WRONG_OPENING (1 = 33.3%, cum 100%)
    expect(bundle.quality.paretoReasons[0]?.reasonId).toBe("DIM_MISMATCH");
    expect(bundle.quality.paretoReasons[0]?.count).toBe(2);
    expect(bundle.quality.paretoReasons[1]?.cumulativePct).toBe(100);

    // Scenario 13: Responsible station (CUTTING=2, AUTO_LINE=1, CLADDING=0) vs Rework-Start (CLADDING=2, CUTTING=1, AUTO_LINE=0)!
    const respCladding = bundle.quality.stationDistribution.find(
      (s) => s.stationId === "CLADDING"
    )!.count;
    const respCutting = bundle.quality.stationDistribution.find(
      (s) => s.stationId === "CUTTING"
    )!.count;
    expect(respCladding).toBe(0);
    expect(respCutting).toBe(2);

    const reworkStartBundle = computeAnalyticsBundle({
      workspace: ws,
      dateWindow: w30,
      comparisonEnabled: true,
      vatMode: "INCL_VAT",
      localFilters: {
        ...DEFAULT_LOCAL_FILTERS,
        quality: {
          ...DEFAULT_LOCAL_FILTERS.quality,
          stationAttributionMode: "REWORK_START",
        },
      },
    });
    const rwCladding = reworkStartBundle.quality.stationDistribution.find(
      (s) => s.stationId === "CLADDING"
    )!.count;
    const rwCutting = reworkStartBundle.quality.stationDistribution.find(
      (s) => s.stationId === "CUTTING"
    )!.count;
    expect(rwCladding).toBe(2);
    expect(rwCutting).toBe(1);
  });

  it("Scenarios 14, 15, 16, 17, 18, 19, 20 & 25: anti-duplication sales, unit-isolated materials, unmeasured waste honesty, door-unit product ranking, and JSON validator", () => {
    const ws = buildFixtureWorkspace();
    const w30 = resolveDateWindow({ preset: "last_30d", nowIso: NOW_ISO }).window!;
    const bundle = computeAnalyticsBundle({
      workspace: ws,
      dateWindow: w30,
      comparisonEnabled: true,
      vatMode: "INCL_VAT",
      localFilters: DEFAULT_LOCAL_FILTERS,
    });

    // Sales anti-duplication: 4 unique orders total (NOT 8!), unattributed ORD-2026-0067 under UNASSIGNED
    expect(bundle.sales.factoryUniqueOrdersCount).toBe(4);
    expect(
      bundle.sales.distributors.some(
        (d) => d.partyId === "UNASSIGNED" && d.displayName === "غير منسوب"
      )
    ).toBe(true);

    // Materials: Selected unit = قطعة -> issued 100 - returned 10 = net 90; 50 reserved EXCLUDED; 200 متر NOT mixed in!
    expect(bundle.materials.totalIssuedInSelectedUnit.current).toBe(100);
    expect(bundle.materials.totalNetConsumedInSelectedUnit.current).toBe(90);
    expect(bundle.materials.totalReservedExcludedInSelectedUnit).toBe(50);

    const archRow = bundle.materials.materialsInSelectedUnit.find(
      (m) => m.materialId === "MAT-ARCH-001"
    )!;
    expect(archRow.hasMeasuredWasteData).toBe(true);
    expect(archRow.actualWastePct).toBe(10); // 9 / 90 = 10.0%

    const pkgRow = bundle.materials.materialsInSelectedUnit.find(
      (m) => m.materialId === "MAT-PKG-001"
    )!;
    expect(pkgRow.hasMeasuredWasteData).toBe(false);
    expect(pkgRow.actualWastePct).toBeNull();
    expect(pkgRow.unmeasuredNoticeAr).toBe(INSUFFICIENT_ACTUAL_WASTE_DATA_AR);

    // Products: FLAT (21 doors across 2 orders) ranks #1 ABOVE GLASS-S (3 doors across 3 orders)!
    expect(bundle.products.models[0]?.modelId).toBe("FLAT");
    expect(bundle.products.models[0]?.doorsCount).toBe(21);
    expect(bundle.products.models[1]?.modelId).toBe("GLASS-S");
    expect(bundle.products.models[1]?.doorsCount).toBe(3);

    // Spec Basis check: DR-000485 was snow_white at creation, revised to light_oak in R02
    const atCreationBundle = computeAnalyticsBundle({
      workspace: ws,
      dateWindow: w30,
      comparisonEnabled: true,
      vatMode: "INCL_VAT",
      localFilters: {
        ...DEFAULT_LOCAL_FILTERS,
        products: {
          ...DEFAULT_LOCAL_FILTERS.products,
          specBasis: "AT_CREATION",
        },
      },
    });
    const oakCurrent = bundle.products.finishes.find(
      (x) => x.finishId === "light_oak"
    )!.doorsCount;
    const oakCreation = atCreationBundle.products.finishes.find(
      (x) => x.finishId === "light_oak"
    )!.doorsCount;
    expect(oakCurrent).toBe(oakCreation + 1);

    // JSON Import Validator catches duplicates & negative durations
    const badImport = validateAnalyticsImportJson(
      JSON.stringify({
        schemaVersion: REPORTS_SCHEMA_VERSION,
        orders: [ws.orders[0]],
        operations: [
          {
            ...ws.operations[0],
            operationId: "OP-NEG-1",
            activeDurationMs: -500,
          },
        ],
      }),
      {
        orderIds: new Set(["ORD-2026-0042"]),
        operationIds: new Set(),
        inspectionIds: new Set(),
        movementIds: new Set(),
        consumptionIds: new Set(),
      }
    );
    expect(badImport.valid).toBe(false);
    expect(
      badImport.issues.some((i) => i.code === "DUPLICATE_ORDER_EXISTING")
    ).toBe(true);
    expect(
      badImport.issues.some((i) => i.code === "NEGATIVE_OR_INVALID_DURATION")
    ).toBe(true);
  });
});
