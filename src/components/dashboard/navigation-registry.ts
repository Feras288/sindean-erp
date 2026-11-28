export type NavSectionKey =
  | "command"
  | "commercial"
  | "production"
  | "supply_finance"
  | "governance"
  | "external";

export type DetailedNavIconName =
  | "layout-dashboard"
  | "git-branch"
  | "clipboard-list"
  | "sliders"
  | "file-check"
  | "shield-check"
  | "git-compare"
  | "printer"
  | "layers"
  | "factory"
  | "scan-line"
  | "badge-check"
  | "clock-alert"
  | "boxes"
  | "credit-card"
  | "truck"
  | "bar-chart"
  | "book-open"
  | "scale"
  | "users-round"
  | "bell"
  | "scroll-text"
  | "settings"
  | "store"
  | "radar";

export interface NavSectionMeta {
  key: NavSectionKey;
  labelAr: string;
  shortLabelAr: string;
  defaultOpen: boolean;
}

export const NAV_SECTIONS: NavSectionMeta[] = [
  {
    key: "command",
    labelAr: "القيادة وسير العمل",
    shortLabelAr: "القيادة",
    defaultOpen: true,
  },
  {
    key: "commercial",
    labelAr: "المبيعات والطلبات والهندسة",
    shortLabelAr: "المبيعات",
    defaultOpen: true,
  },
  {
    key: "production",
    labelAr: "التصنيع والمحطات والجودة",
    shortLabelAr: "التصنيع",
    defaultOpen: true,
  },
  {
    key: "supply_finance",
    labelAr: "المخزون والمالية والتسليم",
    shortLabelAr: "المالية والمخزون",
    defaultOpen: true,
  },
  {
    key: "governance",
    labelAr: "الكتالوج والحوكمة والنظام",
    shortLabelAr: "الحوكمة",
    defaultOpen: true,
  },
  {
    key: "external",
    labelAr: "البوابات والتتبع الخارجي",
    shortLabelAr: "البوابات",
    defaultOpen: false,
  },
];

export interface SidebarNavItem {
  id: string;
  labelAr: string;
  group: "core" | "operations" | "business" | "system";
  section: NavSectionKey;
  screenCode: string;
  href: string | null;
  implemented: boolean;
  iconName:
    | "home"
    | "orders"
    | "cpq"
    | "production"
    | "quality"
    | "inventory"
    | "delivery"
    | "finance"
    | "reports"
    | "settings";
  detailedIcon: DetailedNavIconName;
  descriptionAr: string;
  keywordsAr: string[];
  badgeKey?: "decisions" | "bottleneck" | "inventory" | "payments";
}

/**
 * Central Production Navigation Registry for SINDEAN Internal Platform.
 * Single source of truth powering SindeanAppShell sidebar, mobile drawer,
 * and Global Command Palette (Ctrl+K) across all ERP / MES / CPQ screens.
 */
export const EXECUTIVE_NAV_REGISTRY: SidebarNavItem[] = [
  {
    id: "dashboard",
    labelAr: "لوحة التحكم التنفيذية",
    group: "core",
    section: "command",
    screenCode: "02-dashboard",
    href: "/dashboard",
    implemented: true,
    iconName: "home",
    detailedIcon: "layout-dashboard",
    descriptionAr: "مؤشرات الأداء الحية، القرارات العاجلة، ومزامنة الأقسام الستة",
    keywordsAr: ["الرئيسية", "داشبورد", "مدير المصنع", "kpi", "dashboard"],
  },
  {
    id: "workflow",
    labelAr: "سير العمل والمهام",
    group: "operations",
    section: "command",
    screenCode: "25-workflow",
    href: "/workflow",
    implemented: true,
    iconName: "production",
    detailedIcon: "git-branch",
    descriptionAr: "تنسيق الأقسام، المهام المفتوحة، الموانع، وخريطة العمليات",
    keywordsAr: ["المهام", "الموانع", "سير العمل", "workflow", "blockers"],
  },
  {
    id: "orders",
    labelAr: "قائمة الطلبات",
    group: "core",
    section: "commercial",
    screenCode: "05-orders",
    href: "/orders",
    implemented: true,
    iconName: "orders",
    detailedIcon: "clipboard-list",
    descriptionAr: "استعراض جميع الطلبات، المشاهد المحفوظة، والتصفية المتقدمة",
    keywordsAr: ["الطلبات", "المبيعات", "orders", "ord"],
    badgeKey: "decisions",
  },
  {
    id: "cpq",
    labelAr: "تصميم وتكوين الأبواب",
    group: "core",
    section: "commercial",
    screenCode: "03-configurator",
    href: "/configurator",
    implemented: true,
    iconName: "cpq",
    detailedIcon: "sliders",
    descriptionAr: "معالج CPQ لتكوين أبواب WPC وحساب التسعير المتدرج",
    keywordsAr: ["تكوين", "تصميم", "معالج", "طلب جديد", "cpq", "configurator"],
  },
  {
    id: "order-review",
    labelAr: "مراجعة الطلب وإرساله",
    group: "core",
    section: "commercial",
    screenCode: "04-order-review",
    href: "/order-review",
    implemented: true,
    iconName: "orders",
    detailedIcon: "file-check",
    descriptionAr: "مراجعة المسودة النهائية، الضريبة، المرفقات، والإرسال للاعتماد",
    keywordsAr: ["مراجعة", "إرسال", "مسودة", "review", "submit"],
  },
  {
    id: "approval",
    labelAr: "المراجعة والاعتماد",
    group: "core",
    section: "commercial",
    screenCode: "07-approval",
    href: "/approval",
    implemented: true,
    iconName: "quality",
    detailedIcon: "shield-check",
    descriptionAr: "الاعتماد الفني، احتساب BOM، وتوليد معرفات الأبواب الفردية",
    keywordsAr: ["اعتماد", "موافقة", "bom", "approval"],
    badgeKey: "decisions",
  },
  {
    id: "revisions",
    labelAr: "مراجعات المواصفات (ECM)",
    group: "core",
    section: "commercial",
    screenCode: "08-revision",
    href: "/revisions",
    implemented: true,
    iconName: "orders",
    detailedIcon: "git-compare",
    descriptionAr: "إدارة التغييرات الهندسية بعد الاعتماد ومقارنة الإصدارات",
    keywordsAr: ["تعديل", "مراجعة هندسية", "ecm", "revision", "spec"],
  },
  {
    id: "documents",
    labelAr: "المستندات وملصقات QR",
    group: "operations",
    section: "commercial",
    screenCode: "09-documents",
    href: "/documents",
    implemented: true,
    iconName: "orders",
    detailedIcon: "printer",
    descriptionAr: "طباعة أوامر التشغيل، ملصقات QR الحرارية، صرف المواد، وكشوف الحساب",
    keywordsAr: ["طباعة", "مستندات", "ملصقات", "qr", "باركود", "documents"],
  },
  {
    id: "work-orders",
    labelAr: "أوامر التشغيل والدفعات",
    group: "operations",
    section: "production",
    screenCode: "24-work-orders",
    href: "/work-orders",
    implemented: true,
    iconName: "orders",
    detailedIcon: "layers",
    descriptionAr: "تخطيط الدفعات، بوابة الإطلاق العشرية، وجاهزية المواد",
    keywordsAr: ["أمر تشغيل", "دفعات", "إطلاق", "work order", "wo"],
  },
  {
    id: "production",
    labelAr: "لوحة قيادة الإنتاج",
    group: "operations",
    section: "production",
    screenCode: "10-production-board",
    href: "/production-board",
    implemented: true,
    iconName: "production",
    detailedIcon: "factory",
    descriptionAr: "مراقبة المحطات الخمس الحية، الاختناقات، ووضع شاشة الحائط",
    keywordsAr: ["الإنتاج", "المحطات", "الحائط", "mes", "production", "wallboard"],
    badgeKey: "bottleneck",
  },
  {
    id: "station",
    labelAr: "شاشة المحطة (مسح QR)",
    group: "operations",
    section: "production",
    screenCode: "11-station",
    href: "/station",
    implemented: true,
    iconName: "production",
    detailedIcon: "scan-line",
    descriptionAr: "طرفية العامل لمسح الباركود، البدء والإيقاف، وإتمام المحطات",
    keywordsAr: ["محطة", "القص", "التلبيس", "مسح", "عامل", "station", "scanner"],
  },
  {
    id: "quality",
    labelAr: "فحص الجودة وإعادة العمل",
    group: "operations",
    section: "production",
    screenCode: "12-quality",
    href: "/quality",
    implemented: true,
    iconName: "quality",
    detailedIcon: "badge-check",
    descriptionAr: "بوابة فحص الجودة النهائي المستقلة، العيوب، وخطط إعادة العمل",
    keywordsAr: ["جودة", "فحص", "إعادة عمل", "عيوب", "qc", "quality"],
  },
  {
    id: "delays",
    labelAr: "المتأخرات والركود",
    group: "operations",
    section: "production",
    screenCode: "13-delays",
    href: "/delays",
    implemented: true,
    iconName: "production",
    detailedIcon: "clock-alert",
    descriptionAr: "تجاوزات الزمن، الأبواب الراكدة بلا مسح، والخريطة الحرارية",
    keywordsAr: ["متأخرات", "راكد", "تجاوز", "تأخير", "delays", "stale"],
    badgeKey: "bottleneck",
  },
  {
    id: "inventory",
    labelAr: "المخزون والمواد",
    group: "operations",
    section: "supply_finance",
    screenCode: "14-inventory",
    href: "/inventory",
    implemented: true,
    iconName: "inventory",
    detailedIcon: "boxes",
    descriptionAr: "أرصدة المواد وأفلام التشطيب، الحجوزات، وأوامر الصرف والجرد",
    keywordsAr: ["مخزون", "مواد", "مستودع", "أفلام", "صرف", "inventory", "stock"],
    badgeKey: "inventory",
  },
  {
    id: "finance",
    labelAr: "المدفوعات والتحصيلات",
    group: "business",
    section: "supply_finance",
    screenCode: "15-payments",
    href: "/payments",
    implemented: true,
    iconName: "finance",
    detailedIcon: "credit-card",
    descriptionAr: "تأكيد الدفعات، الذمم، كشوف الحساب، وحجز إذن التسليم",
    keywordsAr: ["مالية", "مدفوعات", "تحصيل", "دفعات", "حساب", "payments", "finance"],
    badgeKey: "payments",
  },
  {
    id: "delivery",
    labelAr: "إذن التسليم والشحن",
    group: "operations",
    section: "supply_finance",
    screenCode: "16-delivery",
    href: "/delivery",
    implemented: true,
    iconName: "delivery",
    detailedIcon: "truck",
    descriptionAr: "إصدار إذن التسليم، تحميل الأبواب بالباركود، والتسليم الميداني POD",
    keywordsAr: ["تسليم", "شحن", "سائق", "إذن تسليم", "delivery", "pod"],
  },
  {
    id: "reports",
    labelAr: "التقارير والتحليلات",
    group: "business",
    section: "supply_finance",
    screenCode: "22-reports",
    href: "/reports",
    implemented: true,
    iconName: "reports",
    detailedIcon: "bar-chart",
    descriptionAr: "ذكاء الأعمال، زمن الدورة، كفاءة المحطات، والهالك والمبيعات",
    keywordsAr: ["تقارير", "تحليلات", "إحصائيات", "bi", "reports", "analytics"],
  },
  {
    id: "catalog-studio",
    labelAr: "الكتالوج والمنتجات",
    group: "business",
    section: "governance",
    screenCode: "16-catalog",
    href: "/catalog-studio",
    implemented: true,
    iconName: "cpq",
    detailedIcon: "book-open",
    descriptionAr: "إدارة الموديلات، التشطيبات، معادلات BOM، ومصفوفة التوافق",
    keywordsAr: ["كتالوج", "منتجات", "موديلات", "أسعار", "catalog", "bom"],
  },
  {
    id: "rules-studio",
    labelAr: "القواعد والمحطات",
    group: "system",
    section: "governance",
    screenCode: "17-rules",
    href: "/rules",
    implemented: true,
    iconName: "settings",
    detailedIcon: "scale",
    descriptionAr: "محرر قواعد التحقق المرئي، أسباب الجودة، وسياسات المحطات",
    keywordsAr: ["قواعد", "شروط", "محطات", "اختبار", "rules"],
  },
  {
    id: "users",
    labelAr: "المستخدمون والأدوار",
    group: "system",
    section: "governance",
    screenCode: "18-users",
    href: "/users",
    implemented: true,
    iconName: "settings",
    detailedIcon: "users-round",
    descriptionAr: "إدارة الحسابات، مصفوفة الصلاحيات RBAC، وربط العمال بالمحطات",
    keywordsAr: ["مستخدمين", "أدوار", "صلاحيات", "أمان", "users", "iam", "rbac"],
  },
  {
    id: "notifications",
    labelAr: "الإشعارات وقوالب واتساب",
    group: "system",
    section: "governance",
    screenCode: "19-notifications",
    href: "/notifications",
    implemented: true,
    iconName: "settings",
    detailedIcon: "bell",
    descriptionAr: "مركز التنبيهات، محرر قوالب واتساب، وسجل محاولات الإرسال",
    keywordsAr: ["إشعارات", "واتساب", "تنبيهات", "قوالب", "notifications", "whatsapp"],
  },
  {
    id: "audit",
    labelAr: "سجل التدقيق المركزي",
    group: "system",
    section: "governance",
    screenCode: "23-audit",
    href: "/audit",
    implemented: true,
    iconName: "quality",
    detailedIcon: "scroll-text",
    descriptionAr: "سجل التغييرات غير القابل للحذف، المقارنة قبل/بعد، والتتبع",
    keywordsAr: ["تدقيق", "أثر", "سجل", "تاريخ", "audit", "log"],
  },
  {
    id: "settings",
    labelAr: "إعدادات المصنع",
    group: "system",
    section: "governance",
    screenCode: "24-settings",
    href: "/settings",
    implemented: true,
    iconName: "settings",
    detailedIcon: "settings",
    descriptionAr: "هوية المصنع، الورديات، سياسات الضريبة، والنسخ الاحتياطي",
    keywordsAr: ["إعدادات", "نظام", "ضبط", "مصنع", "settings", "config"],
  },
  {
    id: "portal",
    labelAr: "بوابة الموزع والعميل",
    group: "business",
    section: "external",
    screenCode: "20-portal",
    href: "/portal",
    implemented: true,
    iconName: "home",
    detailedIcon: "store",
    descriptionAr: "بوابة الخدمة الذاتية المعزولة للموزعين والعملاء المباشرين",
    keywordsAr: ["بوابة", "موزع", "عميل", "portal", "dealer"],
  },
  {
    id: "public-tracking",
    labelAr: "تتبع الطلب العام",
    group: "business",
    section: "external",
    screenCode: "21-tracking",
    href: "/track?t=DEMO-VALID-0042&demo=1",
    implemented: true,
    iconName: "delivery",
    detailedIcon: "radar",
    descriptionAr: "صفحة التتبع العامة لرحلة الطلب عبر رابط آمن بدون تسجيل دخول",
    keywordsAr: ["تتبع", "رابط عام", "توصيل", "track", "tracking"],
  },
];
