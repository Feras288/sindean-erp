import {
  SETTINGS_ROLE_PERMISSIONS,
  STATION_5_LABELS,
} from "./config";
import {
  SETTINGS_SCHEMA_VERSION,
  type FactoryIdentitySettingsDto,
  type FactoryOperationalSlaDto,
  type FactoryPrintSettingsDto,
  type FactoryWorkingCalendarDto,
  type LiveFinanceConfigDto,
  type LiveInventoryConfigDto,
  type LivePublicTrackingConfigDto,
  type ProductionStation5Key,
  type SettingsDiffEntry,
  type SettingsImportValidationReport,
  type SettingsRoleKey,
  type SettingsSnapshotPayload,
  type SettingsWorkspaceResponse,
} from "./types";

const SAUDI_WHATSAPP_E164 = /^\+9665\d{8}$/;
const TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function formatRiyadhSettingsDateTime(
  iso: string | null | undefined
): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  });
}

export function normalizeSaudiWhatsAppNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\s\-()]/g, "").trim();
  if (!cleaned) return null;
  if (SAUDI_WHATSAPP_E164.test(cleaned)) return cleaned;
  if (/^05\d{8}$/.test(cleaned)) return `+966${cleaned.slice(1)}`;
  if (/^9665\d{8}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

export function validateFactoryIdentityPatch(
  patch: FactoryIdentitySettingsDto
): { valid: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!patch.factoryNameAr || patch.factoryNameAr.trim().length < 3) {
    errors.push("اسم المصنع بالعربية يجب أن لا يقل عن 3 أحرف.");
  }
  if (!patch.factoryNameEn || patch.factoryNameEn.trim().length < 3) {
    errors.push("اسم المصنع بالإنجليزية يجب أن لا يقل عن 3 أحرف.");
  }
  if (!Number.isInteger(patch.defaultVatRateBps) || patch.defaultVatRateBps < 0 || patch.defaultVatRateBps > 3000) {
    errors.push("نسبة ضريبة القيمة المضافة يجب أن تكون عدداً صحيحاً بين 0 و3000 نقطة أساس (0% – 30%).");
  } else if (patch.defaultVatRateBps !== 1500) {
    warnings.push(
      `تنبيه: النسبة القياسية لضريبة القيمة المضافة في السعودية هي 15% (1500 نقطة أساس). التعديل للأمام فقط ولن يغير الطلبات المعتمدة سابقاً.`
    );
  }
  if (!Number.isInteger(patch.warrantyYears) || patch.warrantyYears < 1 || patch.warrantyYears > 30) {
    errors.push("مدة الضمان المصنعي يجب أن تكون بين 1 و30 سنة.");
  }
  if (!Number.isInteger(patch.sessionTimeoutMinutes) || patch.sessionTimeoutMinutes < 15 || patch.sessionTimeoutMinutes > 1440) {
    errors.push("مهلة الجلسة يجب أن تكون بين 15 و1440 دقيقة.");
  }
  if (patch.officialEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.officialEmail.trim())) {
    errors.push("صيغة البريد الإلكتروني الرسمي غير صالحة.");
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function validateWorkingCalendarPatch(
  calendar: FactoryWorkingCalendarDto
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const activeWorkDays = calendar.workDays.filter((d) => d.isWorkingDay);
  if (activeWorkDays.length === 0) {
    errors.push("يجب تفعيل يوم عمل واحد على الأقل في الأسبوع.");
  }
  const enabledShifts = calendar.shifts.filter((s) => s.enabled);
  if (enabledShifts.length === 0) {
    errors.push("يجب تفعيل وردية تشغيل واحدة على الأقل.");
  }
  for (const s of calendar.shifts) {
    if (!TIME_HHMM.test(s.startTime) || !TIME_HHMM.test(s.endTime)) {
      errors.push(`توقيت الوردية «${s.nameAr}» يجب أن يكون بصيغة HH:mm صحيحة.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateOperationsSyncPatch(params: {
  staleThresholdHours: number;
  alertCooldownMinutes: number;
  referenceDurations: Record<ProductionStation5Key, number>;
  stationCapacities: Record<ProductionStation5Key, number>;
  operationalSla: FactoryOperationalSlaDto;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (
    !Number.isInteger(params.staleThresholdHours) ||
    params.staleThresholdHours < 1 ||
    params.staleThresholdHours > 72
  ) {
    errors.push("عتبة ركود عدم المسح يجب أن تكون بين 1 و72 ساعة.");
  }
  if (
    !Number.isInteger(params.alertCooldownMinutes) ||
    params.alertCooldownMinutes < 5 ||
    params.alertCooldownMinutes > 240
  ) {
    errors.push("فترة تهدئة تنبيهات التأخير يجب أن تكون بين 5 و240 دقيقة.");
  }
  for (const st of STATION_5_LABELS) {
    const dur = params.referenceDurations[st.code];
    const cap = params.stationCapacities[st.code];
    if (!Number.isFinite(dur) || dur < 3 || dur > 240) {
      errors.push(`الزمن المرجعي لمحطة «${st.labelAr}» يجب أن يكون بين 3 و240 دقيقة.`);
    }
    if (!Number.isInteger(cap) || cap < 1 || cap > 40) {
      errors.push(`السعة المرجعية لمحطة «${st.labelAr}» يجب أن تكون بين 1 و40 باباً.`);
    }
  }

  const sla = params.operationalSla;
  const slaFields: Array<[string, number]> = [
    ["مراجعة الطلب", sla.orderReviewSlaHours],
    ["التصحيح", sla.correctionSlaHours],
    ["الاعتماد", sla.approvalSlaHours],
    ["إطلاق أمر التشغيل", sla.workOrderReleaseSlaHours],
    ["تأكيد الدفعة", sla.paymentConfirmationSlaHours],
    ["جدولة التسليم", sla.deliveryDispatchSlaHours],
  ];
  for (const [label, val] of slaFields) {
    if (!Number.isInteger(val) || val < 1 || val > 240) {
      errors.push(`مهلة SLA لـ «${label}» يجب أن تكون بين 1 و240 ساعة.`);
    }
  }
  if (
    !Number.isInteger(sla.escalationWarningPct) ||
    sla.escalationWarningPct < 30 ||
    sla.escalationWarningPct > 99
  ) {
    errors.push("نسبة التحذير قبل التصعيد يجب أن تكون بين 30% و99%.");
  }

  return { valid: errors.length === 0, errors };
}

export function validateFinanceInventoryPatch(params: {
  finance?: Omit<LiveFinanceConfigDto, "updatedAt">;
  inventory?: Omit<LiveInventoryConfigDto, "updatedAt">;
}): { valid: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (params.finance) {
    const f = params.finance;
    if (
      !Number.isInteger(f.defaultDownPaymentPct) ||
      f.defaultDownPaymentPct < 0 ||
      f.defaultDownPaymentPct > 100
    ) {
      errors.push("نسبة الدفعة المقدمة الافتراضية يجب أن تكون بين 0% و100%.");
    }
    if (
      !Number.isInteger(f.reminderCooldownHours) ||
      f.reminderCooldownHours < 1 ||
      f.reminderCooldownHours > 168
    ) {
      errors.push("فترة تهدئة تذكيرات التحصيل يجب أن تكون بين 1 و168 ساعة.");
    }
    if (!f.requireFullPaymentBeforeDelivery) {
      warnings.push(
        "تحذير حوكمة: تعطيل اشتراط السداد الكامل قبل التسليم يتطلب مبرراً موثقاً وسيظهر في سجل التدقيق المركزي."
      );
    }
  }

  if (params.inventory) {
    if (
      params.inventory.unavailableFilmDisplayMode !== "SHOW_UNAVAILABLE_BADGE" &&
      params.inventory.unavailableFilmDisplayMode !== "HIDE_FROM_CONFIGURATOR"
    ) {
      errors.push("وضع عرض أفلام التشطيب غير المتوفرة غير صالح.");
    }
    if (params.inventory.allowAdminNegativeAvailableOverride) {
      warnings.push(
        "تنبيه مخزون: السماح بالتجاوز الإداري للمتاح السالب مقيد بالتدقيق الصارم."
      );
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function validateTrackingCommsPatch(
  tracking: Omit<LivePublicTrackingConfigDto, "updatedAt">
): { valid: boolean; errors: string[]; normalizedPhone: string | null } {
  const errors: string[] = [];
  if (!tracking.factoryDisplayNameAr || tracking.factoryDisplayNameAr.trim().length < 3) {
    errors.push("اسم المصنع المعروض في صفحة التتبع العامة مطلوب.");
  }
  const normalizedPhone = normalizeSaudiWhatsAppNumber(
    tracking.factoryWhatsAppNumber
  );
  if (tracking.factoryWhatsAppMode === "CONFIGURED") {
    if (!normalizedPhone || !SAUDI_WHATSAPP_E164.test(normalizedPhone)) {
      errors.push(
        "عند تفعيل رقم واتساب المصنع الرسمي يجب إدخال جوال سعودي بصيغة صالحة (+9665XXXXXXXX أو 05XXXXXXXX)."
      );
    }
  }
  if (
    !Number.isInteger(tracking.defaultTokenTtlDays) ||
    tracking.defaultTokenTtlDays < 1 ||
    tracking.defaultTokenTtlDays > 365
  ) {
    errors.push("مدة صلاحية روابط التتبع الآمنة يجب أن تكون بين 1 و365 يوماً.");
  }
  if (
    !Number.isInteger(tracking.rateLimitMaxPerMinute) ||
    tracking.rateLimitMaxPerMinute < 10 ||
    tracking.rateLimitMaxPerMinute > 600
  ) {
    errors.push("الحد الأقصى لمحاولات التتبع بالدقيقة يجب أن يكون بين 10 و600.");
  }

  return { valid: errors.length === 0, errors, normalizedPhone };
}

export function validatePrintSettingsPatch(
  printSettings: FactoryPrintSettingsDto
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (
    printSettings.defaultLabelPreset !== "50x30" &&
    printSettings.defaultLabelPreset !== "70x40" &&
    printSettings.defaultLabelPreset !== "100x50"
  ) {
    errors.push("مقاس ملصق QR الافتراضي غير مدعوم.");
  }
  if (!printSettings.nonZatcaStatementNoticeAr.includes("ZATCA") && !printSettings.nonZatcaStatementNoticeAr.includes("فاتورة")) {
    errors.push(
      "إقرار كشف الحساب يجب أن يوضح صراحة أنه كشف حساب تجاري وليس فاتورة ضريبية إلكترونية (ZATCA)."
    );
  }
  if (printSettings.materialIssueNonDeductionNoticeAr.trim().length < 10) {
    errors.push("إقرار أمر صرف المواد (عدم الخصم بالطباعة) إلزامي ولا يجوز حذفه.");
  }
  return { valid: errors.length === 0, errors };
}

// ============================================================================
// SEMANTIC DIFF BETWEEN TWO SETTINGS SNAPSHOTS
// ============================================================================

export function computeSettingsDiff(
  before: SettingsSnapshotPayload,
  after: SettingsSnapshotPayload
): SettingsDiffEntry[] {
  const diffs: SettingsDiffEntry[] = [];
  const compare = (key: string, labelAr: string, a: unknown, b: unknown) => {
    const sa = JSON.stringify(a);
    const sb = JSON.stringify(b);
    if (sa !== sb) {
      diffs.push({
        fieldKey: key,
        labelAr,
        beforeVal: typeof a === "object" ? sa : String(a ?? "—"),
        afterVal: typeof b === "object" ? sb : String(b ?? "—"),
      });
    }
  };

  compare("identity.factoryNameAr", "اسم المصنع (عربي)", before.identity.factoryNameAr, after.identity.factoryNameAr);
  compare("identity.defaultVatRateBps", "نسبة الضريبة (نقطة أساس)", before.identity.defaultVatRateBps, after.identity.defaultVatRateBps);
  compare("identity.warrantyYears", "سنوات الضمان", before.identity.warrantyYears, after.identity.warrantyYears);
  compare("identity.sessionTimeoutMinutes", "مهلة الجلسة (دقيقة)", before.identity.sessionTimeoutMinutes, after.identity.sessionTimeoutMinutes);
  compare("calendar.shiftPolicyMode", "سياسة احتساب الركود", before.calendar.shiftPolicyMode, after.calendar.shiftPolicyMode);
  compare("delayCenter.staleThresholdHours", "عتبة ركود المسح (ساعة)", before.delayCenter.staleThresholdHours, after.delayCenter.staleThresholdHours);
  compare("delayCenter.alertCooldownMinutes", "تهدئة التنبيهات (دقيقة)", before.delayCenter.alertCooldownMinutes, after.delayCenter.alertCooldownMinutes);
  compare("productionBoard.referenceDurations", "الأزمنة المرجعية للمحطات الخمس", before.productionBoard.referenceDurations, after.productionBoard.referenceDurations);
  compare("operationalSla.approvalSlaHours", "مهلة SLA للاعتماد (ساعة)", before.operationalSla.approvalSlaHours, after.operationalSla.approvalSlaHours);
  compare("finance.requireFullPaymentBeforeDelivery", "اشتراط السداد الكامل قبل التسليم", before.finance.requireFullPaymentBeforeDelivery, after.finance.requireFullPaymentBeforeDelivery);
  compare("finance.defaultDownPaymentPct", "نسبة الدفعة المقدمة (%)", before.finance.defaultDownPaymentPct, after.finance.defaultDownPaymentPct);
  compare("inventory.unavailableFilmDisplayMode", "عرض أفلام التشطيب غير المتوفرة", before.inventory.unavailableFilmDisplayMode, after.inventory.unavailableFilmDisplayMode);
  compare("inventory.allowPartialAllocationOnShortage", "السماح بالتخصيص الجزئي عند النقص", before.inventory.allowPartialAllocationOnShortage, after.inventory.allowPartialAllocationOnShortage);
  compare("publicTracking.factoryWhatsAppMode", "وضع واتساب التتبع العام", before.publicTracking.factoryWhatsAppMode, after.publicTracking.factoryWhatsAppMode);
  compare("publicTracking.defaultTokenTtlDays", "صلاحية رابط التتبع (أيام)", before.publicTracking.defaultTokenTtlDays, after.publicTracking.defaultTokenTtlDays);
  compare("printSettings.defaultLabelPreset", "مقاس ملصق QR الافتراضي", before.printSettings.defaultLabelPreset, after.printSettings.defaultLabelPreset);

  return diffs;
}

// ============================================================================
// IMPORT JSON VALIDATION (Zero Silent Overwrite, Strict Bounds)
// ============================================================================

export function validateSettingsImportJson(
  rawJson: string,
  currentPayload: SettingsSnapshotPayload
): {
  report: SettingsImportValidationReport;
  parsed: SettingsSnapshotPayload | null;
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  let data: unknown;
  try {
    data = JSON.parse(rawJson);
  } catch {
    return {
      report: {
        valid: false,
        schemaVersion: null,
        errors: ["صيغة ملف JSON غير صالحة."],
        warnings: [],
        changedFieldsCount: 0,
        diffs: [],
      },
      parsed: null,
    };
  }

  if (!data || typeof data !== "object") {
    return {
      report: {
        valid: false,
        schemaVersion: null,
        errors: ["يجب أن يحتوي الملف على كائن JSON صالح."],
        warnings: [],
        changedFieldsCount: 0,
        diffs: [],
      },
      parsed: null,
    };
  }

  const root = data as Record<string, unknown>;
  const payloadCandidate = (
    root.payload && typeof root.payload === "object" ? root.payload : root
  ) as Partial<SettingsSnapshotPayload>;

  const schemaVersion =
    typeof root.schemaVersion === "string"
      ? root.schemaVersion
      : typeof payloadCandidate.schemaVersion === "string"
      ? payloadCandidate.schemaVersion
      : null;

  if (!schemaVersion || !schemaVersion.startsWith("24.")) {
    errors.push(
      `إصدار مخطط الإعدادات غير مدعوم (${schemaVersion ?? "مفقود"}) — المتوقع 24.x.`
    );
  }

  const merged: SettingsSnapshotPayload = {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    identity: {
      ...currentPayload.identity,
      ...(payloadCandidate.identity ?? {}),
    },
    calendar: {
      ...currentPayload.calendar,
      ...(payloadCandidate.calendar ?? {}),
    },
    printSettings: {
      ...currentPayload.printSettings,
      ...(payloadCandidate.printSettings ?? {}),
    },
    operationalSla: {
      ...currentPayload.operationalSla,
      ...(payloadCandidate.operationalSla ?? {}),
    },
    productionBoard: {
      ...currentPayload.productionBoard,
      ...(payloadCandidate.productionBoard ?? {}),
    },
    delayCenter: {
      ...currentPayload.delayCenter,
      ...(payloadCandidate.delayCenter ?? {}),
    },
    inventory: {
      ...currentPayload.inventory,
      ...(payloadCandidate.inventory ?? {}),
    },
    finance: {
      ...currentPayload.finance,
      ...(payloadCandidate.finance ?? {}),
    },
    publicTracking: {
      ...currentPayload.publicTracking,
      ...(payloadCandidate.publicTracking ?? {}),
    },
  };

  const idCheck = validateFactoryIdentityPatch(merged.identity);
  errors.push(...idCheck.errors);
  warnings.push(...idCheck.warnings);

  const calCheck = validateWorkingCalendarPatch(merged.calendar);
  errors.push(...calCheck.errors);

  const opsCheck = validateOperationsSyncPatch({
    staleThresholdHours: merged.delayCenter.staleThresholdHours,
    alertCooldownMinutes: merged.delayCenter.alertCooldownMinutes,
    referenceDurations: merged.productionBoard.referenceDurations,
    stationCapacities: merged.productionBoard.stationCapacities,
    operationalSla: merged.operationalSla,
  });
  errors.push(...opsCheck.errors);

  const fiCheck = validateFinanceInventoryPatch({
    finance: merged.finance,
    inventory: merged.inventory,
  });
  errors.push(...fiCheck.errors);
  warnings.push(...fiCheck.warnings);

  const trkCheck = validateTrackingCommsPatch(merged.publicTracking);
  errors.push(...trkCheck.errors);

  const prnCheck = validatePrintSettingsPatch(merged.printSettings);
  errors.push(...prnCheck.errors);

  const diffs = computeSettingsDiff(currentPayload, merged);

  return {
    report: {
      valid: errors.length === 0,
      schemaVersion,
      errors,
      warnings,
      changedFieldsCount: diffs.length,
      diffs,
    },
    parsed: errors.length === 0 ? merged : null,
  };
}

// ============================================================================
// SERVER-SIDE RBAC PROJECTION (Strips All Internal Settings for Unauthorized Roles)
// ============================================================================

export function applyRoleSettingsProjection(
  workspace: SettingsWorkspaceResponse,
  role: SettingsRoleKey
): SettingsWorkspaceResponse {
  const perms = SETTINGS_ROLE_PERMISSIONS[role];
  if (!perms.canViewSettings) {
    return {
      ...workspace,
      role,
      actingPermissions: perms,
      identity: null,
      calendar: null,
      printSettings: null,
      operationalSla: null,
      productionBoard: null,
      delayCenter: null,
      inventory: null,
      finance: null,
      publicTracking: null,
      commsPolicies: [],
      snapshots: [],
      auditEvents: [],
      bridgeCards: [],
      healthSummary: {
        syncedBridgesCount: 0,
        totalBridgesCount: 0,
        activeGuardsCount: 0,
        snapshotsCount: 0,
        auditEventsCount: 0,
        lastUpdatedAt: null,
      },
    };
  }

  return {
    ...workspace,
    role,
    actingPermissions: perms,
  };
}
