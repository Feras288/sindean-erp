import type {
  InventoryFiltersState,
  InventoryRoleKey,
  InventorySystemConfigDto,
  IssueOrderDerivedStatus,
  MaterialCategoryKey,
  MaterialStockStatus,
  ReservationEventType,
  StockMovementType,
  StocktakeReasonCode,
} from "./types";

export const DEFAULT_INVENTORY_CONFIG: InventorySystemConfigDto = {
  unavailableFilmDisplayMode: "SHOW_UNAVAILABLE_BADGE",
  allowPartialAllocationOnShortage: true,
  allowAdminNegativeAvailableOverride: false,
};

export const DEFAULT_INVENTORY_FILTERS: InventoryFiltersState = {
  search: "",
  category: "ALL",
  unit: "ALL",
  status: "ALL",
  onlyBelowReorder: false,
  onlyZeroAvailable: false,
  onlyWithReservations: false,
  orderId: "ALL",
  sortBy: "nearDepletion",
  sortDir: "asc",
};

export const MATERIAL_CATEGORY_META: Record<
  MaterialCategoryKey,
  { labelAr: string; shortAr: string; badgeClass: string }
> = {
  RAW_MATERIALS: {
    labelAr: "خامات تصنيع",
    shortAr: "خامات",
    badgeClass:
      "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-200",
  },
  DECORATIVE_FILMS: {
    labelAr: "أفلام تشطيب",
    shortAr: "أفلام",
    badgeClass:
      "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200",
  },
  LOCKS: {
    labelAr: "أقفال",
    shortAr: "أقفال",
    badgeClass:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700/70 dark:bg-sky-950/50 dark:text-sky-200",
  },
  HINGES: {
    labelAr: "مفصلات",
    shortAr: "مفصلات",
    badgeClass:
      "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-700/70 dark:bg-indigo-950/50 dark:text-indigo-200",
  },
  ARCHITRAVES: {
    labelAr: "براويز",
    shortAr: "براويز",
    badgeClass:
      "border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-700/70 dark:bg-orange-950/50 dark:text-orange-200",
  },
  RUBBER: {
    labelAr: "ربر",
    shortAr: "ربر",
    badgeClass:
      "border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-700/70 dark:bg-teal-950/50 dark:text-teal-200",
  },
  FRAMES: {
    labelAr: "مكونات الحلق",
    shortAr: "حلوق",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/70 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
  PACKAGING: {
    labelAr: "مواد تغليف",
    shortAr: "تغليف",
    badgeClass:
      "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200",
  },
  ADHESIVES: {
    labelAr: "لواصق ومستهلكات",
    shortAr: "لواصق",
    badgeClass:
      "border-purple-300 bg-purple-50 text-purple-900 dark:border-purple-700/70 dark:bg-purple-950/50 dark:text-purple-200",
  },
};

export const STOCK_STATUS_META: Record<
  MaterialStockStatus,
  {
    labelAr: string;
    shortAr: string;
    badgeClass: string;
    barClass: string;
  }
> = {
  NORMAL: {
    labelAr: "متوفر",
    shortAr: "طبيعي",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-200",
    barClass: "bg-[#0E6B4E] dark:bg-emerald-500",
  },
  LOW_STOCK: {
    labelAr: "منخفض (تحت الحد)",
    shortAr: "منخفض",
    badgeClass:
      "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700/80 dark:bg-amber-950/60 dark:text-amber-200",
    barClass: "bg-amber-500 dark:bg-amber-400",
  },
  ZERO_AVAILABLE: {
    labelAr: "نافد المتاح",
    shortAr: "نافد المتاح",
    badgeClass:
      "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-700/80 dark:bg-rose-950/60 dark:text-rose-200",
    barClass: "bg-rose-600 dark:bg-rose-500",
  },
  DATA_INCONSISTENCY: {
    labelAr: "خلل اتساق بيانات",
    shortAr: "خلل بيانات",
    badgeClass:
      "border-red-600 bg-red-100 text-red-950 dark:border-red-600 dark:bg-red-950/80 dark:text-red-200",
    barClass: "bg-red-700 dark:bg-red-500",
  },
};

export const MOVEMENT_TYPE_META: Record<
  StockMovementType,
  { labelAr: string; badgeClass: string; isPositiveDefault: boolean }
> = {
  OPENING_BALANCE: {
    labelAr: "رصيد افتتاحي موثق",
    badgeClass:
      "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200",
    isPositiveDefault: true,
  },
  SUPPLY_RECEIPT: {
    labelAr: "توريد مواد",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-200",
    isPositiveDefault: true,
  },
  PRODUCTION_ISSUE: {
    labelAr: "صرف فعلي للإنتاج",
    badgeClass:
      "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-700/70 dark:bg-rose-950/60 dark:text-rose-200",
    isPositiveDefault: false,
  },
  MATERIAL_RETURN: {
    labelAr: "إرجاع مواد للمستودع",
    badgeClass:
      "border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-700/70 dark:bg-teal-950/60 dark:text-teal-200",
    isPositiveDefault: true,
  },
  STOCKTAKE_POSITIVE: {
    labelAr: "تسوية جرد موجبة",
    badgeClass:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700/70 dark:bg-sky-950/60 dark:text-sky-200",
    isPositiveDefault: true,
  },
  STOCKTAKE_NEGATIVE: {
    labelAr: "تسوية جرد سالبة",
    badgeClass:
      "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200",
    isPositiveDefault: false,
  },
  CORRECTION_REVERSAL: {
    labelAr: "حركة تصحيح / عكس",
    badgeClass:
      "border-purple-300 bg-purple-50 text-purple-900 dark:border-purple-700/70 dark:bg-purple-950/60 dark:text-purple-200",
    isPositiveDefault: true,
  },
  REVISION_ADJUSTMENT: {
    labelAr: "معالجة مرتبطة بمراجعة",
    badgeClass:
      "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-700/70 dark:bg-indigo-950/60 dark:text-indigo-200",
    isPositiveDefault: false,
  },
  LEGACY_APPROVAL_DEDUCTION: {
    labelAr: "قيد تاريخي (خصم اعتماد)",
    badgeClass:
      "border-orange-400 bg-orange-50 text-orange-950 dark:border-orange-700/80 dark:bg-orange-950/60 dark:text-orange-200",
    isPositiveDefault: false,
  },
};

export const RESERVATION_EVENT_META: Record<
  ReservationEventType,
  { labelAr: string; badgeClass: string }
> = {
  APPROVAL_RESERVATION: {
    labelAr: "حجز عند الاعتماد",
    badgeClass:
      "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-700/70 dark:bg-blue-950/60 dark:text-blue-200",
  },
  SHORTAGE_RECORDED: {
    labelAr: "تسجيل نقص تخصيص",
    badgeClass:
      "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-700/70 dark:bg-rose-950/60 dark:text-rose-200",
  },
  SHORTAGE_COVERED: {
    labelAr: "استكمال حجز بعد التوريد",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-200",
  },
  ISSUE_CONSUMED_RESERVATION: {
    labelAr: "تخفيض حجز مقابل صرف فعلي",
    badgeClass:
      "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200",
  },
  CANCELLATION_RELEASE: {
    labelAr: "تحرير حجز عند إلغاء الطلب",
    badgeClass:
      "border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-700/70 dark:bg-teal-950/60 dark:text-teal-200",
  },
  REVISION_INCREASE: {
    labelAr: "زيادة حجز بسبب مراجعة",
    badgeClass:
      "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-700/70 dark:bg-indigo-950/60 dark:text-indigo-200",
  },
  REVISION_DECREASE: {
    labelAr: "تخفيض حجز بسبب مراجعة",
    badgeClass:
      "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-700/70 dark:bg-violet-950/60 dark:text-violet-200",
  },
  ADMIN_RESERVATION_ADJUST: {
    labelAr: "معالجة إدارية لتعارض حجز",
    badgeClass:
      "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200",
  },
};

export const ISSUE_ORDER_STATUS_META: Record<
  IssueOrderDerivedStatus,
  { labelAr: string; badgeClass: string }
> = {
  AWAITING_EXECUTION: {
    labelAr: "بانتظار التنفيذ",
    badgeClass:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700/70 dark:bg-sky-950/60 dark:text-sky-200",
  },
  NEEDS_MATERIALS: {
    labelAr: "يحتاج إلى استكمال مواد",
    badgeClass:
      "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-700/80 dark:bg-rose-950/60 dark:text-rose-200",
  },
  PARTIALLY_ISSUED: {
    labelAr: "مصروف جزئياً",
    badgeClass:
      "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700/80 dark:bg-amber-950/60 dark:text-amber-200",
  },
  FULLY_ISSUED: {
    labelAr: "مصروف بالكامل",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-emerald-200",
  },
  CANCELLED: {
    labelAr: "ملغى وفق قواعد العمل",
    badgeClass:
      "border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300",
  },
};

export const STOCKTAKE_REASON_OPTIONS: Array<{
  code: StocktakeReasonCode;
  labelAr: string;
}> = [
  { code: "COUNT_VARIANCE", labelAr: "فرق جرد" },
  { code: "DAMAGE", labelAr: "تلف" },
  { code: "LOSS", labelAr: "فقد" },
  { code: "PRIOR_RECORD_ERROR", labelAr: "خطأ تسجيل سابق" },
  { code: "UNIT_CORRECTION", labelAr: "تصحيح وحدة قياس وفق إجراء موثق" },
  { code: "OTHER", labelAr: "سبب آخر (يتطلب شرحاً مكتوباً)" },
];

export interface InventoryRolePermissions {
  key: InventoryRoleKey;
  titleAr: string;
  actorId: string;
  actorName: string;
  canViewInternalInventory: boolean;
  canRecordSupply: boolean;
  canExecuteIssue: boolean;
  canRecordReturn: boolean;
  canPerformStocktake: boolean;
  canApproveStocktakeConflict: boolean;
  canReverseMovement: boolean;
  canManageReservations: boolean;
  canEditPoliciesAndThresholds: boolean;
  canImportJson: boolean;
  canResetDemo: boolean;
  scopeNoteAr: string;
}

export const INVENTORY_ROLES: Record<InventoryRoleKey, InventoryRolePermissions> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorId: "USR-FM-01",
    actorName: "م. عبدالكريم السديري",
    canViewInternalInventory: true,
    canRecordSupply: true,
    canExecuteIssue: true,
    canRecordReturn: true,
    canPerformStocktake: true,
    canApproveStocktakeConflict: true,
    canReverseMovement: true,
    canManageReservations: true,
    canEditPoliciesAndThresholds: true,
    canImportJson: true,
    canResetDemo: true,
    scopeNoteAr:
      "صلاحية إشرافية كاملة على الأرصدة والتوريدات والجرد ومعالجة تعارضات الحجوزات وسياسات إتاحة الألوان وسجل التدقيق.",
  },
  warehouse_manager: {
    key: "warehouse_manager",
    titleAr: "مسؤول المستودع",
    actorId: "USR-WH-01",
    actorName: "أ. فهد المطيري",
    canViewInternalInventory: true,
    canRecordSupply: true,
    canExecuteIssue: true,
    canRecordReturn: true,
    canPerformStocktake: true,
    canApproveStocktakeConflict: false,
    canReverseMovement: true,
    canManageReservations: true,
    canEditPoliciesAndThresholds: false,
    canImportJson: true,
    canResetDemo: true,
    scopeNoteAr:
      "المسؤول التشغيلي المباشر عن استلام التوريدات، تنفيذ أوامر الصرف، إدخال نتائج الجرد، والمرتجعات الفعلية (تعارضات الحجوزات وتعديل سياسات الألوان تتطلب اعتماد مدير المصنع).",
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorId: "USR-PM-01",
    actorName: "م. راشد القحطاني",
    canViewInternalInventory: true,
    canRecordSupply: false,
    canExecuteIssue: false,
    canRecordReturn: false,
    canPerformStocktake: false,
    canApproveStocktakeConflict: false,
    canReverseMovement: false,
    canManageReservations: true,
    canEditPoliciesAndThresholds: false,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "متابعة أرصدة المواد والنقص والحجوزات وأوامر الصرف وتطبيق تسويات المراجعات الهندسية (دون صلاحية تسجيل التوريد أو الصرف الفعلي أو الجرد).",
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorId: "USR-CO-01",
    actorName: "أ. ريم الشهري",
    canViewInternalInventory: true,
    canRecordSupply: false,
    canExecuteIssue: false,
    canRecordReturn: false,
    canPerformStocktake: false,
    canApproveStocktakeConflict: false,
    canReverseMovement: false,
    canManageReservations: false,
    canEditPoliciesAndThresholds: false,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "صلاحية الاطلاع على توفر المواد وأفلام الألوان والحجوزات وأوامر الصرف لدعم مراجعة الطلبات، دون صلاحيات تعديل الأرصدة أو الجرد.",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorId: "USR-DIST-01",
    actorName: "معرض الأبواب الحديثة — جدة",
    canViewInternalInventory: false,
    canRecordSupply: false,
    canExecuteIssue: false,
    canRecordReturn: false,
    canPerformStocktake: false,
    canApproveStocktakeConflict: false,
    canReverseMovement: false,
    canManageReservations: false,
    canEditPoliciesAndThresholds: false,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "السجل المخزني الداخلي محجوب عن الموزع؛ يُعرض فقط دليل إتاحة ألوان التشطيب المسموح بها لتكوين الطلبات الجديدة.",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorId: "USR-CUST-01",
    actorName: "مؤسسة الريان للمقاولات",
    canViewInternalInventory: false,
    canRecordSupply: false,
    canExecuteIssue: false,
    canRecordReturn: false,
    canPerformStocktake: false,
    canApproveStocktakeConflict: false,
    canReverseMovement: false,
    canManageReservations: false,
    canEditPoliciesAndThresholds: false,
    canImportJson: false,
    canResetDemo: false,
    scopeNoteAr:
      "بيانات المستودع وحركات المخزون داخلية للمصنع؛ يمكن للعميل الاطلاع فقط على حالة إتاحة ألوان التشطيب للطلبات الجديدة.",
  },
};

export const ALLOWED_MATERIAL_UNITS = [
  "قطعة",
  "متر",
  "متر مربع",
  "لفة",
  "لوح",
  "لتر",
] as const;

export const ORDER_REFERENCE_METADATA: Record<
  string,
  { customerName: string; doorsCount: number; summaryAr: string; specVersion: string }
> = {
  "ORD-2026-0042": {
    customerName: "مؤسسة الريان للمقاولات",
    doorsCount: 12,
    summaryAr: "قيد الإنتاج — 7 أبواب جاهزة من 12 (3 بنود · SPEC-V2 / R02)",
    specVersion: "SPEC-V2",
  },
  "ORD-2026-0051": {
    customerName: "شركة منازل نجد للتطوير العقاري",
    doorsCount: 20,
    summaryAr: "مثال 20 باباً — نقص 18 قطعة براويز (108 مطلوبة مقابل 90 متاحة)",
    specVersion: "SPEC-V1",
  },
  "ORD-2026-0054": {
    customerName: "مؤسسة رواسي الخليج للمقاولات",
    doorsCount: 10,
    summaryAr: "معتمد — أمر صرف معلق بانتظار التنفيذ (مواد متوفرة 100%)",
    specVersion: "SPEC-V1",
  },
  "ORD-2026-0058": {
    customerName: "شركة مدار البناء للمقاولات",
    doorsCount: 15,
    summaryAr: "حجز مواد فقط (15 لوح WPC) بدون صرف فعلي — جاهز لاختبار تحرير الإلغاء",
    specVersion: "SPEC-V1",
  },
  "ORD-2026-0039": {
    customerName: "شركة سدرة للضيافة",
    doorsCount: 6,
    summaryAr: "مصروف بالكامل للإنتاج (6 أبواب)",
    specVersion: "SPEC-V1",
  },
};
