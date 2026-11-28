import { describe, expect, it } from "vitest";
import { DEFAULT_PRODUCTION_BOARD_CONFIG } from "@/domain/production-board/config";
import type { ProductionBoardDoorDto } from "@/domain/production-board/types";
import {
  buildStationExportPayload,
  computeStationOperationTimer,
  evaluateDoorEligibilityForStation,
  parseScanPayload,
  selectIncomingDoorsForStation,
  stopRequiresManagerApproval,
  validateStationImportJson,
} from "@/domain/station/engine";
import { buildSeededProductionBoardDoors } from "../prisma/seed-production-board";

function seededDoors(now: Date): ProductionBoardDoorDto[] {
  return buildSeededProductionBoardDoors(now).map((d, i) => ({
    ...d,
    id: `seed-${i + 1}`,
  }));
}

describe("SINDEAN Screen 11 — Industrial Cutting Station Domain Engine", () => {
  it("parses direct IDs, SINDEAN:DOOR QR payloads, Arabic-Indic digits, and rejects SINDEAN:ORDER & malformed payloads safely", () => {
    expect(parseScanPayload("DR-000521")).toEqual({
      kind: "DOOR",
      doorCode: "DR-000521",
      rawPayload: "DR-000521",
      format: "DIRECT",
    });

    expect(parseScanPayload("  sindean:door:dr-000522 \n")).toEqual({
      kind: "DOOR",
      doorCode: "DR-000522",
      rawPayload: "sindean:door:dr-000522",
      format: "QR_DOOR",
    });

    // Arabic-Indic numerals normalized cleanly
    expect(parseScanPayload("DR-٠٠٠٥٢١")).toEqual({
      kind: "DOOR",
      doorCode: "DR-000521",
      rawPayload: "DR-000521",
      format: "DIRECT",
    });

    // Scenario 6: Order QR rejected as ORDER_QR
    expect(parseScanPayload("SINDEAN:ORDER:ORD-2026-0042")).toEqual({
      kind: "ORDER_QR",
      orderCode: "ORD-2026-0042",
      rawPayload: "SINDEAN:ORDER:ORD-2026-0042",
    });

    // Empty & malformed/HTML inputs safely rejected
    expect(parseScanPayload("   ")).toEqual({ kind: "EMPTY" });
    const bad = parseScanPayload("<script>alert(1)</script>");
    expect(bad.kind).toBe("INVALID");
  });

  it("evaluates all eligibility & rejection scenarios (Scenarios 1, 4, 5, 6, 9, 10, 14, active conflict, ready door, wrong-station rework)", () => {
    const fixedNow = new Date("2026-11-24T12:00:00.000Z");
    const doors = seededDoors(fixedNow);

    // Scenario 1: DR-000521 waiting in Cutting Queue -> ELIGIBLE_NEW (non-rework)
    const s1 = evaluateDoorEligibilityForStation({
      rawInput: "DR-000521",
      stationCode: "CUTTING",
      allDoors: doors,
      boardConfig: DEFAULT_PRODUCTION_BOARD_CONFIG,
    });
    expect(s1.outcome).toBe("ELIGIBLE_NEW");
    if (s1.outcome === "ELIGIBLE_NEW") {
      expect(s1.door.doorCode).toBe("DR-000521");
      expect(s1.isRework).toBe(false);
      expect(s1.expectedDurationMs).toBe(12 * 60_000);
    }

    // Scenario 4: DR-000488 in AUTO_LINE -> REJECTED_WRONG_STATION with exact Arabic location
    const s4 = evaluateDoorEligibilityForStation({
      rawInput: "SINDEAN:DOOR:DR-000488",
      stationCode: "CUTTING",
      allDoors: doors,
      boardConfig: DEFAULT_PRODUCTION_BOARD_CONFIG,
    });
    expect(s4.outcome).toBe("REJECTED_WRONG_STATION");
    if (s4.outcome === "REJECTED_WRONG_STATION") {
      expect(s4.headlineAr).toBe("هذا الباب ليس لمحطتك");
      expect(s4.locationLabelAr).toBe("الخط الآلي");
    }

    // Scenario 5: Unknown door DR-999999 -> REJECTED_UNKNOWN
    const s5 = evaluateDoorEligibilityForStation({
      rawInput: "DR-999999",
      stationCode: "CUTTING",
      allDoors: doors,
      boardConfig: DEFAULT_PRODUCTION_BOARD_CONFIG,
    });
    expect(s5.outcome).toBe("REJECTED_UNKNOWN");
    if (s5.outcome === "REJECTED_UNKNOWN") {
      expect(s5.headlineAr).toBe("لم يتم العثور على الباب");
    }

    // Scenario 6: Order QR -> REJECTED_ORDER_QR
    const s6 = evaluateDoorEligibilityForStation({
      rawInput: "SINDEAN:ORDER:ORD-2026-0042",
      stationCode: "CUTTING",
      allDoors: doors,
      boardConfig: DEFAULT_PRODUCTION_BOARD_CONFIG,
    });
    expect(s6.outcome).toBe("REJECTED_ORDER_QR");

    // Ready door DR-000481 -> REJECTED_READY
    const readyRej = evaluateDoorEligibilityForStation({
      rawInput: "DR-000481",
      stationCode: "CUTTING",
      allDoors: doors,
      boardConfig: DEFAULT_PRODUCTION_BOARD_CONFIG,
    });
    expect(readyRej.outcome).toBe("REJECTED_READY");

    // Scenario 9: Cutting Rework DR-000529 -> ELIGIBLE_NEW with isRework=true
    const s9 = evaluateDoorEligibilityForStation({
      rawInput: "DR-000529",
      stationCode: "CUTTING",
      allDoors: doors,
      boardConfig: DEFAULT_PRODUCTION_BOARD_CONFIG,
    });
    expect(s9.outcome).toBe("ELIGIBLE_NEW");
    if (s9.outcome === "ELIGIBLE_NEW") {
      expect(s9.isRework).toBe(true);
    }

    // Rework for ANOTHER station (DR-000492 -> CLADDING) -> REJECTED_REWORK_OTHER_STATION
    const rwkOther = evaluateDoorEligibilityForStation({
      rawInput: "DR-000492",
      stationCode: "CUTTING",
      allDoors: doors,
      boardConfig: DEFAULT_PRODUCTION_BOARD_CONFIG,
    });
    expect(rwkOther.outcome).toBe("REJECTED_REWORK_OTHER_STATION");
    if (rwkOther.outcome === "REJECTED_REWORK_OTHER_STATION") {
      expect(rwkOther.correctStationLabelAr).toBe("التلبيس");
    }

    // Scenario 10: Re-scanning active door DR-000534 restores active operation without resetting!
    const s10 = evaluateDoorEligibilityForStation({
      rawInput: "DR-000534",
      stationCode: "CUTTING",
      allDoors: doors,
      activeTerminalDoorCode: "DR-000534",
      boardConfig: DEFAULT_PRODUCTION_BOARD_CONFIG,
    });
    expect(s10.outcome).toBe("ELIGIBLE_RESUME_ACTIVE");
    if (s10.outcome === "ELIGIBLE_RESUME_ACTIVE") {
      expect(s10.isStopped).toBe(false);
    }

    // Active terminal conflict: scanning DR-000521 while DR-000534 is active on terminal
    const conflict = evaluateDoorEligibilityForStation({
      rawInput: "DR-000521",
      stationCode: "CUTTING",
      allDoors: doors,
      activeTerminalDoorCode: "DR-000534",
      maxConcurrentOperations: 1,
      boardConfig: DEFAULT_PRODUCTION_BOARD_CONFIG,
    });
    expect(conflict.outcome).toBe("REJECTED_ACTIVE_CONFLICT");

    // Scenario 14: Incoming queue for CUTTING has >= 5 ORD-2026-0056 doors + rework DR-000529, zero active doors
    const incoming = selectIncomingDoorsForStation(doors, "CUTTING");
    expect(incoming.length).toBeGreaterThanOrEqual(6);
    expect(incoming.slice(0, 5).map((d) => d.doorCode)).toEqual([
      "DR-000521",
      "DR-000522",
      "DR-000523",
      "DR-000524",
      "DR-000525",
    ]);
    expect(incoming.some((d) => d.doorCode === "DR-000529" && d.isRework)).toBe(
      true
    );
    expect(incoming.some((d) => d.doorCode === "DR-000534")).toBe(false);
  });

  it("computes timestamp-driven active, warning, overrun, and frozen-on-stop timers accurately (Sections 15, 16, 20)", () => {
    const startMs = Date.parse("2026-11-24T10:00:00.000Z");

    // Normal (5 min / 12 min = 42%)
    const normal = computeStationOperationTimer({
      operation: {
        operationId: "OP-1",
        doorCode: "DR-000521",
        stationCode: "CUTTING",
        state: "RUNNING",
        enteredAt: new Date(startMs).toISOString(),
        startedAt: new Date(startMs).toISOString(),
        completedAt: null,
        expectedDurationMs: 12 * 60_000,
        accumulatedActiveMs: 0,
        activeStartedAt: new Date(startMs).toISOString(),
        operatorNames: ["أحمد الحربي"],
      },
      isStopped: false,
      activeStop: null,
      nowMs: startMs + 5 * 60_000,
    });
    expect(normal.timeBand).toBe("normal");
    expect(normal.formattedActive).toBe("00:05:00");
    expect(normal.progressPct).toBe(42);

    // Scenario 15: Overrun (15 min / 12 min = 125%, barWidthPct capped at 100%)
    const overrun = computeStationOperationTimer({
      operation: {
        operationId: "OP-1",
        doorCode: "DR-000521",
        stationCode: "CUTTING",
        state: "RUNNING",
        enteredAt: new Date(startMs).toISOString(),
        startedAt: new Date(startMs).toISOString(),
        completedAt: null,
        expectedDurationMs: 12 * 60_000,
        accumulatedActiveMs: 0,
        activeStartedAt: new Date(startMs).toISOString(),
        operatorNames: ["أحمد الحربي"],
      },
      isStopped: false,
      activeStop: null,
      nowMs: startMs + 15 * 60_000,
    });
    expect(overrun.timeBand).toBe("overrun");
    expect(overrun.progressPct).toBe(125);
    expect(overrun.barWidthPct).toBe(100);
    expect(overrun.overrunMinutes).toBe(3);

    // Stopped: activeMs strictly frozen at 4 min even 25 min later while stopDurationMs ticks to 25 min!
    const stopped = computeStationOperationTimer({
      operation: {
        operationId: "OP-2",
        doorCode: "DR-000491",
        stationCode: "CUTTING",
        state: "STOPPED",
        enteredAt: new Date(startMs).toISOString(),
        startedAt: new Date(startMs).toISOString(),
        completedAt: null,
        expectedDurationMs: 12 * 60_000,
        accumulatedActiveMs: 4 * 60_000,
        activeStartedAt: null,
        operatorNames: ["أحمد الحربي"],
      },
      isStopped: true,
      activeStop: {
        stopId: "STP-1",
        doorCode: "DR-000491",
        stationCode: "CUTTING",
        reasonCode: "MATERIAL_SHORTAGE",
        reasonAr: "نقص مادة",
        startedAt: new Date(startMs + 4 * 60_000).toISOString(),
        endedAt: null,
        recordedBy: "أحمد الحربي",
        resolvedBy: null,
        resolutionNoteAr: null,
      },
      nowMs: startMs + 29 * 60_000,
    });
    expect(stopped.activeMs).toBe(4 * 60_000);
    expect(stopped.formattedActive).toBe("00:04:00");
    expect(stopped.stopDurationMs).toBe(25 * 60_000);
    expect(stopped.formattedStopDuration).toBe("00:25:00");
    expect(
      stopRequiresManagerApproval({
        stopId: "STP-1",
        doorCode: "DR-000491",
        stationCode: "CUTTING",
        reasonCode: "MATERIAL_SHORTAGE",
        reasonAr: "نقص مادة",
        startedAt: new Date(startMs).toISOString(),
        endedAt: null,
        recordedBy: "أحمد الحربي",
        resolvedBy: null,
        resolutionNoteAr: null,
      })
    ).toBe(true);
  });

  it("exports valid Station JSON and strictly rejects corrupt or invalid import files", () => {
    const fixedNow = new Date("2026-11-24T12:00:00.000Z");
    const doors = seededDoors(fixedNow);
    const exported = buildStationExportPayload({
      stationCode: "CUTTING",
      operatorId: "OP-CUT-01",
      operatorName: "أحمد الحربي",
      doors,
      events: [],
      exportedAt: fixedNow.toISOString(),
    });

    expect(exported.schemaVersion).toBe("1.0.0");
    expect(exported.stationCode).toBe("CUTTING");
    expect(exported.doorUnits.length).toBeGreaterThan(0);

    // Round-trip validation passes
    const valid = validateStationImportJson(JSON.stringify(exported));
    expect(valid.ok).toBe(true);

    // Corrupt JSON rejected
    expect(validateStationImportJson("{broken").ok).toBe(false);
    // Invalid door ID rejected
    expect(
      validateStationImportJson(
        JSON.stringify({
          stationCode: "CUTTING",
          doorUnits: [{ doorCode: "INVALID-ID", locationKind: "interstation_queue" }],
        })
      ).ok
    ).toBe(false);
    // Invalid station rejected
    expect(
      validateStationImportJson(
        JSON.stringify({
          stationCode: "CUTTING",
          doorUnits: [
            {
              doorCode: "DR-009100",
              locationKind: "station",
              locationStation: "STATION_6_BOGUS",
            },
          ],
        })
      ).ok
    ).toBe(false);
  });
});
