import type { LocalizedText } from "@/domain/wpc/types";

export const SINDEAN_ROLE_KEYS = [
  "factory_manager",
  "production_manager",
  "coordinator",
  "sales_rep",
  "station_worker",
  "distributor",
  "customer",
] as const;

export type SindeanRoleKey = (typeof SINDEAN_ROLE_KEYS)[number];

/**
 * Full 10-role canonical SINDEAN IAM role registry (aligned 1:1 with Screen 18 `IamUser.roleId`).
 */
export const ALL_SINDEAN_ROLE_KEYS = [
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
] as const;

export type AnySindeanRoleKey = (typeof ALL_SINDEAN_ROLE_KEYS)[number];

export type PrismaUserRole =
  | "FACTORY_MANAGER"
  | "PRODUCTION_MANAGER"
  | "COORDINATOR"
  | "SALES_REP"
  | "STATION_WORKER"
  | "DISTRIBUTOR"
  | "CUSTOMER";

export interface RoleDefinition {
  key: AnySindeanRoleKey;
  prismaRole: PrismaUserRole;
  title: LocalizedText;
  description: LocalizedText;
  demoEmail: string;
  demoPhoneLocal: string;
  demoUserName: string;
  demoOrganization: string;
  targetRoute: string;
  screenCode: string;
  routeImplemented: boolean;
  fallbackLiveRoute: string;
  fallbackLiveLabel: LocalizedText;
}

export const SINDEAN_ROLES: Record<SindeanRoleKey, RoleDefinition> = {
  factory_manager: {
    key: "factory_manager",
    prismaRole: "FACTORY_MANAGER",
    title: { ar: "مدير المصنع", en: "Factory Manager" },
    description: {
      ar: "الإشراف العام، مؤشرات الأداء، الاعتمادات العليا، وإدارة إعدادات المصنع.",
      en: "Executive oversight, plant KPIs, final approvals & system governance.",
    },
    demoEmail: "manager@sindean.sa",
    demoPhoneLocal: "0501000001",
    demoUserName: "م. عبدالكريم السديري",
    demoOrganization: "مصنع سنديان لأبواب WPC — الرياض",
    targetRoute: "/dashboard",
    screenCode: "02-dashboard",
    routeImplemented: true,
    fallbackLiveRoute: "/dashboard",
    fallbackLiveLabel: { ar: "لوحة تحكم مدير المصنع", en: "Executive Command Center" },
  },
  production_manager: {
    key: "production_manager",
    prismaRole: "PRODUCTION_MANAGER",
    title: { ar: "مدير الإنتاج", en: "Production Manager" },
    description: {
      ar: "متابعة خطة الإنتاج والمحطات الخمس وبوابة الجودة المستقلة والأولويات والاختناقات.",
      en: "Production scheduling across the 5 stations, independent QC gate & bottlenecks.",
    },
    demoEmail: "production@sindean.sa",
    demoPhoneLocal: "0501000002",
    demoUserName: "م. راشد القحطاني",
    demoOrganization: "إدارة الإنتاج — مصنع سنديان الرياض",
    targetRoute: "/production-board",
    screenCode: "10-production-board",
    routeImplemented: true,
    fallbackLiveRoute: "/production-board",
    fallbackLiveLabel: { ar: "لوحة قيادة الإنتاج", en: "Production Control Board" },
  },
  coordinator: {
    key: "coordinator",
    prismaRole: "COORDINATOR",
    title: { ar: "منسق الطلبات", en: "Order Coordinator" },
    description: {
      ar: "مراجعة الطلبات والمواصفات، كشف النواقص، وإعداد الطلبات للاعتماد قبل التصنيع.",
      en: "Order & spec validation, deficiency checks & pre-production readiness.",
    },
    demoEmail: "coordinator@sindean.sa",
    demoPhoneLocal: "0501000003",
    demoUserName: "أ. ريم الشهري",
    demoOrganization: "تنسيق الطلبات — مصنع سنديان الرياض",
    targetRoute: "/orders",
    screenCode: "05-orders",
    routeImplemented: true,
    fallbackLiveRoute: "/orders",
    fallbackLiveLabel: { ar: "قائمة الطلبات", en: "Orders Workspace" },
  },
  sales_rep: {
    key: "sales_rep",
    prismaRole: "SALES_REP",
    title: { ar: "مندوب المبيعات", en: "Sales Representative" },
    description: {
      ar: "متابعة العملاء وعروض الأسعار والطلبات المرتبطة به ضمن حدود صلاحياته.",
      en: "Assigned client accounts, tiered quotes & order follow-up.",
    },
    demoEmail: "khalid.otaibi@sindean.sa",
    demoPhoneLocal: "0501000004",
    demoUserName: "خالد العتيبي",
    demoOrganization: "مبيعات المشاريع — مصنع سنديان",
    targetRoute: "/orders",
    screenCode: "05-orders",
    routeImplemented: true,
    fallbackLiveRoute: "/orders",
    fallbackLiveLabel: { ar: "قائمة الطلبات", en: "Orders Workspace" },
  },
  station_worker: {
    key: "station_worker",
    prismaRole: "STATION_WORKER",
    title: { ar: "عامل المحطة", en: "Station Operator" },
    description: {
      ar: "واجهة تشغيلية مبسطة لمهام المحطة: بدء العمل وإيقافه وتسجيل الإنجاز والإبلاغ عن العيوب.",
      en: "Distraction-free tablet task view: start/pause/finish & defect reporting.",
    },
    demoEmail: "station@sindean.sa",
    demoPhoneLocal: "0501000005",
    demoUserName: "ف. سلمان العتيبي",
    demoOrganization: "محطة القص والتشغيل — مصنع سنديان",
    targetRoute: "/station",
    screenCode: "11-station",
    routeImplemented: true,
    fallbackLiveRoute: "/station",
    fallbackLiveLabel: { ar: "شاشة محطة القص والتشغيل", en: "Shop Floor Station Terminal" },
  },
  distributor: {
    key: "distributor",
    prismaRole: "DISTRIBUTOR",
    title: { ar: "الموزع", en: "Authorized Distributor" },
    description: {
      ar: "إنشاء طلبات المعارض، متابعة مراحل التصنيع، والاطلاع على شرائح التسعير المتدرج.",
      en: "Showroom order creation, live tracking & distributor volume tiers.",
    },
    demoEmail: "modern.doors@sindean.sa",
    demoPhoneLocal: "0501000006",
    demoUserName: "معرض الأبواب الحديثة — جدة",
    demoOrganization: "موزع معتمد — المنطقة الغربية",
    targetRoute: "/portal",
    screenCode: "20-portal",
    routeImplemented: true,
    fallbackLiveRoute: "/portal",
    fallbackLiveLabel: { ar: "بوابة الموزع والعميل", en: "Distributor & Customer Portal" },
  },
  customer: {
    key: "customer",
    prismaRole: "CUSTOMER",
    title: { ar: "العميل", en: "Customer" },
    description: {
      ar: "تقديم طلبات التكوين، متابعة حالة كل باب في التصنيع، ومراجعة مستندات التسليم والضمان.",
      en: "Door configuration requests, live MES tracking & 15-year warranty docs.",
    },
    demoEmail: "alrayyan@sindean.sa",
    demoPhoneLocal: "0501000007",
    demoUserName: "مؤسسة الريان للمقاولات",
    demoOrganization: "عميل مشاريع — الرياض",
    targetRoute: "/portal",
    screenCode: "20-portal",
    routeImplemented: true,
    fallbackLiveRoute: "/portal",
    fallbackLiveLabel: { ar: "بوابة العميل ومتابعة الطلبات", en: "Customer Self-Service Portal" },
  },
};

export const EXTRA_IAM_ROLES: Record<
  "finance_officer" | "warehouse_officer" | "quality_inspector",
  RoleDefinition
> = {
  finance_officer: {
    key: "finance_officer",
    prismaRole: "COORDINATOR",
    title: { ar: "مسؤول المالية والتحصيل", en: "Finance & Collections Officer" },
    description: {
      ar: "مراجعة وتأكيد الإيصالات البنكية، كشوف الحساب، ورفع حجز التسليم بعد التحقق المالي.",
      en: "Payment verification, account statements & delivery payment hold governance.",
    },
    demoEmail: "finance@sindean.sa",
    demoPhoneLocal: "0501000008",
    demoUserName: "أ. فهد المالكي",
    demoOrganization: "الإدارة المالية — مصنع سنديان الرياض",
    targetRoute: "/payments",
    screenCode: "15-payments",
    routeImplemented: true,
    fallbackLiveRoute: "/payments",
    fallbackLiveLabel: { ar: "المدفوعات والتحصيلات", en: "Payments & Collections" },
  },
  warehouse_officer: {
    key: "warehouse_officer",
    prismaRole: "PRODUCTION_MANAGER",
    title: { ar: "أمين المستودع والمخزون", en: "Warehouse & Inventory Officer" },
    description: {
      ar: "إدارة أرصدة المواد وأفلام التشطيب، تنفيذ أوامر الصرف الفعلية، والجرد الدوري.",
      en: "Material & film stock control, warehouse issue execution & stocktake.",
    },
    demoEmail: "warehouse@sindean.sa",
    demoPhoneLocal: "0501000009",
    demoUserName: "أ. ماجد الشمري",
    demoOrganization: "المستودعات والمخزون — مصنع سنديان الرياض",
    targetRoute: "/inventory",
    screenCode: "14-inventory",
    routeImplemented: true,
    fallbackLiveRoute: "/inventory",
    fallbackLiveLabel: { ar: "المخزون والمواد", en: "Inventory & Materials" },
  },
  quality_inspector: {
    key: "quality_inspector",
    prismaRole: "PRODUCTION_MANAGER",
    title: { ar: "مراقب الجودة", en: "Quality Inspector" },
    description: {
      ar: "بوابة فحص الجودة النهائي المستقلة بعد التغليف، توثيق العيوب، وخطط إعادة العمل.",
      en: "Independent post-packaging QC gate, defect classification & rework plans.",
    },
    demoEmail: "quality@sindean.sa",
    demoPhoneLocal: "0501000010",
    demoUserName: "م. نورة الدوسري",
    demoOrganization: "إدارة الجودة — مصنع سنديان الرياض",
    targetRoute: "/quality",
    screenCode: "12-quality",
    routeImplemented: true,
    fallbackLiveRoute: "/quality",
    fallbackLiveLabel: { ar: "فحص الجودة وإعادة العمل", en: "Quality Control & Rework" },
  },
};

export const ALL_SINDEAN_ROLES: Record<AnySindeanRoleKey, RoleDefinition> = {
  ...SINDEAN_ROLES,
  ...EXTRA_IAM_ROLES,
};

export const SINDEAN_ROLES_LIST: RoleDefinition[] = SINDEAN_ROLE_KEYS.map(
  (k) => SINDEAN_ROLES[k]
);

export function resolveRoleDefinition(roleKey: string | null | undefined): RoleDefinition {
  const normalized = (roleKey ?? "").trim().toLowerCase() as AnySindeanRoleKey;
  if (normalized && normalized in ALL_SINDEAN_ROLES) {
    return ALL_SINDEAN_ROLES[normalized];
  }
  return SINDEAN_ROLES.customer;
}

export function roleKeyFromPrisma(prismaRole: PrismaUserRole): SindeanRoleKey {
  const found = SINDEAN_ROLES_LIST.find((r) => r.prismaRole === prismaRole);
  return (found ? found.key : "customer") as SindeanRoleKey;
}

export function prismaRoleFromIamRole(roleKey: AnySindeanRoleKey): PrismaUserRole {
  return resolveRoleDefinition(roleKey).prismaRole;
}
