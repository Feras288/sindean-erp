import {
  Prisma,
  type DelayAuditEvent,
  type DelayFollowUpAlert,
  type DelayFollowUpNote,
  type DelayOverrunIncident,
  type DelayScanEvent,
  type DelayStaleIncident,
} from "@prisma/client";
import { seedDelaysData } from "../../../prisma/seed-delays";
import { seedProductionBoardData } from "../../../prisma/seed-production-board";
import {
  DEFAULT_ALERT_COOLDOWN_MINUTES,
  DEFAULT_DELAY_CENTER_CONFIG,
  DEFAULT_DELAY_STATION_DURATIONS,
  DEFAULT_OVERRUN_SEVERITY_RULES,
  DEFAULT_STALE_SEVERITY_RULES,
  DEFAULT_STALE_THRESHOLD_HOURS,
  DELAYS_ROLES,
  MAX_STALE_THRESHOLD_HOURS,
  MIN_STALE_THRESHOLD_HOURS,
  NOTE_CATEGORY_OPTIONS,
  SHIFT_POLICY_NOTE_AR,
} from "@/domain/delays/config";
import {
  checkAlertCooldown,
  computeActiveOperationDurationMs,
  computeOverrunCrossedAtIso,
  computeOverrunDurationMs,
  describeDoorLocationAr,
  resolveDoorScanBasis,
  suggestAlertRecipient,
  validateDelaysImportJson,
} from "@/domain/delays/engine";
import {
  DELAYS_SCHEMA_VERSION,
  type DelayAuditEventDto,
  type DelayCenterConfigDto,
  type DelayDoorRecordDto,
  type DelayFollowUpAlertDto,
  type DelayFollowUpNoteDto,
  type DelayOverrunIncidentDto,
  type DelayScanEventDto,
  type DelayStaleIncidentDto,
  type DelaysRoleKey,
  type DelaysWorkspaceResponse,
  type FollowUpStatusKey,
  type NoteCategoryCode,
  type OverrunSeverityRules,
  type ScanBasisKind,
  type ScanTypeCode,
  type StaleSeverityRules,
} from "@/domain/delays/types";
import {
  DEFAULT_STATION_CONFIGS,
  getNextStationCode,
  PRODUCTION_STATIONS_ORDER,
  QUEUE_TARGET_LABEL_AR,
} from "@/domain/production-board/config";
import { parseImportedProductionJson } from "@/domain/production-board/engine";
import type {
  ProductionEventRecord,
  ProductionLocationKind,
  ProductionOperationRecord,
  ProductionStationCode,
  ProductionStopRecord,
} from "@/domain/production-board/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";
import { getProductionBoardWorkspace } from "./production-board-service";
import {
  casUpdateBoardDoor,
  ConcurrentDoorModificationError,
} from "./board-door-cas";

export class DelaysServiceError extends Error {
  statusCode: number;
  code?: string;
  meta?: Record<string, unknown>;
  constructor(
    message: string,
    statusCode = 400,
    code?: string,
    meta?: Record<string, unknown>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.meta = meta;
  }
}

/** P0-4: door writes from Screen 13 use the shared optimistic version lock. */
async function casDoorOrConflict(
  doorCode: string,
  expectedVersion: number,
  data: Parameters<typeof casUpdateBoardDoor>[2]
): Promise<void> {
  try {
    await casUpdateBoardDoor(doorCode, expectedVersion, data);
  } catch (err) {
    if (err instanceof ConcurrentDoorModificationError) {
      throw new DelaysServiceError(err.message, 409, err.code);
    }
    throw err;
  }
}

export type DelaysActionPayload =
  | {
      action: "UPDATE_SETTINGS";
      role: DelaysRoleKey;
      staleThresholdHours: number;
      alertCooldownMinutes?: number;
      stationExpectedDurations?: Partial<Record<ProductionStationCode, number>>;
      overrunSeverityRules?: Partial<OverrunSeverityRules>;
      staleSeverityRules?: Partial<StaleSeverityRules>;
      syncBoardStaleThreshold?: boolean;
      resetToDefaults?: boolean;
    }
  | {
      action: "SEND_STATION_ALERT";
      role: DelaysRoleKey;
      doorCode: string;
      incidentKind: "OVERRUN" | "STALE" | "BOTH";
      incidentCode?: string | null;
      targetStationCode?: ProductionStationCode | "QUALITY_CHECK" | null;
      targetRecipientLabelAr?: string;
      messageAr: string;
      confirmCooldownOverride?: boolean;
    }
  | {
      action: "ADD_FOLLOW_UP_NOTE";
      role: DelaysRoleKey;
      doorCode: string;
      incidentKind: "OVERRUN" | "STALE" | "BOTH" | "GENERAL";
      incidentCode?: string | null;
      categoryCode: NoteCategoryCode;
      textAr: string;
      followUpStatusAfter?: FollowUpStatusKey | null;
    }
  | {
      action: "UPDATE_FOLLOW_UP_STATUS";
      role: DelaysRoleKey;
      doorCode: string;
      incidentCode?: string | null;
      incidentKind: "OVERRUN" | "STALE" | "BOTH";
      followUpStatus: FollowUpStatusKey;
    }
  | {
      action: "SIM_RECORD_SCAN";
      role: DelaysRoleKey;
      doorCode: string;
      operatorName?: string;
      scanType?: ScanTypeCode;
      notesAr?: string;
    }
  | {
      action: "SIM_COMPLETE_OVERRUN_OP";
      role: DelaysRoleKey;
      doorCode: string;
      operatorName?: string;
    }
  | {
      action: "SIM_TOGGLE_STOP_DOOR";
      role: DelaysRoleKey;
      doorCode: string;
      reasonAr?: string;
    }
  | {
      action: "IMPORT_JSON";
      role: DelaysRoleKey;
      rawJson: string;
    }
  | {
      action: "RESET_DEMO_DATA";
      role: DelaysRoleKey;
    };

let activeDelaysSeedPromise: Promise<void> | null = null;

async function ensureDelaysSeededSafe(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeDelaysSeedPromise) {
    await activeDelaysSeedPromise;
    return;
  }

  const [cfgCount, incCount] = await Promise.all([
    prisma.delayCenterConfig.count(),
    prisma.delayOverrunIncident.count(),
  ]);
  if (cfgCount > 0 && incCount > 0) return;

  activeDelaysSeedPromise = seedDelaysData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeDelaysSeedPromise = null;
    });
  await activeDelaysSeedPromise;
}

function makeCode(prefix: string): string {
  const rnd = Math.floor(Math.random() * 9000 + 1000);
  return `${prefix}-${Date.now().toString().slice(-6)}-${rnd}`;
}

function mapScanRow(r: DelayScanEvent): DelayScanEventDto {
  return {
    id: r.id,
    scanCode: r.scanCode,
    doorCode: r.doorCode,
    orderCode: r.orderCode,
    stationCode: r.stationCode as DelayScanEventDto["stationCode"],
    locationLabelAr: r.locationLabelAr,
    operatorId: r.operatorId,
    operatorName: r.operatorName,
    scanType: (r.scanType || "LOCATION_VERIFY") as ScanTypeCode,
    sourceScreen: r.sourceScreen,
    notesAr: r.notesAr,
    scannedAt: r.scannedAt.toISOString(),
    source: r.source as DelayScanEventDto["source"],
  };
}

function mapOverrunRow(r: DelayOverrunIncident): DelayOverrunIncidentDto {
  return {
    id: r.id,
    incidentCode: r.incidentCode,
    doorCode: r.doorCode,
    orderCode: r.orderCode,
    customerName: r.customerName,
    operationId: r.operationId,
    stationCode: r.stationCode as ProductionStationCode,
    operatorName: r.operatorName,
    isReworkOperation: r.isReworkOperation,
    expectedDurationMs: r.expectedDurationMs,
    startedAt: r.startedAt.toISOString(),
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    finalOverrunMs: r.finalOverrunMs,
    status: r.status as DelayOverrunIncidentDto["status"],
    followUpStatus: r.followUpStatus as FollowUpStatusKey,
    source: r.source as DelayOverrunIncidentDto["source"],
  };
}

function mapStaleRow(r: DelayStaleIncident): DelayStaleIncidentDto {
  return {
    id: r.id,
    incidentCode: r.incidentCode,
    doorCode: r.doorCode,
    orderCode: r.orderCode,
    locationKind: r.locationKind as ProductionLocationKind,
    locationStation: r.locationStation as ProductionStationCode | null,
    locationLabelAr: r.locationLabelAr,
    lastScanAt: r.lastScanAt ? r.lastScanAt.toISOString() : null,
    basisKind: r.basisKind as ScanBasisKind,
    thresholdHoursAtCreation: r.thresholdHoursAtCreation,
    startedAt: r.startedAt.toISOString(),
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    closedReasonAr: r.closedReasonAr,
    status: r.status as DelayStaleIncidentDto["status"],
    followUpStatus: r.followUpStatus as FollowUpStatusKey,
    source: r.source as DelayStaleIncidentDto["source"],
  };
}

function mapAlertRow(r: DelayFollowUpAlert): DelayFollowUpAlertDto {
  return {
    id: r.id,
    alertCode: r.alertCode,
    incidentCode: r.incidentCode,
    incidentKind: r.incidentKind as DelayFollowUpAlertDto["incidentKind"],
    doorCode: r.doorCode,
    orderCode: r.orderCode,
    targetStationCode: r.targetStationCode as DelayFollowUpAlertDto["targetStationCode"],
    targetRecipientLabelAr: r.targetRecipientLabelAr,
    recipientAvailable: r.recipientAvailable,
    messageAr: r.messageAr,
    createdByName: r.createdByName,
    createdByRole: r.createdByRole,
    deliveryMode: "SIMULATED_PROTOTYPE",
    status: "SIMULATED_SENT",
    cooldownOverrideConfirmed: r.cooldownOverrideConfirmed,
    source: r.source as DelayFollowUpAlertDto["source"],
    createdAt: r.createdAt.toISOString(),
  };
}

function mapNoteRow(r: DelayFollowUpNote): DelayFollowUpNoteDto {
  return {
    id: r.id,
    noteCode: r.noteCode,
    incidentCode: r.incidentCode,
    incidentKind: r.incidentKind as DelayFollowUpNoteDto["incidentKind"],
    doorCode: r.doorCode,
    orderCode: r.orderCode,
    categoryCode: r.categoryCode as NoteCategoryCode,
    categoryLabelAr: r.categoryLabelAr,
    textAr: r.textAr,
    authorName: r.authorName,
    authorRole: r.authorRole,
    followUpStatusAfter: r.followUpStatusAfter
      ? (r.followUpStatusAfter as FollowUpStatusKey)
      : null,
    source: r.source as DelayFollowUpNoteDto["source"],
    createdAt: r.createdAt.toISOString(),
  };
}

function mapAuditRow(r: DelayAuditEvent): DelayAuditEventDto {
  return {
    id: r.id,
    eventCode: r.eventCode,
    eventType: r.eventType,
    doorCode: r.doorCode,
    orderCode: r.orderCode,
    incidentCode: r.incidentCode,
    titleAr: r.titleAr,
    descriptionAr: r.descriptionAr,
    actorName: r.actorName,
    actorRole: r.actorRole,
    details:
      r.detailsJson && typeof r.detailsJson === "object"
        ? (r.detailsJson as Record<string, unknown>)
        : null,
    source: r.source as DelayAuditEventDto["source"],
    occurredAt: r.occurredAt.toISOString(),
  };
}

async function loadDelayCenterConfig(): Promise<DelayCenterConfigDto> {
  const [row, boardCfg] = await Promise.all([
    prisma.delayCenterConfig.findUnique({ where: { id: "singleton" } }),
    prisma.productionBoardConfig.findUnique({ where: { id: "singleton" } }),
  ]);

  const boardStaleHours = boardCfg?.staleThresholdHours ?? 48;
  if (!row) {
    return {
      ...DEFAULT_DELAY_CENTER_CONFIG,
      productionBoardStaleThresholdHours: boardStaleHours,
    };
  }

  const rawOverrunRules = (row.overrunSeverityRulesJson ?? {}) as Partial<OverrunSeverityRules>;
  const rawStaleRules = (row.staleSeverityRulesJson ?? {}) as Partial<StaleSeverityRules>;
  const rawDurations = (row.stationExpectedDurationsJson ?? {}) as Partial<
    Record<ProductionStationCode, number>
  >;

  const mergedDurations: Record<ProductionStationCode, number> = {
    ...DEFAULT_DELAY_STATION_DURATIONS,
  };
  for (const st of PRODUCTION_STATIONS_ORDER) {
    const val = rawDurations[st];
    if (typeof val === "number" && val >= 3 && val <= 240) {
      mergedDurations[st] = Math.round(val);
    }
  }

  return {
    staleThresholdHours: Math.max(
      MIN_STALE_THRESHOLD_HOURS,
      Math.min(MAX_STALE_THRESHOLD_HOURS, row.staleThresholdHours || DEFAULT_STALE_THRESHOLD_HOURS)
    ),
    alertCooldownMinutes: Math.max(
      1,
      Math.min(240, row.alertCooldownMinutes || DEFAULT_ALERT_COOLDOWN_MINUTES)
    ),
    shiftPolicyMode: "CONTINUOUS_24H",
    shiftPolicyNoteAr: SHIFT_POLICY_NOTE_AR,
    overrunSeverityRules: {
      ...DEFAULT_OVERRUN_SEVERITY_RULES,
      ...rawOverrunRules,
    },
    staleSeverityRules: {
      ...DEFAULT_STALE_SEVERITY_RULES,
      ...rawStaleRules,
    },
    stationExpectedDurations: mergedDurations,
    productionBoardStaleThresholdHours: boardStaleHours,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Reconciles live active operations & scan inactivity against persisted incident registries:
 * - Guarantees EXACTLY ONE `DelayOverrunIncident` per `operationId` (NEVER duplicates on refresh/tick!).
 * - Automatically marks stopped overruns as `OPEN_STOPPED` (with frozen overrun snapshot).
 * - Automatically closes open overrun incidents whose operations completed on Screen 10 / 11 (preserving history!).
 * - Opens/closes `DelayStaleIncident` cleanly when doors cross or recover via a real scan.
 */
async function reconcileLiveIncidents(
  doors: DelayDoorRecordDto[],
  scanEvents: DelayScanEventDto[],
  config: DelayCenterConfigDto,
  nowMs: number
): Promise<void> {
  const existingOverruns = await prisma.delayOverrunIncident.findMany({
    where: { status: { in: ["OPEN", "OPEN_STOPPED"] } },
  });
  const openOverrunByOp = new Map(existingOverruns.map((r) => [r.operationId, r]));
  const activeOverrunOpIds = new Set<string>();

  for (const door of doors) {
    if (door.delivered || door.locationKind !== "station" || !door.locationStation || !door.currentOperation) {
      continue;
    }
    const op = door.currentOperation;
    if (op.state === "COMPLETED") continue;

    const activeMs = computeActiveOperationDurationMs(op, door.isStopped, nowMs);
    const expectedMs =
      op.expectedDurationMs > 0
        ? op.expectedDurationMs
        : (config.stationExpectedDurations[door.locationStation] ?? 15) * 60_000;
    const overrunMs = computeOverrunDurationMs(activeMs, expectedMs);

    if (overrunMs > 0) {
      activeOverrunOpIds.add(op.operationId);
      const desiredStatus = door.isStopped ? "OPEN_STOPPED" : "OPEN";
      const existing = openOverrunByOp.get(op.operationId);

      if (!existing) {
        const crossedAtIso = computeOverrunCrossedAtIso(op, door.isStopped, nowMs);
        await prisma.delayOverrunIncident
          .upsert({
            where: { operationId: op.operationId },
            update: {
              status: desiredStatus,
              finalOverrunMs: door.isStopped ? overrunMs : null,
            },
            create: {
              incidentCode: makeCode("OVR"),
              doorCode: door.doorCode,
              orderCode: door.orderCode,
              customerName: door.customerName,
              operationId: op.operationId,
              stationCode: door.locationStation,
              operatorName: op.operatorNames[0] ?? null,
              isReworkOperation: door.isRework,
              expectedDurationMs: expectedMs,
              startedAt: new Date(crossedAtIso),
              closedAt: null,
              finalOverrunMs: door.isStopped ? overrunMs : null,
              status: desiredStatus,
              followUpStatus: "NEW",
              source: "LIVE",
            },
          })
          .catch(() => undefined);
      } else if (existing.status !== desiredStatus) {
        await prisma.delayOverrunIncident.update({
          where: { id: existing.id },
          data: {
            status: desiredStatus,
            finalOverrunMs: door.isStopped ? overrunMs : null,
          },
        });
      }
    }
  }

  // Close open overrun incidents whose operation is no longer active (completed on Screen 10 / 11)
  const doorByCode = new Map(doors.map((d) => [d.doorCode, d]));
  for (const openInc of existingOverruns) {
    if (activeOverrunOpIds.has(openInc.operationId)) continue;
    const door = doorByCode.get(openInc.doorCode);
    // Find completed event matching station to preserve exact historical overrun
    const doneEvt = door?.events
      .slice()
      .reverse()
      .find(
        (e) =>
          e.type === "OPERATION_COMPLETED" && e.stationCode === openInc.stationCode
      );
    const computedFinalMs =
      openInc.finalOverrunMs ??
      (doneEvt && typeof doneEvt.varianceMinutes === "number" && doneEvt.varianceMinutes > 0
        ? doneEvt.varianceMinutes * 60_000
        : Math.max(60_000, nowMs - openInc.startedAt.getTime()));

    await prisma.delayOverrunIncident.update({
      where: { id: openInc.id },
      data: {
        status: "CLOSED",
        closedAt: doneEvt?.endedAt ? new Date(doneEvt.endedAt) : new Date(nowMs),
        finalOverrunMs: computedFinalMs,
      },
    });
  }

  // Reconcile open Stale incidents (close if door became ready/delivered OR received a fresh scan within threshold!)
  const openStales = await prisma.delayStaleIncident.findMany({
    where: { status: "OPEN" },
  });
  const openStaleByDoor = new Map(openStales.map((s) => [s.doorCode, s]));
  const thresholdMs = config.staleThresholdHours * 3_600_000;

  const scansByDoor = new Map<string, DelayScanEventDto[]>();
  for (const s of scanEvents) {
    const arr = scansByDoor.get(s.doorCode) ?? [];
    arr.push(s);
    scansByDoor.set(s.doorCode, arr);
  }

  for (const door of doors) {
    const existingOpen = openStaleByDoor.get(door.doorCode);
    if (door.delivered || door.locationKind === "ready" || door.locationKind === "delivered") {
      if (existingOpen) {
        await prisma.delayStaleIncident.update({
          where: { id: existingOpen.id },
          data: {
            status: "CLOSED",
            closedAt: new Date(nowMs),
            closedReasonAr: "أكمل الباب فحص الجودة وأصبح جاهزاً للتسليم.",
          },
        });
      }
      continue;
    }

    const scanInfo = resolveDoorScanBasis(door, scansByDoor.get(door.doorCode) ?? []);
    const basisMs = Date.parse(scanInfo.basisTimestamp);
    const inactivityMs = Number.isFinite(basisMs) ? Math.max(0, nowMs - basisMs) : 0;
    const isStaleNow = inactivityMs > thresholdMs;

    if (isStaleNow && !existingOpen) {
      await prisma.delayStaleIncident
        .create({
          data: {
            incidentCode: makeCode("STL"),
            doorCode: door.doorCode,
            orderCode: door.orderCode,
            locationKind: door.locationKind,
            locationStation: door.locationStation,
            locationLabelAr: describeDoorLocationAr(door),
            lastScanAt: scanInfo.lastScanAt ? new Date(scanInfo.lastScanAt) : null,
            basisKind: scanInfo.basisKind,
            thresholdHoursAtCreation: config.staleThresholdHours,
            startedAt: new Date(basisMs + thresholdMs),
            closedAt: null,
            closedReasonAr: null,
            status: "OPEN",
            followUpStatus: "NEW",
            source: "LIVE",
          },
        })
        .catch(() => undefined);
    } else if (!isStaleNow && existingOpen) {
      // Only auto-close stale incident when a newer scan happened OR door exited threshold due to scan/policy
      const hadNewScan =
        scanInfo.lastScanAt &&
        (!existingOpen.lastScanAt ||
          Date.parse(scanInfo.lastScanAt) > existingOpen.lastScanAt.getTime());
      await prisma.delayStaleIncident.update({
        where: { id: existingOpen.id },
        data: {
          status: "CLOSED",
          closedAt: new Date(nowMs),
          closedReasonAr: hadNewScan
            ? "أُغلق الركود بعد تسجيل حدث مسح فعلي جديد للباب."
            : `خرج الباب من نطاق الركود بعد تحديث عتبة الركود إلى ${config.staleThresholdHours} ساعات.`,
        },
      });
    }
  }
}

export async function getDelaysWorkspace(
  role: DelaysRoleKey
): Promise<DelaysWorkspaceResponse> {
  const roleMeta = DELAYS_ROLES[role] ?? DELAYS_ROLES.production_manager;

  // Fetch canonical Production Board doors (ensures Screen 10 seeded + live WorkOrder sync!)
  const boardWs = await getProductionBoardWorkspace(
    roleMeta.canViewCenter ? "production_manager" : role
  );
  await ensureDelaysSeededSafe();
  const config = await loadDelayCenterConfig();
  const nowMs = Date.now();

  // STRICT SERVER-SIDE RBAC ISOLATION: External roles NEVER receive shop-floor exception data!
  if (!roleMeta.canViewCenter) {
    return {
      schemaVersion: DELAYS_SCHEMA_VERSION,
      generatedAt: new Date(nowMs).toISOString(),
      role: roleMeta.key,
      restrictedExternalRole: true,
      config,
      doors: [],
      scanEvents: [],
      overrunIncidents: [],
      staleIncidents: [],
      alerts: [],
      notes: [],
      auditEvents: [],
      availableOrders: [],
    };
  }

  // Merge StationTerminalEvent scans (from Screen 11 live scans!) with DelayScanEvent so Screen 11 -> Screen 13 is 100% live!
  const [rawScans, rawStationEvents] = await Promise.all([
    prisma.delayScanEvent.findMany({
      orderBy: { scannedAt: "desc" },
      take: 300,
    }),
    prisma.stationTerminalEvent.findMany({
      where: {
        doorCode: { not: null },
        eventType: {
          in: [
            "OPERATION_STARTED",
            "OPERATION_COMPLETED",
            "REWORK_STARTED",
            "REWORK_COMPLETED",
            "OPERATION_RESUMED",
          ],
        },
      },
      orderBy: { occurredAt: "desc" },
      take: 150,
    }),
  ]);

  const scanEvents: DelayScanEventDto[] = rawScans.map(mapScanRow);
  const existingScanCodes = new Set(scanEvents.map((s) => s.scanCode));

  for (const ste of rawStationEvents) {
    if (!ste.doorCode || existingScanCodes.has(`STE-${ste.eventCode}`)) continue;
    const stCode = ste.stationCode as ProductionStationCode;
    const stName = DEFAULT_STATION_CONFIGS[stCode]?.nameAr ?? ste.stationCode;
    scanEvents.push({
      id: ste.id,
      scanCode: `STE-${ste.eventCode}`,
      doorCode: ste.doorCode,
      orderCode: ste.orderCode ?? "—",
      stationCode: stCode,
      locationLabelAr: `محطة ${stName}`,
      operatorId: ste.operatorId,
      operatorName: ste.operatorName,
      scanType:
        ste.eventType === "OPERATION_COMPLETED" || ste.eventType === "REWORK_COMPLETED"
          ? "OPERATION_COMPLETE"
          : "OPERATION_START",
      sourceScreen: "11-station",
      notesAr: `حدث مسح حي من شاشة المحطة (${ste.eventType}).`,
      scannedAt: ste.occurredAt.toISOString(),
      source: ste.source === "SEEDED" ? "SEEDED" : "LIVE",
    });
  }

  const doors: DelayDoorRecordDto[] = boardWs.doors.map((d) => ({
    ...d,
    lastScanAt: d.lastScanAt ?? null,
  }));

  await reconcileLiveIncidents(doors, scanEvents, config, nowMs);

  const [overrunRows, staleRows, alertRows, noteRows, auditRows] =
    await Promise.all([
      prisma.delayOverrunIncident.findMany({
        orderBy: { startedAt: "desc" },
        take: 400,
      }),
      prisma.delayStaleIncident.findMany({
        orderBy: { startedAt: "desc" },
        take: 250,
      }),
      prisma.delayFollowUpAlert.findMany({
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      prisma.delayFollowUpNote.findMany({
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      prisma.delayAuditEvent.findMany({
        orderBy: { occurredAt: "desc" },
        take: 200,
      }),
    ]);

  return {
    schemaVersion: DELAYS_SCHEMA_VERSION,
    generatedAt: new Date(nowMs).toISOString(),
    role: roleMeta.key,
    restrictedExternalRole: false,
    config,
    doors,
    scanEvents,
    overrunIncidents: overrunRows.map(mapOverrunRow),
    staleIncidents: staleRows.map(mapStaleRow),
    alerts: alertRows.map(mapAlertRow),
    notes: noteRows.map(mapNoteRow),
    auditEvents: auditRows.map(mapAuditRow),
    availableOrders: boardWs.availableOrders,
  };
}

export async function executeDelaysAction(
  payload: DelaysActionPayload
): Promise<{
  workspace: DelaysWorkspaceResponse;
  messageAr: string;
  affectedDoorCode?: string;
  alertCode?: string;
  noteCode?: string;
}> {
  const roleMeta = DELAYS_ROLES[payload.role];
  if (!roleMeta) {
    throw new DelaysServiceError("دور المستخدم غير صالح.", 400);
  }
  if (!roleMeta.canViewCenter) {
    throw new DelaysServiceError(
      "غير مصرح لهذا الدور بالوصول إلى مركز المتأخرات والركود التشغيلي.",
      403,
      "FORBIDDEN_ROLE"
    );
  }

  await ensureDelaysSeededSafe();
  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();

  const logAudit = async (params: {
    eventType: string;
    doorCode?: string | null;
    orderCode?: string | null;
    incidentCode?: string | null;
    titleAr: string;
    descriptionAr: string;
    details?: Record<string, unknown> | null;
  }) => {
    await prisma.delayAuditEvent.create({
      data: {
        eventCode: makeCode("DAUD"),
        eventType: params.eventType,
        doorCode: params.doorCode ?? null,
        orderCode: params.orderCode ?? null,
        incidentCode: params.incidentCode ?? null,
        titleAr: params.titleAr,
        descriptionAr: params.descriptionAr,
        actorName: roleMeta.actorName,
        actorRole: roleMeta.key,
        detailsJson: params.details
          ? (params.details as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        source: "LIVE",
        occurredAt: now,
      },
    });
  };

  switch (payload.action) {
    case "RESET_DEMO_DATA": {
      if (!roleMeta.canRunSimTools) {
        throw new DelaysServiceError(
          "إعادة ضبط بيانات العرض مخصصة لمدير الإنتاج أو مدير المصنع فقط.",
          403,
          "FORBIDDEN_ACTION"
        );
      }
      await seedProductionBoardData(prisma, true);
      await seedDelaysData(prisma, true, now);
      const workspace = await getDelaysWorkspace(payload.role);
      return {
        workspace,
        messageAr:
          "تمت استعادة بيانات العرض المرجعية لمركز المتأخرات والركود بنجاح (مع الحفاظ على أوامر التشغيل الحية).",
      };
    }

    case "UPDATE_SETTINGS": {
      if (!roleMeta.canEditSettings) {
        throw new DelaysServiceError(
          "تعديل عتبة الركود وإعدادات السياسة مخصص لمدير الإنتاج أو مدير المصنع فقط.",
          403,
          "FORBIDDEN_SETTINGS"
        );
      }

      const current = await loadDelayCenterConfig();
      const nextThreshold = payload.resetToDefaults
        ? DEFAULT_STALE_THRESHOLD_HOURS
        : Number(payload.staleThresholdHours);

      if (
        !Number.isFinite(nextThreshold) ||
        nextThreshold < MIN_STALE_THRESHOLD_HOURS ||
        nextThreshold > MAX_STALE_THRESHOLD_HOURS
      ) {
        throw new DelaysServiceError(
          `عتبة الركود يجب أن تكون بين ${MIN_STALE_THRESHOLD_HOURS} و ${MAX_STALE_THRESHOLD_HOURS} ساعة (لا يُقبل الصفر أو القيم السالبة).`,
          400,
          "INVALID_THRESHOLD"
        );
      }

      const roundedThreshold = Math.round(nextThreshold);
      const nextCooldown = payload.resetToDefaults
        ? DEFAULT_ALERT_COOLDOWN_MINUTES
        : typeof payload.alertCooldownMinutes === "number" &&
            payload.alertCooldownMinutes >= 1 &&
            payload.alertCooldownMinutes <= 240
          ? Math.round(payload.alertCooldownMinutes)
          : current.alertCooldownMinutes;

      const nextDurations = payload.resetToDefaults
        ? { ...DEFAULT_DELAY_STATION_DURATIONS }
        : { ...current.stationExpectedDurations };
      if (!payload.resetToDefaults && payload.stationExpectedDurations) {
        for (const st of PRODUCTION_STATIONS_ORDER) {
          const v = payload.stationExpectedDurations[st];
          if (typeof v === "number" && v >= 3 && v <= 240) {
            nextDurations[st] = Math.round(v);
          }
        }
      }

      const rawOvr = payload.overrunSeverityRules;
      const nextOverrunRules: OverrunSeverityRules = payload.resetToDefaults
        ? { ...DEFAULT_OVERRUN_SEVERITY_RULES }
        : {
            criticalPct: Math.max(
              20,
              Math.min(500, Math.round(Number(rawOvr?.criticalPct ?? current.overrunSeverityRules.criticalPct) || 100))
            ),
            criticalMinutes: Math.max(
              2,
              Math.min(240, Math.round(Number(rawOvr?.criticalMinutes ?? current.overrunSeverityRules.criticalMinutes) || 15))
            ),
            highPct: Math.max(
              10,
              Math.min(400, Math.round(Number(rawOvr?.highPct ?? current.overrunSeverityRules.highPct) || 50))
            ),
            highMinutes: Math.max(
              1,
              Math.min(180, Math.round(Number(rawOvr?.highMinutes ?? current.overrunSeverityRules.highMinutes) || 8))
            ),
            stoppedEscalationBoost:
              typeof rawOvr?.stoppedEscalationBoost === "boolean"
                ? rawOvr.stoppedEscalationBoost
                : current.overrunSeverityRules.stoppedEscalationBoost,
          };

      const rawStl = payload.staleSeverityRules;
      const nextStaleRules: StaleSeverityRules = payload.resetToDefaults
        ? { ...DEFAULT_STALE_SEVERITY_RULES }
        : {
            criticalOverThresholdHours: Math.max(
              2,
              Math.min(168, Math.round(Number(rawStl?.criticalOverThresholdHours ?? current.staleSeverityRules.criticalOverThresholdHours) || 8))
            ),
            highOverThresholdHours: Math.max(
              1,
              Math.min(120, Math.round(Number(rawStl?.highOverThresholdHours ?? current.staleSeverityRules.highOverThresholdHours) || 2))
            ),
            stoppedEscalationBoost:
              typeof rawStl?.stoppedEscalationBoost === "boolean"
                ? rawStl.stoppedEscalationBoost
                : current.staleSeverityRules.stoppedEscalationBoost,
          };

      await prisma.delayCenterConfig.upsert({
        where: { id: "singleton" },
        update: {
          staleThresholdHours: roundedThreshold,
          alertCooldownMinutes: nextCooldown,
          overrunSeverityRulesJson:
            nextOverrunRules as unknown as Prisma.InputJsonValue,
          staleSeverityRulesJson:
            nextStaleRules as unknown as Prisma.InputJsonValue,
          stationExpectedDurationsJson:
            nextDurations as unknown as Prisma.InputJsonValue,
        },
        create: {
          id: "singleton",
          staleThresholdHours: roundedThreshold,
          alertCooldownMinutes: nextCooldown,
          shiftPolicyMode: "CONTINUOUS_24H",
          overrunSeverityRulesJson:
            nextOverrunRules as unknown as Prisma.InputJsonValue,
          staleSeverityRulesJson:
            nextStaleRules as unknown as Prisma.InputJsonValue,
          stationExpectedDurationsJson:
            nextDurations as unknown as Prisma.InputJsonValue,
        },
      });

      if (payload.syncBoardStaleThreshold) {
        await prisma.productionBoardConfig
          .update({
            where: { id: "singleton" },
            data: { staleThresholdHours: roundedThreshold },
          })
          .catch(() => undefined);
      }

      await logAudit({
        eventType: "STALE_POLICY_UPDATED",
        titleAr: payload.resetToDefaults
          ? "استعادة إعدادات الركود الافتراضية (4 ساعات)"
          : `تعديل عتبة الركود من ${current.staleThresholdHours} إلى ${roundedThreshold} ساعات`,
        descriptionAr:
          "تمت إعادة احتساب قائمة الأبواب الراكدة ومؤشرات الخطورة دون المساس بأوقات المسح الأصلية أو الحوادث التاريخية.",
        details: {
          previousThresholdHours: current.staleThresholdHours,
          nextThresholdHours: roundedThreshold,
          alertCooldownMinutes: nextCooldown,
          syncedToBoard: Boolean(payload.syncBoardStaleThreshold),
        },
      });

      const workspace = await getDelaysWorkspace(payload.role);
      return {
        workspace,
        messageAr: payload.resetToDefaults
          ? "تمت استعادة الإعدادات الافتراضية (عتبة الركود 4 ساعات، التهدئة 30 دقيقة)."
          : `تم تحديث عتبة الركود إلى ${roundedThreshold} ساعات وإعادة احتساب الحالات دون تغيير أوقات المسح الأصلية.`,
      };
    }

    case "SEND_STATION_ALERT": {
      if (!roleMeta.canSendAlert) {
        throw new DelaysServiceError(
          "إرسال تنبيهات المحطات مخصص لمدير الإنتاج أو مدير المصنع فقط.",
          403,
          "FORBIDDEN_ALERT"
        );
      }

      const trimmedMsg = payload.messageAr?.trim();
      if (!trimmedMsg) {
        throw new DelaysServiceError("يرجى إدخال نص تنبيه واضح قبل الإرسال.", 400);
      }

      const doorRow = await prisma.productionBoardDoor.findUnique({
        where: { doorCode: payload.doorCode },
      });
      if (!doorRow) {
        throw new DelaysServiceError(`الباب ${payload.doorCode} غير موجود.`, 404);
      }

      const config = await loadDelayCenterConfig();
      const recentAlertsRows = await prisma.delayFollowUpAlert.findMany({
        where: { doorCode: payload.doorCode },
        orderBy: { createdAt: "desc" },
        take: 10,
      });
      const cooldown = checkAlertCooldown({
        alerts: recentAlertsRows.map(mapAlertRow),
        doorCode: payload.doorCode,
        cooldownMinutes: config.alertCooldownMinutes,
        nowMs,
      });

      // STRICT COOLDOWN GUARD (Section 19 & Scenario 10): Require explicit confirmation before repeating within cooldown!
      if (cooldown.inCooldown && !payload.confirmCooldownOverride) {
        throw new DelaysServiceError(
          `سُجل تنبيه سابق لهذا الباب قبل ${cooldown.minutesSinceLast ?? 0} دقيقة (فترة التهدئة ${cooldown.cooldownMinutes} دقيقة). يلزم تأكيد صريح لتكرار التنبيه.`,
          409,
          "ALERT_COOLDOWN_ACTIVE",
          {
            lastAlert: cooldown.lastAlert,
            minutesSinceLast: cooldown.minutesSinceLast,
            remainingMinutes: cooldown.remainingMinutes,
            cooldownMinutes: cooldown.cooldownMinutes,
          }
        );
      }

      const ws = await getDelaysWorkspace(payload.role);
      const doorDto = ws.doors.find((d) => d.doorCode === payload.doorCode);
      const suggested = doorDto ? suggestAlertRecipient(doorDto) : null;

      const targetLabel =
        payload.targetRecipientLabelAr?.trim() ||
        suggested?.targetRecipientLabelAr ||
        "جهة متابعة تجريبية";
      const targetStation =
        payload.targetStationCode !== undefined
          ? payload.targetStationCode
          : (suggested?.targetStationCode ?? null);

      const alertCode = makeCode("ALT");
      await prisma.delayFollowUpAlert.create({
        data: {
          alertCode,
          incidentCode: payload.incidentCode ?? null,
          incidentKind: payload.incidentKind,
          doorCode: doorRow.doorCode,
          orderCode: doorRow.orderCode,
          targetStationCode: targetStation,
          targetRecipientLabelAr: targetLabel,
          recipientAvailable: suggested?.recipientAvailable ?? true,
          messageAr: trimmedMsg,
          createdByName: roleMeta.actorName,
          createdByRole: roleMeta.key,
          deliveryMode: "SIMULATED_PROTOTYPE",
          status: "SIMULATED_SENT",
          cooldownOverrideConfirmed: Boolean(
            cooldown.inCooldown && payload.confirmCooldownOverride
          ),
          source: "LIVE",
          createdAt: now,
        },
      });

      // Update administrative follow-up status only (NEVER modifies door station, state, or lastScanAt!)
      if (payload.incidentCode) {
        await prisma.delayOverrunIncident
          .updateMany({
            where: { incidentCode: payload.incidentCode, followUpStatus: "NEW" },
            data: { followUpStatus: "AWAITING_STATION" },
          })
          .catch(() => undefined);
        await prisma.delayStaleIncident
          .updateMany({
            where: { incidentCode: payload.incidentCode, followUpStatus: "NEW" },
            data: { followUpStatus: "AWAITING_STATION" },
          })
          .catch(() => undefined);
      }

      await logAudit({
        eventType: "ALERT_SIMULATED",
        doorCode: doorRow.doorCode,
        orderCode: doorRow.orderCode,
        incidentCode: payload.incidentCode ?? null,
        titleAr: `تمت محاكاة إرسال تنبيه للباب ${doorRow.doorCode}`,
        descriptionAr: `المستلم المستهدف: ${targetLabel}. (تنبيه تجريبي مسجل محلياً — لم تتغير حالة الباب الإنتاجية أو وقت آخر مسح).`,
        details: {
          alertCode,
          incidentKind: payload.incidentKind,
          cooldownOverride: Boolean(
            cooldown.inCooldown && payload.confirmCooldownOverride
          ),
        },
      });

      const workspace = await getDelaysWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: doorRow.doorCode,
        alertCode,
        messageAr: `تمت محاكاة إرسال التنبيه (${alertCode}) إلى «${targetLabel}» وتسجيله في سجل المتابعة دون تعديل حالة الباب.`,
      };
    }

    case "ADD_FOLLOW_UP_NOTE": {
      if (!roleMeta.canAddNote) {
        throw new DelaysServiceError(
          "إضافة ملاحظات المتابعة مخصصة لمدير الإنتاج أو مدير المصنع فقط.",
          403,
          "FORBIDDEN_NOTE"
        );
      }

      const textAr = payload.textAr?.trim();
      if (!textAr) {
        throw new DelaysServiceError(
          "لا يمكن حفظ ملاحظة فارغة — يرجى كتابة تفاصيل المتابعة.",
          400,
          "EMPTY_NOTE"
        );
      }

      const doorRow = await prisma.productionBoardDoor.findUnique({
        where: { doorCode: payload.doorCode },
      });
      if (!doorRow) {
        throw new DelaysServiceError(`الباب ${payload.doorCode} غير موجود.`, 404);
      }

      const catMeta =
        NOTE_CATEGORY_OPTIONS.find((c) => c.code === payload.categoryCode) ??
        NOTE_CATEGORY_OPTIONS[NOTE_CATEGORY_OPTIONS.length - 1]!;
      const noteCode = makeCode("NOTE");

      // STRICT INVARIANT (Section 20 & Scenario 11):
      // Adding a note NEVER touches `ProductionBoardDoor.lastScanAt`, `lastProgressAt`, or closes the incident!
      await prisma.delayFollowUpNote.create({
        data: {
          noteCode,
          incidentCode: payload.incidentCode ?? null,
          incidentKind: payload.incidentKind,
          doorCode: doorRow.doorCode,
          orderCode: doorRow.orderCode,
          categoryCode: catMeta.code,
          categoryLabelAr: catMeta.labelAr,
          textAr,
          authorName: roleMeta.actorName,
          authorRole: roleMeta.key,
          followUpStatusAfter: payload.followUpStatusAfter ?? "FOLLOWED_UP",
          source: "LIVE",
          createdAt: now,
        },
      });

      const nextStatus = payload.followUpStatusAfter ?? "FOLLOWED_UP";
      if (payload.incidentCode) {
        await prisma.delayOverrunIncident
          .updateMany({
            where: { incidentCode: payload.incidentCode },
            data: { followUpStatus: nextStatus },
          })
          .catch(() => undefined);
        await prisma.delayStaleIncident
          .updateMany({
            where: { incidentCode: payload.incidentCode },
            data: { followUpStatus: nextStatus },
          })
          .catch(() => undefined);
      } else {
        await prisma.delayOverrunIncident
          .updateMany({
            where: { doorCode: doorRow.doorCode, status: { in: ["OPEN", "OPEN_STOPPED"] } },
            data: { followUpStatus: nextStatus },
          })
          .catch(() => undefined);
        await prisma.delayStaleIncident
          .updateMany({
            where: { doorCode: doorRow.doorCode, status: "OPEN" },
            data: { followUpStatus: nextStatus },
          })
          .catch(() => undefined);
      }

      await logAudit({
        eventType: "NOTE_ADDED",
        doorCode: doorRow.doorCode,
        orderCode: doorRow.orderCode,
        incidentCode: payload.incidentCode ?? null,
        titleAr: `إضافة ملاحظة متابعة (${catMeta.labelAr}) للباب ${doorRow.doorCode}`,
        descriptionAr: `${textAr} (لا يُعد مسحاً فعلياً ولا يغلق حالة الركود أو التأخر تلقائياً).`,
        details: { noteCode, categoryCode: catMeta.code, followUpStatusAfter: nextStatus },
      });

      const workspace = await getDelaysWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: doorRow.doorCode,
        noteCode,
        messageAr: `تم حفظ ملاحظة المتابعة (${noteCode}) في سجل الباب ${doorRow.doorCode} دون تعديل وقت آخر مسح أو إغلاق الحالة تلقائياً.`,
      };
    }

    case "UPDATE_FOLLOW_UP_STATUS": {
      if (!roleMeta.canAddNote) {
        throw new DelaysServiceError(
          "تحديث حالة المتابعة الإدارية مخصص لمدير الإنتاج أو مدير المصنع فقط.",
          403
        );
      }

      if (payload.incidentKind === "OVERRUN" || payload.incidentKind === "BOTH") {
        await prisma.delayOverrunIncident.updateMany({
          where:
            payload.incidentKind === "OVERRUN" && payload.incidentCode
              ? { incidentCode: payload.incidentCode }
              : { doorCode: payload.doorCode, status: { in: ["OPEN", "OPEN_STOPPED"] } },
          data: { followUpStatus: payload.followUpStatus },
        });
      }
      if (payload.incidentKind === "STALE" || payload.incidentKind === "BOTH") {
        await prisma.delayStaleIncident.updateMany({
          where:
            payload.incidentKind === "STALE" && payload.incidentCode
              ? { incidentCode: payload.incidentCode }
              : { doorCode: payload.doorCode, status: "OPEN" },
          data: { followUpStatus: payload.followUpStatus },
        });
      }

      await logAudit({
        eventType: "FOLLOW_UP_STATUS_CHANGED",
        doorCode: payload.doorCode,
        incidentCode: payload.incidentCode ?? null,
        titleAr: `تحديث حالة المتابعة الإدارية للباب ${payload.doorCode}`,
        descriptionAr: `الحالة الإدارية الجديدة: ${payload.followUpStatus} (لا تغير الحالة التشغيلية الفعلية للباب).`,
      });

      const workspace = await getDelaysWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: payload.doorCode,
        messageAr: `تم تحديث حالة المتابعة الإدارية للباب ${payload.doorCode}.`,
      };
    }

    case "SIM_RECORD_SCAN": {
      if (!roleMeta.canRunSimTools) {
        throw new DelaysServiceError(
          "أدوات محاكاة المسح مخصصة لمدير الإنتاج أو مدير المصنع فقط.",
          403
        );
      }

      const doorRow = await prisma.productionBoardDoor.findUnique({
        where: { doorCode: payload.doorCode },
      });
      if (!doorRow) {
        throw new DelaysServiceError(`الباب ${payload.doorCode} غير موجود.`, 404);
      }

      const stationCode = doorRow.locationStation as ProductionStationCode | null;
      const locLabel = describeDoorLocationAr({
        locationKind: doorRow.locationKind as ProductionLocationKind,
        locationStation: stationCode,
      });
      const operatorName =
        payload.operatorName?.trim() ||
        (stationCode ? DEFAULT_STATION_CONFIGS[stationCode].leadWorkerAr : roleMeta.actorName);

      // Record authentic scan event & update lastScanAt -> reconciler automatically closes open stale episode while preserving history!
      await prisma.delayScanEvent.create({
        data: {
          scanCode: makeCode("SCN"),
          doorCode: doorRow.doorCode,
          orderCode: doorRow.orderCode,
          stationCode:
            doorRow.locationKind === "quality_queue" ||
            doorRow.locationKind === "quality_hold"
              ? "QUALITY_CHECK"
              : stationCode,
          locationLabelAr: locLabel,
          operatorId: null,
          operatorName,
          scanType: payload.scanType ?? "LOCATION_VERIFY",
          sourceScreen: "13-delays-sim",
          notesAr:
            payload.notesAr?.trim() ||
            `مسح تحقق ميداني تجريبي في ${locLabel} (يحدّث lastScanAt ويغلق حادثة الركود المفتوحة دون محو تاريخها).`,
          scannedAt: now,
          source: "LIVE",
        },
      });

      await prisma.productionBoardDoor.update({
        where: { doorCode: doorRow.doorCode },
        data: { lastScanAt: now },
      });

      await logAudit({
        eventType: "SIM_SCAN_RECORDED",
        doorCode: doorRow.doorCode,
        orderCode: doorRow.orderCode,
        titleAr: `تسجيل مسح فعلي جديد (محاكاة) للباب ${doorRow.doorCode}`,
        descriptionAr: `تم تحديث lastScanAt بواسطة ${operatorName} في ${locLabel} وإعادة تقييم الركود مع حفظ السجل التاريخي.`,
      });

      const workspace = await getDelaysWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: doorRow.doorCode,
        messageAr: `تم تسجيل مسح فعلي جديد للباب ${doorRow.doorCode} — تم تحديث آخر مسح وإغلاق حادثة الركود السابقة مع حفظ تاريخها.`,
      };
    }

    case "SIM_COMPLETE_OVERRUN_OP": {
      if (!roleMeta.canRunSimTools) {
        throw new DelaysServiceError(
          "محاكاة إكمال عملية متأخرة مخصصة لمدير الإنتاج أو مدير المصنع فقط.",
          403
        );
      }

      const doorRow = await prisma.productionBoardDoor.findUnique({
        where: { doorCode: payload.doorCode },
      });
      if (!doorRow) {
        throw new DelaysServiceError(`الباب ${payload.doorCode} غير موجود.`, 404);
      }

      const currentOp = doorRow.currentOperationJson as unknown as ProductionOperationRecord | null;
      if (doorRow.locationKind !== "station" || !doorRow.locationStation || !currentOp) {
        throw new DelaysServiceError(
          `الباب ${doorRow.doorCode} ليس في عملية نشطة داخل محطة حالياً.`,
          409
        );
      }
      if (doorRow.isStopped || currentOp.state === "STOPPED") {
        throw new DelaysServiceError(
          `لا يمكن إكمال عملية الباب ${doorRow.doorCode} وهو متوقف — يجب استئنافه أولاً.`,
          409
        );
      }

      const curStation = doorRow.locationStation as ProductionStationCode;
      const stCfg = DEFAULT_STATION_CONFIGS[curStation];
      const activeMs = computeActiveOperationDurationMs(currentOp, false, nowMs);
      const overrunMs = computeOverrunDurationMs(activeMs, currentOp.expectedDurationMs);
      const actualMin = Math.max(1, Math.round(activeMs / 60_000));
      const refMin = Math.max(1, Math.round(currentOp.expectedDurationMs / 60_000));
      const actor =
        payload.operatorName?.trim() || currentOp.operatorNames[0] || stCfg.leadWorkerAr;
      const nextStation = getNextStationCode(curStation);
      const nextLocKind: ProductionLocationKind = nextStation
        ? "interstation_queue"
        : "quality_queue";

      const prevEvents = Array.isArray(doorRow.eventsJson)
        ? (doorRow.eventsJson as unknown as ProductionEventRecord[])
        : [];

      const doneEvt: ProductionEventRecord = {
        eventId: makeCode("EVT-DONE"),
        doorCode: doorRow.doorCode,
        type: "OPERATION_COMPLETED",
        typeLabelAr: "إكمال عملية المحطة (محاكاة اختبار الحادثة)",
        stationCode: curStation,
        stationLabelAr: stCfg.nameAr,
        actorName: actor,
        timestamp: nowIso,
        startedAt: currentOp.startedAt,
        endedAt: nowIso,
        actualMinutes: actualMin,
        referenceMinutes: refMin,
        varianceMinutes: actualMin - refMin,
        resultAr: "مكتملة",
        notesAr: `اكتملت العملية بعد تجاوز +${Math.max(1, Math.ceil(overrunMs / 60_000))} د وانتقل الباب إلى ${
          nextStation ? QUEUE_TARGET_LABEL_AR[nextStation] : "بانتظار فحص الجودة"
        }.`,
      };

      // P0-4: compare-and-swap on the door version (never overwrite a concurrent mutation).
      await casDoorOrConflict(doorRow.doorCode, doorRow.version, {
          locationKind: nextLocKind,
          locationStation: nextStation,
          enteredLocationAt: now,
          lastProgressAt: now,
          lastScanAt: now,
          isStopped: false,
          currentOperationJson: Prisma.JsonNull,
          activeStopJson: Prisma.JsonNull,
          eventsJson: [...prevEvents, doneEvt] as unknown as Prisma.InputJsonValue,
      });

      // Record scan event for completion & close overrun incident preserving exact finalOverrunMs in heatmap!
      await prisma.delayScanEvent.create({
        data: {
          scanCode: makeCode("SCN"),
          doorCode: doorRow.doorCode,
          orderCode: doorRow.orderCode,
          stationCode: curStation,
          locationLabelAr: `محطة ${stCfg.nameAr}`,
          operatorId: null,
          operatorName: actor,
          scanType: "OPERATION_COMPLETE",
          sourceScreen: "13-delays-sim",
          notesAr: `إكمال عملية ${stCfg.nameAr} (سيناريو 14: إغلاق حادثة التجاوز مع بقائها بالتحليل الأسبوعي).`,
          scannedAt: now,
          source: "LIVE",
        },
      });

      await prisma.delayOverrunIncident.updateMany({
        where: { operationId: currentOp.operationId },
        data: {
          status: "CLOSED",
          closedAt: now,
          finalOverrunMs: overrunMs > 0 ? overrunMs : 60_000,
        },
      });

      await logAudit({
        eventType: "SIM_OPERATION_COMPLETED",
        doorCode: doorRow.doorCode,
        orderCode: doorRow.orderCode,
        titleAr: `إكمال عملية متأخرة وإغلاق الحادثة للباب ${doorRow.doorCode}`,
        descriptionAr: `أُغلقت حادثة التجاوز في ${stCfg.nameAr} بمقدار +${Math.ceil(overrunMs / 60_000)} د مع بقائها محفوظة في الخريطة الحرارية التاريخية.`,
      });

      const workspace = await getDelaysWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: doorRow.doorCode,
        messageAr: `اكتملت عملية ${stCfg.nameAr} للباب ${doorRow.doorCode} — أُغلقت الحادثة الحالية وبقيت محفوظة في تحليل الخريطة الحرارية.`,
      };
    }

    case "SIM_TOGGLE_STOP_DOOR": {
      if (!roleMeta.canRunSimTools) {
        throw new DelaysServiceError(
          "أدوات محاكاة التوقف والاستئناف مخصصة لمدير الإنتاج أو مدير المصنع فقط.",
          403
        );
      }

      const doorRow = await prisma.productionBoardDoor.findUnique({
        where: { doorCode: payload.doorCode },
      });
      if (!doorRow) {
        throw new DelaysServiceError(`الباب ${payload.doorCode} غير موجود.`, 404);
      }

      const currentOp = doorRow.currentOperationJson as unknown as ProductionOperationRecord | null;
      if (doorRow.locationKind !== "station" || !doorRow.locationStation || !currentOp) {
        throw new DelaysServiceError(
          `لا يمكن تبديل حالة التوقف إلا لباب داخل محطة بعملية نشطة.`,
          409
        );
      }

      const stCode = doorRow.locationStation as ProductionStationCode;
      const stCfg = DEFAULT_STATION_CONFIGS[stCode];
      const prevEvents = Array.isArray(doorRow.eventsJson)
        ? (doorRow.eventsJson as unknown as ProductionEventRecord[])
        : [];

      if (!doorRow.isStopped) {
        // Freeze active duration right now!
        const frozenActiveMs = computeActiveOperationDurationMs(currentOp, false, nowMs);
        const stoppedOp: ProductionOperationRecord = {
          ...currentOp,
          state: "STOPPED",
          accumulatedActiveMs: frozenActiveMs,
          activeStartedAt: null,
        };
        const stopRec: ProductionStopRecord = {
          stopId: makeCode("STP"),
          doorCode: doorRow.doorCode,
          stationCode: stCode,
          reasonCode: "MACHINE_FAULT",
          reasonAr:
            payload.reasonAr?.trim() || "توقف محاكاة تشغيلي — تجميد عداد التشغيل الفعلي",
          startedAt: nowIso,
          endedAt: null,
          recordedBy: roleMeta.actorName,
          resolvedBy: null,
          resolutionNoteAr: null,
        };
        const stopEvt: ProductionEventRecord = {
          eventId: makeCode("EVT-STP"),
          doorCode: doorRow.doorCode,
          type: "OPERATION_STOPPED",
          typeLabelAr: "توقف تشغيلي (محاكاة اختبار التجميد)",
          stationCode: stCode,
          stationLabelAr: stCfg.nameAr,
          actorName: roleMeta.actorName,
          timestamp: nowIso,
          startedAt: nowIso,
          endedAt: null,
          actualMinutes: Math.round(frozenActiveMs / 60_000),
          referenceMinutes: Math.round(currentOp.expectedDurationMs / 60_000),
          varianceMinutes: null,
          resultAr: "متوقف (التشغيل مجمد)",
          notesAr: stopRec.reasonAr,
        };

        await casDoorOrConflict(doorRow.doorCode, doorRow.version, {
          isStopped: true,
          currentOperationJson: stoppedOp as unknown as Prisma.InputJsonValue,
          activeStopJson: stopRec as unknown as Prisma.InputJsonValue,
          eventsJson: [...prevEvents, stopEvt] as unknown as Prisma.InputJsonValue,
        });

        await logAudit({
          eventType: "SIM_OPERATION_STOPPED",
          doorCode: doorRow.doorCode,
          orderCode: doorRow.orderCode,
          titleAr: `توقف محاكاة للباب ${doorRow.doorCode} (تجميد زمن التشغيل)`,
          descriptionAr: `تجمّد زمن التشغيل الفعلي عند ${Math.round(frozenActiveMs / 60_000)} دقيقة ولن يتراكم أثناء التوقف.`,
        });
      } else {
        const resumedOp: ProductionOperationRecord = {
          ...currentOp,
          state: "RUNNING",
          activeStartedAt: nowIso,
        };
        const resumeEvt: ProductionEventRecord = {
          eventId: makeCode("EVT-RES"),
          doorCode: doorRow.doorCode,
          type: "OPERATION_RESUMED",
          typeLabelAr: "استئناف التشغيل (محاكاة)",
          stationCode: stCode,
          stationLabelAr: stCfg.nameAr,
          actorName: roleMeta.actorName,
          timestamp: nowIso,
          startedAt: nowIso,
          endedAt: null,
          actualMinutes: null,
          referenceMinutes: Math.round(currentOp.expectedDurationMs / 60_000),
          varianceMinutes: null,
          resultAr: "مستأنف",
          notesAr: "تم استئناف التشغيل الفعلي بعد معالجة سبب التوقف.",
        };

        await casDoorOrConflict(doorRow.doorCode, doorRow.version, {
          isStopped: false,
          lastProgressAt: now,
          currentOperationJson: resumedOp as unknown as Prisma.InputJsonValue,
          activeStopJson: Prisma.JsonNull,
          eventsJson: [...prevEvents, resumeEvt] as unknown as Prisma.InputJsonValue,
        });

        await logAudit({
          eventType: "SIM_OPERATION_RESUMED",
          doorCode: doorRow.doorCode,
          orderCode: doorRow.orderCode,
          titleAr: `استئناف محاكاة تشغيل الباب ${doorRow.doorCode}`,
          descriptionAr: "استؤنف احتساب زمن التشغيل الفعلي دون احتساب فترة التوقف السابقة.",
        });
      }

      const workspace = await getDelaysWorkspace(payload.role);
      return {
        workspace,
        affectedDoorCode: doorRow.doorCode,
        messageAr: !doorRow.isStopped
          ? `تم إيقاف عملية الباب ${doorRow.doorCode} — تجمّد عداد التشغيل الفعلي مع بقاء حادثة التجاوز موثقة.`
          : `تم استئناف عملية الباب ${doorRow.doorCode} دون إضافة زمن التوقف السابق إلى التشغيل الفعلي.`,
      };
    }

    case "IMPORT_JSON": {
      if (!roleMeta.canImportJson) {
        throw new DelaysServiceError(
          "استيراد بيانات الإنتاج JSON مخصص لمدير الإنتاج أو مدير المصنع فقط.",
          403
        );
      }

      const validated = validateDelaysImportJson(payload.rawJson);
      if (!validated.ok) {
        throw new DelaysServiceError(validated.errorAr, 400, "INVALID_IMPORT_JSON");
      }

      let importedDoorsCount = 0;
      let importedIncidentsCount = 0;
      let importedScansCount = 0;

      if (validated.data.rawDoorsJson) {
        const existingDoorRows = await prisma.productionBoardDoor.findMany({
          select: { doorCode: true },
        });
        const existingSet = new Set(existingDoorRows.map((d) => d.doorCode));
        const parsedDoors = parseImportedProductionJson(
          validated.data.rawDoorsJson,
          existingSet,
          nowIso
        );
        if (!parsedDoors.ok) {
          throw new DelaysServiceError(parsedDoors.errorAr, 400, "INVALID_DOORS_JSON");
        }
        for (const d of parsedDoors.doors) {
          await prisma.productionBoardDoor.create({
            data: {
              doorCode: d.doorCode,
              orderCode: d.orderCode,
              lineId: d.lineId,
              customerName: d.customerName,
              distributorName: d.distributorName,
              salesRepName: d.salesRepName,
              plannedDeliveryAt: d.plannedDeliveryAt ? new Date(d.plannedDeliveryAt) : null,
              modelCode: d.modelCode,
              colorCode: d.colorCode,
              colorNameAr: d.colorNameAr,
              widthMm: d.widthMm,
              heightMm: d.heightMm,
              wallThicknessMm: d.wallThicknessMm,
              specVersion: d.specVersion,
              locationKind: d.locationKind,
              locationStation: d.locationStation,
              enteredLocationAt: new Date(d.enteredLocationAt),
              lastProgressAt: new Date(d.lastProgressAt),
              lastScanAt: d.lastScanAt ? new Date(d.lastScanAt) : null,
              isStopped: d.isStopped,
              isRework: d.isRework,
              qualityStatus: d.qualityStatus,
              delivered: d.delivered,
              currentOperationJson: d.currentOperation
                ? (d.currentOperation as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              activeStopJson: d.activeStop
                ? (d.activeStop as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              activeReworkJson: d.activeRework
                ? (d.activeRework as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
              eventsJson: d.events as unknown as Prisma.InputJsonValue,
              qualityRecordsJson: d.qualityRecords as unknown as Prisma.InputJsonValue,
              source: "IMPORTED_JSON",
            },
          });
          importedDoorsCount += 1;
        }
      }

      for (const inc of validated.data.historicalIncidents) {
        const exists = await prisma.delayOverrunIncident.findUnique({
          where: { operationId: inc.operationId },
          select: { id: true },
        });
        if (exists) continue;
        await prisma.delayOverrunIncident
          .create({
            data: {
              incidentCode: inc.incidentCode,
              doorCode: inc.doorCode,
              orderCode: inc.orderCode,
              customerName: inc.customerName,
              operationId: inc.operationId,
              stationCode: inc.stationCode,
              operatorName: inc.operatorName,
              isReworkOperation: inc.isReworkOperation,
              expectedDurationMs: inc.expectedDurationMs,
              startedAt: new Date(inc.startedAt),
              closedAt: inc.closedAt ? new Date(inc.closedAt) : null,
              finalOverrunMs: inc.finalOverrunMs,
              status: inc.status,
              followUpStatus: "NEW",
              source: "IMPORTED_JSON",
            },
          })
          .then(() => {
            importedIncidentsCount += 1;
          })
          .catch(() => undefined);
      }

      for (const sc of validated.data.scanEvents) {
        const exists = await prisma.delayScanEvent.findUnique({
          where: { scanCode: sc.scanCode },
          select: { id: true },
        });
        if (exists) continue;
        await prisma.delayScanEvent
          .create({
            data: {
              scanCode: sc.scanCode,
              doorCode: sc.doorCode,
              orderCode: sc.orderCode,
              stationCode: sc.stationCode,
              locationLabelAr: sc.locationLabelAr,
              operatorName: sc.operatorName,
              scanType: sc.scanType,
              sourceScreen: "IMPORTED_JSON",
              scannedAt: new Date(sc.scannedAt),
              source: "IMPORTED_JSON",
            },
          })
          .then(() => {
            importedScansCount += 1;
          })
          .catch(() => undefined);
      }

      if (typeof validated.data.staleThresholdHours === "number") {
        await prisma.delayCenterConfig.update({
          where: { id: "singleton" },
          data: { staleThresholdHours: validated.data.staleThresholdHours },
        });
      }

      await logAudit({
        eventType: "JSON_IMPORTED",
        titleAr: "استيراد بيانات إنتاج JSON بنجاح",
        descriptionAr: `تم دمج ${importedDoorsCount} باب و ${importedIncidentsCount} حادثة تجاوز و ${importedScansCount} حدث مسح.`,
      });

      const workspace = await getDelaysWorkspace(payload.role);
      return {
        workspace,
        messageAr: `تم استيراد بيانات الإنتاج بنجاح (${importedDoorsCount} باب، ${importedIncidentsCount} حادثة، ${importedScansCount} مسح).`,
      };
    }

    default:
      throw new DelaysServiceError("إجراء غير معروف في مركز المتأخرات والركود.", 400);
  }
}
