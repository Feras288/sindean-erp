import type { DoorColorCode, DoorModelCode } from "@/domain/cpq/types";
import type {
  PublicDoorLocationKey,
  PublicOrderLifecycleState,
  PublicTimelineStageCode,
  PublicTrackingDemoScenarioOption,
} from "./types";

/**
 * Central Configuration for SINDEAN Screen 21 — Public Order Tracking (/track)
 */

export const PUBLIC_FACTORY_DISPLAY_NAME_AR = "مصنع سنديان لأبواب WPC" as const;

export const PUBLIC_FACTORY_SUBTITLE_AR =
  "تابع مراحل طلب أبوابك من الاعتماد حتى التسليم." as const;

export const PUBLIC_WHATSAPP_UNAVAILABLE_NOTICE_AR =
  "رقم واتساب المصنع غير مُهيأ في بيانات العرض الحالية." as const;

export const PUBLIC_EXPECTED_DATE_UPDATING_AR =
  "الموعد المتوقع قيد التحديث." as const;

export const PUBLIC_EXPECTED_DATE_ESTIMATED_DISCLAIMER_AR =
  "الموعد المعروض تقديري وقد يتغير وفق سير العمل." as const;

export const PUBLIC_EXPECTED_DATE_CONFIRMED_DISCLAIMER_AR =
  "هذا الموعد مؤكد رسمياً من إدارة التنسيق في مصنع سنديان." as const;

export const PUBLIC_LAST_UPDATE_UNAVAILABLE_AR =
  "لا تتوفر معلومات عن وقت آخر تحديث." as const;

export const PUBLIC_INVALID_LINK_TITLE_AR = "تعذر فتح رابط التتبع" as const;
export const PUBLIC_INVALID_LINK_MESSAGE_AR =
  "يبدو أن الرابط غير صالح أو لم يعد متاحاً. يمكنك التواصل مع مصنع سنديان للحصول على رابط تتبع جديد." as const;

export const PUBLIC_EXPIRED_LINK_TITLE_AR = "انتهت صلاحية رابط التتبع" as const;
export const PUBLIC_EXPIRED_LINK_MESSAGE_AR =
  "يمكنك طلب رابط جديد من مصنع سنديان لمتابعة حالة طلبك." as const;

export const PUBLIC_MISSING_TOKEN_TITLE_AR = "افتح رابط التتبع المرسل لك" as const;
export const PUBLIC_MISSING_TOKEN_MESSAGE_AR =
  "للحفاظ على خصوصية طلبك، يتطلب عرض حالة الطلب فتح رابط التتبع الخاص المرسل إليك عبر واتساب من مصنع سنديان. لا يُتاح البحث المباشر برقم الطلب." as const;

export const PUBLIC_RATE_LIMITED_TITLE_AR = "تم تجاوز عدد المحاولات المسموح به" as const;
export const PUBLIC_RATE_LIMITED_MESSAGE_AR =
  "حرصاً على حماية روابط التتبع، يرجى الانتظار قليلاً ثم إعادة المحاولة." as const;

export const PUBLIC_DEMO_CONFIGURED_WHATSAPP_NUMBER = "+966500000000" as const;

/**
 * Exact 6 customer-facing journey stages (Section 8).
 * Note: Independent Quality Control sits inside "تصنيع" as a mandatory gate before "جاهز"
 * — it is NEVER added as a 7th stage here, and NEVER bypassed!
 */
export const PUBLIC_TRACKING_STAGES_6: Array<{
  stageCode: PublicTimelineStageCode;
  stageName: string;
  descriptionAr: string;
}> = [
  {
    stageCode: "RECEIVED",
    stageName: "استلام",
    descriptionAr: "تم تسجيل إرسال الطلب إلى المصنع",
  },
  {
    stageCode: "REVIEW",
    stageName: "مراجعة",
    descriptionAr: "الطلب في إجراءات المراجعة والتحقق",
  },
  {
    stageCode: "APPROVED",
    stageName: "اعتماد",
    descriptionAr: "صدر قرار اعتماد الطلب وتثبيت المواصفات",
  },
  {
    stageCode: "MANUFACTURING",
    stageName: "تصنيع",
    descriptionAr: "الطلب في دورة التصنيع والفحص النهائي",
  },
  {
    stageCode: "READY",
    stageName: "جاهز",
    descriptionAr: "اكتملت جاهزية جميع أبواب الطلب المطلوبة",
  },
  {
    stageCode: "DELIVERED",
    stageName: "تسليم",
    descriptionAr: "تم تسجيل التسليم الفعلي للطلب",
  },
];

export const PUBLIC_LIFECYCLE_STATUS_META: Record<
  PublicOrderLifecycleState,
  {
    labelAr: string;
    tone: "emerald" | "bronze" | "sky" | "amber" | "rose" | "stone";
  }
> = {
  RECEIVED: { labelAr: "تم استلام الطلب", tone: "sky" },
  IN_REVIEW: { labelAr: "قيد المراجعة", tone: "sky" },
  CORRECTION_REQUIRED: { labelAr: "بانتظار استكمال البيانات", tone: "amber" },
  APPROVED: { labelAr: "تم الاعتماد", tone: "emerald" },
  IN_PRODUCTION: { labelAr: "قيد التصنيع", tone: "bronze" },
  READY: { labelAr: "جاهز بالكامل", tone: "emerald" },
  DELIVERED: { labelAr: "تم التسليم", tone: "emerald" },
  REJECTED: { labelAr: "توقف الطلب عند مرحلة المراجعة", tone: "rose" },
  CANCELLED: { labelAr: "طلب ملغى", tone: "stone" },
};

export const PUBLIC_DOOR_MODEL_META: Record<
  DoorModelCode,
  { displayNameAr: string; shortTagAr: string }
> = {
  FLAT: { displayNameAr: "باب سادة", shortTagAr: "FLAT" },
  "LINE-H": { displayNameAr: "خطوط أفقية", shortTagAr: "LINE-H" },
  "GLASS-S": { displayNameAr: "زجاج مصنفر", shortTagAr: "GLASS-S" },
};

export const PUBLIC_DOOR_FINISH_META: Record<
  DoorColorCode,
  { displayNameAr: string; baseHex: string; grainHex: string }
> = {
  snow_white: {
    displayNameAr: "أبيض ثلجي",
    baseHex: "#F7F6F2",
    grainHex: "#DCD6CC",
  },
  light_oak: {
    displayNameAr: "بلوط فاتح",
    baseHex: "#D4B084",
    grainHex: "#AE8657",
  },
  natural_teak: {
    displayNameAr: "ساج طبيعي",
    baseHex: "#A46F41",
    grainHex: "#7A4C25",
  },
  charcoal_gray: {
    displayNameAr: "رمادي فحمي",
    baseHex: "#474B50",
    grainHex: "#2F3236",
  },
  dark_walnut: {
    displayNameAr: "جوز داكن",
    baseHex: "#513726",
    grainHex: "#362216",
  },
};

export const PUBLIC_DOOR_GROUP_META: Record<
  string,
  {
    order: number;
    publicStageName: string;
    publicStageNoteAr: string;
    tone: "emerald" | "bronze" | "sky" | "stone";
  }
> = {
  DELIVERED: {
    order: 1,
    publicStageName: "تم تسليمها",
    publicStageNoteAr: "أبواب تم توثيق تسليمها فعلياً للعميل.",
    tone: "emerald",
  },
  READY: {
    order: 2,
    publicStageName: "جاهزة",
    publicStageNoteAr: "اجتازت التصنيع وفحص الجودة النهائي بنجاح.",
    tone: "emerald",
  },
  AWAITING_QC: {
    order: 3,
    publicStageName: "بانتظار الفحص النهائي",
    publicStageNoteAr: "أتمّت التغليف وتنتظر اعتماد فحص الجودة النهائي قبل الجاهزية.",
    tone: "sky",
  },
  PACKAGING: {
    order: 4,
    publicStageName: "التغليف",
    publicStageNoteAr: "في مرحلة التغليف والحماية تمهيداً للفحص النهائي.",
    tone: "bronze",
  },
  FRAMES: {
    order: 5,
    publicStageName: "الحلوق والبراويز",
    publicStageNoteAr: "في مرحلة تجهيز ومطابقة الحلوق والبراويز.",
    tone: "bronze",
  },
  AUTO_LINE: {
    order: 6,
    publicStageName: "الخط الآلي",
    publicStageNoteAr: "في مرحلة التشكيل والتفريغ الدقيق على الخط الآلي.",
    tone: "bronze",
  },
  CUTTING: {
    order: 7,
    publicStageName: "القص",
    publicStageNoteAr: "في مرحلة القص الدقيق وفق المقاسات المعتمدة.",
    tone: "bronze",
  },
  CLADDING: {
    order: 8,
    publicStageName: "التلبيس",
    publicStageNoteAr: "في مرحلة التلبيس والتشطيب السطحي.",
    tone: "bronze",
  },
  IN_MANUFACTURING: {
    order: 9,
    publicStageName: "قيد التصنيع",
    publicStageNoteAr: "أبواب ضمن خطة التصنيع النشطة داخل المصنع.",
    tone: "bronze",
  },
  QUEUED_NEXT: {
    order: 10,
    publicStageName: "قيد التجهيز للمرحلة التالية",
    publicStageNoteAr: "أتمّت مرحلتها السابقة وتنتظر دورها في المحطة التالية.",
    tone: "sky",
  },
  IN_PROCESSING: {
    order: 11,
    publicStageName: "قيد استكمال التصنيع",
    publicStageNoteAr: "تخضع لاستكمال الإجراءات التشغيلية لضمان مطابقة معايير الجودة.",
    tone: "stone",
  },
  AWAITING_START: {
    order: 12,
    publicStageName: "بانتظار بدء التصنيع",
    publicStageNoteAr: "مجدولة لبدء التصنيع فور اكتمال إجراءات الإطلاق.",
    tone: "stone",
  },
  STATUS_UPDATING: {
    order: 13,
    publicStageName: "قيد تحديث الحالة",
    publicStageNoteAr: "جارٍ تحديث موقع هذه الوحدات ضمن السجل التشغيلي.",
    tone: "stone",
  },
};

export const PUBLIC_LOCATION_KEYS_SET = new Set<PublicDoorLocationKey>([
  "DELIVERED",
  "READY",
  "AWAITING_QC",
  "PACKAGING",
  "FRAMES",
  "AUTO_LINE",
  "CUTTING",
  "CLADDING",
  "QUEUED_NEXT",
  "IN_PROCESSING",
  "AWAITING_START",
  "UNKNOWN",
]);

/**
 * Demo Scenario Catalog — strictly returned ONLY when `?demo=1` is explicitly requested!
 * Never returned to regular customer requests.
 */
export const PUBLIC_DEMO_SCENARIOS: PublicTrackingDemoScenarioOption[] = [
  {
    scenarioKey: "canonical_0042",
    demoToken: "DEMO-VALID-0042",
    labelAr: "الطلب المرجعي ORD-2026-0042",
    badgeAr: "7/12 قيد التصنيع",
    descriptionAr:
      "مزامنة حية مع لوحة الإنتاج: 7 جاهزة (58.3%) + 5 قيد التصنيع والمعالجة.",
    expectedState: "VALID",
  },
  {
    scenarioKey: "split_732",
    demoToken: "DEMO-VALID-732",
    labelAr: "توزيع 7 / 3 / 2 (ORD-2026-0048)",
    badgeAr: "7 جاهز · 3 تغليف · 2 قص",
    descriptionAr:
      "طلب تجريبي منفصل لتوضيح التجميع بـ 3 موديلات (FLAT وLINE-H وGLASS-S) مع محاكاة التقدم.",
    expectedState: "VALID",
  },
  {
    scenarioKey: "fully_ready",
    demoToken: "DEMO-VALID-READY",
    labelAr: "طلب جاهز بالكامل (ORD-2026-0072)",
    badgeAr: "جاهز 5/5",
    descriptionAr:
      "جميع الأبواب اجتازت فحص الجودة النهائي — مرحلة «جاهز» قبل التسليم الفعلي.",
    expectedState: "VALID",
  },
  {
    scenarioKey: "delivered",
    demoToken: "DEMO-VALID-DELIVERED",
    labelAr: "طلب تم تسليمه (ORD-2026-0054)",
    badgeAr: "تم التسليم",
    descriptionAr: "طلب يمتلك حدث تسليم ميداني موثق ويكتمل فيه المسار بالكامل.",
    expectedState: "VALID",
  },
  {
    scenarioKey: "in_review",
    demoToken: "DEMO-VALID-REVIEW",
    labelAr: "طلب قيد المراجعة (ORD-2026-0051)",
    badgeAr: "مراجعة",
    descriptionAr:
      "لم يصدر اعتماد بعد — يعرض مرحلة «مراجعة» وحالة «الموعد المتوقع قيد التحديث.».",
    expectedState: "VALID",
  },
  {
    scenarioKey: "correction_required",
    demoToken: "DEMO-VALID-CORRECTION",
    labelAr: "طلب يحتاج تصحيحاً (ORD-2026-0039)",
    badgeAr: "تصحيح بيانات",
    descriptionAr:
      "مرحلة الاعتماد غير مكتملة وتظهر رسالة موجزة آمنة للعميل.",
    expectedState: "VALID",
  },
  {
    scenarioKey: "rejected",
    demoToken: "DEMO-VALID-REJECTED",
    labelAr: "طلب توقف عند المراجعة (ORD-2026-0068)",
    badgeAr: "توقف عند المراجعة",
    descriptionAr: "لا يعرض المراحل اللاحقة كمكتملة ويوضح الحالة بهدوء.",
    expectedState: "VALID",
  },
  {
    scenarioKey: "cancelled",
    demoToken: "DEMO-VALID-CANCELLED",
    labelAr: "طلب ملغى (ORD-2026-0069)",
    badgeAr: "ملغى",
    descriptionAr: "حالة إلغاء مستقلة دون إظهار التصنيع كأنه جارٍ.",
    expectedState: "VALID",
  },
  {
    scenarioKey: "expired",
    demoToken: "DEMO-EXPIRED",
    labelAr: "رابط منتهي الصلاحية",
    badgeAr: "منتهي",
    descriptionAr: "يختبر إخفاء بيانات الطلب بالكامل عند انتهاء صلاحية الرابط.",
    expectedState: "EXPIRED_TOKEN",
  },
  {
    scenarioKey: "invalid",
    demoToken: "DEMO-INVALID",
    labelAr: "رابط غير صالح",
    badgeAr: "غير صالح",
    descriptionAr: "يختبر صفحة الخطأ الآمنة دون كشف أي بيانات طلب أو عميل.",
    expectedState: "INVALID_TOKEN",
  },
];
