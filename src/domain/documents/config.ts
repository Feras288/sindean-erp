import type {
  DocumentRoleKey,
  DocumentStatusKey,
  DocumentTabKey,
  LabelSizeKey,
  MaterialIssueStatusKey,
} from "./types";

export const SINDEAN_FACTORY_IDENTITY = {
  nameAr: "مصنع سنديان لأبواب WPC",
  nameEn: "SINDEAN WPC DOORS FACTORY",
  locationAr: "الرياض — المملكة العربية السعودية",
  commercialRegHintAr: "وثيقة تشغيلية داخلية — مصنع سنديان (الرياض)",
} as const;

export const DELIVERY_PERMIT_BLOCKED_MESSAGE_AR =
  "يُتاح بعد السداد الكامل وجاهزية كل الأبواب." as const;

export const HISTORICAL_WATERMARK_AR =
  "نسخة تاريخية — ليست مرجع التشغيل الحالي" as const;

export const MATERIAL_ISSUE_DISCLAIMER_AR =
  "هذا المستند أمر صرف، ولا يُعد إثباتاً لتنفيذ الصرف قبل استكمال إجراءات المستودع." as const;

export const NON_ZATCA_STATEMENT_NOTICE_AR =
  "هذا المستند كشف حساب تجاري لمتابعة الرصيد والدفعات فقط، وليس فاتورة ضريبية إلكترونية معتمدة لدى هيئة الزكاة والضريبة والجمارك (ZATCA)." as const;

/**
 * Centralized editable physical label presets in real CSS millimeters (mm).
 * A4 printable area = 210mm x 297mm.
 */
export interface LabelSizePreset {
  key: LabelSizeKey;
  widthMm: number;
  heightMm: number;
  labelAr: string;
  shortLabelAr: string;
  qrMm: number;
  a4Cols: number;
  a4Rows: number;
  perA4Page: number;
  a4GapMm: number;
  a4MarginMm: number;
  doorIdFontPt: number;
  metaFontPt: number;
  paddingMm: number;
  compact: boolean;
}

export const LABEL_SIZE_PRESETS: Record<LabelSizeKey, LabelSizePreset> = {
  "50x30": {
    key: "50x30",
    widthMm: 50,
    heightMm: 30,
    labelAr: "50 × 30 مم (صغير)",
    shortLabelAr: "50×30 مم",
    qrMm: 18,
    a4Cols: 3, // 3 * 50 + 2 * 6 + 2 * 12 = 186mm <= 210mm
    a4Rows: 8, // 8 * 30 + 7 * 4 + 2 * 12 = 292mm <= 297mm
    perA4Page: 24,
    a4GapMm: 4,
    a4MarginMm: 10,
    doorIdFontPt: 9.5,
    metaFontPt: 6.2,
    paddingMm: 2,
    compact: true,
  },
  "70x40": {
    key: "70x40",
    widthMm: 70,
    heightMm: 40,
    labelAr: "70 × 40 مم (قياسي — افتراضي)",
    shortLabelAr: "70×40 مم",
    qrMm: 26,
    a4Cols: 2, // 2 * 70 + 8 + 20 = 168mm <= 210mm
    a4Rows: 6, // 6 * 40 + 5 * 5 + 20 = 285mm <= 297mm
    perA4Page: 12,
    a4GapMm: 5,
    a4MarginMm: 10,
    doorIdFontPt: 12.5,
    metaFontPt: 7.4,
    paddingMm: 3,
    compact: false,
  },
  "100x50": {
    key: "100x50",
    widthMm: 100,
    heightMm: 50,
    labelAr: "100 × 50 مم (كبير — عالي الوضوح)",
    shortLabelAr: "100×50 مم",
    qrMm: 34,
    a4Cols: 2, // 2 * 100 + 2 + 8 = 210mm -> fits cleanly with 4mm margin & 2mm gap
    a4Rows: 5, // 5 * 50 + 4 * 5 + 16 = 286mm <= 297mm
    perA4Page: 10,
    a4GapMm: 3,
    a4MarginMm: 4,
    doorIdFontPt: 15.5,
    metaFontPt: 8.8,
    paddingMm: 4,
    compact: false,
  },
};

export const DOCUMENT_5_STATIONS = [
  { step: 1, code: "CLADDING", labelAr: "التلبيس", refMinutes: 14 },
  { step: 2, code: "CUTTING", labelAr: "القص", refMinutes: 12 },
  { step: 3, code: "AUTO_LINE", labelAr: "الخط الآلي", refMinutes: 18 },
  { step: 4, code: "FRAMES", labelAr: "الحلوق والبراويز", refMinutes: 15 },
  { step: 5, code: "PACKAGING", labelAr: "التغليف", refMinutes: 10 },
] as const;

export const DOCUMENT_INDEPENDENT_QC = {
  code: "QUALITY_CHECK",
  labelAr: "فحص الجودة النهائي",
  noteAr: "مرحلة تحقق مستقلة بعد التغليف — وليست محطة إنتاج سادسة داخل المسار الخماسي.",
} as const;

export const DOCUMENT_TAB_META: Record<
  DocumentTabKey,
  {
    key: DocumentTabKey;
    labelAr: string;
    shortLabelAr: string;
    paperBadgeAr: string;
    descriptionAr: string;
  }
> = {
  work_order: {
    key: "work_order",
    labelAr: "أمر التشغيل",
    shortLabelAr: "أمر التشغيل",
    paperBadgeAr: "A4 عمودي",
    descriptionAr:
      "مستند التصنيع المرجعي للورشة متضمناً البنود، معرفات جميع الأبواب، الرسومات الهندسية، ومسار المحطات الخمس.",
  },
  qr_labels: {
    key: "qr_labels",
    labelAr: "ملصقات QR",
    shortLabelAr: "ملصقات QR",
    paperBadgeAr: "A4 / حراري mm",
    descriptionAr:
      "ملصقات تتبع فردية قابلة للمسح لكل وحدة باب بمقاسات فعلية بالمليمتر (50×30، 70×40، 100×50).",
  },
  material_issue: {
    key: "material_issue",
    labelAr: "أمر صرف المواد",
    shortLabelAr: "صرف المواد",
    paperBadgeAr: "A4 عمودي",
    descriptionAr:
      "أمر صرف مواد خام مشتق من BOM اللقطة المعتمدة مع نسب الهالك والنقص وخانات التوقيع (لا يخصم المخزون بالطباعة).",
  },
  account_statement: {
    key: "account_statement",
    labelAr: "كشف الحساب",
    shortLabelAr: "كشف الحساب",
    paperBadgeAr: "A4 عمودي",
    descriptionAr:
      "كشف حساب تجاري يوضح البنود المعتمدة وضريبة 15% والدفعات المؤكدة والمعلقة والرصيد المتبقي (ليس فاتورة ZATCA).",
  },
};

export interface DocumentRolePermission {
  key: DocumentRoleKey;
  titleAr: string;
  actorName: string;
  focusSummaryAr: string;
  allowedTabs: DocumentTabKey[];
  defaultTab: DocumentTabKey;
  canViewFinancials: boolean;
  canViewDeliveryPermit: boolean;
  canImportJson: boolean;
}

export const DOCUMENT_ROLE_META: Record<DocumentRoleKey, DocumentRolePermission> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    actorName: "م. عبدالكريم السديري",
    focusSummaryAr: "صلاحية شاملة لاستعراض وطباعة جميع المستندات التشغيلية والمالية ومتابعة أهلية إذن التسليم.",
    allowedTabs: ["work_order", "qr_labels", "material_issue", "account_statement"],
    defaultTab: "work_order",
    canViewFinancials: true,
    canViewDeliveryPermit: true,
    canImportJson: true,
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    actorName: "م. راشد القحطاني",
    focusSummaryAr: "يركز على أوامر التشغيل وملصقات تتبع QR للأبواب وأوامر صرف المواد (بدون بيانات مالية حساسة).",
    allowedTabs: ["work_order", "qr_labels", "material_issue"],
    defaultTab: "work_order",
    canViewFinancials: false,
    canViewDeliveryPermit: true,
    canImportJson: true,
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    actorName: "أ. ريم الشهري",
    focusSummaryAr: "استعراض وطباعة مستندات الطلبات المعتمدة ومتابعة جاهزية التسليم وكشف الحساب مع العملاء.",
    allowedTabs: ["work_order", "qr_labels", "material_issue", "account_statement"],
    defaultTab: "work_order",
    canViewFinancials: true,
    canViewDeliveryPermit: true,
    canImportJson: true,
  },
  warehouse_manager: {
    key: "warehouse_manager",
    titleAr: "مسؤول المستودع",
    actorName: "أ. فهد المطيري",
    focusSummaryAr: "يركز على أمر صرف المواد والكميات المخصصة والنقص وملصقات التغليف (بدون الأسعار التجارية).",
    allowedTabs: ["material_issue", "qr_labels"],
    defaultTab: "material_issue",
    canViewFinancials: false,
    canViewDeliveryPermit: false,
    canImportJson: false,
  },
  finance_officer: {
    key: "finance_officer",
    titleAr: "مسؤول المالية",
    actorName: "أ. سارة العجلان",
    focusSummaryAr: "يركز على كشف الحساب وسجل الدفعات المؤكدة والمعلقة والتحقق من شرط السداد الكامل لإذن التسليم.",
    allowedTabs: ["account_statement"],
    defaultTab: "account_statement",
    canViewFinancials: true,
    canViewDeliveryPermit: true,
    canImportJson: false,
  },
};

export const DOCUMENT_STATUS_META: Record<
  DocumentStatusKey,
  { labelAr: string; badgeClass: string; printBadgeText: string }
> = {
  READY_TO_PRINT: {
    labelAr: "جاهز للطباعة",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    printBadgeText: "جاهز للطباعة — ساري",
  },
  HISTORICAL_SNAPSHOT: {
    labelAr: "نسخة تاريخية",
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950",
    printBadgeText: "نسخة تاريخية للأرشفة فقط",
  },
  INCOMPLETE_DATA: {
    labelAr: "يحتاج إلى استكمال بيانات",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950",
    printBadgeText: "بيانات غير مكتملة — غير معتمد",
  },
  PREVIEW_DRAFT: {
    labelAr: "مسودة معاينة",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
    printBadgeText: "مسودة معاينة غير نهائية",
  },
  SUPERSEDED: {
    labelAr: "مستبدل بنسخة أحدث",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-700",
    printBadgeText: "مستند مستبدل",
  },
};

export const MATERIAL_ISSUE_STATUS_META: Record<
  MaterialIssueStatusKey,
  { labelAr: string; badgeClass: string }
> = {
  CREATED: {
    labelAr: "تم إنشاء الأمر",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
  },
  AWAITING_EXECUTION: {
    labelAr: "بانتظار التنفيذ",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
  },
  NEEDS_MATERIALS: {
    labelAr: "يحتاج إلى استكمال مواد",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950",
  },
  PARTIALLY_ISSUED: {
    labelAr: "مصروف جزئياً",
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950",
  },
  FULLY_ISSUED: {
    labelAr: "مصروف بالكامل",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
};

export const DOCUMENTS_NAV_REGISTRY = [
  { id: "02-dashboard", labelAr: "لوحة المدير", href: "/dashboard", implemented: true },
  { id: "03-configurator", labelAr: "تكوين الأبواب", href: "/configurator", implemented: true },
  { id: "04-order-review", labelAr: "مراجعة الطلب", href: "/order-review", implemented: true },
  { id: "05-orders", labelAr: "قائمة الطلبات", href: "/orders", implemented: true },
  { id: "06-order-detail", labelAr: "تفاصيل الطلب 360°", href: "/orders/ORD-2026-0042", implemented: true },
  { id: "07-approval", labelAr: "المراجعة والاعتماد", href: "/approval", implemented: true },
  { id: "08-revision", labelAr: "المراجعات (ECM)", href: "/revisions", implemented: true },
  { id: "09-documents", labelAr: "المستندات والطباعة", href: "/documents", implemented: true },
  { id: "24-work-orders", labelAr: "أوامر التشغيل", href: "/work-orders", implemented: true },
  { id: "10-production-board", labelAr: "الإنتاج والمحطات", href: "/production-board", implemented: true },
  { id: "11-station", labelAr: "شاشة المحطة (11)", href: "/station", implemented: true },
  { id: "12-quality", labelAr: "الجودة وإعادة العمل (12)", href: "/quality", implemented: true },
  { id: "13-delays", labelAr: "المتأخرات والراكد (13)", href: "/delays", implemented: true },
  { id: "14-inventory", labelAr: "المخزون والمواد (14)", href: "/inventory", implemented: true },
  { id: "15-payments", labelAr: "المدفوعات والتحصيلات (15)", href: "/payments", implemented: true },
  { id: "16-delivery", labelAr: "إذن التسليم والشحن (16)", href: "/delivery", implemented: true },
  { id: "16-catalog", labelAr: "الكتالوج والمنتجات وقواعد التصنيع", href: "/catalog-studio", implemented: true },
  { id: "17-rules", labelAr: "محرر القواعد والمحطات (17)", href: "/rules", implemented: true },
  { id: "18-users", labelAr: "المستخدمون والأدوار (18)", href: "/users", implemented: true },
  { id: "19-notifications", labelAr: "الإشعارات وقوالب واتساب (19)", href: "/notifications", implemented: true },
  { id: "20-portal", labelAr: "بوابة الموزع والعميل (20)", href: "/portal", implemented: true },
  { id: "21-tracking", labelAr: "تتبع الطلب العام (21)", href: "/track?t=DEMO-VALID-0042&demo=1", implemented: true },
  { id: "22-reports", labelAr: "التقارير والتحليلات (22)", href: "/reports", implemented: true },
  { id: "23-audit", labelAr: "سجل التدقيق المركزي (23)", href: "/audit", implemented: true },
  { id: "24-settings", labelAr: "إعدادات المصنع العامة (24)", href: "/settings", implemented: true },
  { id: "25-workflow", labelAr: "إدارة ومراقبة سير العمل (25)", href: "/workflow", implemented: true },
] as const;

/**
 * Canonical cross-screen deep-link builder into Screen 09 (/documents).
 * Used by Screens 06, 07, 08, 24 (and upcoming Screens 10-14).
 */
export function buildDocumentsCenterUrl(params: {
  orderId: string;
  doc?: DocumentTabKey;
  spec?: string | null;
  role?: DocumentRoleKey | null;
}): string {
  const sp = new URLSearchParams();
  sp.set("orderId", params.orderId.trim());
  if (params.doc) sp.set("doc", params.doc);
  if (params.spec && params.spec.trim()) sp.set("spec", params.spec.trim());
  if (params.role) sp.set("role", params.role);
  return `/documents?${sp.toString()}`;
}
