import { describe, expect, it } from "vitest";
import type { ProductionBoardDoorDto } from "@/domain/production-board/types";
import {
  buildQualityAnalyticsCsv,
  buildQualityExportPayload,
  buildReworkRouteSteps,
  computeOperationalSummary,
  computeQualityAnalytics,
  computeQualityQueue,
  computeRecommendedReworkPlan,
  createInitialChecklistForDoor,
  evaluateDoorQualityEligibility,
  formatQualityWaitAr,
  validateQualityImportJson,
  validateReworkTargetAgainstDefects,
} from "@/domain/quality/engine";
import { DEFECT_REASON_MAP } from "@/domain/quality/config";
import type {
  QualityDefectDto,
  QualityInspectionDto,
  QualityReworkPlanDto,
} from "@/domain/quality/types";
import { buildSeededProductionBoardDoors } from "../prisma/seed-production-board";
import { buildSeededQualityDataset } from "../prisma/seed-quality";

function seededDoors(now: Date): ProductionBoardDoorDto[] {
  return buildSeededProductionBoardDoors(now).map((d, i) => ({
    ...d,
    id: `door-${i + 1}`,
  }));
}

function seededQualityFixtures(now: Date): {
  inspections: QualityInspectionDto[];
  defects: QualityDefectDto[];
  reworkPlans: QualityReworkPlanDto[];
} {
  const nowMs = now.getTime();
  const specs = buildSeededQualityDataset(now);
  const inspections: QualityInspectionDto[] = [];
  const defects: QualityDefectDto[] = [];
  const reworkPlans: QualityReworkPlanDto[] = [];
  let defSeq = 1;

  for (const s of specs) {
    const completedMs =
      typeof s.minutesAgoOverride === "number"
        ? nowMs - s.minutesAgoOverride * 60_000
        : nowMs - s.daysAgo * 86_400_000 - 3 * 3_600_000;
    const startedMs = completedMs - s.durationMinutes * 60_000;
    const queuedMs = startedMs - s.waitMinutesBeforeStart * 60_000;
    const completedIso = new Date(completedMs).toISOString();

    const inspDefects: QualityDefectDto[] = (s.defects ?? []).map((d) => {
      const meta = DEFECT_REASON_MAP[d.reasonCode]!;
      const dto: QualityDefectDto = {
        id: `def-${defSeq}`,
        defectCode: `DEF-${String(defSeq++).padStart(4, "0")}`,
        inspectionCode: s.inspectionCode,
        doorCode: s.doorCode,
        orderCode: s.orderCode,
        modelCode: s.modelCode,
        colorCode: s.colorCode,
        checkType: d.checkType,
        reasonCode: d.reasonCode,
        reasonDescriptionAr: meta.labelAr,
        suggestedResponsibleStation: meta.suggestedResponsibleStation,
        responsibleStation: d.responsibleStation ?? meta.suggestedResponsibleStation,
        attributionOverrideReason: d.overrideReason ?? null,
        suggestedReturnStation: meta.suggestedReturnStation,
        returnStation: d.returnStation ?? meta.suggestedReturnStation,
        requiresEngineeringRevision: false,
        photoMetadata: null,
        notesAr: d.notesAr ?? null,
        source: "SEEDED",
        createdAt: completedIso,
      };
      defects.push(dto);
      return dto;
    });

    if (s.reworkPlan) {
      reworkPlans.push({
        id: `rp-${s.reworkPlan.reworkPlanCode}`,
        reworkPlanCode: s.reworkPlan.reworkPlanCode,
        doorCode: s.doorCode,
        orderCode: s.orderCode,
        sourceInspectionCode: s.inspectionCode,
        status: s.reworkPlan.status,
        targetStation: s.reworkPlan.targetStation,
        requiredOperations: buildReworkRouteSteps(s.reworkPlan.targetStation),
        completedOperations: s.reworkPlan.completedOperations,
        affectedDefectCodes: inspDefects.map((d) => d.defectCode),
        responsibleStations: Array.from(
          new Set(inspDefects.map((d) => d.responsibleStation))
        ),
        reasonAr: s.reworkPlan.reasonAr,
        overrideWarningAccepted: false,
        approvedBy: s.reworkPlan.approvedBy,
        approvedAt: s.reworkPlan.approvedBy ? completedIso : null,
        startedAt: null,
        completedAt:
          s.reworkPlan.status === "COMPLETED" ? completedIso : null,
        source: "SEEDED",
        createdAt: completedIso,
      });
    }

    inspections.push({
      id: `insp-${s.inspectionCode}`,
      inspectionCode: s.inspectionCode,
      doorCode: s.doorCode,
      orderCode: s.orderCode,
      customerName: s.customerName,
      modelCode: s.modelCode,
      colorCode: s.colorCode,
      colorNameAr: s.colorCode,
      attemptNumber: s.attemptNumber,
      inspectionType: s.inspectionType,
      status: s.result,
      inspectorId: s.inspectorId,
      inspectorName: s.inspectorName,
      specVersion: s.specVersion,
      queueEnteredAt: new Date(queuedMs).toISOString(),
      startedAt: new Date(startedMs).toISOString(),
      completedAt: completedIso,
      result: s.result,
      checklist: [],
      defects: inspDefects,
      summaryNoteAr: s.summaryNoteAr,
      linkedReworkPlanCode: s.reworkPlan?.reworkPlanCode ?? null,
      source: "SEEDED",
    });
  }

  return { inspections, defects, reworkPlans };
}

describe("SINDEAN Screen 12 — Quality Control & Rework Intelligence Domain Engine", () => {
  it("builds FIFO quality queue strictly oldest-first, separates initial vs reinspection, and rejects ineligible doors (Scenarios 1, 9, 14)", () => {
    const fixedNow = new Date("2026-11-24T12:00:00.000Z");
    const doors = seededDoors(fixedNow);
    const { inspections } = seededQualityFixtures(fixedNow);

    const queue = computeQualityQueue(doors, inspections, fixedNow.getTime());
    expect(queue.length).toBeGreaterThanOrEqual(8);

    // FIFO strictly sorted oldest enteredLocationAt first -> DR-000531 (124m wait) is #1!
    expect(queue[0]?.door.doorCode).toBe("DR-000531");
    expect(queue[0]?.inspectionType).toBe("INITIAL");
    expect(queue[0]?.attemptNumber).toBe(1);
    for (let i = 1; i < queue.length; i += 1) {
      expect(Date.parse(queue[i - 1]!.enteredQueueAt)).toBeLessThanOrEqual(
        Date.parse(queue[i]!.enteredQueueAt)
      );
    }

    // DR-000564 is detected as REINSPECTION Attempt #2!
    const dr564 = queue.find((q) => q.door.doorCode === "DR-000564")!;
    expect(dr564.inspectionType).toBe("REINSPECTION");
    expect(dr564.attemptNumber).toBe(2);
    expect(dr564.previousFailedInspectionCode).toBe("QINSP-2026-0041");

    // Ready doors (DR-000481) & Quality Hold (DR-000565) NEVER appear in regular waiting queue!
    expect(queue.some((q) => q.door.doorCode === "DR-000481")).toBe(false);
    expect(queue.some((q) => q.door.doorCode === "DR-000565")).toBe(false);

    // Scenario 14: Door still in AUTO_LINE (DR-000488) is INELIGIBLE
    const dr488 = doors.find((d) => d.doorCode === "DR-000488")!;
    const elig488 = evaluateDoorQualityEligibility(dr488, []);
    expect(elig488.eligible).toBe(false);
    if (!elig488.eligible) {
      expect(elig488.reasonCode).toBe("IN_PRODUCTION");
      expect(elig488.headlineAr).toContain("لم يكمل التغليف");
    }

    // Initial checklist creates 6 items ALL UNCHECKED (never pre-checked PASS!)
    const checklist = createInitialChecklistForDoor(queue[0]!.door, "QINSP-TEST");
    expect(checklist).toHaveLength(6);
    expect(checklist.every((c) => c.status === "UNCHECKED")).toBe(true);

    // Wait formatting helper
    expect(formatQualityWaitAr(84 * 60_000)).toBe("ساعة و24 دقيقة");
  });

  it("plans unified rework routes from earliest required station, separates packaging-only vs cutting vs cladding, and flags skipped defects (Scenarios 3, 4, 5)", () => {
    // Scenario 3: Dimension mismatch -> CUTTING -> AUTO_LINE -> FRAMES -> PACKAGING -> QUALITY_CHECK
    const dimPlan = computeRecommendedReworkPlan([
      {
        checkType: "dimensions",
        reasonCode: "DIM_WIDTH_MISMATCH",
        responsibleStation: "CUTTING",
        returnStation: "CUTTING",
      },
    ]);
    expect(dimPlan.suggestedTargetStation).toBe("CUTTING");
    expect(dimPlan.requiredOperations).toEqual([
      "CUTTING",
      "AUTO_LINE",
      "FRAMES",
      "PACKAGING",
      "QUALITY_CHECK",
    ]);

    // Scenario 4: Packaging defect -> PACKAGING -> QUALITY_CHECK ONLY (never Cutting!)
    const pkgPlan = computeRecommendedReworkPlan([
      {
        checkType: "packaging",
        reasonCode: "PKG_DAMAGE_DURING_PACK",
        responsibleStation: "PACKAGING",
        returnStation: "PACKAGING",
      },
    ]);
    expect(pkgPlan.suggestedTargetStation).toBe("PACKAGING");
    expect(pkgPlan.requiredOperations).toEqual(["PACKAGING", "QUALITY_CHECK"]);

    // Scenario 5: Multi-defect (Dimensions @ CUTTING + Finishing @ CLADDING) -> earliest is CLADDING!
    const multiDefects = [
      {
        checkType: "dimensions" as const,
        reasonCode: "DIM_WIDTH_MISMATCH",
        responsibleStation: "CUTTING" as const,
        returnStation: "CUTTING" as const,
      },
      {
        checkType: "finishing" as const,
        reasonCode: "FIN_SCRATCHES",
        responsibleStation: "CLADDING" as const,
        returnStation: "CLADDING" as const,
      },
    ];
    const multiPlan = computeRecommendedReworkPlan(multiDefects);
    expect(multiPlan.suggestedTargetStation).toBe("CLADDING");
    expect(multiPlan.distinctResponsibleStations).toEqual([
      "CLADDING",
      "CUTTING",
    ]);

    // Choosing FRAMES skips both CLADDING and CUTTING defects -> must warn!
    const warnCheck = validateReworkTargetAgainstDefects("FRAMES", multiDefects);
    expect(warnCheck.hasSkippedEarlierDefects).toBe(true);
    expect(warnCheck.skippedDefects).toHaveLength(2);
  });

  it("computes accurate Pareto (descending + 100% cumulative), distinct Station Attribution vs Rework Starts, Weekly Trend, and Filter updates (Scenarios 11, 12, 13)", () => {
    const fixedNow = new Date("2026-11-24T12:00:00.000Z");
    const doors = seededDoors(fixedNow);
    const { inspections, defects, reworkPlans } =
      seededQualityFixtures(fixedNow);

    // Operational summary separates failed reports vs defects count!
    const opSummary = computeOperationalSummary(
      doors,
      inspections,
      fixedNow.getTime()
    );
    expect(opSummary.waitingInspectionCount).toBeGreaterThanOrEqual(8);
    expect(opSummary.qualityHoldDoorsCount).toBe(1);
    expect(opSummary.defectsRecordedTodayCount).toBeGreaterThan(
      opSummary.failedReportsTodayCount
    );

    // Full 8-week analytics
    const full = computeQualityAnalytics({
      inspections,
      defects,
      reworkPlans,
      nowMs: fixedNow.getTime(),
      filters: {
        period: "last_8_weeks",
        customFrom: "",
        customTo: "",
        orderCode: "ALL",
        modelCode: "ALL",
        colorCode: "ALL",
        reasonCode: "ALL",
        responsibleStation: "ALL",
        inspectionType: "ALL",
      },
    });

    // Scenario 11: Pareto sorted descending & final cumulativePct === 100
    expect(full.pareto.length).toBeGreaterThan(3);
    for (let i = 1; i < full.pareto.length; i += 1) {
      expect(full.pareto[i - 1]!.count).toBeGreaterThanOrEqual(
        full.pareto[i]!.count
      );
    }
    expect(full.pareto[full.pareto.length - 1]!.cumulativePct).toBe(100);
    // Total defects across Pareto equals filteredDefects (> failed inspection reports!)
    expect(full.pareto.reduce((s, p) => s + p.count, 0)).toBe(
      full.totalFilteredDefects
    );
    expect(full.totalFilteredDefects).toBeGreaterThan(
      full.totalFailedInspections
    );

    // Scenario 12: Responsible station counts genuinely differ from rework-start station counts!
    const differs = full.stationStats.some(
      (st) => st.attributedDefectsCount !== st.reworkStartsCount
    );
    expect(differs).toBe(true);

    // Scenario 13: Weekly trend has 8 buckets, valid rates, and updates dynamically when filtering to 4 weeks!
    expect(full.weeklyTrend).toHaveLength(8);
    const last4 = computeQualityAnalytics({
      inspections,
      defects,
      reworkPlans,
      nowMs: fixedNow.getTime(),
      filters: {
        period: "last_4_weeks",
        customFrom: "",
        customTo: "",
        orderCode: "ALL",
        modelCode: "ALL",
        colorCode: "ALL",
        reasonCode: "ALL",
        responsibleStation: "ALL",
        inspectionType: "ALL",
      },
    });
    expect(last4.weeklyTrend).toHaveLength(4);
    expect(last4.totalCompletedInspections).toBeLessThan(
      full.totalCompletedInspections
    );

    // Filtering to non-existent order yields null weekly rate (never fake 0%!)
    const emptyFilter = computeQualityAnalytics({
      inspections,
      defects,
      reworkPlans,
      nowMs: fixedNow.getTime(),
      filters: {
        period: "last_4_weeks",
        customFrom: "",
        customTo: "",
        orderCode: "ORD-NONE",
        modelCode: "ALL",
        colorCode: "ALL",
        reasonCode: "ALL",
        responsibleStation: "ALL",
        inspectionType: "ALL",
      },
    });
    expect(
      emptyFilter.weeklyTrend.every((w) => w.nonConformanceRatePct === null)
    ).toBe(true);

    // CSV & JSON export/import round-trip validation
    const csv = buildQualityAnalyticsCsv(full);
    expect(csv).toContain("باريتو أسباب الرفض");

    const exported = buildQualityExportPayload({
      exportedAt: fixedNow.toISOString(),
      doors,
      inspections,
      defects,
      reworkPlans,
      events: [],
    });
    expect(exported.photoTransferNoticeAr).toContain("البيانات الوصفية");
    expect(validateQualityImportJson(JSON.stringify(exported)).ok).toBe(true);
    expect(validateQualityImportJson("{broken json").ok).toBe(false);
    expect(
      validateQualityImportJson(
        JSON.stringify({ updatedDoorUnits: [{ doorCode: "BAD-ID", orderCode: "ORD-1" }] })
      ).ok
    ).toBe(false);
  });
});
