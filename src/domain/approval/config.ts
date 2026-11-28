import type {
  ApprovalOrderStatus,
  ApprovalRoleKey,
} from "./types";

/**
 * Centralized editable factory simulation rules for Screen 07 (Review & Approval).
 * Explicitly illustrative for demo/planning — NOT final CNC manufacturing tolerances.
 */
export const APPROVAL_BOM_RULES = {
  locksPerDoor: 1,
  hingesPerDoorStandard: 4,
  hingesPerTallDoor: 4, // Reference Section 13 baseline: 4 hinges/door (overrideable in settings)
  architravesBothSidesPerDoor: 5, // Reference Section 13: 5 architrave pcs/door
  architravesOneSidePerDoor: 3,
  rubberMetersPerDoor: 6, // Reference Section 13: 6 meters rubber seal/door
} as const;

export const APPROVAL_DEFAULT_WASTE_RATES: Record<string, number> = {
  "MAT-LOCK-STD": 0,
  "MAT-HINGE-HD": 0,
  "MAT-ARCH-WPC": 0.08, // 8% architrave cutting waste -> 100 base + 8 waste = 108 pcs on 20 doors
  "MAT-RUBBER-SEAL": 0.05, // 5% rubber seal waste -> 120m base + 6m waste = 126m on 20 doors
};

export const APPROVAL_ROLE_META: Record<
  ApprovalRoleKey,
  {
    key: ApprovalRoleKey;
    titleAr: string;
    actorName: string;
    queueDescriptionAr: string;
    canStartReview: boolean;
    canForwardToApproval: boolean;
    canRequestCorrection: boolean;
    canApproveFinal: boolean;
    canRejectFinal: boolean;
  }
> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    queueDescriptionAr:
      "قائمة قرارات الاعتماد النهائي (يظهر الطلب للاعتماد فقط بعد استيفاء مراجعة المنسق).",
    canStartReview: false,
    canForwardToApproval: false,
    canRequestCorrection: false,
    canApproveFinal: true,
    canRejectFinal: true,
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorName: "أ. ريم الشهري",
    queueDescriptionAr:
      "قائمة المراجعة الفنية للطلبات المرسلة وقيد المراجعة تمهيداً لإحالتها لمدير المصنع.",
    canStartReview: true,
    canForwardToApproval: true,
    canRequestCorrection: true,
    canApproveFinal: false,
    canRejectFinal: false,
  },
};

export const APPROVAL_STATUS_META: Record<
  ApprovalOrderStatus,
  {
    labelAr: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  SUBMITTED: {
    labelAr: "مرسل",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    dotClass: "bg-sky-500",
  },
  IN_REVIEW: {
    labelAr: "قيد المراجعة",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900",
    dotClass: "bg-indigo-500",
  },
  CORRECTION_REQUIRED: {
    labelAr: "مطلوب تصحيح",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-950",
    dotClass: "bg-orange-500",
  },
  AWAITING_APPROVAL: {
    labelAr: "بانتظار الاعتماد",
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950",
    dotClass: "bg-amber-500",
  },
  APPROVED: {
    labelAr: "معتمد",
    badgeClass: "border-emerald-400 bg-emerald-100 text-emerald-950",
    dotClass: "bg-emerald-600",
  },
  REJECTED: {
    labelAr: "مرفوض",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-950",
    dotClass: "bg-rose-600",
  },
};

export const CORRECTION_ISSUE_TYPES = [
  "تعارض مقاسات خارج النطاق المسموح",
  "تعارض اللون مع الموديل المختار",
  "نقص بيانات العميل أو المرفقات الميدانية",
  "ملاحظة مالية أو دفعة مقدمة تحتاج توضيحاً",
  "مراجعة مواصفات الحلق والبراويز والأقفال",
] as const;

export const APPROVAL_NAV_REGISTRY = [
  { id: "01-login", labelAr: "تسجيل الدخول", href: "/login", implemented: true },
  { id: "02-dashboard", labelAr: "لوحة مدير المصنع", href: "/dashboard", implemented: true },
  { id: "03-configurator", labelAr: "معالج تكوين الأبواب", href: "/configurator", implemented: true },
  { id: "04-order-review", labelAr: "مراجعة الطلب وإرساله", href: "/order-review", implemented: true },
  { id: "05-orders", labelAr: "قائمة الطلبات", href: "/orders", implemented: true },
  { id: "06-order-detail", labelAr: "تفاصيل الطلب 360°", href: "/order-detail", implemented: true },
  { id: "07-approval", labelAr: "المراجعة والاعتماد", href: "/approval", implemented: true },
  { id: "08-revision", labelAr: "إدارة المراجعات والتعديلات", href: "/revisions", implemented: true },
  { id: "09-documents", labelAr: "المستندات والطباعة", href: "/documents", implemented: true },
  { id: "10-production-board", labelAr: "لوحة الإنتاج والمحطات", href: "/production-board", implemented: true },
  { id: "11-station", labelAr: "شاشة المحطة (مسح QR)", href: "/station", implemented: true },
  { id: "12-quality", labelAr: "الجودة وإعادة العمل", href: "/quality", implemented: true },
  { id: "13-delays", labelAr: "المتأخرات والراكد", href: "/delays", implemented: true },
  { id: "14-inventory", labelAr: "المخزون والمواد", href: "/inventory", implemented: true },
  { id: "15-payments", labelAr: "المدفوعات والتحصيلات", href: "/payments", implemented: true },
  { id: "16-delivery", labelAr: "إذن التسليم والشحن", href: "/delivery", implemented: true },
  { id: "16-catalog", labelAr: "الكتالوج والمنتجات", href: "/catalog-studio", implemented: true },
  { id: "17-rules", labelAr: "القواعد والمحطات", href: "/rules", implemented: true },
  { id: "18-users", labelAr: "المستخدمون والأدوار", href: "/users", implemented: true },
  { id: "19-notifications", labelAr: "الإشعارات وواتساب", href: "/notifications", implemented: true },
  { id: "20-portal", labelAr: "بوابة الموزع والعميل", href: "/portal", implemented: true },
  { id: "21-tracking", labelAr: "التتبع العام للطلبات", href: "/track?t=DEMO-VALID-0042&demo=1", implemented: true },
  { id: "22-reports", labelAr: "التقارير والتحليلات", href: "/reports", implemented: true },
  { id: "23-audit", labelAr: "سجل التدقيق المركزي", href: "/audit", implemented: true },
  { id: "24-work-orders", labelAr: "أوامر التشغيل", href: "/work-orders", implemented: true },
  { id: "24-settings", labelAr: "إعدادات المصنع", href: "/settings", implemented: true },
  { id: "25-workflow", labelAr: "إدارة ومراقبة سير العمل", href: "/workflow", implemented: true },
] as const;
