import { Prisma } from "@prisma/client";
import {
  buildDefaultSnapshotPayload,
  seedFactorySettingsData,
} from "../../../prisma/seed-settings";
import {
  COMMS_EVENT_LABELS_AR,
  DEFAULT_FACTORY_IDENTITY,
  DEFAULT_OPERATIONAL_SLA,
  DEFAULT_PRINT_SETTINGS,
  DEFAULT_WORKING_CALENDAR,
  SETTINGS_ROLE_PERMISSIONS,
  STATION_5_LABELS,
} from "@/domain/settings/config";
import {
  applyRoleSettingsProjection,
  validateFactoryIdentityPatch,
  validateFinanceInventoryPatch,
  validateOperationsSyncPatch,
  validatePrintSettingsPatch,
  validateSettingsImportJson,
  validateTrackingCommsPatch,
  validateWorkingCalendarPatch,
} from "@/domain/settings/engine";
import {
  SETTINGS_SCHEMA_VERSION,
  type CrossScreenBridgeCardDto,
  type DuplicateCommsPolicy,
  type FactoryIdentitySettingsDto,
  type FactoryOperationalSlaDto,
  type FactoryPrintSettingsDto,
  type FactoryWorkingCalendarDto,
  type LiveCommsPolicyRowDto,
  type LiveDelayCenterConfigDto,
  type LiveFinanceConfigDto,
  type LiveInventoryConfigDto,
  type LiveProductionBoardConfigDto,
  type LivePublicTrackingConfigDto,
  type ProductionStation5Key,
  type SettingsAuditEventDto,
  type SettingsImportValidationReport,
  type SettingsRoleKey,
  type SettingsSectionCode,
  type SettingsSnapshotDto,
  type SettingsSnapshotPayload,
  type SettingsWorkspaceResponse,
  type ShiftPolicyMode,
  type UnavailableFilmDisplayMode,
} from "@/domain/settings/types";
import { isAutoSeedDisabled } from "@/lib/runtime/demo-guard";
import { prisma } from "./prisma";

export class SettingsServiceError extends Error {
  statusCode: number;
  code?: string;

  constructor(message: string, statusCode = 400, code?: string) {
    super(message);
    this.name = "SettingsServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type SettingsActionPayload =
  | {
      action: "SAVE_IDENTITY_AND_LOCALE";
      role: SettingsRoleKey;
      identity: FactoryIdentitySettingsDto;
      syncToPublicTracking?: boolean;
      reasonAr: string;
    }
  | {
      action: "SAVE_WORKING_CALENDAR";
      role: SettingsRoleKey;
      calendar: FactoryWorkingCalendarDto;
      reasonAr: string;
    }
  | {
      action: "SAVE_OPERATIONS_AND_SLA";
      role: SettingsRoleKey;
      staleThresholdHours: number;
      boardStaleThresholdHours: number;
      alertCooldownMinutes: number;
      referenceDurations: Record<ProductionStation5Key, number>;
      stationCapacities: Record<ProductionStation5Key, number>;
      operationalSla: FactoryOperationalSlaDto;
      reasonAr: string;
    }
  | {
      action: "SAVE_FINANCE_AND_INVENTORY";
      role: SettingsRoleKey;
      finance?: Omit<LiveFinanceConfigDto, "updatedAt">;
      inventory?: Omit<LiveInventoryConfigDto, "updatedAt">;
      reasonAr: string;
    }
  | {
      action: "SAVE_TRACKING_AND_COMMS";
      role: SettingsRoleKey;
      publicTracking?: Omit<LivePublicTrackingConfigDto, "updatedAt">;
      commsPolicyUpdate?: {
        eventType: string;
        internalEnabled: boolean;
        whatsappEnabled: boolean;
        requireHumanReview: boolean;
        duplicatePolicy: DuplicateCommsPolicy;
      };
      reasonAr: string;
    }
  | {
      action: "SAVE_PRINT_STANDARDS";
      role: SettingsRoleKey;
      printSettings: FactoryPrintSettingsDto;
      reasonAr: string;
    }
  | {
      action: "CREATE_SNAPSHOT";
      role: SettingsRoleKey;
      titleAr: string;
      notesAr?: string;
    }
  | {
      action: "RESTORE_SNAPSHOT";
      role: SettingsRoleKey;
      snapshotCode: string;
      reasonAr: string;
    }
  | {
      action: "IMPORT_SETTINGS_JSON";
      role: SettingsRoleKey;
      rawJson: string;
      reasonAr: string;
    }
  | {
      action: "RESET_DEFAULT_SETTINGS";
      role: SettingsRoleKey;
      reasonAr: string;
    };

export interface SettingsActionResult {
  ok: boolean;
  messageAr: string;
  warnings?: string[];
  workspace: SettingsWorkspaceResponse;
  importReport?: SettingsImportValidationReport;
}

let activeSettingsSeedPromise: Promise<void> | null = null;

async function ensureSettingsSeededSafe(): Promise<void> {
  if (isAutoSeedDisabled()) return;
  if (activeSettingsSeedPromise) {
    await activeSettingsSeedPromise;
    return;
  }
  const existing = await prisma.factorySystemSettings.findUnique({
    where: { id: "singleton" },
    select: { id: true },
  });
  if (existing) return;

  activeSettingsSeedPromise = seedFactorySettingsData(prisma, false)
    .catch((err: unknown) => {
      const code = (err as { code?: string } | null)?.code;
      if (code !== "P2002") throw err;
    })
    .finally(() => {
      activeSettingsSeedPromise = null;
    });

  await activeSettingsSeedPromise;
}

function normalizeStationNumbers(
  raw: unknown,
  fallbackField: "defaultMinutes" | "defaultCapacity"
): Record<ProductionStation5Key, number> {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = {} as Record<ProductionStation5Key, number>;
  for (const st of STATION_5_LABELS) {
    const v = Number(obj[st.code]);
    out[st.code] = Number.isFinite(v) && v > 0 ? v : st[fallbackField];
  }
  return out;
}

async function appendSettingsAuditEverywhere(params: {
  sectionCode: SettingsSectionCode;
  action: string;
  role: SettingsRoleKey;
  summaryAr: string;
  reasonAr: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  syncedTargets: string[];
}): Promise<void> {
  const actor = SETTINGS_ROLE_PERMISSIONS[params.role];
  const now = new Date();
  const eventId = `SET-AUD-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

  await prisma.factorySettingsAuditEvent.create({
    data: {
      eventId,
      sectionCode: params.sectionCode,
      action: params.action,
      actorId: actor.defaultActorId,
      actorName: actor.defaultActorName,
      actorRole: params.role,
      actorRoleLabelAr: actor.titleAr,
      summaryAr: params.summaryAr,
      reasonAr: params.reasonAr,
      beforeJson: params.before
        ? (params.before as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      afterJson: params.after
        ? (params.after as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      syncedTargetsJson: params.syncedTargets as unknown as Prisma.InputJsonValue,
      source: "LIVE",
      occurredAt: now,
    },
  });

  // Emit into Screen 23 CentralAuditEvent
  try {
    await prisma.centralAuditEvent.upsert({
      where: { dedupeKey: `24-settings::${eventId}` },
      update: {},
      create: {
        eventId: `CFG-${eventId}`,
        eventType: `settings.${params.action.toLowerCase()}`,
        eventCategory: "CATALOG_RULES",
        operationGroup: "UPDATE",
        eventStatus: "SUCCESS",
        occurredAt: now,
        recordedAt: now,
        actorId: actor.defaultActorId,
        actorDisplayNameSnapshot: actor.defaultActorName,
        actorRoleSnapshot: params.role,
        actorRoleLabelArSnapshot: actor.titleAr,
        actorScopeSnapshot: "FACTORY_SETTINGS",
        entityType: "RULE",
        entityId: `SETTINGS-${params.sectionCode}`,
        entityDisplayLabel: `إعدادات المصنع — ${params.sectionCode}`,
        relatedOrderId: null,
        operation: params.action,
        summary: params.summaryAr,
        reason: params.reasonAr,
        sourceModule: "24-settings",
        sourceEventId: eventId,
        dedupeKey: `24-settings::${eventId}`,
        correlationId: `CORR-SETTINGS-${now.toISOString().slice(0, 10)}`,
        causationEventId: null,
        beforeJson: params.before
          ? (params.before as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        afterJson: params.after
          ? (params.after as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        changesJson: Prisma.JsonNull,
        metadataJson: {
          syncedTargets: params.syncedTargets,
        } as unknown as Prisma.InputJsonValue,
        hasFullSnapshot: false,
        isSimulation: false,
        isSecuritySensitive: params.sectionCode === "IDENTITY" || params.sectionCode === "TRACKING_COMMS",
        recordOrigin: "LIVE_SYNC",
      },
    });
  } catch {
    // Non-fatal
  }

  // Emit into Screen 02 FactoryActivityLog
  try {
    await prisma.factoryActivityLog.create({
      data: {
        eventType: `SETTINGS_${params.action}`,
        titleAr: params.summaryAr,
        descriptionAr: `${params.reasonAr} (مزامنة: ${params.syncedTargets.join("، ")})`,
        actorName: actor.defaultActorName,
        actorRole: actor.titleAr,
        orderCode: null,
        doorCode: null,
      },
    });
  } catch {
    // Non-fatal
  }
}

async function applySnapshotPayloadToAllTables(
  payload: SettingsSnapshotPayload,
  actorName: string
): Promise<string[]> {
  const now = new Date();
  const syncedTargets: string[] = [
    "24-settings",
    "10-production-board",
    "13-delays",
    "14-inventory",
    "15-payments",
    "21-tracking",
  ];

  await prisma.factorySystemSettings.upsert({
    where: { id: "singleton" },
    update: {
      factoryNameAr: payload.identity.factoryNameAr,
      factoryNameEn: payload.identity.factoryNameEn,
      cityAr: payload.identity.cityAr,
      industrialZoneAr: payload.identity.industrialZoneAr,
      countryAr: payload.identity.countryAr,
      commercialRegHintAr: payload.identity.commercialRegHintAr,
      vatRegistrationHint: payload.identity.vatRegistrationHint,
      officialPhone: payload.identity.officialPhone,
      officialEmail: payload.identity.officialEmail,
      timezone: payload.identity.timezone,
      currencyCode: payload.identity.currencyCode,
      currencySymbolAr: payload.identity.currencySymbolAr,
      defaultVatRateBps: payload.identity.defaultVatRateBps,
      warrantyYears: payload.identity.warrantyYears,
      environmentLabelAr: payload.identity.environmentLabelAr,
      workingCalendarJson: payload.calendar as unknown as Prisma.InputJsonValue,
      printSettingsJson: payload.printSettings as unknown as Prisma.InputJsonValue,
      operationalSlaJson: payload.operationalSla as unknown as Prisma.InputJsonValue,
      sessionTimeoutMinutes: payload.identity.sessionTimeoutMinutes,
      requireReasonForCriticalChanges:
        payload.identity.requireReasonForCriticalChanges,
      enforceDoubleConfirmForReset:
        payload.identity.enforceDoubleConfirmForReset,
      lastSyncedAt: now,
      lastSyncedBy: actorName,
      updatedBy: actorName,
    },
    create: {
      id: "singleton",
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      factoryNameAr: payload.identity.factoryNameAr,
      factoryNameEn: payload.identity.factoryNameEn,
      cityAr: payload.identity.cityAr,
      industrialZoneAr: payload.identity.industrialZoneAr,
      countryAr: payload.identity.countryAr,
      commercialRegHintAr: payload.identity.commercialRegHintAr,
      vatRegistrationHint: payload.identity.vatRegistrationHint,
      officialPhone: payload.identity.officialPhone,
      officialEmail: payload.identity.officialEmail,
      timezone: payload.identity.timezone,
      currencyCode: payload.identity.currencyCode,
      currencySymbolAr: payload.identity.currencySymbolAr,
      defaultVatRateBps: payload.identity.defaultVatRateBps,
      warrantyYears: payload.identity.warrantyYears,
      environmentLabelAr: payload.identity.environmentLabelAr,
      workingCalendarJson: payload.calendar as unknown as Prisma.InputJsonValue,
      printSettingsJson: payload.printSettings as unknown as Prisma.InputJsonValue,
      operationalSlaJson: payload.operationalSla as unknown as Prisma.InputJsonValue,
      sessionTimeoutMinutes: payload.identity.sessionTimeoutMinutes,
      requireReasonForCriticalChanges:
        payload.identity.requireReasonForCriticalChanges,
      enforceDoubleConfirmForReset:
        payload.identity.enforceDoubleConfirmForReset,
      lastSyncedAt: now,
      lastSyncedBy: actorName,
      updatedBy: actorName,
    },
  });

  // Sync Screen 10/11 ProductionBoardConfig (forward-only)
  await prisma.productionBoardConfig.upsert({
    where: { id: "singleton" },
    update: {
      staleThresholdHours: payload.productionBoard.staleThresholdHours,
      referenceDurationsJson:
        payload.productionBoard.referenceDurations as unknown as Prisma.InputJsonValue,
      stationCapacitiesJson:
        payload.productionBoard.stationCapacities as unknown as Prisma.InputJsonValue,
    },
    create: {
      id: "singleton",
      staleThresholdHours: payload.productionBoard.staleThresholdHours,
      referenceDurationsJson:
        payload.productionBoard.referenceDurations as unknown as Prisma.InputJsonValue,
      stationCapacitiesJson:
        payload.productionBoard.stationCapacities as unknown as Prisma.InputJsonValue,
    },
  });

  // Sync Screen 13 DelayCenterConfig (forward-only)
  const existingDelay = await prisma.delayCenterConfig.findUnique({
    where: { id: "singleton" },
  });
  await prisma.delayCenterConfig.upsert({
    where: { id: "singleton" },
    update: {
      staleThresholdHours: payload.delayCenter.staleThresholdHours,
      alertCooldownMinutes: payload.delayCenter.alertCooldownMinutes,
      shiftPolicyMode: payload.delayCenter.shiftPolicyMode,
      stationExpectedDurationsJson:
        payload.delayCenter.stationExpectedDurations as unknown as Prisma.InputJsonValue,
    },
    create: {
      id: "singleton",
      staleThresholdHours: payload.delayCenter.staleThresholdHours,
      alertCooldownMinutes: payload.delayCenter.alertCooldownMinutes,
      shiftPolicyMode: payload.delayCenter.shiftPolicyMode,
      overrunSeverityRulesJson: (existingDelay?.overrunSeverityRulesJson ?? {
        warningPct: 80,
        criticalPct: 150,
      }) as unknown as Prisma.InputJsonValue,
      staleSeverityRulesJson: (existingDelay?.staleSeverityRulesJson ?? {
        highMultiplier: 2,
        criticalMultiplier: 4,
      }) as unknown as Prisma.InputJsonValue,
      stationExpectedDurationsJson:
        payload.delayCenter.stationExpectedDurations as unknown as Prisma.InputJsonValue,
    },
  });

  // Sync Screen 14 InventorySystemConfig
  await prisma.inventorySystemConfig.upsert({
    where: { id: "singleton" },
    update: {
      unavailableFilmDisplayMode: payload.inventory.unavailableFilmDisplayMode,
      allowPartialAllocationOnShortage:
        payload.inventory.allowPartialAllocationOnShortage,
      allowAdminNegativeAvailableOverride:
        payload.inventory.allowAdminNegativeAvailableOverride,
    },
    create: {
      id: "singleton",
      unavailableFilmDisplayMode: payload.inventory.unavailableFilmDisplayMode,
      allowPartialAllocationOnShortage:
        payload.inventory.allowPartialAllocationOnShortage,
      allowAdminNegativeAvailableOverride:
        payload.inventory.allowAdminNegativeAvailableOverride,
    },
  });

  // Sync Screen 15 FinanceSystemConfig
  await prisma.financeSystemConfig.upsert({
    where: { id: "singleton" },
    update: {
      requireFullPaymentBeforeDelivery:
        payload.finance.requireFullPaymentBeforeDelivery,
      defaultDownPaymentPct: payload.finance.defaultDownPaymentPct,
      reminderCooldownHours: payload.finance.reminderCooldownHours,
      autoConfirmFactoryCash: payload.finance.autoConfirmFactoryCash,
      demoModeNoExternalSend: payload.finance.demoModeNoExternalSend,
    },
    create: {
      id: "singleton",
      requireFullPaymentBeforeDelivery:
        payload.finance.requireFullPaymentBeforeDelivery,
      defaultDownPaymentPct: payload.finance.defaultDownPaymentPct,
      reminderCooldownHours: payload.finance.reminderCooldownHours,
      autoConfirmFactoryCash: payload.finance.autoConfirmFactoryCash,
      demoModeNoExternalSend: payload.finance.demoModeNoExternalSend,
    },
  });

  // Sync Screen 21 PublicTrackingConfig
  await prisma.publicTrackingConfig.upsert({
    where: { id: "singleton" },
    update: {
      factoryDisplayNameAr: payload.publicTracking.factoryDisplayNameAr,
      factorySubtitleAr: payload.publicTracking.factorySubtitleAr,
      factoryWhatsAppNumber: payload.publicTracking.factoryWhatsAppNumber,
      factoryWhatsAppMode: payload.publicTracking.factoryWhatsAppMode,
      defaultTokenTtlDays: payload.publicTracking.defaultTokenTtlDays,
      rateLimitMaxPerMinute: payload.publicTracking.rateLimitMaxPerMinute,
      unifyInvalidAndExpiredErrors:
        payload.publicTracking.unifyInvalidAndExpiredErrors,
    },
    create: {
      id: "singleton",
      factoryDisplayNameAr: payload.publicTracking.factoryDisplayNameAr,
      factorySubtitleAr: payload.publicTracking.factorySubtitleAr,
      factoryWhatsAppNumber: payload.publicTracking.factoryWhatsAppNumber,
      factoryWhatsAppMode: payload.publicTracking.factoryWhatsAppMode,
      defaultTokenTtlDays: payload.publicTracking.defaultTokenTtlDays,
      rateLimitMaxPerMinute: payload.publicTracking.rateLimitMaxPerMinute,
      unifyInvalidAndExpiredErrors:
        payload.publicTracking.unifyInvalidAndExpiredErrors,
    },
  });

  return syncedTargets;
}

// ============================================================================
// WORKSPACE LOADER (Live Cross-Screen Config Reads)
// ============================================================================

export async function getSettingsWorkspace(
  role: SettingsRoleKey
): Promise<SettingsWorkspaceResponse> {
  await ensureSettingsSeededSafe();
  const generatedAt = new Date().toISOString();

  const [
    sysRow,
    pbRow,
    delayRow,
    invRow,
    finRow,
    trkRow,
    commsRows,
    snapshotRows,
    auditRows,
  ] = await Promise.all([
    prisma.factorySystemSettings.findUnique({ where: { id: "singleton" } }),
    prisma.productionBoardConfig.findUnique({ where: { id: "singleton" } }),
    prisma.delayCenterConfig.findUnique({ where: { id: "singleton" } }),
    prisma.inventorySystemConfig.findUnique({ where: { id: "singleton" } }),
    prisma.financeSystemConfig.findUnique({ where: { id: "singleton" } }),
    prisma.publicTrackingConfig.findUnique({ where: { id: "singleton" } }),
    prisma.commsNotificationPolicy.findMany({ orderBy: { eventType: "asc" } }),
    prisma.factorySettingsSnapshot.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.factorySettingsAuditEvent.findMany({
      orderBy: { occurredAt: "desc" },
      take: 100,
    }),
  ]);

  const defaults = buildDefaultSnapshotPayload();

  const identity: FactoryIdentitySettingsDto = sysRow
    ? {
        factoryNameAr: sysRow.factoryNameAr,
        factoryNameEn: sysRow.factoryNameEn,
        cityAr: sysRow.cityAr,
        industrialZoneAr: sysRow.industrialZoneAr,
        countryAr: sysRow.countryAr,
        commercialRegHintAr: sysRow.commercialRegHintAr,
        vatRegistrationHint: sysRow.vatRegistrationHint,
        officialPhone: sysRow.officialPhone,
        officialEmail: sysRow.officialEmail,
        timezone: sysRow.timezone,
        currencyCode: sysRow.currencyCode,
        currencySymbolAr: sysRow.currencySymbolAr,
        defaultVatRateBps: sysRow.defaultVatRateBps,
        warrantyYears: sysRow.warrantyYears,
        environmentLabelAr: sysRow.environmentLabelAr,
        sessionTimeoutMinutes: sysRow.sessionTimeoutMinutes,
        requireReasonForCriticalChanges: sysRow.requireReasonForCriticalChanges,
        enforceDoubleConfirmForReset: sysRow.enforceDoubleConfirmForReset,
      }
    : DEFAULT_FACTORY_IDENTITY;

  const calendar: FactoryWorkingCalendarDto =
    sysRow?.workingCalendarJson && typeof sysRow.workingCalendarJson === "object"
      ? (sysRow.workingCalendarJson as unknown as FactoryWorkingCalendarDto)
      : DEFAULT_WORKING_CALENDAR;

  const printSettings: FactoryPrintSettingsDto =
    sysRow?.printSettingsJson && typeof sysRow.printSettingsJson === "object"
      ? (sysRow.printSettingsJson as unknown as FactoryPrintSettingsDto)
      : DEFAULT_PRINT_SETTINGS;

  const operationalSla: FactoryOperationalSlaDto =
    sysRow?.operationalSlaJson && typeof sysRow.operationalSlaJson === "object"
      ? (sysRow.operationalSlaJson as unknown as FactoryOperationalSlaDto)
      : DEFAULT_OPERATIONAL_SLA;

  const productionBoard: LiveProductionBoardConfigDto = pbRow
    ? {
        staleThresholdHours: pbRow.staleThresholdHours,
        referenceDurations: normalizeStationNumbers(
          pbRow.referenceDurationsJson,
          "defaultMinutes"
        ),
        stationCapacities: normalizeStationNumbers(
          pbRow.stationCapacitiesJson,
          "defaultCapacity"
        ),
        updatedAt: pbRow.updatedAt.toISOString(),
      }
    : {
        ...defaults.productionBoard,
        updatedAt: generatedAt,
      };

  const delayCenter: LiveDelayCenterConfigDto = delayRow
    ? {
        staleThresholdHours: delayRow.staleThresholdHours,
        alertCooldownMinutes: delayRow.alertCooldownMinutes,
        shiftPolicyMode: (delayRow.shiftPolicyMode as ShiftPolicyMode) ?? "CONTINUOUS_24H",
        stationExpectedDurations: normalizeStationNumbers(
          delayRow.stationExpectedDurationsJson,
          "defaultMinutes"
        ),
        updatedAt: delayRow.updatedAt.toISOString(),
      }
    : {
        ...defaults.delayCenter,
        updatedAt: generatedAt,
      };

  const inventory: LiveInventoryConfigDto = invRow
    ? {
        unavailableFilmDisplayMode:
          invRow.unavailableFilmDisplayMode as UnavailableFilmDisplayMode,
        allowPartialAllocationOnShortage: invRow.allowPartialAllocationOnShortage,
        allowAdminNegativeAvailableOverride:
          invRow.allowAdminNegativeAvailableOverride,
        updatedAt: invRow.updatedAt.toISOString(),
      }
    : {
        ...defaults.inventory,
        updatedAt: generatedAt,
      };

  const finance: LiveFinanceConfigDto = finRow
    ? {
        requireFullPaymentBeforeDelivery: finRow.requireFullPaymentBeforeDelivery,
        defaultDownPaymentPct: finRow.defaultDownPaymentPct,
        reminderCooldownHours: finRow.reminderCooldownHours,
        autoConfirmFactoryCash: finRow.autoConfirmFactoryCash,
        demoModeNoExternalSend: finRow.demoModeNoExternalSend,
        updatedAt: finRow.updatedAt.toISOString(),
      }
    : {
        ...defaults.finance,
        updatedAt: generatedAt,
      };

  const publicTracking: LivePublicTrackingConfigDto = trkRow
    ? {
        factoryDisplayNameAr: trkRow.factoryDisplayNameAr,
        factorySubtitleAr: trkRow.factorySubtitleAr,
        factoryWhatsAppNumber: trkRow.factoryWhatsAppNumber,
        factoryWhatsAppMode:
          trkRow.factoryWhatsAppMode === "CONFIGURED"
            ? "CONFIGURED"
            : "UNCONFIGURED",
        defaultTokenTtlDays: trkRow.defaultTokenTtlDays,
        rateLimitMaxPerMinute: trkRow.rateLimitMaxPerMinute,
        unifyInvalidAndExpiredErrors: trkRow.unifyInvalidAndExpiredErrors,
        updatedAt: trkRow.updatedAt.toISOString(),
      }
    : {
        ...defaults.publicTracking,
        updatedAt: generatedAt,
      };

  const commsPolicies: LiveCommsPolicyRowDto[] = commsRows.map((c) => ({
    eventType: c.eventType,
    labelAr: COMMS_EVENT_LABELS_AR[c.eventType] ?? c.eventType,
    internalEnabled: c.internalEnabled,
    whatsappEnabled: c.whatsappEnabled,
    requireHumanReview: c.requireHumanReview,
    isSensitive: c.isSensitive,
    duplicatePolicy: c.duplicatePolicy as DuplicateCommsPolicy,
    updatedBy: c.updatedBy,
    updatedAt: c.updatedAt.toISOString(),
  }));

  const snapshots: SettingsSnapshotDto[] = snapshotRows.map((s) => ({
    snapshotCode: s.snapshotCode,
    titleAr: s.titleAr,
    notesAr: s.notesAr,
    triggerType: s.triggerType as SettingsSnapshotDto["triggerType"],
    schemaVersion: s.schemaVersion,
    payload: s.payloadJson as unknown as SettingsSnapshotPayload,
    createdBy: s.createdBy,
    createdByRole: s.createdByRole,
    source: s.source as SettingsSnapshotDto["source"],
    createdAt: s.createdAt.toISOString(),
  }));

  const auditEvents: SettingsAuditEventDto[] = auditRows.map((e) => ({
    eventId: e.eventId,
    sectionCode: e.sectionCode as SettingsSectionCode,
    action: e.action,
    actorId: e.actorId,
    actorName: e.actorName,
    actorRole: e.actorRole,
    actorRoleLabelAr: e.actorRoleLabelAr,
    summaryAr: e.summaryAr,
    reasonAr: e.reasonAr,
    beforeJson:
      e.beforeJson && typeof e.beforeJson === "object"
        ? (e.beforeJson as Record<string, unknown>)
        : null,
    afterJson:
      e.afterJson && typeof e.afterJson === "object"
        ? (e.afterJson as Record<string, unknown>)
        : null,
    syncedTargets: Array.isArray(e.syncedTargetsJson)
      ? (e.syncedTargetsJson as string[])
      : [],
    source: e.source as "SEEDED" | "LIVE",
    occurredAt: e.occurredAt.toISOString(),
  }));

  // Live Cross-Screen Bridge Cards
  const bridgeCards: CrossScreenBridgeCardDto[] = [
    {
      screenCode: "10-production-board",
      labelAr: "لوحة الإنتاج والمحطات (10/11)",
      href: "/production-board",
      status: "SYNCED",
      summaryAr: `أزمنة المحطات: ${productionBoard.referenceDurations.CLADDING}/${productionBoard.referenceDurations.CUTTING}/${productionBoard.referenceDurations.AUTO_LINE}/${productionBoard.referenceDurations.FRAMES}/${productionBoard.referenceDurations.PACKAGING} د`,
      lastUpdatedAt: productionBoard.updatedAt,
    },
    {
      screenCode: "13-delays",
      labelAr: "مركز المتأخرات والركود (13)",
      href: "/delays",
      status: "SYNCED",
      summaryAr: `عتبة الركود: ${delayCenter.staleThresholdHours} ساعات · التهدئة: ${delayCenter.alertCooldownMinutes} دقيقة`,
      lastUpdatedAt: delayCenter.updatedAt,
    },
    {
      screenCode: "14-inventory",
      labelAr: "المخزون وأفلام التشطيب (14)",
      href: "/inventory",
      status: inventory.allowAdminNegativeAvailableOverride ? "ATTENTION" : "SYNCED",
      summaryAr:
        inventory.unavailableFilmDisplayMode === "SHOW_UNAVAILABLE_BADGE"
          ? "إظهار شارة «غير متوفر» للأفلام"
          : "إخفاء الأفلام غير المتوفرة من التكوين",
      lastUpdatedAt: inventory.updatedAt,
    },
    {
      screenCode: "15-payments",
      labelAr: "المدفوعات وحجز التسليم (15)",
      href: "/payments",
      status: finance.requireFullPaymentBeforeDelivery ? "SYNCED" : "ATTENTION",
      summaryAr: `${finance.requireFullPaymentBeforeDelivery ? "السداد الكامل إلزامي للتسليم" : "تجاوز سياسة السداد الكامل مفعّل"} · دفعة مقدمة ${finance.defaultDownPaymentPct}%`,
      lastUpdatedAt: finance.updatedAt,
    },
    {
      screenCode: "21-tracking",
      labelAr: "صفحة التتبع العامة (21)",
      href: "/track?t=DEMO-VALID-0042&demo=1",
      status: publicTracking.factoryWhatsAppMode === "CONFIGURED" ? "SYNCED" : "ATTENTION",
      summaryAr: `صلاحية الرابط: ${publicTracking.defaultTokenTtlDays} يوماً · واتساب: ${publicTracking.factoryWhatsAppMode === "CONFIGURED" ? "مُفعّل" : "غير مضبوط"}`,
      lastUpdatedAt: publicTracking.updatedAt,
    },
    {
      screenCode: "19-notifications",
      labelAr: "الإشعارات وسياسات واتساب (19)",
      href: "/notifications",
      status: "SYNCED",
      summaryAr: `${commsPolicies.length} سياسة أحداث مفعلة · المراجعة البشرية محمية`,
      lastUpdatedAt: commsPolicies[0]?.updatedAt ?? generatedAt,
    },
  ];

  const activeGuardsCount = [
    finance.requireFullPaymentBeforeDelivery,
    !inventory.allowAdminNegativeAvailableOverride,
    finance.demoModeNoExternalSend,
    identity.requireReasonForCriticalChanges,
    identity.defaultVatRateBps === 1500,
  ].filter(Boolean).length;

  const fullWorkspace: SettingsWorkspaceResponse = {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    generatedAt,
    role: "factory_manager",
    actingPermissions: SETTINGS_ROLE_PERMISSIONS.factory_manager,
    identity,
    calendar,
    printSettings,
    operationalSla,
    productionBoard,
    delayCenter,
    inventory,
    finance,
    publicTracking,
    commsPolicies,
    snapshots,
    auditEvents,
    bridgeCards,
    healthSummary: {
      syncedBridgesCount: bridgeCards.filter((b) => b.status === "SYNCED").length,
      totalBridgesCount: bridgeCards.length,
      activeGuardsCount,
      snapshotsCount: snapshots.length,
      auditEventsCount: auditEvents.length,
      lastUpdatedAt: sysRow?.updatedAt.toISOString() ?? generatedAt,
    },
  };

  return applyRoleSettingsProjection(fullWorkspace, role);
}

// ============================================================================
// SERVER-SIDE ACTION EXECUTOR (RBAC + Cross-Screen Sync + Audit Trail)
// ============================================================================

export async function executeSettingsAction(
  payload: SettingsActionPayload
): Promise<SettingsActionResult> {
  await ensureSettingsSeededSafe();
  const role = payload.role;
  const perms = SETTINGS_ROLE_PERMISSIONS[role];
  if (!perms) {
    throw new SettingsServiceError("دور المستخدم غير صالح.", 400, "INVALID_ROLE");
  }
  if (!perms.canViewSettings) {
    throw new SettingsServiceError(
      `غير مصرح للدور «${perms.titleAr}» بالوصول إلى إعدادات المصنع العامة.`,
      403,
      "FORBIDDEN_ROLE"
    );
  }

  const requireReason = (reason?: string) => {
    const clean = reason?.trim() ?? "";
    if (clean.length < 4) {
      throw new SettingsServiceError(
        "يجب تسجيل سبب التعديل (4 أحرف على الأقل) لحفظه في سجل التدقيق المركزي.",
        400,
        "REASON_REQUIRED"
      );
    }
    return clean;
  };

  const currentWs = await getSettingsWorkspace("factory_manager");

  // 1. SAVE IDENTITY & LOCALE
  if (payload.action === "SAVE_IDENTITY_AND_LOCALE") {
    if (!perms.canEditIdentity) {
      throw new SettingsServiceError(
        `الدور «${perms.titleAr}» غير مخول بتعديل هوية المصنع وإعدادات الضريبة.`,
        403,
        "FORBIDDEN_SECTION"
      );
    }
    const reasonAr = requireReason(payload.reasonAr);
    const check = validateFactoryIdentityPatch(payload.identity);
    if (!check.valid) {
      throw new SettingsServiceError(check.errors.join(" — "), 400, "VALIDATION_ERROR");
    }

    const now = new Date();
    const syncedTargets = ["24-settings", "09-documents", "23-audit"];
    await prisma.factorySystemSettings.update({
      where: { id: "singleton" },
      data: {
        factoryNameAr: payload.identity.factoryNameAr.trim(),
        factoryNameEn: payload.identity.factoryNameEn.trim(),
        cityAr: payload.identity.cityAr.trim(),
        industrialZoneAr: payload.identity.industrialZoneAr.trim(),
        countryAr: payload.identity.countryAr.trim(),
        commercialRegHintAr: payload.identity.commercialRegHintAr.trim(),
        vatRegistrationHint: payload.identity.vatRegistrationHint.trim(),
        officialPhone: payload.identity.officialPhone.trim(),
        officialEmail: payload.identity.officialEmail.trim(),
        timezone: payload.identity.timezone,
        currencyCode: payload.identity.currencyCode,
        currencySymbolAr: payload.identity.currencySymbolAr,
        defaultVatRateBps: payload.identity.defaultVatRateBps,
        warrantyYears: payload.identity.warrantyYears,
        environmentLabelAr: payload.identity.environmentLabelAr.trim(),
        sessionTimeoutMinutes: payload.identity.sessionTimeoutMinutes,
        requireReasonForCriticalChanges:
          payload.identity.requireReasonForCriticalChanges,
        enforceDoubleConfirmForReset:
          payload.identity.enforceDoubleConfirmForReset,
        lastSyncedAt: now,
        lastSyncedBy: perms.defaultActorName,
        updatedBy: perms.defaultActorName,
      },
    });

    if (payload.syncToPublicTracking) {
      await prisma.publicTrackingConfig.upsert({
        where: { id: "singleton" },
        update: { factoryDisplayNameAr: payload.identity.factoryNameAr.trim() },
        create: {
          id: "singleton",
          factoryDisplayNameAr: payload.identity.factoryNameAr.trim(),
        },
      });
      syncedTargets.push("21-tracking");
    }

    await appendSettingsAuditEverywhere({
      sectionCode: "IDENTITY",
      action: "SAVE_IDENTITY_AND_LOCALE",
      role,
      summaryAr: `تحديث هوية المصنع والضريبة (${payload.identity.factoryNameAr} · VAT ${(payload.identity.defaultVatRateBps / 100).toFixed(1)}%)`,
      reasonAr,
      before: currentWs.identity as unknown as Record<string, unknown>,
      after: payload.identity as unknown as Record<string, unknown>,
      syncedTargets,
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr:
        "تم حفظ هوية المصنع وإعدادات الضريبة (تُطبق للأمام فقط دون مساس بالطلبات المعتمدة تاريخياً).",
      warnings: check.warnings,
      workspace,
    };
  }

  // 2. SAVE WORKING CALENDAR & SHIFTS
  if (payload.action === "SAVE_WORKING_CALENDAR") {
    if (!perms.canEditCalendar) {
      throw new SettingsServiceError(
        `الدور «${perms.titleAr}» غير مخول بتعديل ساعات العمل والورديات.`,
        403,
        "FORBIDDEN_SECTION"
      );
    }
    const reasonAr = requireReason(payload.reasonAr);
    const check = validateWorkingCalendarPatch(payload.calendar);
    if (!check.valid) {
      throw new SettingsServiceError(check.errors.join(" — "), 400, "VALIDATION_ERROR");
    }

    const now = new Date();
    await prisma.factorySystemSettings.update({
      where: { id: "singleton" },
      data: {
        workingCalendarJson: payload.calendar as unknown as Prisma.InputJsonValue,
        lastSyncedAt: now,
        lastSyncedBy: perms.defaultActorName,
        updatedBy: perms.defaultActorName,
      },
    });

    // Sync shiftPolicyMode to Screen 13 DelayCenterConfig
    await prisma.delayCenterConfig.upsert({
      where: { id: "singleton" },
      update: { shiftPolicyMode: payload.calendar.shiftPolicyMode },
      create: {
        id: "singleton",
        staleThresholdHours: 4,
        alertCooldownMinutes: 30,
        shiftPolicyMode: payload.calendar.shiftPolicyMode,
        overrunSeverityRulesJson: { warningPct: 80, criticalPct: 150 } as Prisma.InputJsonValue,
        staleSeverityRulesJson: { highMultiplier: 2, criticalMultiplier: 4 } as Prisma.InputJsonValue,
        stationExpectedDurationsJson: (currentWs.delayCenter?.stationExpectedDurations ??
          buildDefaultSnapshotPayload().delayCenter
            .stationExpectedDurations) as unknown as Prisma.InputJsonValue,
      },
    });

    await appendSettingsAuditEverywhere({
      sectionCode: "CALENDAR",
      action: "SAVE_WORKING_CALENDAR",
      role,
      summaryAr: `تحديث تقويم العمل والورديات وسياسة الركود (${payload.calendar.shiftPolicyMode})`,
      reasonAr,
      before: currentWs.calendar as unknown as Record<string, unknown>,
      after: payload.calendar as unknown as Record<string, unknown>,
      syncedTargets: ["24-settings", "13-delays", "23-audit"],
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr: "تم حفظ ساعات العمل والورديات ومزامنة سياسة الركود مع الشاشة 13.",
      workspace,
    };
  }

  // 3. SAVE OPERATIONS, 5-STATION REF DURATIONS & SLA (Forward-Only Sync to 10/11 & 13!)
  if (payload.action === "SAVE_OPERATIONS_AND_SLA") {
    if (!perms.canEditOperations) {
      throw new SettingsServiceError(
        `الدور «${perms.titleAr}» غير مخول بتعديل إعدادات التشغيل والمحطات وعتبات الركود.`,
        403,
        "FORBIDDEN_SECTION"
      );
    }
    const reasonAr = requireReason(payload.reasonAr);
    const check = validateOperationsSyncPatch({
      staleThresholdHours: payload.staleThresholdHours,
      alertCooldownMinutes: payload.alertCooldownMinutes,
      referenceDurations: payload.referenceDurations,
      stationCapacities: payload.stationCapacities,
      operationalSla: payload.operationalSla,
    });
    if (!check.valid) {
      throw new SettingsServiceError(check.errors.join(" — "), 400, "VALIDATION_ERROR");
    }

    const now = new Date();
    const boardStale = Math.min(168, Math.max(1, Math.round(payload.boardStaleThresholdHours || 48)));

    await prisma.$transaction([
      prisma.factorySystemSettings.update({
        where: { id: "singleton" },
        data: {
          operationalSlaJson:
            payload.operationalSla as unknown as Prisma.InputJsonValue,
          lastSyncedAt: now,
          lastSyncedBy: perms.defaultActorName,
          updatedBy: perms.defaultActorName,
        },
      }),
      prisma.productionBoardConfig.upsert({
        where: { id: "singleton" },
        update: {
          staleThresholdHours: boardStale,
          referenceDurationsJson:
            payload.referenceDurations as unknown as Prisma.InputJsonValue,
          stationCapacitiesJson:
            payload.stationCapacities as unknown as Prisma.InputJsonValue,
        },
        create: {
          id: "singleton",
          staleThresholdHours: boardStale,
          referenceDurationsJson:
            payload.referenceDurations as unknown as Prisma.InputJsonValue,
          stationCapacitiesJson:
            payload.stationCapacities as unknown as Prisma.InputJsonValue,
        },
      }),
      prisma.delayCenterConfig.upsert({
        where: { id: "singleton" },
        update: {
          staleThresholdHours: payload.staleThresholdHours,
          alertCooldownMinutes: payload.alertCooldownMinutes,
          stationExpectedDurationsJson:
            payload.referenceDurations as unknown as Prisma.InputJsonValue,
        },
        create: {
          id: "singleton",
          staleThresholdHours: payload.staleThresholdHours,
          alertCooldownMinutes: payload.alertCooldownMinutes,
          shiftPolicyMode: currentWs.delayCenter?.shiftPolicyMode ?? "CONTINUOUS_24H",
          overrunSeverityRulesJson: { warningPct: 80, criticalPct: 150 } as Prisma.InputJsonValue,
          staleSeverityRulesJson: { highMultiplier: 2, criticalMultiplier: 4 } as Prisma.InputJsonValue,
          stationExpectedDurationsJson:
            payload.referenceDurations as unknown as Prisma.InputJsonValue,
        },
      }),
    ]);

    await appendSettingsAuditEverywhere({
      sectionCode: "OPERATIONS_SYNC",
      action: "SAVE_OPERATIONS_AND_SLA",
      role,
      summaryAr: `مزامنة أزمنة المحطات الخمس وعتبة الركود (${payload.staleThresholdHours}h) ومهل SLA للأمام فقط`,
      reasonAr,
      before: {
        delayStaleHours: currentWs.delayCenter?.staleThresholdHours,
        referenceDurations: currentWs.productionBoard?.referenceDurations,
        operationalSla: currentWs.operationalSla,
      },
      after: {
        delayStaleHours: payload.staleThresholdHours,
        referenceDurations: payload.referenceDurations,
        operationalSla: payload.operationalSla,
      },
      syncedTargets: ["10-production-board", "11-station", "13-delays", "25-workflow", "23-audit"],
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr:
        "تم حفظ ومزامنة أزمنة المحطات الخمس وعتبة الركود ومهل SLA للأمام فقط (دون تعديل أي عمليات مسجلة تاريخياً).",
      workspace,
    };
  }

  // 4. SAVE FINANCE & INVENTORY POLICIES (Live Sync to Screen 14 & Screen 15!)
  if (payload.action === "SAVE_FINANCE_AND_INVENTORY") {
    if (payload.finance && !perms.canEditFinance) {
      throw new SettingsServiceError(
        `الدور «${perms.titleAr}» غير مخول بتعديل سياسات المالية وحجز التسليم.`,
        403,
        "FORBIDDEN_FINANCE"
      );
    }
    if (payload.inventory && !perms.canEditInventory) {
      throw new SettingsServiceError(
        `الدور «${perms.titleAr}» غير مخول بتعديل سياسات المخزون وأفلام التشطيب.`,
        403,
        "FORBIDDEN_INVENTORY"
      );
    }
    const reasonAr = requireReason(payload.reasonAr);
    const check = validateFinanceInventoryPatch({
      finance: payload.finance,
      inventory: payload.inventory,
    });
    if (!check.valid) {
      throw new SettingsServiceError(check.errors.join(" — "), 400, "VALIDATION_ERROR");
    }

    const syncedTargets = ["24-settings", "23-audit"];

    if (payload.finance) {
      await prisma.financeSystemConfig.upsert({
        where: { id: "singleton" },
        update: {
          requireFullPaymentBeforeDelivery:
            payload.finance.requireFullPaymentBeforeDelivery,
          defaultDownPaymentPct: payload.finance.defaultDownPaymentPct,
          reminderCooldownHours: payload.finance.reminderCooldownHours,
          autoConfirmFactoryCash: payload.finance.autoConfirmFactoryCash,
          demoModeNoExternalSend: payload.finance.demoModeNoExternalSend,
        },
        create: {
          id: "singleton",
          ...payload.finance,
        },
      });
      syncedTargets.push("15-payments", "16-delivery");
    }

    if (payload.inventory) {
      await prisma.inventorySystemConfig.upsert({
        where: { id: "singleton" },
        update: {
          unavailableFilmDisplayMode:
            payload.inventory.unavailableFilmDisplayMode,
          allowPartialAllocationOnShortage:
            payload.inventory.allowPartialAllocationOnShortage,
          allowAdminNegativeAvailableOverride:
            payload.inventory.allowAdminNegativeAvailableOverride,
        },
        create: {
          id: "singleton",
          ...payload.inventory,
        },
      });
      syncedTargets.push("14-inventory", "03-configurator");
    }

    await prisma.factorySystemSettings.update({
      where: { id: "singleton" },
      data: {
        lastSyncedAt: new Date(),
        lastSyncedBy: perms.defaultActorName,
        updatedBy: perms.defaultActorName,
      },
    });

    await appendSettingsAuditEverywhere({
      sectionCode: "FINANCE_INVENTORY",
      action: "SAVE_FINANCE_AND_INVENTORY",
      role,
      summaryAr: "تحديث ومزامنة سياسات المالية وحجز التسليم والمخزون عبر الشاشتين 14 و15",
      reasonAr,
      before: {
        finance: currentWs.finance,
        inventory: currentWs.inventory,
      },
      after: {
        finance: payload.finance ?? currentWs.finance,
        inventory: payload.inventory ?? currentWs.inventory,
      },
      syncedTargets,
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr: "تم حفظ ومزامنة سياسات المالية والمخزون الحية بنجاح.",
      warnings: check.warnings,
      workspace,
    };
  }

  // 5. SAVE PUBLIC TRACKING & COMMS NOTIFICATION POLICIES (Screen 21 & Screen 19!)
  if (payload.action === "SAVE_TRACKING_AND_COMMS") {
    if (!perms.canEditTrackingComms) {
      throw new SettingsServiceError(
        `الدور «${perms.titleAr}» غير مخول بتعديل إعدادات التتبع العام أو سياسات الإشعارات.`,
        403,
        "FORBIDDEN_SECTION"
      );
    }
    const reasonAr = requireReason(payload.reasonAr);
    const syncedTargets = ["24-settings", "23-audit"];

    if (payload.publicTracking) {
      const check = validateTrackingCommsPatch(payload.publicTracking);
      if (!check.valid) {
        throw new SettingsServiceError(check.errors.join(" — "), 400, "VALIDATION_ERROR");
      }
      await prisma.publicTrackingConfig.upsert({
        where: { id: "singleton" },
        update: {
          factoryDisplayNameAr: payload.publicTracking.factoryDisplayNameAr.trim(),
          factorySubtitleAr: payload.publicTracking.factorySubtitleAr.trim(),
          factoryWhatsAppNumber:
            payload.publicTracking.factoryWhatsAppMode === "CONFIGURED"
              ? check.normalizedPhone
              : null,
          factoryWhatsAppMode: payload.publicTracking.factoryWhatsAppMode,
          defaultTokenTtlDays: payload.publicTracking.defaultTokenTtlDays,
          rateLimitMaxPerMinute: payload.publicTracking.rateLimitMaxPerMinute,
          unifyInvalidAndExpiredErrors:
            payload.publicTracking.unifyInvalidAndExpiredErrors,
        },
        create: {
          id: "singleton",
          factoryDisplayNameAr: payload.publicTracking.factoryDisplayNameAr.trim(),
          factorySubtitleAr: payload.publicTracking.factorySubtitleAr.trim(),
          factoryWhatsAppNumber:
            payload.publicTracking.factoryWhatsAppMode === "CONFIGURED"
              ? check.normalizedPhone
              : null,
          factoryWhatsAppMode: payload.publicTracking.factoryWhatsAppMode,
          defaultTokenTtlDays: payload.publicTracking.defaultTokenTtlDays,
          rateLimitMaxPerMinute: payload.publicTracking.rateLimitMaxPerMinute,
          unifyInvalidAndExpiredErrors:
            payload.publicTracking.unifyInvalidAndExpiredErrors,
        },
      });
      syncedTargets.push("21-tracking");
    }

    if (payload.commsPolicyUpdate) {
      const p = payload.commsPolicyUpdate;
      await prisma.commsNotificationPolicy.upsert({
        where: { eventType: p.eventType },
        update: {
          internalEnabled: p.internalEnabled,
          whatsappEnabled: p.whatsappEnabled,
          requireHumanReview: p.requireHumanReview,
          duplicatePolicy: p.duplicatePolicy,
          updatedBy: perms.defaultActorName,
        },
        create: {
          eventType: p.eventType,
          internalEnabled: p.internalEnabled,
          internalTargetRolesJson: ["factory_manager", "coordinator"] as Prisma.InputJsonValue,
          whatsappEnabled: p.whatsappEnabled,
          requireHumanReview: p.requireHumanReview,
          duplicatePolicy: p.duplicatePolicy,
          updatedBy: perms.defaultActorName,
        },
      });
      syncedTargets.push("19-notifications");
    }

    await appendSettingsAuditEverywhere({
      sectionCode: "TRACKING_COMMS",
      action: "SAVE_TRACKING_AND_COMMS",
      role,
      summaryAr: payload.commsPolicyUpdate
        ? `تحديث سياسة إشعارات الحدث (${payload.commsPolicyUpdate.eventType})`
        : "تحديث ومزامنة إعدادات التتبع العام الآمن (21-tracking)",
      reasonAr,
      before: payload.publicTracking
        ? (currentWs.publicTracking as unknown as Record<string, unknown>)
        : null,
      after: (payload.publicTracking ?? payload.commsPolicyUpdate) as unknown as Record<string, unknown>,
      syncedTargets,
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr: "تم حفظ ومزامنة إعدادات التتبع العام والإشعارات بنجاح.",
      workspace,
    };
  }

  // 6. SAVE PRINT & DOCUMENTS STANDARDS (Screen 09)
  if (payload.action === "SAVE_PRINT_STANDARDS") {
    if (!perms.canEditPrint) {
      throw new SettingsServiceError(
        `الدور «${perms.titleAr}» غير مخول بتعديل معايير الطباعة والملصقات.`,
        403,
        "FORBIDDEN_SECTION"
      );
    }
    const reasonAr = requireReason(payload.reasonAr);
    const check = validatePrintSettingsPatch(payload.printSettings);
    if (!check.valid) {
      throw new SettingsServiceError(check.errors.join(" — "), 400, "VALIDATION_ERROR");
    }

    await prisma.factorySystemSettings.update({
      where: { id: "singleton" },
      data: {
        printSettingsJson:
          payload.printSettings as unknown as Prisma.InputJsonValue,
        lastSyncedAt: new Date(),
        lastSyncedBy: perms.defaultActorName,
        updatedBy: perms.defaultActorName,
      },
    });

    await appendSettingsAuditEverywhere({
      sectionCode: "PRINT_DOCS",
      action: "SAVE_PRINT_STANDARDS",
      role,
      summaryAr: `تحديث معايير طباعة المستندات ومقاس ملصق QR الافتراضي (${payload.printSettings.defaultLabelPreset})`,
      reasonAr,
      before: currentWs.printSettings as unknown as Record<string, unknown>,
      after: payload.printSettings as unknown as Record<string, unknown>,
      syncedTargets: ["09-documents", "24-settings", "23-audit"],
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr: "تم حفظ معايير الطباعة وملصقات QR والإقرارات النظامية.",
      workspace,
    };
  }

  // Helper to build current snapshot payload
  const buildLivePayload = (): SettingsSnapshotPayload => ({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    identity: currentWs.identity!,
    calendar: currentWs.calendar!,
    printSettings: currentWs.printSettings!,
    operationalSla: currentWs.operationalSla!,
    productionBoard: {
      staleThresholdHours: currentWs.productionBoard!.staleThresholdHours,
      referenceDurations: currentWs.productionBoard!.referenceDurations,
      stationCapacities: currentWs.productionBoard!.stationCapacities,
    },
    delayCenter: {
      staleThresholdHours: currentWs.delayCenter!.staleThresholdHours,
      alertCooldownMinutes: currentWs.delayCenter!.alertCooldownMinutes,
      shiftPolicyMode: currentWs.delayCenter!.shiftPolicyMode,
      stationExpectedDurations: currentWs.delayCenter!.stationExpectedDurations,
    },
    inventory: {
      unavailableFilmDisplayMode: currentWs.inventory!.unavailableFilmDisplayMode,
      allowPartialAllocationOnShortage:
        currentWs.inventory!.allowPartialAllocationOnShortage,
      allowAdminNegativeAvailableOverride:
        currentWs.inventory!.allowAdminNegativeAvailableOverride,
    },
    finance: {
      requireFullPaymentBeforeDelivery:
        currentWs.finance!.requireFullPaymentBeforeDelivery,
      defaultDownPaymentPct: currentWs.finance!.defaultDownPaymentPct,
      reminderCooldownHours: currentWs.finance!.reminderCooldownHours,
      autoConfirmFactoryCash: currentWs.finance!.autoConfirmFactoryCash,
      demoModeNoExternalSend: currentWs.finance!.demoModeNoExternalSend,
    },
    publicTracking: {
      factoryDisplayNameAr: currentWs.publicTracking!.factoryDisplayNameAr,
      factorySubtitleAr: currentWs.publicTracking!.factorySubtitleAr,
      factoryWhatsAppNumber: currentWs.publicTracking!.factoryWhatsAppNumber,
      factoryWhatsAppMode: currentWs.publicTracking!.factoryWhatsAppMode,
      defaultTokenTtlDays: currentWs.publicTracking!.defaultTokenTtlDays,
      rateLimitMaxPerMinute: currentWs.publicTracking!.rateLimitMaxPerMinute,
      unifyInvalidAndExpiredErrors:
        currentWs.publicTracking!.unifyInvalidAndExpiredErrors,
    },
  });

  // 7. CREATE POINT-IN-TIME SNAPSHOT BACKUP
  if (payload.action === "CREATE_SNAPSHOT") {
    if (!perms.canManageSnapshots) {
      throw new SettingsServiceError(
        `إنشاء النسخ الاحتياطية للإعدادات متاح لمدير المصنع فقط.`,
        403,
        "FORBIDDEN_SNAPSHOT"
      );
    }
    const title = payload.titleAr?.trim();
    if (!title || title.length < 3) {
      throw new SettingsServiceError("يرجى إدخال عنوان واضح للنسخة الاحتياطية.", 400);
    }

    const code = `CFG-SNAP-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(Math.random() * 900 + 100)}`;
    const snapPayload = buildLivePayload();

    await prisma.factorySettingsSnapshot.create({
      data: {
        snapshotCode: code,
        titleAr: title,
        notesAr: payload.notesAr?.trim() || null,
        triggerType: "MANUAL_BACKUP",
        schemaVersion: SETTINGS_SCHEMA_VERSION,
        payloadJson: snapPayload as unknown as Prisma.InputJsonValue,
        createdBy: perms.defaultActorName,
        createdByRole: perms.titleAr,
        source: "LIVE",
      },
    });

    await appendSettingsAuditEverywhere({
      sectionCode: "SNAPSHOT_BACKUP",
      action: "CREATE_SNAPSHOT",
      role,
      summaryAr: `إنشاء لقطة نسخ احتياطي كاملة للإعدادات (${code}: ${title})`,
      reasonAr: payload.notesAr?.trim() || "نسخة احتياطية يدوية للإعدادات الموحدة.",
      before: null,
      after: { snapshotCode: code, titleAr: title },
      syncedTargets: ["24-settings", "23-audit"],
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr: `تم إنشاء اللقطة الاحتياطية (${code}) بنجاح.`,
      workspace,
    };
  }

  // 8. SAFE RESTORE SNAPSHOT (Auto-saves safety backup first!)
  if (payload.action === "RESTORE_SNAPSHOT") {
    if (!perms.canManageSnapshots) {
      throw new SettingsServiceError(
        "استعادة لقطة إعدادات متاحة لمدير المصنع فقط.",
        403,
        "FORBIDDEN_RESTORE"
      );
    }
    const reasonAr = requireReason(payload.reasonAr);
    const targetSnap = await prisma.factorySettingsSnapshot.findUnique({
      where: { snapshotCode: payload.snapshotCode },
    });
    if (!targetSnap) {
      throw new SettingsServiceError("اللقطة الاحتياطية المطلوبة غير موجودة.", 404);
    }

    // Create automatic safety backup BEFORE overwriting live settings
    const preCode = `CFG-AUTO-${Date.now().toString().slice(-6)}`;
    await prisma.factorySettingsSnapshot.create({
      data: {
        snapshotCode: preCode,
        titleAr: `نسخة أمان تلقائية قبل استعادة ${targetSnap.snapshotCode}`,
        notesAr: reasonAr,
        triggerType: "AUTO_BEFORE_RESTORE",
        schemaVersion: SETTINGS_SCHEMA_VERSION,
        payloadJson: buildLivePayload() as unknown as Prisma.InputJsonValue,
        createdBy: perms.defaultActorName,
        createdByRole: perms.titleAr,
        source: "LIVE",
      },
    });

    const targetPayload =
      targetSnap.payloadJson as unknown as SettingsSnapshotPayload;
    const syncedTargets = await applySnapshotPayloadToAllTables(
      targetPayload,
      perms.defaultActorName
    );

    await appendSettingsAuditEverywhere({
      sectionCode: "SNAPSHOT_BACKUP",
      action: "RESTORE_SNAPSHOT",
      role,
      summaryAr: `استعادة لقطة الإعدادات ${targetSnap.snapshotCode} (مع حفظ نسخة أمان تلقائية ${preCode})`,
      reasonAr,
      before: { safetySnapshot: preCode },
      after: { restoredSnapshot: targetSnap.snapshotCode },
      syncedTargets: [...syncedTargets, "23-audit"],
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr: `تمت استعادة الإعدادات من اللقطة ${targetSnap.snapshotCode} ومزامنتها عبر المنصة، بعد حفظ نسخة أمان تلقائية (${preCode}).`,
      workspace,
    };
  }

  // 9. VALIDATED JSON IMPORT
  if (payload.action === "IMPORT_SETTINGS_JSON") {
    if (!perms.canImportExport) {
      throw new SettingsServiceError(
        "استيراد ملف إعدادات JSON متاح لمدير المصنع فقط.",
        403,
        "FORBIDDEN_IMPORT"
      );
    }
    const reasonAr = requireReason(payload.reasonAr);
    const livePayload = buildLivePayload();
    const { report, parsed } = validateSettingsImportJson(
      payload.rawJson,
      livePayload
    );

    if (!report.valid || !parsed) {
      const workspace = await getSettingsWorkspace(role);
      return {
        ok: false,
        messageAr: `تعذر استيراد ملف الإعدادات بسبب ${report.errors.length} أخطاء تحقق. لم يتم تغيير أي إعداد.`,
        workspace,
        importReport: report,
      };
    }

    const preCode = `CFG-IMP-${Date.now().toString().slice(-6)}`;
    await prisma.factorySettingsSnapshot.create({
      data: {
        snapshotCode: preCode,
        titleAr: "نسخة أمان تلقائية قبل استيراد JSON",
        notesAr: reasonAr,
        triggerType: "IMPORTED_JSON",
        schemaVersion: SETTINGS_SCHEMA_VERSION,
        payloadJson: livePayload as unknown as Prisma.InputJsonValue,
        createdBy: perms.defaultActorName,
        createdByRole: perms.titleAr,
        source: "IMPORTED_JSON",
      },
    });

    const syncedTargets = await applySnapshotPayloadToAllTables(
      parsed,
      perms.defaultActorName
    );

    await appendSettingsAuditEverywhere({
      sectionCode: "IMPORT_EXPORT",
      action: "IMPORT_SETTINGS_JSON",
      role,
      summaryAr: `استيراد وتطبيق ملف إعدادات JSON (${report.changedFieldsCount} حقول متغيرة)`,
      reasonAr,
      before: { safetySnapshot: preCode },
      after: { changedFieldsCount: report.changedFieldsCount },
      syncedTargets: [...syncedTargets, "23-audit"],
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr: `تم التحقق واستيراد الإعدادات (${report.changedFieldsCount} حقول متغيرة) مع حفظ نسخة أمان تلقائية (${preCode}).`,
      warnings: report.warnings,
      workspace,
      importReport: report,
    };
  }

  // 10. RESET TO FACTORY DEFAULTS (Preserves LIVE snapshots & audit history!)
  if (payload.action === "RESET_DEFAULT_SETTINGS") {
    if (!perms.canManageSnapshots) {
      throw new SettingsServiceError(
        "إعادة ضبط الإعدادات القياسية متاحة لمدير المصنع فقط.",
        403,
        "FORBIDDEN_RESET"
      );
    }
    const reasonAr = requireReason(payload.reasonAr);
    const defaults = buildDefaultSnapshotPayload();
    const syncedTargets = await applySnapshotPayloadToAllTables(
      defaults,
      perms.defaultActorName
    );

    await appendSettingsAuditEverywhere({
      sectionCode: "SNAPSHOT_BACKUP",
      action: "RESET_DEFAULT_SETTINGS",
      role,
      summaryAr: "إعادة ضبط إعدادات المصنع العامة إلى القيم المرجعية القياسية (مع حفظ سجل التدقيق واللقطات)",
      reasonAr,
      before: null,
      after: { resetTo: "SINDEAN_DEFAULTS_V24" },
      syncedTargets: [...syncedTargets, "23-audit"],
    });

    const workspace = await getSettingsWorkspace(role);
    return {
      ok: true,
      messageAr: "تمت إعادة ضبط إعدادات المصنع إلى القيم المرجعية القياسية ومزامنتها.",
      workspace,
    };
  }

  throw new SettingsServiceError("إجراء غير مدعوم.", 400);
}
