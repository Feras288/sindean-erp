import type {
  BillingPartyType,
  FinanceSystemConfigDto,
  PaymentAdjustmentType,
  PaymentMethodKey,
  PaymentRejectionReasonCode,
  PaymentsFiltersState,
  PaymentsRoleKey,
  PaymentsTabKey,
  PaymentVerificationStatus,
  ReminderActionStatus,
} from "./types";

export const ACTIVE_SALES_REP_ID = "rep-khaled" as const;
export const ACTIVE_SALES_REP_NAME = "خالد العتيبي" as const;

export const DEFAULT_FINANCE_CONFIG: FinanceSystemConfigDto = {
  requireFullPaymentBeforeDelivery: true,
  defaultDownPaymentPct: 40,
  reminderCooldownHours: 24,
  autoConfirmFactoryCash: false,
  demoModeNoExternalSend: true,
};

export const DEFAULT_PAYMENTS_FILTERS: PaymentsFiltersState = {
  search: "",
  status: "ALL",
  method: "ALL",
  salesRepId: "ALL",
  billingPartyId: "ALL",
  orderCode: "ALL",
  confirmedBy: "ALL",
  dateFrom: "",
  dateTo: "",
  minAmountSar: "",
  maxAmountSar: "",
  onlyConfirmedThisMonth: false,
};

export interface PaymentsRolePermission {
  key: PaymentsRoleKey;
  titleAr: string;
  actorId: string;
  actorName: string;
  badgeNoteAr: string;
  scopeSummaryAr: string;
  isInternalRole: boolean;
  isSalesRepScoped: boolean;
  canViewAllOrders: boolean;
  canRecordPayment: boolean;
  canConfirmPayment: boolean;
  canRejectPayment: boolean;
  canCancelPendingPayment: boolean;
  canCreateAdjustment: boolean;
  canComposeReminder: boolean;
  canEditPolicy: boolean;
  canSimulateRevisionPrice: boolean;
  canImportExport: boolean;
  canResetDemo: boolean;
}

export const PAYMENTS_ROLES: Record<PaymentsRoleKey, PaymentsRolePermission> = {
  finance_officer: {
    key: "finance_officer",
    titleAr: "مسؤول المالية والتحصيل",
    actorId: "usr-finance-sara",
    actorName: "أ. سارة العجلان",
    badgeNoteAr: "دور مالي متخصص لهذه الشاشة (قابل للدمج في نظام الصلاحيات المركزي)",
    scopeSummaryAr:
      "صلاحية كاملة لمراجعة التحصيلات، التحقق من الإيصالات، تأكيد الاستلام أو الرفض، إعداد كشوف الحساب، وتسجيل التصحيحات المالية الموثقة.",
    isInternalRole: true,
    isSalesRepScoped: false,
    canViewAllOrders: true,
    canRecordPayment: true,
    canConfirmPayment: true,
    canRejectPayment: true,
    canCancelPendingPayment: true,
    canCreateAdjustment: true,
    canComposeReminder: true,
    canEditPolicy: true,
    canSimulateRevisionPrice: true,
    canImportExport: true,
    canResetDemo: true,
  },
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorId: "usr-mgr-abdulkarim",
    actorName: "م. عبدالكريم السديري",
    badgeNoteAr: "صلاحية تنفيذية وإشرافية كاملة",
    scopeSummaryAr:
      "استعراض المؤشرات المالية، اعتماد تأكيد أو رفض الدفعات المعلقة، متابعة حجز التسليم، كشوف الحساب، وسجل التدقيق المالي.",
    isInternalRole: true,
    isSalesRepScoped: false,
    canViewAllOrders: true,
    canRecordPayment: true,
    canConfirmPayment: true,
    canRejectPayment: true,
    canCancelPendingPayment: true,
    canCreateAdjustment: true,
    canComposeReminder: true,
    canEditPolicy: true,
    canSimulateRevisionPrice: true,
    canImportExport: true,
    canResetDemo: true,
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorId: "usr-coord-reem",
    actorName: "أ. ريم الشهري",
    badgeNoteAr: "متابعة تجارية بدون صلاحية تأكيد استلام الأموال",
    scopeSummaryAr:
      "استعراض حالة السداد والمقدم، تسجيل دفعة معلقة للتحقق، فتح كشوف الحساب، وتجهيز تذكيرات السداد — دون صلاحية تأكيد الاستلام أو الرفض.",
    isInternalRole: true,
    isSalesRepScoped: false,
    canViewAllOrders: true,
    canRecordPayment: true,
    canConfirmPayment: false,
    canRejectPayment: false,
    canCancelPendingPayment: false,
    canCreateAdjustment: false,
    canComposeReminder: true,
    canEditPolicy: false,
    canSimulateRevisionPrice: false,
    canImportExport: false,
    canResetDemo: false,
  },
  sales_rep: {
    key: "sales_rep",
    titleAr: "مندوب المبيعات",
    actorId: ACTIVE_SALES_REP_ID,
    actorName: ACTIVE_SALES_REP_NAME,
    badgeNoteAr: "نطاق محصور بطلباتك فقط",
    scopeSummaryAr:
      "عرض طلباتك فقط، تسجيل استلام نقدي أو تحويل بانتظار تأكيد المصنع، إرفاق الإيصال، ومتابعة حالة التحقق — دون صلاحية تأكيد استلام المصنع.",
    isInternalRole: true,
    isSalesRepScoped: true,
    canViewAllOrders: false,
    canRecordPayment: true,
    canConfirmPayment: false,
    canRejectPayment: false,
    canCancelPendingPayment: true,
    canCreateAdjustment: false,
    canComposeReminder: false,
    canEditPolicy: false,
    canSimulateRevisionPrice: false,
    canImportExport: false,
    canResetDemo: false,
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorId: "usr-dist-modern",
    actorName: "معرض الأبواب الحديثة — جدة",
    badgeNoteAr: "دور خارجي — سجل التحصيلات الداخلي محجوب",
    scopeSummaryAr:
      "مركز التحصيلات الداخلي مخصص لإدارة المصنع والمالية؛ يطلع الموزع على أرصدته وكشوفه المصرح بها عبر البوابة المخصصة.",
    isInternalRole: false,
    isSalesRepScoped: false,
    canViewAllOrders: false,
    canRecordPayment: false,
    canConfirmPayment: false,
    canRejectPayment: false,
    canCancelPendingPayment: false,
    canCreateAdjustment: false,
    canComposeReminder: false,
    canEditPolicy: false,
    canSimulateRevisionPrice: false,
    canImportExport: false,
    canResetDemo: false,
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorId: "usr-cust-rayyan",
    actorName: "مؤسسة الريان للمقاولات",
    badgeNoteAr: "دور خارجي — سجل التحصيلات الداخلي محجوب",
    scopeSummaryAr:
      "سجل التحصيلات الداخلي غير متاح للأدوار الخارجية؛ يرجى مراجعة تفاصيل طلبك أو كشف حسابك المصرح به من البوابة.",
    isInternalRole: false,
    isSalesRepScoped: false,
    canViewAllOrders: false,
    canRecordPayment: false,
    canConfirmPayment: false,
    canRejectPayment: false,
    canCancelPendingPayment: false,
    canCreateAdjustment: false,
    canComposeReminder: false,
    canEditPolicy: false,
    canSimulateRevisionPrice: false,
    canImportExport: false,
    canResetDemo: false,
  },
};

export const PAYMENTS_TABS_META: Record<
  PaymentsTabKey,
  { key: PaymentsTabKey; labelAr: string; shortLabelAr: string; subtitleAr: string }
> = {
  pending: {
    key: "pending",
    labelAr: "بانتظار التأكيد",
    shortLabelAr: "بانتظار التأكيد",
    subtitleAr: "تحصيلات المندوبين والتحويلات البنكية المسجلة بانتظار تحقق المصنع من استلامها فعلياً.",
  },
  ledger: {
    key: "ledger",
    labelAr: "سجل الدفعات",
    shortLabelAr: "سجل الدفعات",
    subtitleAr: "السجل المالي الكامل لجميع الدفعات المؤكدة والمعلقة والمرفوضة والمصححة مع سجل التدقيق.",
  },
  statements: {
    key: "statements",
    labelAr: "كشوف الحساب",
    shortLabelAr: "كشوف الحساب",
    subtitleAr: "حسابات العملاء والموزعين وفق «الجهة الملزمة بالسداد» لمنع ازدواجية الذمم المدينة.",
  },
  ready_unpaid: {
    key: "ready_unpaid",
    labelAr: "جاهز وغير مسدد",
    shortLabelAr: "جاهز وغير مسدد",
    subtitleAr: "الطلبات مكتملة الجاهزية 100% والمحجوز تسليمها بسبب رصيد غير مسدد مع تذكيرات واتساب.",
  },
};

export const PAYMENT_METHOD_META: Record<
  PaymentMethodKey,
  {
    key: PaymentMethodKey;
    labelAr: string;
    shortLabelAr: string;
    isRepCash: boolean;
    defaultRequiresReceiptHintAr: string;
  }
> = {
  CASH_WITH_REP: {
    key: "CASH_WITH_REP",
    labelAr: "نقدي مع المندوب",
    shortLabelAr: "نقدي مع مندوب",
    isRepCash: true,
    defaultRequiresReceiptHintAr:
      "يظل المبلغ عهدة معلقة بانتظار تأكيد استلام خزينة المصنع — لا يُخصم من الرصيد قبل التأكيد.",
  },
  CASH_AT_FACTORY: {
    key: "CASH_AT_FACTORY",
    labelAr: "نقدي مستلم في المصنع",
    shortLabelAr: "نقدي بالمصنع",
    isRepCash: false,
    defaultRequiresReceiptHintAr:
      "يُسجل بانتظار مطابقة سند القبض في صندوق المصنع وفق سياسة التحقق.",
  },
  BANK_TRANSFER: {
    key: "BANK_TRANSFER",
    labelAr: "تحويل بنكي",
    shortLabelAr: "تحويل بنكي",
    isRepCash: false,
    defaultRequiresReceiptHintAr:
      "بانتظار مطابقة مرجع الحوالة مع كشف الحساب البنكي للمصنع (إرفاق الإيصال مفضّل).",
  },
  POS_MADA: {
    key: "POS_MADA",
    labelAr: "شبكة مدى / نقطة بيع",
    shortLabelAr: "مدى / POS",
    isRepCash: false,
    defaultRequiresReceiptHintAr:
      "بانتظار مطابقة رقم التفويض مع تسوية جهاز نقاط البيع.",
  },
  CERTIFIED_CHEQUE: {
    key: "CERTIFIED_CHEQUE",
    labelAr: "شيك مصدّق",
    shortLabelAr: "شيك مصدّق",
    isRepCash: false,
    defaultRequiresReceiptHintAr:
      "بانتظار إيداع الشيك وتأكيد مقاصته لدى البنك.",
  },
  OTHER: {
    key: "OTHER",
    labelAr: "طريقة أخرى معتمدة",
    shortLabelAr: "أخرى",
    isRepCash: false,
    defaultRequiresReceiptHintAr:
      "بانتظار التحقق المالي من الجهة المخولة.",
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentVerificationStatus | "CONFIRMED_ADJUSTED",
  {
    labelAr: string;
    shortLabelAr: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  PENDING_CONFIRMATION: {
    labelAr: "بانتظار التأكيد",
    shortLabelAr: "معلقة",
    badgeClass:
      "border-amber-400/80 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200",
    dotClass: "bg-amber-500",
  },
  CONFIRMED: {
    labelAr: "مؤكدة الاستلام",
    shortLabelAr: "مؤكدة",
    badgeClass:
      "border-emerald-400/80 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200",
    dotClass: "bg-emerald-600",
  },
  CONFIRMED_ADJUSTED: {
    labelAr: "مؤكدة (مع تصحيح موثق)",
    shortLabelAr: "مؤكدة + تصحيح",
    badgeClass:
      "border-indigo-400/80 bg-indigo-50 text-indigo-950 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-200",
    dotClass: "bg-indigo-600",
  },
  REJECTED: {
    labelAr: "مرفوضة",
    shortLabelAr: "مرفوضة",
    badgeClass:
      "border-rose-400/80 bg-rose-50 text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200",
    dotClass: "bg-rose-600",
  },
  CANCELLED_BEFORE_CONFIRMATION: {
    labelAr: "ملغاة قبل التأكيد",
    shortLabelAr: "ملغاة",
    badgeClass:
      "border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300",
    dotClass: "bg-stone-500",
  },
};

export const REJECTION_REASON_OPTIONS: Array<{
  code: PaymentRejectionReasonCode;
  labelAr: string;
}> = [
  { code: "AMOUNT_NOT_RECEIVED", labelAr: "المبلغ لم يُستلم فعلياً" },
  { code: "RECEIPT_MISMATCH", labelAr: "الإيصال غير مطابق للبيانات" },
  { code: "INVALID_TRANSFER_REF", labelAr: "مرجع التحويل البنكي غير صحيح" },
  { code: "INCOMPLETE_DATA", labelAr: "بيانات الدفعة غير مكتملة" },
  { code: "AMOUNT_MISMATCH", labelAr: "المبلغ المستلم غير مطابق للمبلغ المسجل" },
  { code: "DUPLICATE_ENTRY", labelAr: "تكرار تسجيل دفعة سابقة" },
  { code: "OTHER", labelAr: "سبب آخر (يتطلب توضيحاً)" },
];

export const ADJUSTMENT_TYPE_META: Record<
  PaymentAdjustmentType,
  { key: PaymentAdjustmentType; labelAr: string; descriptionAr: string }
> = {
  REVERSAL_ERRONEOUS_CONFIRMATION: {
    key: "REVERSAL_ERRONEOUS_CONFIRMATION",
    labelAr: "عكس تأكيد خاطئ",
    descriptionAr:
      "إنشاء قيد عكسي سالب يبطل الأثر المالي لتأكيد غير صحيح مع الإبقاء على سجل الدفعة الأصلية في التاريخ.",
  },
  REFUND_RECORDED: {
    key: "REFUND_RECORDED",
    labelAr: "تسجيل استرداد مالي فعلي",
    descriptionAr:
      "توثيق رد مبلغ مستحق للعميل أو الموزع (مثل تسوية رصيد دائن بعد مراجعة تخفيض السعر).",
  },
  REALLOCATION: {
    key: "REALLOCATION",
    labelAr: "إعادة تخصيص لطلب آخر",
    descriptionAr:
      "تحويل جزء أو كامل قيمة الدفعة المؤكدة من هذا الطلب إلى طلب آخر تابع لنفس الجهة الملزمة بالسداد.",
  },
};

export const BILLING_PARTY_TYPE_META: Record<
  BillingPartyType,
  { labelAr: string; badgeClass: string }
> = {
  CUSTOMER: {
    labelAr: "عميل مباشر",
    badgeClass:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-950/40 dark:text-sky-200",
  },
  DISTRIBUTOR: {
    labelAr: "موزع معتمد",
    badgeClass:
      "border-[#B87A3D]/60 bg-[#FAF1E6] text-[#7B4C1F] dark:border-[#B87A3D]/40 dark:bg-[#B87A3D]/20 dark:text-[#E5BC8B]",
  },
  OTHER: {
    labelAr: "جهة معتمدة",
    badgeClass:
      "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200",
  },
};

export const REMINDER_STATUS_META: Record<
  ReminderActionStatus,
  { labelAr: string; badgeClass: string }
> = {
  DRAFT: {
    labelAr: "مسودة تذكير",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-700",
  },
  TEXT_COPIED: {
    labelAr: "تم نسخ نص التذكير",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
  },
  WHATSAPP_OPENED: {
    labelAr: "تم فتح واتساب للتذكير",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  CANCELLED: {
    labelAr: "أُلغي التذكير",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-800",
  },
};

export const NON_ZATCA_STATEMENT_DISCLAIMER_AR =
  "هذا المستند كشف حساب تجاري لمتابعة الرصيد والدفعات فقط، وليس فاتورة ضريبية إلكترونية معتمدة لدى هيئة الزكاة والضريبة والجمارك (ZATCA)." as const;

export const RECEIPT_MISSING_MESSAGE_AR =
  "صورة الإيصال غير متاحة في بيانات النموذج التجريبي." as const;

export const NO_VERIFIED_WHATSAPP_MESSAGE_AR =
  "لا يوجد رقم واتساب معتمد لهذه الجهة." as const;

export const ALREADY_CONFIRMED_MESSAGE_AR =
  "تم تأكيد استلام هذه الدفعة مسبقاً." as const;

export const DELIVERY_HOLD_UNPAID_LABEL_AR =
  "التسليم محجوز — بانتظار السداد الكامل" as const;

export const SALES_REP_SCOPE_BANNER_AR =
  "تعرض دفعات طلباتك فقط." as const;
