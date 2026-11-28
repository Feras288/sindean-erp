import { describe, expect, it } from "vitest";
import { DEFAULT_PRODUCTION_BOARD_CONFIG } from "@/domain/production-board/config";
import {
  computeAllStationMetrics,
  computeDoorFlags,
  computeDoorTimers,
  computeInterstationQueueMetrics,
  computeProductionAlerts,
  computeProductionOverview,
  enrichProductionDoors,
  filterProductionDoors,
  parseImportedProductionJson,
} from "@/domain/production-board/engine";
import { buildSeededProductionBoardDoors } from "../prisma/seed-production-board";
import type { ProductionBoardDoorDto } from "@/domain/production-board/types";

function seededDtos(now: Date): ProductionBoardDoorDto[] {
  return buildSeededProductionBoardDoors(now).map((d, i) => ({
    ...d,
    id: `seed-${i + 1}`,
  }));
}

describe("SINDEAN Screen 10 — Production Board Domain Engine", () => {
  it("Scenarios 1–6: enforces single-location uniqueness, excludes delivered doors, freezes active timer on stop, and caps overrun progress bar at 100%", () => {
    const fixedNow = new Date("2026-11-24T12:00:00.000Z");
    const nowMs = fixedNow.getTime();
    const raw = seededDtos(fixedNow);

    // Inject a delivered door AND a duplicate doorCode to test engine invariants
    const withDeliveredAndDup: ProductionBoardDoorDto[] = [
      ...raw,
      {
        ...raw[0]!,
        id: "dup-481",
        doorCode: "DR-000481",
      },
      {
        ...raw[0]!,
        id: "delivered-999",
        doorCode: "DR-009999",
        delivered: true,
      },
    ];

    const enriched = enrichProductionDoors(
      withDeliveredAndDup,
      nowMs,
      DEFAULT_PRODUCTION_BOARD_CONFIG
    );

    // Delivered door excluded; duplicate doorCode deduplicated!
    expect(enriched.find((e) => e.door.doorCode === "DR-009999")).toBeUndefined();
    expect(enriched.filter((e) => e.door.doorCode === "DR-000481")).toHaveLength(1);
    expect(enriched).toHaveLength(raw.length);

    // ORD-2026-0042 consistency: 12 doors (7 ready, 5 active)
    const ord42 = enriched.filter((e) => e.door.orderCode === "ORD-2026-0042");
    expect(ord42).toHaveLength(12);
    expect(ord42.filter((e) => e.door.locationKind === "ready")).toHaveLength(7);

    // Scenario 3: DR-000488 running overrun (24/18 min = 133%, bar capped at 100%, NEVER marked Late because due is +96h!)
    const dr488 = enriched.find((e) => e.door.doorCode === "DR-000488")!;
    expect(dr488.timers.timeBand).toBe("overrun");
    expect(dr488.timers.progressPct).toBe(133);
    expect(dr488.timers.displayBarPct).toBe(100);
    expect(dr488.timers.overrunMinutes).toBe(6);
    expect(dr488.flags.isTimeOverrun).toBe(true);
    expect(dr488.flags.isLate).toBe(false);

    // Scenario 4: DR-000489 in FRAMES at ~87% -> amber warning
    const dr489 = enriched.find((e) => e.door.doorCode === "DR-000489")!;
    expect(dr489.timers.timeBand).toBe("warning");
    expect(dr489.timers.progressPct).toBeGreaterThanOrEqual(80);
    expect(dr489.timers.progressPct).toBeLessThanOrEqual(100);

    // Scenario 5: DR-000491 STOPPED in CUTTING -> activeProcessingMs FROZEN at 7 min even 30 min later, while residence & stopDuration keep ticking!
    const dr491Now = enriched.find((e) => e.door.doorCode === "DR-000491")!;
    const dr491LaterTimers = computeDoorTimers(
      dr491Now.door,
      nowMs + 30 * 60_000,
      DEFAULT_PRODUCTION_BOARD_CONFIG
    );
    expect(dr491Now.timers.activeProcessingMs).toBe(7 * 60_000);
    expect(dr491LaterTimers.activeProcessingMs).toBe(7 * 60_000);
    expect(dr491LaterTimers.stopDurationMs - dr491Now.timers.stopDurationMs).toBe(
      30 * 60_000
    );
    expect(dr491LaterTimers.residenceMs - dr491Now.timers.residenceMs).toBe(
      30 * 60_000
    );

    // Scenario 6: DR-000492 REWORK in CLADDING preserves all prior completed station events + failed QC record
    const dr492 = enriched.find((e) => e.door.doorCode === "DR-000492")!;
    expect(dr492.flags.isRework).toBe(true);
    expect(dr492.door.qualityRecords).toHaveLength(1);
    expect(dr492.door.qualityRecords[0]?.result).toBe("FAILED_REWORK");
    expect(
      dr492.door.events.filter((ev) => ev.type === "OPERATION_COMPLETED").length
    ).toBeGreaterThanOrEqual(5);
  });

  it("Scenarios 7 & 8: evaluates independent Late + Stale flags on DR-000511, completed-ops-only station averages, and multi-factor AUTO_LINE bottleneck", () => {
    const fixedNow = new Date("2026-11-24T12:00:00.000Z");
    const nowMs = fixedNow.getTime();
    const enriched = enrichProductionDoors(
      seededDtos(fixedNow),
      nowMs,
      DEFAULT_PRODUCTION_BOARD_CONFIG
    );

    // DR-000511 is BOTH Late (past plannedDeliveryAt) AND Stale (56h >= 48h threshold)
    const dr511 = enriched.find((e) => e.door.doorCode === "DR-000511")!;
    expect(dr511.flags.isLate).toBe(true);
    expect(dr511.flags.isStale).toBe(true);
    expect(dr511.flags.staleHours).toBe(56);
    expect(dr511.flags.lateExplanationAr).toContain("تجاوز الموعد المخطط");
    expect(dr511.flags.staleExplanationAr).toContain("56 ساعة");

    // Queue wait timer NEVER compared to next station processing reference!
    expect(dr511.timers.timeBand).toBe("idle");
    expect(dr511.timers.waitDurationMs).toBeGreaterThan(55 * 3_600_000);

    // Ready doors NEVER marked Late or Stale even if plannedDeliveryAt is in the past
    const readyTestDoor: ProductionBoardDoorDto = {
      ...dr511.door,
      doorCode: "DR-READY-LATE-CHECK",
      locationKind: "ready",
      locationStation: null,
      qualityStatus: "PASSED",
    };
    const readyTimers = computeDoorTimers(
      readyTestDoor,
      nowMs,
      DEFAULT_PRODUCTION_BOARD_CONFIG
    );
    const readyFlags = computeDoorFlags(
      readyTestDoor,
      readyTimers,
      nowMs,
      DEFAULT_PRODUCTION_BOARD_CONFIG
    );
    expect(readyFlags.isLate).toBe(false);
    expect(readyFlags.isStale).toBe(false);

    // Station Metrics + Bottleneck detection on AUTO_LINE
    const metrics = computeAllStationMetrics(enriched, DEFAULT_PRODUCTION_BOARD_CONFIG);
    const autoLine = metrics.find((m) => m.stationCode === "AUTO_LINE")!;
    expect(autoLine.pressureLevel).toBe("bottleneck");
    expect(autoLine.queuedBeforeCount).toBeGreaterThanOrEqual(4);
    expect(autoLine.avgCompletedMinutes).not.toBeNull();
    expect(autoLine.completedSampleCount).toBeGreaterThanOrEqual(2);

    // Queue metrics & Overview counters reconcile cleanly
    const queues = computeInterstationQueueMetrics(
      enriched,
      DEFAULT_PRODUCTION_BOARD_CONFIG
    );
    const overview = computeProductionOverview(enriched, metrics);
    expect(overview.topBottleneck?.stationCode).toBe("AUTO_LINE");
    expect(overview.waitingBetweenStations).toBe(
      queues.reduce((s, q) => s + q.count, 0)
    );
    // Primary location sum equals totalActiveDoors (mutually exclusive!)
    const stoppedInStation = enriched.filter(
      (e) => e.door.locationKind === "station" && e.door.isStopped
    ).length;
    expect(
      overview.runningDoors +
        stoppedInStation +
        overview.waitingBetweenStations +
        overview.waitingQualityCheck +
        overview.readyUndelivered +
        overview.preproductionDoors
    ).toBe(overview.totalActiveDoors);

    // Data-driven alerts include bottleneck & stopped & late+stale
    const alerts = computeProductionAlerts(enriched, metrics);
    expect(alerts.some((a) => a.alertId === "ALT-BN-AUTO_LINE")).toBe(true);
    expect(alerts.some((a) => a.alertId === "ALT-STOP-DR-000491")).toBe(true);
    expect(alerts.some((a) => a.alertId === "ALT-LS-DR-000511")).toBe(true);
  });

  it("Filters accurately by order, model, color, problemsOnly, and search query", () => {
    const fixedNow = new Date("2026-11-24T12:00:00.000Z");
    const enriched = enrichProductionDoors(
      seededDtos(fixedNow),
      fixedNow.getTime(),
      DEFAULT_PRODUCTION_BOARD_CONFIG
    );

    const ord42Problems = filterProductionDoors(enriched, {
      orderCode: "ORD-2026-0042",
      modelCode: "ALL",
      colorCode: "ALL",
      problemsOnly: true,
      searchQuery: "",
    });
    // DR-000488 (overrun), DR-000491 (stopped), DR-000492 (rework)
    expect(ord42Problems.map((d) => d.door.doorCode).sort()).toEqual([
      "DR-000488",
      "DR-000491",
      "DR-000492",
    ]);

    const glassSearch = filterProductionDoors(enriched, {
      orderCode: "ALL",
      modelCode: "GLASS-S",
      colorCode: "snow_white",
      problemsOnly: false,
      searchQuery: "DR-00049",
    });
    expect(glassSearch.length).toBeGreaterThanOrEqual(3);
  });

  it("Parses commercial-only Screen 06/07 JSON honestly into preproduction_queue without fabricating shop-floor history and rejects invalid JSON", () => {
    const existing = new Set<string>(["DR-000481"]);

    // Invalid JSON rejected
    const bad = parseImportedProductionJson("{not valid json", existing);
    expect(bad.ok).toBe(false);

    // Commercial export from Screen 07 (`generatedDoors`) -> preproduction_queue with empty events!
    const commercial = parseImportedProductionJson(
      JSON.stringify({
        orderCode: "ORD-2026-9901",
        customer: { name: "شركة السديم للتطوير" },
        generatedDoors: [
          {
            doorId: "DR-000481", // duplicate -> skipped
            modelCode: "FLAT",
            colorCode: "light_oak",
          },
          {
            doorId: "DR-009901",
            modelCode: "LINE-H",
            colorCode: "dark_walnut",
            widthMm: 1000,
            heightMm: 2200,
          },
        ],
      }),
      existing
    );

    expect(commercial.ok).toBe(true);
    if (commercial.ok) {
      expect(commercial.skippedDuplicates).toEqual(["DR-000481"]);
      expect(commercial.commercialOnlyCount).toBe(1);
      expect(commercial.doors).toHaveLength(1);
      expect(commercial.doors[0]?.doorCode).toBe("DR-009901");
      expect(commercial.doors[0]?.locationKind).toBe("preproduction_queue");
      expect(commercial.doors[0]?.events).toHaveLength(0);
    }
  });
});
