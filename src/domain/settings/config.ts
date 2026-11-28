import type {
  DuplicateCommsPolicy,
  FactoryIdentitySettingsDto,
  FactoryOperationalSlaDto,
  FactoryPrintSettingsDto,
  FactoryWorkingCalendarDto,
  ProductionStation5Key,
  SettingsRoleKey,
  SettingsRolePermissions,
  SettingsSectionCode,
} from "./types";

export const SETTINGS_GOVERNANCE_NOTICE_AR =
  "تعديلات الإعدادات تُطبّق للأمام فقط (Forward-Only): لا تُغيّر قيم الطلبات المعتمدة تاريخياً، ولا تعدل عمليات المحطات المسجلة، وتُوثّق تلقائياً في سجل التدقيق المركزي (23-audit)." as const;

export const STATION_5_LABELS: Array<{
  code: ProductionStation5Key;
  step: number;
  labelAr: string;
  defaultMinutes: number;
  defaultCapacity: number;
}> = [
  { code: "CLADDING", step: 1, labelAr: "التلبيس", defaultMinutes: 14, defaultCapacity: 4 },
  { code: "CUTTING", step: 2, labelAr: "القص", defaultMinutes: 12, defaultCapacity: 4 },
  { code: "AUTO_LINE", step: 3, labelAr: "الخط الآلي", defaultMinutes: 18, defaultCapacity: 3 },
  { code: "FRAMES", step: 4, labelAr: "الحلوق والبراويز", defaultMinutes: 15, defaultCapacity: 4 },
  { code: "PACKAGING", step: 5, labelAr: "التغليف", defaultMinutes: 10, defaultCapacity: 4 },
];

export const DEFAULT_FACTORY_IDENTITY: FactoryIdentitySettingsDto = {
  factoryNameAr: "مصنع سنديان لأبواب WPC",
  factoryNameEn: "SINDEAN WPC DOORS FACTORY",
  cityAr: "الرياض",
  industrialZoneAr: "المدينة الصناعية الثانية — الرياض",
  countryAr: "المملكة العربية السعودية",
  commercialRegHintAr: "سجل صناعي مرجعي — مصنع سنديان (الرياض)",
  vatRegistrationHint: "310000000000003 (مرجعي تجريبي)",
  officialPhone: "+966112650000",
  officialEmail: "operations@sindean.sa",
  timezone: "Asia/Riyadh",
  currencyCode: "SAR",
  currencySymbolAr: "ر.س",
  defaultVatRateBps: 1500,
  warrantyYears: 15,
  environmentLabelAr: "بيئة تشغيل مصنع سنديان الموحدة — الرياض",
  sessionTimeoutMinutes: 480,
  requireReasonForCriticalChanges: true,
  enforceDoubleConfirmForReset: true,
};

export const DEFAULT_WORKING_CALENDAR: FactoryWorkingCalendarDto = {
  workDays: [
    { dayKey: "SAT", labelAr: "السبت", isWorkingDay: true },
    { dayKey: "SUN", labelAr: "الأحد", isWorkingDay: true },
    { dayKey: "MON", labelAr: "الاثنين", isWorkingDay: true },
    { dayKey: "TUE", labelAr: "الثلاثاء", isWorkingDay: true },
    { dayKey: "WED", labelAr: "الأربعاء", isWorkingDay: true },
    { dayKey: "THU", labelAr: "الخميس", isWorkingDay: true },
    { dayKey: "FRI", labelAr: "الجمعة", isWorkingDay: false },
  ],
  shifts: [
    {
      shiftCode: "SHF-AM",
      nameAr: "الوردية الصباحية (أ)",
      startTime: "07:00",
      endTime: "15:30",
      enabled: true,
    },
    {
      shiftCode: "SHF-PM",
      nameAr: "الوردية المسائية (ب)",
      startTime: "15:30",
      endTime: "23:30",
      enabled: true,
    },
  ],
  holidays: [
    { holidayId: "HOL-01", nameAr: "اليوم الوطني السعودي", dateKey: "2026-09-23" },
    { holidayId: "HOL-02", nameAr: "يوم التأسيس السعودي", dateKey: "2027-02-22" },
  ],
  shiftPolicyMode: "CONTINUOUS_24H",
};

export const DEFAULT_PRINT_SETTINGS: FactoryPrintSettingsDto = {
  defaultLabelPreset: "70x40",
  workOrderSubtitleAr: "وثيقة تشغيلية داخلية — مصنع سنديان لأبواب WPC (الرياض)",
  nonZatcaStatementNoticeAr:
    "هذا المستند كشف حساب تجاري لمتابعة الرصيد والدفعات فقط، وليس فاتورة ضريبية إلكترونية معتمدة لدى هيئة الزكاة والضريبة والجمارك (ZATCA).",
  materialIssueNonDeductionNoticeAr:
    "هذا المستند أمر صرف، ولا يُعد إثباتاً لتنفيذ الصرف قبل استكمال إجراءات المستودع.",
  historicalWatermarkAr: "نسخة تاريخية — ليست مرجع التشغيل الحالي",
  includeLogoOnPrint: true,
  includeQrOnWorkOrder: true,
};

export const DEFAULT_OPERATIONAL_SLA: FactoryOperationalSlaDto = {
  orderReviewSlaHours: 16,
  correctionSlaHours: 12,
  approvalSlaHours: 12,
  workOrderReleaseSlaHours: 12,
  paymentConfirmationSlaHours: 24,
  deliveryDispatchSlaHours: 24,
  escalationWarningPct: 75,
};

export const COMMS_EVENT_LABELS_AR: Record<string, string> = {
  "order.submitted": "استلام طلب جديد",
  "order.correction_requested": "طلب تصحيح بيانات",
  "order.approved": "اعتماد الطلب",
  "order.rejected": "رفض الطلب",
  "order.ready": "جاهزية الطلب بالكامل (بعد الجودة)",
  "order.delivered": "تأكيد التسليم الميداني (POD)",
  "revision.updated": "تحديث مراجعة مواصفات (ECM)",
  "payment.reminder": "تذكير تحصيل مالي",
};

export const DUPLICATE_POLICY_LABELS_AR: Record<DuplicateCommsPolicy, string> = {
  BLOCK_EXACT: "منع التكرار المطابق تلقائياً",
  WARN_AND_CONFIRM: "تحذير مع طلب تأكيد صريح",
  ALLOW_RETRY_ONLY: "السماح بإعادة المحاولة للفاشل فقط",
};

export const SETTINGS_SECTION_META: Record<
  SettingsSectionCode,
  { labelAr: string; badgeClass: string }
> = {
  IDENTITY: {
    labelAr: "هوية المصنع والضريبة",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
  },
  CALENDAR: {
    labelAr: "ساعات العمل والورديات",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
  },
  OPERATIONS_SYNC: {
    labelAr: "التشغيل والمحطات وSLA",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200",
  },
  FINANCE_INVENTORY: {
    labelAr: "المالية والمخزون",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
  TRACKING_COMMS: {
    labelAr: "التتبع العام والإشعارات",
    badgeClass: "border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200",
  },
  PRINT_DOCS: {
    labelAr: "الطباعة والمستندات",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200",
  },
  SNAPSHOT_BACKUP: {
    labelAr: "النسخ الاحتياطي والاستعادة",
    badgeClass: "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200",
  },
  IMPORT_EXPORT: {
    labelAr: "استيراد وتصدير الإعدادات",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200",
  },
};

export const SETTINGS_ROLE_PERMISSIONS: Record<
  SettingsRoleKey,
  SettingsRolePermissions
> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    defaultActorId: "USR-FM-001",
    defaultActorName: "م. عبدالكريم السديري",
    canViewSettings: true,
    canEditIdentity: true,
    canEditCalendar: true,
    canEditOperations: true,
    canEditFinance: true,
    canEditInventory: true,
    canEditTrackingComms: true,
    canEditPrint: true,
    canManageSnapshots: true,
    canImportExport: true,
    scopeSummaryAr:
      "صلاحية إدارية كاملة لتعديل هوية المصنع، المزامنة عبر الشاشات، سياسات التتبع والإشعارات، وإدارة النسخ الاحتياطية والاستعادة.",
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    defaultActorId: "USR-PM-001",
    defaultActorName: "م. راشد القحطاني",
    canViewSettings: true,
    canEditIdentity: false,
    canEditCalendar: true,
    canEditOperations: true,
    canEditFinance: false,
    canEditInventory: false,
    canEditTrackingComms: false,
    canEditPrint: true,
    canManageSnapshots: false,
    canImportExport: false,
    scopeSummaryAr:
      "تعديل ساعات العمل والورديات، المدد المرجعية للمحطات الخمس وعتبات الركود (10/11/13)، وإعدادات طباعة أوامر التشغيل والملصقات.",
  },
  finance_officer: {
    key: "finance_officer",
    titleAr: "مسؤول المالية",
    defaultActorId: "USR-FO-001",
    defaultActorName: "أ. سارة العجلان",
    canViewSettings: true,
    canEditIdentity: false,
    canEditCalendar: false,
    canEditOperations: false,
    canEditFinance: true,
    canEditInventory: false,
    canEditTrackingComms: false,
    canEditPrint: false,
    canManageSnapshots: false,
    canImportExport: false,
    scopeSummaryAr:
      "استعراض الإعدادات العامة وتعديل سياسات التحصيل وحجز التسليم المالي (الشاشة 15) فقط.",
  },
  warehouse_officer: {
    key: "warehouse_officer",
    titleAr: "مسؤول المستودع",
    defaultActorId: "USR-WO-001",
    defaultActorName: "أ. فهد المطيري",
    canViewSettings: true,
    canEditIdentity: false,
    canEditCalendar: false,
    canEditOperations: false,
    canEditFinance: false,
    canEditInventory: true,
    canEditTrackingComms: false,
    canEditPrint: false,
    canManageSnapshots: false,
    canImportExport: false,
    scopeSummaryAr:
      "استعراض الإعدادات وتعديل سياسات عرض أفلام التشطيب والتخصيص الجزئي للمخزون (الشاشة 14) فقط.",
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    defaultActorId: "USR-CO-001",
    defaultActorName: "أ. ريم الشهري",
    canViewSettings: true,
    canEditIdentity: false,
    canEditCalendar: false,
    canEditOperations: false,
    canEditFinance: false,
    canEditInventory: false,
    canEditTrackingComms: false,
    canEditPrint: false,
    canManageSnapshots: false,
    canImportExport: false,
    scopeSummaryAr:
      "وضع استعراض فقط لإعدادات المصنع والسياسات السارية دون صلاحية التعديل الإداري.",
  },
  station_worker: {
    key: "station_worker",
    titleAr: "عامل المحطة",
    defaultActorId: "USR-SW-002",
    defaultActorName: "أحمد الحربي",
    canViewSettings: false,
    canEditIdentity: false,
    canEditCalendar: false,
    canEditOperations: false,
    canEditFinance: false,
    canEditInventory: false,
    canEditTrackingComms: false,
    canEditPrint: false,
    canManageSnapshots: false,
    canImportExport: false,
    scopeSummaryAr:
      "إعدادات المصنع العامة مخصصة للإدارة فقط؛ يرجى استخدام شاشة المحطة (11-station).",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    defaultActorId: "USR-DIST-001",
    defaultActorName: "معرض الأبواب الحديثة — جدة",
    canViewSettings: false,
    canEditIdentity: false,
    canEditCalendar: false,
    canEditOperations: false,
    canEditFinance: false,
    canEditInventory: false,
    canEditTrackingComms: false,
    canEditPrint: false,
    canManageSnapshots: false,
    canImportExport: false,
    scopeSummaryAr:
      "إعدادات المصنع الداخلية محجوبة عن الموزعين؛ يرجى استخدام بوابة الموزع والعميل (/portal).",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    defaultActorId: "USR-CUST-001",
    defaultActorName: "مؤسسة الريان للمقاولات",
    canViewSettings: false,
    canEditIdentity: false,
    canEditCalendar: false,
    canEditOperations: false,
    canEditFinance: false,
    canEditInventory: false,
    canEditTrackingComms: false,
    canEditPrint: false,
    canManageSnapshots: false,
    canImportExport: false,
    scopeSummaryAr:
      "إعدادات المصنع الداخلية محجوبة عن العملاء؛ يرجى استخدام صفحة التتبع العامة (/track).",
  },
};
