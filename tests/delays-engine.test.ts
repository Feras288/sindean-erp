import { describe, expect, it } from "vitest";
import { buildSeededProductionBoardDoors } from "../prisma/seed-production-board";
import {
  DEFAULT_DELAY_CENTER_CONFIG,
  DEFAULT_DELAYS_FILTERS,
  NO_SCAN_FALLBACK_NOTICE_AR,
} from "@/domain/delays/config";
import {
  buildOrderDetailDeepLink,
  buildOverrunHeatmapWeek,
  buildRiyadhWeekDays,
  checkAlertCooldown,
  computeActiveOperationDurationMs,
  computeOverrunDurationMs,
  computeOverrunPercentage,
  evaluateDelayExceptions,
  evaluateOverrunSeverity,
  filterAndSortOverrunCases,
  filterAndSortStaleCases,
  getRiyadhDateKey,
  suggestAlertRecipient,
  validateDelaysImportJson,
} from "@/domain/delays/engine";
import type {
  DelayDoorRecordDto,
  DelayFollowUpAlertDto,
  DelayOverrunIncidentDto,
} from "@/domain/delays/types";

function makeSeededDelayDoors(now: Date): DelayDoorRecordDto[] {
  return buildSeededProductionBoardDoors(now).map((d, i) => ({
    ...d,
    id: `seed-${i}`,
    lastScanAt: d.lastScanAt !== undefined ? d.lastScanAt : d.lastProgressAt,
  }));
}

describe("SINDEAN Screen 13 Delays & Scan Inactivity — Pure Domain Engine", () => {
  const fixedNow = new Date("2026-11-24T11:30:00.000Z"); // Tuesday 14:30 Asia/Riyadh
  const nowMs = fixedNow.getTime();

  it("Scenarios 1, 2, 3: computes active overrun accurately, excludes non-overrun ops, and freezes active duration while stopped", () => {
    const doors = makeSeededDelayDoors(fixedNow);
    const { overrunCases } = evaluateDelayExceptions({
      doors,
      scanEvents: [],
      overrunIncidents: [],
      staleIncidents: [],
      alerts: [],
      notes: [],
      config: DEFAULT_DELAY_CENTER_CONFIG,
      nowMs,
    });

    // Scenario 1: DR-000571 in CUTTING (20m active vs 12m ref -> +8m overrun, 66.7%)
    const dr571 = overrunCases.find((c) => c.door.doorCode === "DR-000571");
    expect(dr571).toBeTruthy();
    expect(dr571!.stationCode).toBe("CUTTING");
    expect(dr571!.overrunMinutes).toBe(8);
    expect(dr571!.overrunPct).toBeCloseTo(66.7, 1);

    // Scenario 2: Normal running ops (DR-000534 6/12m, DR-000489 13/15m, DR-000539 7/14m) MUST NOT appear!
    expect(overrunCases.some((c) => c.door.doorCode === "DR-000534")).toBe(false);
    expect(overrunCases.some((c) => c.door.doorCode === "DR-000489")).toBe(false);
    expect(overrunCases.some((c) => c.door.doorCode === "DR-000539")).toBe(false);

    // Ready doors (DR-000481..DR-000487) MUST NEVER appear in overrun!
    for (let n = 481; n <= 487; n += 1) {
      expect(overrunCases.some((c) => c.door.doorCode === `DR-000${n}`)).toBe(false);
    }

    // Scenario 3: DR-000573 stopped AFTER overrun (24m frozen active vs 15m ref -> +9m)
    const dr573 = overrunCases.find((c) => c.door.doorCode === "DR-000573")!;
    expect(dr573).toBeTruthy();
    expect(dr573.isStopped).toBe(true);
    expect(dr573.activeProcessingMs).toBe(24 * 60_000);
    expect(dr573.overrunMinutes).toBe(9);

    // Advancing clock by +60 minutes MUST NOT increase activeProcessingMs on stopped DR-000573!
    const activeLater = computeActiveOperationDurationMs(
      dr573.door.currentOperation,
      true,
      nowMs + 60 * 60_000
    );
    expect(activeLater).toBe(24 * 60_000);
    expect(computeOverrunDurationMs(activeLater, dr573.expectedDurationMs)).toBe(
      9 * 60_000
    );

    // Canonical DR-000491 (stopped at 7/16m BEFORE overrun) MUST NOT appear in Overrun!
    expect(overrunCases.some((c) => c.door.doorCode === "DR-000491")).toBe(false);
  });

  it("Scenarios 4, 5, 6, 7 & Section 9: detects stale across stations/queues/QC, supports dual overlap without double-counting KPIs, and flags no-scan fallback", () => {
    const doors = makeSeededDelayDoors(fixedNow);
    const { overrunCases, staleCases, kpis } = evaluateDelayExceptions({
      doors,
      scanEvents: [],
      overrunIncidents: [],
      staleIncidents: [],
      alerts: [],
      notes: [],
      config: DEFAULT_DELAY_CENTER_CONFIG,
      nowMs,
    });

    // Scenario 4: DR-000574 stale inside CLADDING (6h 20m since scan -> +2h 20m past 4h)
    const dr574 = staleCases.find((c) => c.door.doorCode === "DR-000574");
    expect(dr574).toBeTruthy();
    expect(Math.round(dr574!.exceededByMs / 60_000)).toBe(140);
    expect(overrunCases.some((c) => c.door.doorCode === "DR-000574")).toBe(false);

    // Scenario 5: DR-000575 stale in interstation_queue (5h 15m -> Stale ONLY, NOT Overrun)
    const dr575 = staleCases.find((c) => c.door.doorCode === "DR-000575");
    expect(dr575).toBeTruthy();
    expect(dr575!.locationKind).toBe("interstation_queue");
    expect(overrunCases.some((c) => c.door.doorCode === "DR-000575")).toBe(false);

    // Scenario 6: DR-000576 stale waiting in quality_queue (5h 25m scan inactivity, distinct lastProgressAt 105m ago, NOT ready, NOT overrun)
    const dr576 = staleCases.find((c) => c.door.doorCode === "DR-000576");
    expect(dr576).toBeTruthy();
    expect(dr576!.locationKind).toBe("quality_queue");
    expect(dr576!.hasDistinctProgress).toBe(true);
    expect(overrunCases.some((c) => c.door.doorCode === "DR-000576")).toBe(false);

    // Scenario 7: DR-000577 is BOTH Overrun AND Stale -> appears in BOTH tabs, counted ONCE in unique total!
    expect(overrunCases.some((c) => c.door.doorCode === "DR-000577")).toBe(true);
    expect(staleCases.some((c) => c.door.doorCode === "DR-000577")).toBe(true);
    expect(kpis.dualExceptionDoorsCount).toBeGreaterThanOrEqual(1);
    expect(kpis.totalUniqueExceptionDoorsCount).toBe(
      kpis.overrunDoorsCount + kpis.staleDoorsCount - kpis.dualExceptionDoorsCount
    );

    // Section 9: DR-000578 has null lastScanAt -> explicit declared fallback notice!
    const dr578 = staleCases.find((c) => c.door.doorCode === "DR-000578");
    expect(dr578).toBeTruthy();
    expect(dr578!.scanBasis).toBe("ENTERED_LOCATION_FALLBACK");
    expect(dr578!.lastScanAt).toBeNull();
    expect(dr578!.scanBasisNoticeAr).toBe(NO_SCAN_FALLBACK_NOTICE_AR);

    // Ready doors MUST NEVER appear in staleCases!
    expect(staleCases.some((c) => c.door.doorCode === "DR-000481")).toBe(false);
  });

  it("Scenario 8: raising staleThresholdHours from 4h to 6h removes 4h-6h stale doors without altering lastScanAt", () => {
    const doors = makeSeededDelayDoors(fixedNow);
    const at4h = evaluateDelayExceptions({
      doors,
      scanEvents: [],
      overrunIncidents: [],
      staleIncidents: [],
      alerts: [],
      notes: [],
      config: { ...DEFAULT_DELAY_CENTER_CONFIG, staleThresholdHours: 4 },
      nowMs,
    });

    const at6h = evaluateDelayExceptions({
      doors,
      scanEvents: [],
      overrunIncidents: [],
      staleIncidents: [],
      alerts: [],
      notes: [],
      config: { ...DEFAULT_DELAY_CENTER_CONFIG, staleThresholdHours: 6 },
      nowMs,
    });

    // DR-000575 (5h 15m) & DR-000576 (5h 25m) & DR-000491 (4h 27m) disappear at 6h threshold!
    expect(at4h.staleCases.some((c) => c.door.doorCode === "DR-000575")).toBe(true);
    expect(at6h.staleCases.some((c) => c.door.doorCode === "DR-000575")).toBe(false);
    // DR-000574 (6h 20m) & DR-000511 (56h) remain stale at 6h!
    expect(at6h.staleCases.some((c) => c.door.doorCode === "DR-000574")).toBe(true);
    expect(at6h.staleCases.some((c) => c.door.doorCode === "DR-000511")).toBe(true);
    expect(at6h.staleCases.length).toBeLessThan(at4h.staleCases.length);
  });

  it("Section 15 Severity Rule: ranks 200% relative overrun (30m/10m) higher than 33.3% (80m/60m) despite equal +20m overrun", () => {
    const pctA = computeOverrunPercentage(20 * 60_000, 10 * 60_000);
    const pctB = computeOverrunPercentage(20 * 60_000, 60 * 60_000);
    expect(pctA).toBe(200);
    expect(pctB).toBeCloseTo(33.3, 1);

    const sevA = evaluateOverrunSeverity({
      overrunMs: 20 * 60_000,
      overrunPct: pctA,
      isStopped: false,
      priority: "normal",
      config: DEFAULT_DELAY_CENTER_CONFIG,
    });
    const sevB = evaluateOverrunSeverity({
      overrunMs: 20 * 60_000,
      overrunPct: pctB,
      isStopped: false,
      priority: "normal",
      config: DEFAULT_DELAY_CENTER_CONFIG,
    });
    expect(sevA.score).toBeGreaterThan(sevB.score);
  });

  it("Scenarios 12 & 13: aggregates 5x7 Riyadh heatmap strictly once per operationId without tick duplication and separates open vs closed", () => {
    const week = buildRiyadhWeekDays(nowMs, 0);
    expect(week.days).toHaveLength(7);
    expect(week.days[0]?.weekdayLabelAr).toBe("الأحد");
    expect(week.days[6]?.weekdayLabelAr).toBe("السبت");

    const mondayKey = week.days[1]!.dayKey;
    const mondayIso = `${mondayKey}T08:00:00.000Z`; // 11:00 Asia/Riyadh on Monday
    expect(getRiyadhDateKey(mondayIso)).toBe(mondayKey);

    const incidents: DelayOverrunIncidentDto[] = [
      {
        id: "1",
        incidentCode: "OVR-1",
        doorCode: "DR-000486",
        orderCode: "ORD-2026-0042",
        customerName: "مؤسسة الريان",
        operationId: "OP-CUT-1",
        stationCode: "CUTTING",
        operatorName: "أحمد الحربي",
        isReworkOperation: false,
        expectedDurationMs: 12 * 60_000,
        startedAt: mondayIso,
        closedAt: `${mondayKey}T08:07:00.000Z`,
        finalOverrunMs: 7 * 60_000,
        status: "CLOSED",
        followUpStatus: "FOLLOWED_UP",
        source: "SEEDED",
      },
      // Duplicate operationId MUST be deduplicated cleanly!
      {
        id: "1-dup",
        incidentCode: "OVR-1-DUP",
        doorCode: "DR-000486",
        orderCode: "ORD-2026-0042",
        customerName: "مؤسسة الريان",
        operationId: "OP-CUT-1",
        stationCode: "CUTTING",
        operatorName: "أحمد الحربي",
        isReworkOperation: false,
        expectedDurationMs: 12 * 60_000,
        startedAt: mondayIso,
        closedAt: `${mondayKey}T08:07:00.000Z`,
        finalOverrunMs: 7 * 60_000,
        status: "CLOSED",
        followUpStatus: "FOLLOWED_UP",
        source: "SEEDED",
      },
      {
        id: "2",
        incidentCode: "OVR-2",
        doorCode: "DR-000571",
        orderCode: "ORD-2026-0058",
        customerName: "مدار البناء",
        operationId: "OP-CUT-2",
        stationCode: "CUTTING",
        operatorName: "أحمد الحربي",
        isReworkOperation: false,
        expectedDurationMs: 12 * 60_000,
        startedAt: mondayIso,
        closedAt: null,
        finalOverrunMs: null,
        status: "OPEN",
        followUpStatus: "NEW",
        source: "LIVE",
      },
    ];

    const hm1 = buildOverrunHeatmapWeek({
      incidents,
      alerts: [],
      staleCases: [],
      nowMs,
      weekOffset: 0,
    });
    const hmLater = buildOverrunHeatmapWeek({
      incidents,
      alerts: [],
      staleCases: [],
      nowMs: nowMs + 120_000, // +2 minutes of ticking!
      weekOffset: 0,
    });

    expect(hm1.rows).toHaveLength(5);
    const cuttingRow = hm1.rows.find((r) => r.stationCode === "CUTTING")!;
    const monCell = cuttingRow.cells[1]!;
    expect(monCell.count).toBe(2); // Deduplicated OP-CUT-1 + OP-CUT-2
    expect(monCell.closedCount).toBe(1);
    expect(monCell.openCount).toBe(1);
    expect(hmLater.totalWeekIncidents).toBe(hm1.totalWeekIncidents);
  });

  it("Scenarios 9, 10, 15, 16 & Section 36: suggests location-aware recipients, detects cooldown, filters/sorts, builds Screen 06 links, and validates JSON import", () => {
    const doors = makeSeededDelayDoors(fixedNow);
    const dr576 = doors.find((d) => d.doorCode === "DR-000576")!; // quality_queue
    const dr575 = doors.find((d) => d.doorCode === "DR-000575")!; // interstation_queue FRAMES

    const qcRecip = suggestAlertRecipient(dr576);
    expect(qcRecip.targetStationCode).toBe("QUALITY_CHECK");
    expect(qcRecip.recipientAvailable).toBe(true);

    const queueRecip = suggestAlertRecipient(dr575);
    expect(queueRecip.targetStationCode).toBe("FRAMES");

    // Cooldown detection
    const recentAlert: DelayFollowUpAlertDto = {
      id: "a1",
      alertCode: "ALT-1",
      incidentCode: "STL-1",
      incidentKind: "STALE",
      doorCode: "DR-000575",
      orderCode: "ORD-2026-0059",
      targetStationCode: "FRAMES",
      targetRecipientLabelAr: queueRecip.targetRecipientLabelAr,
      recipientAvailable: true,
      messageAr: "تنبيه تجريبي",
      createdByName: "م. راشد القحطاني",
      createdByRole: "production_manager",
      deliveryMode: "SIMULATED_PROTOTYPE",
      status: "SIMULATED_SENT",
      cooldownOverrideConfirmed: false,
      source: "LIVE",
      createdAt: new Date(nowMs - 5 * 60_000).toISOString(),
    };
    const cd = checkAlertCooldown({
      alerts: [recentAlert],
      doorCode: "DR-000575",
      cooldownMinutes: 30,
      nowMs,
    });
    expect(cd.inCooldown).toBe(true);
    expect(cd.remainingMinutes).toBe(25);

    // Search + Filters
    const evaluated = evaluateDelayExceptions({
      doors,
      scanEvents: [],
      overrunIncidents: [],
      staleIncidents: [],
      alerts: [recentAlert],
      notes: [],
      config: DEFAULT_DELAY_CENTER_CONFIG,
      nowMs,
    });
    const onlyUnalertedStale = filterAndSortStaleCases(evaluated.staleCases, {
      ...DEFAULT_DELAYS_FILTERS,
      unalertedOnly: true,
    });
    expect(onlyUnalertedStale.some((c) => c.door.doorCode === "DR-000575")).toBe(false);

    const cuttingOverrun = filterAndSortOverrunCases(evaluated.overrunCases, {
      ...DEFAULT_DELAYS_FILTERS,
      stationFilter: "CUTTING",
      orderFilter: "ORD-2026-0058",
    });
    expect(cuttingOverrun.map((c) => c.door.doorCode)).toEqual(["DR-000571"]);

    // Screen 06 Deep link
    const link = buildOrderDetailDeepLink({
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000488",
      role: "production_manager",
    });
    expect(link).toBe(
      "/orders/ORD-2026-0042?doorId=DR-000488&tab=doors&role=production_manager"
    );

    // Invalid JSON rejected cleanly
    expect(validateDelaysImportJson("{not-valid").ok).toBe(false);
    expect(validateDelaysImportJson("{}").ok).toBe(false);
  });

  it("Sections 25 & 26: computes previous-week comparative counts and custom Riyadh date ranges cleanly", () => {
    const curWeek = buildRiyadhWeekDays(nowMs, 0);
    const prevWeek = buildRiyadhWeekDays(nowMs, -1);
    const curMonKey = curWeek.days[1]!.dayKey;
    const prevMonKey = prevWeek.days[1]!.dayKey;

    const incidents: DelayOverrunIncidentDto[] = [
      {
        id: "c1",
        incidentCode: "OVR-C1",
        doorCode: "DR-000571",
        orderCode: "ORD-2026-0058",
        customerName: "مدار البناء",
        operationId: "OP-C1",
        stationCode: "CUTTING",
        operatorName: "أحمد الحربي",
        isReworkOperation: false,
        expectedDurationMs: 12 * 60_000,
        startedAt: `${curMonKey}T08:00:00.000Z`,
        closedAt: null,
        finalOverrunMs: null,
        status: "OPEN",
        followUpStatus: "NEW",
        source: "LIVE",
      },
      {
        id: "c2",
        incidentCode: "OVR-C2",
        doorCode: "DR-000486",
        orderCode: "ORD-2026-0042",
        customerName: "مؤسسة الريان",
        operationId: "OP-C2",
        stationCode: "CUTTING",
        operatorName: "أ. سالم الدوسري",
        isReworkOperation: false,
        expectedDurationMs: 12 * 60_000,
        startedAt: `${curMonKey}T10:00:00.000Z`,
        closedAt: `${curMonKey}T10:06:00.000Z`,
        finalOverrunMs: 6 * 60_000,
        status: "CLOSED",
        followUpStatus: "FOLLOWED_UP",
        source: "SEEDED",
      },
      {
        id: "p1",
        incidentCode: "OVR-P1",
        doorCode: "DR-000464",
        orderCode: "ORD-2026-0039",
        customerName: "المدار الهندسية",
        operationId: "OP-P1",
        stationCode: "CUTTING",
        operatorName: "أحمد الحربي",
        isReworkOperation: false,
        expectedDurationMs: 12 * 60_000,
        startedAt: `${prevMonKey}T09:00:00.000Z`,
        closedAt: `${prevMonKey}T09:08:00.000Z`,
        finalOverrunMs: 8 * 60_000,
        status: "CLOSED",
        followUpStatus: "FOLLOWED_UP",
        source: "SEEDED",
      },
    ];

    const hm = buildOverrunHeatmapWeek({
      incidents,
      alerts: [],
      staleCases: [],
      nowMs,
      weekOffset: 0,
    });
    const cuttingMon = hm.rows.find((r) => r.stationCode === "CUTTING")!.cells[1]!;
    expect(cuttingMon.count).toBe(2);
    expect(cuttingMon.previousWeekCount).toBe(1);
    expect(cuttingMon.deltaFromPrevWeek).toBe(1);
    expect(hm.previousWeekTotalIncidents).toBe(1);

    // Custom 3-day window spanning Sunday..Tuesday of current week
    const customHm = buildOverrunHeatmapWeek({
      incidents,
      alerts: [],
      staleCases: [],
      nowMs,
      weekOffset: 0,
      customRange: {
        startKey: curWeek.days[0]!.dayKey,
        endKey: curWeek.days[2]!.dayKey,
      },
    });
    expect(customHm.isCustomRange).toBe(true);
    expect(customHm.days).toHaveLength(3);
    expect(customHm.totalWeekIncidents).toBe(2);
  });
});
