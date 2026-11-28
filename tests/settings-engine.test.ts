import { describe, expect, it } from "vitest";
import { buildDefaultSnapshotPayload } from "../prisma/seed-settings";
import {
  DEFAULT_FACTORY_IDENTITY,
  DEFAULT_OPERATIONAL_SLA,
  DEFAULT_PRINT_SETTINGS,
  DEFAULT_WORKING_CALENDAR,
} from "@/domain/settings/config";
import {
  computeSettingsDiff,
  normalizeSaudiWhatsAppNumber,
  validateFactoryIdentityPatch,
  validateFinanceInventoryPatch,
  validateOperationsSyncPatch,
  validatePrintSettingsPatch,
  validateSettingsImportJson,
  validateTrackingCommsPatch,
  validateWorkingCalendarPatch,
} from "@/domain/settings/engine";

describe("Screen 24-settings — Pure Settings Validation & Diff Engine", () => {
  it("validates factory identity bounds and warns on non-standard VAT rate", () => {
    const ok = validateFactoryIdentityPatch(DEFAULT_FACTORY_IDENTITY);
    expect(ok.valid).toBe(true);
    expect(ok.warnings).toHaveLength(0);

    const warnVat = validateFactoryIdentityPatch({
      ...DEFAULT_FACTORY_IDENTITY,
      defaultVatRateBps: 1000,
    });
    expect(warnVat.valid).toBe(true);
    expect(warnVat.warnings.length).toBeGreaterThan(0);

    const bad = validateFactoryIdentityPatch({
      ...DEFAULT_FACTORY_IDENTITY,
      factoryNameAr: "س",
      defaultVatRateBps: 9000,
      warrantyYears: 0,
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(3);
  });

  it("validates calendar workdays, shifts, operations durations, finance/inventory & print compliance", () => {
    const calBad = validateWorkingCalendarPatch({
      ...DEFAULT_WORKING_CALENDAR,
      workDays: DEFAULT_WORKING_CALENDAR.workDays.map((d) => ({
        ...d,
        isWorkingDay: false,
      })),
    });
    expect(calBad.valid).toBe(false);

    const opsBad = validateOperationsSyncPatch({
      staleThresholdHours: 0,
      alertCooldownMinutes: 2,
      referenceDurations: {
        CLADDING: 1,
        CUTTING: 12,
        AUTO_LINE: 18,
        FRAMES: 15,
        PACKAGING: 10,
      },
      stationCapacities: {
        CLADDING: 4,
        CUTTING: 4,
        AUTO_LINE: 3,
        FRAMES: 4,
        PACKAGING: 4,
      },
      operationalSla: DEFAULT_OPERATIONAL_SLA,
    });
    expect(opsBad.valid).toBe(false);
    expect(opsBad.errors.length).toBeGreaterThanOrEqual(3);

    const finWarn = validateFinanceInventoryPatch({
      finance: {
        requireFullPaymentBeforeDelivery: false,
        defaultDownPaymentPct: 40,
        reminderCooldownHours: 24,
        autoConfirmFactoryCash: false,
        demoModeNoExternalSend: true,
      },
    });
    expect(finWarn.valid).toBe(true);
    expect(finWarn.warnings.length).toBeGreaterThan(0);

    const prnBad = validatePrintSettingsPatch({
      ...DEFAULT_PRINT_SETTINGS,
      nonZatcaStatementNoticeAr: "كشف عادي",
    });
    expect(prnBad.valid).toBe(false);
  });

  it("normalizes Saudi E.164 WhatsApp numbers and blocks invalid configured tracking numbers", () => {
    expect(normalizeSaudiWhatsAppNumber("0501000999")).toBe("+966501000999");
    expect(normalizeSaudiWhatsAppNumber("966501000999")).toBe("+966501000999");

    const badTrk = validateTrackingCommsPatch({
      factoryDisplayNameAr: "مصنع سنديان",
      factorySubtitleAr: "تابع طلبك",
      factoryWhatsAppNumber: "12345",
      factoryWhatsAppMode: "CONFIGURED",
      defaultTokenTtlDays: 30,
      rateLimitMaxPerMinute: 60,
      unifyInvalidAndExpiredErrors: false,
    });
    expect(badTrk.valid).toBe(false);

    const goodTrk = validateTrackingCommsPatch({
      factoryDisplayNameAr: "مصنع سنديان",
      factorySubtitleAr: "تابع طلبك",
      factoryWhatsAppNumber: "0501000999",
      factoryWhatsAppMode: "CONFIGURED",
      defaultTokenTtlDays: 30,
      rateLimitMaxPerMinute: 60,
      unifyInvalidAndExpiredErrors: true,
    });
    expect(goodTrk.valid).toBe(true);
    expect(goodTrk.normalizedPhone).toBe("+966501000999");
  });

  it("computes semantic diffs and rejects invalid schema versions on JSON import", () => {
    const base = buildDefaultSnapshotPayload();
    const modified = {
      ...base,
      delayCenter: { ...base.delayCenter, staleThresholdHours: 6 },
      finance: { ...base.finance, defaultDownPaymentPct: 50 },
    };

    const diffs = computeSettingsDiff(base, modified);
    expect(diffs).toHaveLength(2);

    const badImport = validateSettingsImportJson(
      JSON.stringify({ schemaVersion: "1.0.0", payload: modified }),
      base
    );
    expect(badImport.report.valid).toBe(false);

    const goodImport = validateSettingsImportJson(
      JSON.stringify({ schemaVersion: "24.1.0", payload: modified }),
      base
    );
    expect(goodImport.report.valid).toBe(true);
    expect(goodImport.report.changedFieldsCount).toBe(2);
  });
});
