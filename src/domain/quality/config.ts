import type { ProductionStationCode } from "@/domain/production-board/types";
import type {
  DefectReasonDefinition,
  QualityAuditEventType,
  QualityChecklistDefinition,
  QualityChecklistType,
  QualityRoleKey,
} from "./types";

/**
 * 6 Mandatory Final Quality Inspection Checklist Items (Section 11 & 12).
 * Every item starts UNCHECKED ("لم يُفحص بعد") — NEVER pre-filled as PASS!
 */
export const QUALITY_CHECKLIST_DEFINITIONS: QualityChecklistDefinition[] = [
  {
    checkType: "dimensions",
    stepNumber: 1,
    labelAr: "المقاس",
    descriptionAr:
      "مقارنة العرض والارتفاع الفعليين باللقطة الهندسية المعتمدة (القياس يُسجّل يدوياً بالمليمتر عند الحاجة).",
    manualVerificationHintAr:
      "قارن عرض وارتفاع الضلفة مع المقاس المعتمد؛ إدخال القياس الفعلي اختياري ويحسب الفرق دون ادعاء اتصال بجهاز قياس.",
  },
  {
    checkType: "color",
    stepNumber: 2,
    labelAr: "اللون",
    descriptionAr:
      "التحقق من مطابقة درجة اللون ونوع قشرة التلبيس (WPC Film) مع العينة المعتمدة للطلب.",
    manualVerificationHintAr:
      "طابق لون السطح الأمامي والخلفي والحواف مع عينة التشطيب المعتمدة.",
  },
  {
    checkType: "opening_direction",
    stepNumber: 3,
    labelAr: "اتجاه الفتح",
    descriptionAr:
      "التحقق من مطابقة اتجاه الفتح (يمين/يسار — دفع/سحب) وموضع المفصلات وفق اصطلاح معالج التكوين (03).",
    manualVerificationHintAr:
      "راجع مخطط الاتجاه المرجعي وتأكد من جهة المفصلات وجهة المقبض.",
  },
  {
    checkType: "finishing",
    stepNumber: 4,
    labelAr: "التشطيب",
    descriptionAr:
      "فحص نظافة السطح، خلوّه من الخدوش أو الفقاعات أو عيوب التلبيس، وانتظام الخطوط والزجاج إن وُجد.",
    manualVerificationHintAr:
      "افحص كامل الواجهتين تحت إضاءة الفحص للتأكد من خلو السطح من أي عيوب ظاهرية.",
  },
  {
    checkType: "lock_hinges",
    stepNumber: 5,
    labelAr: "القفل والمفصلات",
    descriptionAr:
      "التحقق الظاهري من وجود نوع القفل المطلوب واكتمال المفصلات وصحة موضع التركيب والتجهيز.",
    manualVerificationHintAr:
      "تحقق ظاهرياً من نوع القفل والمفصلات وسلامة التثبيت (فحص بشري يدوي).",
  },
  {
    checkType: "packaging",
    stepNumber: 6,
    labelAr: "التغليف",
    descriptionAr:
      "التحقق من سلامة مواد التغليف وحماية الزوايا والحواف وتثبيت ملصق QR الصحيح للباب.",
    manualVerificationHintAr:
      "تأكد من واقيات الحواف وخلو التغليف من التمزق وتطابق ملصق الباب مع المعرف.",
  },
];

export const QUALITY_CHECKLIST_MAP: Record<
  QualityChecklistType,
  QualityChecklistDefinition
> = Object.fromEntries(
  QUALITY_CHECKLIST_DEFINITIONS.map((d) => [d.checkType, d])
) as Record<QualityChecklistType, QualityChecklistDefinition>;

/**
 * Centralized, Editable Defect Reason Catalog (Sections 17, 18, 19 & 47).
 * Strictly separates `suggestedResponsibleStation` (likely cause) from `suggestedReturnStation` (rework entry).
 */
export const DEFECT_REASON_CATALOG: DefectReasonDefinition[] = [
  // 1. Dimensions (المقاس)
  {
    reasonCode: "DIM_WIDTH_MISMATCH",
    checkType: "dimensions",
    labelAr: "عرض غير مطابق للمواصفات",
    suggestedResponsibleStation: "CUTTING",
    suggestedReturnStation: "CUTTING",
  },
  {
    reasonCode: "DIM_HEIGHT_MISMATCH",
    checkType: "dimensions",
    labelAr: "ارتفاع غير مطابق للمواصفات",
    suggestedResponsibleStation: "CUTTING",
    suggestedReturnStation: "CUTTING",
  },
  {
    reasonCode: "DIM_CUT_POSITION",
    checkType: "dimensions",
    labelAr: "خطأ في موضع القص أو الزوايا",
    suggestedResponsibleStation: "CUTTING",
    suggestedReturnStation: "CUTTING",
  },
  {
    reasonCode: "DIM_SPEC_DIFF",
    checkType: "dimensions",
    labelAr: "اختلاف عن المواصفات المعتمدة (يستدعي مراجعة)",
    suggestedResponsibleStation: "CUTTING",
    suggestedReturnStation: "CUTTING",
    mayIndicateSpecIssue: true,
  },
  {
    reasonCode: "DIM_OTHER",
    checkType: "dimensions",
    labelAr: "سبب آخر — مقاس",
    suggestedResponsibleStation: "CUTTING",
    suggestedReturnStation: "CUTTING",
    requiresNote: true,
  },

  // 2. Color (اللون)
  {
    reasonCode: "CLR_MISMATCH",
    checkType: "color",
    labelAr: "لون غير مطابق للعينة المعتمدة",
    suggestedResponsibleStation: "CLADDING",
    suggestedReturnStation: "CLADDING",
  },
  {
    reasonCode: "CLR_FINISH_VARIATION",
    checkType: "color",
    labelAr: "اختلاف تشطيب أو درجة لون ظاهر",
    suggestedResponsibleStation: "CLADDING",
    suggestedReturnStation: "CLADDING",
  },
  {
    reasonCode: "CLR_WRONG_FILM",
    checkType: "color",
    labelAr: "استخدام فيلم تلبيس مختلف عن المعتمد",
    suggestedResponsibleStation: "CLADDING",
    suggestedReturnStation: "CLADDING",
  },
  {
    reasonCode: "CLR_OTHER",
    checkType: "color",
    labelAr: "سبب آخر — لون",
    suggestedResponsibleStation: "CLADDING",
    suggestedReturnStation: "CLADDING",
    requiresNote: true,
  },

  // 3. Opening Direction (اتجاه الفتح)
  {
    reasonCode: "DIR_WRONG_SWING",
    checkType: "opening_direction",
    labelAr: "اتجاه فتح غير صحيح",
    suggestedResponsibleStation: "AUTO_LINE",
    suggestedReturnStation: "AUTO_LINE",
  },
  {
    reasonCode: "DIR_HINGE_POSITION",
    checkType: "opening_direction",
    labelAr: "موضع مفصلات غير مطابق للاتجاه",
    suggestedResponsibleStation: "AUTO_LINE",
    suggestedReturnStation: "FRAMES", // Explicitly distinct: caused in CNC/auto_line, corrected starting at FRAMES or reviewed!
  },
  {
    reasonCode: "DIR_OTHER",
    checkType: "opening_direction",
    labelAr: "سبب آخر — اتجاه الفتح",
    suggestedResponsibleStation: "AUTO_LINE",
    suggestedReturnStation: "AUTO_LINE",
    requiresNote: true,
  },

  // 4. Finishing (التشطيب)
  {
    reasonCode: "FIN_SCRATCHES",
    checkType: "finishing",
    labelAr: "خدوش سطحية واضحة",
    suggestedResponsibleStation: "CLADDING",
    suggestedReturnStation: "CLADDING",
  },
  {
    reasonCode: "FIN_CLADDING_BUBBLES",
    checkType: "finishing",
    labelAr: "فقاعات أو انفصال في طبقة التلبيس",
    suggestedResponsibleStation: "CLADDING",
    suggestedReturnStation: "CLADDING",
  },
  {
    reasonCode: "FIN_UNEVEN_SURFACE",
    checkType: "finishing",
    labelAr: "تفاوت في التشطيب أو الخطوط التصميمية",
    suggestedResponsibleStation: "AUTO_LINE",
    suggestedReturnStation: "CLADDING", // Distinct: CNC line caused groove unevenness -> requires re-cladding!
  },
  {
    reasonCode: "FIN_SURFACE_DAMAGE",
    checkType: "finishing",
    labelAr: "تلف سطح أو نقر بالحافة أثناء التداول",
    suggestedResponsibleStation: "FRAMES",
    suggestedReturnStation: "CLADDING", // Distinct: damaged during frames assembly -> must restart at cladding!
  },
  {
    reasonCode: "FIN_OTHER",
    checkType: "finishing",
    labelAr: "سبب آخر — تشطيب",
    suggestedResponsibleStation: "CLADDING",
    suggestedReturnStation: "CLADDING",
    requiresNote: true,
  },

  // 5. Lock & Hinges (القفل والمفصلات)
  {
    reasonCode: "LCK_WRONG_MODEL",
    checkType: "lock_hinges",
    labelAr: "قفل غير مطابق للمواصفات المعتمدة",
    suggestedResponsibleStation: "FRAMES",
    suggestedReturnStation: "FRAMES",
  },
  {
    reasonCode: "LCK_INCOMPLETE_HINGES",
    checkType: "lock_hinges",
    labelAr: "مفصلات غير مكتملة أو غير مثبتة بإحكام",
    suggestedResponsibleStation: "FRAMES",
    suggestedReturnStation: "FRAMES",
  },
  {
    reasonCode: "LCK_WRONG_POSITION",
    checkType: "lock_hinges",
    labelAr: "خطأ في موضع تفريغ أو تركيب القفل",
    suggestedResponsibleStation: "AUTO_LINE",
    suggestedReturnStation: "AUTO_LINE",
  },
  {
    reasonCode: "LCK_VISIBLE_FAULT",
    checkType: "lock_hinges",
    labelAr: "خلل ظاهر في تجهيز الحلق أو الكالون",
    suggestedResponsibleStation: "FRAMES",
    suggestedReturnStation: "FRAMES",
  },
  {
    reasonCode: "LCK_OTHER",
    checkType: "lock_hinges",
    labelAr: "سبب آخر — قفل ومفصلات",
    suggestedResponsibleStation: "FRAMES",
    suggestedReturnStation: "FRAMES",
    requiresNote: true,
  },

  // 6. Packaging (التغليف)
  {
    reasonCode: "PKG_INSUFFICIENT",
    checkType: "packaging",
    labelAr: "تغليف غير كافٍ أو غير محكم",
    suggestedResponsibleStation: "PACKAGING",
    suggestedReturnStation: "PACKAGING",
  },
  {
    reasonCode: "PKG_DAMAGE_DURING_PACK",
    checkType: "packaging",
    labelAr: "تلف أو تمزق أثناء التغليف",
    suggestedResponsibleStation: "PACKAGING",
    suggestedReturnStation: "PACKAGING",
  },
  {
    reasonCode: "PKG_EDGE_PROTECTION",
    checkType: "packaging",
    labelAr: "حماية حواف وزوايا غير مكتملة",
    suggestedResponsibleStation: "PACKAGING",
    suggestedReturnStation: "PACKAGING",
  },
  {
    reasonCode: "PKG_LABEL_ISSUE",
    checkType: "packaging",
    labelAr: "ملصق QR غير صحيح أو مفقود",
    suggestedResponsibleStation: "PACKAGING",
    suggestedReturnStation: "PACKAGING",
  },
  {
    reasonCode: "PKG_OTHER",
    checkType: "packaging",
    labelAr: "سبب آخر — تغليف",
    suggestedResponsibleStation: "PACKAGING",
    suggestedReturnStation: "PACKAGING",
    requiresNote: true,
  },
];

export const DEFECT_REASON_MAP: Record<string, DefectReasonDefinition> =
  Object.fromEntries(DEFECT_REASON_CATALOG.map((r) => [r.reasonCode, r]));

export function getReasonsForCheckType(
  checkType: QualityChecklistType
): DefectReasonDefinition[] {
  return DEFECT_REASON_CATALOG.filter((r) => r.checkType === checkType);
}

export const STATION_NAME_AR: Record<ProductionStationCode, string> = {
  CLADDING: "التلبيس",
  CUTTING: "القص",
  AUTO_LINE: "الخط الآلي",
  FRAMES: "الحلوق والبراويز",
  PACKAGING: "التغليف",
};

export const QUALITY_EVENT_LABELS_AR: Record<QualityAuditEventType, string> = {
  INSPECTION_STARTED: "بدء فحص جودة",
  CHECKLIST_ITEM_RECORDED: "تسجيل نتيجة بند فحص",
  CHECKLIST_ITEM_UPDATED: "تعديل نتيجة بند قبل الإغلاق",
  INSPECTION_PASSED: "قبول فحص الجودة والتحويل إلى جاهز",
  INSPECTION_FAILED: "رفض فحص الجودة وتسجيل عدم مطابقة",
  DEFECT_RECORDED: "تسجيل عيب عدم مطابقة",
  STATION_ATTRIBUTION_OVERRIDDEN: "تعديل المحطة المسؤولة مع مبرر",
  REWORK_PLAN_PROPOSED: "اقتراح خطة إعادة عمل",
  REWORK_PLAN_APPROVED: "اعتماد خطة إعادة العمل",
  DOOR_ROUTED_TO_REWORK: "إحالة الباب إلى طابور إعادة العمل",
  DOOR_PLACED_ON_QUALITY_HOLD: "حجز الباب بانتظار قرار معالجة الجودة",
  REWORK_COMPLETED_SIMULATED: "اكتمال إعادة العمل (محاكاة تشغيل)",
  REINSPECTION_QUEUED: "عودة الباب لطابور إعادة الفحص",
  REINSPECTION_PASSED: "اجتياز إعادة فحص الجودة",
  REINSPECTION_FAILED: "رفض إعادة فحص الجودة (تكرار)",
  INSPECTION_CANCELLED: "إلغاء فحص جارٍ بسبب موثق",
  JSON_IMPORTED: "استيراد بيانات جودة وإنتاج JSON",
};

export interface QualityRolePermission {
  key: QualityRoleKey;
  titleAr: string;
  actorId: string;
  actorName: string;
  canAccessQuality: boolean;
  canInspectAndDecide: boolean;
  canApproveReworkPlan: boolean;
  canOverrideStation: boolean;
  canImportJson: boolean;
  canUseDemoTools: boolean;
  scopeNoteAr: string;
}

export const QUALITY_ROLES: Record<QualityRoleKey, QualityRolePermission> = {
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorId: "USR-PM-01",
    actorName: "م. راشد القحطاني",
    canAccessQuality: true,
    canInspectAndDecide: true,
    canApproveReworkPlan: true,
    canOverrideStation: true,
    canImportJson: true,
    canUseDemoTools: true,
    scopeNoteAr:
      "المستخدم الأساسي لإدارة فحص الجودة واعتماد خطط إعادة العمل وتحليلات باريتو والمحطات.",
  },
  quality_inspector: {
    key: "quality_inspector",
    titleAr: "مسؤول فحص الجودة",
    actorId: "USR-QC-01",
    actorName: "م. ناصر العتيبي",
    canAccessQuality: true,
    canInspectAndDecide: true,
    canApproveReworkPlan: true,
    canOverrideStation: true,
    canImportJson: false,
    canUseDemoTools: true,
    scopeNoteAr:
      "فاحص جودة مخول لتنفيذ قوائم التحقق وتوثيق العيوب وإقرار القبول أو خطط المعالجة.",
  },
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorId: "USR-FM-01",
    actorName: "م. عبدالكريم السديري",
    canAccessQuality: true,
    canInspectAndDecide: true,
    canApproveReworkPlan: true,
    canOverrideStation: true,
    canImportJson: true,
    canUseDemoTools: true,
    scopeNoteAr:
      "إشراف تنفيذي كامل على جودة الإنتاج وتقارير عدم المطابقة واعتمادات إعادة العمل.",
  },
  station_worker: {
    key: "station_worker",
    titleAr: "عامل محطة",
    actorId: "USR-SW-01",
    actorName: "أحمد الحربي",
    canAccessQuality: true,
    canInspectAndDecide: false,
    canApproveReworkPlan: false,
    canOverrideStation: false,
    canImportJson: false,
    canUseDemoTools: false,
    scopeNoteAr:
      "وضع اطلاع تشغيلي فقط على نتائج الجودة وأسباب إعادة العمل — اتخاذ قرار الجودة محصور بمسؤول الجودة أو مدير الإنتاج.",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorId: "USR-DIST-01",
    actorName: "معرض الأبواب الحديثة — جدة",
    canAccessQuality: false,
    canInspectAndDecide: false,
    canApproveReworkPlan: false,
    canOverrideStation: false,
    canImportJson: false,
    canUseDemoTools: false,
    scopeNoteAr:
      "شاشة فحص الجودة وإعادة العمل داخلية لمصنع سنديان فقط وغير متاحة للموزعين.",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorId: "USR-CUST-01",
    actorName: "مؤسسة الريان للمقاولات",
    canAccessQuality: false,
    canInspectAndDecide: false,
    canApproveReworkPlan: false,
    canOverrideStation: false,
    canImportJson: false,
    canUseDemoTools: false,
    scopeNoteAr:
      "بيانات فحص الجودة الداخلية والعيوب محجوبة عن العملاء؛ يمكن متابعة الجاهزية عبر بوابة التتبع العامة (/track).",
  },
};

export function deriveDefaultFrameSpecAr(door: {
  frameSpecAr?: string | null;
  wallThicknessMm: number;
  modelCode: string;
}): string {
  if (door.frameSpecAr && door.frameSpecAr.trim()) return door.frameSpecAr;
  return `حلق WPC كامل لجدار ${door.wallThicknessMm} مم + برواز تلسكوبي جهتين + ربر عزل صوتي`;
}

export function deriveDefaultLockSpecAr(door: {
  lockSpecAr?: string | null;
  modelCode: string;
}): string {
  if (door.lockSpecAr && door.lockSpecAr.trim()) return door.lockSpecAr;
  if (door.modelCode === "GLASS-S") {
    return "قفل مغناطيسي صامت ستانلس مطفي + 3 مفصلات هفي ديوتي 304";
  }
  if (door.modelCode === "LINE-H") {
    return "قفل سلندر أمان خدمة شاقة + مقبض أسود مطفي + 3 مفصلات 304";
  }
  return "قفل قياسي سنديان مطفي + 3 مفصلات ستانلس 304";
}
