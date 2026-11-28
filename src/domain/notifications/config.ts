import type { IamRoleKey } from "@/domain/users/types";
import type {
  ActingPersonaOption,
  CommsAuditActionType,
  CommsEventRegistryEntry,
  CommsEventType,
  CommsWorkspacePermissions,
  CoreWhatsAppEventType,
  DuplicatePolicyKey,
  MessageAttemptStatusKey,
  NotificationActionStateKey,
  NotificationCategoryKey,
  NotificationSeverityKey,
  RecipientTypeKey,
  RevisionSubEventType,
  SimulationFailureScenarioKey,
  TemplateStatusKey,
  TemplateVariableDefinition,
} from "./types";

/**
 * Central Configuration & Registry for SINDEAN Screen 19:
 * Notification Center, WhatsApp Template Studio & Delivery Monitoring (/notifications)
 */

// Exact verbatim required phrases (Sections 5, 18, 19, 28, 30)
export const SIMULATION_CHANNEL_BANNER_AR =
  "القناة الحالية: وضع تجريبي – لا تُرسل رسائل حقيقية" as const;

export const SIMULATION_CHANNEL_BADGE_AR = "محاكاة فقط" as const;

export const PHONE_PREVIEW_WARNING_AR =
  "معاينة تجريبية — لم تُرسل هذه الرسالة" as const;

export const SIMULATION_SUCCESS_RESULT_AR =
  "تم تسجيل محاولة إرسال وهمية — لم تُرسل رسالة حقيقية." as const;

export const HISTORICAL_SENT_EXAMPLE_DISCLAIMER_AR =
  "بيانات تجريبية توضيحية وليست رسالة حقيقية أُرسلت من هذه الصفحة." as const;

export const DEMO_TRACKING_LINK_UNAVAILABLE_AR =
  "رابط التتبع غير مفعل في العرض التجريبي" as const;

export const SINDEAN_FACTORY_DISPLAY_NAME_AR = "مصنع سنديان لأبواب WPC" as const;

export const CORE_WHATSAPP_EVENT_TYPES: CoreWhatsAppEventType[] = [
  "order.submitted",
  "order.correction_requested",
  "order.approved",
  "order.rejected",
  "order.ready",
  "order.delivered",
  "revision.updated",
];

export const REVISION_SUB_EVENT_META: Record<
  RevisionSubEventType,
  {
    key: RevisionSubEventType;
    labelAr: string;
    expectedRevisionStatus: "DRAFT" | "AWAITING_APPROVAL" | "APPROVED" | "REJECTED";
    descriptionAr: string;
  }
> = {
  "revision.submitted": {
    key: "revision.submitted",
    labelAr: "تقديم مراجعة للتقييم",
    expectedRevisionStatus: "DRAFT",
    descriptionAr: "عند إنشاء أو رفع طلب تعديل مواصفات لدراسة أثره الفني والمالي.",
  },
  "revision.awaiting_approval": {
    key: "revision.awaiting_approval",
    labelAr: "طلب الموافقة على مراجعة",
    expectedRevisionStatus: "AWAITING_APPROVAL",
    descriptionAr: "عند إحالة المراجعة الهندسية لقرار الاعتماد — لا يُرسل كإشعار اعتماد.",
  },
  "revision.approved": {
    key: "revision.approved",
    labelAr: "اعتماد مراجعة",
    expectedRevisionStatus: "APPROVED",
    descriptionAr: "عند صدور قرار اعتماد رسمي للمراجعة وتثبيت المواصفات والفروق السعرية.",
  },
  "revision.rejected": {
    key: "revision.rejected",
    labelAr: "رفض مراجعة",
    expectedRevisionStatus: "REJECTED",
    descriptionAr: "عند رفض المراجعة مع الإبقاء على النسخة المعتمدة السابقة للطلب.",
  },
};

export const NOTIFICATION_CATEGORY_META: Record<
  NotificationCategoryKey,
  { labelAr: string; badgeClass: string }
> = {
  orders: {
    labelAr: "الطلبات",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
  },
  approvals: {
    labelAr: "الاعتمادات",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  corrections: {
    labelAr: "طلبات التصحيح",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950",
  },
  revisions: {
    labelAr: "المراجعات الهندسية",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900",
  },
  production: {
    labelAr: "الإنتاج",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-950",
  },
  quality: {
    labelAr: "الجودة",
    badgeClass: "border-teal-300 bg-teal-50 text-teal-900",
  },
  inventory: {
    labelAr: "المخزون",
    badgeClass: "border-yellow-400 bg-yellow-50 text-yellow-950",
  },
  payments: {
    labelAr: "المدفوعات",
    badgeClass: "border-violet-300 bg-violet-50 text-violet-900",
  },
  delivery: {
    labelAr: "التسليم",
    badgeClass: "border-emerald-400 bg-emerald-50 text-emerald-950",
  },
  system: {
    labelAr: "النظام والإدارة",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-800",
  },
};

export const NOTIFICATION_SEVERITY_META: Record<
  NotificationSeverityKey,
  { labelAr: string; badgeClass: string; dotClass: string }
> = {
  normal: {
    labelAr: "عادي",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-800",
    dotClass: "bg-stone-500",
  },
  important: {
    labelAr: "مهم",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950",
    dotClass: "bg-amber-500",
  },
  urgent: {
    labelAr: "عاجل",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950",
    dotClass: "bg-rose-600",
  },
};

export const NOTIFICATION_ACTION_STATE_META: Record<
  NotificationActionStateKey,
  { labelAr: string; badgeClass: string }
> = {
  OPEN: {
    labelAr: "بانتظار تنفيذ الإجراء",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950",
  },
  COMPLETED: {
    labelAr: "تم تنفيذ الإجراء",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  EXPIRED: {
    labelAr: "انتهت صلاحية الإجراء",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-700",
  },
  UNAVAILABLE_ENTITY: {
    labelAr: "الكيان غير متاح ضمن نطاقك",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900",
  },
};

export const TEMPLATE_STATUS_META: Record<
  TemplateStatusKey,
  { labelAr: string; badgeClass: string; noteAr: string }
> = {
  DRAFT: {
    labelAr: "مسودة",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950",
    noteAr: "قيد التعديل ولم تُفعّل بعد في محاكاة الأحداث.",
  },
  ACTIVE_SIMULATION: {
    labelAr: "نشط في المحاكاة",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    noteAr:
      "مختار للاستخدام داخل محاكاة الأحداث المحلية فقط — ولا يعني موافقة مزود واتساب الرسمي.",
  },
  ARCHIVED: {
    labelAr: "مؤرشف",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-700",
    noteAr: "محتفظ به للسجل التاريخي فقط ولا يُستخدم للمحاولات الجديدة.",
  },
};

export const RECIPIENT_TYPE_META: Record<
  RecipientTypeKey,
  { labelAr: string; external: boolean; noteAr: string }
> = {
  CUSTOMER: {
    labelAr: "العميل النهائي",
    external: true,
    noteAr: "رسالة خارجية للعميل — يمنع تضمين الملاحظات الإدارية أو الداخلية الحساسة.",
  },
  DISTRIBUTOR: {
    labelAr: "الموزع المعتمد",
    external: true,
    noteAr: "رسالة خارجية للجهة التجارية الموزعة المرتبطة بالطلب فقط.",
  },
  SALES_REP: {
    labelAr: "مندوب المبيعات",
    external: false,
    noteAr: "مستخدم داخلي مرتبط بالطلب (مناسب لطلبات التصحيح ومتابعة التحصيل).",
  },
  COORDINATOR: {
    labelAr: "منسق الطلبات",
    external: false,
    noteAr: "فريق التنسيق والمراجعة الفنية داخل المصنع.",
  },
  INTERNAL_STAFF: {
    labelAr: "فريق المصنع المخول",
    external: false,
    noteAr: "توجيه تشغيلي داخلي محدود بالأدوار المخولة.",
  },
};

export const ATTEMPT_STATUS_META: Record<
  MessageAttemptStatusKey,
  { labelAr: string; badgeClass: string; explanationAr: string }
> = {
  MOCK_SENT: {
    labelAr: "وهمي",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    explanationAr: "محاولة محاكاة ناجحة داخل النموذج المحلي — لم تُرسل رسالة حقيقية.",
  },
  FAILED: {
    labelAr: "فشل",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950",
    explanationAr: "محاولة لم تكتمل بسبب نقص بيانات أو فشل مزود تجريبي موثق.",
  },
  SENT_EXAMPLE: {
    labelAr: "أُرسل",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    explanationAr: HISTORICAL_SENT_EXAMPLE_DISCLAIMER_AR,
  },
};

export const DUPLICATE_POLICY_META: Record<
  DuplicatePolicyKey,
  { labelAr: string; descriptionAr: string }
> = {
  BLOCK_EXACT: {
    labelAr: "منع التكرار التام لنفس الحدث والمستلم والإصدار",
    descriptionAr:
      "يعرض المحاولة السابقة ويمنع إنشاء محاولة مطابقة صامتاً إلا عبر إعادة محاولة صريحة مبررة.",
  },
  WARN_AND_CONFIRM: {
    labelAr: "تنبيه مع إظهار المحاولة السابقة",
    descriptionAr: "ينبه بوجود محاولة سابقة ويعرض تفاصيلها قبل أي إعادة محاولة.",
  },
  ALLOW_RETRY_ONLY: {
    labelAr: "السماح بإعادة المحاولة فقط بعد الفشل",
    descriptionAr: "يسمح بإنشاء محاولة جديدة مرتبطة بالمحاولة الفاشلة فقط.",
  },
};

export const FAILURE_SCENARIO_OPTIONS: Array<{
  key: SimulationFailureScenarioKey;
  labelAr: string;
  descriptionAr: string;
  failureReasonAr: string | null;
}> = [
  {
    key: "NONE",
    labelAr: "محاكاة طبيعية (حالة: وهمي)",
    descriptionAr: "تتحقق من القالب وبيانات الطلب وتسجّل محاولة وهمية دون إرسال حقيقي.",
    failureReasonAr: null,
  },
  {
    key: "NO_RECIPIENT_PHONE",
    labelAr: "فشل: لا يوجد رقم مستلم",
    descriptionAr: "يحاكي تعذر الإرسال لغياب رقم تواصل معتمد للجهة المستلمة.",
    failureReasonAr: "لا يوجد رقم مستلم مسجل وموثق لهذه الجهة التجارية.",
  },
  {
    key: "MISSING_REQUIRED_VARIABLE",
    labelAr: "فشل: متغير إلزامي مفقود",
    descriptionAr: "يحاكي فشل التجهيز عند غياب قيمة حقل إلزامي في بيانات الطلب.",
    failureReasonAr: "تعذر استبدال متغير إلزامي غير متوفر في بيانات الحدث الحالية.",
  },
  {
    key: "INVALID_TEMPLATE",
    labelAr: "فشل: القالب غير صالح",
    descriptionAr: "يحاكي رفض محرك التحقق لقالب يحتوي على أخطاء متغيرات أو صياغة.",
    failureReasonAr: "القالب غير مستوفٍ لقواعد التحقق ولا يمكن استخدامه في الإرسال.",
  },
  {
    key: "INACTIVE_TEMPLATE",
    labelAr: "فشل: القالب غير نشط",
    descriptionAr: "يحاكي محاولة استخدام قالب في حالة مسودة أو مؤرشف غير مفعّل.",
    failureReasonAr: "القالب المحدد ليس في حالة «نشط في المحاكاة» (مسودة أو مؤرشف).",
  },
  {
    key: "SIMULATED_PROVIDER_FAILURE",
    labelAr: "فشل: تعذر مزود الرسائل التجريبي",
    descriptionAr: "يحاكي استجابة خطأ من بوابة المراسلة (504 Gateway Timeout) لتجربة سجل الأخطاء وإعادة المحاولة.",
    failureReasonAr: "فشل تجريبي لمزود الرسائل (Simulated Provider Error 504 — Timeout).",
  },
];

export const COMMS_AUDIT_ACTION_LABELS: Record<CommsAuditActionType, string> = {
  TEMPLATE_CREATED: "إنشاء قالب واتساب جديد",
  TEMPLATE_DRAFT_SAVED: "حفظ مسودة قالب",
  TEMPLATE_RESTORED_ACTIVE: "استعادة النسخة النشطة إلى المسودة",
  TEMPLATE_VERSION_ACTIVATED: "تفعيل إصدار قالب جديد",
  TEMPLATE_ARCHIVED: "أرشفة قالب",
  TEMPLATE_TESTED: "تنفيذ اختبار قالب",
  SIMULATION_ATTEMPT_RECORDED: "تسجيل محاولة إرسال وهمية",
  SIMULATION_ATTEMPT_FAILED: "تسجيل محاولة إرسال فاشلة (تجريبية)",
  ATTEMPT_RETRIED: "تنفيذ إعادة محاولة تجريبية",
  POLICY_UPDATED: "تحديث سياسة إشعارات حدث",
  NOTIFICATION_MARKED_READ: "تحديد إشعار كمقروء",
  NOTIFICATION_MARKED_UNREAD: "إرجاع إشعار إلى غير مقروء",
  NOTIFICATIONS_BULK_READ: "تحديد الإشعارات الظاهرة كمقروءة",
  DEMO_EVENT_TRIGGERED: "توليد حدث وإشعار تجريبي (أدوات العرض)",
  DATA_IMPORTED: "استيراد حزمة بيانات JSON",
  DEMO_RESET: "إعادة ضبط البيانات التجريبية",
};

/**
 * Central Event Registry (Section 22)
 */
export const COMMS_EVENT_REGISTRY: Record<CommsEventType, CommsEventRegistryEntry> = {
  "order.submitted": {
    eventType: "order.submitted",
    labelAr: "مرسل للمراجعة — Order Submitted",
    shortLabelAr: "مرسل",
    descriptionAr:
      "ينشأ عند انتقال الطلب من مسودة إلى مسار المراجعة (04-order-review) — لا يعني إرسال رسالة واتساب تلقائياً.",
    entityType: "ORDER",
    triggerTransitionAr: "DRAFT → SUBMITTED",
    isCoreWhatsAppEvent: true,
    candidateRecipientsAr: ["العميل / الموزع (إشعار استلام)", "منسق الطلبات (داخلي)"],
    defaultRecipientType: "CUSTOMER",
    defaultInternalRoles: ["coordinator", "factory_manager"],
    isSensitive: false,
    category: "orders",
  },
  "order.correction_requested": {
    eventType: "order.correction_requested",
    labelAr: "مطلوب تصحيح — Correction Requested",
    shortLabelAr: "مطلوب تصحيح",
    descriptionAr:
      "ينشأ عند طلب المنسق أو مدير المصنع استكمال أو تصحيح بيانات الطلب قبل الاعتماد.",
    entityType: "ORDER",
    triggerTransitionAr: "IN_REVIEW → CORRECTION_REQUIRED",
    isCoreWhatsAppEvent: true,
    candidateRecipientsAr: ["مندوب المبيعات المكلف", "منسق الطلبات"],
    defaultRecipientType: "SALES_REP",
    defaultInternalRoles: ["sales_rep", "coordinator"],
    isSensitive: false,
    category: "corrections",
  },
  "order.approved": {
    eventType: "order.approved",
    labelAr: "معتمد — Order Approved",
    shortLabelAr: "معتمد",
    descriptionAr:
      "ينشأ حصراً عند تسجيل قرار اعتماد فعلي من مدير المصنع في الشاشة 07 وتجميد المواصفات.",
    entityType: "ORDER",
    triggerTransitionAr: "AWAITING_APPROVAL → APPROVED",
    isCoreWhatsAppEvent: true,
    candidateRecipientsAr: ["العميل / الموزع المخول", "مندوب المبيعات", "منسق الطلبات"],
    defaultRecipientType: "CUSTOMER",
    defaultInternalRoles: ["sales_rep", "coordinator", "production_manager"],
    isSensitive: false,
    category: "approvals",
  },
  "order.rejected": {
    eventType: "order.rejected",
    labelAr: "مرفوض — Order Rejected",
    shortLabelAr: "مرفوض",
    descriptionAr:
      "يخص قرار رفض الطلب التجاري فقط — منفصل تماماً عن رفض الجودة ل باب واحد أو رفض الدفعة المالية أو المراجعة.",
    entityType: "ORDER",
    triggerTransitionAr: "AWAITING_APPROVAL → REJECTED",
    isCoreWhatsAppEvent: true,
    candidateRecipientsAr: ["الجهة التجارية المعنية بصياغة خارجية مناسبة", "مندوب المبيعات"],
    defaultRecipientType: "CUSTOMER",
    defaultInternalRoles: ["sales_rep", "coordinator"],
    isSensitive: true,
    category: "approvals",
  },
  "order.ready": {
    eventType: "order.ready",
    labelAr: "جاهز — Order Ready",
    shortLabelAr: "جاهز",
    descriptionAr:
      "ينشأ فقط عند اكتمال تصنيع واجتياز فحص الجودة لجميع أبواب الطلب (100%) — ولا يرفع حجز التسليم عند وجود رصيد غير مسدد.",
    entityType: "ORDER",
    triggerTransitionAr: "ALL DOORS QC PASSED → READY",
    isCoreWhatsAppEvent: true,
    candidateRecipientsAr: ["العميل / الموزع المخول", "مسؤول المالية (عند وجود رصيد)"],
    defaultRecipientType: "CUSTOMER",
    defaultInternalRoles: ["coordinator", "sales_rep", "finance_officer"],
    isSensitive: false,
    category: "delivery",
  },
  "order.delivered": {
    eventType: "order.delivered",
    labelAr: "تم التسليم — Order Delivered",
    shortLabelAr: "تم التسليم",
    descriptionAr:
      "ينشأ حصراً بعد تسجيل واقعة تسليم ميداني موثقة (16-delivery) — لا ينشأ بمجرد طباعة إذن التسليم أو تأكيد دفعة.",
    entityType: "ORDER",
    triggerTransitionAr: "DISPATCHED → DELIVERED (POD SIGNED)",
    isCoreWhatsAppEvent: true,
    candidateRecipientsAr: ["العميل / الموزع المستلم", "مندوب المبيعات"],
    defaultRecipientType: "CUSTOMER",
    defaultInternalRoles: ["factory_manager", "coordinator", "sales_rep"],
    isSensitive: false,
    category: "delivery",
  },
  "revision.updated": {
    eventType: "revision.updated",
    labelAr: "مراجعة — Revision",
    shortLabelAr: "مراجعة",
    descriptionAr:
      "يغطي أحداث مراجعات المواصفات ما بعد الاعتماد (ECM) مع إلزام تحديد الحدث الفرعي (تقديم / انتظار موافقة / اعتماد / رفض).",
    entityType: "REVISION",
    triggerTransitionAr: "ECM REVISION LIFECYCLE",
    isCoreWhatsAppEvent: true,
    candidateRecipientsAr: ["الجهة المخولة حسب حالة المراجعة", "مدير المصنع", "منسق الطلبات"],
    defaultRecipientType: "CUSTOMER",
    defaultInternalRoles: ["factory_manager", "coordinator", "sales_rep"],
    isSensitive: true,
    category: "revisions",
  },
  "revision.submitted": {
    eventType: "revision.submitted",
    labelAr: "تقديم مراجعة للتقييم",
    shortLabelAr: "تقديم مراجعة",
    descriptionAr: "توثيق فتح مسودة مراجعة هندسية جديدة لتحليل الأثر.",
    entityType: "REVISION",
    triggerTransitionAr: "NEW → REVISION DRAFT",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["منسق الطلبات", "مدير الإنتاج"],
    defaultRecipientType: "COORDINATOR",
    defaultInternalRoles: ["coordinator", "production_manager"],
    isSensitive: false,
    category: "revisions",
  },
  "revision.awaiting_approval": {
    eventType: "revision.awaiting_approval",
    labelAr: "مراجعة بانتظار الاعتماد",
    shortLabelAr: "مراجعة معلقة",
    descriptionAr: "إشعار داخلي لمدير المصنع لاتخاذ قرار على مراجعة مواصفات.",
    entityType: "REVISION",
    triggerTransitionAr: "IMPACT_READY → AWAITING_APPROVAL",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مدير المصنع"],
    defaultRecipientType: "INTERNAL_STAFF",
    defaultInternalRoles: ["factory_manager"],
    isSensitive: true,
    category: "revisions",
  },
  "revision.approved": {
    eventType: "revision.approved",
    labelAr: "اعتماد مراجعة مواصفات",
    shortLabelAr: "اعتماد مراجعة",
    descriptionAr: "اعتماد مراجعة هندسية وتثبيت المواصفات والفروق السعرية المعتمدة.",
    entityType: "REVISION",
    triggerTransitionAr: "AWAITING_APPROVAL → REVISION APPROVED",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["العميل / الموزع", "مندوب المبيعات", "مدير الإنتاج"],
    defaultRecipientType: "CUSTOMER",
    defaultInternalRoles: ["sales_rep", "production_manager", "coordinator"],
    isSensitive: false,
    category: "revisions",
  },
  "revision.rejected": {
    eventType: "revision.rejected",
    labelAr: "رفض مراجعة مواصفات",
    shortLabelAr: "رفض مراجعة",
    descriptionAr: "رفض طلب تعديل المواصفات والإبقاء على النسخة المعتمدة السابقة.",
    entityType: "REVISION",
    triggerTransitionAr: "AWAITING_APPROVAL → REVISION REJECTED",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["منسق الطلبات", "مندوب المبيعات"],
    defaultRecipientType: "SALES_REP",
    defaultInternalRoles: ["coordinator", "sales_rep"],
    isSensitive: true,
    category: "revisions",
  },
  "order.awaiting_approval": {
    eventType: "order.awaiting_approval",
    labelAr: "طلب بانتظار اعتماد المدير",
    shortLabelAr: "بانتظار الاعتماد",
    descriptionAr: "إشعار داخلي لمدير المصنع لمراجعة واعتماد طلب مكتمل المواصفات.",
    entityType: "ORDER",
    triggerTransitionAr: "IN_REVIEW → AWAITING_APPROVAL",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مدير المصنع"],
    defaultRecipientType: "INTERNAL_STAFF",
    defaultInternalRoles: ["factory_manager"],
    isSensitive: false,
    category: "approvals",
  },
  "production.delayed": {
    eventType: "production.delayed",
    labelAr: "تأخر تشغيل باب في محطة",
    shortLabelAr: "تأخر إنتاج",
    descriptionAr: "تنبيه داخلي لمدير الإنتاج عند تجاوز المدة المرجعية أو ركود المسح.",
    entityType: "DOOR",
    triggerTransitionAr: "STATION DURATION OVERRUN / STALE",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مدير الإنتاج"],
    defaultRecipientType: "INTERNAL_STAFF",
    defaultInternalRoles: ["production_manager"],
    isSensitive: false,
    category: "production",
  },
  "production.stopped": {
    eventType: "production.stopped",
    labelAr: "توقف باب داخل محطة إنتاج",
    shortLabelAr: "توقف محطة",
    descriptionAr: "تنبيه داخلي بتوقف عملية على باب محدد وتجميد مؤقت التشغيل.",
    entityType: "DOOR",
    triggerTransitionAr: "IN_STATION → ON_HOLD",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مدير الإنتاج", "عامل المحطة المعني"],
    defaultRecipientType: "INTERNAL_STAFF",
    defaultInternalRoles: ["production_manager", "station_worker"],
    isSensitive: false,
    category: "production",
  },
  "production.rework": {
    eventType: "production.rework",
    labelAr: "فتح مسار إعادة عمل",
    shortLabelAr: "إعادة عمل",
    descriptionAr: "إشعار داخلي لمدير الإنتاج والجودة عند توجيه باب لإعادة العمل مع حفظ السجل السابق.",
    entityType: "DOOR",
    triggerTransitionAr: "QC_FAILED → REWORK",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مدير الإنتاج", "مسؤول الجودة"],
    defaultRecipientType: "INTERNAL_STAFF",
    defaultInternalRoles: ["production_manager", "quality_inspector"],
    isSensitive: false,
    category: "quality",
  },
  "quality.pending_inspection": {
    eventType: "quality.pending_inspection",
    labelAr: "باب بانتظار فحص الجودة النهائي",
    shortLabelAr: "بانتظار الجودة",
    descriptionAr: "انتهاء محطة التغليف ووصول الباب إلى بوابة فحص الجودة المستقلة (12-quality).",
    entityType: "DOOR",
    triggerTransitionAr: "PACKAGING_DONE → QUALITY_QUEUE",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مسؤول الجودة", "مدير الإنتاج"],
    defaultRecipientType: "INTERNAL_STAFF",
    defaultInternalRoles: ["quality_inspector", "production_manager"],
    isSensitive: false,
    category: "quality",
  },
  "payment.pending_confirmation": {
    eventType: "payment.pending_confirmation",
    labelAr: "دفعة بانتظار تأكيد الاستلام",
    shortLabelAr: "دفعة معلقة",
    descriptionAr: "تسجيل دفعة معلقة من مندوب أو عميل بانتظار تحقق المالية — لا تخفض الرصيد قبل التأكيد.",
    entityType: "PAYMENT",
    triggerTransitionAr: "PAYMENT RECORDED → PENDING_CONFIRMATION",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مسؤول المالية", "مدير المصنع"],
    defaultRecipientType: "INTERNAL_STAFF",
    defaultInternalRoles: ["finance_officer", "factory_manager"],
    isSensitive: true,
    category: "payments",
  },
  "payment.rejected": {
    eventType: "payment.rejected",
    labelAr: "رفض دفعة مالية معلقة",
    shortLabelAr: "دفعة مرفوضة",
    descriptionAr: "رفض إيصال غير مطابق — لا يُخلط أبداً برفض الطلب التجاري.",
    entityType: "PAYMENT",
    triggerTransitionAr: "PENDING_CONFIRMATION → PAYMENT_REJECTED",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مندوب المبيعات", "مسؤول المالية"],
    defaultRecipientType: "SALES_REP",
    defaultInternalRoles: ["sales_rep", "finance_officer"],
    isSensitive: true,
    category: "payments",
  },
  "payment.ready_unpaid": {
    eventType: "payment.ready_unpaid",
    labelAr: "طلب جاهز بانتظار استكمال السداد",
    shortLabelAr: "جاهز وغير مسدد",
    descriptionAr:
      "تذكير مالي يعتمد على الرصيد غير المسدد المؤكد فقط — لا يرفع حجز التسليم ولا يعدّ الدفعة المعلقة سداداً مؤكداً.",
    entityType: "PAYMENT",
    triggerTransitionAr: "ORDER READY + UNPAID BALANCE > 0",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مسؤول المالية", "الجهة الملزمة بالسداد فقط"],
    defaultRecipientType: "CUSTOMER",
    defaultInternalRoles: ["finance_officer", "factory_manager", "sales_rep"],
    isSensitive: true,
    category: "payments",
  },
  "inventory.low_stock": {
    eventType: "inventory.low_stock",
    labelAr: "تنبيه نقص مواد مؤثر على الإنتاج",
    shortLabelAr: "نقص مخزون",
    descriptionAr: "انخفاض رصيد مادة أو فيلم تشطيب دون حد إعادة الطلب (14-inventory).",
    entityType: "INVENTORY",
    triggerTransitionAr: "AVAILABLE_STOCK <= REORDER_POINT",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مسؤول المستودع", "مدير الإنتاج"],
    defaultRecipientType: "INTERNAL_STAFF",
    defaultInternalRoles: ["warehouse_officer", "production_manager"],
    isSensitive: false,
    category: "inventory",
  },
  "system.admin_alert": {
    eventType: "system.admin_alert",
    labelAr: "تنبيه إداري وحوكمة",
    shortLabelAr: "النظام والإدارة",
    descriptionAr: "إشعارات الحوكمة الإدارية وسياسات القوالب والمستخدمين.",
    entityType: "SYSTEM",
    triggerTransitionAr: "ADMIN GOVERNANCE EVENT",
    isCoreWhatsAppEvent: false,
    candidateRecipientsAr: ["مدير المصنع"],
    defaultRecipientType: "INTERNAL_STAFF",
    defaultInternalRoles: ["factory_manager"],
    isSensitive: true,
    category: "system",
  },
};

const ALL_ORDER_EVENTS: CommsEventType[] = [
  "order.submitted",
  "order.correction_requested",
  "order.approved",
  "order.rejected",
  "order.ready",
  "order.delivered",
  "revision.updated",
  "revision.submitted",
  "revision.awaiting_approval",
  "revision.approved",
  "revision.rejected",
  "payment.ready_unpaid",
];

/**
 * Dynamic Template Variable Catalog (Section 16)
 */
export const TEMPLATE_VARIABLE_CATALOG: TemplateVariableDefinition[] = [
  {
    variableKey: "{رقم_الطلب}",
    tokenName: "رقم_الطلب",
    labelAr: "رقم الطلب",
    descriptionAr: "الرمز المرجعي المعتمد للطلب التجاري في مصنع سنديان.",
    dataType: "code",
    exampleValue: "ORD-2026-0042",
    supportedEvents: ALL_ORDER_EVENTS,
    requiredForEvents: [
      "order.submitted",
      "order.correction_requested",
      "order.approved",
      "order.rejected",
      "order.ready",
      "order.delivered",
      "revision.updated",
      "payment.ready_unpaid",
    ],
    category: "core",
  },
  {
    variableKey: "{اسم_العميل}",
    tokenName: "اسم_العميل",
    labelAr: "اسم العميل",
    descriptionAr: "الاسم التجاري أو الشخصي للعميل المرتبط بالطلب.",
    dataType: "text",
    exampleValue: "مؤسسة الريان للمقاولات",
    supportedEvents: ALL_ORDER_EVENTS,
    requiredForEvents: [],
    category: "core",
  },
  {
    variableKey: "{اسم_الموزع}",
    tokenName: "اسم_الموزع",
    labelAr: "اسم الموزع",
    descriptionAr: "اسم الموزع المعتمد في حال كان الطلب مرتبطاً بمعرض أو موزع.",
    dataType: "text",
    exampleValue: "معرض الأبواب الحديثة — جدة",
    supportedEvents: ALL_ORDER_EVENTS,
    requiredForEvents: [],
    category: "core",
  },
  {
    variableKey: "{اسم_المصنع}",
    tokenName: "اسم_المصنع",
    labelAr: "اسم المصنع",
    descriptionAr: "الاسم الرسمي لمصنع سنديان لأبواب WPC.",
    dataType: "text",
    exampleValue: SINDEAN_FACTORY_DISPLAY_NAME_AR,
    supportedEvents: ALL_ORDER_EVENTS,
    requiredForEvents: [],
    category: "core",
  },
  {
    variableKey: "{حالة_الطلب}",
    tokenName: "حالة_الطلب",
    labelAr: "حالة الطلب",
    descriptionAr: "الحالة التجارية أو التصنيعية الفعلية الحالية للطلب.",
    dataType: "text",
    exampleValue: "قيد الإنتاج",
    supportedEvents: ALL_ORDER_EVENTS,
    requiredForEvents: [],
    category: "core",
  },
  {
    variableKey: "{عدد_الأبواب}",
    tokenName: "عدد_الأبواب",
    labelAr: "عدد الأبواب",
    descriptionAr: "إجمالي عدد وحدات الأبواب المعتمدة في الطلب.",
    dataType: "number",
    exampleValue: "12",
    supportedEvents: ALL_ORDER_EVENTS,
    requiredForEvents: [],
    category: "core",
  },
  {
    variableKey: "{عدد_الجاهز}",
    tokenName: "عدد_الجاهز",
    labelAr: "عدد الأبواب الجاهزة",
    descriptionAr: "عدد الأبواب التي اجتازت فحص الجودة النهائي بالفعل (ولم تُسلّم بعد).",
    dataType: "number",
    exampleValue: "7",
    supportedEvents: [
      "order.approved",
      "order.ready",
      "order.delivered",
      "revision.updated",
      "payment.ready_unpaid",
    ],
    requiredForEvents: [],
    category: "core",
  },
  {
    variableKey: "{رابط_التتبع}",
    tokenName: "رابط_التتبع",
    labelAr: "رابط التتبع",
    descriptionAr:
      "رابط تتبع الطلب وفق سياسة الوصول المعتمدة (في العرض المحلي يُعامل كرابط محاكاة أو غير مفعل ولا يُخترع رابط عام).",
    dataType: "link",
    exampleValue: DEMO_TRACKING_LINK_UNAVAILABLE_AR,
    supportedEvents: [
      "order.submitted",
      "order.approved",
      "order.ready",
      "order.delivered",
      "revision.updated",
      "payment.ready_unpaid",
    ],
    requiredForEvents: [],
    category: "core",
  },
  {
    variableKey: "{سبب_التصحيح}",
    tokenName: "سبب_التصحيح",
    labelAr: "سبب التصحيح",
    descriptionAr: "وصف النواقص أو البيانات المطلوب تعديلها قبل الاعتماد (مسموح لحدث التصحيح فقط).",
    dataType: "text",
    exampleValue: "تأكيد سماكة الجدار 180 مم وتحديد اتجاه فتح باب المدخل",
    supportedEvents: ["order.correction_requested"],
    requiredForEvents: ["order.correction_requested"],
    category: "correction_revision",
  },
  {
    variableKey: "{سبب_الرفض}",
    tokenName: "سبب_الرفض",
    labelAr: "سبب الرفض (صياغة خارجية)",
    descriptionAr:
      "ملخص خارجي مناسب لسبب رفض الطلب التجاري (يُحظر تسريب الملاحظات الإدارية الحساسة دون سياسة).",
    dataType: "text",
    exampleValue: "عدم استكمال المتطلبات الفنية والمقاسات المعتمدة للطلب",
    supportedEvents: ["order.rejected", "revision.rejected"],
    requiredForEvents: [],
    sensitiveForExternal: true,
    category: "correction_revision",
  },
  {
    variableKey: "{رقم_المراجعة}",
    tokenName: "رقم_المراجعة",
    labelAr: "رقم المراجعة",
    descriptionAr: "رمز مراجعة المواصفات الهندسية (مثل R01 أو R02 أو R03).",
    dataType: "code",
    exampleValue: "R02",
    supportedEvents: [
      "revision.updated",
      "revision.submitted",
      "revision.awaiting_approval",
      "revision.approved",
      "revision.rejected",
    ],
    requiredForEvents: ["revision.updated"],
    category: "correction_revision",
  },
  {
    variableKey: "{حالة_المراجعة}",
    tokenName: "حالة_المراجعة",
    labelAr: "حالة المراجعة",
    descriptionAr: "الحالة الدقيقة للمراجعة (مسودة / بانتظار الموافقة / معتمدة / مرفوضة).",
    dataType: "text",
    exampleValue: "معتمدة",
    supportedEvents: [
      "revision.updated",
      "revision.submitted",
      "revision.awaiting_approval",
      "revision.approved",
      "revision.rejected",
    ],
    requiredForEvents: ["revision.updated"],
    category: "correction_revision",
  },
  {
    variableKey: "{ملخص_التعديل}",
    tokenName: "ملخص_التعديل",
    labelAr: "ملخص التعديل",
    descriptionAr: "ملخص التعديل المعتمد على المواصفات (دون كشف فروقات المخزون الداخلية للعميل).",
    dataType: "text",
    exampleValue: "ترقية أقفال 4 أبواب إلى أقفال خدمة شاقة مع فرق سعري معتمد",
    supportedEvents: [
      "revision.updated",
      "revision.submitted",
      "revision.awaiting_approval",
      "revision.approved",
      "revision.rejected",
    ],
    requiredForEvents: [],
    category: "correction_revision",
  },
  {
    variableKey: "{المبلغ_المتبقي}",
    tokenName: "المبلغ_المتبقي",
    labelAr: "المبلغ المتبقي غير المسدد",
    descriptionAr:
      "الرصيد غير المسدد المؤكد بالريال السعودي (لا يشمل الدفعات المعلقة غير المؤكدة).",
    dataType: "currency",
    exampleValue: "3,000.00 ر.س",
    supportedEvents: ["order.approved", "order.ready", "payment.ready_unpaid", "revision.updated"],
    requiredForEvents: ["payment.ready_unpaid"],
    category: "finance_delivery",
  },
  {
    variableKey: "{تاريخ_الجاهزية}",
    tokenName: "تاريخ_الجاهزية",
    labelAr: "تاريخ الجاهزية",
    descriptionAr: "تاريخ اكتمال تصنيع واجتياز جودة جميع أبواب الطلب.",
    dataType: "date",
    exampleValue: "2026-11-22",
    supportedEvents: ["order.ready", "order.delivered", "payment.ready_unpaid"],
    requiredForEvents: [],
    category: "finance_delivery",
  },
  {
    variableKey: "{تاريخ_التسليم}",
    tokenName: "تاريخ_التسليم",
    labelAr: "تاريخ التسليم الفعلي",
    descriptionAr: "تاريخ توثيق التسليم الميداني الفعلي للطلب (متاح لحدث التسليم فقط).",
    dataType: "date",
    exampleValue: "2026-11-24",
    supportedEvents: ["order.delivered"],
    requiredForEvents: ["order.delivered"],
    category: "finance_delivery",
  },
];

export const TEMPLATE_VARIABLE_MAP: Record<string, TemplateVariableDefinition> =
  Object.fromEntries(
    TEMPLATE_VARIABLE_CATALOG.map((v) => [v.variableKey, v])
  );

/**
 * Available Persona Switcher (Aligned directly with Screen 18 `IamUser` IDs & Commercial Accounts)
 * Includes two distinct Distributors (`BP-DIST-MODERN` vs `BP-DIST-NAJD`) to prove Scenario 24 isolation!
 */
export const COMMS_ACTING_PERSONAS: ActingPersonaOption[] = [
  {
    userId: "USR-FM-001",
    roleId: "factory_manager",
    fullName: "م. عبدالكريم السديري",
    roleNameAr: "مدير المصنع",
    scopeBadgeAr: "صلاحية كاملة: إشعارات + استوديو القوالب + سجل الإرسال",
  },
  {
    userId: "USR-PM-001",
    roleId: "production_manager",
    fullName: "م. راشد القحطاني",
    roleNameAr: "مدير الإنتاج",
    scopeBadgeAr: "إشعارات الإنتاج والجودة والمخزون + اطلاع سجل تشغيلي",
  },
  {
    userId: "USR-CO-001",
    roleId: "coordinator",
    fullName: "أ. ريم الشهري",
    roleNameAr: "منسق الطلبات",
    scopeBadgeAr: "إشعارات مراجعة الطلبات والتصحيحات + اطلاع سجل الإرسال",
  },
  {
    userId: "USR-SR-001",
    roleId: "sales_rep",
    fullName: "خالد العتيبي",
    roleNameAr: "مندوب المبيعات",
    scopeBadgeAr: "إشعارات طلبات المندوب فقط (بدون تحرير القوالب العامة)",
    salesScopeId: "SALES-KHALID",
  },
  {
    userId: "USR-FO-001",
    roleId: "finance_officer",
    fullName: "أ. سارة العجلان",
    roleNameAr: "مسؤول المالية",
    scopeBadgeAr: "إشعارات الدفعات المعلقة والطلبات الجاهزة غير المسددة",
  },
  {
    userId: "USR-QI-001",
    roleId: "quality_inspector",
    fullName: "م. نورة الدوسري",
    roleNameAr: "مسؤول الجودة",
    scopeBadgeAr: "إشعارات فحص الجودة النهائي وإعادة العمل فقط",
  },
  {
    userId: "USR-WO-001",
    roleId: "warehouse_officer",
    fullName: "أ. فهد المطيري",
    roleNameAr: "مسؤول المستودع",
    scopeBadgeAr: "إشعارات أوامر الصرف ونقص المواد فقط",
  },
  {
    userId: "USR-SW-002",
    roleId: "station_worker",
    fullName: "أحمد الحربي",
    roleNameAr: "عامل محطة (القص)",
    scopeBadgeAr: "إشعارات محطة القص المسندة للعامل فقط",
    stationScopeCode: "CUTTING",
  },
  {
    userId: "USR-DIST-001",
    roleId: "distributor",
    fullName: "أ. وليد باوزير",
    roleNameAr: "موزع — معرض الأبواب الحديثة (جدة)",
    scopeBadgeAr: "نطاق الموزع BP-DIST-MODERN فقط",
    linkedDistributorId: "BP-DIST-MODERN",
  },
  {
    userId: "USR-DIST-NAJD",
    roleId: "distributor",
    fullName: "أ. فهد النجدي",
    roleNameAr: "موزع — معرض نجد للديكور (الرياض)",
    scopeBadgeAr: "نطاق الموزع BP-DIST-NAJD فقط (معزول عن الموزعين الآخرين)",
    linkedDistributorId: "BP-DIST-NAJD",
  },
  {
    userId: "USR-CUST-001",
    roleId: "customer",
    fullName: "م. بندر الريان",
    roleNameAr: "عميل — مؤسسة الريان للمقاولات",
    scopeBadgeAr: "نطاق العميل BP-CUST-RAYYAN فقط (بدون بيانات داخلية)",
    linkedCustomerId: "BP-CUST-RAYYAN",
  },
];

export function resolveActingPersona(
  role?: string | null,
  userId?: string | null
): ActingPersonaOption {
  if (userId) {
    const byId = COMMS_ACTING_PERSONAS.find(
      (p) => p.userId.toLowerCase() === userId.trim().toLowerCase()
    );
    if (byId) return byId;
  }
  if (role) {
    const normalized = role.trim().toLowerCase();
    const byRole = COMMS_ACTING_PERSONAS.find((p) => p.roleId === normalized);
    if (byRole) return byRole;
  }
  return COMMS_ACTING_PERSONAS[0]!;
}

/**
 * Server-side RBAC Permissions per Role (Sections 11 & 39)
 */
export function getCommsPermissionsForRole(
  role: IamRoleKey
): CommsWorkspacePermissions {
  switch (role) {
    case "factory_manager":
      return {
        canViewOwnNotifications: true,
        canManageTemplates: true,
        canEditPolicies: true,
        canSimulateSend: true,
        canViewDeliveryLog: true,
        canViewAllDeliveryAttempts: true,
        canViewAuditLog: true,
        canExportImport: true,
        canUseDemoTools: true,
        scopeNoticeAr:
          "صلاحية مدير المصنع: إشعاراتك الإدارية + إدارة وتحرير وتفعيل قوالب واتساب + سياسات الأحداث + كامل سجل الإرسال والتدقيق (ضمن الوضع التجريبي فقط).",
      };
    case "coordinator":
      return {
        canViewOwnNotifications: true,
        canManageTemplates: false,
        canEditPolicies: false,
        canSimulateSend: false,
        canViewDeliveryLog: true,
        canViewAllDeliveryAttempts: true,
        canViewAuditLog: false,
        canExportImport: true,
        canUseDemoTools: false,
        scopeNoticeAr:
          "صلاحية منسق الطلبات: متابعة إشعارات المراجعة والتصحيح والاطلاع للقراءة فقط على سجل محاولات الإرسال دون تعديل القوالب العامة.",
      };
    case "finance_officer":
      return {
        canViewOwnNotifications: true,
        canManageTemplates: false,
        canEditPolicies: false,
        canSimulateSend: false,
        canViewDeliveryLog: true,
        canViewAllDeliveryAttempts: true,
        canViewAuditLog: false,
        canExportImport: true,
        canUseDemoTools: false,
        scopeNoticeAr:
          "صلاحية مسؤول المالية: إشعارات الدفعات المعلقة والطلبات الجاهزة غير المسددة + الاطلاع للقراءة على سجل الرسائل المرتبطة.",
      };
    case "production_manager":
      return {
        canViewOwnNotifications: true,
        canManageTemplates: false,
        canEditPolicies: false,
        canSimulateSend: false,
        canViewDeliveryLog: true,
        canViewAllDeliveryAttempts: false,
        canViewAuditLog: false,
        canExportImport: false,
        canUseDemoTools: false,
        scopeNoticeAr:
          "صلاحية مدير الإنتاج: إشعارات التأخر والتوقفات وإعادة العمل ونقص المواد + سجل الرسائل التشغيلية فقط (دون تحرير قوالب واتساب).",
      };
    case "sales_rep":
      return {
        canViewOwnNotifications: true,
        canManageTemplates: false,
        canEditPolicies: false,
        canSimulateSend: false,
        canViewDeliveryLog: false,
        canViewAllDeliveryAttempts: false,
        canViewAuditLog: false,
        canExportImport: false,
        canUseDemoTools: false,
        scopeNoticeAr:
          "نطاق مندوب المبيعات: تظهر إشعارات طلباتك وتحصيلاتك المعلقة فقط — أدوات إدارة وتعديل قوالب واتساب العامة محجوبة خادمياً.",
      };
    case "station_worker":
      return {
        canViewOwnNotifications: true,
        canManageTemplates: false,
        canEditPolicies: false,
        canSimulateSend: false,
        canViewDeliveryLog: false,
        canViewAllDeliveryAttempts: false,
        canViewAuditLog: false,
        canExportImport: false,
        canUseDemoTools: false,
        scopeNoticeAr:
          "نطاق عامل المحطة: تظهر إشعارات محطة عملك المسندة فقط (القص) ولا تظهر بيانات العملاء أو قوالب واتساب.",
      };
    case "quality_inspector":
    case "warehouse_officer":
      return {
        canViewOwnNotifications: true,
        canManageTemplates: false,
        canEditPolicies: false,
        canSimulateSend: false,
        canViewDeliveryLog: false,
        canViewAllDeliveryAttempts: false,
        canViewAuditLog: false,
        canExportImport: false,
        canUseDemoTools: false,
        scopeNoticeAr:
          "نطاق تشغيلي داخلي: تظهر إشعارات تخصصك الوظيفي فقط — إدارة القوالب وسجل الإرسال التجاري مخصصة للمخولين.",
      };
    case "distributor":
      return {
        canViewOwnNotifications: true,
        canManageTemplates: false,
        canEditPolicies: false,
        canSimulateSend: false,
        canViewDeliveryLog: false,
        canViewAllDeliveryAttempts: false,
        canViewAuditLog: false,
        canExportImport: false,
        canUseDemoTools: false,
        scopeNoticeAr:
          "نطاق الموزع المعتمد: تظهر إشعارات حسابك التجاري المرتبط فقط — محجوب خادمياً عن إشعارات الموزعين الآخرين وعن قوالب وسجلات المصنع الداخلية.",
      };
    case "customer":
      return {
        canViewOwnNotifications: true,
        canManageTemplates: false,
        canEditPolicies: false,
        canSimulateSend: false,
        canViewDeliveryLog: false,
        canViewAllDeliveryAttempts: false,
        canViewAuditLog: false,
        canExportImport: false,
        canUseDemoTools: false,
        scopeNoticeAr:
          "نطاق العميل: تظهر التحديثات المعتمدة لطلبات حسابك فقط دون أي ملاحظات داخلية أو بيانات تشغيلية للورشة.",
      };
  }
}

/**
 * Known Live SINDEAN Routes for Notification Direct Action Handling (Section 10)
 */
export const LIVE_SINDEAN_ROUTE_PREFIXES = [
  "/dashboard",
  "/configurator",
  "/order-review",
  "/orders",
  "/approval",
  "/revisions",
  "/documents",
  "/work-orders",
  "/production-board",
  "/station",
  "/quality",
  "/delays",
  "/inventory",
  "/payments",
  "/delivery",
  "/catalog-studio",
  "/rules",
  "/users",
  "/notifications",
  "/track",
] as const;
