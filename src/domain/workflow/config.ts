import type {
  WorkflowBlockerCategory,
  WorkflowBlockerScope,
  WorkflowBlockerSeverity,
  WorkflowBlockerStatus,
  WorkflowDefinitionDto,
  WorkflowDefinitionStageNode,
  WorkflowDepartmentCode,
  WorkflowExceptionPathDef,
  WorkflowMajorStageCode,
  WorkflowOverallOrderStatus,
  WorkflowPriority,
  WorkflowRoleKey,
  WorkflowRolePermissions,
  WorkflowStageStatus,
  WorkflowTaskStatus,
  WorkflowTaskType,
  WorkflowTransitionRuleDef,
} from "./types";

// ============================================================================
// CORE PRINCIPLES & GOVERNANCE MESSAGES
// ============================================================================

export const WORKFLOW_PHILOSOPHY_AR =
  "كل طلب له مسار واضح، وكل مهمة لها مسؤول، وكل تعثر له سبب وإجراء." as const;

export const WORKFLOW_GOVERNANCE_NOTICE_AR =
  "مركز تنسيق ومراقبة: لا يغيّر حقائق الإنتاج أو المخزون أو الدفعات ولا يتجاوز صلاحيات الشاشات التنفيذية." as const;

export const WORKFLOW_SIMULATION_BANNER_AR =
  "وضع المحاكاة التجريبية (?demo=1): الأحداث المنفذة من لوحة التجربة تجريبية لعرض المسارات ولا تصرف مخزوناً فعلياً ولا تؤكد تحصيلاً مالياً حقيقياً ولا ترسل رسائل خارجية." as const;

// ============================================================================
// 6 CANONICAL MAJOR STAGES (Section 8)
// ============================================================================

export const WORKFLOW_STAGES_ORDER: WorkflowMajorStageCode[] = [
  "CREATION",
  "REVIEW",
  "APPROVAL",
  "PRODUCTION",
  "QUALITY",
  "DELIVERY",
];

export const WORKFLOW_STAGE_NODES: WorkflowDefinitionStageNode[] = [
  {
    stageCode: "CREATION",
    order: 1,
    titleAr: "إنشاء الطلب",
    shortTitleAr: "إنشاء",
    descriptionAr:
      "تكوين مواصفات الأبواب (WPC)، احتساب التسعير المتدرج وضريبة 15%، وتجهيز المسودة وإرسالها.",
    responsibleDepartment: "SALES_DISTRIBUTOR",
    responsibleRole: "sales_rep",
    primaryScreenCode: "03-configurator",
    primaryHref: "/configurator",
    entryPrerequisitesAr: ["تحديد العميل أو الموزع", "اختيار الموديل والألوان والمقاسات"],
    exitConditionsAr: ["إرسال الطلب من شاشة المراجعة (04-order-review)", "اكتمال الحد الأدنى من البيانات"],
    subNodesAr: ["معالج التصميم CPQ", "تسجيل المسودة", "الإرسال الأولي"],
  },
  {
    stageCode: "REVIEW",
    order: 2,
    titleAr: "مراجعة الطلب",
    shortTitleAr: "مراجعة",
    descriptionAr:
      "التحقق من اكتمال المواصفات والمقاسات والملحقات، أو إرجاع الطلب للتصحيح عند وجود نقص.",
    responsibleDepartment: "COORDINATION_REVIEW",
    responsibleRole: "coordinator",
    primaryScreenCode: "04-order-review",
    primaryHref: "/order-review",
    entryPrerequisitesAr: ["استلام طلب مُرسل بحالة SUBMITTED أو إعادة إرسال بعد التصحيح"],
    exitConditionsAr: ["استيفاء قواعد التوافق", "إحالة الطلب رسمياً إلى بوابة الاعتماد"],
    subNodesAr: ["تدقيق المواصفات", "مسار طلب التصحيح الاستثنائي", "إحالة للاعتماد"],
  },
  {
    stageCode: "APPROVAL",
    order: 3,
    titleAr: "اعتماد الطلب",
    shortTitleAr: "اعتماد",
    descriptionAr:
      "اتخاذ قرار الاعتماد الإداري وتثبيت اللقطة الهندسية المعتمدة (SPEC-V*) وتوليد معرفات الأبواب.",
    responsibleDepartment: "FACTORY_MANAGEMENT",
    responsibleRole: "factory_manager",
    primaryScreenCode: "07-approval",
    primaryHref: "/approval",
    entryPrerequisitesAr: ["اجتياز مرحلة المراجعة", "عدم وجود قواعد تكوين مانعة"],
    exitConditionsAr: ["قرار اعتماد مخول من مدير المصنع", "تثبيت المواصفة المعتمدة دون تعديل صامت"],
    subNodesAr: ["مراجعة الاعتماد", "تثبيت لقطة BOM", "إتاحة تخطيط أمر التشغيل"],
    parallelNoteAr: "بعد الاعتماد يمكن بالتوازي تخطيط أمر التشغيل والتحقق من المواد وتجهيز المستندات.",
  },
  {
    stageCode: "PRODUCTION",
    order: 4,
    titleAr: "الإنتاج وأوامر التشغيل",
    shortTitleAr: "إنتاج",
    descriptionAr:
      "إصدار أمر التشغيل وإطلاقه بعد تحقق جاهزية المواد، ثم تصنيع الأبواب عبر المحطات الخمس.",
    responsibleDepartment: "PRODUCTION_WO",
    responsibleRole: "production_manager",
    primaryScreenCode: "24-work-orders",
    primaryHref: "/work-orders",
    entryPrerequisitesAr: [
      "اعتماد الطلب التجاري",
      "إنشاء أمر تشغيل واجتياز بوابة الإطلاق وجاهزية المواد",
    ],
    exitConditionsAr: [
      "إكمال المحطات الخمس: التلبيس → القص → الخط الآلي → الحلوق والبراويز → التغليف",
    ],
    subNodesAr: [
      "إنشاء وتخطيط أمر التشغيل (24)",
      "التحقق من المواد والمستودع (14)",
      "إطلاق الدفعات للمحطات الخمس (10/11)",
    ],
    parallelNoteAr:
      "أثناء الإنتاج تعمل الأبواب بالتوازي عبر المحطات الخمس، وقد تدخل بعض الأبواب الجودة بينما غيرها ما زال في التصنيع.",
  },
  {
    stageCode: "QUALITY",
    order: 5,
    titleAr: "الجودة وإعادة العمل",
    shortTitleAr: "جودة",
    descriptionAr:
      "بوابة التحقق المستقلة بعد التغليف (ليست محطة سادسة): اعتماد الجاهزية أو فتح مسار إعادة عمل موثق.",
    responsibleDepartment: "QUALITY",
    responsibleRole: "quality_inspector",
    primaryScreenCode: "12-quality",
    primaryHref: "/quality",
    entryPrerequisitesAr: ["اكتمال محطة التغليف (5) للوحدة"],
    exitConditionsAr: ["اجتياز جميع وحدات الطلب لفحص الجودة النهائي (PASSED) لتصبح جاهزة"],
    subNodesAr: ["فحص الجودة المستقل", "توثيق العيوب", "خطة إعادة العمل وإعادة الفحص"],
    parallelNoteAr:
      "فشل باب واحد يفتح إعادة عمل لذلك الباب فقط ولا يرفض الطلب التجاري ولا يعيد الأبواب الجاهزة.",
  },
  {
    stageCode: "DELIVERY",
    order: 6,
    titleAr: "التسليم والتحصيل",
    shortTitleAr: "تسليم",
    descriptionAr:
      "التحقق المزدوج من جاهزية 100% من الأبواب واستيفاء السداد المؤكد والمستندات قبل إصدار إذن التسليم.",
    responsibleDepartment: "FINANCE_DELIVERY",
    responsibleRole: "finance_officer",
    primaryScreenCode: "16-delivery",
    primaryHref: "/delivery",
    entryPrerequisitesAr: [
      "جاهزية جميع أبواب الطلب بعد الجودة (100%)",
      "تأكيد السداد الكامل (الرصيد غير المسدد = 0)",
    ],
    exitConditionsAr: ["إصدار إذن التسليم وتوثيق التسليم الميداني (POD)"],
    subNodesAr: ["التحقق من السداد المؤكد (15)", "إصدار إذن التسليم (16)", "توثيق التسليم الميداني"],
    parallelNoteAr:
      "مانع السداد يمنع التسليم فقط ولا يُعيد الطلب الجاهز إنتاجياً إلى مرحلة الإنتاج.",
  },
];

// ============================================================================
// 7 SWIMLANE DEPARTMENTS (Section 10)
// ============================================================================

export const WORKFLOW_DEPARTMENTS_ORDER: WorkflowDepartmentCode[] = [
  "SALES_DISTRIBUTOR",
  "COORDINATION_REVIEW",
  "FACTORY_MANAGEMENT",
  "PRODUCTION_WO",
  "WAREHOUSE_MATERIALS",
  "QUALITY",
  "FINANCE_DELIVERY",
];

export const WORKFLOW_DEPARTMENT_META: Record<
  WorkflowDepartmentCode,
  {
    code: WorkflowDepartmentCode;
    labelAr: string;
    shortLabelAr: string;
    responsibilityAr: string;
    defaultRole: WorkflowRoleKey;
    accentHex: string;
    badgeClass: string;
  }
> = {
  SALES_DISTRIBUTOR: {
    code: "SALES_DISTRIBUTOR",
    labelAr: "المبيعات / الموزع",
    shortLabelAr: "المبيعات",
    responsibilityAr: "إنشاء الطلبات، استكمال المقاسات، وإرسال التصحيحات المطلوبة.",
    defaultRole: "sales_rep",
    accentHex: "#B87A3D",
    badgeClass:
      "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
  },
  COORDINATION_REVIEW: {
    code: "COORDINATION_REVIEW",
    labelAr: "تنسيق ومراجعة الطلبات",
    shortLabelAr: "التنسيق",
    responsibilityAr: "مراجعة الطلبات، طلب التصحيحات، وإحالة الطلبات المكتملة للاعتماد.",
    defaultRole: "coordinator",
    accentHex: "#0369A1",
    badgeClass:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
  },
  FACTORY_MANAGEMENT: {
    code: "FACTORY_MANAGEMENT",
    labelAr: "إدارة المصنع والاعتماد",
    shortLabelAr: "الإدارة والاعتماد",
    responsibilityAr: "اعتماد الطلبات والمراجعات الهندسية وحسم القرارات الإدارية الحرجة.",
    defaultRole: "factory_manager",
    accentHex: "#171412",
    badgeClass:
      "border-stone-400 bg-stone-100 text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100",
  },
  PRODUCTION_WO: {
    code: "PRODUCTION_WO",
    labelAr: "الإنتاج وأوامر التشغيل",
    shortLabelAr: "الإنتاج",
    responsibilityAr: "تخطيط أوامر التشغيل وتقسيم الدفعات وإطلاقها ومتابعة المحطات الخمس.",
    defaultRole: "production_manager",
    accentHex: "#4338CA",
    badgeClass:
      "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200",
  },
  WAREHOUSE_MATERIALS: {
    code: "WAREHOUSE_MATERIALS",
    labelAr: "المستودع والمواد",
    shortLabelAr: "المستودع",
    responsibilityAr: "التحقق من الرصيد المتاح، استلام التوريدات، وتنفيذ أوامر الصرف الفعلية.",
    defaultRole: "warehouse_officer",
    accentHex: "#0F766E",
    badgeClass:
      "border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200",
  },
  QUALITY: {
    code: "QUALITY",
    labelAr: "الجودة",
    shortLabelAr: "الجودة",
    responsibilityAr: "تنفيذ بوابة الفحص النهائي المستقلة وإدارة عدم المطابقة وإعادة العمل.",
    defaultRole: "quality_inspector",
    accentHex: "#6D28D9",
    badgeClass:
      "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200",
  },
  FINANCE_DELIVERY: {
    code: "FINANCE_DELIVERY",
    labelAr: "المالية والتسليم",
    shortLabelAr: "المالية والتسليم",
    responsibilityAr: "تأكيد الدفعات المعلقة، رفع الحجز المالي، والتحقق من أهلية التسليم.",
    defaultRole: "finance_officer",
    accentHex: "#0E6B4E",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
};

// ============================================================================
// STATUS & PRIORITY VISUAL METADATA (Color + Icon/Label — Never Color Alone)
// ============================================================================

export const WORKFLOW_STAGE_STATUS_META: Record<
  WorkflowStageStatus,
  { labelAr: string; badgeClass: string; nodeFill: string; nodeStroke: string; textHex: string }
> = {
  COMPLETED: {
    labelAr: "مكتملة",
    badgeClass:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
    nodeFill: "#ECFDF5",
    nodeStroke: "#0E6B4E",
    textHex: "#065F46",
  },
  CURRENT: {
    labelAr: "حالية",
    badgeClass:
      "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200",
    nodeFill: "#FFFBEB",
    nodeStroke: "#B87A3D",
    textHex: "#78350F",
  },
  AWAITING_ACTION: {
    labelAr: "بانتظار إجراء",
    badgeClass:
      "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
    nodeFill: "#F0F9FF",
    nodeStroke: "#0369A1",
    textHex: "#0C4A6E",
  },
  STOPPED: {
    labelAr: "متوقفة",
    badgeClass:
      "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
    nodeFill: "#FFF1F2",
    nodeStroke: "#BE123C",
    textHex: "#881337",
  },
  DELAYED: {
    labelAr: "متأخرة",
    badgeClass:
      "border-orange-400 bg-orange-50 text-orange-950 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200",
    nodeFill: "#FFF7ED",
    nodeStroke: "#C2410C",
    textHex: "#7C2D12",
  },
  UPCOMING: {
    labelAr: "قادمة",
    badgeClass:
      "border-stone-300 bg-stone-50 text-stone-700 dark:border-stone-700 dark:bg-stone-800/70 dark:text-stone-300",
    nodeFill: "#FAF8F5",
    nodeStroke: "#B8ADA0",
    textHex: "#5C534B",
  },
  NOT_APPLICABLE: {
    labelAr: "لا تنطبق",
    badgeClass:
      "border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400",
    nodeFill: "#F1F5F9",
    nodeStroke: "#94A3B8",
    textHex: "#64748B",
  },
};

export const WORKFLOW_ORDER_STATUS_META: Record<
  WorkflowOverallOrderStatus,
  { labelAr: string; badgeClass: string }
> = {
  DRAFT: {
    labelAr: "مسودة",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
  },
  SUBMITTED: {
    labelAr: "مُرسل",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
  },
  IN_REVIEW: {
    labelAr: "قيد المراجعة",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
  },
  CORRECTION_REQUIRED: {
    labelAr: "يحتاج إلى تصحيح",
    badgeClass: "border-orange-400 bg-orange-50 text-orange-950 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200",
  },
  AWAITING_APPROVAL: {
    labelAr: "بانتظار الاعتماد",
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200",
  },
  APPROVED: {
    labelAr: "معتمد — بانتظار إطلاق الإنتاج",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200",
  },
  IN_PRODUCTION: {
    labelAr: "قيد الإنتاج",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200",
  },
  QUALITY_CHECK: {
    labelAr: "تحت فحص الجودة",
    badgeClass: "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200",
  },
  READY_FOR_DELIVERY: {
    labelAr: "جاهز إنتاجياً",
    badgeClass: "border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200",
  },
  DELIVERED: {
    labelAr: "تم التسليم",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
  REJECTED: {
    labelAr: "مرفوض",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
  },
  CANCELLED: {
    labelAr: "ملغى",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300",
  },
};

export const WORKFLOW_TASK_STATUS_META: Record<
  WorkflowTaskStatus,
  { labelAr: string; badgeClass: string; isOpen: boolean }
> = {
  NEW: {
    labelAr: "جديدة",
    badgeClass: "border-slate-300 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200",
    isOpen: true,
  },
  READY: {
    labelAr: "جاهزة للتنفيذ",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
    isOpen: true,
  },
  IN_PROGRESS: {
    labelAr: "قيد المعالجة",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200",
    isOpen: true,
  },
  WAITING_DEPENDENCY: {
    labelAr: "بانتظار اعتماد أو شرط",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200",
    isOpen: true,
  },
  BLOCKED: {
    labelAr: "متوقفة",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
    isOpen: true,
  },
  COMPLETED: {
    labelAr: "مكتملة",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
    isOpen: false,
  },
  CANCELLED: {
    labelAr: "ملغاة وفق سياسة",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-400",
    isOpen: false,
  },
  REASSIGNED: {
    labelAr: "أُعيد إسنادها",
    badgeClass: "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200",
    isOpen: true,
  },
};

export const WORKFLOW_TASK_TYPE_LABELS: Record<WorkflowTaskType, string> = {
  ORDER_REVIEW: "مراجعة طلب",
  CORRECTION_FIX: "تصحيح بيانات طلب",
  APPROVAL_DECISION: "قرار اعتماد طلب",
  WORK_ORDER_PLAN: "تخطيط أمر تشغيل",
  WORK_ORDER_RELEASE: "إطلاق أمر تشغيل",
  MATERIAL_SHORTAGE: "معالجة نقص مواد",
  REVISION_REVIEW: "مراجعة تعديل مواصفات (ECM)",
  QUALITY_INSPECTION: "فحص جودة نهائي",
  REWORK_FOLLOWUP: "متابعة إعادة عمل",
  PAYMENT_CONFIRMATION: "تأكيد دفعة معلقة",
  DELIVERY_CLEARANCE: "استكمال شروط التسليم",
  COORDINATION: "متابعة تنسيقية",
};

export const WORKFLOW_PRIORITY_META: Record<
  WorkflowPriority,
  { labelAr: string; weight: number; badgeClass: string }
> = {
  urgent: {
    labelAr: "عاجلة",
    weight: 4,
    badgeClass: "border-rose-400 bg-rose-100 text-rose-950 dark:border-rose-700 dark:bg-rose-950/70 dark:text-rose-200",
  },
  high: {
    labelAr: "مرتفعة",
    weight: 3,
    badgeClass: "border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200",
  },
  normal: {
    labelAr: "عادية",
    weight: 2,
    badgeClass: "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200",
  },
  low: {
    labelAr: "منخفضة",
    weight: 1,
    badgeClass: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300",
  },
};

export const WORKFLOW_BLOCKER_CATEGORY_META: Record<
  WorkflowBlockerCategory,
  { labelAr: string; accentHex: string; badgeClass: string }
> = {
  INCOMPLETE_DATA: {
    labelAr: "بيانات طلب ناقصة",
    accentHex: "#D97706",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
  },
  CORRECTION_REQUIRED: {
    labelAr: "تصحيح مطلوب",
    accentHex: "#EA580C",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200",
  },
  PENDING_APPROVAL: {
    labelAr: "اعتماد معلق",
    accentHex: "#B87A3D",
    badgeClass: "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200",
  },
  CONFIG_RULE_BLOCKER: {
    labelAr: "قاعدة تكوين مانعة",
    accentHex: "#DC2626",
    badgeClass: "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200",
  },
  UNRESOLVED_REVISION: {
    labelAr: "مراجعة مواصفات غير محسومة",
    accentHex: "#C2410C",
    badgeClass: "border-orange-400 bg-orange-50 text-orange-950 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200",
  },
  WO_NOT_ELIGIBLE: {
    labelAr: "أمر تشغيل غير مؤهل للإطلاق",
    accentHex: "#4338CA",
    badgeClass: "border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200",
  },
  MATERIAL_SHORTAGE: {
    labelAr: "نقص مواد",
    accentHex: "#0F766E",
    badgeClass: "border-teal-400 bg-teal-50 text-teal-950 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200",
  },
  PRODUCTION_HOLD: {
    labelAr: "إيقاف إنتاجي",
    accentHex: "#BE123C",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200",
  },
  QUALITY_FAILURE: {
    labelAr: "فشل جودة",
    accentHex: "#7C3AED",
    badgeClass: "border-violet-400 bg-violet-50 text-violet-950 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200",
  },
  OPEN_REWORK: {
    labelAr: "إعادة عمل مفتوحة",
    accentHex: "#6D28D9",
    badgeClass: "border-purple-400 bg-purple-50 text-purple-950 dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-200",
  },
  PAYMENT_HOLD: {
    labelAr: "مانع سداد / حجز تسليم",
    accentHex: "#0E6B4E",
    badgeClass: "border-emerald-400 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
  MISSING_DOCUMENT: {
    labelAr: "مستند مطلوب",
    accentHex: "#5C534B",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200",
  },
  ADMIN_DECISION: {
    labelAr: "قرار إداري معلق",
    accentHex: "#171412",
    badgeClass: "border-stone-400 bg-stone-100 text-stone-900 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100",
  },
};

export const WORKFLOW_BLOCKER_SCOPE_META: Record<
  WorkflowBlockerScope,
  { labelAr: string; badgeClass: string }
> = {
  ORDER: {
    labelAr: "على الطلب بالكامل",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200",
  },
  BATCH: {
    labelAr: "جزئي — على دفعة محددة",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
  },
  DOORS: {
    labelAr: "جزئي — على أبواب محددة",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
  },
  TASK: {
    labelAr: "على مهمة محددة فقط",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200",
  },
};

export const WORKFLOW_BLOCKER_SEVERITY_META: Record<
  WorkflowBlockerSeverity,
  { labelAr: string; badgeClass: string; weight: number }
> = {
  CRITICAL: {
    labelAr: "حرج",
    badgeClass: "border-rose-500 bg-rose-100 text-rose-950 dark:border-rose-700 dark:bg-rose-950/70 dark:text-rose-200",
    weight: 4,
  },
  HIGH: {
    labelAr: "مرتفع",
    badgeClass: "border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200",
    weight: 3,
  },
  MEDIUM: {
    labelAr: "متوسط",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
    weight: 2,
  },
  LOW: {
    labelAr: "منخفض",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300",
    weight: 1,
  },
};

export const WORKFLOW_BLOCKER_STATUS_META: Record<
  WorkflowBlockerStatus,
  { labelAr: string; badgeClass: string }
> = {
  OPEN: {
    labelAr: "مفتوح",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200",
  },
  IN_TREATMENT: {
    labelAr: "قيد المعالجة",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
  },
  RESOLVED: {
    labelAr: "تمت معالجته (مؤرشف)",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
};

// ============================================================================
// RBAC ROLES & PERMISSIONS MATRIX (Section 35 — aligned with Screen 18 IAM)
// ============================================================================

export const WORKFLOW_ROLE_PERMISSIONS: Record<
  WorkflowRoleKey,
  WorkflowRolePermissions
> = {
  factory_manager: {
    key: "factory_manager",
    titleAr: "مدير المصنع",
    defaultActorId: "USR-FM-001",
    defaultActorName: "م. عبدالكريم السديري",
    departmentCode: "FACTORY_MANAGEMENT",
    canViewControlCenter: true,
    canViewAllOrders: true,
    allowedDepartments: WORKFLOW_DEPARTMENTS_ORDER,
    canReassignTasks: true,
    canEditSchedules: true,
    canEscalate: true,
    canAddCoordinationNote: true,
    canResolveBlockers: true,
    canImportExportJson: true,
    canRunDemoSimulation: true,
    scopeSummaryAr:
      "إشراف شامل على سير العمل ومراقبة التعثرات وإعادة إسناد المهام المسموحة وتحديد الأولويات والتصعيد عبر كافة الأقسام.",
  },
  production_manager: {
    key: "production_manager",
    titleAr: "مدير الإنتاج",
    defaultActorId: "USR-PM-001",
    defaultActorName: "م. راشد القحطاني",
    departmentCode: "PRODUCTION_WO",
    canViewControlCenter: true,
    canViewAllOrders: false, // Sees orders that reached approval/planning/production/quality/delivery
    allowedDepartments: [
      "PRODUCTION_WO",
      "WAREHOUSE_MATERIALS",
      "QUALITY",
      "FACTORY_MANAGEMENT",
    ],
    canReassignTasks: true,
    canEditSchedules: true,
    canEscalate: true,
    canAddCoordinationNote: true,
    canResolveBlockers: true,
    canImportExportJson: true,
    canRunDemoSimulation: true,
    scopeSummaryAr:
      "متابعة الطلبات التي بلغت التخطيط أو الإنتاج، أوامر التشغيل، الموانع الإنتاجية، وإدارة المهام التنسيقية الإنتاجية.",
  },
  coordinator: {
    key: "coordinator",
    titleAr: "منسق الطلبات",
    defaultActorId: "USR-CO-001",
    defaultActorName: "أ. ريم الشهري",
    departmentCode: "COORDINATION_REVIEW",
    canViewControlCenter: true,
    canViewAllOrders: true,
    allowedDepartments: [
      "SALES_DISTRIBUTOR",
      "COORDINATION_REVIEW",
      "FACTORY_MANAGEMENT",
      "FINANCE_DELIVERY",
    ],
    canReassignTasks: true,
    canEditSchedules: false,
    canEscalate: true,
    canAddCoordinationNote: true,
    canResolveBlockers: false,
    canImportExportJson: true,
    canRunDemoSimulation: false,
    scopeSummaryAr:
      "متابعة المراجعة والتصحيح وإحالة الطلبات وإسناد المهام التنسيقية المسموحة — دون تجاوز صلاحيات الاعتماد أو المالية.",
  },
  warehouse_officer: {
    key: "warehouse_officer",
    titleAr: "مسؤول المستودع",
    defaultActorId: "USR-WO-001",
    defaultActorName: "أ. فهد المطيري",
    departmentCode: "WAREHOUSE_MATERIALS",
    canViewControlCenter: true,
    canViewAllOrders: false,
    allowedDepartments: ["WAREHOUSE_MATERIALS", "PRODUCTION_WO"],
    canReassignTasks: false,
    canEditSchedules: false,
    canEscalate: true,
    canAddCoordinationNote: true,
    canResolveBlockers: true,
    canImportExportJson: false,
    canRunDemoSimulation: false,
    scopeSummaryAr:
      "يرى المهام والموانع المرتبطة بتوفر المواد والحجوزات وأوامر الصرف ضمن نطاق المستودع فقط.",
  },
  finance_officer: {
    key: "finance_officer",
    titleAr: "مسؤول المالية",
    defaultActorId: "USR-FO-001",
    defaultActorName: "أ. سارة العجلان",
    departmentCode: "FINANCE_DELIVERY",
    canViewControlCenter: true,
    canViewAllOrders: false,
    allowedDepartments: ["FINANCE_DELIVERY"],
    canReassignTasks: false,
    canEditSchedules: false,
    canEscalate: true,
    canAddCoordinationNote: true,
    canResolveBlockers: true,
    canImportExportJson: false,
    canRunDemoSimulation: false,
    scopeSummaryAr:
      "يرى مهام تأكيد الدفعات المعلقة وحجز التسليم المالي المصرح له بها فقط (الشاشة 15).",
  },
  quality_inspector: {
    key: "quality_inspector",
    titleAr: "مسؤول الجودة",
    defaultActorId: "USR-QI-001",
    defaultActorName: "م. نورة الدوسري",
    departmentCode: "QUALITY",
    canViewControlCenter: true,
    canViewAllOrders: false,
    allowedDepartments: ["QUALITY", "PRODUCTION_WO"],
    canReassignTasks: false,
    canEditSchedules: false,
    canEscalate: true,
    canAddCoordinationNote: true,
    canResolveBlockers: true,
    canImportExportJson: false,
    canRunDemoSimulation: false,
    scopeSummaryAr:
      "يرى مهام بوابة فحص الجودة النهائية ومسارات إعادة العمل ضمن نطاق الجودة فقط (الشاشة 12).",
  },
  sales_rep: {
    key: "sales_rep",
    titleAr: "مندوب المبيعات",
    defaultActorId: "USR-SR-001",
    defaultActorName: "خالد العتيبي",
    departmentCode: "SALES_DISTRIBUTOR",
    canViewControlCenter: true,
    canViewAllOrders: false,
    allowedDepartments: ["SALES_DISTRIBUTOR", "COORDINATION_REVIEW"],
    canReassignTasks: false,
    canEditSchedules: false,
    canEscalate: false,
    canAddCoordinationNote: true,
    canResolveBlockers: false,
    canImportExportJson: false,
    canRunDemoSimulation: false,
    scopeSummaryAr:
      "يرى طلبات التصحيح ومتابعة إرسال الطلبات ضمن نطاقه التجاري دون صلاحية الاعتماد أو تأكيد الدفعات.",
  },
  station_worker: {
    key: "station_worker",
    titleAr: "عامل المحطة",
    defaultActorId: "USR-SW-002",
    defaultActorName: "أحمد الحربي",
    departmentCode: "PRODUCTION_WO",
    canViewControlCenter: false,
    canViewAllOrders: false,
    allowedDepartments: [],
    canReassignTasks: false,
    canEditSchedules: false,
    canEscalate: false,
    canAddCoordinationNote: false,
    canResolveBlockers: false,
    canImportExportJson: false,
    canRunDemoSimulation: false,
    scopeSummaryAr:
      "عامل المحطة لا يدير سير العمل الإداري العام — يستخدم شاشة المحطة (11-station) لتنفيذ عمليات محطته المعتمدة فقط.",
  },
  distributor: {
    key: "distributor",
    titleAr: "موزع معتمد",
    defaultActorId: "USR-DIST-001",
    defaultActorName: "معرض الأبواب الحديثة — جدة",
    departmentCode: null,
    canViewControlCenter: false,
    canViewAllOrders: false,
    allowedDepartments: [],
    canReassignTasks: false,
    canEditSchedules: false,
    canEscalate: false,
    canAddCoordinationNote: false,
    canResolveBlockers: false,
    canImportExportJson: false,
    canRunDemoSimulation: false,
    scopeSummaryAr:
      "مركز سير العمل الداخلي غير متاح للموزعين — يُرجى استخدام بوابة الموزع والعميل (/portal).",
  },
  customer: {
    key: "customer",
    titleAr: "عميل",
    defaultActorId: "USR-CUST-001",
    defaultActorName: "مؤسسة الريان للمقاولات",
    departmentCode: null,
    canViewControlCenter: false,
    canViewAllOrders: false,
    allowedDepartments: [],
    canReassignTasks: false,
    canEditSchedules: false,
    canEscalate: false,
    canAddCoordinationNote: false,
    canResolveBlockers: false,
    canImportExportJson: false,
    canRunDemoSimulation: false,
    scopeSummaryAr:
      "مركز سير العمل الداخلي مخصص لفريق المصنع — يمكن متابعة طلباتك عبر صفحة التتبع العامة (/track) أو بوابة العميل (/portal).",
  },
};

export const ROLE_PERMISSION_GRANTS: Record<WorkflowRoleKey, string[]> = {
  factory_manager: [
    "workflow.view",
    "workflow.coordinate",
    "order.review",
    "order.approve",
    "revision.approve",
    "wo.plan",
    "wo.release",
    "delivery.clear",
    "quality.review",
    "inventory.follow_up",
  ],
  production_manager: [
    "workflow.view",
    "workflow.coordinate",
    "wo.plan",
    "wo.release",
    "production.supervise",
    "quality.rework_followup",
    "inventory.follow_up",
  ],
  coordinator: [
    "workflow.view",
    "workflow.coordinate",
    "order.review",
    "order.correction_followup",
    "delivery.coordinate",
  ],
  warehouse_officer: [
    "workflow.view",
    "inventory.verify",
    "inventory.issue",
    "inventory.follow_up",
  ],
  finance_officer: [
    "workflow.view",
    "finance.confirm_payment",
    "finance.clear_delivery_hold",
    "delivery.clear",
  ],
  quality_inspector: [
    "workflow.view",
    "quality.inspect",
    "quality.rework_followup",
    "quality.review",
  ],
  sales_rep: [
    "workflow.view",
    "order.create",
    "order.correction_fix",
    "order.correction_followup",
  ],
  station_worker: ["station.execute"],
  distributor: ["portal.view"],
  customer: ["portal.view"],
};

// ============================================================================
// CANONICAL WORKFLOW DEFINITIONS (v2.1.0 Active + v1.4.0 Historical)
// ============================================================================

export const CANONICAL_TRANSITION_RULES: WorkflowTransitionRuleDef[] = [
  {
    ruleId: "TR-01",
    fromState: "DRAFT",
    toState: "APPROVED",
    allowed: false,
    conditionAr:
      "ممنوع انتقال مسودة مباشرة إلى «معتمد» دون إرسال ومراجعة وقرار اعتماد مخول من الشاشة 07.",
    enforcingScreenCode: "07-approval",
    enforcingHref: "/approval",
  },
  {
    ruleId: "TR-02",
    fromState: "IN_REVIEW",
    toState: "IN_PRODUCTION",
    allowed: false,
    conditionAr:
      "ممنوع إنشاء أو إطلاق أمر تشغيل لطلب غير معتمد؛ يجب اجتياز بوابة الاعتماد (07) أولاً.",
    enforcingScreenCode: "07-approval",
    enforcingHref: "/approval",
  },
  {
    ruleId: "TR-03",
    fromState: "APPROVED",
    toState: "IN_PRODUCTION",
    allowed: true,
    conditionAr:
      "يتطلب إنشاء أمر تشغيل (24) وتغطية المواد المؤكدة واجتياز بوابة الإطلاق العشرية دون مانع مواد مفتوح.",
    enforcingScreenCode: "24-work-orders",
    enforcingHref: "/work-orders",
  },
  {
    ruleId: "TR-04",
    fromState: "IN_PRODUCTION",
    toState: "READY_FOR_DELIVERY",
    allowed: true,
    conditionAr:
      "يتطلب اكتمال جميع الأبواب للمحطات الخمس واجتياز بوابة الجودة النهائية (12) بنسبة 100% دون أي إعادة عمل مفتوحة.",
    enforcingScreenCode: "12-quality",
    enforcingHref: "/quality",
  },
  {
    ruleId: "TR-05",
    fromState: "READY_FOR_DELIVERY",
    toState: "DELIVERED",
    allowed: true,
    conditionAr:
      "يتطلب جاهزية 100% للأبواب + رصيد غير مسدد = 0 (دفعات مؤكدة فقط) + إصدار إذن التسليم وتوقيع الاستلام الميداني (16).",
    enforcingScreenCode: "16-delivery",
    enforcingHref: "/delivery",
  },
];

export const CANONICAL_EXCEPTION_PATHS: WorkflowExceptionPathDef[] = [
  {
    pathId: "EXC-CORRECTION",
    code: "CORRECTION_LOOP",
    titleAr: "مسار تصحيح الطلب",
    fromStage: "REVIEW",
    toStage: "CREATION",
    triggerAr: "نقص مواصفات أو مقاسات عند المراجعة ← مطلوب تصحيح ← إعادة إرسال ← مراجعة.",
    ruleGuaranteeAr:
      "استكمال التصحيح أو حفظ مسودة جديدة يعيد الطلب للمراجعة ولا يعتمده تلقائياً.",
    targetScreenCode: "04-order-review",
    targetHref: "/order-review",
    exampleOrderCode: "ORD-2026-0039",
  },
  {
    pathId: "EXC-SHORTAGE",
    code: "MATERIAL_SHORTAGE",
    titleAr: "مسار نقص المواد",
    fromStage: "PRODUCTION",
    toStage: "PRODUCTION",
    triggerAr: "اعتماد مؤهل ← تخطيط أمر تشغيل ← تحقق المواد ← مانع نقص ← استلام موثق ← إعادة تقييم الإطلاق.",
    ruleGuaranteeAr:
      "التوريد المرتقب لا يرفع المانع، وإغلاق مهمة متابعة لا يغيّر المخزون الفعلي.",
    targetScreenCode: "14-inventory",
    targetHref: "/inventory",
    exampleOrderCode: "ORD-2026-0051",
  },
  {
    pathId: "EXC-REVISION",
    code: "POST_APPROVAL_REVISION",
    titleAr: "مسار مراجعات ما بعد الاعتماد (ECM)",
    fromStage: "PRODUCTION",
    toStage: "APPROVAL",
    triggerAr: "طلب تعديل مواصفات على وحدات معتمدة ← تقييم أثر وموافقة إدارية ← إصدار R02.",
    ruleGuaranteeAr:
      "لا تُطبق مراجعة معلقة على وحدات الإنتاج ولا تُعدّل المواصفات التاريخية صامتاً.",
    targetScreenCode: "08-revision",
    targetHref: "/revisions",
    exampleOrderCode: "ORD-2026-0052",
  },
  {
    pathId: "EXC-REWORK",
    code: "QUALITY_REWORK",
    titleAr: "مسار عدم المطابقة وإعادة العمل",
    fromStage: "QUALITY",
    toStage: "PRODUCTION",
    triggerAr: "فحص جودة ← عدم مطابقة على وحدة محددة ← خطة إعادة عمل ← فحص جديد.",
    ruleGuaranteeAr:
      "لا يصبح الباب جاهزاً بإنشاء خطة إعادة العمل، ولا يُرفض الطلب التجاري لفشل وحدة واحدة.",
    targetScreenCode: "12-quality",
    targetHref: "/quality",
    exampleOrderCode: "ORD-2026-0042",
  },
  {
    pathId: "EXC-PAYMENT",
    code: "PAYMENT_DELIVERY_HOLD",
    titleAr: "مسار حجز التسليم بسبب السداد",
    fromStage: "DELIVERY",
    toStage: "DELIVERY",
    triggerAr: "اكتمال تصنيع وجودة 100% مع وجود رصيد غير مسدد أو دفعة معلقة.",
    ruleGuaranteeAr:
      "لا يعود الطلب للإنتاج، والدفعة المعلقة لا تخفض الرصيد قبل التأكيد المالي الموثق.",
    targetScreenCode: "15-payments",
    targetHref: "/payments",
    exampleOrderCode: "ORD-2026-0058",
  },
];

export const DEFAULT_WORKFLOW_DEFINITIONS: WorkflowDefinitionDto[] = [
  {
    workflowDefinitionId: "WF-DEF-SINDEAN-V2",
    name: "تعريف سير العمل القياسي لمصنع سنديان (أبواب WPC)",
    version: "2.1.0",
    status: "PUBLISHED",
    effectiveAt: "2026-09-01T06:00:00.000Z",
    stages: WORKFLOW_STAGE_NODES,
    transitionRules: CANONICAL_TRANSITION_RULES,
    exceptionPaths: CANONICAL_EXCEPTION_PATHS,
    notesAr:
      "الإصدار التشغيلي المعتمد — يشمل بوابة إصدار أمر التشغيل (24)، الفصل الصارم للمحطات الخمس + بوابة الجودة المستقلة (12)، وحوكمة الموانع الجزئية.",
  },
  {
    workflowDefinitionId: "WF-DEF-SINDEAN-V1",
    name: "تعريف سير العمل التأسيسي لمصنع سنديان (أرشيف تاريخي)",
    version: "1.4.0",
    status: "DEPRECATED",
    effectiveAt: "2026-01-15T06:00:00.000Z",
    stages: WORKFLOW_STAGE_NODES,
    transitionRules: CANONICAL_TRANSITION_RULES,
    exceptionPaths: CANONICAL_EXCEPTION_PATHS,
    notesAr:
      "الإصدار السابق — محفوظ مرجعياً للطلبات التاريخية التي أُنشئت في ظله (مثل ORD-2026-0070) دون إعادة كتابة تاريخها.",
  },
];

// ============================================================================
// SCREEN INTEGRATION ROUTES MAP (Section 36)
// ============================================================================

export const WORKFLOW_SCREEN_ROUTES: Record<
  string,
  { screenCode: string; labelAr: string; baseHref: string }
> = {
  "02-dashboard": { screenCode: "02-dashboard", labelAr: "لوحة التحكم التنفيذية", baseHref: "/dashboard" },
  "03-configurator": { screenCode: "03-configurator", labelAr: "تكوين الأبواب (CPQ)", baseHref: "/configurator" },
  "04-order-review": { screenCode: "04-order-review", labelAr: "مراجعة الطلب", baseHref: "/order-review" },
  "05-orders": { screenCode: "05-orders", labelAr: "إدارة الطلبات", baseHref: "/orders" },
  "06-order-detail": { screenCode: "06-order-detail", labelAr: "تفاصيل الطلب 360°", baseHref: "/orders" },
  "07-approval": { screenCode: "07-approval", labelAr: "اعتماد الطلب", baseHref: "/approval" },
  "08-revision": { screenCode: "08-revision", labelAr: "مراجعات ما بعد الاعتماد", baseHref: "/revisions" },
  "09-documents": { screenCode: "09-documents", labelAr: "المستندات والطباعة", baseHref: "/documents" },
  "10-production-board": { screenCode: "10-production-board", labelAr: "لوحة الإنتاج", baseHref: "/production-board" },
  "11-station": { screenCode: "11-station", labelAr: "محطة العامل", baseHref: "/station" },
  "12-quality": { screenCode: "12-quality", labelAr: "الجودة وإعادة العمل", baseHref: "/quality" },
  "13-delays": { screenCode: "13-delays", labelAr: "المتأخرات والراكد", baseHref: "/delays" },
  "14-inventory": { screenCode: "14-inventory", labelAr: "المخزون والمواد", baseHref: "/inventory" },
  "15-payments": { screenCode: "15-payments", labelAr: "المدفوعات والتحصيلات", baseHref: "/payments" },
  "16-delivery": { screenCode: "16-delivery", labelAr: "إذن التسليم والشحن", baseHref: "/delivery" },
  "17-rules": { screenCode: "17-rules", labelAr: "القواعد والمحطات", baseHref: "/rules" },
  "18-users": { screenCode: "18-users", labelAr: "المستخدمون والأدوار", baseHref: "/users" },
  "19-notifications": { screenCode: "19-notifications", labelAr: "الإشعارات", baseHref: "/notifications" },
  "22-reports": { screenCode: "22-reports", labelAr: "التقارير والتحليلات", baseHref: "/reports" },
  "23-audit": { screenCode: "23-audit", labelAr: "سجل التدقيق", baseHref: "/audit" },
  "24-work-orders": { screenCode: "24-work-orders", labelAr: "أوامر التشغيل", baseHref: "/work-orders" },
};

export function buildWorkflowTargetHref(
  screenCode: string,
  orderCode?: string | null,
  extraParams?: Record<string, string>
): string {
  const entry = WORKFLOW_SCREEN_ROUTES[screenCode];
  if (!entry) return "/orders";
  if (screenCode === "06-order-detail" && orderCode) {
    const sp = new URLSearchParams(extraParams);
    const qs = sp.toString();
    return `/orders/${encodeURIComponent(orderCode)}${qs ? `?${qs}` : ""}`;
  }
  const sp = new URLSearchParams();
  if (orderCode) sp.set("orderId", orderCode);
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      if (v) sp.set(k, v);
    }
  }
  const qs = sp.toString();
  return `${entry.baseHref}${qs ? `?${qs}` : ""}`;
}

export const DOOR_STATION_LABELS_AR: Record<string, string> = {
  NOT_RELEASED: "غير مُطلق بعد",
  CLADDING: "1. التلبيس",
  CUTTING: "2. القص",
  AUTO_LINE: "3. الخط الآلي",
  FRAMES: "4. الحلوق والبراويز",
  PACKAGING: "5. التغليف",
  QUALITY_CHECK: "بوابة الجودة النهائية",
  READY: "جاهز (اجتاز الجودة)",
  DELIVERED: "تم التسليم",
};

export const DOOR_OP_STATE_LABELS_AR: Record<string, { labelAr: string; badgeClass: string }> = {
  NOT_RELEASED: {
    labelAr: "غير مُطلق",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
  QUEUED: {
    labelAr: "في الانتظار",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200",
  },
  IN_PROGRESS: {
    labelAr: "قيد التشغيل",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
  },
  OVERRUN: {
    labelAr: "تجاوز الزمن المرجعي",
    badgeClass: "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200",
  },
  WARNING: {
    labelAr: "اقتراب من الحد الزمني",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-950 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200",
  },
  STOPPED: {
    labelAr: "متوقف بالمحطة",
    badgeClass: "border-red-400 bg-red-50 text-red-950 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200",
  },
  REWORK: {
    labelAr: "إعادة عمل (غير جاهز)",
    badgeClass: "border-purple-400 bg-purple-50 text-purple-950 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-200",
  },
  IN_QC: {
    labelAr: "تحت فحص الجودة",
    badgeClass: "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200",
  },
  READY: {
    labelAr: "جاهز (اجتاز الجودة)",
    badgeClass: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
  DELIVERED: {
    labelAr: "مسلّم",
    badgeClass: "border-teal-300 bg-teal-50 text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200",
  },
};
