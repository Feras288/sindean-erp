import type {
  DeliveryExceptionReasonCode,
  DeliveryGateState,
  DeliveryPermitStatus,
  DeliveryRoleKey,
  DeliveryTabKey,
} from "./types";

export const ACTIVE_DRIVER_ID = "DRV-01" as const;
export const ACTIVE_DRIVER_NAME = "ف. محمد الزهراني" as const;

export interface DeliveryRolePermission {
  key: DeliveryRoleKey;
  titleAr: string;
  actorId: string;
  actorName: string;
  scopeSummaryAr: string;
  isInternalRole: boolean;
  isDriverScoped: boolean;
  canIssuePermit: boolean;
  canScanLoading: boolean;
  canDispatchTruck: boolean;
  canCompleteHandover: boolean;
  canReportException: boolean;
  canResolveException: boolean;
  canCancelPermit: boolean;
  canResetDemo: boolean;
}

export const DELIVERY_ROLES: Record<DeliveryRoleKey, DeliveryRolePermission> = {
  delivery_coordinator: {
    key: "delivery_coordinator",
    titleAr: "مسؤول التسليم والشحن",
    actorId: "usr-delivery-talal",
    actorName: "أ. طلال الحربي",
    scopeSummaryAr:
      "إصدار أذون التسليم للطلبات المستوفية للبوابتين (100% جاهزية + 0 ر.س متبقٍ)، التحقق من التحميل، جدولة الشحن، وتوثيق التسليم الميداني.",
    isInternalRole: true,
    isDriverScoped: false,
    canIssuePermit: true,
    canScanLoading: true,
    canDispatchTruck: true,
    canCompleteHandover: true,
    canReportException: true,
    canResolveException: true,
    canCancelPermit: true,
    canResetDemo: false,
  },
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorId: "usr-mgr-abdulkarim",
    actorName: "م. عبدالكريم السديري",
    scopeSummaryAr:
      "صلاحية تنفيذية شاملة على أذون التسليم والشحن والتسليم الميداني ومعالجة الاستثناءات وسجل التدقيق (مع الالتزام الكامل ببوابة السداد والجودة).",
    isInternalRole: true,
    isDriverScoped: false,
    canIssuePermit: true,
    canScanLoading: true,
    canDispatchTruck: true,
    canCompleteHandover: true,
    canReportException: true,
    canResolveException: true,
    canCancelPermit: true,
    canResetDemo: true,
  },
  warehouse_officer: {
    key: "warehouse_officer",
    titleAr: "مسؤول المستودع والتحميل",
    actorId: "usr-wh-fahad",
    actorName: "أ. فهد المطيري",
    scopeSummaryAr:
      "مسح والتحقق من تحميل وحدات الأبواب على الشاحنة وتأكيد مطابقة بوليصة التحميل — دون صلاحية إصدار إذن التسليم أو توقيع التسليم الميداني.",
    isInternalRole: true,
    isDriverScoped: false,
    canIssuePermit: false,
    canScanLoading: true,
    canDispatchTruck: false,
    canCompleteHandover: false,
    canReportException: false,
    canResolveException: false,
    canCancelPermit: false,
    canResetDemo: false,
  },
  driver: {
    key: "driver",
    titleAr: "سائق التوصيل الميداني",
    actorId: ACTIVE_DRIVER_ID,
    actorName: ACTIVE_DRIVER_NAME,
    scopeSummaryAr:
      "نطاق محصور بالشحنات المسندة إليك فقط — توثيق التسليم الميداني وتوقيع المستلم أو الإبلاغ عن عائق ميداني بالموقع.",
    isInternalRole: true,
    isDriverScoped: true,
    canIssuePermit: false,
    canScanLoading: false,
    canDispatchTruck: false,
    canCompleteHandover: true,
    canReportException: true,
    canResolveException: false,
    canCancelPermit: false,
    canResetDemo: false,
  },
  finance_officer: {
    key: "finance_officer",
    titleAr: "مسؤول المالية والتحصيل",
    actorId: "usr-finance-sara",
    actorName: "أ. سارة العجلان",
    scopeSummaryAr:
      "اطلاع رقابي على الطلبات المحجوزة بسبب السداد وأذون التسليم الصادرة — مع رابط مباشر لتأكيد الدفعات في الشاشة 15.",
    isInternalRole: true,
    isDriverScoped: false,
    canIssuePermit: false,
    canScanLoading: false,
    canDispatchTruck: false,
    canCompleteHandover: false,
    canReportException: false,
    canResolveException: false,
    canCancelPermit: false,
    canResetDemo: false,
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    actorId: "usr-dist-modern",
    actorName: "معرض الأبواب الحديثة — جدة",
    scopeSummaryAr: "دور خارجي — يرجى متابعة الشحنات عبر صفحة تتبع QR العامة (/track).",
    isInternalRole: false,
    isDriverScoped: false,
    canIssuePermit: false,
    canScanLoading: false,
    canDispatchTruck: false,
    canCompleteHandover: false,
    canReportException: false,
    canResolveException: false,
    canCancelPermit: false,
    canResetDemo: false,
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    actorId: "usr-cust-rayyan",
    actorName: "مؤسسة الريان للمقاولات",
    scopeSummaryAr: "دور خارجي — يرجى متابعة حالة تسليم طلبك عبر صفحة التتبع العامة (/track).",
    isInternalRole: false,
    isDriverScoped: false,
    canIssuePermit: false,
    canScanLoading: false,
    canDispatchTruck: false,
    canCompleteHandover: false,
    canReportException: false,
    canResolveException: false,
    canCancelPermit: false,
    canResetDemo: false,
  },
};

export const DELIVERY_TABS_META: Record<
  DeliveryTabKey,
  { key: DeliveryTabKey; labelAr: string; subtitleAr: string }
> = {
  eligibility: {
    key: "eligibility",
    labelAr: "أهلية وإصدار الأذون",
    subtitleAr:
      "فحص البوابة المزدوجة (جاهزية 100% + جودة + رصيد مؤكد 0 ر.س) وإصدار أذون التسليم الموثقة.",
  },
  dispatch: {
    key: "dispatch",
    labelAr: "التحميل وجدولة الشحن",
    subtitleAr:
      "مسح والتحقق من تحميل كل وحدة باب عبر QR وإسناد السائق والشاحنة قبل انطلاق الرحلة.",
  },
  handover: {
    key: "handover",
    labelAr: "في الطريق والتسليم الميداني",
    subtitleAr:
      "متابعة الشحنات المنطلقة وتوثيق توقيع المستلم وإثبات الاستلام (POD) وإخراج الأبواب من لوحة الإنتاج.",
  },
  history: {
    key: "history",
    labelAr: "السجل والتدقيق",
    subtitleAr:
      "أرشيف التسليمات المكتملة وشهادات الضمان وطباعة أذون التسليم وسجل التدقيق الكامل.",
  },
};

export const PERMIT_STATUS_META: Record<
  DeliveryPermitStatus,
  { labelAr: string; shortLabelAr: string; badgeClass: string; dotClass: string }
> = {
  PERMIT_ISSUED: {
    labelAr: "تم إصدار إذن التسليم",
    shortLabelAr: "إذن صادر",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200",
    dotClass: "bg-emerald-600",
  },
  LOADING: {
    labelAr: "قيد التحميل ومسح QR",
    shortLabelAr: "قيد التحميل",
    badgeClass:
      "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200",
    dotClass: "bg-amber-500",
  },
  DISPATCHED: {
    labelAr: "في الطريق إلى الموقع",
    shortLabelAr: "في الطريق",
    badgeClass:
      "border-sky-400 bg-sky-50 text-sky-950 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-200",
    dotClass: "bg-sky-600",
  },
  DELIVERED: {
    labelAr: "تم التسليم الميداني",
    shortLabelAr: "مُسلَّم",
    badgeClass:
      "border-teal-400 bg-teal-50 text-teal-950 dark:border-teal-600 dark:bg-teal-950/50 dark:text-teal-200",
    dotClass: "bg-teal-600",
  },
  EXCEPTION_HOLD: {
    labelAr: "معلّق — عائق ميداني",
    shortLabelAr: "عائق ميداني",
    badgeClass:
      "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200",
    dotClass: "bg-rose-600",
  },
  CANCELLED: {
    labelAr: "ملغى قبل الانطلاق",
    shortLabelAr: "ملغى",
    badgeClass:
      "border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300",
    dotClass: "bg-stone-500",
  },
};

export const GATE_STATE_META: Record<
  DeliveryGateState,
  { labelAr: string; badgeClass: string }
> = {
  ELIGIBLE_NO_PERMIT: {
    labelAr: "مستوفٍ للشروط — متاح لإصدار إذن التسليم",
    badgeClass:
      "border-emerald-400 bg-emerald-50 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
  PERMIT_ACTIVE: {
    labelAr: "إذن تسليم فعّال قيد التنفيذ",
    badgeClass:
      "border-sky-400 bg-sky-50 text-sky-950 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-200",
  },
  DELIVERED: {
    labelAr: "مكتمل التسليم الميداني",
    badgeClass:
      "border-teal-400 bg-teal-50 text-teal-950 dark:border-teal-600 dark:bg-teal-950/50 dark:text-teal-200",
  },
  BLOCKED_PAYMENT: {
    labelAr: "محجوز — بانتظار السداد الكامل (الشاشة 15)",
    badgeClass:
      "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200",
  },
  BLOCKED_NOT_READY: {
    labelAr: "غير مكتمل الجاهزية الإنتاجية/الجودة",
    badgeClass:
      "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200",
  },
  BLOCKED_BOTH: {
    labelAr: "محجوز — غير مكتمل الجاهزية + رصيد غير مسدد",
    badgeClass:
      "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200",
  },
  BLOCKED_HOLD: {
    labelAr: "محجوز — قيد تشغيلي أو إداري",
    badgeClass:
      "border-purple-400 bg-purple-50 text-purple-950 dark:border-purple-700 dark:bg-purple-950/50 dark:text-purple-200",
  },
};

export const EXCEPTION_REASON_OPTIONS: Array<{
  code: DeliveryExceptionReasonCode;
  labelAr: string;
}> = [
  { code: "SITE_NOT_READY", labelAr: "الموقع غير جاهز للاستلام أو التنزيل" },
  { code: "RECIPIENT_ABSENT", labelAr: "تعذر حضور المستلم المخول في الموعد" },
  { code: "TRANSIT_DAMAGE", labelAr: "رصد ضرر تغليف أو خدش أثناء النقل (إرجاع للفحص)" },
  { code: "ACCESS_RESTRICTED", labelAr: "تعذر دخول الشاحنة لقيود مرورية أو بوابة المجمع" },
  { code: "WRONG_ADDRESS", labelAr: "عدم تطابق العنوان الميداني مع بيانات الطلب" },
  { code: "OTHER", labelAr: "عائق ميداني آخر موثق" },
];
