import type {
  DisableReasonCode,
  IamAuditActionType,
  IamPermissionCategory,
  IamPermissionDefinition,
  IamPermissionId,
  IamRoleDefinition,
  IamRoleKey,
  IamUserStatus,
  IamWorkspaceTabKey,
} from "./types";

/**
 * Central Registry for SINDEAN Screen 18 — Identity, Users, Roles & Access
 * Management Center (/users).
 *
 * Single source of truth for:
 * - The 10 official SINDEAN roles & scope policies
 * - The 32 granular permissions across 8 categories (with Separation of Duties)
 * - Status, disable reasons, audit action labels, and navigation tabs
 */

export const IAM_WORKSPACE_TABS: Array<{
  key: IamWorkspaceTabKey;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
}> = [
  {
    key: "users",
    labelAr: "المستخدمون",
    shortLabelAr: "المستخدمون",
    descriptionAr:
      "دليل الحسابات الداخلية والخارجية، البحث والتصفية، ربط المحطات والحسابات التجارية، وإدارة التفعيل والتعطيل.",
  },
  {
    key: "matrix",
    labelAr: "مصفوفة الصلاحيات",
    shortLabelAr: "الصلاحيات",
    descriptionAr:
      "مصفوفة الأدوار مقابل الصلاحيات للعرض فقط مع التمييز الصريح بين السماح الكامل، السماح ضمن النطاق، والمنع، ومبدأ فصل الواجبات.",
  },
  {
    key: "audit_sessions",
    labelAr: "سجل الإدارة والجلسات",
    shortLabelAr: "السجل والجلسات",
    descriptionAr:
      "ملخص الجلسات التجريبية النشطة والمبطلة، اختبار صلاحية محطة العامل (الشاشة 11)، وسجل التدقيق الإداري غير القابل للتعديل.",
  },
];

export const IAM_ROLE_ORDER: IamRoleKey[] = [
  "factory_manager",
  "production_manager",
  "coordinator",
  "sales_rep",
  "station_worker",
  "finance_officer",
  "warehouse_officer",
  "quality_inspector",
  "distributor",
  "customer",
];

export const IAM_PERMISSION_CATEGORIES: Array<{
  key: IamPermissionCategory;
  labelAr: string;
  descriptionAr: string;
}> = [
  {
    key: "orders",
    labelAr: "الطلبات",
    descriptionAr: "عرض لوحة الإدارة وإنشاء ومتابعة الطلبات مع الفصل الصارم بين جميع الطلبات والطلبات المرتبطة فقط.",
  },
  {
    key: "approvals",
    labelAr: "الاعتمادات والمراجعات",
    descriptionAr: "فصل مراجعة الطلب وإحالته عن قرار الاعتماد النهائي واعتماد مراجعات المواصفات (ECM).",
  },
  {
    key: "production",
    labelAr: "الإنتاج والمحطات",
    descriptionAr: "متابعة لوحة الإنتاج (10) وتشغيل المحطة المعينة فقط (11) ضمن المسار الخماسي المعتمد.",
  },
  {
    key: "quality",
    labelAr: "الجودة وإعادة العمل",
    descriptionAr: "بوابة الفحص المستقلة بعد التغليف (12) وتوثيق العيوب واعتماد خطط إعادة العمل.",
  },
  {
    key: "inventory",
    labelAr: "المخزون والمستودع",
    descriptionAr: "فصل عرض المخزون عن توريد المواد وتنفيذ الصرف الفعلي وتسويات الجرد (14).",
  },
  {
    key: "finance",
    labelAr: "المالية والتحصيلات",
    descriptionAr: "فصل تسجيل الدفعة المعلقة عن تأكيد الاستلام ورفض الإيصالات وكشوف الحساب (15).",
  },
  {
    key: "catalog_rules",
    labelAr: "الكتالوج والقواعد",
    descriptionAr: "فصل تحرير المسودات عن نشر الإصدارات المعتمدة في الكتالوج (16) والقواعد والمحطات (17).",
  },
  {
    key: "iam_security",
    labelAr: "المستخدمون والأمن",
    descriptionAr: "إدارة الحسابات وإعادة تعيين كلمات المرور وتعطيل الحسابات وإبطال الجلسات وتصدير البيانات الحساسة (18).",
  },
];

export const IAM_PERMISSIONS: IamPermissionDefinition[] = [
  // Orders
  {
    permissionId: "dashboard.view",
    category: "orders",
    nameAr: "عرض لوحة الإدارة",
    shortNameAr: "لوحة الإدارة",
    descriptionAr: "الاطلاع على المؤشرات التنفيذية والتشغيلية في لوحة تحكم المصنع (02-dashboard).",
    scopeType: "HYBRID",
    sensitivity: "NORMAL",
  },
  {
    permissionId: "orders.create",
    category: "orders",
    nameAr: "إنشاء طلب",
    shortNameAr: "إنشاء طلب",
    descriptionAr: "تكوين وإرسال طلب جديد عبر معالج التصميم CPQ (03/04) — لا يشمل اعتماد الطلب.",
    scopeType: "HYBRID",
    sensitivity: "NORMAL",
    sodPairHintAr: "منفصل عن صلاحية اعتماد الطلب (orders.approve).",
  },
  {
    permissionId: "orders.view_all",
    category: "orders",
    nameAr: "عرض جميع الطلبات",
    shortNameAr: "جميع الطلبات",
    descriptionAr: "الاطلاع على كافة طلبات المصنع عبر جميع المندوبين والموزعين والعملاء.",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
  },
  {
    permissionId: "orders.view_scoped",
    category: "orders",
    nameAr: "عرض الطلبات المرتبطة فقط",
    shortNameAr: "الطلبات المرتبطة",
    descriptionAr: "الاطلاع حصراً على الطلبات المرتبطة بنطاق المندوب أو حساب الموزع أو العميل المحدد.",
    scopeType: "SCOPED",
    sensitivity: "NORMAL",
  },
  // Approvals & Revisions
  {
    permissionId: "orders.review",
    category: "approvals",
    nameAr: "مراجعة الطلب",
    shortNameAr: "مراجعة الطلب",
    descriptionAr: "فحص اكتمال المواصفات والمقاسات وطلب تصحيحات قبل الاعتماد.",
    scopeType: "GLOBAL",
    sensitivity: "NORMAL",
  },
  {
    permissionId: "orders.submit_for_approval",
    category: "approvals",
    nameAr: "إحالة الطلب للاعتماد",
    shortNameAr: "إحالة للاعتماد",
    descriptionAr: "تنظيم ملف الطلب المكتمل وإحالته إلى مدير المصنع لاتخاذ قرار الاعتماد.",
    scopeType: "GLOBAL",
    sensitivity: "NORMAL",
  },
  {
    permissionId: "orders.approve",
    category: "approvals",
    nameAr: "اعتماد الطلب",
    shortNameAr: "اعتماد الطلب",
    descriptionAr: "اعتماد الطلب تجارياً وفنياً وتوليد معرفات الأبواب ولقطة المواصفات المجمدة (07-approval).",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
    sodPairHintAr: "منفصل عن إنشاء الطلب ومراجعته؛ يتطلب صلاحية مدير المصنع.",
  },
  {
    permissionId: "orders.reject",
    category: "approvals",
    nameAr: "رفض الطلب",
    shortNameAr: "رفض الطلب",
    descriptionAr: "رفض اعتماد الطلب مع توثيق سبب رسمي غير قابل للمحو.",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
  },
  {
    permissionId: "revisions.create",
    category: "approvals",
    nameAr: "إنشاء مراجعة معتمدة (ECM)",
    shortNameAr: "إنشاء مراجعة",
    descriptionAr: "فتح طلب تعديل مواصفات هندسية على طلب معتمد وتحليل أثره (08-revision).",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
  },
  {
    permissionId: "revisions.approve",
    category: "approvals",
    nameAr: "اعتماد مراجعة (ECM)",
    shortNameAr: "اعتماد مراجعة",
    descriptionAr: "اعتماد إصدار مواصفات جديد (SPEC-V2 / R02) وتعميمه على أوامر التشغيل والمالية.",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
    sodPairHintAr: "منفصل عن إنشاء مسودة المراجعة لضمان الرقابة الفنية والمالية.",
  },
  // Production
  {
    permissionId: "production.view",
    category: "production",
    nameAr: "عرض الإنتاج",
    shortNameAr: "عرض الإنتاج",
    descriptionAr: "متابعة تدفق الأبواب عبر المحطات الخمس والاختناقات والمتأخرات (10/13).",
    scopeType: "HYBRID",
    sensitivity: "NORMAL",
  },
  {
    permissionId: "station.operate",
    category: "production",
    nameAr: "تشغيل محطة",
    shortNameAr: "تشغيل محطة",
    descriptionAr: "مسح QR وبدء وإكمال عمليات التصنيع والإبلاغ عن التوقفات على شاشة المحطة (11-station).",
    scopeType: "SCOPED",
    sensitivity: "HIGH",
    sodPairHintAr: "مقيّد لعامل المحطة بمحطة عمله الفعالة الواحدة فقط.",
  },
  // Quality
  {
    permissionId: "quality.inspect",
    category: "quality",
    nameAr: "فحص الجودة",
    shortNameAr: "فحص الجودة",
    descriptionAr: "تنفيذ فحص بوابة الجودة المستقلة بعد التغليف وتوثيق الاجتياز أو العيوب (12-quality).",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
  },
  {
    permissionId: "quality.approve_rework",
    category: "quality",
    nameAr: "اعتماد خطة إعادة العمل",
    shortNameAr: "اعتماد إعادة العمل",
    descriptionAr: "تحديد محطة العودة لإعادة العمل وإطلاق التوجيه دون محو سجل العمليات السابق.",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
  },
  // Inventory
  {
    permissionId: "inventory.view",
    category: "inventory",
    nameAr: "عرض المخزون",
    shortNameAr: "عرض المخزون",
    descriptionAr: "الاطلاع على أرصدة المواد الخام وأفلام التشطيب والحجوزات (14-inventory).",
    scopeType: "GLOBAL",
    sensitivity: "NORMAL",
    sodPairHintAr: "منفصل عن تنفيذ الصرف الفعلي وتسوية الجرد.",
  },
  {
    permissionId: "inventory.receive",
    category: "inventory",
    nameAr: "توريد مواد",
    shortNameAr: "توريد مواد",
    descriptionAr: "تسجيل استلام واردات الموردين وإضافتها إلى دفتر حركات المخزون الإضافي فقط.",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
    sodPairHintAr: "منفصل عن تسوية الجرد (inventory.adjust_stocktake).",
  },
  {
    permissionId: "inventory.execute_issue",
    category: "inventory",
    nameAr: "تنفيذ صرف مواد",
    shortNameAr: "تنفيذ الصرف",
    descriptionAr: "الخصم الفعلي للمخزون عند تنفيذ أمر صرف المواد المعتمد من المستودع.",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
    sodPairHintAr: "إنشاء أو طباعة أمر الصرف لا يخصم المخزون؛ الخصم حصراً عبر هذه الصلاحية.",
  },
  {
    permissionId: "inventory.adjust_stocktake",
    category: "inventory",
    nameAr: "تسوية جرد",
    shortNameAr: "تسوية جرد",
    descriptionAr: "اعتماد فروقات الجرد الفعلي وتعديل الأرصدة بحركة تسوية موثقة السبب.",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
    sodPairHintAr: "منفصل عن تسجيل التوريد لمنع التلاعب بالرصيد المخزني.",
  },
  // Finance
  {
    permissionId: "payments.record",
    category: "finance",
    nameAr: "تسجيل دفعة",
    shortNameAr: "تسجيل دفعة",
    descriptionAr: "إدخال إيصال تحويل أو تحصيل نقدي كدفعة معلقة (لا تخفض الرصيد قبل التأكيد).",
    scopeType: "HYBRID",
    sensitivity: "HIGH",
    sodPairHintAr: "منفصل عن تأكيد استلام الدفعة (payments.confirm).",
  },
  {
    permissionId: "payments.confirm",
    category: "finance",
    nameAr: "تأكيد استلام دفعة",
    shortNameAr: "تأكيد دفعة",
    descriptionAr: "التحقق من وصول المبلغ لحساب المصنع وتحويل الدفعة إلى مؤكدة تخفض الرصيد (15-payments).",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
    sodPairHintAr: "ممنوع على مندوب المبيعات تأكيد تحصيلاته بنفسه — فصل واجبات إلزامي.",
  },
  {
    permissionId: "payments.reject",
    category: "finance",
    nameAr: "رفض دفعة معلقة",
    shortNameAr: "رفض دفعة",
    descriptionAr: "رفض إيصال غير مطابق أو لم يرد بالحساب البنكي مع توثيق السبب.",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
  },
  {
    permissionId: "statements.view",
    category: "finance",
    nameAr: "استعراض كشوف الحساب",
    shortNameAr: "كشوف الحساب",
    descriptionAr: "عرض كشوف الحساب التجارية (بناءً على billingPartyId) ومتابعة الرصيد غير المسدد.",
    scopeType: "HYBRID",
    sensitivity: "HIGH",
  },
  // Catalog & Rules
  {
    permissionId: "catalog.edit",
    category: "catalog_rules",
    nameAr: "تحرير الكتالوج",
    shortNameAr: "تحرير الكتالوج",
    descriptionAr: "تعديل مسودة الموديلات والألوان والأقفال ومعادلات BOM في استوديو الكتالوج (16-catalog).",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
    sodPairHintAr: "منفصل عن نشر إصدار الكتالوج (catalog.publish).",
  },
  {
    permissionId: "catalog.publish",
    category: "catalog_rules",
    nameAr: "نشر الكتالوج",
    shortNameAr: "نشر الكتالوج",
    descriptionAr: "نشر إصدار كتالوج معتمد (CAT-V*) ليصبح المرجع الحي للمعالج والاعتماد.",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
  },
  {
    permissionId: "rules.edit",
    category: "catalog_rules",
    nameAr: "تعديل القواعد",
    shortNameAr: "تعديل القواعد",
    descriptionAr: "إنشاء وتعديل مسودة القواعد التشغيلية وإعدادات المحطات الخمس (17-rules).",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
    sodPairHintAr: "منفصل عن نشر القواعد (rules.publish) ولا يمنح لعامل المحطة.",
  },
  {
    permissionId: "rules.publish",
    category: "catalog_rules",
    nameAr: "نشر القواعد",
    shortNameAr: "نشر القواعد",
    descriptionAr: "نشر إصدار قواعد جديد (RULES-V*) بعد اجتياز بوابة الاختبارات الثمانية.",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
  },
  // IAM & Security
  {
    permissionId: "users.view",
    category: "iam_security",
    nameAr: "عرض المستخدمين",
    shortNameAr: "عرض المستخدمين",
    descriptionAr: "الاطلاع على دليل الحسابات والأدوار والارتباطات في مركز الهوية (18-users).",
    scopeType: "GLOBAL",
    sensitivity: "HIGH",
    sodPairHintAr: "منفصل عن التعديل والتعطيل وإعادة تعيين كلمات المرور.",
  },
  {
    permissionId: "users.manage",
    category: "iam_security",
    nameAr: "إدارة المستخدمين",
    shortNameAr: "إدارة المستخدمين",
    descriptionAr: "إنشاء الحسابات إدارياً، تعديل البيانات والأدوار، وربط المحطات والحسابات التجارية.",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
  },
  {
    permissionId: "users.reset_password",
    category: "iam_security",
    nameAr: "إعادة تعيين كلمة المرور",
    shortNameAr: "إعادة كلمة المرور",
    descriptionAr: "إصدار كلمة مرور مؤقتة لمرة واحدة وإلزام الحساب بتغييرها عند أول دخول.",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
  },
  {
    permissionId: "users.disable",
    category: "iam_security",
    nameAr: "تعطيل وإعادة تفعيل الحسابات",
    shortNameAr: "تعطيل الحسابات",
    descriptionAr: "تعطيل الحسابات مع سبب إلزامي وإبطال جلساتها، أو إعادة تفعيلها مع حماية آخر مدير.",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
  },
  {
    permissionId: "users.revoke_sessions",
    category: "iam_security",
    nameAr: "إبطال الجلسات",
    shortNameAr: "إبطال الجلسات",
    descriptionAr: "إنهاء جلسة محددة أو جميع الجلسات النشطة لحساب دون الحاجة لتعطيله.",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
  },
  {
    permissionId: "data.export_sensitive",
    category: "iam_security",
    nameAr: "تصدير بيانات حساسة",
    shortNameAr: "تصدير البيانات",
    descriptionAr: "تصدير حزم JSON الإدارية والتدقيقية (دون كلمات مرور أو أسرار مصادقة).",
    scopeType: "GLOBAL",
    sensitivity: "CRITICAL",
  },
];

export const IAM_PERMISSIONS_MAP: Record<IamPermissionId, IamPermissionDefinition> =
  Object.fromEntries(
    IAM_PERMISSIONS.map((p) => [p.permissionId, p])
  ) as Record<IamPermissionId, IamPermissionDefinition>;

export const IAM_ROLES: Record<IamRoleKey, IamRoleDefinition> = {
  factory_manager: {
    roleId: "factory_manager",
    nameAr: "مدير المصنع",
    shortNameAr: "مدير المصنع",
    accountType: "INTERNAL",
    descriptionAr:
      "المسؤول الإداري الأعلى في مصنع سنديان؛ يملك صلاحيات الاعتماد العليا ونشر الكتالوج والقواعد وإدارة المستخدمين والأدوار والأمن.",
    scopePolicyAr: "كافة كيانات وبيانات المصنع (نطاق إداري كامل مع سجلات تدقيق إلزامية).",
    requiresStation: false,
    requiresDistributor: false,
    requiresCustomer: false,
    isAdminRole: true,
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    darkBadgeClass: "border-emerald-500/40 bg-emerald-950/60 text-emerald-200",
    defaultActorName: "م. عبدالكريم السديري",
    defaultActorId: "USR-FM-001",
    permissions: {
      "dashboard.view": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع مؤشرات المصنع",
        rationaleAr: "المستخدم الرئيسي للوحة القيادة التنفيذية.",
      },
      "orders.create": {
        level: "ALLOW_ALL",
        scopeLabelAr: "كافة الطلبات",
        rationaleAr: "يمكنه إنشاء طلبات إدارية مباشرة عند الحاجة.",
      },
      "orders.view_all": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع طلبات المصنع",
        rationaleAr: "إشراف كامل على كافة الطلبات التجارية والتصنيعية.",
      },
      "orders.view_scoped": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الطلبات (يشمل النطاقات)",
        rationaleAr: "الاطلاع الكامل يغطي كافة الطلبات المرتبطة.",
      },
      "orders.review": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الطلبات",
        rationaleAr: "مراجعة فنية وتجارية قبل الاعتماد.",
      },
      "orders.submit_for_approval": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الطلبات",
        rationaleAr: "إشراف مباشر على مسار الإحالة.",
      },
      "orders.approve": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الطلبات المؤهلة",
        rationaleAr: "صاحب الصلاحية العليا لاعتماد الطلبات وتوليد الأبواب.",
      },
      "orders.reject": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الطلبات",
        rationaleAr: "صلاحية رفض الطلبات غير المطابقة مع توثيق السبب.",
      },
      "revisions.create": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الطلبات المعتمدة",
        rationaleAr: "فتح مراجعة مواصفات هندسية عند الضرورة.",
      },
      "revisions.approve": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع المراجعات",
        rationaleAr: "اعتماد المراجعات المؤثرة على التكلفة أو التصنيع.",
      },
      "production.view": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع المحطات الخمس",
        rationaleAr: "متابعة الأداء والاختناقات والمتأخرات عبر المصنع.",
      },
      "station.operate": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "إشراف استثنائي مسجّل فقط",
        rationaleAr: "التشغيل اليومي يتم عبر عمال المحطات؛ صلاحية إشرافية للطوارئ موثقة بالتدقيق.",
      },
      "quality.inspect": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "مراجعة إشرافية للجودة",
        rationaleAr: "الاطلاع والمراجعة العليا لنتائج فحوص الجودة.",
      },
      "quality.approve_rework": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع قرارات إعادة العمل",
        rationaleAr: "اعتماد خطط إعادة العمل الحرجة وعالية الأثر.",
      },
      "inventory.view": {
        level: "ALLOW_ALL",
        scopeLabelAr: "كامل المستودع",
        rationaleAr: "متابعة الأرصدة والاختناقات وأفلام التشطيب.",
      },
      "inventory.receive": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "إشراف استثنائي",
        rationaleAr: "الأصل مسؤول المستودع؛ مسموح إشرافياً مع توثيق التدقيق.",
      },
      "inventory.execute_issue": {
        level: "DENY",
        scopeLabelAr: "غير مسموح (فصل واجبات)",
        rationaleAr: "تنفيذ الصرف الفعلي للمخزون مخصص لمسؤول المستودع حفاظاً على العهدة المخزنية.",
      },
      "inventory.adjust_stocktake": {
        level: "ALLOW_ALL",
        scopeLabelAr: "اعتماد تسويات الجرد",
        rationaleAr: "مدير المصنع يعتمد فروقات الجرد ذات الأثر المالي.",
      },
      "payments.record": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الحسابات",
        rationaleAr: "إشراف مالي عند الحاجة.",
      },
      "payments.confirm": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الدفعات المعلقة",
        rationaleAr: "صلاحية إدارية عليا لتأكيد الاستلام البنكي والنقدي.",
      },
      "payments.reject": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الدفعات المعلقة",
        rationaleAr: "رفض الإيصالات غير المطابقة مع توثيق السبب.",
      },
      "statements.view": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع كشوف الحساب",
        rationaleAr: "متابعة الذمم المدينة والمستحقات على العملاء والموزعين.",
      },
      "catalog.edit": {
        level: "ALLOW_ALL",
        scopeLabelAr: "مسودة الكتالوج و BOM",
        rationaleAr: "تحرير بيانات المنتجات والتسعير ومعادلات المواد.",
      },
      "catalog.publish": {
        level: "ALLOW_ALL",
        scopeLabelAr: "نشر إصدارات الكتالوج",
        rationaleAr: "السلطة الحصرية لنشر إصدارات الكتالوج المعتمدة.",
      },
      "rules.edit": {
        level: "ALLOW_ALL",
        scopeLabelAr: "مسودة القواعد والمحطات",
        rationaleAr: "إدارة قواعد التحقق والمدد المرجعية للمحطات الخمس.",
      },
      "rules.publish": {
        level: "ALLOW_ALL",
        scopeLabelAr: "نشر إصدارات القواعد",
        rationaleAr: "السلطة الحصرية لنشر القواعد بعد اجتياز بوابة الاختبارات.",
      },
      "users.view": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع حسابات المنصة",
        rationaleAr: "استعراض كافة الحسابات الداخلية والخارجية.",
      },
      "users.manage": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الحسابات والارتباطات",
        rationaleAr: "إنشاء الحسابات إدارياً وتعديل الأدوار وربط المحطات والحسابات.",
      },
      "users.reset_password": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الحسابات (بتحقق إضافي للمديرين)",
        rationaleAr: "إصدار بيانات تفعيل مؤقتة لمرة واحدة مع تسجيل التدقيق.",
      },
      "users.disable": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الحسابات عدا آخر مدير نشط",
        rationaleAr: "تعطيل وإعادة تفعيل الحسابات مع حماية آخر حساب إداري.",
      },
      "users.revoke_sessions": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جلسات جميع المستخدمين",
        rationaleAr: "إنهاء الجلسات النشطة عند الحاجة الأمنية.",
      },
      "data.export_sensitive": {
        level: "ALLOW_ALL",
        scopeLabelAr: "تصدير إداري خالٍ من الأسرار",
        rationaleAr: "تصدير بيانات التكوين والتدقيق مع حظر تصدير أي كلمات مرور.",
      },
    },
  },
  production_manager: {
    roleId: "production_manager",
    nameAr: "مدير الإنتاج",
    shortNameAr: "مدير الإنتاج",
    accountType: "INTERNAL",
    descriptionAr:
      "يدير جدولة الإنتاج وأوامر التشغيل والمحطات الخمس والاختناقات والمتأخرات وينسّق مع الجودة والمستودع.",
    scopePolicyAr: "كافة أوامر التشغيل ومحطات المصنع الخمس (بدون تأكيد المدفوعات أو إدارة الحسابات).",
    requiresStation: false,
    requiresDistributor: false,
    requiresCustomer: false,
    isAdminRole: false,
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
    darkBadgeClass: "border-sky-500/40 bg-sky-950/60 text-sky-200",
    defaultActorName: "م. راشد القحطاني",
    defaultActorId: "USR-PM-001",
    permissions: {
      "dashboard.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "مؤشرات الإنتاج والتشغيل",
        rationaleAr: "الاطلاع على مؤشرات التصنيع والاختناقات.",
      },
      "orders.view_all": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "الطلبات المعتمدة والإنتاجية (بدون تفاصيل مالية حساسة)",
        rationaleAr: "يرى الطلبات المعتمدة للتخطيط دون تعديل العقود أو تأكيد المال.",
      },
      "orders.view_scoped": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "الطلبات التشغيلية",
        rationaleAr: "متابعة طلبات التصنيع وأوامر التشغيل.",
      },
      "revisions.create": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "ملاحظات أثر التصنيع فقط",
        rationaleAr: "يوثّق الأثر الإنتاجي للمراجعات دون اعتمادها تجارياً.",
      },
      "production.view": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع المحطات الخمس والاختناقات",
        rationaleAr: "المسؤول التشغيلي المباشر عن لوحة الإنتاج والمتأخرات.",
      },
      "station.operate": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "إشراف واستئناف التوقفات",
        rationaleAr: "يعتمد استئناف المحطات الموقوفة ويتابع تشغيل الورشة.",
      },
      "quality.inspect": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "اطلاع على نتائج الجودة",
        rationaleAr: "متابعة حالات الفشل والعيوب لمعالجة أسبابها في المحطات.",
      },
      "quality.approve_rework": {
        level: "ALLOW_ALL",
        scopeLabelAr: "اعتماد وتوجيه خطط إعادة العمل",
        rationaleAr: "ينسّق إدخال الأبواب المعاد عملها إلى المحطة المستهدفة.",
      },
      "inventory.view": {
        level: "ALLOW_ALL",
        scopeLabelAr: "عرض توافر المواد والحجوزات",
        rationaleAr: "التحقق من توفر المواد قبل إطلاق أوامر التشغيل (دون خصم المخزون).",
      },
      "users.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "توزيع عمال المحطات فقط (للقراءة)",
        rationaleAr: "الاطلاع على تعيينات عمال المحطات دون صلاحية إنشاء أو تعطيل الحسابات.",
      },
    },
  },
  coordinator: {
    roleId: "coordinator",
    nameAr: "منسق الطلبات",
    shortNameAr: "منسق الطلبات",
    accountType: "INTERNAL",
    descriptionAr:
      "يراجع الطلبات الواردة، يكتشف نواقص المواصفات، يطلب التصحيح، ويحيل الملف المكتمل إلى مدير المصنع للاعتماد.",
    scopePolicyAr: "الطلبات والمراجعات وملفات التنسيق التجاري (لا يعتمد الطلب ولا يؤكد الدفعات).",
    requiresStation: false,
    requiresDistributor: false,
    requiresCustomer: false,
    isAdminRole: false,
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900",
    darkBadgeClass: "border-indigo-500/40 bg-indigo-950/60 text-indigo-200",
    defaultActorName: "أ. ريم الشهري",
    defaultActorId: "USR-CO-001",
    permissions: {
      "dashboard.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "مؤشرات الطلبات والجاهزية",
        rationaleAr: "متابعة تدفق الطلبات والتسليمات.",
      },
      "orders.create": {
        level: "ALLOW_ALL",
        scopeLabelAr: "تجهيز طلبات المصنع",
        rationaleAr: "إدخال وتنسيق طلبات العملاء والموزعين.",
      },
      "orders.view_all": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الطلبات للمراجعة والتنسيق",
        rationaleAr: "مراجعة شاملة لطلبات المصنع.",
      },
      "orders.view_scoped": {
        level: "ALLOW_ALL",
        scopeLabelAr: "كافة الطلبات المنسّقة",
        rationaleAr: "تغطي كافة طلبات العملاء والمندوبين.",
      },
      "orders.review": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الطلبات المرسلة",
        rationaleAr: "المهمة المحورية لمنسق الطلبات.",
      },
      "orders.submit_for_approval": {
        level: "ALLOW_ALL",
        scopeLabelAr: "الطلبات المكتملة المواصفات",
        rationaleAr: "إحالة الطلب بعد التحقق إلى مدير المصنع.",
      },
      "revisions.create": {
        level: "ALLOW_ALL",
        scopeLabelAr: "طلبات تعديل المواصفات",
        rationaleAr: "تجهيز مسودات المراجعات وعرضها للاعتماد.",
      },
      "production.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "حالة التقدم والجاهزية فقط",
        rationaleAr: "الاطلاع على جاهزية الطلبات للرد على العملاء دون تشغيل المحطات.",
      },
      "statements.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "حالة السداد للطلبات فقط (قراءة)",
        rationaleAr: "التحقق من حالة السداد لتنسيق التسليم دون تأكيد أو رفض الدفعات.",
      },
    },
  },
  sales_rep: {
    roleId: "sales_rep",
    nameAr: "مندوب المبيعات",
    shortNameAr: "مندوب المبيعات",
    accountType: "INTERNAL",
    descriptionAr:
      "ينشئ طلبات عملائه ويتابعها ويسجل التحصيلات النقدية أو الحوالات كدفعات معلقة بانتظار تأكيد المالية.",
    scopePolicyAr: "الطلبات والعملاء المرتبطون بنطاق المندوب فقط — وممنوع من تأكيد تحصيلاته بنفسه.",
    requiresStation: false,
    requiresDistributor: false,
    requiresCustomer: false,
    isAdminRole: false,
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950",
    darkBadgeClass: "border-amber-500/40 bg-amber-950/60 text-amber-200",
    defaultActorName: "خالد العتيبي",
    defaultActorId: "USR-SR-001",
    permissions: {
      "orders.create": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "طلباته وعملاؤه فقط",
        rationaleAr: "إنشاء طلبات جديدة لعملائه عبر المعالج (دون اعتماد الطلب).",
      },
      "orders.view_scoped": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "طلبات المندوب المرتبطة به فقط",
        rationaleAr: "لا يرى طلبات مناديب آخرين أو كامل دفتر المصنع.",
      },
      "payments.record": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "تسجيل دفعة معلقة لطلباته فقط",
        rationaleAr: "يمكنه رفع إيصال أو تسجيل تحصيل نقدي معلق؛ لا يخفض الرصيد قبل تأكيد المالية.",
      },
      "statements.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "حالة السداد لطلباته فقط",
        rationaleAr: "متابعة المستحقات لعملائه المرتبطين فقط.",
      },
    },
  },
  station_worker: {
    roleId: "station_worker",
    nameAr: "عامل المحطة",
    shortNameAr: "عامل المحطة",
    accountType: "INTERNAL",
    descriptionAr:
      "ينفّذ عمليات التصنيع ومسح QR على شاشة المحطة (11-station) ضمن محطة عمل واحدة فعالة مسندة إليه فقط.",
    scopePolicyAr: "محطة العمل الفعالة المسندة للعامل فقط + الأبواب المؤهلة لها (لا محطتان في وقت واحد).",
    requiresStation: true,
    requiresDistributor: false,
    requiresCustomer: false,
    isAdminRole: false,
    badgeClass: "border-orange-300 bg-orange-50 text-orange-950",
    darkBadgeClass: "border-orange-500/40 bg-orange-950/60 text-orange-200",
    defaultActorName: "أحمد الحربي",
    defaultActorId: "USR-SW-002",
    permissions: {
      "production.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "طابور وحالة محطته المسندة فقط",
        rationaleAr: "الاطلاع على الأبواب الواردة لمحطته الفعالة فقط.",
      },
      "station.operate": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "المحطة المرتبطة به فقط والأبواب المؤهلة",
        rationaleAr: "ممنوع من تشغيل أي محطة أخرى غير محطته المسندة الحالية.",
      },
    },
  },
  finance_officer: {
    roleId: "finance_officer",
    nameAr: "مسؤول المالية",
    shortNameAr: "مسؤول المالية",
    accountType: "INTERNAL",
    descriptionAr:
      "يتحقق من التحويلات والتحصيلات المعلقة ويؤكد استلامها أو يرفضها ويدير كشوف الحساب وحجز التسليم المالي.",
    scopePolicyAr: "الحسابات والدفعات وكشوف الحساب التجارية (بناءً على billingPartyId) دون صلاحيات التصنيع أو إدارة الحسابات.",
    requiresStation: false,
    requiresDistributor: false,
    requiresCustomer: false,
    isAdminRole: false,
    badgeClass: "border-teal-300 bg-teal-50 text-teal-900",
    darkBadgeClass: "border-teal-500/40 bg-teal-950/60 text-teal-200",
    defaultActorName: "أ. سارة العجلان",
    defaultActorId: "USR-FO-001",
    permissions: {
      "dashboard.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "المؤشرات المالية والتحصيل",
        rationaleAr: "متابعة التحصيلات والذمم المدينة.",
      },
      "orders.view_all": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "البيانات المالية للطلبات",
        rationaleAr: "مطابقة الإجماليات والضريبة والمراجعات المالية المعتمدة.",
      },
      "orders.view_scoped": {
        level: "ALLOW_ALL",
        scopeLabelAr: "كافة الطلبات ذات الأثر المالي",
        rationaleAr: "مراجعة الالتزامات المالية للطلبات.",
      },
      "payments.record": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع الحسابات التجارية",
        rationaleAr: "تسجيل الحوالات الواردة مباشرة للمصنع.",
      },
      "payments.confirm": {
        level: "ALLOW_ALL",
        scopeLabelAr: "تأكيد استلام الدفعات المعلقة",
        rationaleAr: "الدور المالي المختص بتأكيد التحصيلات بعد المطابقة البنكية.",
      },
      "payments.reject": {
        level: "ALLOW_ALL",
        scopeLabelAr: "رفض الدفعات المعلقة غير المطابقة",
        rationaleAr: "رفض الإيصالات غير الصحيحة مع توثيق السبب.",
      },
      "statements.view": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع كشوف الحساب (وفق billingPartyId)",
        rationaleAr: "إصدار ومراجعة كشوف الحساب التجارية للعملاء والموزعين.",
      },
    },
  },
  warehouse_officer: {
    roleId: "warehouse_officer",
    nameAr: "مسؤول المستودع",
    shortNameAr: "مسؤول المستودع",
    accountType: "INTERNAL",
    descriptionAr:
      "يدير استلام وتوريد المواد الخام وأفلام التشطيب وتنفيذ أوامر الصرف الفعلية وأعمال الجرد داخل المستودع.",
    scopePolicyAr: "المستودع وأوامر الصرف والحركات المخزنية فقط (بدون أسعار البيع أو البيانات المالية أو إدارة الحسابات).",
    requiresStation: false,
    requiresDistributor: false,
    requiresCustomer: false,
    isAdminRole: false,
    badgeClass: "border-stone-300 bg-stone-100 text-stone-900",
    darkBadgeClass: "border-stone-500/40 bg-stone-800/80 text-stone-200",
    defaultActorName: "أ. فهد المطيري",
    defaultActorId: "USR-WO-001",
    permissions: {
      "inventory.view": {
        level: "ALLOW_ALL",
        scopeLabelAr: "جميع المواد والأرصدة والحجوزات",
        rationaleAr: "الاطلاع الكامل على المستودع وأفلام التشطيب.",
      },
      "inventory.receive": {
        level: "ALLOW_ALL",
        scopeLabelAr: "تسجيل جميع التوريدات",
        rationaleAr: "استلام المواد الخام وإثباتها في السجل الإضافي.",
      },
      "inventory.execute_issue": {
        level: "ALLOW_ALL",
        scopeLabelAr: "تنفيذ أوامر الصرف المعتمدة",
        rationaleAr: "الجهة المخولة بالخصم الفعلي للمخزون عند الصرف.",
      },
      "inventory.adjust_stocktake": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "رفع مسودة جرد (تخضع للمراجعة)",
        rationaleAr: "يوثّق نتائج الجرد الفعلي ويُخضع الفروقات الكبيرة لمراجعة مدير المصنع.",
      },
    },
  },
  quality_inspector: {
    roleId: "quality_inspector",
    nameAr: "مسؤول الجودة",
    shortNameAr: "مسؤول الجودة",
    accountType: "INTERNAL",
    descriptionAr:
      "ينفذ فحوص بوابة الجودة النهائية المستقلة بعد التغليف (12-quality) ويوثق العيوب وتوصيات إعادة العمل.",
    scopePolicyAr: "بوابة فحص الجودة وسجل العيوب وإعادة العمل فقط (دون تعديل قواعد المصنع أو الأسعار).",
    requiresStation: false,
    requiresDistributor: false,
    requiresCustomer: false,
    isAdminRole: false,
    badgeClass: "border-violet-300 bg-violet-50 text-violet-900",
    darkBadgeClass: "border-violet-500/40 bg-violet-950/60 text-violet-200",
    defaultActorName: "م. نورة الدوسري",
    defaultActorId: "USR-QI-001",
    permissions: {
      "production.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "الأبواب الواردة لبوابة الجودة وتاريخها",
        rationaleAr: "الاطلاع على سجل المحطات للأبواب المفحوصة لتحديد المحطة المسؤولة.",
      },
      "quality.inspect": {
        level: "ALLOW_ALL",
        scopeLabelAr: "كافة الأبواب في بوابة الجودة النهائية",
        rationaleAr: "المهمة الأساسية لفاحص الجودة (اجتياز / فشل / حجز جودة).",
      },
      "quality.approve_rework": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "توثيق وتوجيه مسار إعادة العمل القياسي",
        rationaleAr: "تحديد المحطة المسؤولة ومحطة بدء إعادة العمل وفق السياسة.",
      },
    },
  },
  distributor: {
    roleId: "distributor",
    nameAr: "الموزع",
    shortNameAr: "الموزع",
    accountType: "EXTERNAL",
    descriptionAr:
      "مستخدم خارجي مرتبط بحساب موزع تجاري محدد؛ يتابع طلبات حسابه ومستنداتها عبر البوابة الخارجية (20-portal).",
    scopePolicyAr: "حساب الموزع التجاري المرتبط فقط — لا يرى موزعين آخرين ولا بيانات المصنع الداخلية.",
    requiresStation: false,
    requiresDistributor: true,
    requiresCustomer: false,
    isAdminRole: false,
    badgeClass: "border-amber-400/70 bg-amber-50/90 text-amber-950",
    darkBadgeClass: "border-amber-500/50 bg-amber-950/50 text-amber-200",
    defaultActorName: "أ. وليد باوزير",
    defaultActorId: "USR-DIST-001",
    permissions: {
      "orders.create": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "إنشاء طلب — الحساب المرتبط فقط",
        rationaleAr: "تقديم طلبات لمعرض الموزع المرتبط بحسابه فقط.",
      },
      "orders.view_scoped": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "عرض الطلبات — حساب الموزع المرتبط فقط",
        rationaleAr: "يقتصر الاطلاع على طلبات حساب الموزع المرتبط دون غيره من الموزعين.",
      },
      "statements.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "كشف حساب الموزع المرتبط (وفق billingPartyId)",
        rationaleAr: "يرى الذمم التي يكون فيها حساب الموزع هو الجهة الملزمة بالسداد فقط.",
      },
    },
  },
  customer: {
    roleId: "customer",
    nameAr: "العميل",
    shortNameAr: "العميل",
    accountType: "EXTERNAL",
    descriptionAr:
      "مستخدم خارجي مرتبط بحساب عميل محدد؛ يستعرض طلباته وحالاتها المسموحة ومستنداته عبر البوابة الخارجية.",
    scopePolicyAr: "حساب العميل المرتبط فقط — محجوب عن العملاء الآخرين والمخزون والقواعد الداخلية وسجل المستخدمين.",
    requiresStation: false,
    requiresDistributor: false,
    requiresCustomer: true,
    isAdminRole: false,
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
    darkBadgeClass: "border-slate-600 bg-slate-800/80 text-slate-200",
    defaultActorName: "م. بندر الريان",
    defaultActorId: "USR-CUST-001",
    permissions: {
      "orders.create": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "طلب جديد — حساب العميل المرتبط فقط",
        rationaleAr: "إرسال طلبات التكوين المرتبطة بحساب العميل فقط.",
      },
      "orders.view_scoped": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "عرض الطلبات — حساب العميل المرتبط فقط",
        rationaleAr: "يقتصر على طلبات العميل المسموحة ولا يرى عملاء آخرين أو بيانات داخلية.",
      },
      "statements.view": {
        level: "ALLOW_SCOPED",
        scopeLabelAr: "معلومات السداد المرتبطة به وفق billingPartyId",
        rationaleAr: "لا تُعرض ذمم الموزع على العميل إذا كان الموزع هو الجهة الملزمة بالسداد.",
      },
    },
  },
};

export const IAM_USER_STATUS_META: Record<
  IamUserStatus,
  {
    key: IamUserStatus;
    labelAr: string;
    descriptionAr: string;
    badgeClass: string;
    darkBadgeClass: string;
    dotClass: string;
  }
> = {
  active: {
    key: "active",
    labelAr: "نشط",
    descriptionAr: "حساب مفعّل ومؤهل للاستخدام وفق صلاحيات دوره ونطاق بياناته.",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    darkBadgeClass: "border-emerald-500/40 bg-emerald-950/60 text-emerald-200",
    dotClass: "bg-emerald-500",
  },
  pending_activation: {
    key: "pending_activation",
    labelAr: "بانتظار التفعيل",
    descriptionAr: "تم إنشاء الحساب إدارياً ولم يكتمل تفعيله وتغيير كلمة المرور المؤقتة بعد.",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950",
    darkBadgeClass: "border-amber-500/40 bg-amber-950/60 text-amber-200",
    dotClass: "bg-amber-500",
  },
  disabled: {
    key: "disabled",
    labelAr: "معطل",
    descriptionAr: "موقوف عن الدخول وأُبطلت جلساته مع الاحتفاظ الكامل بسجله التاريخي.",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900",
    darkBadgeClass: "border-rose-500/40 bg-rose-950/60 text-rose-200",
    dotClass: "bg-rose-500",
  },
};

export const IAM_DISABLE_REASONS: Array<{
  code: DisableReasonCode;
  labelAr: string;
}> = [
  { code: "EMPLOYMENT_ENDED", labelAr: "انتهاء العلاقة الوظيفية" },
  { code: "ROLE_TRANSFER", labelAr: "نقل مهام" },
  { code: "INACTIVE_ACCOUNT", labelAr: "حساب غير مستخدم" },
  { code: "SECURITY_SUSPICION", labelAr: "اشتباه أمني" },
  { code: "ADMIN_DECISION", labelAr: "قرار إداري" },
  { code: "OTHER", labelAr: "سبب آخر" },
];

export const IAM_AUDIT_ACTION_LABELS: Record<IamAuditActionType, string> = {
  USER_CREATED: "إنشاء مستخدم",
  NAME_UPDATED: "تعديل الاسم",
  MOBILE_UPDATED: "تعديل الجوال",
  USER_UPDATED: "تحديث بيانات مستخدم",
  ROLE_CHANGED: "تغيير الدور",
  STATION_ASSIGNED: "ربط محطة عمل",
  STATION_CHANGED: "تغيير محطة عامل",
  CUSTOMER_BOUND: "ربط حساب عميل",
  DISTRIBUTOR_BOUND: "ربط حساب موزع",
  PASSWORD_RESET: "إعادة تعيين كلمة المرور",
  ACTIVATION_COMPLETED: "اكتمال تفعيل الحساب (محاكاة)",
  USER_DISABLED: "تعطيل حساب",
  USER_REACTIVATED: "إعادة تفعيل حساب",
  SESSION_REVOKED: "إبطال جلسة",
  ALL_SESSIONS_REVOKED: "إبطال جميع الجلسات",
  ACTION_DENIED: "محاولة إجراء مرفوضة",
  DATA_IMPORTED: "استيراد بيانات مستخدمين JSON",
  DEMO_RESET: "إعادة تهيئة البيانات التجريبية",
};

export const LAST_ADMIN_PROTECTION_MESSAGE_AR =
  "لا يمكن تعطيل آخر حساب إداري نشط. أنشئ أو فعّل حساباً إدارياً مخولاً آخر قبل تنفيذ هذا الإجراء." as const;

export const LAST_ADMIN_ROLE_CHANGE_MESSAGE_AR =
  "لا يمكن تغيير دور آخر حساب إداري نشط إلى دور لا يملك إدارة المستخدمين. أنشئ أو فعّل حساباً إدارياً مخولاً آخر أولاً." as const;

export const IAM_SECURITY_DISCLOSURE_AR =
  "تُدار الحسابات مركزياً بواسطة مدير المصنع دون تسجيل ذاتي. تُخزّن كلمات المرور المؤقتة مشفّرة (scrypt) وتُعرض لمرة واحدة دون حفظها في السجلات أو ملفات التصدير. الجلسات المعروضة هنا جلسات محاكاة محفوظة بقاعدة البيانات ولا تمثل إبطال رموز فعلية على أجهزة خارجية غير متصلة." as const;
