import { Prisma, type PrismaClient } from "@prisma/client";
import {
  DEFAULT_FACTORY_IDENTITY,
  DEFAULT_OPERATIONAL_SLA,
  DEFAULT_PRINT_SETTINGS,
  DEFAULT_WORKING_CALENDAR,
  STATION_5_LABELS,
} from "../src/domain/settings/config";
import {
  SETTINGS_SCHEMA_VERSION,
  type ProductionStation5Key,
  type SettingsSnapshotPayload,
} from "../src/domain/settings/types";

export function buildDefaultSnapshotPayload(): SettingsSnapshotPayload {
  const referenceDurations = Object.fromEntries(
    STATION_5_LABELS.map((s) => [s.code, s.defaultMinutes])
  ) as Record<ProductionStation5Key, number>;
  const stationCapacities = Object.fromEntries(
    STATION_5_LABELS.map((s) => [s.code, s.defaultCapacity])
  ) as Record<ProductionStation5Key, number>;

  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    identity: DEFAULT_FACTORY_IDENTITY,
    calendar: DEFAULT_WORKING_CALENDAR,
    printSettings: DEFAULT_PRINT_SETTINGS,
    operationalSla: DEFAULT_OPERATIONAL_SLA,
    productionBoard: {
      staleThresholdHours: 48,
      referenceDurations,
      stationCapacities,
    },
    delayCenter: {
      staleThresholdHours: 4,
      alertCooldownMinutes: 30,
      shiftPolicyMode: "CONTINUOUS_24H",
      stationExpectedDurations: referenceDurations,
    },
    inventory: {
      unavailableFilmDisplayMode: "SHOW_UNAVAILABLE_BADGE",
      allowPartialAllocationOnShortage: true,
      allowAdminNegativeAvailableOverride: false,
    },
    finance: {
      requireFullPaymentBeforeDelivery: true,
      defaultDownPaymentPct: 40,
      reminderCooldownHours: 24,
      autoConfirmFactoryCash: false,
      demoModeNoExternalSend: true,
    },
    publicTracking: {
      factoryDisplayNameAr: DEFAULT_FACTORY_IDENTITY.factoryNameAr,
      factorySubtitleAr: "تابع مراحل طلب أبوابك من الاعتماد حتى التسليم.",
      factoryWhatsAppNumber: null,
      factoryWhatsAppMode: "UNCONFIGURED",
      defaultTokenTtlDays: 30,
      rateLimitMaxPerMinute: 60,
      unifyInvalidAndExpiredErrors: false,
    },
  };
}

/**
 * Concurrency-safe seed for SINDEAN Screen 24-settings — Factory General Settings (/settings).
 * Preserves LIVE snapshots and LIVE audit events on demo reset!
 */
export async function seedFactorySettingsData(
  prisma: PrismaClient,
  forceResetDefaults = false
): Promise<void> {
  if (!forceResetDefaults) {
    const existing = await prisma.factorySystemSettings.findUnique({
      where: { id: "singleton" },
    });
    if (existing) return;
  }

  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const baselinePayload = buildDefaultSnapshotPayload();

  await prisma.factorySystemSettings.upsert({
    where: { id: "singleton" },
    update: forceResetDefaults
      ? {
          schemaVersion: SETTINGS_SCHEMA_VERSION,
          factoryNameAr: DEFAULT_FACTORY_IDENTITY.factoryNameAr,
          factoryNameEn: DEFAULT_FACTORY_IDENTITY.factoryNameEn,
          cityAr: DEFAULT_FACTORY_IDENTITY.cityAr,
          industrialZoneAr: DEFAULT_FACTORY_IDENTITY.industrialZoneAr,
          countryAr: DEFAULT_FACTORY_IDENTITY.countryAr,
          commercialRegHintAr: DEFAULT_FACTORY_IDENTITY.commercialRegHintAr,
          vatRegistrationHint: DEFAULT_FACTORY_IDENTITY.vatRegistrationHint,
          officialPhone: DEFAULT_FACTORY_IDENTITY.officialPhone,
          officialEmail: DEFAULT_FACTORY_IDENTITY.officialEmail,
          timezone: DEFAULT_FACTORY_IDENTITY.timezone,
          currencyCode: DEFAULT_FACTORY_IDENTITY.currencyCode,
          currencySymbolAr: DEFAULT_FACTORY_IDENTITY.currencySymbolAr,
          defaultVatRateBps: DEFAULT_FACTORY_IDENTITY.defaultVatRateBps,
          warrantyYears: DEFAULT_FACTORY_IDENTITY.warrantyYears,
          environmentLabelAr: DEFAULT_FACTORY_IDENTITY.environmentLabelAr,
          workingCalendarJson:
            DEFAULT_WORKING_CALENDAR as unknown as Prisma.InputJsonValue,
          printSettingsJson:
            DEFAULT_PRINT_SETTINGS as unknown as Prisma.InputJsonValue,
          operationalSlaJson:
            DEFAULT_OPERATIONAL_SLA as unknown as Prisma.InputJsonValue,
          sessionTimeoutMinutes: DEFAULT_FACTORY_IDENTITY.sessionTimeoutMinutes,
          requireReasonForCriticalChanges:
            DEFAULT_FACTORY_IDENTITY.requireReasonForCriticalChanges,
          enforceDoubleConfirmForReset:
            DEFAULT_FACTORY_IDENTITY.enforceDoubleConfirmForReset,
          lastSyncedAt: now,
          lastSyncedBy: "م. عبدالكريم السديري",
          updatedBy: "م. عبدالكريم السديري",
        }
      : {},
    create: {
      id: "singleton",
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      factoryNameAr: DEFAULT_FACTORY_IDENTITY.factoryNameAr,
      factoryNameEn: DEFAULT_FACTORY_IDENTITY.factoryNameEn,
      cityAr: DEFAULT_FACTORY_IDENTITY.cityAr,
      industrialZoneAr: DEFAULT_FACTORY_IDENTITY.industrialZoneAr,
      countryAr: DEFAULT_FACTORY_IDENTITY.countryAr,
      commercialRegHintAr: DEFAULT_FACTORY_IDENTITY.commercialRegHintAr,
      vatRegistrationHint: DEFAULT_FACTORY_IDENTITY.vatRegistrationHint,
      officialPhone: DEFAULT_FACTORY_IDENTITY.officialPhone,
      officialEmail: DEFAULT_FACTORY_IDENTITY.officialEmail,
      timezone: DEFAULT_FACTORY_IDENTITY.timezone,
      currencyCode: DEFAULT_FACTORY_IDENTITY.currencyCode,
      currencySymbolAr: DEFAULT_FACTORY_IDENTITY.currencySymbolAr,
      defaultVatRateBps: DEFAULT_FACTORY_IDENTITY.defaultVatRateBps,
      warrantyYears: DEFAULT_FACTORY_IDENTITY.warrantyYears,
      environmentLabelAr: DEFAULT_FACTORY_IDENTITY.environmentLabelAr,
      workingCalendarJson:
        DEFAULT_WORKING_CALENDAR as unknown as Prisma.InputJsonValue,
      printSettingsJson:
        DEFAULT_PRINT_SETTINGS as unknown as Prisma.InputJsonValue,
      operationalSlaJson:
        DEFAULT_OPERATIONAL_SLA as unknown as Prisma.InputJsonValue,
      sessionTimeoutMinutes: DEFAULT_FACTORY_IDENTITY.sessionTimeoutMinutes,
      requireReasonForCriticalChanges:
        DEFAULT_FACTORY_IDENTITY.requireReasonForCriticalChanges,
      enforceDoubleConfirmForReset:
        DEFAULT_FACTORY_IDENTITY.enforceDoubleConfirmForReset,
      lastSyncedAt: daysAgo(2),
      lastSyncedBy: "م. عبدالكريم السديري",
      updatedBy: "م. عبدالكريم السديري",
    },
  });

  // Seed baseline immutable snapshot
  await prisma.factorySettingsSnapshot.upsert({
    where: { snapshotCode: "CFG-SNAP-2026-001" },
    update: {},
    create: {
      snapshotCode: "CFG-SNAP-2026-001",
      titleAr: "اللقطة المرجعية القياسية لمصنع سنديان (الرياض)",
      notesAr:
        "الإعدادات التأسيسية المعتمدة: ضريبة 15%، 5 محطات + بوابة جودة مستقلة، حجز التسليم بالسداد الكامل، ركود 4 ساعات، وضمان 15 سنة.",
      triggerType: "SEEDED",
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      payloadJson: baselinePayload as unknown as Prisma.InputJsonValue,
      createdBy: "م. عبدالكريم السديري",
      createdByRole: "مدير المصنع",
      source: "SEEDED",
      createdAt: daysAgo(5),
    },
  });

  // Seed initial settings audit trail entries
  const seededAudits = [
    {
      eventId: "SET-AUD-2026-001",
      sectionCode: "IDENTITY",
      action: "INIT_BASELINE_CONFIG",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      actorRoleLabelAr: "مدير المصنع",
      summaryAr:
        "اعتماد الإعدادات المرجعية لهوية مصنع سنديان (الرياض، SAR، ضريبة 15%، ضمان 15 سنة).",
      reasonAr: "تهيئة الإعدادات الموحدة لمنصة مصنع سنديان لأبواب WPC.",
      syncedTargetsJson: ["09-documents", "21-tracking", "23-audit"],
      occurredAt: daysAgo(5),
    },
    {
      eventId: "SET-AUD-2026-002",
      sectionCode: "OPERATIONS_SYNC",
      action: "SYNC_STATIONS_AND_DELAYS",
      actorId: "USR-PM-001",
      actorName: "م. راشد القحطاني",
      actorRole: "production_manager",
      actorRoleLabelAr: "مدير الإنتاج",
      summaryAr:
        "مزامنة الأزمنة المرجعية للمحطات الخمس (14/12/18/15/10 دقيقة) وعتبة الركود 4 ساعات.",
      reasonAr: "توحيد عتبات المراقبة بين برج الإنتاج (10) ومركز المتأخرات (13).",
      syncedTargetsJson: ["10-production-board", "11-station", "13-delays"],
      occurredAt: daysAgo(2),
    },
  ];

  for (const ev of seededAudits) {
    await prisma.factorySettingsAuditEvent.upsert({
      where: { eventId: ev.eventId },
      update: {},
      create: {
        ...ev,
        beforeJson: Prisma.JsonNull,
        afterJson: Prisma.JsonNull,
        syncedTargetsJson: ev.syncedTargetsJson as unknown as Prisma.InputJsonValue,
        source: "SEEDED",
      },
    });
  }
}
