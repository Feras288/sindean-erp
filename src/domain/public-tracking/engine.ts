import {
  PUBLIC_DOOR_FINISH_META,
  PUBLIC_DOOR_GROUP_META,
  PUBLIC_DOOR_MODEL_META,
  PUBLIC_EXPECTED_DATE_CONFIRMED_DISCLAIMER_AR,
  PUBLIC_EXPECTED_DATE_ESTIMATED_DISCLAIMER_AR,
  PUBLIC_FACTORY_DISPLAY_NAME_AR,
  PUBLIC_FACTORY_SUBTITLE_AR,
  PUBLIC_LIFECYCLE_STATUS_META,
  PUBLIC_LOCATION_KEYS_SET,
  PUBLIC_TRACKING_STAGES_6,
  PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR,
} from "./config";
import type {
  ExpectedDateConfidence,
  PublicDoorGroupDto,
  PublicDoorModelSummaryDto,
  PublicDoorProgressDto,
  PublicOrderLifecycleState,
  PublicTimelineItemDto,
  PublicTimelineStageCode,
  PublicTrackingStageTimestamps,
  PublicTrackingUnitInput,
  PublicTrackingViewDto,
  PublicWhatsAppContactDto,
  StationVisibilityPolicy,
} from "./types";

/**
 * Pure, Deterministic, Privacy-First Engine for SINDEAN Screen 21 (/track).
 *
 * Single Source of Truth Guarantees (Sections 10, 11, 12, 16, 27, 36, 37):
 * - Zero `eval`, zero network calls, zero `Date.now()` hydration nondeterminism.
 * - Ready count strictly counts doors with `qcPassed === true` (packaging without QC pass NEVER counts as ready!).
 * - Every door belongs to EXACTLY ONE group (`sum(groups.count) === totalDoors`).
 * - Overall stage obeys strict precedence: CANCELLED / REJECTED -> DELIVERED (only with documented event)
 *   -> READY (only when 100% doors passed QC) -> MANUFACTURING -> APPROVED -> REVIEW -> RECEIVED.
 * - Customer name is always masked (`مؤسسة الريان للمقاولات` -> `مؤسسة الر... للمقاولات`).
 * - WhatsApp composer NEVER includes tracking tokens, financials, or personal info,
 *   and NEVER invents an unconfigured factory phone number.
 */

export function maskCustomerName(rawName: string | null | undefined): string {
  const cleaned = (rawName ?? "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "عميل سنديان";

  const words = cleaned.split(" ");
  if (words.length === 1) {
    const w = words[0]!;
    if (w.length <= 2) return `${w[0] ?? "ع"}...`;
    return `${w.slice(0, Math.min(3, Math.ceil(w.length / 2)))}...`;
  }

  if (words.length === 2) {
    const first = words[0]!;
    const second = words[1]!;
    const secondPrefix = second.slice(0, Math.min(3, Math.max(1, second.length - 2)));
    return `${first} ${secondPrefix}...`;
  }

  // 3+ words: e.g. "مؤسسة الريان للمقاولات" -> "مؤسسة الر... للمقاولات"
  const first = words[0]!;
  const last = words[words.length - 1]!;
  const middle = words[1]!;
  const middleKeep = middle.startsWith("ال") && middle.length >= 4 ? 3 : 2;
  const middleMasked = `${middle.slice(0, Math.min(middleKeep, middle.length))}...`;
  return `${first} ${middleMasked} ${last}`;
}

export function formatDoorCountAr(count: number): string {
  const n = Math.max(0, Math.round(count));
  if (n === 0) return "لا توجد أبواب";
  if (n === 1) return "باب واحد";
  if (n === 2) return "بابان";
  if (n >= 3 && n <= 10) return `${n} أبواب`;
  return `${n} باباً`;
}

/**
 * Checks whether a door truly qualifies as READY (Section 11 & Scenario 7):
 * Packaging alone is NEVER sufficient — QC MUST have passed!
 */
export function isDoorOfficiallyReady(unit: PublicTrackingUnitInput): boolean {
  if (unit.delivered) return false;
  return unit.publicLocationKey === "READY" && unit.qcPassed === true;
}

/**
 * Computes exact door readiness progress strictly from QC-passed doors (Section 12 & 37).
 */
export function computePublicDoorProgress(
  units: PublicTrackingUnitInput[]
): PublicDoorProgressDto {
  const totalDoors = units.length;
  let readyDoors = 0;
  let deliveredDoors = 0;

  for (const unit of units) {
    if (unit.delivered || unit.publicLocationKey === "DELIVERED") {
      deliveredDoors += 1;
    } else if (isDoorOfficiallyReady(unit)) {
      readyDoors += 1;
    }
  }

  const completedReadyOrDelivered = readyDoors + deliveredDoors;
  const inProgressDoors = Math.max(0, totalDoors - completedReadyOrDelivered);
  const readinessPct =
    totalDoors > 0
      ? Math.round((completedReadyOrDelivered / totalDoors) * 1000) / 10
      : 0;

  let headlineAr: string;
  let subLabelAr: string;

  if (totalDoors === 0) {
    headlineAr = "لا توجد أبواب مسجلة في بيانات العرض الحالية";
    subLabelAr = "سيتم تحديث عدد الأبواب فور اكتمال تسجيل تفاصيل الطلب.";
  } else if (deliveredDoors === totalDoors) {
    headlineAr = `تم تسليم جميع الأبواب (${totalDoors} من أصل ${totalDoors})`;
    subLabelAr = "اكتملت دورة التصنيع والجودة والتسليم الفعلي بالكامل.";
  } else if (readyDoors === totalDoors) {
    headlineAr = `${readyDoors} من أصل ${totalDoors} باباً جاهزة`;
    subLabelAr = "اجتازت جميع الأبواب فحص الجودة النهائي وهي جاهزة لترتيبات التسليم.";
  } else if (readyDoors === 0) {
    headlineAr = `0 من أصل ${totalDoors} باباً جاهزة`;
    subLabelAr =
      inProgressDoors > 0
        ? `${formatDoorCountAr(inProgressDoors)} قيد التجهيز والتصنيع حالياً.`
        : "الطلب في مراحل الإعداد والمراجعة الأولية.";
  } else {
    headlineAr = `${readyDoors} من أصل ${totalDoors} باباً جاهزة`;
    subLabelAr = `متبقي ${formatDoorCountAr(inProgressDoors)} ضمن مسار التصنيع والفحص النهائي.`;
  }

  return {
    totalDoors,
    readyDoors,
    deliveredDoors,
    inProgressDoors,
    readinessPct,
    headlineAr,
    subLabelAr,
  };
}

/**
 * Resolves the single public-safe group ID for one door unit (Sections 11, 13, 14, 16).
 * Guarantees:
 * - A door NEVER appears in two groups.
 * - Packaging without QC pass NEVER appears in READY.
 * - Stopped / rework doors NEVER expose internal rejection reasons.
 * - Unknown locations NEVER vanish from totals (mapped to STATUS_UPDATING).
 */
export function resolveDoorPublicGroupId(
  unit: PublicTrackingUnitInput,
  policy: StationVisibilityPolicy
): string {
  if (unit.delivered || unit.publicLocationKey === "DELIVERED") {
    return "DELIVERED";
  }

  if (isDoorOfficiallyReady(unit)) {
    return "READY";
  }

  // Guard: If marked READY without qcPassed, treat honestly as AWAITING_QC!
  if (unit.publicLocationKey === "READY" && !unit.qcPassed) {
    return "AWAITING_QC";
  }

  if (!PUBLIC_LOCATION_KEYS_SET.has(unit.publicLocationKey)) {
    return "STATUS_UPDATING";
  }

  switch (unit.publicLocationKey) {
    case "AWAITING_QC":
      return "AWAITING_QC";
    case "PACKAGING":
    case "FRAMES":
    case "AUTO_LINE":
    case "CUTTING":
    case "CLADDING":
      return policy === "SHOW_ALLOWED_STATIONS"
        ? unit.publicLocationKey
        : "IN_MANUFACTURING";
    case "QUEUED_NEXT":
      return "QUEUED_NEXT";
    case "IN_PROCESSING":
      return "IN_PROCESSING";
    case "AWAITING_START":
      return "AWAITING_START";
    case "UNKNOWN":
    default:
      return "STATUS_UPDATING";
  }
}

/**
 * Aggregates all order units into mutually exclusive groups with model+finish summaries.
 * Invariant: sum(group.count) === units.length, and within each group sum(modelSummary.count) === group.count.
 */
export function aggregatePublicDoorGroups(
  units: PublicTrackingUnitInput[],
  policy: StationVisibilityPolicy = "SHOW_ALLOWED_STATIONS"
): PublicDoorGroupDto[] {
  const bucketMap = new Map<
    string,
    {
      count: number;
      models: Map<string, PublicDoorModelSummaryDto>;
    }
  >();

  for (const unit of units) {
    const groupId = resolveDoorPublicGroupId(unit, policy);
    let bucket = bucketMap.get(groupId);
    if (!bucket) {
      bucket = { count: 0, models: new Map() };
      bucketMap.set(groupId, bucket);
    }
    bucket.count += 1;

    const modelMeta = PUBLIC_DOOR_MODEL_META[unit.modelCode] ?? {
      displayNameAr: unit.modelCode,
      shortTagAr: unit.modelCode,
    };
    const finishMeta =
      PUBLIC_DOOR_FINISH_META[unit.finishCode] ??
      PUBLIC_DOOR_FINISH_META.light_oak;

    const modelKey = `${unit.modelCode}::${unit.finishCode}`;
    const existingModel = bucket.models.get(modelKey);
    if (existingModel) {
      existingModel.count += 1;
    } else {
      bucket.models.set(modelKey, {
        modelCode: unit.modelCode,
        modelDisplayName: modelMeta.displayNameAr,
        count: 1,
        finishPreviewKey: unit.finishCode,
        finishDisplayName: finishMeta.displayNameAr,
        finishBaseHex: finishMeta.baseHex,
        finishGrainHex: finishMeta.grainHex,
        illustrationType: unit.modelCode,
      });
    }
  }

  const groups: PublicDoorGroupDto[] = [];
  for (const [groupId, bucket] of bucketMap.entries()) {
    const meta =
      PUBLIC_DOOR_GROUP_META[groupId] ?? PUBLIC_DOOR_GROUP_META.STATUS_UPDATING!;

    const modelSummaries = Array.from(bucket.models.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.modelCode.localeCompare(b.modelCode);
    });

    groups.push({
      groupId,
      publicStageName: meta.publicStageName,
      publicStageNoteAr: meta.publicStageNoteAr,
      tone: meta.tone,
      count: bucket.count,
      modelSummaries,
    });
  }

  groups.sort((a, b) => {
    const orderA = PUBLIC_DOOR_GROUP_META[a.groupId]?.order ?? 99;
    const orderB = PUBLIC_DOOR_GROUP_META[b.groupId]?.order ?? 99;
    return orderA - orderB;
  });

  return groups;
}

/**
 * Resolves the authoritative overall stage and effective lifecycle state
 * from documented order events & verified door states (Sections 10, 29, 37).
 */
export function resolveOverallStageAndLifecycle(params: {
  declaredLifecycleState: PublicOrderLifecycleState;
  progress: PublicDoorProgressDto;
  timestamps: PublicTrackingStageTimestamps;
}): {
  overallStage: PublicTimelineStageCode;
  effectiveLifecycleState: PublicOrderLifecycleState;
} {
  const { declaredLifecycleState, progress, timestamps } = params;

  // 1. Non-standard terminal states take top precedence
  if (declaredLifecycleState === "CANCELLED") {
    return {
      overallStage: timestamps.approvedAt
        ? "APPROVED"
        : timestamps.reviewedAt
          ? "REVIEW"
          : "RECEIVED",
      effectiveLifecycleState: "CANCELLED",
    };
  }

  if (declaredLifecycleState === "REJECTED") {
    return {
      overallStage: "REVIEW",
      effectiveLifecycleState: "REJECTED",
    };
  }

  // 2. Documented delivery event required before DELIVERED (NEVER just printing permit or payment!)
  if (
    declaredLifecycleState === "DELIVERED" &&
    timestamps.deliveredAt &&
    (progress.totalDoors === 0 || progress.deliveredDoors === progress.totalDoors)
  ) {
    return {
      overallStage: "DELIVERED",
      effectiveLifecycleState: "DELIVERED",
    };
  }

  // 3. Pre-approval states NEVER jump ahead to APPROVED or MANUFACTURING
  if (declaredLifecycleState === "CORRECTION_REQUIRED") {
    return {
      overallStage: "REVIEW",
      effectiveLifecycleState: "CORRECTION_REQUIRED",
    };
  }

  if (declaredLifecycleState === "IN_REVIEW") {
    return {
      overallStage: "REVIEW",
      effectiveLifecycleState: "IN_REVIEW",
    };
  }

  if (declaredLifecycleState === "RECEIVED") {
    return {
      overallStage: "RECEIVED",
      effectiveLifecycleState: "RECEIVED",
    };
  }

  // 4. Approved / In-Production / Ready must reflect actual verified door readiness!
  if (
    progress.totalDoors > 0 &&
    progress.readyDoors === progress.totalDoors &&
    timestamps.approvedAt
  ) {
    return {
      overallStage: "READY",
      effectiveLifecycleState: "READY",
    };
  }

  // Partial readiness (e.g. 7 of 12) ALWAYS stays in MANUFACTURING, NEVER READY!
  if (
    declaredLifecycleState === "IN_PRODUCTION" ||
    declaredLifecycleState === "READY" ||
    declaredLifecycleState === "DELIVERED" ||
    progress.readyDoors > 0 ||
    timestamps.productionStartedAt
  ) {
    return {
      overallStage: "MANUFACTURING",
      effectiveLifecycleState: "IN_PRODUCTION",
    };
  }

  if (declaredLifecycleState === "APPROVED" && timestamps.approvedAt) {
    return {
      overallStage: "APPROVED",
      effectiveLifecycleState: "APPROVED",
    };
  }

  return {
    overallStage: "REVIEW",
    effectiveLifecycleState: "IN_REVIEW",
  };
}

/**
 * Builds the 6-stage visual timeline (Sections 8, 9, 29, 41).
 */
export function buildPublicTimeline(params: {
  overallStage: PublicTimelineStageCode;
  effectiveLifecycleState: PublicOrderLifecycleState;
  timestamps: PublicTrackingStageTimestamps;
}): PublicTimelineItemDto[] {
  const { overallStage, effectiveLifecycleState, timestamps } = params;

  const timestampMap: Record<PublicTimelineStageCode, string | null> = {
    RECEIVED: timestamps.receivedAt,
    REVIEW: timestamps.reviewedAt,
    APPROVED: timestamps.approvedAt,
    MANUFACTURING:
      overallStage === "READY" || overallStage === "DELIVERED"
        ? timestamps.readyAt
        : timestamps.productionStartedAt,
    READY: timestamps.readyAt,
    DELIVERED: timestamps.deliveredAt,
  };

  const stageIndex = PUBLIC_TRACKING_STAGES_6.findIndex(
    (s) => s.stageCode === overallStage
  );

  return PUBLIC_TRACKING_STAGES_6.map((stage, idx) => {
    if (effectiveLifecycleState === "DELIVERED") {
      return {
        stageCode: stage.stageCode,
        stageName: stage.stageName,
        descriptionAr: stage.descriptionAr,
        state: "COMPLETED",
        stateLabelAr: "مكتملة",
        completedAt: timestampMap[stage.stageCode],
      };
    }

    if (effectiveLifecycleState === "REJECTED") {
      if (idx === 0) {
        return {
          stageCode: stage.stageCode,
          stageName: stage.stageName,
          descriptionAr: stage.descriptionAr,
          state: "COMPLETED",
          stateLabelAr: "مكتملة",
          completedAt: timestampMap[stage.stageCode],
        };
      }
      if (idx === 1) {
        return {
          stageCode: stage.stageCode,
          stageName: stage.stageName,
          descriptionAr: stage.descriptionAr,
          state: "STOPPED",
          stateLabelAr: "توقف الطلب هنا",
          completedAt: timestampMap[stage.stageCode],
        };
      }
      return {
        stageCode: stage.stageCode,
        stageName: stage.stageName,
        descriptionAr: stage.descriptionAr,
        state: "UPCOMING",
        stateLabelAr: "غير مكتملة",
        completedAt: null,
      };
    }

    if (effectiveLifecycleState === "CANCELLED") {
      if (idx < stageIndex) {
        return {
          stageCode: stage.stageCode,
          stageName: stage.stageName,
          descriptionAr: stage.descriptionAr,
          state: "COMPLETED",
          stateLabelAr: "مكتملة",
          completedAt: timestampMap[stage.stageCode],
        };
      }
      if (idx === stageIndex) {
        return {
          stageCode: stage.stageCode,
          stageName: stage.stageName,
          descriptionAr: stage.descriptionAr,
          state: "CANCELLED",
          stateLabelAr: "ملغى",
          completedAt: timestampMap[stage.stageCode],
        };
      }
      return {
        stageCode: stage.stageCode,
        stageName: stage.stageName,
        descriptionAr: stage.descriptionAr,
        state: "UPCOMING",
        stateLabelAr: "متوقفة",
        completedAt: null,
      };
    }

    // Standard progression (including CORRECTION_REQUIRED which keeps REVIEW active and APPROVED upcoming)
    if (idx < stageIndex) {
      return {
        stageCode: stage.stageCode,
        stageName: stage.stageName,
        descriptionAr: stage.descriptionAr,
        state: "COMPLETED",
        stateLabelAr: "مكتملة",
        completedAt: timestampMap[stage.stageCode],
      };
    }

    if (idx === stageIndex) {
      return {
        stageCode: stage.stageCode,
        stageName: stage.stageName,
        descriptionAr: stage.descriptionAr,
        state: "CURRENT",
        stateLabelAr:
          effectiveLifecycleState === "CORRECTION_REQUIRED"
            ? "بانتظار استكمال البيانات"
            : "المرحلة الحالية",
        completedAt:
          stage.stageCode === "READY" ? timestamps.readyAt : null,
      };
    }

    return {
      stageCode: stage.stageCode,
      stageName: stage.stageName,
      descriptionAr: stage.descriptionAr,
      state: "UPCOMING",
      stateLabelAr: "قادمة",
      completedAt: null,
    };
  });
}

/**
 * Sanitizes an official E.164 WhatsApp number into wa.me digits only.
 * Never fabricates a number when unconfigured.
 */
export function normalizeWhatsAppDigits(
  rawPhone: string | null | undefined
): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 15) return null;
  return digits;
}

/**
 * Composes customer WhatsApp inquiry link & preview text (Sections 19 & 20).
 * Strictly NEVER includes any tracking token, financial data, or personal PII.
 */
export function composeWhatsAppContact(params: {
  orderDisplayId?: string | null;
  factoryWhatsAppNumber: string | null | undefined;
}): PublicWhatsAppContactDto {
  const orderId = params.orderDisplayId?.trim();
  const inquiryMessageAr = orderId
    ? `مرحباً سنديان، أرغب في الاستفسار عن حالة طلبي رقم ${orderId}.`
    : "مرحباً مصنع سنديان، أرغب في الحصول على رابط تتبع جديد لطلبي.";

  const digits = normalizeWhatsAppDigits(params.factoryWhatsAppNumber);
  if (!digits) {
    return {
      available: false,
      whatsappUrl: null,
      inquiryMessageAr,
      unavailableNoticeAr: PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR,
    };
  }

  return {
    available: true,
    whatsappUrl: `https://wa.me/${digits}?text=${encodeURIComponent(inquiryMessageAr)}`,
    inquiryMessageAr,
    unavailableNoticeAr: null,
  };
}

/**
 * Assembles the complete, strictly sanitized PublicTrackingViewDto from server-side inputs.
 */
export function buildPublicTrackingView(params: {
  orderCode: string;
  rawCustomerName: string;
  declaredLifecycleState: PublicOrderLifecycleState;
  stationVisibilityPolicy: StationVisibilityPolicy;
  units: PublicTrackingUnitInput[];
  timestamps: PublicTrackingStageTimestamps;
  expectedReadyAt: string | null;
  expectedReadyConfidence: ExpectedDateConfidence;
  expectedDeliveryAt: string | null;
  expectedDeliveryConfidence: ExpectedDateConfidence;
  lastPublicUpdateAt: string | null;
  specialNoticeAr: string | null;
  factoryDisplayName?: string;
  factorySubtitleAr?: string;
  factoryWhatsAppNumber: string | null | undefined;
  canSimulateDemoProgress?: boolean;
}): PublicTrackingViewDto {
  const progress = computePublicDoorProgress(params.units);
  const { overallStage, effectiveLifecycleState } =
    resolveOverallStageAndLifecycle({
      declaredLifecycleState: params.declaredLifecycleState,
      progress,
      timestamps: params.timestamps,
    });

  const publicTimeline = buildPublicTimeline({
    overallStage,
    effectiveLifecycleState,
    timestamps: params.timestamps,
  });

  const publicDoorGroups = aggregatePublicDoorGroups(
    params.units,
    params.stationVisibilityPolicy
  );

  const statusMeta =
    PUBLIC_LIFECYCLE_STATUS_META[effectiveLifecycleState] ??
    PUBLIC_LIFECYCLE_STATUS_META.IN_PRODUCTION;

  const whatsAppContact = composeWhatsAppContact({
    orderDisplayId: params.orderCode,
    factoryWhatsAppNumber: params.factoryWhatsAppNumber,
  });

  const hasConfirmedDate =
    params.expectedReadyConfidence === "CONFIRMED" ||
    params.expectedDeliveryConfidence === "CONFIRMED";

  const isNonStandardOutcome =
    effectiveLifecycleState === "CORRECTION_REQUIRED" ||
    effectiveLifecycleState === "REJECTED" ||
    effectiveLifecycleState === "CANCELLED";

  return {
    orderDisplayId: params.orderCode,
    maskedCustomerName: maskCustomerName(params.rawCustomerName),
    overallStage,
    lifecycleState: effectiveLifecycleState,
    orderStatusLabel: statusMeta.labelAr,
    orderStatusTone: statusMeta.tone,
    specialNoticeAr: params.specialNoticeAr,
    isNonStandardOutcome,
    totalDoors: progress.totalDoors,
    readyDoors: progress.readyDoors,
    deliveredDoors: progress.deliveredDoors,
    inProgressDoors: progress.inProgressDoors,
    readinessPct: progress.readinessPct,
    progressHeadlineAr: progress.headlineAr,
    progressSubLabelAr: progress.subLabelAr,
    publicDoorGroups,
    expectedReadyAt: isNonStandardOutcome ? null : params.expectedReadyAt,
    expectedReadyConfidence: isNonStandardOutcome
      ? "UNAVAILABLE"
      : params.expectedReadyAt
        ? params.expectedReadyConfidence
        : "UNAVAILABLE",
    expectedDeliveryAt: isNonStandardOutcome ? null : params.expectedDeliveryAt,
    expectedDeliveryConfidence: isNonStandardOutcome
      ? "UNAVAILABLE"
      : params.expectedDeliveryAt
        ? params.expectedDeliveryConfidence
        : "UNAVAILABLE",
    expectedDateDisclaimerAr: hasConfirmedDate
      ? PUBLIC_EXPECTED_DATE_CONFIRMED_DISCLAIMER_AR
      : PUBLIC_EXPECTED_DATE_ESTIMATED_DISCLAIMER_AR,
    lastPublicUpdateAt: params.lastPublicUpdateAt,
    publicTimeline,
    factoryDisplayName:
      params.factoryDisplayName || PUBLIC_FACTORY_DISPLAY_NAME_AR,
    factorySubtitleAr: params.factorySubtitleAr || PUBLIC_FACTORY_SUBTITLE_AR,
    factoryWhatsAppAvailable: whatsAppContact.available,
    whatsAppContact,
    canSimulateDemoProgress: Boolean(params.canSimulateDemoProgress),
  };
}

/**
 * Riyadh deterministic date formatters (Asia/Riyadh, Gregorian calendar).
 */
export function formatPublicDateAr(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Riyadh",
  }).format(d);
}

export function formatPublicShortDateAr(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    month: "short",
    day: "numeric",
    timeZone: "Asia/Riyadh",
  }).format(d);
}

export function formatPublicDateTimeAr(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  }).format(d);
}

/**
 * Defensive Privacy Audit Helper (Section 27 & 28):
 * Verifies that ZERO forbidden financial, personal, internal-staff, or secret-token keys
 * exist anywhere in a serialized public response object.
 */
const FORBIDDEN_PUBLIC_KEYS = new Set([
  "grandTotal",
  "grandTotalHalala",
  "grandTotalSar",
  "approvedTotalMinor",
  "subtotalHalala",
  "vatHalala",
  "paidHalala",
  "confirmedPaidHalala",
  "confirmedPaidMinor",
  "pendingPaidMinor",
  "unpaidBalance",
  "unpaidBalanceHalala",
  "unpaidBalanceMinor",
  "unitPriceHalala",
  "price",
  "cost",
  "discount",
  "invoice",
  "statement",
  "rawCustomerName",
  "customerMobile",
  "customerAddress",
  "siteAddress",
  "phone",
  "mobile",
  "salesRepName",
  "distributorName",
  "operatorName",
  "operatorNames",
  "inspectorName",
  "workerName",
  "actorName",
  "defectSummaryAr",
  "findingsAr",
  "holdReason",
  "reworkReason",
  "bomSnapshotId",
  "onHandQty",
  "reservedQty",
  "tokenHash",
  "rawToken",
  "trackingLinkId",
]);

export function findForbiddenPublicTrackingKeys(
  value: unknown,
  path = ""
): string[] {
  const violations: string[] = [];
  if (!value || typeof value !== "object") return violations;

  if (Array.isArray(value)) {
    value.forEach((item, idx) => {
      violations.push(
        ...findForbiddenPublicTrackingKeys(item, `${path}[${idx}]`)
      );
    });
    return violations;
  }

  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${k}` : k;
    if (FORBIDDEN_PUBLIC_KEYS.has(k)) {
      violations.push(nextPath);
    }
    if (v && typeof v === "object") {
      violations.push(...findForbiddenPublicTrackingKeys(v, nextPath));
    }
  }
  return violations;
}
