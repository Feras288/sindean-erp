import { Prisma, type PrismaClient } from "@prisma/client";
import type { CatalogStation5Code } from "../src/domain/catalog-studio/types";
import type { IamRoleKey, IamUserStatus } from "../src/domain/users/types";

/**
 * Concurrency-safe seed for SINDEAN Screen 18 — Identity, Users, Roles & Access
 * Management Center (/users).
 *
 * Seeds 18 realistic synthetic factory & external accounts across all 10 official
 * SINDEAN roles, with consistent bindings, demo sessions, historical station
 * transitions, and non-secret audit logs.
 *
 * Notice:
 * - Zero plaintext passwords are stored anywhere.
 * - All phone numbers are synthetic test ranges (+966501000XXX).
 * - Preserves `source: "LIVE"` user-created accounts during demo reset.
 */

interface SeedUserSpec {
  userId: string;
  fullName: string;
  mobile: string;
  normalizedMobile: string;
  email: string;
  roleId: IamRoleKey;
  accountType: "INTERNAL" | "EXTERNAL";
  status: IamUserStatus;
  mustChangePassword: boolean;
  assignedStationId?: string;
  assignedStationCode?: CatalogStation5Code;
  assignedStationNameAr?: string;
  linkedCustomerId?: string;
  linkedCustomerNameAr?: string;
  linkedDistributorId?: string;
  linkedDistributorNameAr?: string;
  salesScopeId?: string;
  notesAr?: string;
  lastLoginHoursAgo?: number | null;
  createdDaysAgo: number;
  disabledDaysAgo?: number;
  disabledReasonCode?: string;
  disabledReasonAr?: string;
  sessions: Array<{
    sessionId: string;
    deviceLabelAr: string;
    clientSummaryAr: string;
    ipHint: string;
    status: "active" | "expired" | "revoked";
    createdHoursAgo: number;
    lastActivityHoursAgo: number;
    revokedHoursAgo?: number;
    revokedBy?: string;
    revocationReasonAr?: string;
  }>;
  historicalBindings?: Array<{
    bindingId: string;
    bindingType: "STATION" | "CUSTOMER" | "DISTRIBUTOR" | "SALES_SCOPE";
    entityId: string;
    entityCode: string;
    entityNameAr: string;
    daysAgoFrom: number;
    daysAgoUntil: number;
    changeReasonAr: string;
  }>;
}

export const FALLBACK_COMMERCIAL_ACCOUNTS = [
  {
    accountId: "BP-CUST-RAYYAN",
    accountType: "CUSTOMER" as const,
    displayName: "مؤسسة الريان للمقاولات",
    city: "الرياض",
    status: "ACTIVE" as const,
    billingResponsibilityAr:
      "عميل مرجعي للطلب ORD-2026-0042 — السداد المباشر على حساب العميل (billingPartyId = BP-CUST-RAYYAN).",
    isCanonicalReference: true,
  },
  {
    accountId: "BP-DIST-MODERN",
    accountType: "DISTRIBUTOR" as const,
    displayName: "معرض الأبواب الحديثة — جدة",
    city: "جدة",
    status: "ACTIVE" as const,
    billingResponsibilityAr:
      "الموزع المعتمد هو الجهة الملزمة بالسداد لطلباته التجارية (billingPartyId = BP-DIST-MODERN) دون تكرار الذمة على العميل النهائي.",
    isCanonicalReference: true,
  },
  {
    accountId: "BP-DIST-NAJD",
    accountType: "DISTRIBUTOR" as const,
    displayName: "معرض نجد للديكور والأبواب — الرياض",
    city: "الرياض",
    status: "ACTIVE" as const,
    billingResponsibilityAr:
      "موزع معتمد للمنطقة الوسطى — كشف الحساب مرتبط بمعرف billingPartyId المستقل للموزع.",
    isCanonicalReference: false,
  },
  {
    accountId: "BP-CUST-OFOQ",
    accountType: "CUSTOMER" as const,
    displayName: "شركة الأفق للمشاريع السكنية",
    city: "الرياض",
    status: "ACTIVE" as const,
    billingResponsibilityAr:
      "سداد مباشر قبل إصدار إذن التسليم (billingPartyId = BP-CUST-OFOQ).",
    isCanonicalReference: false,
  },
  {
    accountId: "BP-CUST-NOKHBA",
    accountType: "CUSTOMER" as const,
    displayName: "مؤسسة النخبة للتشطيبات",
    city: "الدمام",
    status: "ACTIVE" as const,
    billingResponsibilityAr:
      "سداد مباشر وفق جدول الاستحقاقات المرحلية (billingPartyId = BP-CUST-NOKHBA).",
    isCanonicalReference: false,
  },
  {
    accountId: "BP-CUST-BAINA",
    accountType: "CUSTOMER" as const,
    displayName: "مجموعة البناء المتقدم",
    city: "جدة",
    status: "ACTIVE" as const,
    billingResponsibilityAr:
      "عميل نهائي لطلبات الموزع — الالتزام المالي لطلب ORD-2026-0061 على الموزع وليس على هذا الحساب.",
    isCanonicalReference: false,
  },
  {
    accountId: "BP-CUST-DAR",
    accountType: "CUSTOMER" as const,
    displayName: "شركة دار المعمار للتطوير",
    city: "الخبر",
    status: "ACTIVE" as const,
    billingResponsibilityAr:
      "سداد مباشر لمشاريع الفلل والمجمعات (billingPartyId = BP-CUST-DAR).",
    isCanonicalReference: false,
  },
];

export async function seedIamUsersData(
  prisma: PrismaClient,
  forceResetDemo = false
): Promise<void> {
  if (!forceResetDemo) {
    const existingCount = await prisma.iamUser.count();
    if (existingCount > 0) return;
  }

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

  if (forceResetDemo) {
    // Rule 3.5: preserve live user-created accounts; remove ONLY SEEDED & IMPORTED_JSON
    await prisma.$transaction([
      prisma.iamAuditEvent.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.iamPasswordResetEvent.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.iamUserSession.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.iamUserBinding.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.iamUser.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
    ]);
  }

  const seedSpecs: SeedUserSpec[] = [
    // 1. Sole Active Factory Manager out-of-the-box -> immediately tests Last Admin Protection (Scenarios 13 & 14)!
    {
      userId: "USR-FM-001",
      fullName: "م. عبدالكريم السديري",
      mobile: "050 100 0001",
      normalizedMobile: "+966501000001",
      email: "manager@sindean.sa",
      roleId: "factory_manager",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      notesAr:
        "مدير المصنع الرئيسي والمسؤول الإداري الأعلى عن الاعتمادات ونشر القواعد والكتالوج وإدارة الحسابات.",
      lastLoginHoursAgo: 1.5,
      createdDaysAgo: 180,
      sessions: [
        {
          sessionId: "SES-DEMO-001",
          deviceLabelAr: "محطة مكتب المدير — Windows 11 / Edge",
          clientSummaryAr: "شبكة المصنع الداخلية — الرياض",
          ipHint: "10.20.1.11",
          status: "active",
          createdHoursAgo: 4,
          lastActivityHoursAgo: 0.2,
        },
        {
          sessionId: "SES-DEMO-002",
          deviceLabelAr: "جهاز لوحي تنفيذي — iPadOS / Safari",
          clientSummaryAr: "جولة إشرافية — صالة الإنتاج",
          ipHint: "10.20.4.28",
          status: "active",
          createdHoursAgo: 18,
          lastActivityHoursAgo: 2.1,
        },
      ],
    },
    // 2. Second Factory Manager currently disabled -> reactivate to test Scenario 16 + multi-admin!
    {
      userId: "USR-FM-002",
      fullName: "م. تركي المنصور",
      mobile: "050 100 0011",
      normalizedMobile: "+966501000011",
      email: "turki.mansour@sindean.sa",
      roleId: "factory_manager",
      accountType: "INTERNAL",
      status: "disabled",
      mustChangePassword: true,
      notesAr:
        "نائب مدير المصنع (معطل مؤقتاً خلال فترة الإجازة والانتداب؛ يمكن إعادة تفعيله لتوفير مدير نشط ثانٍ).",
      lastLoginHoursAgo: 24 * 19,
      createdDaysAgo: 165,
      disabledDaysAgo: 14,
      disabledReasonCode: "ROLE_TRANSFER",
      disabledReasonAr: "نقل مهام — انتداب خارجي مؤقت",
      sessions: [
        {
          sessionId: "SES-DEMO-003",
          deviceLabelAr: "حاسب محمول إداري — macOS / Chrome",
          clientSummaryAr: "تم إبطال الجلسة تلقائياً عند تعطيل الحساب",
          ipHint: "10.20.1.19",
          status: "revoked",
          createdHoursAgo: 24 * 20,
          lastActivityHoursAgo: 24 * 19,
          revokedHoursAgo: 24 * 14,
          revokedBy: "م. عبدالكريم السديري",
          revocationReasonAr: "إبطال تلقائي عند تعطيل الحساب (نقل مهام)",
        },
      ],
    },
    // 3. Production Manager
    {
      userId: "USR-PM-001",
      fullName: "م. راشد القحطاني",
      mobile: "050 100 0002",
      normalizedMobile: "+966501000002",
      email: "production@sindean.sa",
      roleId: "production_manager",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      notesAr: "مدير الإنتاج والمشرف المباشر على المحطات الخمس وأوامر التشغيل والاختناقات.",
      lastLoginHoursAgo: 2.3,
      createdDaysAgo: 170,
      sessions: [
        {
          sessionId: "SES-DEMO-004",
          deviceLabelAr: "شاشة برج مراقبة الإنتاج — Windows / Chrome",
          clientSummaryAr: "مكتب الإنتاج — صالة التصنيع",
          ipHint: "10.20.2.15",
          status: "active",
          createdHoursAgo: 6,
          lastActivityHoursAgo: 0.4,
        },
      ],
    },
    // 4. Order Coordinator (2 active sessions -> great for Scenario 15)
    {
      userId: "USR-CO-001",
      fullName: "أ. ريم الشهري",
      mobile: "050 100 0003",
      normalizedMobile: "+966501000003",
      email: "coordinator@sindean.sa",
      roleId: "coordinator",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      notesAr: "منسقة مراجعة الطلبات والمواصفات وإحالتها للاعتماد وتنسيق التسليمات.",
      lastLoginHoursAgo: 3.0,
      createdDaysAgo: 155,
      sessions: [
        {
          sessionId: "SES-DEMO-005",
          deviceLabelAr: "حاسب مكتب التنسيق — Windows / Chrome",
          clientSummaryAr: "مكتب تنسيق الطلبات — الرياض",
          ipHint: "10.20.3.10",
          status: "active",
          createdHoursAgo: 5.5,
          lastActivityHoursAgo: 0.6,
        },
        {
          sessionId: "SES-DEMO-006",
          deviceLabelAr: "متصفح الجوال — iOS / Safari",
          clientSummaryAr: "متابعة عاجلة لمواصفات ORD-2026-0042",
          ipHint: "10.20.9.44",
          status: "active",
          createdHoursAgo: 12,
          lastActivityHoursAgo: 3.1,
        },
      ],
    },
    // 5. Canonical Sales Rep — خالد العتيبي (linked to ORD-2026-0042, 2 active sessions -> Scenarios 9, 15, 19)
    {
      userId: "USR-SR-001",
      fullName: "خالد العتيبي",
      mobile: "050 100 0004",
      normalizedMobile: "+966501000004",
      email: "khalid.otaibi@sindean.sa",
      roleId: "sales_rep",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      salesScopeId: "SALES-KHALID",
      notesAr:
        "مندوب المبيعات المرتبط بالطلب المرجعي ORD-2026-0042 (مؤسسة الريان للمقاولات) — يسجل دفعات معلقة فقط دون صلاحية التأكيد.",
      lastLoginHoursAgo: 4.2,
      createdDaysAgo: 140,
      sessions: [
        {
          sessionId: "SES-DEMO-007",
          deviceLabelAr: "جهاز مبيعات ميداني — Android / Chrome",
          clientSummaryAr: "زيارات عملاء الرياض",
          ipHint: "10.20.8.21",
          status: "active",
          createdHoursAgo: 8,
          lastActivityHoursAgo: 1.2,
        },
        {
          sessionId: "SES-DEMO-008",
          deviceLabelAr: "حاسب محمول — Windows / Edge",
          clientSummaryAr: "صالة عرض سنديان — الرياض",
          ipHint: "10.20.3.22",
          status: "active",
          createdHoursAgo: 26,
          lastActivityHoursAgo: 5.4,
        },
      ],
    },
    // 6. Disabled Sales Rep (proves preserved history & revoked sessions)
    {
      userId: "USR-SR-002",
      fullName: "عمر الدوسري",
      mobile: "050 100 0014",
      normalizedMobile: "+966501000014",
      email: "omar.dosari@sindean.sa",
      roleId: "sales_rep",
      accountType: "INTERNAL",
      status: "disabled",
      mustChangePassword: false,
      salesScopeId: "SALES-OMAR-HIST",
      notesAr:
        "مندوب مبيعات سابق — تم تعطيل الحساب مع الإبقاء على كامل طلباته وتحصيلاته التاريخية دون حذف.",
      lastLoginHoursAgo: 24 * 38,
      createdDaysAgo: 210,
      disabledDaysAgo: 32,
      disabledReasonCode: "EMPLOYMENT_ENDED",
      disabledReasonAr: "انتهاء العلاقة الوظيفية",
      sessions: [
        {
          sessionId: "SES-DEMO-009",
          deviceLabelAr: "جهاز لوحي ميداني — Android / Chrome",
          clientSummaryAr: "جلسة سابقة أُبطلت عند إنهاء الخدمة",
          ipHint: "10.20.8.55",
          status: "revoked",
          createdHoursAgo: 24 * 39,
          lastActivityHoursAgo: 24 * 38,
          revokedHoursAgo: 24 * 32,
          revokedBy: "م. عبدالكريم السديري",
          revocationReasonAr: "إبطال تلقائي عند تعطيل الحساب (انتهاء العلاقة الوظيفية)",
        },
      ],
    },
    // 7. Finance Officer
    {
      userId: "USR-FO-001",
      fullName: "أ. سارة العجلان",
      mobile: "050 100 0008",
      normalizedMobile: "+966501000008",
      email: "finance@sindean.sa",
      roleId: "finance_officer",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      notesAr:
        "مسؤولة تأكيد الحوالات والتحصيلات المعلقة ومراجعة كشوف الحساب وحجز التسليم المالي (الشاشة 15).",
      lastLoginHoursAgo: 0.9,
      createdDaysAgo: 150,
      sessions: [
        {
          sessionId: "SES-DEMO-010",
          deviceLabelAr: "محطة الإدارة المالية — Windows / Edge",
          clientSummaryAr: "قسم المالية والتحصيل — الرياض",
          ipHint: "10.20.1.34",
          status: "active",
          createdHoursAgo: 5,
          lastActivityHoursAgo: 0.3,
        },
      ],
    },
    // 8. Warehouse Officer
    {
      userId: "USR-WO-001",
      fullName: "أ. فهد المطيري",
      mobile: "050 100 0009",
      normalizedMobile: "+966501000009",
      email: "warehouse@sindean.sa",
      roleId: "warehouse_officer",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      notesAr:
        "مسؤول المستودع المخول باستلام التوريدات وتنفيذ الخصم الفعلي لأوامر صرف المواد (الشاشة 14).",
      lastLoginHoursAgo: 2.8,
      createdDaysAgo: 145,
      sessions: [
        {
          sessionId: "SES-DEMO-011",
          deviceLabelAr: "جهاز مستودع المواد الخام — Android Tablet",
          clientSummaryAr: "مستودع المواد وأفلام التشطيب",
          ipHint: "10.20.5.12",
          status: "active",
          createdHoursAgo: 7,
          lastActivityHoursAgo: 1.1,
        },
      ],
    },
    // 9. Quality Inspector
    {
      userId: "USR-QI-001",
      fullName: "م. نورة الدوسري",
      mobile: "050 100 0010",
      normalizedMobile: "+966501000010",
      email: "quality@sindean.sa",
      roleId: "quality_inspector",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      notesAr:
        "فاحصة بوابة الجودة النهائية المستقلة بعد التغليف وتوثيق العيوب وإعادة العمل (الشاشة 12).",
      lastLoginHoursAgo: 1.9,
      createdDaysAgo: 135,
      sessions: [
        {
          sessionId: "SES-DEMO-012",
          deviceLabelAr: "جهاز بوابة فحص الجودة — iPad / Safari",
          clientSummaryAr: "منطقة الفحص النهائي QC-1",
          ipHint: "10.20.6.18",
          status: "active",
          createdHoursAgo: 5,
          lastActivityHoursAgo: 0.8,
        },
      ],
    },
    // 10–15. Six Station Workers across all 5 Canonical Stations (CUTTING has 2 workers!)
    {
      userId: "USR-SW-001",
      fullName: "م. فهد العنزي",
      mobile: "050 100 0101",
      normalizedMobile: "+966501000101",
      email: "fahad.anazi@sindean.sa",
      roleId: "station_worker",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      assignedStationId: "ST-CLADDING",
      assignedStationCode: "CLADDING",
      assignedStationNameAr: "التلبيس",
      notesAr: "مشرف خط التلبيس ومكبس PUR (الوردية الصباحية).",
      lastLoginHoursAgo: 3.4,
      createdDaysAgo: 160,
      sessions: [
        {
          sessionId: "SES-DEMO-013",
          deviceLabelAr: "شاشة محطة التلبيس 01 — Touch Terminal",
          clientSummaryAr: "خط التلبيس — الوردية الصباحية",
          ipHint: "10.20.11.1",
          status: "active",
          createdHoursAgo: 6,
          lastActivityHoursAgo: 0.7,
        },
      ],
    },
    // Canonical Worker for Scenarios 10 & 20: أحمد الحربي -> محطة القص!
    {
      userId: "USR-SW-002",
      fullName: "أحمد الحربي",
      mobile: "050 100 0102",
      normalizedMobile: "+966501000102",
      email: "ahmad.harbi@sindean.sa",
      roleId: "station_worker",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      assignedStationId: "ST-CUTTING",
      assignedStationCode: "CUTTING",
      assignedStationNameAr: "القص",
      notesAr:
        "فني محطة القص الدقيق — مرتبط بمحطة تشغيل واحدة فعالة (القص) وممنوع من تشغيل الخط الآلي.",
      lastLoginHoursAgo: 2.1,
      createdDaysAgo: 130,
      sessions: [
        {
          sessionId: "SES-DEMO-014",
          deviceLabelAr: "جهاز مسح محطة القص — Industrial Tablet",
          clientSummaryAr: "محطة القص الدقيق — صالة ب",
          ipHint: "10.20.11.2",
          status: "active",
          createdHoursAgo: 5.2,
          lastActivityHoursAgo: 0.5,
        },
      ],
      historicalBindings: [
        {
          bindingId: "BND-HIST-001",
          bindingType: "STATION",
          entityId: "ST-CLADDING",
          entityCode: "CLADDING",
          entityNameAr: "التلبيس",
          daysAgoFrom: 130,
          daysAgoUntil: 75,
          changeReasonAr: "تعيين تأسيسي سابق قبل النقل التشغيلي إلى محطة القص",
        },
      ],
    },
    {
      userId: "USR-SW-003",
      fullName: "فني ماجد القحطاني",
      mobile: "050 100 0103",
      normalizedMobile: "+966501000103",
      email: "majed.qahtani@sindean.sa",
      roleId: "station_worker",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      assignedStationId: "ST-AUTO_LINE",
      assignedStationCode: "AUTO_LINE",
      assignedStationNameAr: "الخط الآلي",
      notesAr: "مشغّل خط CNC الآلي (يتعامل مع الباب DR-000488).",
      lastLoginHoursAgo: 1.3,
      createdDaysAgo: 125,
      sessions: [
        {
          sessionId: "SES-DEMO-015",
          deviceLabelAr: "محطة CNC الخط الآلي — Industrial Terminal",
          clientSummaryAr: "الخط الآلي CNC-02",
          ipHint: "10.20.11.3",
          status: "active",
          createdHoursAgo: 4.8,
          lastActivityHoursAgo: 0.25,
        },
      ],
    },
    {
      userId: "USR-SW-004",
      fullName: "فني سلطان الحربي",
      mobile: "050 100 0104",
      normalizedMobile: "+966501000104",
      email: "sultan.harbi@sindean.sa",
      roleId: "station_worker",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      assignedStationId: "ST-FRAMES",
      assignedStationCode: "FRAMES",
      assignedStationNameAr: "الحلوق والبراويز",
      notesAr: "مسؤول وحدة الحلوق والبراويز وتركيب ربر العزل والأقفال.",
      lastLoginHoursAgo: 26,
      createdDaysAgo: 120,
      sessions: [
        {
          sessionId: "SES-DEMO-016",
          deviceLabelAr: "جهاز محطة الحلوق والبراويز — Tablet",
          clientSummaryAr: "وحدة الحلوق والبراويز",
          ipHint: "10.20.11.4",
          status: "active",
          createdHoursAgo: 6,
          lastActivityHoursAgo: 1.4,
        },
      ],
    },
    {
      userId: "USR-SW-005",
      fullName: "فني طارق الشمري",
      mobile: "050 100 0105",
      normalizedMobile: "+966501000105",
      email: "tariq.shammari@sindean.sa",
      roleId: "station_worker",
      accountType: "INTERNAL",
      status: "active",
      mustChangePassword: false,
      assignedStationId: "ST-PACKAGING",
      assignedStationCode: "PACKAGING",
      assignedStationNameAr: "التغليف",
      notesAr: "مسؤول محطة التغليف وحماية الزوايا قبل الانتقال لبوابة الجودة.",
      lastLoginHoursAgo: 27,
      createdDaysAgo: 115,
      sessions: [
        {
          sessionId: "SES-DEMO-017",
          deviceLabelAr: "محطة التغليف — Touch Terminal",
          clientSummaryAr: "منتهية بعد انتهاء الوردية السابقة",
          ipHint: "10.20.11.5",
          status: "expired",
          createdHoursAgo: 34,
          lastActivityHoursAgo: 26.5,
        },
      ],
    },
    // Pending activation worker who has NEVER logged in (Scenario 23 + multi-worker per station!)
    {
      userId: "USR-SW-006",
      fullName: "فني يوسف البقمي",
      mobile: "050 100 0106",
      normalizedMobile: "+966501000106",
      email: "yousef.buqami@sindean.sa",
      roleId: "station_worker",
      accountType: "INTERNAL",
      status: "pending_activation",
      mustChangePassword: true,
      assignedStationId: "ST-CUTTING",
      assignedStationCode: "CUTTING",
      assignedStationNameAr: "القص",
      notesAr:
        "عامل جديد مسند لمحطة القص (الوردية المسائية) — أُصدر له حساب إداري وبانتظار التفعيل وتغيير كلمة المرور المؤقتة.",
      lastLoginHoursAgo: null,
      createdDaysAgo: 1,
      sessions: [],
    },
    // 16 & 17. Two independent external users bound to the SAME distributor account (Section 39!)
    {
      userId: "USR-DIST-001",
      fullName: "أ. وليد باوزير",
      mobile: "050 100 0201",
      normalizedMobile: "+966501000201",
      email: "waleed@moderndoors-jed.sa",
      roleId: "distributor",
      accountType: "EXTERNAL",
      status: "active",
      mustChangePassword: false,
      linkedDistributorId: "BP-DIST-MODERN",
      linkedDistributorNameAr: "معرض الأبواب الحديثة — جدة",
      notesAr:
        "مدير المشتريات لدى الموزع — يرى طلبات ومستندات معرض الأبواب الحديثة فقط (لا يرى موزعين آخرين).",
      lastLoginHoursAgo: 5.5,
      createdDaysAgo: 110,
      sessions: [
        {
          sessionId: "SES-DEMO-018",
          deviceLabelAr: "بوابة الموزع — Windows / Chrome",
          clientSummaryAr: "جدة — معرض الأبواب الحديثة",
          ipHint: "198.51.100.14",
          status: "active",
          createdHoursAgo: 5.5,
          lastActivityHoursAgo: 2.0,
        },
      ],
    },
    {
      userId: "USR-DIST-002",
      fullName: "أ. ماجد الحربي",
      mobile: "050 100 0202",
      normalizedMobile: "+966501000202",
      email: "majed@moderndoors-jed.sa",
      roleId: "distributor",
      accountType: "EXTERNAL",
      status: "active",
      mustChangePassword: false,
      linkedDistributorId: "BP-DIST-MODERN",
      linkedDistributorNameAr: "معرض الأبواب الحديثة — جدة",
      notesAr:
        "موظف متابعة ثانٍ مرتبط بحساب الموزع نفسه — تعطيله لا يعطّل حساب الموزع أو المستخدم الآخر.",
      lastLoginHoursAgo: 48,
      createdDaysAgo: 72,
      sessions: [],
    },
    // 18. External Customer bound to مؤسسة الريان للمقاولات (ORD-2026-0042)
    {
      userId: "USR-CUST-001",
      fullName: "م. بندر الريان",
      mobile: "050 100 0301",
      normalizedMobile: "+966501000301",
      email: "bandar@alrayyan-contracting.sa",
      roleId: "customer",
      accountType: "EXTERNAL",
      status: "active",
      mustChangePassword: false,
      linkedCustomerId: "BP-CUST-RAYYAN",
      linkedCustomerNameAr: "مؤسسة الريان للمقاولات",
      notesAr:
        "حساب بوابة العميل المرتبط بمؤسسة الريان للمقاولات (الطلب المرجعي ORD-2026-0042) — محجوب عن البيانات الداخلية.",
      lastLoginHoursAgo: 7.4,
      createdDaysAgo: 95,
      sessions: [
        {
          sessionId: "SES-DEMO-019",
          deviceLabelAr: "بوابة العميل — iPhone / Safari",
          clientSummaryAr: "الرياض — تتبع الطلب ORD-2026-0042",
          ipHint: "198.51.100.82",
          status: "active",
          createdHoursAgo: 7.4,
          lastActivityHoursAgo: 3.2,
        },
      ],
    },
  ];

  const userRecordIds = new Map<string, string>();

  for (const spec of seedSpecs) {
    const existing = await prisma.iamUser.findUnique({
      where: { userId: spec.userId },
    });
    if (existing) {
      userRecordIds.set(spec.userId, existing.id);
      continue;
    }

    const createdAt = daysAgo(spec.createdDaysAgo);
    const created = await prisma.iamUser.create({
      data: {
        userId: spec.userId,
        fullName: spec.fullName,
        mobile: spec.mobile,
        normalizedMobile: spec.normalizedMobile,
        email: spec.email,
        roleId: spec.roleId,
        accountType: spec.accountType,
        status: spec.status,
        mustChangePassword: spec.mustChangePassword,
        tempPasswordHash: null,
        tempPasswordIssuedAt: spec.status === "pending_activation" ? createdAt : null,
        assignedStationId: spec.assignedStationId ?? null,
        assignedStationCode: spec.assignedStationCode ?? null,
        linkedCustomerId: spec.linkedCustomerId ?? null,
        linkedDistributorId: spec.linkedDistributorId ?? null,
        salesScopeId: spec.salesScopeId ?? null,
        notesAr: spec.notesAr ?? null,
        lastLoginAt:
          spec.lastLoginHoursAgo === null || spec.lastLoginHoursAgo === undefined
            ? null
            : hoursAgo(spec.lastLoginHoursAgo),
        activatedAt: spec.status === "active" ? createdAt : null,
        createdBy: "م. عبدالكريم السديري",
        disabledAt: spec.disabledDaysAgo ? daysAgo(spec.disabledDaysAgo) : null,
        disabledBy: spec.disabledDaysAgo ? "م. عبدالكريم السديري" : null,
        disabledReasonCode: spec.disabledReasonCode ?? null,
        disabledReasonAr: spec.disabledReasonAr ?? null,
        source: "SEEDED",
        createdAt,
      },
    });
    userRecordIds.set(spec.userId, created.id);

    // Current active binding
    if (spec.assignedStationId && spec.assignedStationCode && spec.assignedStationNameAr) {
      await prisma.iamUserBinding.create({
        data: {
          bindingId: `BND-${spec.userId}-ST-CUR`,
          userRecordId: created.id,
          userId: spec.userId,
          bindingType: "STATION",
          entityId: spec.assignedStationId,
          entityCode: spec.assignedStationCode,
          entityNameAr: spec.assignedStationNameAr,
          activeFrom: spec.historicalBindings?.length ? daysAgo(75) : createdAt,
          activeUntil: null,
          isCurrent: true,
          assignedBy: "م. عبدالكريم السديري",
          changeReasonAr: spec.historicalBindings?.length
            ? "نقل تشغيلي إلى محطة القص مع الحفاظ على سجل التلبيس السابق"
            : "تعيين محطة العمل الأساسية",
          source: "SEEDED",
        },
      });
    }

    if (spec.linkedDistributorId && spec.linkedDistributorNameAr) {
      await prisma.iamUserBinding.create({
        data: {
          bindingId: `BND-${spec.userId}-DIST-CUR`,
          userRecordId: created.id,
          userId: spec.userId,
          bindingType: "DISTRIBUTOR",
          entityId: spec.linkedDistributorId,
          entityCode: spec.linkedDistributorId,
          entityNameAr: spec.linkedDistributorNameAr,
          activeFrom: createdAt,
          activeUntil: null,
          isCurrent: true,
          assignedBy: "م. عبدالكريم السديري",
          changeReasonAr: "ربط الحساب الخارجي بحساب الموزع التجاري",
          source: "SEEDED",
        },
      });
    }

    if (spec.linkedCustomerId && spec.linkedCustomerNameAr) {
      await prisma.iamUserBinding.create({
        data: {
          bindingId: `BND-${spec.userId}-CUST-CUR`,
          userRecordId: created.id,
          userId: spec.userId,
          bindingType: "CUSTOMER",
          entityId: spec.linkedCustomerId,
          entityCode: spec.linkedCustomerId,
          entityNameAr: spec.linkedCustomerNameAr,
          activeFrom: createdAt,
          activeUntil: null,
          isCurrent: true,
          assignedBy: "م. عبدالكريم السديري",
          changeReasonAr: "ربط الحساب الخارجي بحساب العميل التجاري",
          source: "SEEDED",
        },
      });
    }

    if (spec.salesScopeId) {
      await prisma.iamUserBinding.create({
        data: {
          bindingId: `BND-${spec.userId}-SALES-CUR`,
          userRecordId: created.id,
          userId: spec.userId,
          bindingType: "SALES_SCOPE",
          entityId: spec.salesScopeId,
          entityCode: spec.salesScopeId,
          entityNameAr: `نطاق مبيعات ${spec.fullName}`,
          activeFrom: createdAt,
          activeUntil: spec.status === "disabled" && spec.disabledDaysAgo ? daysAgo(spec.disabledDaysAgo) : null,
          isCurrent: spec.status !== "disabled",
          assignedBy: "م. عبدالكريم السديري",
          changeReasonAr: "تحديد نطاق طلبات وعملاء مندوب المبيعات",
          source: "SEEDED",
        },
      });
    }

    // Historical closed bindings (preserves prior station history!)
    for (const hb of spec.historicalBindings ?? []) {
      await prisma.iamUserBinding.create({
        data: {
          bindingId: hb.bindingId,
          userRecordId: created.id,
          userId: spec.userId,
          bindingType: hb.bindingType,
          entityId: hb.entityId,
          entityCode: hb.entityCode,
          entityNameAr: hb.entityNameAr,
          activeFrom: daysAgo(hb.daysAgoFrom),
          activeUntil: daysAgo(hb.daysAgoUntil),
          isCurrent: false,
          assignedBy: "م. عبدالكريم السديري",
          changeReasonAr: hb.changeReasonAr,
          source: "SEEDED",
        },
      });
    }

    // Demo sessions
    for (const s of spec.sessions) {
      await prisma.iamUserSession.create({
        data: {
          sessionId: s.sessionId,
          userRecordId: created.id,
          userId: spec.userId,
          deviceLabelAr: s.deviceLabelAr,
          clientSummaryAr: s.clientSummaryAr,
          ipHint: s.ipHint,
          isSimulated: true,
          status: s.status,
          createdAt: hoursAgo(s.createdHoursAgo),
          lastActivityAt: hoursAgo(s.lastActivityHoursAgo),
          revokedAt: s.revokedHoursAgo ? hoursAgo(s.revokedHoursAgo) : null,
          revokedBy: s.revokedBy ?? null,
          revocationReasonAr: s.revocationReasonAr ?? null,
          source: "SEEDED",
        },
      });
    }
  }

  // Seed initial immutable administration audit events (non-secret!)
  const seedAuditEvents = [
    {
      eventId: "IAM-AUD-0001",
      targetUserId: "USR-SW-002",
      targetUserName: "أحمد الحربي",
      targetUserRole: "station_worker",
      action: "STATION_CHANGED",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: "التلبيس (ST-CLADDING)",
      nextValueAr: "القص (ST-CUTTING)",
      reasonAr: "نقل تشغيلي لتغطية ضغط أوامر القص مع حفظ سجل التلبيس السابق.",
      occurredAt: daysAgo(75),
    },
    {
      eventId: "IAM-AUD-0002",
      targetUserId: "USR-DIST-002",
      targetUserName: "أ. ماجد الحربي",
      targetUserRole: "distributor",
      action: "DISTRIBUTOR_BOUND",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: "غير مرتبط",
      nextValueAr: "معرض الأبواب الحديثة — جدة (BP-DIST-MODERN)",
      reasonAr: "إضافة مستخدم ثانٍ مستقل لحساب الموزع التجاري نفسه.",
      occurredAt: daysAgo(72),
    },
    {
      eventId: "IAM-AUD-0003",
      targetUserId: "USR-SR-002",
      targetUserName: "عمر الدوسري",
      targetUserRole: "sales_rep",
      action: "USER_DISABLED",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: "نشط",
      nextValueAr: "معطل (أُبطلت 1 جلسة تجريبية)",
      reasonAr: "انتهاء العلاقة الوظيفية — مع الاحتفاظ بجميع سجلاته التاريخية.",
      sessionRef: "SES-DEMO-009",
      occurredAt: daysAgo(32),
    },
    {
      eventId: "IAM-AUD-0004",
      targetUserId: "USR-FM-002",
      targetUserName: "م. تركي المنصور",
      targetUserRole: "factory_manager",
      action: "USER_DISABLED",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: "نشط",
      nextValueAr: "معطل (أُبطلت 1 جلسة تجريبية)",
      reasonAr: "نقل مهام — انتداب خارجي مؤقت.",
      sessionRef: "SES-DEMO-003",
      occurredAt: daysAgo(14),
    },
    {
      eventId: "IAM-AUD-0005",
      targetUserId: "USR-SW-006",
      targetUserName: "فني يوسف البقمي",
      targetUserRole: "station_worker",
      action: "USER_CREATED",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: null,
      nextValueAr: "عامل المحطة — محطة القص (بانتظار التفعيل وتغيير كلمة المرور)",
      reasonAr: "إنشاء إداري لعامل جديد في الوردية المسائية (بدون كشف كلمة المرور المؤقتة).",
      occurredAt: daysAgo(1),
    },
    {
      eventId: "IAM-AUD-0006",
      targetUserId: "USR-SW-006",
      targetUserName: "فني يوسف البقمي",
      targetUserRole: "station_worker",
      action: "STATION_ASSIGNED",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: "غير مسند",
      nextValueAr: "القص (ST-CUTTING)",
      reasonAr: "تعيين محطة عمل وحيدة فعالة للعامل الجديد.",
      occurredAt: hoursAgo(23),
    },
  ];

  for (const ev of seedAuditEvents) {
    const existing = await prisma.iamAuditEvent.findUnique({
      where: { eventId: ev.eventId },
    });
    if (existing) continue;
    await prisma.iamAuditEvent.create({
      data: {
        eventId: ev.eventId,
        targetUserRecordId: userRecordIds.get(ev.targetUserId) ?? null,
        targetUserId: ev.targetUserId,
        targetUserName: ev.targetUserName,
        targetUserRole: ev.targetUserRole,
        action: ev.action,
        actorId: ev.actorId,
        actorName: ev.actorName,
        actorRole: ev.actorRole,
        previousValueAr: ev.previousValueAr,
        nextValueAr: ev.nextValueAr,
        reasonAr: ev.reasonAr,
        sessionRef: ev.sessionRef ?? null,
        detailsJson: Prisma.JsonNull,
        source: "SEEDED",
        occurredAt: ev.occurredAt,
      },
    });
  }
}
