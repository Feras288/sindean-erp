import type { DoorColorCode, DoorModelCode } from "@/domain/cpq/types";
import type {
  PortalDemoAccountOptionDto,
  PortalOrderStatusKey,
  PortalPaymentMethodKey,
  PortalPaymentStatusKey,
  PortalPermissionsDto,
  PortalRoleKey,
  PortalSupportCategoryKey,
  PortalSupportStatusKey,
} from "./types";

export const PORTAL_FACTORY_BRAND = {
  nameAr: "مصنع سنديان لأبواب WPC",
  shortAr: "سنديان",
  nameEn: "SINDEAN",
  cityAr: "الرياض — المملكة العربية السعودية",
  supportPhone: "+966 11 510 8420",
  supportHoursAr: "الأحد – الخميس · 8:00 ص – 5:00 م (بتوقيت الرياض)",
  supportEmail: "partners@sindean.sa",
} as const;

export const PORTAL_NON_ZATCA_STATEMENT_NOTICE_AR =
  "هذا المستند كشف حساب تجاري لمتابعة الطلبات والدفعات فقط، وليس فاتورة ضريبية إلكترونية رسمية معتمدة لدى هيئة الزكاة والضريبة والجمارك (ZATCA)." as const;

export const PORTAL_PENDING_PAYMENT_RULE_AR =
  "الدفعة المسجلة تبقى بحالة «بانتظار تأكيد الاستلام» ولا تُخصم من الرصيد غير المسدد قبل مراجعتها وتأكيدها من الإدارة المالية في مصنع سنديان." as const;

export const PORTAL_PAYMENT_RECORDED_SUCCESS_AR =
  "تم تسجيل الدفعة في النموذج التجريبي وهي بانتظار تأكيد استلام المصنع." as const;

export const PORTAL_TICKET_RECORDED_SUCCESS_AR =
  "تم تسجيل الشكوى في بيانات العرض التجريبي وربطها بالطلب دون التأثير على مسار الإنتاج." as const;

export const PORTAL_UNAUTHORIZED_ORDER_MESSAGE_AR =
  "ليس لديك صلاحية لعرض هذا الطلب." as const;

export const PORTAL_DEMO_USERS: Record<
  string,
  {
    userId: string;
    displayName: string;
    roleId: PortalRoleKey;
    roleTitleAr: string;
    avatarInitials: string;
    linkedDistributorId: string | null;
    linkedCustomerId: string | null;
    accountId: string;
    accountType: "DISTRIBUTOR" | "CUSTOMER";
    accountName: string;
    city: string;
    mobile: string;
    email: string;
    billingRelationshipAr: string;
    canCreateOrders: boolean;
    canRegisterPayments: boolean;
    welcomeTitleAr: string;
    welcomeSubtitleAr: string;
    demoBadgeAr: string;
    demoDescriptionAr: string;
  }
> = {
  "USR-DIST-001": {
    userId: "USR-DIST-001",
    displayName: "أ. وليد باوزير",
    roleId: "distributor",
    roleTitleAr: "موزع معتمد",
    avatarInitials: "وب",
    linkedDistributorId: "BP-DIST-MODERN",
    linkedCustomerId: null,
    accountId: "BP-DIST-MODERN",
    accountType: "DISTRIBUTOR",
    accountName: "معرض الأبواب الحديثة — جدة",
    city: "جدة",
    mobile: "+966 55 901 2340",
    email: "waleed@moderndoors-jed.sa",
    billingRelationshipAr:
      "حساب موزع معتمد — يتحمل سداد الطلبات الصادرة على ذمة الموزع، دون تكرار الذمة على العميل النهائي.",
    canCreateOrders: true,
    canRegisterPayments: true,
    welcomeTitleAr: "أهلاً بك في سنديان",
    welcomeSubtitleAr:
      "تابع طلباتك، وابدأ تصميماً جديداً، واطلع على آخر التحديثات من مكان واحد.",
    demoBadgeAr: "موزع افتراضي",
    demoDescriptionAr:
      "يرى طلبات معرض الأبواب الحديثة (7 طلبات بينها ORD-2026-0042 وORD-2026-0039 وORD-2026-0061)، مسوداته، قوالبه، وكشف حساب الموزع.",
  },
  "USR-CUST-001": {
    userId: "USR-CUST-001",
    displayName: "م. بندر الريان",
    roleId: "customer",
    roleTitleAr: "عميل مباشر",
    avatarInitials: "بر",
    linkedDistributorId: null,
    linkedCustomerId: "BP-CUST-RAYYAN",
    accountId: "BP-CUST-RAYYAN",
    accountType: "CUSTOMER",
    accountName: "مؤسسة الريان للمقاولات",
    city: "الرياض",
    mobile: "+966 55 482 1930",
    email: "bandar@alrayyan-contracting.sa",
    billingRelationshipAr:
      "عميل مباشر — يسدد التزامات طلباته مباشرة لمصنع سنديان ولا يطّلع على كشوف أو طلبات أي موزع آخر.",
    canCreateOrders: true,
    canRegisterPayments: true,
    welcomeTitleAr: "مرحباً بك في سنديان",
    welcomeSubtitleAr:
      "تابع تقدم تصنيع أبواب مشروعك لحظة بلحظة، واستعرض دفعاتك وملاحظاتك بوضوح تام.",
    demoBadgeAr: "عميل مباشر",
    demoDescriptionAr:
      "يرى طلبات مؤسسة الريان فقط (ORD-2026-0042 وORD-2026-0067 وORD-2026-0076) وكشف حسابه المباشر فقط دون أي بيانات موزعين.",
  },
  "USR-CUST-002": {
    userId: "USR-CUST-002",
    displayName: "م. فهد البناء",
    roleId: "customer",
    roleTitleAr: "عميل عبر موزع",
    avatarInitials: "فب",
    linkedDistributorId: null,
    linkedCustomerId: "BP-CUST-BAINA",
    accountId: "BP-CUST-BAINA",
    accountType: "CUSTOMER",
    accountName: "مجموعة البناء المتقدم",
    city: "جدة",
    mobile: "+966 53 774 1220",
    email: "procurement@baina-adv.sa",
    billingRelationshipAr:
      "عميل نهائي مرتبط بطلب منفّذ عبر موزع — الالتزام المالي مسجل على الموزع وليس على حساب العميل المباشر.",
    canCreateOrders: false,
    canRegisterPayments: false,
    welcomeTitleAr: "مرحباً بك في سنديان",
    welcomeSubtitleAr:
      "تابع جاهزية أبواب مشروعك وتواصل معنا لأي استفسار أو ملاحظة على التنفيذ.",
    demoBadgeAr: "عميل عبر موزع",
    demoDescriptionAr:
      "يرى طلبه ORD-2026-0061 فقط دون كشف حساب الموزع أو تحميله رصيد الموزع.",
  },
};

export const PORTAL_DEMO_ACCOUNTS_LIST: PortalDemoAccountOptionDto[] =
  Object.values(PORTAL_DEMO_USERS).map((u) => ({
    userId: u.userId,
    roleId: u.roleId,
    displayName: u.displayName,
    accountName: u.accountName,
    accountId: u.accountId,
    badgeAr: u.demoBadgeAr,
    descriptionAr: u.demoDescriptionAr,
  }));

export function resolvePortalUserProfile(params: {
  role?: string | null;
  userId?: string | null;
}) {
  if (params.userId && PORTAL_DEMO_USERS[params.userId]) {
    return PORTAL_DEMO_USERS[params.userId]!;
  }
  if (params.role === "customer") {
    return PORTAL_DEMO_USERS["USR-CUST-001"]!;
  }
  return PORTAL_DEMO_USERS["USR-DIST-001"]!;
}

export function buildPortalPermissions(
  user: (typeof PORTAL_DEMO_USERS)[string]
): PortalPermissionsDto {
  return {
    canCreateOrder: user.canCreateOrders,
    canManageDrafts: user.canCreateOrders,
    canManageTemplates: user.canCreateOrders,
    canCheckFinishes: true,
    canViewOwnStatement: user.canRegisterPayments,
    canRegisterPayment: user.canRegisterPayments,
    canSubmitSupportTicket: true,
    canConfirmPayments: false,
    canApproveOrders: false,
    canModifyInventory: false,
    canModifyQuality: false,
    canViewFactoryInternals: false,
  };
}

export const PORTAL_ORDER_STATUS_META: Record<
  PortalOrderStatusKey,
  {
    labelAr: string;
    badgeClass: string;
    category: "active" | "needs_action" | "ready" | "completed" | "cancelled_rejected";
  }
> = {
  DRAFT: {
    labelAr: "مسودة",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-700",
    category: "active",
  },
  SUBMITTED: {
    labelAr: "أُرسل للمراجعة",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    category: "active",
  },
  CORRECTION_REQUIRED: {
    labelAr: "يحتاج إلى تصحيح",
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950",
    category: "needs_action",
  },
  IN_REVIEW: {
    labelAr: "قيد المراجعة",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    category: "active",
  },
  AWAITING_APPROVAL: {
    labelAr: "بانتظار الاعتماد",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900",
    category: "active",
  },
  APPROVED: {
    labelAr: "معتمد",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    category: "active",
  },
  IN_PRODUCTION: {
    labelAr: "قيد الإنتاج",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900",
    category: "active",
  },
  QUALITY_CHECK: {
    labelAr: "قيد فحص الجودة",
    badgeClass: "border-teal-300 bg-teal-50 text-teal-900",
    category: "active",
  },
  READY: {
    labelAr: "جاهز",
    badgeClass: "border-emerald-400 bg-emerald-50 text-emerald-900",
    category: "ready",
  },
  AWAITING_PAYMENT: {
    labelAr: "بانتظار استكمال السداد",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-950",
    category: "ready",
  },
  ARRANGING_DELIVERY: {
    labelAr: "جارٍ ترتيب التسليم",
    badgeClass: "border-teal-400 bg-teal-50 text-teal-900",
    category: "ready",
  },
  DELIVERED: {
    labelAr: "تم التسليم",
    badgeClass: "border-emerald-500 bg-emerald-100/70 text-emerald-950",
    category: "completed",
  },
  CANCELLED: {
    labelAr: "ملغى",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-600",
    category: "cancelled_rejected",
  },
  REJECTED: {
    labelAr: "غير معتمد",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900",
    category: "cancelled_rejected",
  },
};

export const PORTAL_PAYMENT_METHOD_META: Record<
  PortalPaymentMethodKey,
  {
    labelAr: string;
    requiresReceipt: boolean;
    requiresReference: boolean;
    helperAr: string;
  }
> = {
  BANK_TRANSFER: {
    labelAr: "تحويل بنكي",
    requiresReceipt: true,
    requiresReference: true,
    helperAr: "يتطلب إرفاق صورة إيصال التحويل ورقم المرجع البنكي.",
  },
  CASH_WITH_REP: {
    labelAr: "سداد لدى المندوب",
    requiresReceipt: true,
    requiresReference: true,
    helperAr: "يتطلب إرفاق صورة سند القبض الموقّع من المندوب.",
  },
  POS_MADA: {
    labelAr: "شبكة مدى / نقاط البيع",
    requiresReceipt: false,
    requiresReference: true,
    helperAr: "أدخل رقم عملية مدى، ويُفضل إرفاق صورة الإيصال.",
  },
  CERTIFIED_CHEQUE: {
    labelAr: "شيك مصدّق",
    requiresReceipt: true,
    requiresReference: true,
    helperAr: "يتطلب إرفاق صورة واضحة للشيك المصدّق ورقمه.",
  },
};

export const PORTAL_PAYMENT_STATUS_META: Record<
  PortalPaymentStatusKey,
  { labelAr: string; badgeClass: string }
> = {
  PENDING_CONFIRMATION: {
    labelAr: "بانتظار تأكيد الاستلام",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900",
  },
  CONFIRMED: {
    labelAr: "مؤكدة الاستلام",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  REJECTED: {
    labelAr: "مرفوضة",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900",
  },
};

export const PORTAL_SUPPORT_CATEGORIES: Record<
  PortalSupportCategoryKey,
  { labelAr: string; shortAr: string }
> = {
  GENERAL_NOTE: { labelAr: "ملاحظة عامة", shortAr: "ملاحظة عامة" },
  ORDER_INQUIRY: { labelAr: "استفسار عن الطلب", shortAr: "استفسار" },
  MANUFACTURING_COMPLAINT: {
    labelAr: "شكوى بشأن التصنيع",
    shortAr: "شكوى تصنيع",
  },
  SPEC_NOTE: { labelAr: "ملاحظة على المواصفات", shortAr: "مواصفات" },
  DELIVERY_ISSUE: { labelAr: "مشكلة في التسليم", shortAr: "تسليم" },
  DOCUMENTS_ISSUE: { labelAr: "مشكلة في المستندات", shortAr: "مستندات" },
  SUGGESTION: { labelAr: "اقتراح تحسين", shortAr: "اقتراح" },
  OTHER: { labelAr: "شكوى أخرى", shortAr: "أخرى" },
};

export const PORTAL_SUPPORT_STATUS_META: Record<
  PortalSupportStatusKey,
  { labelAr: string; badgeClass: string }
> = {
  NEW: {
    labelAr: "جديدة",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
  },
  IN_REVIEW: {
    labelAr: "قيد المراجعة",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900",
  },
  AWAITING_INFO: {
    labelAr: "بانتظار معلومات",
    badgeClass: "border-purple-300 bg-purple-50 text-purple-900",
  },
  RESOLVED: {
    labelAr: "تمت المعالجة",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  CLOSED: {
    labelAr: "مغلقة",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-700",
  },
};

export const PORTAL_FINISH_VISUAL_PRESETS: Record<
  DoorColorCode,
  {
    sku: string;
    nameAr: string;
    finishTypeAr: string;
    descriptionAr: string;
    baseHex: string;
    grainHex: string;
    highlightHex: string;
    patternKind:
      | "solid_white"
      | "wood_light_oak"
      | "wood_natural_teak"
      | "solid_charcoal"
      | "wood_dark_walnut";
    alternativeFinishIds: DoorColorCode[];
  }
> = {
  snow_white: {
    sku: "WPC-SW01",
    nameAr: "أبيض ثلجي",
    finishTypeAr: "تشطيب سادة مطفي",
    descriptionAr:
      "أبيض معماري نقي ومطفي، يضفي اتساعاً وإشراقاً للغرف والشقق الحديثة ومقاوم للاصفرار.",
    baseHex: "#F7F6F2",
    grainHex: "#E8E5DD",
    highlightHex: "#FFFFFF",
    patternKind: "solid_white",
    alternativeFinishIds: ["light_oak", "charcoal_gray"],
  },
  light_oak: {
    sku: "WPC-LO02",
    nameAr: "بلوط فاتح",
    finishTypeAr: "خشبي — حبيبات البلوط",
    descriptionAr:
      "ملمس خشب البلوط الطبيعي بدرجة دافئة متوازنة تناسب المساحات السكنية والفندقية.",
    baseHex: "#D4B084",
    grainHex: "#B88F5E",
    highlightHex: "#E5C9A3",
    patternKind: "wood_light_oak",
    alternativeFinishIds: ["natural_teak", "snow_white"],
  },
  natural_teak: {
    sku: "WPC-NT03",
    nameAr: "ساج طبيعي",
    finishTypeAr: "خشبي — عروق الساج",
    descriptionAr:
      "عروق خشب الساج الطبيعي الفاخر بدرجة عسلية غنية، مثالي للمجالس والمكاتب والمداخل.",
    baseHex: "#A06B3E",
    grainHex: "#7D4E26",
    highlightHex: "#BE8857",
    patternKind: "wood_natural_teak",
    alternativeFinishIds: ["light_oak", "charcoal_gray"],
  },
  charcoal_gray: {
    sku: "WPC-CG04",
    nameAr: "رمادي فحمي",
    finishTypeAr: "تشطيب سادة داكن",
    descriptionAr:
      "درجة رمادي فحمي عصري هادئ للمكاتب الإدارية والتصاميم المعمارية المعاصرة.",
    baseHex: "#464B52",
    grainHex: "#31353B",
    highlightHex: "#626870",
    patternKind: "solid_charcoal",
    alternativeFinishIds: ["snow_white", "natural_teak"],
  },
  dark_walnut: {
    sku: "WPC-DW05",
    nameAr: "جوز داكن",
    finishTypeAr: "خشبي — خطوط الجوز الداكن",
    descriptionAr:
      "درجة جوز داكن عميقة بطابع كلاسيكي فاخر للمشاريع المتميزة والأجنحة الخاصة.",
    baseHex: "#4E3424",
    grainHex: "#321F14",
    highlightHex: "#6D4B37",
    patternKind: "wood_dark_walnut",
    alternativeFinishIds: ["natural_teak", "light_oak", "charcoal_gray"],
  },
};

export const PORTAL_MODEL_LABELS_AR: Record<DoorModelCode, string> = {
  FLAT: "سادة (FLAT)",
  "LINE-H": "خطوط أفقية (LINE-H)",
  "GLASS-S": "شريحة زجاج (GLASS-S)",
};

export const PORTAL_LOCK_LABELS_AR: Record<string, string> = {
  standard: "قفل قياسي داخلي",
  privacy: "قفل خصوصية دوّار",
  special_heavy: "قفل خدمة شاقة مغناطيسي",
};

export const PORTAL_FRAME_LABELS_AR: Record<string, string> = {
  with_frame: "مع حلق WPC كامل",
  without_frame: "درفة فقط بدون حلق",
};

export const PORTAL_ARCHITRAVE_LABELS_AR: Record<string, string> = {
  both_sides: "براويز للجهتين",
  one_side: "برواز لجهة واحدة",
  none: "بدون براويز",
};

export const ALLOWED_RECEIPT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export const ALLOWED_SUPPORT_PHOTO_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_SUPPORT_PHOTOS = 4;
