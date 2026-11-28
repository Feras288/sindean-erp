import { Prisma, type PrismaClient } from "@prisma/client";
import {
  ACTIVE_SALES_REP_ID,
  ACTIVE_SALES_REP_NAME,
  DEFAULT_FINANCE_CONFIG,
} from "../src/domain/payments/config";
import { getRiyadhDateParts } from "../src/domain/payments/engine";
import type {
  OrderRevisionAdjustmentEntry,
  PaymentDueScheduleItem,
  PaymentReceiptMetadata,
} from "../src/domain/payments/types";

function buildSampleBankSlipSvgDataUrl(params: {
  bankName: string;
  reference: string;
  amountSar: string;
  payer: string;
  orderCode: string;
  dateLabel: string;
}): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="360" viewBox="0 0 560 360">
  <rect width="560" height="360" rx="14" fill="#FAF8F5" stroke="#D6C8B8" stroke-width="2"/>
  <rect x="0" y="0" width="560" height="62" rx="14" fill="#171412"/>
  <rect x="0" y="48" width="560" height="14" fill="#171412"/>
  <text x="532" y="38" text-anchor="end" fill="#FAF8F5" font-family="sans-serif" font-size="18" font-weight="700">${params.bankName}</text>
  <text x="28" y="37" text-anchor="start" fill="#D19A5E" font-family="monospace" font-size="13" font-weight="700">TRANSFER SLIP · DEMO</text>
  <rect x="28" y="84" width="504" height="58" rx="10" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="514" y="108" text-anchor="end" fill="#065F46" font-family="sans-serif" font-size="13" font-weight="700">المبلغ المحوّل (ريال سعودي)</text>
  <text x="514" y="131" text-anchor="end" fill="#0E6B4E" font-family="monospace" font-size="22" font-weight="700">${params.amountSar} SAR</text>
  <text x="532" y="176" text-anchor="end" fill="#5C534B" font-family="sans-serif" font-size="13">رقم المرجع البنكي:</text>
  <text x="28" y="176" text-anchor="start" fill="#171412" font-family="monospace" font-size="14" font-weight="700">${params.reference}</text>
  <line x1="28" y1="190" x2="532" y2="190" stroke="#E6DDD1"/>
  <text x="532" y="218" text-anchor="end" fill="#5C534B" font-family="sans-serif" font-size="13">الجهة المحوِّلة:</text>
  <text x="28" y="218" text-anchor="start" fill="#171412" font-family="sans-serif" font-size="14" font-weight="600">${params.payer}</text>
  <line x1="28" y1="232" x2="532" y2="232" stroke="#E6DDD1"/>
  <text x="532" y="260" text-anchor="end" fill="#5C534B" font-family="sans-serif" font-size="13">المستفيد / مرجع الطلب:</text>
  <text x="28" y="260" text-anchor="start" fill="#171412" font-family="monospace" font-size="13" font-weight="700">SINDEAN WPC · ${params.orderCode}</text>
  <line x1="28" y1="274" x2="532" y2="274" stroke="#E6DDD1"/>
  <text x="532" y="302" text-anchor="end" fill="#5C534B" font-family="sans-serif" font-size="13">تاريخ الإيصال:</text>
  <text x="28" y="302" text-anchor="start" fill="#171412" font-family="monospace" font-size="13">${params.dateLabel}</text>
  <text x="280" y="340" text-anchor="middle" fill="#99612B" font-family="sans-serif" font-size="11">إيصال تحويل مرفق لأغراض المراجعة — لا يغني عن التحقق الفعلي في حساب المصنع</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Deterministic date helpers anchored strictly in Asia/Riyadh (UTC+3) so
 * current-month vs previous-month confirmedAt boundaries are ALWAYS valid
 * on any day of the year.
 */
function buildRiyadhCalendarAnchors(now: Date) {
  const { year, month, day } = getRiyadhDateParts(now);
  const riyadhUtc = (y: number, m: number, d: number, hour = 12) =>
    new Date(Date.UTC(y, m - 1, d, hour, 0, 0) - 3 * 3_600_000);

  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;

  // Always strictly inside the current Riyadh month and <= now
  const curMonthDayEarly = Math.max(1, Math.min(2, day));
  const curMonthDayMid = Math.max(1, Math.min(day, Math.max(1, day - 2)));

  return {
    hoursAgo: (h: number) => new Date(now.getTime() - h * 3_600_000),
    daysAgo: (d: number) => new Date(now.getTime() - d * 86_400_000),
    daysAhead: (d: number) => new Date(now.getTime() + d * 86_400_000),
    /** Strictly in previous Riyadh month (28th, safe across Feb) */
    prevMonthLate: riyadhUtc(prevYear, prevMonth, 28, 17),
    /** Strictly in previous Riyadh month (15th) */
    prevMonthMid: riyadhUtc(prevYear, prevMonth, 15, 11),
    /** Strictly in current Riyadh month (2nd or today if 1st) */
    currMonthEarly: riyadhUtc(year, month, curMonthDayEarly, 10),
    /** Strictly in current Riyadh month */
    currMonthMid: riyadhUtc(year, month, curMonthDayMid, 11),
  };
}

export async function seedPaymentsData(
  prisma: PrismaClient,
  forceResetDemo = false
): Promise<void> {
  const now = new Date();
  const cal = buildRiyadhCalendarAnchors(now);

  if (forceResetDemo) {
    // Preserve live upstream ORDER_LIVE records per Rule 3.5; reset SEEDED & IMPORTED_JSON
    await prisma.$transaction([
      prisma.financeAuditEvent.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] } },
      }),
      prisma.financeCollectionReminder.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] } },
      }),
      prisma.financePaymentAdjustment.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] } },
      }),
      prisma.financePaymentAllocation.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] } },
      }),
      prisma.financePaymentRecord.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] } },
      }),
      prisma.financeOrderAccount.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.financeBillingParty.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON", "LIVE"] } },
      }),
    ]);
  }

  // Ensure singleton finance policy config
  await prisma.financeSystemConfig.upsert({
    where: { id: "singleton" },
    update: forceResetDemo ? { ...DEFAULT_FINANCE_CONFIG } : {},
    create: {
      id: "singleton",
      ...DEFAULT_FINANCE_CONFIG,
    },
  });

  // ---------------------------------------------------------------------------
  // 1. Billing Parties (Customers & Distributors — Clear Single Obligation!)
  // ---------------------------------------------------------------------------
  const billingParties = [
    {
      partyId: "BP-CUST-RAYYAN",
      partyType: "CUSTOMER",
      displayName: "مؤسسة الريان للمقاولات",
      mobile: "+966554821930",
      whatsappVerified: true,
      contactStatus: "VERIFIED",
      city: "الرياض",
      email: "accounts@alrayyan-contracting.sa",
      paymentResponsibilityAr: "سداد مباشر على حساب العميل لمشاريع الفلل والمباني",
      notesAr: "عميل مرجعي معتمد للطلب ORD-2026-0042 — السداد على 3 دفعات.",
      source: "SEEDED",
    },
    {
      partyId: "BP-DIST-MODERN",
      partyType: "DISTRIBUTOR",
      displayName: "معرض الأبواب الحديثة — جدة",
      mobile: "+966559012340",
      whatsappVerified: true,
      contactStatus: "VERIFIED",
      city: "جدة",
      email: "finance@moderndoors-jed.sa",
      paymentResponsibilityAr:
        "الموزع المعتمد هو الجهة الملزمة بسداد طلباته التجارية (دون تكرار الذمة على العميل النهائي)",
      notesAr: "موزع رئيسي للمنطقة الغربية — يتولى التحصيل من العميل النهائي ويسدد للمصنع.",
      source: "SEEDED",
    },
    {
      partyId: "BP-CUST-OFOQ",
      partyType: "CUSTOMER",
      displayName: "شركة الأفق للمشاريع السكنية",
      mobile: "+966501148890",
      whatsappVerified: true,
      contactStatus: "VERIFIED",
      city: "الرياض",
      email: "payables@alofoq-projects.sa",
      paymentResponsibilityAr: "سداد مباشر قبل التسليم الكامل",
      notesAr: "لديه طلب جاهز بالكامل ORD-2026-0058 محجوز التسليم لرصيد 3,000.00 ر.س.",
      source: "SEEDED",
    },
    {
      partyId: "BP-CUST-NOKHBA",
      partyType: "CUSTOMER",
      displayName: "مؤسسة النخبة للتشطيبات",
      mobile: null, // Intentionally missing to verify Scenario 14 (no WhatsApp number!)
      whatsappVerified: false,
      contactStatus: "MISSING",
      city: "الدمام",
      email: "billing@alnokhba-finishing.sa",
      paymentResponsibilityAr: "سداد مباشر وفق جدول الاستحقاقات المرحلية",
      notesAr: "لا يوجد رقم واتساب معتمد مسجل لهذه الجهة في ملف العملاء.",
      source: "SEEDED",
    },
    {
      partyId: "BP-CUST-BAINA",
      partyType: "CUSTOMER",
      displayName: "مجموعة البناء المتقدم",
      mobile: "+966537741220",
      whatsappVerified: true,
      contactStatus: "VERIFIED",
      city: "جدة",
      email: "procurement@baina-adv.sa",
      paymentResponsibilityAr:
        "عميل نهائي مرتبط تجارياً بالطلب ORD-2026-0061 (الالتزام المالي على الموزع معرض الأبواب الحديثة)",
      notesAr: "الذمة المدينة لطلب ORD-2026-0061 مسجلة على الموزع وليست على هذا الحساب.",
      source: "SEEDED",
    },
    {
      partyId: "BP-CUST-DAR",
      partyType: "CUSTOMER",
      displayName: "شركة دار المعمار للتطوير",
      mobile: "+966562291188",
      whatsappVerified: true,
      contactStatus: "VERIFIED",
      city: "الرياض",
      email: "finance@darmimar.sa",
      paymentResponsibilityAr: "سداد كامل مسبق قبل الشحن",
      notesAr: "حساب ملتزم بالسداد الكامل — الطلب ORD-2026-0063 جاهز ومستوفٍ لشروط التسليم.",
      source: "SEEDED",
    },
    {
      partyId: "BP-CUST-OMRAN",
      partyType: "CUSTOMER",
      displayName: "مجموعة دار العمران العقارية",
      mobile: "+966544221100",
      whatsappVerified: false,
      contactStatus: "UNVERIFIED_DEMO",
      city: "الرياض",
      email: "finance@daralomran.sa",
      paymentResponsibilityAr: "يشترط تأكيد دفعة مقدمة 14,500.00 ر.س قبل إطلاق الإنتاج",
      notesAr: "رقم التواصل تجريبي غير موثق للواتساب.",
      source: "SEEDED",
    },
  ];

  await Promise.all(
    billingParties.map((party) =>
      prisma.financeBillingParty.upsert({
        where: { partyId: party.partyId },
        update: forceResetDemo ? party : {},
        create: party,
      })
    )
  );

  // ---------------------------------------------------------------------------
  // 2. Finance Order Accounts (Covering ALL 18 Mandatory Scenarios + ORD-2026-0042)
  // ---------------------------------------------------------------------------
  const orders: Array<{
    orderCode: string;
    customerPartyId: string;
    customerName: string;
    distributorPartyId: string | null;
    distributorName: string | null;
    billingPartyId: string;
    billingPartyType: string;
    salesRepId: string | null;
    salesRepName: string | null;
    orderStatus: string;
    approvedRevisionCode: string;
    baseTotalHalala: number;
    approvedRevisionDeltaHalala: number;
    approvedTotalHalala: number;
    paymentTermsAr: string;
    downPaymentRequiredHalala: number;
    requireConfirmedDownPayment: boolean;
    totalDoors: number;
    readyDoors: number;
    allDoorsReady: boolean;
    allQcPassed: boolean;
    hasOperationalHold: boolean;
    operationalHoldReasonAr: string | null;
    readyCompletedAt: Date | null;
    paymentSchedule: PaymentDueScheduleItem[];
    revisionAdjustments: OrderRevisionAdjustmentEntry[];
    createdAt: Date;
  }> = [
    // 1. Canonical Reference Order: ORD-2026-0042 (12 doors, 7 ready = NOT fully ready!)
    // Total = 26,024.50 SAR (2,602,450 halala) | Confirmed = 10,000.00 | Pending = 5,000.00 | Unpaid = 16,024.50 SAR
    {
      orderCode: "ORD-2026-0042",
      customerPartyId: "BP-CUST-RAYYAN",
      customerName: "مؤسسة الريان للمقاولات",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-CUST-RAYYAN",
      billingPartyType: "CUSTOMER",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      orderStatus: "IN_PRODUCTION",
      approvedRevisionCode: "R02",
      baseTotalHalala: 2452450,
      approvedRevisionDeltaHalala: 150000, // +1,500.00 SAR approved R02 revision
      approvedTotalHalala: 2602450, // 26,024.50 SAR incl. 15% VAT
      paymentTermsAr: "دفعة مقدمة 10,000 ر.س + 8,000 ر.س منتصف التصنيع + رصيد نهائي قبل التسليم",
      downPaymentRequiredHalala: 1000000,
      requireConfirmedDownPayment: true,
      totalDoors: 12,
      readyDoors: 7,
      allDoorsReady: false, // Strictly 7/12 — NEVER listed in Ready & Unpaid!
      allQcPassed: false,
      hasOperationalHold: false,
      operationalHoldReasonAr: null,
      readyCompletedAt: null,
      paymentSchedule: [
        {
          dueId: "DUE-0042-01",
          titleAr: "الدفعة المقدمة عند الاعتماد",
          amountMinor: 1000000,
          dueAt: cal.daysAgo(5).toISOString(),
          conditionType: "ADVANCE_DEPOSIT",
          conditionLabelAr: "عند اعتماد المواصفات",
        },
        {
          dueId: "DUE-0042-02",
          titleAr: "دفعة منتصف التصنيع (المراجعة R02)",
          amountMinor: 800000,
          dueAt: cal.daysAgo(1).toISOString(),
          conditionType: "PRODUCTION_MILESTONE",
          conditionLabelAr: "عند تجاوز 50% من الإنتاج",
        },
        {
          dueId: "DUE-0042-03",
          titleAr: "الدفعة النهائية قبل التسليم",
          amountMinor: 802450,
          dueAt: cal.daysAhead(5).toISOString(),
          conditionType: "ON_READY",
          conditionLabelAr: "عند جاهزية جميع الأبواب الـ 12 وقبل التسليم",
        },
      ],
      revisionAdjustments: [
        {
          revisionCode: "R01",
          labelAr: "اعتماد خط الأساس الفني SPEC-V1",
          deltaMinor: 0,
          approvedAt: cal.daysAgo(4).toISOString(),
          approvedBy: "م. عبدالكريم السديري",
          notesAr: "تثبيت المواصفات الأساسية للطلب.",
        },
        {
          revisionCode: "R02",
          labelAr: "تعديل عرض LN-02 وترقية أقفال خدمة شاقة LN-03 (SPEC-V2)",
          deltaMinor: 150000,
          approvedAt: cal.daysAgo(3).toISOString(),
          approvedBy: "م. عبدالكريم السديري",
          notesAr: "تسوية سعرية معتمدة شاملة 15% ضريبة القيمة المضافة.",
        },
      ],
      createdAt: cal.daysAgo(6),
    },

    // 2. ORD-2026-0058 — Canonical Ready & Unpaid Payment Hold (Scenarios 10, 11, 12, 13)
    // All 8 doors READY, Unpaid Balance = EXACT 3,000.00 SAR (300,000 halala)
    {
      orderCode: "ORD-2026-0058",
      customerPartyId: "BP-CUST-OFOQ",
      customerName: "شركة الأفق للمشاريع السكنية",
      distributorPartyId: null,
      distributorName: null,
      billingPartyId: "BP-CUST-OFOQ",
      billingPartyType: "CUSTOMER",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      orderStatus: "READY",
      approvedRevisionCode: "R01",
      baseTotalHalala: 1500000,
      approvedRevisionDeltaHalala: 0,
      approvedTotalHalala: 1500000, // 15,000.00 SAR
      paymentTermsAr: "80% مقدماً + 20% عند اكتمال الجاهزية وقبل إذن التسليم",
      downPaymentRequiredHalala: 600000,
      requireConfirmedDownPayment: true,
      totalDoors: 8,
      readyDoors: 8,
      allDoorsReady: true,
      allQcPassed: true,
      hasOperationalHold: false,
      operationalHoldReasonAr: null,
      readyCompletedAt: cal.daysAgo(3),
      paymentSchedule: [
        {
          dueId: "DUE-0058-01",
          titleAr: "الدفعة المقدمة والمرحلية",
          amountMinor: 1200000,
          dueAt: cal.daysAgo(9).toISOString(),
          conditionType: "ADVANCE_DEPOSIT",
          conditionLabelAr: "عند اعتماد الطلب",
        },
        {
          dueId: "DUE-0058-02",
          titleAr: "دفعة الجاهزية قبل إصدار إذن التسليم",
          amountMinor: 300000,
          dueAt: cal.daysAgo(3).toISOString(),
          conditionType: "ON_READY",
          conditionLabelAr: "مستحقة عند جاهزية الأبواب الثمانية",
        },
      ],
      revisionAdjustments: [],
      createdAt: cal.daysAgo(11),
    },

    // 3. ORD-2026-0059 — Exact Scenario 8 Split:
    // Total = 20,000 SAR | Confirmed = 8,000 SAR | Unpaid = 12,000 SAR | Currently Due = 4,000 SAR | Future = 8,000 SAR
    {
      orderCode: "ORD-2026-0059",
      customerPartyId: "BP-CUST-NOKHBA",
      customerName: "مؤسسة النخبة للتشطيبات",
      distributorPartyId: null,
      distributorName: null,
      billingPartyId: "BP-CUST-NOKHBA",
      billingPartyType: "CUSTOMER",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      orderStatus: "IN_PRODUCTION",
      approvedRevisionCode: "R01",
      baseTotalHalala: 2000000,
      approvedRevisionDeltaHalala: 0,
      approvedTotalHalala: 2000000, // 20,000.00 SAR
      paymentTermsAr: "40% دفعة مقدمة + 20% مرحلة التصنيع + 40% عند التسليم",
      downPaymentRequiredHalala: 800000,
      requireConfirmedDownPayment: true,
      totalDoors: 10,
      readyDoors: 4,
      allDoorsReady: false,
      allQcPassed: false,
      hasOperationalHold: false,
      operationalHoldReasonAr: null,
      readyCompletedAt: null,
      paymentSchedule: [
        {
          dueId: "DUE-0059-01",
          titleAr: "الدفعة المقدمة (40%)",
          amountMinor: 800000,
          dueAt: cal.daysAgo(10).toISOString(),
          conditionType: "ADVANCE_DEPOSIT",
          conditionLabelAr: "عند اعتماد الطلب",
        },
        {
          dueId: "DUE-0059-02",
          titleAr: "دفعة مرحلة التصنيع (20%)",
          amountMinor: 400000,
          dueAt: cal.daysAgo(2).toISOString(),
          conditionType: "PRODUCTION_MILESTONE",
          conditionLabelAr: "حلّ موعد استحقاقها قبل يومين",
        },
        {
          dueId: "DUE-0059-03",
          titleAr: "الدفعة النهائية المستقبلية (40%)",
          amountMinor: 800000,
          dueAt: cal.daysAhead(14).toISOString(),
          conditionType: "ON_READY",
          conditionLabelAr: "غير مستحقة بعد — تستحق بعد 14 يوماً عند الجاهزية",
        },
      ],
      revisionAdjustments: [],
      createdAt: cal.daysAgo(12),
    },

    // 4. ORD-2026-0061 — Scenario 9 (Distributor Billing Party) + Scenario 11 (Ready + Pending Payment keeps Hold!)
    // Total = 15,000 SAR | Confirmed = 9,000 SAR (last month) | Pending = 6,000 SAR (with slip!) | Unpaid = 6,000 SAR
    {
      orderCode: "ORD-2026-0061",
      customerPartyId: "BP-CUST-BAINA",
      customerName: "مجموعة البناء المتقدم",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-DIST-MODERN", // Distributor is the SOLE Billing Party!
      billingPartyType: "DISTRIBUTOR",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      orderStatus: "READY",
      approvedRevisionCode: "R01",
      baseTotalHalala: 1500000,
      approvedRevisionDeltaHalala: 0,
      approvedTotalHalala: 1500000, // 15,000.00 SAR
      paymentTermsAr: "حساب موزع: 60% مقدماً + 40% قبل تسليم الشحنة",
      downPaymentRequiredHalala: 900000,
      requireConfirmedDownPayment: true,
      totalDoors: 6,
      readyDoors: 6,
      allDoorsReady: true,
      allQcPassed: true,
      hasOperationalHold: false,
      operationalHoldReasonAr: null,
      readyCompletedAt: cal.daysAgo(2),
      paymentSchedule: [
        {
          dueId: "DUE-0061-01",
          titleAr: "دفعة اعتماد الموزع (60%)",
          amountMinor: 900000,
          dueAt: cal.prevMonthMid.toISOString(),
          conditionType: "ADVANCE_DEPOSIT",
          conditionLabelAr: "عند اعتماد الطلب",
        },
        {
          dueId: "DUE-0061-02",
          titleAr: "الدفعة النهائية قبل تسليم الموزع (40%)",
          amountMinor: 600000,
          dueAt: cal.daysAgo(2).toISOString(),
          conditionType: "ON_READY",
          conditionLabelAr: "مستحقة عند جاهزية الأبواب الستة",
        },
      ],
      revisionAdjustments: [],
      createdAt: cal.prevMonthMid,
    },

    // 5. ORD-2026-0063 — Fully Paid & Ready + Cross-Month confirmedAt vs recordedAt Showcase!
    // Recorded 28th of previous month, Confirmed early in CURRENT Riyadh month -> counts in CURRENT month!
    {
      orderCode: "ORD-2026-0063",
      customerPartyId: "BP-CUST-DAR",
      customerName: "شركة دار المعمار للتطوير",
      distributorPartyId: null,
      distributorName: null,
      billingPartyId: "BP-CUST-DAR",
      billingPartyType: "CUSTOMER",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      orderStatus: "READY",
      approvedRevisionCode: "R01",
      baseTotalHalala: 1150000,
      approvedRevisionDeltaHalala: 0,
      approvedTotalHalala: 1150000, // 11,500.00 SAR
      paymentTermsAr: "سداد كامل 100% — مستوفٍ لشروط إصدار إذن التسليم",
      downPaymentRequiredHalala: 575000,
      requireConfirmedDownPayment: true,
      totalDoors: 5,
      readyDoors: 5,
      allDoorsReady: true,
      allQcPassed: true,
      hasOperationalHold: false,
      operationalHoldReasonAr: null,
      readyCompletedAt: cal.daysAgo(1),
      paymentSchedule: [
        {
          dueId: "DUE-0063-01",
          titleAr: "السداد الكامل للطلب",
          amountMinor: 1150000,
          dueAt: cal.prevMonthLate.toISOString(),
          conditionType: "ADVANCE_DEPOSIT",
          conditionLabelAr: "سداد كامل مسبق",
        },
      ],
      revisionAdjustments: [],
      createdAt: cal.prevMonthLate,
    },

    // 6. ORD-2026-0065 — Ready & Unpaid with NO WhatsApp Number (Scenario 14 Showcase!)
    {
      orderCode: "ORD-2026-0065",
      customerPartyId: "BP-CUST-NOKHBA",
      customerName: "مؤسسة النخبة للتشطيبات",
      distributorPartyId: null,
      distributorName: null,
      billingPartyId: "BP-CUST-NOKHBA",
      billingPartyType: "CUSTOMER",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      orderStatus: "READY",
      approvedRevisionCode: "R01",
      baseTotalHalala: 920000,
      approvedRevisionDeltaHalala: 0,
      approvedTotalHalala: 920000, // 9,200.00 SAR
      paymentTermsAr: "دفعة مقدمة + رصيد نهائي قبل التسليم",
      downPaymentRequiredHalala: 460000,
      requireConfirmedDownPayment: true,
      totalDoors: 4,
      readyDoors: 4,
      allDoorsReady: true,
      allQcPassed: true,
      hasOperationalHold: false,
      operationalHoldReasonAr: null,
      readyCompletedAt: cal.daysAgo(5),
      paymentSchedule: [
        {
          dueId: "DUE-0065-01",
          titleAr: "الدفعة المقدمة",
          amountMinor: 520000,
          dueAt: cal.prevMonthMid.toISOString(),
          conditionType: "ADVANCE_DEPOSIT",
          conditionLabelAr: "عند اعتماد الطلب",
        },
        {
          dueId: "DUE-0065-02",
          titleAr: "الرصيد النهائي قبل التسليم",
          amountMinor: 400000,
          dueAt: cal.daysAgo(5).toISOString(),
          conditionType: "ON_READY",
          conditionLabelAr: "مستحقة عند الجاهزية",
        },
      ],
      revisionAdjustments: [],
      createdAt: cal.prevMonthMid,
    },

    // 7. ORD-2026-0046 — Down Payment Policy Hold (Section 28: pending rep cash does NOT satisfy deposit!)
    {
      orderCode: "ORD-2026-0046",
      customerPartyId: "BP-CUST-OMRAN",
      customerName: "مجموعة دار العمران العقارية",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-CUST-OMRAN",
      billingPartyType: "CUSTOMER",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      orderStatus: "AWAITING_APPROVAL",
      approvedRevisionCode: "R01",
      baseTotalHalala: 4195200,
      approvedRevisionDeltaHalala: 0,
      approvedTotalHalala: 4195200, // 41,952.00 SAR
      paymentTermsAr: "يشترط تأكيد دفعة مقدمة 14,500 ر.س قبل إطلاق الإنتاج + رصيد عند الجاهزية",
      downPaymentRequiredHalala: 1450000,
      requireConfirmedDownPayment: true,
      totalDoors: 24,
      readyDoors: 0,
      allDoorsReady: false,
      allQcPassed: false,
      hasOperationalHold: false,
      operationalHoldReasonAr: null,
      readyCompletedAt: null,
      paymentSchedule: [
        {
          dueId: "DUE-0046-01",
          titleAr: "الدفعة المقدمة الإلزامية لإطلاق الإنتاج",
          amountMinor: 1450000,
          dueAt: cal.daysAgo(1).toISOString(),
          conditionType: "ADVANCE_DEPOSIT",
          conditionLabelAr: "مطلوب تأكيدها قبل إطلاق الإنتاج",
        },
        {
          dueId: "DUE-0046-02",
          titleAr: "الرصيد المتبقي عند الجاهزية",
          amountMinor: 2745200,
          dueAt: cal.daysAhead(20).toISOString(),
          conditionType: "ON_READY",
          conditionLabelAr: "يستحق بعد اكتمال التصنيع",
        },
      ],
      revisionAdjustments: [],
      createdAt: cal.daysAgo(2),
    },
  ];

  await Promise.all(
    orders.map((ord) => {
      const data = {
        orderCode: ord.orderCode,
        customerPartyId: ord.customerPartyId,
        customerName: ord.customerName,
        distributorPartyId: ord.distributorPartyId,
        distributorName: ord.distributorName,
        billingPartyId: ord.billingPartyId,
        billingPartyType: ord.billingPartyType,
        salesRepId: ord.salesRepId,
        salesRepName: ord.salesRepName,
        orderStatus: ord.orderStatus,
        approvedRevisionCode: ord.approvedRevisionCode,
        baseTotalHalala: ord.baseTotalHalala,
        approvedRevisionDeltaHalala: ord.approvedRevisionDeltaHalala,
        approvedTotalHalala: ord.approvedTotalHalala,
        vatRateBps: 1500,
        paymentTermsAr: ord.paymentTermsAr,
        downPaymentRequiredHalala: ord.downPaymentRequiredHalala,
        requireConfirmedDownPayment: ord.requireConfirmedDownPayment,
        totalDoors: ord.totalDoors,
        readyDoors: ord.readyDoors,
        allDoorsReady: ord.allDoorsReady,
        allQcPassed: ord.allQcPassed,
        hasOperationalHold: ord.hasOperationalHold,
        operationalHoldReasonAr: ord.operationalHoldReasonAr,
        readyCompletedAt: ord.readyCompletedAt,
        paymentScheduleJson: ord.paymentSchedule as unknown as Prisma.InputJsonValue,
        revisionAdjustmentsJson: ord.revisionAdjustments as unknown as Prisma.InputJsonValue,
        source: "SEEDED",
        createdAt: ord.createdAt,
      };

      return prisma.financeOrderAccount.upsert({
        where: { orderCode: ord.orderCode },
        update: forceResetDemo ? data : {},
        create: data,
      });
    })
  );

  // ---------------------------------------------------------------------------
  // 3. Payment Records + 1:1 Allocations (Diverse States, Dates & Receipts)
  // ---------------------------------------------------------------------------
  const slipOrd42: PaymentReceiptMetadata = {
    hasFile: true,
    fileName: "rajhi-transfer-ORD-2026-0042-10000.svg",
    mimeType: "image/svg+xml",
    sizeBytes: 2480,
    dataUrl: buildSampleBankSlipSvgDataUrl({
      bankName: "مصرف الراجحي — إيصال تحويل",
      reference: "RJ-2026-881042",
      amountSar: "10,000.00",
      payer: "مؤسسة الريان للمقاولات",
      orderCode: "ORD-2026-0042",
      dateLabel: getRiyadhDateParts(cal.currMonthMid).dateKey,
    }),
    receiptReference: "RJ-2026-881042",
    uploadedAt: cal.daysAgo(5).toISOString(),
    noteAr: "صورة حوالة بنكية مطابقة لكشف حساب المصنع.",
  };

  const slipOrd61Pending: PaymentReceiptMetadata = {
    hasFile: true,
    fileName: "snb-transfer-ORD-2026-0061-6000.svg",
    mimeType: "image/svg+xml",
    sizeBytes: 2510,
    dataUrl: buildSampleBankSlipSvgDataUrl({
      bankName: "البنك الأهلي السعودي — إشعار تحويل",
      reference: "SNB-2026-449061",
      amountSar: "6,000.00",
      payer: "معرض الأبواب الحديثة — جدة",
      orderCode: "ORD-2026-0061",
      dateLabel: getRiyadhDateParts(cal.hoursAgo(4)).dateKey,
    }),
    receiptReference: "SNB-2026-449061",
    uploadedAt: cal.hoursAgo(4).toISOString(),
    noteAr: "إيصال حوالة مرفق من الموزع — بانتظار التحقق البنكي الفعلي قبل رفع حجز التسليم.",
  };

  const payments = [
    // PAY-2026-0101: ORD-2026-0042 Confirmed 10,000.00 SAR (Current Riyadh Month)
    {
      paymentId: "PAY-2026-0101",
      orderCode: "ORD-2026-0042",
      payerPartyId: "BP-CUST-RAYYAN",
      payerName: "مؤسسة الريان للمقاولات",
      recordedBy: ACTIVE_SALES_REP_NAME,
      recordedByRole: "مندوب المبيعات",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      amountMinor: 1000000,
      method: "BANK_TRANSFER",
      reference: "RJ-2026-881042",
      recordedAt: cal.currMonthEarly,
      paidAt: cal.currMonthEarly,
      verificationStatus: "CONFIRMED",
      confirmedBy: "أ. سارة العجلان",
      confirmedByRole: "مسؤول المالية والتحصيل",
      confirmedAt: cal.currMonthMid,
      confirmationReference: "FIN-CONF-2026-0101",
      verificationAcknowledged: true,
      receiptMetadataJson: slipOrd42 as unknown as Prisma.InputJsonValue,
      notesAr: "دفعة مقدمة أولى تمت مطابقتها مع كشف حساب مصرف الراجحي.",
      source: "SEEDED",
    },

    // PAY-2026-0102: ORD-2026-0058 Confirmed 12,000.00 SAR (Current Riyadh Month)
    {
      paymentId: "PAY-2026-0102",
      orderCode: "ORD-2026-0058",
      payerPartyId: "BP-CUST-OFOQ",
      payerName: "شركة الأفق للمشاريع السكنية",
      recordedBy: ACTIVE_SALES_REP_NAME,
      recordedByRole: "مندوب المبيعات",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      amountMinor: 1200000,
      method: "BANK_TRANSFER",
      reference: "RYB-2026-771058",
      recordedAt: cal.currMonthEarly,
      paidAt: cal.currMonthEarly,
      verificationStatus: "CONFIRMED",
      confirmedBy: "أ. سارة العجلان",
      confirmedByRole: "مسؤول المالية والتحصيل",
      confirmedAt: cal.currMonthMid,
      confirmationReference: "FIN-CONF-2026-0102",
      verificationAcknowledged: true,
      receiptMetadataJson: Prisma.JsonNull,
      notesAr: "تحويل بنكي مؤكد — يتبقى 3,000.00 ر.س لفك حجز التسليم.",
      source: "SEEDED",
    },

    // PAY-2026-0103: ORD-2026-0059 Confirmed 8,000.00 SAR (Previous Riyadh Month — NOT in current month!)
    {
      paymentId: "PAY-2026-0103",
      orderCode: "ORD-2026-0059",
      payerPartyId: "BP-CUST-NOKHBA",
      payerName: "مؤسسة النخبة للتشطيبات",
      recordedBy: "سعد القحطاني",
      recordedByRole: "مندوب المبيعات",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      amountMinor: 800000,
      method: "BANK_TRANSFER",
      reference: "ANB-2026-309059",
      recordedAt: cal.prevMonthMid,
      paidAt: cal.prevMonthMid,
      verificationStatus: "CONFIRMED",
      confirmedBy: "م. عبدالكريم السديري",
      confirmedByRole: "مدير المصنع",
      confirmedAt: cal.prevMonthMid,
      confirmationReference: "FIN-CONF-2026-0103",
      verificationAcknowledged: true,
      receiptMetadataJson: Prisma.JsonNull,
      notesAr: "الدفعة المقدمة 40% مؤكدة في الشهر السابق.",
      source: "SEEDED",
    },

    // PAY-2026-0104: ORD-2026-0059 REJECTED 4,000.00 SAR (Never deducted from balance, preserved in history!)
    {
      paymentId: "PAY-2026-0104",
      orderCode: "ORD-2026-0059",
      payerPartyId: "BP-CUST-NOKHBA",
      payerName: "مؤسسة النخبة للتشطيبات",
      recordedBy: "سعد القحطاني",
      recordedByRole: "مندوب المبيعات",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      amountMinor: 400000,
      method: "BANK_TRANSFER",
      reference: "ERR-REF-991059",
      recordedAt: cal.daysAgo(3),
      paidAt: cal.daysAgo(3),
      verificationStatus: "REJECTED",
      rejectedBy: "أ. سارة العجلان",
      rejectedByRole: "مسؤول المالية والتحصيل",
      rejectedAt: cal.daysAgo(2),
      rejectionReasonCode: "INVALID_TRANSFER_REF",
      rejectionReasonAr: "مرجع التحويل البنكي غير صحيح",
      rejectionNotesAr: "لم يظهر المبلغ في كشف حساب البنك خلال 48 ساعة — يُرجى إعادة تقديم إيصال صحيح.",
      receiptMetadataJson: Prisma.JsonNull,
      notesAr: "تسجيل تحويل مبدئي لم يطابق كشف الحساب البنكي.",
      source: "SEEDED",
    },

    // PAY-2026-0105: ORD-2026-0061 Confirmed 9,000.00 SAR by Distributor (Previous Month!)
    {
      paymentId: "PAY-2026-0105",
      orderCode: "ORD-2026-0061",
      payerPartyId: "BP-DIST-MODERN",
      payerName: "معرض الأبواب الحديثة — جدة",
      recordedBy: ACTIVE_SALES_REP_NAME,
      recordedByRole: "مندوب المبيعات",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      amountMinor: 900000,
      method: "BANK_TRANSFER",
      reference: "SNB-2026-220061",
      recordedAt: cal.prevMonthMid,
      paidAt: cal.prevMonthMid,
      verificationStatus: "CONFIRMED",
      confirmedBy: "أ. سارة العجلان",
      confirmedByRole: "مسؤول المالية والتحصيل",
      confirmedAt: cal.prevMonthMid,
      confirmationReference: "FIN-CONF-2026-0105",
      verificationAcknowledged: true,
      receiptMetadataJson: Prisma.JsonNull,
      notesAr: "دفعة مقدمة من الموزع المعتمد عن طلب مجموعة البناء المتقدم.",
      source: "SEEDED",
    },

    // PAY-2026-0106: ORD-2026-0063 Cross-Month Showcase!
    // Recorded on 28th of PREVIOUS month, CONFIRMED early in CURRENT month -> counts in CURRENT month!
    {
      paymentId: "PAY-2026-0106",
      orderCode: "ORD-2026-0063",
      payerPartyId: "BP-CUST-DAR",
      payerName: "شركة دار المعمار للتطوير",
      recordedBy: "سعد القحطاني",
      recordedByRole: "مندوب المبيعات",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      amountMinor: 1150000,
      method: "BANK_TRANSFER",
      reference: "RJ-2026-550063",
      recordedAt: cal.prevMonthLate, // Recorded in PREVIOUS month!
      paidAt: cal.prevMonthLate,
      verificationStatus: "CONFIRMED",
      confirmedBy: "أ. سارة العجلان",
      confirmedByRole: "مسؤول المالية والتحصيل",
      confirmedAt: cal.currMonthEarly, // Confirmed in CURRENT Riyadh month!
      confirmationReference: "FIN-CONF-2026-0106",
      verificationAcknowledged: true,
      receiptMetadataJson: Prisma.JsonNull,
      notesAr:
        "سُجلت الحوالة أواخر الشهر السابق وتم تأكيد وصولها في بداية الشهر الحالي (تُحتسب ضمن الشهر الحالي حسب confirmedAt).",
      source: "SEEDED",
    },

    // PAY-2026-0107: ORD-2026-0042 PENDING Cash with Rep Khalid (5,000.00 SAR — NO receipt image!)
    {
      paymentId: "PAY-2026-0107",
      orderCode: "ORD-2026-0042",
      payerPartyId: "BP-CUST-RAYYAN",
      payerName: "مؤسسة الريان للمقاولات",
      recordedBy: ACTIVE_SALES_REP_NAME,
      recordedByRole: "مندوب المبيعات",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      amountMinor: 500000, // 5,000.00 SAR PENDING
      method: "CASH_WITH_REP",
      reference: "CASH-REP-0042-02",
      recordedAt: cal.hoursAgo(6),
      paidAt: cal.hoursAgo(6),
      verificationStatus: "PENDING_CONFIRMATION",
      receiptMetadataJson: Prisma.JsonNull, // Intentionally missing -> triggers Scenario 7 honest message!
      notesAr:
        "تحصيل نقدي مسجل بواسطة المندوب خالد العتيبي — بانتظار تسليم المبلغ وتأكيد استلام المصنع (لا يُخصم من الرصيد قبل التأكيد).",
      source: "SEEDED",
    },

    // PAY-2026-0108: ORD-2026-0061 PENDING Bank Transfer with Slip Image (6,000.00 SAR on Ready Order!)
    {
      paymentId: "PAY-2026-0108",
      orderCode: "ORD-2026-0061",
      payerPartyId: "BP-DIST-MODERN",
      payerName: "معرض الأبواب الحديثة — جدة",
      recordedBy: ACTIVE_SALES_REP_NAME,
      recordedByRole: "مندوب المبيعات",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      amountMinor: 600000, // 6,000.00 SAR — covers full remaining balance ONCE confirmed!
      method: "BANK_TRANSFER",
      reference: "SNB-2026-449061",
      recordedAt: cal.hoursAgo(4),
      paidAt: cal.hoursAgo(4),
      verificationStatus: "PENDING_CONFIRMATION",
      receiptMetadataJson: slipOrd61Pending as unknown as Prisma.InputJsonValue,
      notesAr:
        "تحويل بنكي مرفق بإيصال لتغطية كامل الرصيد المتبقي على ORD-2026-0061 — يبقى التسليم محجوزاً حتى تأكيد وصول الحوالة.",
      source: "SEEDED",
    },

    // PAY-2026-0109: ORD-2026-0065 Confirmed 5,200.00 SAR (Previous Month)
    {
      paymentId: "PAY-2026-0109",
      orderCode: "ORD-2026-0065",
      payerPartyId: "BP-CUST-NOKHBA",
      payerName: "مؤسسة النخبة للتشطيبات",
      recordedBy: "سعد القحطاني",
      recordedByRole: "مندوب المبيعات",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      amountMinor: 520000,
      method: "POS_MADA",
      reference: "MADA-2026-109065",
      recordedAt: cal.prevMonthMid,
      paidAt: cal.prevMonthMid,
      verificationStatus: "CONFIRMED",
      confirmedBy: "أ. سارة العجلان",
      confirmedByRole: "مسؤول المالية والتحصيل",
      confirmedAt: cal.prevMonthMid,
      confirmationReference: "FIN-CONF-2026-0109",
      verificationAcknowledged: true,
      receiptMetadataJson: Prisma.JsonNull,
      notesAr: "دفعة مقدمة عبر جهاز مدى بالمصنع.",
      source: "SEEDED",
    },

    // PAY-2026-0110: ORD-2026-0046 PENDING Cash with Rep Khalid (14,500.00 SAR — Down payment NOT yet confirmed!)
    {
      paymentId: "PAY-2026-0110",
      orderCode: "ORD-2026-0046",
      payerPartyId: "BP-CUST-OMRAN",
      payerName: "مجموعة دار العمران العقارية",
      recordedBy: ACTIVE_SALES_REP_NAME,
      recordedByRole: "مندوب المبيعات",
      salesRepId: ACTIVE_SALES_REP_ID,
      salesRepName: ACTIVE_SALES_REP_NAME,
      amountMinor: 1450000,
      method: "CASH_WITH_REP",
      reference: "CASH-REP-0046-01",
      recordedAt: cal.hoursAgo(3),
      paidAt: cal.hoursAgo(3),
      verificationStatus: "PENDING_CONFIRMATION",
      receiptMetadataJson: Prisma.JsonNull,
      notesAr:
        "دفعة مقدمة نقدية مع المندوب خالد العتيبي — لا تفي بشرط إطلاق الإنتاج قبل تأكيد استلام المصنع.",
      source: "SEEDED",
    },
  ];

  await Promise.all(
    payments.map(async (pay) => {
      await prisma.financePaymentRecord.upsert({
        where: { paymentId: pay.paymentId },
        update: forceResetDemo ? pay : {},
        create: pay,
      });

      // Create 1:1 allocation record for confirmed payments
      if (pay.verificationStatus === "CONFIRMED") {
        const allocId = `ALLOC-${pay.paymentId}`;
        await prisma.financePaymentAllocation.upsert({
          where: { allocationId: allocId },
          update: forceResetDemo
            ? {
                paymentId: pay.paymentId,
                orderCode: pay.orderCode,
                amountMinor: pay.amountMinor,
                createdBy: pay.confirmedBy ?? "أ. سارة العجلان",
                createdAt: pay.confirmedAt ?? pay.recordedAt,
                source: "SEEDED",
              }
            : {},
          create: {
            allocationId: allocId,
            paymentId: pay.paymentId,
            orderCode: pay.orderCode,
            amountMinor: pay.amountMinor,
            createdBy: pay.confirmedBy ?? "أ. سارة العجلان",
            createdAt: pay.confirmedAt ?? pay.recordedAt,
            source: "SEEDED",
          },
        });
      }
    })
  );

  // ---------------------------------------------------------------------------
  // 4. Collection Reminder Seed (Recent reminder on ORD-2026-0061 -> Scenario 15!)
  // ---------------------------------------------------------------------------
  await prisma.financeCollectionReminder.upsert({
    where: { reminderId: "REM-2026-0001" },
    update: forceResetDemo
      ? {
          orderCode: "ORD-2026-0061",
          recipientPartyId: "BP-DIST-MODERN",
          recipientName: "معرض الأبواب الحديثة — جدة",
          recipientPhone: "+966559012340",
          channel: "WHATSAPP",
          messageAr:
            "مرحباً معرض الأبواب الحديثة — جدة، نود إشعاركم بأن طلبكم رقم ORD-2026-0061 أصبح جاهزاً للتسليم (6 من 6 باباً). يتبقى مبلغ 6,000.00 ر.س لإتمام إجراءات التسليم. نرجو التواصل مع مصنع سنديان لترتيب السداد والاستلام. شكراً لكم.",
          createdBy: "أ. سارة العجلان",
          createdByRole: "مسؤول المالية والتحصيل",
          whatsappOpenedAt: cal.hoursAgo(2),
          actionStatus: "TEXT_COPIED",
          repeatConfirmed: false,
          source: "SEEDED",
          createdAt: cal.hoursAgo(2),
        }
      : {},
    create: {
      reminderId: "REM-2026-0001",
      orderCode: "ORD-2026-0061",
      recipientPartyId: "BP-DIST-MODERN",
      recipientName: "معرض الأبواب الحديثة — جدة",
      recipientPhone: "+966559012340",
      channel: "WHATSAPP",
      messageAr:
        "مرحباً معرض الأبواب الحديثة — جدة، نود إشعاركم بأن طلبكم رقم ORD-2026-0061 أصبح جاهزاً للتسليم (6 من 6 باباً). يتبقى مبلغ 6,000.00 ر.س لإتمام إجراءات التسليم. نرجو التواصل مع مصنع سنديان لترتيب السداد والاستلام. شكراً لكم.",
      createdBy: "أ. سارة العجلان",
      createdByRole: "مسؤول المالية والتحصيل",
      whatsappOpenedAt: null,
      actionStatus: "TEXT_COPIED",
      repeatConfirmed: false,
      source: "SEEDED",
      createdAt: cal.hoursAgo(2),
    },
  });

  // ---------------------------------------------------------------------------
  // 5. Financial Audit Trail Seed
  // ---------------------------------------------------------------------------
  const auditEvents = [
    {
      eventId: "FAUD-2026-0001",
      eventType: "PAYMENT_CONFIRMED",
      paymentId: "PAY-2026-0106",
      orderCode: "ORD-2026-0063",
      actorId: "usr-finance-sara",
      actorName: "أ. سارة العجلان",
      actorRole: "مسؤول المالية والتحصيل",
      previousState: "PENDING_CONFIRMATION",
      nextState: "CONFIRMED",
      reasonAr:
        "تأكيد استلام حوالة 11,500.00 ر.س في بداية الشهر الحالي (سُجلت أواخر الشهر السابق) — الطلب مستوفٍ لشروط التسليم.",
      occurredAt: cal.currMonthEarly,
      source: "SEEDED",
    },
    {
      eventId: "FAUD-2026-0002",
      eventType: "PAYMENT_CONFIRMED",
      paymentId: "PAY-2026-0101",
      orderCode: "ORD-2026-0042",
      actorId: "usr-finance-sara",
      actorName: "أ. سارة العجلان",
      actorRole: "مسؤول المالية والتحصيل",
      previousState: "PENDING_CONFIRMATION",
      nextState: "CONFIRMED",
      reasonAr: "تأكيد استلام الدفعة المقدمة 10,000.00 ر.س للطلب ORD-2026-0042 بمرجع FIN-CONF-2026-0101.",
      occurredAt: cal.currMonthMid,
      source: "SEEDED",
    },
    {
      eventId: "FAUD-2026-0003",
      eventType: "PAYMENT_REJECTED",
      paymentId: "PAY-2026-0104",
      orderCode: "ORD-2026-0059",
      actorId: "usr-finance-sara",
      actorName: "أ. سارة العجلان",
      actorRole: "مسؤول المالية والتحصيل",
      previousState: "PENDING_CONFIRMATION",
      nextState: "REJECTED",
      reasonAr: "رفض الدفعة المعلقة (مرجع التحويل البنكي غير صحيح) مع حفظ السجل دون تعديل حالة الطلب التجاري.",
      occurredAt: cal.daysAgo(2),
      source: "SEEDED",
    },
    {
      eventId: "FAUD-2026-0004",
      eventType: "PAYMENT_RECORDED",
      paymentId: "PAY-2026-0107",
      orderCode: "ORD-2026-0042",
      actorId: ACTIVE_SALES_REP_ID,
      actorName: ACTIVE_SALES_REP_NAME,
      actorRole: "مندوب المبيعات",
      previousState: null,
      nextState: "PENDING_CONFIRMATION",
      reasonAr: "تسجيل تحصيل نقدي مع المندوب بقيمة 5,000.00 ر.س — بانتظار تأكيد استلام المصنع.",
      occurredAt: cal.hoursAgo(6),
      source: "SEEDED",
    },
    {
      eventId: "FAUD-2026-0005",
      eventType: "PAYMENT_RECORDED",
      paymentId: "PAY-2026-0108",
      orderCode: "ORD-2026-0061",
      actorId: ACTIVE_SALES_REP_ID,
      actorName: ACTIVE_SALES_REP_NAME,
      actorRole: "مندوب المبيعات",
      previousState: null,
      nextState: "PENDING_CONFIRMATION",
      reasonAr: "تسجيل حوالة بنكية مرفقة بإيصال بقيمة 6,000.00 ر.س من الموزع — بانتظار مطابقة كشف الحساب.",
      occurredAt: cal.hoursAgo(4),
      source: "SEEDED",
    },
    {
      eventId: "FAUD-2026-0006",
      eventType: "REMINDER_PREPARED",
      paymentId: null,
      orderCode: "ORD-2026-0061",
      actorId: "usr-finance-sara",
      actorName: "أ. سارة العجلان",
      actorRole: "مسؤول المالية والتحصيل",
      previousState: null,
      nextState: "TEXT_COPIED",
      reasonAr: "إعداد ونسخ نص تذكير سداد واتساب للجهة الملزمة بالسداد (معرض الأبواب الحديثة — جدة).",
      occurredAt: cal.hoursAgo(2),
      source: "SEEDED",
    },
  ];

  await Promise.all(
    auditEvents.map((ev) =>
      prisma.financeAuditEvent.upsert({
        where: { eventId: ev.eventId },
        update: forceResetDemo ? ev : {},
        create: ev,
      })
    )
  );
}
