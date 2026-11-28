import type {
  AuditEntityType,
  AuditEventCategory,
  AuditEventStatus,
  AuditOperationGroup,
  AuditPeriodPreset,
  AuditRoleKey,
  AuditRolePermissions,
  AuditValueType,
} from "./types";

// ============================================================================
// MANDATORY LITERAL LABELS & POLICIES (Sections 5, 14, 18, 42, 44)
// ============================================================================

export const AUDIT_IMMUTABILITY_BADGE_AR =
  "السجل غير قابل للتعديل أو الحذف" as const;

export const AUDIT_REDACTED_VALUE_AR = "قيمة محجوبة لأسباب أمنية" as const;

export const AUDIT_CONFLICT_MESSAGE_AR =
  "تعارض: يوجد حدث بالمعرف نفسه وبيانات مختلفة. لم يتم تعديل الحدث الأصلي." as const;

export const AUDIT_PARTIAL_SNAPSHOT_NOTICE_AR =
  "يعرض السجل الحقول المتغيرة المحفوظة لهذا الحدث، ولا تتوفر لقطة كاملة للكيان." as const;

export const AUDIT_EMPTY_STATE_MESSAGES = {
  NO_EVENTS: "لا توجد عمليات مسجلة في بيانات العرض الحالية.",
  NO_FILTER_MATCHES: "لم نعثر على أحداث تطابق خيارات البحث.",
  NO_DIFF_DATA: "لا يحتوي هذا الحدث على قيم قبل وبعد قابلة للعرض.",
  REDACTED_DETAILS: "بعض تفاصيل هذا الحدث محجوبة وفق سياسة الصلاحيات.",
  ENTITY_UNAVAILABLE: "لا يمكن فتح تفاصيل الكيان المرتبط حالياً.",
} as const;

export const AUDIT_APPEND_ONLY_SERVER_ERROR_AR =
  "سجل التدقيق للإلحاق فقط ولا يُسمح بتعديل أو حذف الأحداث التاريخية." as const;

// ============================================================================
// EVENT TAXONOMY & CATEGORIES (Section 10)
// ============================================================================

export const AUDIT_CATEGORY_META: Record<
  AuditEventCategory,
  {
    key: AuditEventCategory;
    labelAr: string;
    shortAr: string;
    badgeClass: string;
    accentHex: string;
  }
> = {
  ORDERS: {
    key: "ORDERS",
    labelAr: "الطلبات",
    shortAr: "طلبات",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
    accentHex: "#B87A3D",
  },
  REVISIONS: {
    key: "REVISIONS",
    labelAr: "المراجعات (ECM)",
    shortAr: "مراجعات",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200",
    accentHex: "#C2410C",
  },
  PRODUCTION: {
    key: "PRODUCTION",
    labelAr: "الإنتاج والمحطات",
    shortAr: "إنتاج",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
    accentHex: "#0369A1",
  },
  QUALITY: {
    key: "QUALITY",
    labelAr: "الجودة وإعادة العمل",
    shortAr: "جودة",
    badgeClass: "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200",
    accentHex: "#6D28D9",
  },
  INVENTORY: {
    key: "INVENTORY",
    labelAr: "المخزون والمواد",
    shortAr: "مخزون",
    badgeClass: "border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200",
    accentHex: "#0F766E",
  },
  FINANCE: {
    key: "FINANCE",
    labelAr: "المالية والمدفوعات",
    shortAr: "مالية",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
    accentHex: "#0E6B4E",
  },
  CATALOG_RULES: {
    key: "CATALOG_RULES",
    labelAr: "الكتالوج والقواعد",
    shortAr: "كتالوج وقواعد",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200",
    accentHex: "#4338CA",
  },
  USERS_SECURITY: {
    key: "USERS_SECURITY",
    labelAr: "المستخدمون والأمن",
    shortAr: "مستخدمون وأمن",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200",
    accentHex: "#BE123C",
  },
  COMMUNICATIONS: {
    key: "COMMUNICATIONS",
    labelAr: "الاتصالات والإشعارات",
    shortAr: "اتصالات",
    badgeClass: "border-cyan-300 bg-cyan-50 text-cyan-900 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200",
    accentHex: "#0E7490",
  },
  DELIVERY: {
    key: "DELIVERY",
    labelAr: "التسليم والمستندات",
    shortAr: "تسليم",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200",
    accentHex: "#5C534B",
  },
};

export const AUDIT_OPERATION_GROUP_META: Record<
  AuditOperationGroup,
  { key: AuditOperationGroup; labelAr: string }
> = {
  APPROVE: { key: "APPROVE", labelAr: "اعتماد" },
  REJECT: { key: "REJECT", labelAr: "رفض" },
  UPDATE: { key: "UPDATE", labelAr: "تعديل" },
  CREATE: { key: "CREATE", labelAr: "إنشاء" },
  DISABLE: { key: "DISABLE", labelAr: "تعطيل" },
  ISSUE_STOCK: { key: "ISSUE_STOCK", labelAr: "صرف وحركة مخزون" },
  COLLECT: { key: "COLLECT", labelAr: "تحصيل ومدفوعات" },
  OPERATE: { key: "OPERATE", labelAr: "تشغيل ومسح" },
  INSPECT: { key: "INSPECT", labelAr: "فحص جودة" },
  PUBLISH: { key: "PUBLISH", labelAr: "نشر إصدار" },
  SECURITY: { key: "SECURITY", labelAr: "أمن وصلاحيات" },
};

export const AUDIT_EVENT_TYPE_LABELS: Record<string, string> = {
  // Orders
  "order.created": "إنشاء طلب",
  "order.submitted": "إرسال طلب للمراجعة",
  "order.correction_requested": "طلب تصحيح بيانات",
  "order.draft_updated": "تعديل بيانات مسودة",
  "order.approved": "اعتماد طلب",
  "order.spec_frozen": "تثبيت لقطة المواصفات",
  "order.approval_rejected": "رفض اعتماد طلب",
  "order.cancelled": "إلغاء طلب",
  // Revisions
  "revision.created": "إنشاء مراجعة",
  "revision.submitted": "إرسال مراجعة",
  "revision.approval_requested": "طلب موافقة مراجعة",
  "revision.approved": "اعتماد مراجعة",
  "revision.rejected": "رفض مراجعة",
  // Production
  "production.work_order_created": "إنشاء أمر تشغيل",
  "production.door_scanned": "تسجيل مسح باب",
  "production.scan_rejected": "رفض مسح باب (محطة غير مطابقة)",
  "production.operation_started": "بدء عملية تشغيل",
  "production.operation_paused": "إيقاف مؤقت لعملية",
  "production.operation_resumed": "استئناف عملية تشغيل",
  "production.issue_logged": "تسجيل مشكلة تشغيلية",
  "production.operation_completed": "إكمال عملية محطة",
  "production.location_transferred": "انتقال موثق بين المواقع",
  // Quality
  "quality.inspection_started": "بدء فحص جودة",
  "quality.inspection_passed": "قبول فحص جودة",
  "quality.inspection_failed": "رفض فحص جودة",
  "quality.defect_recorded": "تسجيل عيب جودة",
  "quality.rework_plan_approved": "اعتماد خطة إعادة عمل",
  "quality.passed_after_rework": "اجتياز فحص بعد إعادة العمل",
  // Inventory
  "inventory.materials_reserved": "حجز مواد للطلب",
  "inventory.reservation_cancelled": "إلغاء حجز مواد",
  "inventory.materials_issued": "صرف فعلي للمواد",
  "inventory.materials_returned": "إرجاع مواد للمستودع",
  "inventory.supply_received": "توريد مواد للمخزون",
  "inventory.stocktake_adjusted": "تسوية جرد مخزون",
  // Finance
  "payment.recorded": "تسجيل دفعة معلقة",
  "payment.confirmed": "تأكيد استلام دفعة",
  "payment.confirm_failed": "فشل تقني في تأكيد دفعة",
  "payment.rejected": "رفض دفعة",
  "payment.reversal_recorded": "تسجيل تصحيح / عكس مالي موثق",
  // Catalog & Rules
  "catalog.price_updated": "تعديل سعر موديل",
  "catalog.draft_updated": "تعديل مسودة كتالوج",
  "catalog.bom_updated": "تعديل قاعدة BOM",
  "catalog.routing_updated": "تعديل مسار محطات",
  "catalog.version_published": "نشر إصدار كتالوج",
  "rules.compatibility_draft_updated": "تعديل توافق (مسودة)",
  "rules.condition_draft_updated": "تعديل شروط قاعدة (مسودة)",
  "rules.tests_executed": "تشغيل اختبارات قواعد",
  "rules.version_published": "نشر إصدار قواعد",
  "station.duration_updated": "تعديل مدة محطة",
  // Users & Security
  "user.created": "إنشاء حساب مستخدم",
  "user.role_changed": "تغيير دور مستخدم",
  "user.station_changed": "تغيير ارتباط محطة عامل",
  "user.distributor_linked": "ربط حساب موزع",
  "user.password_reset_initiated": "إعادة تعيين كلمة مرور",
  "user.disabled": "تعطيل حساب مستخدم",
  "user.reactivated": "إعادة تفعيل حساب",
  "user.sessions_revoked": "إبطال جلسات مستخدم",
  "security.unauthorized_attempt": "محاولة وصول أو تنفيذ غير مخولة",
  // Communications
  "comms.template_updated": "تعديل قالب رسالة",
  "comms.template_activated": "تفعيل إصدار قالب",
  "comms.internal_notification_created": "إنشاء إشعار داخلي",
  "comms.whatsapp_simulated": "محاكاة إرسال واتساب تجريبية",
  "comms.delivery_failed": "فشل محاولة إرسال",
  "comms.external_delivery_imported": "إرسال خارجي تاريخي مستورد",
  // Delivery
  "document.issued": "إصدار مستند تشغيلي",
  "delivery.permit_printed": "طباعة إذن تسليم",
  "delivery.permit_issued": "إصدار إذن تسليم",
  "delivery.permit_rejected": "رفض إصدار إذن تسليم",
  "delivery.handover_documented": "توثيق تسليم فعلي للطلب",
};

// ============================================================================
// STATUS & ENTITY META (Non-color-only visual cues — Section 11, 47)
// ============================================================================

export const AUDIT_STATUS_META: Record<
  AuditEventStatus,
  {
    key: AuditEventStatus;
    labelAr: string;
    shortAr: string;
    symbol: string;
    badgeClass: string;
  }
> = {
  SUCCESS: {
    key: "SUCCESS",
    labelAr: "نجحت",
    shortAr: "ناجح",
    symbol: "✓",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200",
  },
  REJECTED: {
    key: "REJECTED",
    labelAr: "رُفضت (صلاحية / تحقق)",
    shortAr: "مرفوض",
    symbol: "✕",
    badgeClass:
      "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
  },
  FAILED: {
    key: "FAILED",
    labelAr: "فشلت تقنياً",
    shortAr: "فشل",
    symbol: "!",
    badgeClass:
      "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200",
  },
  SIMULATION: {
    key: "SIMULATION",
    labelAr: "محاكاة تجريبية",
    shortAr: "تجريبي",
    symbol: "◎",
    badgeClass:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
  },
};

export const AUDIT_ENTITY_TYPE_META: Record<
  AuditEntityType,
  { key: AuditEntityType; labelAr: string; pluralAr: string }
> = {
  ORDER: { key: "ORDER", labelAr: "طلب", pluralAr: "الطلبات" },
  DOOR: { key: "DOOR", labelAr: "باب", pluralAr: "الأبواب" },
  MATERIAL: { key: "MATERIAL", labelAr: "مادة", pluralAr: "المواد" },
  PAYMENT: { key: "PAYMENT", labelAr: "دفعة", pluralAr: "الدفعات" },
  RULE: { key: "RULE", labelAr: "قاعدة", pluralAr: "القواعد" },
  MODEL: { key: "MODEL", labelAr: "موديل", pluralAr: "الموديلات" },
  STATION: { key: "STATION", labelAr: "محطة", pluralAr: "المحطات" },
  USER: { key: "USER", labelAr: "مستخدم", pluralAr: "المستخدمون" },
  TEMPLATE: { key: "TEMPLATE", labelAr: "قالب", pluralAr: "القوالب" },
  DOCUMENT: { key: "DOCUMENT", labelAr: "مستند", pluralAr: "المستندات" },
};

export const AUDIT_PERIOD_PRESETS: Array<{
  key: AuditPeriodPreset;
  labelAr: string;
}> = [
  { key: "today", labelAr: "اليوم" },
  { key: "last_7d", labelAr: "آخر 7 أيام" },
  { key: "last_30d", labelAr: "آخر 30 يوماً" },
  { key: "this_month", labelAr: "هذا الشهر" },
  { key: "all", labelAr: "كل السجل" },
  { key: "custom", labelAr: "فترة مخصصة" },
];

export const AUDIT_SOURCE_MODULE_LABELS: Record<string, string> = {
  "04-order-review": "مراجعة الطلب (04)",
  "05-orders": "قائمة الطلبات (05)",
  "06-order-detail": "تفاصيل الطلب (06)",
  "07-approval": "المراجعة والاعتماد (07)",
  "08-revision": "مراجعات المواصفات (08)",
  "09-documents": "المستندات والطباعة (09)",
  "10-production-board": "لوحة الإنتاج (10)",
  "11-station": "شاشة المحطة (11)",
  "12-quality": "الجودة وإعادة العمل (12)",
  "13-delays": "المتأخرات والراكد (13)",
  "14-inventory": "المخزون والمواد (14)",
  "15-payments": "المدفوعات والتحصيلات (15)",
  "16-delivery": "إذن التسليم والشحن (16)",
  "16-catalog": "استوديو الكتالوج (16)",
  "17-rules": "محرر القواعد والمحطات (17)",
  "18-users": "المستخدمون والأدوار (18)",
  "19-notifications": "الإشعارات وواتساب (19)",
  "20-portal": "بوابة الموزع والعميل (20)",
  "24-work-orders": "أوامر التشغيل (24)",
  LOCAL_SIMULATION: "محاكاة محلية",
  IMPORTED_JSON: "استيراد JSON تجريبي",
  HISTORICAL_EXTERNAL: "إرسال خارجي تاريخي مستورد",
};

// ============================================================================
// FIELD LABEL & UNIT REGISTRY (Sections 13, 17, 34, 49)
// ============================================================================

export interface AuditFieldSpec {
  labelAr: string;
  valueType: AuditValueType;
  unit?: string;
}

export const AUDIT_FIELD_LABEL_REGISTRY: Record<string, AuditFieldSpec> = {
  basePriceSar: { labelAr: "السعر الأساسي", valueType: "currency_sar", unit: "ر.س" },
  amountSar: { labelAr: "قيمة الدفعة", valueType: "currency_sar", unit: "ر.س" },
  grandTotalSar: { labelAr: "إجمالي الطلب شامل الضريبة", valueType: "currency_sar", unit: "ر.س" },
  confirmedPaidSar: { labelAr: "إجمالي المدفوعات المؤكدة", valueType: "currency_sar", unit: "ر.س" },
  unpaidBalanceSar: { labelAr: "الرصيد غير المسدد", valueType: "currency_sar", unit: "ر.س" },
  referenceMinutes: { labelAr: "المدة المرجعية", valueType: "duration_min", unit: "دقيقة" },
  staleThresholdHours: { labelAr: "حد الركود التشغيلي", valueType: "number", unit: "ساعة" },
  widthMm: { labelAr: "العرض", valueType: "dimension_mm", unit: "مم" },
  heightMm: { labelAr: "الارتفاع", valueType: "dimension_mm", unit: "مم" },
  thicknessMm: { labelAr: "السماكة", valueType: "dimension_mm", unit: "مم" },
  dimensions: { labelAr: "أبعاد الباب", valueType: "dimensions_group" },
  status: { labelAr: "الحالة", valueType: "status" },
  accountStatus: { labelAr: "حالة الحساب", valueType: "status" },
  paymentStatus: { labelAr: "حالة الدفعة", valueType: "status" },
  revisionStatus: { labelAr: "حالة المراجعة", valueType: "status" },
  orderStatus: { labelAr: "حالة الطلب", valueType: "status" },
  publishState: { labelAr: "حالة النشر", valueType: "status" },
  deliveryStatus: { labelAr: "حالة التسليم", valueType: "status" },
  role: { labelAr: "الدور الوظيفي", valueType: "string" },
  assignedStation: { labelAr: "المحطة المرتبطة", valueType: "string" },
  responsibleStation: { labelAr: "المحطة المسؤولة عن العيب", valueType: "string" },
  reworkStartStation: { labelAr: "محطة بدء إعادة العمل", valueType: "string" },
  currentLocation: { labelAr: "الموقع التشغيلي", valueType: "string" },
  compatibilityStatus: { labelAr: "حالة التوافق", valueType: "string" },
  compatibilityScope: { labelAr: "نطاق التعديل", valueType: "string" },
  specVersion: { labelAr: "إصدار المواصفات المعتمد", valueType: "string" },
  catalogVersion: { labelAr: "إصدار الكتالوج", valueType: "string" },
  rulesVersion: { labelAr: "إصدار القواعد", valueType: "string" },
  templateVersion: { labelAr: "إصدار القالب", valueType: "string" },
  templateBodyAr: { labelAr: "نص قالب الرسالة", valueType: "string" },
  finishNameAr: { labelAr: "لون / قشرة التشطيب", valueType: "string" },
  modelCode: { labelAr: "موديل الباب", valueType: "string" },
  severityLevel: { labelAr: "مستوى القاعدة", valueType: "string" },
  customerMessageAr: { labelAr: "رسالة التنبيه للمستخدم", valueType: "string" },
  onHandQty: { labelAr: "الرصيد الفعلي في المستودع", valueType: "number" },
  reservedQty: { labelAr: "الكمية المحجوزة للطلبات", valueType: "number" },
  issuedQty: { labelAr: "الكمية المصروفة فعلياً", valueType: "number" },
  adjustmentReasonAr: { labelAr: "سبب التسوية", valueType: "string" },
  activeSessionsCount: { labelAr: "الجلسات النشطة (محاكاة محلية)", valueType: "number", unit: "جلسة" },
  stationRoute: { labelAr: "مسار المحطات الخمس", valueType: "station_route" },
  permissions: { labelAr: "صلاحيات الدور / المستخدم", valueType: "permissions_set" },
  bomMaterials: { labelAr: "قائمة المواد (BOM)", valueType: "bom_list" },
  ruleConditions: { labelAr: "شروط القاعدة", valueType: "rule_conditions" },
  ruleActions: { labelAr: "إجراءات القاعدة", valueType: "string" },
  linkedDistributor: { labelAr: "الموزع المرتبط", valueType: "string" },
  passwordCredential: { labelAr: "بيانات كلمة المرور", valueType: "string" },
  resetToken: { labelAr: "رمز إعادة التعيين", valueType: "string" },
  sessionToken: { labelAr: "رمز الجلسة", valueType: "string" },
};

// ============================================================================
// SENSITIVE FIELD PATTERNS (Section 18 — Mandatory Security Policy)
// ============================================================================

export const SENSITIVE_FIELD_EXACT_KEYS = new Set<string>([
  "password",
  "newpassword",
  "oldpassword",
  "temppassword",
  "temporarypassword",
  "passwordhash",
  "passwordcredential",
  "resettoken",
  "sessiontoken",
  "accesstoken",
  "refreshtoken",
  "apikey",
  "apisecret",
  "secret",
  "clientsecret",
  "servicesecret",
  "trackingtoken",
  "publictrackingtoken",
  "rawtoken",
  "token",
  "privatekey",
  "cardnumber",
  "cvv",
  "ibanfull",
  "authorization",
  "bearer",
]);

export const SENSITIVE_FIELD_SUBSTRINGS = [
  "password",
  "passwd",
  "secret",
  "apikey",
  "api_key",
  "reset_token",
  "resettoken",
  "session_token",
  "sessiontoken",
  "access_token",
  "accesstoken",
  "refresh_token",
  "refreshtoken",
  "tracking_token",
  "trackingtoken",
  "private_key",
  "privatekey",
  "card_number",
  "cvv",
] as const;

export function isSensitiveFieldKey(fieldKey: string): boolean {
  const normalized = fieldKey.trim().toLowerCase();
  if (!normalized) return false;
  if (SENSITIVE_FIELD_EXACT_KEYS.has(normalized)) return true;
  // Check leaf segment in dot paths (e.g. "auth.resetToken")
  const leaf = normalized.split(".").pop() ?? normalized;
  if (SENSITIVE_FIELD_EXACT_KEYS.has(leaf)) return true;
  return SENSITIVE_FIELD_SUBSTRINGS.some((sub) => leaf.includes(sub));
}

// ============================================================================
// ROLE-BASED READ SCOPE & SERVER-SIDE RBAC MATRIX (Section 39)
// ============================================================================

export const AUDIT_ROLE_PERMISSIONS: Record<AuditRoleKey, AuditRolePermissions> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    actorId: "USR-MGR-ABDELKARIM",
    canAccessCenter: true,
    allowedCategories: [
      "ORDERS",
      "REVISIONS",
      "PRODUCTION",
      "QUALITY",
      "INVENTORY",
      "FINANCE",
      "CATALOG_RULES",
      "USERS_SECURITY",
      "COMMUNICATIONS",
      "DELIVERY",
    ],
    canViewFinancialDetails: true,
    canViewSecurityAdminDetails: true,
    canExportReadOnly: true,
    canImportJson: true,
    canUseDemoTools: true,
    scopeNoteAr:
      "صلاحية إشرافية شاملة على سجل التدقيق المركزي عبر كافة الأقسام مع حماية الحقول السرية وسياسة الإلحاق فقط.",
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorName: "م. راشد القحطاني",
    actorId: "USR-PRD-RASHED",
    canAccessCenter: true,
    allowedCategories: [
      "ORDERS",
      "REVISIONS",
      "PRODUCTION",
      "QUALITY",
      "INVENTORY",
      "CATALOG_RULES",
      "DELIVERY",
    ],
    canViewFinancialDetails: false,
    canViewSecurityAdminDetails: false,
    canExportReadOnly: true,
    canImportJson: false,
    canUseDemoTools: false,
    scopeNoteAr:
      "اطلاع مخصص على أحداث الإنتاج والمحطات والجودة وإعادة العمل والمراجعات والمواد؛ تُحجب التفاصيل المالية وأمن الحسابات.",
  },
  finance_officer: {
    key: "finance_officer",
    titleAr: "مسؤول المالية",
    actorName: "أ. سارة العجلان",
    actorId: "USR-FIN-SARA",
    canAccessCenter: true,
    allowedCategories: ["FINANCE", "ORDERS", "REVISIONS", "DELIVERY"],
    canViewFinancialDetails: true,
    canViewSecurityAdminDetails: false,
    canExportReadOnly: true,
    canImportJson: false,
    canUseDemoTools: false,
    scopeNoteAr:
      "اطلاع مخصص على أحداث التحصيلات وتأكيد ورفض الدفعات والعكس المالي وحجوزات التسليم المرتبطة بالرصيد.",
  },
  warehouse_manager: {
    key: "warehouse_manager",
    titleAr: "مسؤول المستودع",
    actorName: "أ. فهد المطيري",
    actorId: "USR-WH-FAHAD",
    canAccessCenter: true,
    allowedCategories: ["INVENTORY", "ORDERS", "DELIVERY"],
    canViewFinancialDetails: false,
    canViewSecurityAdminDetails: false,
    canExportReadOnly: false,
    canImportJson: false,
    canUseDemoTools: false,
    scopeNoteAr:
      "اطلاع مخصص على حركات المخزون والحجوزات والصرف الفعلي والتوريد وتسويات الجرد دون بيانات مالية أو أمنية.",
  },
  sales_rep: {
    key: "sales_rep",
    titleAr: "مندوب مبيعات",
    actorName: "خالد العتيبي",
    actorId: "USR-REP-KHALID",
    canAccessCenter: true,
    allowedCategories: ["ORDERS", "REVISIONS", "FINANCE", "COMMUNICATIONS"],
    canViewFinancialDetails: true,
    canViewSecurityAdminDetails: false,
    canExportReadOnly: false,
    canImportJson: false,
    canUseDemoTools: false,
    scopeNoteAr:
      "اطلاع محدود على الأحداث التجارية والدفعات المسجلة ضمن نطاقه؛ لا يشمل سجلات الأمن الداخلي أو القواعد.",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorName: "معرض الأبواب الحديثة — جدة",
    actorId: "USR-EXT-MODERN",
    canAccessCenter: false,
    allowedCategories: [],
    canViewFinancialDetails: false,
    canViewSecurityAdminDetails: false,
    canExportReadOnly: false,
    canImportJson: false,
    canUseDemoTools: false,
    scopeNoteAr:
      "المستخدم الخارجي غير مخول باستعراض سجل التدقيق الداخلي للمصنع. استخدم بوابة الموزع (/portal).",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorName: "مؤسسة الريان للمقاولات",
    actorId: "USR-EXT-RAYYAN",
    canAccessCenter: false,
    allowedCategories: [],
    canViewFinancialDetails: false,
    canViewSecurityAdminDetails: false,
    canExportReadOnly: false,
    canImportJson: false,
    canUseDemoTools: false,
    scopeNoteAr:
      "سجل التدقيق الداخلي مخصص لإدارة المصنع فقط؛ يمكن للعميل متابعة حالة طلبه عبر التتبع العام (/track).",
  },
};

export const FINANCIAL_DETAIL_FIELDS = new Set<string>([
  "amountSar",
  "grandTotalSar",
  "confirmedPaidSar",
  "unpaidBalanceSar",
  "basePriceSar",
  "receiptReference",
  "paymentMethod",
]);

// ============================================================================
// ENTITY DEEP-LINK RESOLVER (Section 38)
// ============================================================================

export interface ResolvedEntityLink {
  href: string | null;
  screenLabelAr: string;
  available: boolean;
  unavailableReasonAr?: string;
}

export function resolveAuditEntityLink(params: {
  entityType: AuditEntityType;
  entityId: string;
  relatedOrderId?: string | null;
  sourceModule?: string;
  role: AuditRoleKey;
}): ResolvedEntityLink {
  const { entityType, entityId, relatedOrderId, sourceModule, role } = params;
  const perms = AUDIT_ROLE_PERMISSIONS[role];
  if (!perms.canAccessCenter) {
    return {
      href: null,
      screenLabelAr: "غير متاح",
      available: false,
      unavailableReasonAr: AUDIT_EMPTY_STATE_MESSAGES.ENTITY_UNAVAILABLE,
    };
  }

  switch (entityType) {
    case "ORDER": {
      if (sourceModule === "08-revision") {
        return {
          href: `/revisions?orderId=${encodeURIComponent(entityId)}`,
          screenLabelAr: "شاشة المراجعات (08)",
          available: true,
        };
      }
      if (sourceModule === "07-approval") {
        return {
          href: `/approval?orderId=${encodeURIComponent(entityId)}`,
          screenLabelAr: "المراجعة والاعتماد (07)",
          available: true,
        };
      }
      return {
        href: `/orders/${encodeURIComponent(entityId)}`,
        screenLabelAr: "تفاصيل الطلب 360° (06)",
        available: true,
      };
    }
    case "DOOR": {
      if (sourceModule === "12-quality") {
        return {
          href: `/quality?doorId=${encodeURIComponent(entityId)}`,
          screenLabelAr: "فحص الجودة (12)",
          available: true,
        };
      }
      if (sourceModule === "11-station") {
        return {
          href: `/station?doorId=${encodeURIComponent(entityId)}`,
          screenLabelAr: "شاشة المحطة (11)",
          available: true,
        };
      }
      const orderParam = relatedOrderId
        ? `orderId=${encodeURIComponent(relatedOrderId)}&`
        : "";
      return {
        href: `/production-board?${orderParam}doorId=${encodeURIComponent(entityId)}`,
        screenLabelAr: "لوحة الإنتاج والمحطات (10)",
        available: true,
      };
    }
    case "MATERIAL": {
      return {
        href: `/inventory?material=${encodeURIComponent(entityId)}`,
        screenLabelAr: "المخزون والمواد (14)",
        available: true,
      };
    }
    case "PAYMENT": {
      if (!perms.canViewFinancialDetails) {
        return {
          href: null,
          screenLabelAr: "المدفوعات (15)",
          available: false,
          unavailableReasonAr: AUDIT_EMPTY_STATE_MESSAGES.REDACTED_DETAILS,
        };
      }
      const orderQ = relatedOrderId
        ? `?orderId=${encodeURIComponent(relatedOrderId)}`
        : "";
      return {
        href: `/payments${orderQ}`,
        screenLabelAr: "المدفوعات والتحصيلات (15)",
        available: true,
      };
    }
    case "MODEL": {
      return {
        href: `/catalog-studio?model=${encodeURIComponent(entityId)}`,
        screenLabelAr: "استوديو الكتالوج (16)",
        available: true,
      };
    }
    case "RULE": {
      return {
        href: `/rules?ruleId=${encodeURIComponent(entityId)}`,
        screenLabelAr: "محرر القواعد والمحطات (17)",
        available: true,
      };
    }
    case "STATION": {
      return {
        href: `/rules?tab=stations&station=${encodeURIComponent(entityId)}`,
        screenLabelAr: "إعدادات المحطات (17)",
        available: true,
      };
    }
    case "USER": {
      if (!perms.canViewSecurityAdminDetails) {
        return {
          href: null,
          screenLabelAr: "المستخدمون والأدوار (18)",
          available: false,
          unavailableReasonAr: AUDIT_EMPTY_STATE_MESSAGES.REDACTED_DETAILS,
        };
      }
      return {
        href: `/users?userId=${encodeURIComponent(entityId)}`,
        screenLabelAr: "المستخدمون والأدوار (18)",
        available: true,
      };
    }
    case "TEMPLATE": {
      return {
        href: `/notifications?template=${encodeURIComponent(entityId)}`,
        screenLabelAr: "الإشعارات وقوالب واتساب (19)",
        available: true,
      };
    }
    case "DOCUMENT": {
      if (sourceModule === "16-delivery") {
        const orderQ = relatedOrderId
          ? `?orderId=${encodeURIComponent(relatedOrderId)}`
          : "";
        return {
          href: `/delivery${orderQ}`,
          screenLabelAr: "إذن التسليم والشحن (16)",
          available: true,
        };
      }
      const orderQ = relatedOrderId
        ? `?orderId=${encodeURIComponent(relatedOrderId)}`
        : "";
      return {
        href: `/documents${orderQ}`,
        screenLabelAr: "المستندات والطباعة (09)",
        available: true,
      };
    }
    default:
      return {
        href: null,
        screenLabelAr: "غير متاح",
        available: false,
        unavailableReasonAr: AUDIT_EMPTY_STATE_MESSAGES.ENTITY_UNAVAILABLE,
      };
  }
}
