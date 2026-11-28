import { Prisma, type PrismaClient } from "@prisma/client";
import type {
  PortalCorrectionDetailsDto,
  PortalDoorUnitDto,
  PortalDraftConfigDto,
  PortalOrderTimelineStepDto,
  PortalReceiptMetadataDto,
} from "../src/domain/portal/types";

/**
 * Concurrency-safe seed for SINDEAN Screen 20 — Dealer & Customer Self-Service Portal (/portal).
 *
 * Guarantees:
 * - Strict account isolation between Distributor (BP-DIST-MODERN), Direct Customer (BP-CUST-RAYYAN),
 *   Customer-via-Distributor (BP-CUST-BAINA), and Out-of-Scope Customer (BP-CUST-OFOQ).
 * - Canonical ORD-2026-0042 consistency (12 doors DR-000481..000492, 7 READY = 58.3%, R01 & R02,
 *   Total 26,024.50 SAR, Confirmed 10,000.00 SAR, Pending 5,000.00 SAR, Unpaid 16,024.50 SAR).
 * - Mandatory correction alert order ORD-2026-0039 ("يحتاج إلى تصحيح") with actionable items.
 * - Ready & Unpaid order ORD-2026-0061 (6/6 ready, 6,000.00 SAR pending & unpaid, billed to distributor).
 * - Saved door templates including 1 intentionally outdated/incompatible template (Scenario 9).
 * - Safe demo reset preserving LIVE user-created records (Rule 3.5).
 */

function buildDemoReceiptDataUrl(params: {
  bankNameAr: string;
  reference: string;
  amountSar: string;
  orderCode: string;
  payerName: string;
}): string {
  // Note: Only seeded sample slips are SVG strings rendered as <img src>; user uploads strictly disallow SVG/HTML!
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="300" viewBox="0 0 520 300">
  <rect width="520" height="300" rx="14" fill="#FAF8F5" stroke="#D8CCBE" stroke-width="2"/>
  <rect x="0" y="0" width="520" height="54" rx="14" fill="#0E6B4E"/>
  <rect x="0" y="40" width="520" height="14" fill="#0E6B4E"/>
  <text x="496" y="34" text-anchor="end" fill="#FFFFFF" font-family="sans-serif" font-size="16" font-weight="700">${params.bankNameAr}</text>
  <text x="24" y="33" text-anchor="start" fill="#D1FAE5" font-family="monospace" font-size="12" font-weight="700">RECEIPT · DEMO</text>
  <rect x="24" y="72" width="472" height="52" rx="10" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="480" y="94" text-anchor="end" fill="#065F46" font-family="sans-serif" font-size="12" font-weight="700">المبلغ المحوّل</text>
  <text x="480" y="114" text-anchor="end" fill="#0E6B4E" font-family="monospace" font-size="19" font-weight="700">${params.amountSar} SAR</text>
  <text x="496" y="156" text-anchor="end" fill="#5C534B" font-family="sans-serif" font-size="12">رقم المرجع:</text>
  <text x="24" y="156" text-anchor="start" fill="#171412" font-family="monospace" font-size="13" font-weight="700">${params.reference}</text>
  <line x1="24" y1="168" x2="496" y2="168" stroke="#E6DDD1"/>
  <text x="496" y="194" text-anchor="end" fill="#5C534B" font-family="sans-serif" font-size="12">الجهة الدافعة:</text>
  <text x="24" y="194" text-anchor="start" fill="#171412" font-family="sans-serif" font-size="13" font-weight="600">${params.payerName}</text>
  <line x1="24" y1="206" x2="496" y2="206" stroke="#E6DDD1"/>
  <text x="496" y="232" text-anchor="end" fill="#5C534B" font-family="sans-serif" font-size="12">مرجع الطلب:</text>
  <text x="24" y="232" text-anchor="start" fill="#171412" font-family="monospace" font-size="13" font-weight="700">${params.orderCode}</text>
  <text x="260" y="276" text-anchor="middle" fill="#99612B" font-family="sans-serif" font-size="11">إيصال عرض تجريبي — لا يُعد إثباتاً نهائياً قبل تأكيد مالية المصنع</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildCanonicalOrd42Doors(): PortalDoorUnitDto[] {
  const readyFlat = Array.from({ length: 5 }, (_, idx): PortalDoorUnitDto => ({
    doorId: `DR-000${481 + idx}`,
    orderId: "ORD-2026-0042",
    modelId: "FLAT",
    modelNameAr: "سادة (FLAT)",
    finishId: "light_oak",
    finishNameAr: "بلوط فاتح",
    widthMm: 900,
    heightMm: 2100,
    approvedSpecificationVersion: "SPEC-V2 / R02",
    productionState: "READY",
    qualityState: "PASSED",
  }));

  const readyLineH = Array.from({ length: 2 }, (_, idx): PortalDoorUnitDto => ({
    doorId: `DR-000${486 + idx}`,
    orderId: "ORD-2026-0042",
    modelId: "LINE-H",
    modelNameAr: "خطوط أفقية (LINE-H)",
    finishId: "natural_teak",
    finishNameAr: "ساج طبيعي",
    widthMm: 1000,
    heightMm: 2200,
    approvedSpecificationVersion: "SPEC-V2 / R02",
    productionState: "READY",
    qualityState: "PASSED",
  }));

  const active5: PortalDoorUnitDto[] = [
    {
      doorId: "DR-000488",
      orderId: "ORD-2026-0042",
      modelId: "LINE-H",
      modelNameAr: "خطوط أفقية (LINE-H)",
      finishId: "natural_teak",
      finishNameAr: "ساج طبيعي",
      widthMm: 1000,
      heightMm: 2200,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      productionState: "IN_PRODUCTION",
      qualityState: "PENDING",
    },
    {
      doorId: "DR-000489",
      orderId: "ORD-2026-0042",
      modelId: "LINE-H",
      modelNameAr: "خطوط أفقية (LINE-H)",
      finishId: "natural_teak",
      finishNameAr: "ساج طبيعي",
      widthMm: 1000,
      heightMm: 2200,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      productionState: "IN_PRODUCTION",
      qualityState: "PENDING",
    },
    {
      doorId: "DR-000490",
      orderId: "ORD-2026-0042",
      modelId: "GLASS-S",
      modelNameAr: "شريحة زجاج (GLASS-S)",
      finishId: "snow_white",
      finishNameAr: "أبيض ثلجي",
      widthMm: 900,
      heightMm: 2100,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      productionState: "IN_PRODUCTION",
      qualityState: "PENDING",
    },
    {
      doorId: "DR-000491",
      orderId: "ORD-2026-0042",
      modelId: "GLASS-S",
      modelNameAr: "شريحة زجاج (GLASS-S)",
      finishId: "snow_white",
      finishNameAr: "أبيض ثلجي",
      widthMm: 900,
      heightMm: 2100,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      productionState: "ON_HOLD",
      qualityState: "PENDING",
    },
    {
      doorId: "DR-000492",
      orderId: "ORD-2026-0042",
      modelId: "GLASS-S",
      modelNameAr: "شريحة زجاج (GLASS-S)",
      finishId: "snow_white",
      finishNameAr: "أبيض ثلجي",
      widthMm: 900,
      heightMm: 2100,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      productionState: "REWORK",
      qualityState: "REWORK_REQUIRED",
    },
  ];

  return [...readyFlat, ...readyLineH, ...active5];
}

function makeSimpleDoors(params: {
  orderId: string;
  startSerial: number;
  count: number;
  readyCount: number;
  delivered?: boolean;
  notStarted?: boolean;
  preApproval?: boolean;
  modelId: "FLAT" | "LINE-H" | "GLASS-S";
  modelNameAr: string;
  finishId: "snow_white" | "light_oak" | "natural_teak" | "charcoal_gray";
  finishNameAr: string;
  widthMm?: number;
  heightMm?: number;
  specVersion?: string;
}): PortalDoorUnitDto[] {
  return Array.from({ length: params.count }, (_, idx) => {
    const isReady = idx < params.readyCount;
    const doorId = params.preApproval
      ? `LN-${String(idx + 1).padStart(2, "0")}`
      : `DR-${String(params.startSerial + idx).padStart(6, "0")}`;
    return {
      doorId,
      orderId: params.orderId,
      modelId: params.modelId,
      modelNameAr: params.modelNameAr,
      finishId: params.finishId,
      finishNameAr: params.finishNameAr,
      widthMm: params.widthMm ?? 900,
      heightMm: params.heightMm ?? 2100,
      approvedSpecificationVersion: params.specVersion ?? "SPEC-V1 / R01",
      productionState: params.delivered
        ? "DELIVERED"
        : params.notStarted || params.preApproval
          ? "NOT_STARTED"
          : isReady
            ? "READY"
            : "IN_PRODUCTION",
      qualityState:
        params.delivered || isReady ? "PASSED" : "PENDING",
    };
  });
}

export async function seedPortalData(
  prisma: PrismaClient,
  forceResetDemo = false
): Promise<void> {
  if (!forceResetDemo) {
    const existing = await prisma.portalOrderRecord.count();
    if (existing > 0) return;
  }

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86_400_000);

  if (forceResetDemo) {
    await prisma.$transaction([
      prisma.portalSupportMessage.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.portalSupportTicket.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.portalNotification.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.portalPaymentRecord.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.portalSavedTemplate.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.portalOrderDraft.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.portalOrderRecord.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
    ]);

    await prisma.portalDemoOverride.upsert({
      where: { id: "singleton" },
      update: { finishOverridesJson: {} as Prisma.InputJsonValue },
      create: {
        id: "singleton",
        finishOverridesJson: {} as Prisma.InputJsonValue,
      },
    });
  } else {
    await prisma.portalDemoOverride.upsert({
      where: { id: "singleton" },
      update: {},
      create: {
        id: "singleton",
        finishOverridesJson: {} as Prisma.InputJsonValue,
      },
    });
  }

  // =========================================================================
  // 1. Seed Orders Across Scoped Accounts
  // =========================================================================
  const ord39Correction: PortalCorrectionDetailsDto = {
    isPostApproval: false,
    reviewerNoteAr:
      "شكراً لإرسال الطلب — يرجى استكمال الملاحظات الثلاث أدناه قبل إحالته للاعتماد الفني وتوليد أرقام الأبواب.",
    requestedAt: hoursAgo(6).toISOString(),
    targetScreen: "configurator",
    targetDraftCode: "DFT-PORTAL-0039",
    items: [
      {
        itemId: "CORR-01",
        lineRef: "البند LN-01 (4 أبواب)",
        titleAr: "تأكيد سماكة الجدار 235 مم مع خيار الحلق العريض",
        detailAr:
          "سماكة الجدار المسجلة 235 مم تتجاوز نطاق الحلق القياسي (180 مم) وتتطلب تفعيل خيار الحلق الخاص العريض.",
        severity: "REQUIRED",
      },
      {
        itemId: "CORR-02",
        lineRef: "البند LN-02 (بابان)",
        titleAr: "اختيار لون بديل للون «جوز داكن» غير المتوفر حالياً",
        detailAr:
          "اللون المطلوب غير متاح حالياً للطلبات الجديدة؛ يُنصح باختيار «ساج طبيعي» أو «بلوط فاتح».",
        severity: "REQUIRED",
      },
      {
        itemId: "CORR-03",
        lineRef: "مرفقات الفتحات",
        titleAr: "إرفاق صورة واضحة لفتحة الباب الرئيسي",
        detailAr:
          "يرجى رفع صورة واضحة لزاوية فتح الباب الرئيسي لتأكيد اتجاه المفصلات قبل الاعتماد.",
        severity: "RECOMMENDED",
      },
    ],
  };

  const seededOrders = [
    // 1. CANONICAL REFERENCE ORDER: ORD-2026-0042 (visible to both BP-DIST-MODERN & BP-CUST-RAYYAN; billed to BP-CUST-RAYYAN)
    {
      orderCode: "ORD-2026-0042",
      customerPartyId: "BP-CUST-RAYYAN",
      customerName: "مؤسسة الريان للمقاولات",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-CUST-RAYYAN",
      billingPartyType: "CUSTOMER",
      salesRepName: "خالد العتيبي",
      projectName: "برج الريان السكني — حي الملقا",
      city: "الرياض",
      orderStatus: "IN_PRODUCTION",
      specVersion: "SPEC-V2 / R02",
      revisionsJson: ["R01", "R02"],
      orderCreatedAt: daysAgo(6),
      expectedReadyAt: new Date("2026-11-28T14:00:00+03:00"),
      expectedDeliveryAt: new Date("2026-12-02T11:00:00+03:00"),
      confirmedDeliveryAt: null,
      latestEventAt: hoursAgo(2),
      approvedTotalMinor: 2602450, // 26,024.50 SAR
      confirmedPaidMinor: 1000000, // 10,000.00 SAR
      pendingPaidMinor: 500000, // 5,000.00 SAR (NEVER deducted from unpaid balance!)
      currentlyDueMinor: 800000,
      paymentTermsAr: "دفعة مقدمة + دفعة منتصف التصنيع + رصيد نهائي قبل التسليم",
      doorUnitsJson: buildCanonicalOrd42Doors(),
      timelineEventsJson: [
        {
          stepKey: "SUBMITTED",
          labelAr: "أُرسل الطلب",
          completed: true,
          active: false,
          occurredAt: daysAgo(6).toISOString(),
          noteAr: "تم استلام الطلب ومرفقاته عبر المنصة.",
        },
        {
          stepKey: "REVIEWED",
          labelAr: "تمت المراجعة",
          completed: true,
          active: false,
          occurredAt: daysAgo(5).toISOString(),
          noteAr: "اكتملت المراجعة الفنية والتجارية للمواصفات.",
        },
        {
          stepKey: "APPROVED",
          labelAr: "تم الاعتماد",
          completed: true,
          active: false,
          occurredAt: daysAgo(4).toISOString(),
          noteAr: "تم اعتماد المواصفات (SPEC-V2 / R02) وتوليد 12 وحدة باب.",
        },
        {
          stepKey: "PRODUCTION_STARTED",
          labelAr: "بدأ التصنيع",
          completed: true,
          active: true,
          occurredAt: daysAgo(3).toISOString(),
          noteAr: "اكتملت جاهزية 7 أبواب من أصل 12، وجارٍ استكمال 5 أبواب متبقية.",
        },
        {
          stepKey: "QUALITY_CHECK",
          labelAr: "فحص الجودة",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: "اجتاز 7 أبواب فحص الجودة وبانتظار بقية الأبواب.",
        },
        {
          stepKey: "READY",
          labelAr: "جاهز",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "DELIVERED",
          labelAr: "تم التسليم",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
      ] satisfies PortalOrderTimelineStepDto[],
      correctionDetailsJson: null,
    },

    // 2. MANDATORY CORRECTION ORDER: ORD-2026-0039 (Distributor BP-DIST-MODERN only!)
    {
      orderCode: "ORD-2026-0039",
      customerPartyId: "BP-CUST-OBHUR",
      customerName: "شركة أبحر العقارية",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-DIST-MODERN",
      billingPartyType: "DISTRIBUTOR",
      salesRepName: "خالد العتيبي",
      projectName: "مشروع فلل أبحر الشمالية — جدة",
      city: "جدة",
      orderStatus: "CORRECTION_REQUIRED",
      specVersion: "مسودة قبل الاعتماد",
      revisionsJson: [],
      orderCreatedAt: daysAgo(2),
      expectedReadyAt: null,
      expectedDeliveryAt: null,
      confirmedDeliveryAt: null,
      latestEventAt: hoursAgo(6),
      approvedTotalMinor: 0, // Not yet approved — never enters confirmed financial debt!
      confirmedPaidMinor: 0,
      pendingPaidMinor: 0,
      currentlyDueMinor: 0,
      paymentTermsAr: "يُثبّت جدول السداد بعد استكمال التصحيح واعتماد الطلب",
      doorUnitsJson: makeSimpleDoors({
        orderId: "ORD-2026-0039",
        startSerial: 0,
        count: 6,
        readyCount: 0,
        preApproval: true,
        modelId: "LINE-H",
        modelNameAr: "خطوط أفقية (LINE-H)",
        finishId: "natural_teak",
        finishNameAr: "ساج طبيعي",
        widthMm: 1000,
        heightMm: 2200,
        specVersion: "قيد المراجعة",
      }),
      timelineEventsJson: [
        {
          stepKey: "SUBMITTED",
          labelAr: "أُرسل الطلب",
          completed: true,
          active: false,
          occurredAt: daysAgo(2).toISOString(),
          noteAr: "تم إرسال الطلب من حساب الموزع للمراجعة الأولية.",
        },
        {
          stepKey: "REVIEWED",
          labelAr: "تمت المراجعة",
          completed: false,
          active: true,
          occurredAt: hoursAgo(6).toISOString(),
          noteAr: "أُعيد الطلب لاستكمال 3 ملاحظات تصحيحية قبل الاعتماد.",
        },
        {
          stepKey: "APPROVED",
          labelAr: "تم الاعتماد",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "PRODUCTION_STARTED",
          labelAr: "بدأ التصنيع",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "QUALITY_CHECK",
          labelAr: "فحص الجودة",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "READY",
          labelAr: "جاهز",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "DELIVERED",
          labelAr: "تم التسليم",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
      ] satisfies PortalOrderTimelineStepDto[],
      correctionDetailsJson: ord39Correction,
    },

    // 3. READY & UNPAID WITH PENDING PAYMENT (Scenario 12, 15, 16) — Billed strictly to Distributor BP-DIST-MODERN
    {
      orderCode: "ORD-2026-0061",
      customerPartyId: "BP-CUST-BAINA",
      customerName: "مجموعة البناء المتقدم",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-DIST-MODERN",
      billingPartyType: "DISTRIBUTOR",
      salesRepName: "خالد العتيبي",
      projectName: "مجمع البناء المتقدم — حي الروضة",
      city: "جدة",
      orderStatus: "AWAITING_PAYMENT",
      specVersion: "SPEC-V1 / R01",
      revisionsJson: ["R01"],
      orderCreatedAt: daysAgo(15),
      expectedReadyAt: daysAgo(2),
      expectedDeliveryAt: null, // Not promised until payment confirmed!
      confirmedDeliveryAt: null,
      latestEventAt: hoursAgo(4),
      approvedTotalMinor: 1500000, // 15,000.00 SAR
      confirmedPaidMinor: 900000, // 9,000.00 SAR
      pendingPaidMinor: 600000, // 6,000.00 SAR pending confirmation
      currentlyDueMinor: 600000,
      paymentTermsAr: "حساب موزع: 60% مقدماً + 40% قبل تسليم الشحنة",
      doorUnitsJson: makeSimpleDoors({
        orderId: "ORD-2026-0061",
        startSerial: 611,
        count: 6,
        readyCount: 6,
        modelId: "FLAT",
        modelNameAr: "سادة (FLAT)",
        finishId: "snow_white",
        finishNameAr: "أبيض ثلجي",
      }),
      timelineEventsJson: [
        {
          stepKey: "SUBMITTED",
          labelAr: "أُرسل الطلب",
          completed: true,
          active: false,
          occurredAt: daysAgo(15).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "REVIEWED",
          labelAr: "تمت المراجعة",
          completed: true,
          active: false,
          occurredAt: daysAgo(14).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "APPROVED",
          labelAr: "تم الاعتماد",
          completed: true,
          active: false,
          occurredAt: daysAgo(13).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "PRODUCTION_STARTED",
          labelAr: "بدأ التصنيع",
          completed: true,
          active: false,
          occurredAt: daysAgo(10).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "QUALITY_CHECK",
          labelAr: "فحص الجودة",
          completed: true,
          active: false,
          occurredAt: daysAgo(3).toISOString(),
          noteAr: "اجتازت جميع الأبواب الستة فحص الجودة النهائي.",
        },
        {
          stepKey: "READY",
          labelAr: "جاهز",
          completed: true,
          active: true,
          occurredAt: daysAgo(2).toISOString(),
          noteAr: "الطلب جاهز بالكامل — ترتيبات التسليم تعتمد على استكمال وتأكيد الرصيد المتبقي.",
        },
        {
          stepKey: "DELIVERED",
          labelAr: "تم التسليم",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
      ] satisfies PortalOrderTimelineStepDto[],
      correctionDetailsJson: null,
    },

    // 4. APPROVED (Waiting Production) — Distributor
    {
      orderCode: "ORD-2026-0071",
      customerPartyId: "BP-CUST-AFAQ",
      customerName: "مكتب آفاق التصميم الداخلي",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-DIST-MODERN",
      billingPartyType: "DISTRIBUTOR",
      salesRepName: "خالد العتيبي",
      projectName: "معرض الشاطئ الإداري — جدة",
      city: "جدة",
      orderStatus: "APPROVED",
      specVersion: "SPEC-V1 / R01",
      revisionsJson: ["R01"],
      orderCreatedAt: daysAgo(3),
      expectedReadyAt: daysAhead(12),
      expectedDeliveryAt: daysAhead(15),
      confirmedDeliveryAt: null,
      latestEventAt: hoursAgo(10),
      approvedTotalMinor: 1656000, // 16,560.00 SAR
      confirmedPaidMinor: 828000, // 8,280.00 SAR
      pendingPaidMinor: 0,
      currentlyDueMinor: 0,
      paymentTermsAr: "50% دفعة اعتماد مؤكدة + 50% عند الجاهزية",
      doorUnitsJson: makeSimpleDoors({
        orderId: "ORD-2026-0071",
        startSerial: 711,
        count: 8,
        readyCount: 0,
        notStarted: true,
        modelId: "FLAT",
        modelNameAr: "سادة (FLAT)",
        finishId: "charcoal_gray",
        finishNameAr: "رمادي فحمي",
        widthMm: 900,
        heightMm: 2200,
      }),
      timelineEventsJson: [
        {
          stepKey: "SUBMITTED",
          labelAr: "أُرسل الطلب",
          completed: true,
          active: false,
          occurredAt: daysAgo(3).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "REVIEWED",
          labelAr: "تمت المراجعة",
          completed: true,
          active: false,
          occurredAt: daysAgo(2).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "APPROVED",
          labelAr: "تم الاعتماد",
          completed: true,
          active: true,
          occurredAt: daysAgo(1).toISOString(),
          noteAr: "تم اعتماد 8 أبواب وتجهيزها للجدولة الإنتاجية.",
        },
        {
          stepKey: "PRODUCTION_STARTED",
          labelAr: "بدأ التصنيع",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "QUALITY_CHECK",
          labelAr: "فحص الجودة",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "READY",
          labelAr: "جاهز",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "DELIVERED",
          labelAr: "تم التسليم",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
      ] satisfies PortalOrderTimelineStepDto[],
      correctionDetailsJson: null,
    },

    // 5. FULLY READY & FULLY PAID (Arranging Delivery) — Distributor
    {
      orderCode: "ORD-2026-0072",
      customerPartyId: "BP-CUST-TELAL",
      customerName: "مؤسسة تلال الغربية",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-DIST-MODERN",
      billingPartyType: "DISTRIBUTOR",
      salesRepName: "خالد العتيبي",
      projectName: "شقق الواجهة البحرية — أبحر",
      city: "جدة",
      orderStatus: "ARRANGING_DELIVERY",
      specVersion: "SPEC-V1 / R01",
      revisionsJson: ["R01"],
      orderCreatedAt: daysAgo(14),
      expectedReadyAt: daysAgo(1),
      expectedDeliveryAt: daysAhead(2),
      confirmedDeliveryAt: null,
      latestEventAt: hoursAgo(3),
      approvedTotalMinor: 1035000, // 10,350.00 SAR
      confirmedPaidMinor: 1035000, // 100% paid
      pendingPaidMinor: 0,
      currentlyDueMinor: 0,
      paymentTermsAr: "مكتمل السداد بالكامل — مؤهل لترتيب التسليم",
      doorUnitsJson: makeSimpleDoors({
        orderId: "ORD-2026-0072",
        startSerial: 721,
        count: 5,
        readyCount: 5,
        modelId: "LINE-H",
        modelNameAr: "خطوط أفقية (LINE-H)",
        finishId: "light_oak",
        finishNameAr: "بلوط فاتح",
      }),
      timelineEventsJson: [
        {
          stepKey: "SUBMITTED",
          labelAr: "أُرسل الطلب",
          completed: true,
          active: false,
          occurredAt: daysAgo(14).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "REVIEWED",
          labelAr: "تمت المراجعة",
          completed: true,
          active: false,
          occurredAt: daysAgo(13).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "APPROVED",
          labelAr: "تم الاعتماد",
          completed: true,
          active: false,
          occurredAt: daysAgo(12).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "PRODUCTION_STARTED",
          labelAr: "بدأ التصنيع",
          completed: true,
          active: false,
          occurredAt: daysAgo(9).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "QUALITY_CHECK",
          labelAr: "فحص الجودة",
          completed: true,
          active: false,
          occurredAt: daysAgo(2).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "READY",
          labelAr: "جاهز",
          completed: true,
          active: true,
          occurredAt: daysAgo(1).toISOString(),
          noteAr: "اكتملت الجاهزية والسداد — جارٍ تنسيق الشحن.",
        },
        {
          stepKey: "DELIVERED",
          labelAr: "تم التسليم",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
      ] satisfies PortalOrderTimelineStepDto[],
      correctionDetailsJson: null,
    },

    // 6. HISTORICAL DELIVERED & FULLY PAID — Distributor
    {
      orderCode: "ORD-2026-0054",
      customerPartyId: "BP-CUST-ZAHRANI",
      customerName: "أ. طارق الزهراني",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-DIST-MODERN",
      billingPartyType: "DISTRIBUTOR",
      salesRepName: "خالد العتيبي",
      projectName: "فيلا حي الشاطئ — جدة",
      city: "جدة",
      orderStatus: "DELIVERED",
      specVersion: "SPEC-V1 / R01",
      revisionsJson: ["R01"],
      orderCreatedAt: daysAgo(26),
      expectedReadyAt: daysAgo(15),
      expectedDeliveryAt: daysAgo(13),
      confirmedDeliveryAt: daysAgo(13),
      latestEventAt: daysAgo(13),
      approvedTotalMinor: 828000, // 8,280.00 SAR
      confirmedPaidMinor: 828000,
      pendingPaidMinor: 0,
      currentlyDueMinor: 0,
      paymentTermsAr: "مسدد بالكامل ومُسلَّم بمستند استلام موثق",
      doorUnitsJson: makeSimpleDoors({
        orderId: "ORD-2026-0054",
        startSerial: 541,
        count: 4,
        readyCount: 4,
        delivered: true,
        modelId: "FLAT",
        modelNameAr: "سادة (FLAT)",
        finishId: "snow_white",
        finishNameAr: "أبيض ثلجي",
      }),
      timelineEventsJson: [
        {
          stepKey: "SUBMITTED",
          labelAr: "أُرسل الطلب",
          completed: true,
          active: false,
          occurredAt: daysAgo(26).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "REVIEWED",
          labelAr: "تمت المراجعة",
          completed: true,
          active: false,
          occurredAt: daysAgo(25).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "APPROVED",
          labelAr: "تم الاعتماد",
          completed: true,
          active: false,
          occurredAt: daysAgo(24).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "PRODUCTION_STARTED",
          labelAr: "بدأ التصنيع",
          completed: true,
          active: false,
          occurredAt: daysAgo(21).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "QUALITY_CHECK",
          labelAr: "فحص الجودة",
          completed: true,
          active: false,
          occurredAt: daysAgo(16).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "READY",
          labelAr: "جاهز",
          completed: true,
          active: false,
          occurredAt: daysAgo(15).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "DELIVERED",
          labelAr: "تم التسليم",
          completed: true,
          active: true,
          occurredAt: daysAgo(13).toISOString(),
          noteAr: "تم التسليم الميداني وتوقيع الاستلام بنجاح.",
        },
      ] satisfies PortalOrderTimelineStepDto[],
      correctionDetailsJson: null,
    },

    // 7. IN_PRODUCTION WITH OPEN COMPLAINT & UNPAID BALANCE — Distributor
    {
      orderCode: "ORD-2026-0074",
      customerPartyId: "BP-CUST-NADA",
      customerName: "شركة الندى للتطوير العقاري",
      distributorPartyId: "BP-DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyId: "BP-DIST-MODERN",
      billingPartyType: "DISTRIBUTOR",
      salesRepName: "خالد العتيبي",
      projectName: "مجمع الندى السكني — جدة",
      city: "جدة",
      orderStatus: "IN_PRODUCTION",
      specVersion: "SPEC-V1 / R01",
      revisionsJson: ["R01"],
      orderCreatedAt: daysAgo(9),
      expectedReadyAt: daysAhead(7),
      expectedDeliveryAt: daysAhead(10),
      confirmedDeliveryAt: null,
      latestEventAt: hoursAgo(5),
      approvedTotalMinor: 2070000, // 20,700.00 SAR
      confirmedPaidMinor: 1200000, // 12,000.00 SAR
      pendingPaidMinor: 0,
      currentlyDueMinor: 400000,
      paymentTermsAr: "دفعة مقدمة + دفعة تصنيع + رصيد نهائي قبل التسليم",
      doorUnitsJson: makeSimpleDoors({
        orderId: "ORD-2026-0074",
        startSerial: 741,
        count: 10,
        readyCount: 6,
        modelId: "LINE-H",
        modelNameAr: "خطوط أفقية (LINE-H)",
        finishId: "natural_teak",
        finishNameAr: "ساج طبيعي",
        widthMm: 1000,
        heightMm: 2200,
      }),
      timelineEventsJson: [
        {
          stepKey: "SUBMITTED",
          labelAr: "أُرسل الطلب",
          completed: true,
          active: false,
          occurredAt: daysAgo(9).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "REVIEWED",
          labelAr: "تمت المراجعة",
          completed: true,
          active: false,
          occurredAt: daysAgo(8).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "APPROVED",
          labelAr: "تم الاعتماد",
          completed: true,
          active: false,
          occurredAt: daysAgo(7).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "PRODUCTION_STARTED",
          labelAr: "بدأ التصنيع",
          completed: true,
          active: true,
          occurredAt: daysAgo(5).toISOString(),
          noteAr: "اكتمل 6 أبواب من أصل 10 وجارٍ تصنيع البقية.",
        },
        {
          stepKey: "QUALITY_CHECK",
          labelAr: "فحص الجودة",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "READY",
          labelAr: "جاهز",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
        {
          stepKey: "DELIVERED",
          labelAr: "تم التسليم",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
      ] satisfies PortalOrderTimelineStepDto[],
      correctionDetailsJson: null,
    },

    // 8. DIRECT CUSTOMER-ONLY DELIVERED ORDER — BP-CUST-RAYYAN (Invisible to Distributor!)
    {
      orderCode: "ORD-2026-0067",
      customerPartyId: "BP-CUST-RAYYAN",
      customerName: "مؤسسة الريان للمقاولات",
      distributorPartyId: null,
      distributorName: null,
      billingPartyId: "BP-CUST-RAYYAN",
      billingPartyType: "CUSTOMER",
      salesRepName: "خالد العتيبي",
      projectName: "ملحق فيلا النرجس — الرياض",
      city: "الرياض",
      orderStatus: "DELIVERED",
      specVersion: "SPEC-V1 / R01",
      revisionsJson: ["R01"],
      orderCreatedAt: daysAgo(32),
      expectedReadyAt: daysAgo(20),
      expectedDeliveryAt: daysAgo(18),
      confirmedDeliveryAt: daysAgo(18),
      latestEventAt: daysAgo(18),
      approvedTotalMinor: 1242000, // 12,420.00 SAR
      confirmedPaidMinor: 1242000,
      pendingPaidMinor: 0,
      currentlyDueMinor: 0,
      paymentTermsAr: "مسدد بالكامل ومسلَّم",
      doorUnitsJson: makeSimpleDoors({
        orderId: "ORD-2026-0067",
        startSerial: 671,
        count: 6,
        readyCount: 6,
        delivered: true,
        modelId: "FLAT",
        modelNameAr: "سادة (FLAT)",
        finishId: "light_oak",
        finishNameAr: "بلوط فاتح",
      }),
      timelineEventsJson: [
        {
          stepKey: "SUBMITTED",
          labelAr: "أُرسل الطلب",
          completed: true,
          active: false,
          occurredAt: daysAgo(32).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "REVIEWED",
          labelAr: "تمت المراجعة",
          completed: true,
          active: false,
          occurredAt: daysAgo(31).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "APPROVED",
          labelAr: "تم الاعتماد",
          completed: true,
          active: false,
          occurredAt: daysAgo(30).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "PRODUCTION_STARTED",
          labelAr: "بدأ التصنيع",
          completed: true,
          active: false,
          occurredAt: daysAgo(27).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "QUALITY_CHECK",
          labelAr: "فحص الجودة",
          completed: true,
          active: false,
          occurredAt: daysAgo(21).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "READY",
          labelAr: "جاهز",
          completed: true,
          active: false,
          occurredAt: daysAgo(20).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "DELIVERED",
          labelAr: "تم التسليم",
          completed: true,
          active: true,
          occurredAt: daysAgo(18).toISOString(),
          noteAr: "تم التسليم الميداني وتفعيل ضمان سنديان 15 سنة.",
        },
      ] satisfies PortalOrderTimelineStepDto[],
      correctionDetailsJson: null,
    },

    // 9. DIRECT CUSTOMER-ONLY READY & UNPAID ORDER — BP-CUST-RAYYAN (Invisible to Distributor!)
    {
      orderCode: "ORD-2026-0076",
      customerPartyId: "BP-CUST-RAYYAN",
      customerName: "مؤسسة الريان للمقاولات",
      distributorPartyId: null,
      distributorName: null,
      billingPartyId: "BP-CUST-RAYYAN",
      billingPartyType: "CUSTOMER",
      salesRepName: "خالد العتيبي",
      projectName: "مكاتب مؤسسة الريان — الدور الثاني",
      city: "الرياض",
      orderStatus: "AWAITING_PAYMENT",
      specVersion: "SPEC-V1 / R01",
      revisionsJson: ["R01"],
      orderCreatedAt: daysAgo(11),
      expectedReadyAt: daysAgo(1),
      expectedDeliveryAt: null,
      confirmedDeliveryAt: null,
      latestEventAt: hoursAgo(8),
      approvedTotalMinor: 897000, // 8,970.00 SAR
      confirmedPaidMinor: 600000, // 6,000.00 SAR
      pendingPaidMinor: 0,
      currentlyDueMinor: 297000,
      paymentTermsAr: "دفعة مقدمة + تسوية الرصيد قبل إصدار إذن التسليم",
      doorUnitsJson: makeSimpleDoors({
        orderId: "ORD-2026-0076",
        startSerial: 761,
        count: 4,
        readyCount: 4,
        modelId: "GLASS-S",
        modelNameAr: "شريحة زجاج (GLASS-S)",
        finishId: "snow_white",
        finishNameAr: "أبيض ثلجي",
      }),
      timelineEventsJson: [
        {
          stepKey: "SUBMITTED",
          labelAr: "أُرسل الطلب",
          completed: true,
          active: false,
          occurredAt: daysAgo(11).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "REVIEWED",
          labelAr: "تمت المراجعة",
          completed: true,
          active: false,
          occurredAt: daysAgo(10).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "APPROVED",
          labelAr: "تم الاعتماد",
          completed: true,
          active: false,
          occurredAt: daysAgo(9).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "PRODUCTION_STARTED",
          labelAr: "بدأ التصنيع",
          completed: true,
          active: false,
          occurredAt: daysAgo(7).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "QUALITY_CHECK",
          labelAr: "فحص الجودة",
          completed: true,
          active: false,
          occurredAt: daysAgo(2).toISOString(),
          noteAr: null,
        },
        {
          stepKey: "READY",
          labelAr: "جاهز",
          completed: true,
          active: true,
          occurredAt: daysAgo(1).toISOString(),
          noteAr: "الأبواب الأربعة جاهزة — بانتظار تسوية الرصيد المتبقي لترتيب التسليم.",
        },
        {
          stepKey: "DELIVERED",
          labelAr: "تم التسليم",
          completed: false,
          active: false,
          occurredAt: null,
          noteAr: null,
        },
      ] satisfies PortalOrderTimelineStepDto[],
      correctionDetailsJson: null,
    },

    // 10. OUT-OF-SCOPE ORDER (Scenario 22 Privacy Guard: invisible to BP-DIST-MODERN & BP-CUST-RAYYAN!)
    {
      orderCode: "ORD-2026-0058",
      customerPartyId: "BP-CUST-OFOQ",
      customerName: "شركة الأفق للمشاريع السكنية",
      distributorPartyId: null,
      distributorName: null,
      billingPartyId: "BP-CUST-OFOQ",
      billingPartyType: "CUSTOMER",
      salesRepName: "خالد العتيبي",
      projectName: "مجمع الأفق السكني — الرياض",
      city: "الرياض",
      orderStatus: "AWAITING_PAYMENT",
      specVersion: "SPEC-V1 / R01",
      revisionsJson: ["R01"],
      orderCreatedAt: daysAgo(12),
      expectedReadyAt: daysAgo(3),
      expectedDeliveryAt: null,
      confirmedDeliveryAt: null,
      latestEventAt: daysAgo(3),
      approvedTotalMinor: 1500000,
      confirmedPaidMinor: 1200000,
      pendingPaidMinor: 0,
      currentlyDueMinor: 300000,
      paymentTermsAr: "سداد كامل قبل التسليم",
      doorUnitsJson: makeSimpleDoors({
        orderId: "ORD-2026-0058",
        startSerial: 581,
        count: 8,
        readyCount: 8,
        modelId: "FLAT",
        modelNameAr: "سادة (FLAT)",
        finishId: "light_oak",
        finishNameAr: "بلوط فاتح",
      }),
      timelineEventsJson: [],
      correctionDetailsJson: null,
    },
  ];

  for (const ord of seededOrders) {
    await prisma.portalOrderRecord.upsert({
      where: { orderCode: ord.orderCode },
      update: forceResetDemo
        ? {
            ...ord,
            revisionsJson: ord.revisionsJson as unknown as Prisma.InputJsonValue,
            doorUnitsJson: ord.doorUnitsJson as unknown as Prisma.InputJsonValue,
            timelineEventsJson:
              ord.timelineEventsJson as unknown as Prisma.InputJsonValue,
            correctionDetailsJson: ord.correctionDetailsJson
              ? (ord.correctionDetailsJson as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            source: "SEEDED",
          }
        : {},
      create: {
        ...ord,
        revisionsJson: ord.revisionsJson as unknown as Prisma.InputJsonValue,
        doorUnitsJson: ord.doorUnitsJson as unknown as Prisma.InputJsonValue,
        timelineEventsJson:
          ord.timelineEventsJson as unknown as Prisma.InputJsonValue,
        correctionDetailsJson: ord.correctionDetailsJson
          ? (ord.correctionDetailsJson as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        source: "SEEDED",
      },
    });
  }

  // =========================================================================
  // 2. Seed Scoped Drafts
  // =========================================================================
  const drafts: Array<{
    draftId: string;
    cpqDraftCode: string | null;
    ownerAccountId: string;
    createdByUserId: string;
    title: string;
    projectHint: string;
    configuration: PortalDraftConfigDto;
    status: "DRAFT" | "CORRECTION_DRAFT";
    updatedAt: Date;
  }> = [
    {
      draftId: "DFT-PORTAL-0039",
      cpqDraftCode: "DFT-PORTAL-0039",
      ownerAccountId: "BP-DIST-MODERN",
      createdByUserId: "USR-DIST-001",
      title: "استكمال تصحيح طلب ORD-2026-0039 — فلل أبحر",
      projectHint: "شركة أبحر العقارية — جدة",
      status: "CORRECTION_DRAFT",
      updatedAt: hoursAgo(6),
      configuration: {
        modelCode: "LINE-H",
        finishCode: "natural_teak",
        widthMm: 1000,
        heightMm: 2200,
        wallThicknessMm: 235,
        quantity: 6,
        lockType: "standard",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "push",
        notes: "تعديل سماكة الجدار 235 مم واستبدال اللون غير المتوفر.",
      },
    },
    {
      draftId: "DFT-PORTAL-2001",
      cpqDraftCode: null,
      ownerAccountId: "BP-DIST-MODERN",
      createdByUserId: "USR-DIST-001",
      title: "مشروع شقق الروضة — أبواب غرف نوم",
      projectHint: "عميل معرض جدة — الدور الثالث",
      status: "DRAFT",
      updatedAt: hoursAgo(18),
      configuration: {
        modelCode: "FLAT",
        finishCode: "snow_white",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        quantity: 8,
        lockType: "privacy",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "push",
        notes: "بانتظار تأكيد مقاس دورة المياه من العميل.",
      },
    },
    {
      draftId: "DFT-PORTAL-2002",
      cpqDraftCode: null,
      ownerAccountId: "BP-DIST-MODERN",
      createdByUserId: "USR-DIST-001",
      title: "مكاتب شارع التحلية — خطوط أفقية",
      projectHint: "مكتب استشارات هندسية — جدة",
      status: "DRAFT",
      updatedAt: daysAgo(2),
      configuration: {
        modelCode: "LINE-H",
        finishCode: "charcoal_gray",
        widthMm: 950,
        heightMm: 2200,
        wallThicknessMm: 160,
        quantity: 5,
        lockType: "standard",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "left",
        swingDirection: "push",
        notes: "مع براويز جهتين.",
      },
    },
    {
      draftId: "DFT-PORTAL-3001",
      cpqDraftCode: null,
      ownerAccountId: "BP-CUST-RAYYAN",
      createdByUserId: "USR-CUST-001",
      title: "ملحق الحديقة — أبواب مقاومة للرطوبة",
      projectHint: "فيلا النرجس — الرياض",
      status: "DRAFT",
      updatedAt: hoursAgo(14),
      configuration: {
        modelCode: "FLAT",
        finishCode: "light_oak",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        quantity: 3,
        lockType: "privacy",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "push",
        notes: "مطابقة تشطيب أبواب الدور الأرضي.",
      },
    },
    {
      draftId: "DFT-PORTAL-3002",
      cpqDraftCode: null,
      ownerAccountId: "BP-CUST-RAYYAN",
      createdByUserId: "USR-CUST-001",
      title: "غرف الضيوف — أبيض ثلجي سادة",
      projectHint: "مجمع الريان — المرحلة الثانية",
      status: "DRAFT",
      updatedAt: daysAgo(3),
      configuration: {
        modelCode: "FLAT",
        finishCode: "snow_white",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        quantity: 4,
        lockType: "standard",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "left",
        swingDirection: "push",
      },
    },
  ];

  for (const d of drafts) {
    await prisma.portalOrderDraft.upsert({
      where: { draftId: d.draftId },
      update: forceResetDemo
        ? {
            cpqDraftCode: d.cpqDraftCode,
            ownerAccountId: d.ownerAccountId,
            createdByUserId: d.createdByUserId,
            title: d.title,
            projectHint: d.projectHint,
            configurationJson: d.configuration as unknown as Prisma.InputJsonValue,
            status: d.status,
            updatedAt: d.updatedAt,
            source: "SEEDED",
          }
        : {},
      create: {
        draftId: d.draftId,
        cpqDraftCode: d.cpqDraftCode,
        ownerAccountId: d.ownerAccountId,
        createdByUserId: d.createdByUserId,
        title: d.title,
        projectHint: d.projectHint,
        configurationJson: d.configuration as unknown as Prisma.InputJsonValue,
        status: d.status,
        updatedAt: d.updatedAt,
        source: "SEEDED",
      },
    });
  }

  // =========================================================================
  // 3. Seed Saved Door Templates (Including Scenario 9 Outdated/Invalid Template!)
  // =========================================================================
  const templates = [
    {
      templateId: "TPL-PORTAL-01",
      ownerAccountId: "BP-DIST-MODERN",
      createdByUserId: "USR-DIST-001",
      title: "باب مدخل شقق — أبيض ثلجي",
      descriptionAr: "مواصفة قياسية شائعة لمشاريع الشقق السكنية في جدة.",
      historicallyUsedInOrder: false,
      createdAt: daysAgo(20),
      snapshot: {
        modelCode: "FLAT",
        finishCode: "snow_white",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        quantity: 1,
        lockType: "standard",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "push",
        savedUnitPriceMinor: 125000,
        savedCatalogVersion: "CAT-V2",
      },
    },
    {
      templateId: "TPL-PORTAL-02",
      ownerAccountId: "BP-DIST-MODERN",
      createdByUserId: "USR-DIST-001",
      title: "باب غرف نوم — بلوط فاتح (قفل خصوصية)",
      descriptionAr: "قالب محفوظ منذ الإصدار السابق CAT-V1 لمتابعة فروق الأسعار التلقائية.",
      historicallyUsedInOrder: false,
      createdAt: daysAgo(45),
      snapshot: {
        modelCode: "FLAT",
        finishCode: "light_oak",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        quantity: 1,
        lockType: "privacy",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "push",
        savedUnitPriceMinor: 124000, // Historical price differs from live CAT-V2 -> triggers PRICE_CHANGED warning!
        savedCatalogVersion: "CAT-V1",
      },
    },
    {
      templateId: "TPL-PORTAL-03",
      ownerAccountId: "BP-DIST-MODERN",
      createdByUserId: "USR-DIST-001",
      title: "باب مكاتب إدارية — ساج طبيعي CNC",
      descriptionAr: "مُستخدم في طلبات تاريخية معتمدة للمعارض الإدارية.",
      historicallyUsedInOrder: true,
      createdAt: daysAgo(35),
      snapshot: {
        modelCode: "LINE-H",
        finishCode: "natural_teak",
        widthMm: 1000,
        heightMm: 2200,
        wallThicknessMm: 180,
        quantity: 1,
        lockType: "standard",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "left",
        swingDirection: "push",
        savedUnitPriceMinor: 156000,
        savedCatalogVersion: "CAT-V2",
      },
    },
    {
      // SCENARIO 9 SHOWCASE: Outdated template with dark_walnut (unavailable in Screen 14 + incompatible with GLASS-S!)
      templateId: "TPL-PORTAL-04",
      ownerAccountId: "BP-DIST-MODERN",
      createdByUserId: "USR-DIST-001",
      title: "باب جناح فندقي — جوز داكن مع شريحة زجاج (قالب قديم)",
      descriptionAr:
        "قالب محفوظ سابقاً بلون «جوز داكن» مع موديل GLASS-S — يتحقق النظام تلقائياً من التوافق والتوفر قبل استخدامه.",
      historicallyUsedInOrder: false,
      createdAt: daysAgo(90),
      snapshot: {
        modelCode: "GLASS-S",
        finishCode: "dark_walnut",
        widthMm: 900,
        heightMm: 2200,
        wallThicknessMm: 160,
        quantity: 1,
        lockType: "special_heavy",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "pull",
        savedUnitPriceMinor: 175000,
        savedCatalogVersion: "CAT-V1",
      },
    },
    // Customer templates
    {
      templateId: "TPL-PORTAL-11",
      ownerAccountId: "BP-CUST-RAYYAN",
      createdByUserId: "USR-CUST-001",
      title: "باب غرف مشروع الريان — بلوط فاتح",
      descriptionAr: "المواصفة المعتمدة لوحدات برج الريان السكني.",
      historicallyUsedInOrder: true,
      createdAt: daysAgo(25),
      snapshot: {
        modelCode: "FLAT",
        finishCode: "light_oak",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        quantity: 1,
        lockType: "privacy",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "push",
        savedUnitPriceMinor: 132000,
        savedCatalogVersion: "CAT-V2",
      },
    },
    {
      templateId: "TPL-PORTAL-12",
      ownerAccountId: "BP-CUST-RAYYAN",
      createdByUserId: "USR-CUST-001",
      title: "باب مكاتب الريان — أبيض ثلجي زجاج",
      descriptionAr: "شريحة زجاج أمان مصنفر لمكاتب الاستقبال.",
      historicallyUsedInOrder: false,
      createdAt: daysAgo(12),
      snapshot: {
        modelCode: "GLASS-S",
        finishCode: "snow_white",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        quantity: 1,
        lockType: "standard",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        hingeSide: "right",
        swingDirection: "push",
        savedUnitPriceMinor: 165000,
        savedCatalogVersion: "CAT-V2",
      },
    },
  ];

  for (const tpl of templates) {
    await prisma.portalSavedTemplate.upsert({
      where: { templateId: tpl.templateId },
      update: forceResetDemo
        ? {
            ownerAccountId: tpl.ownerAccountId,
            createdByUserId: tpl.createdByUserId,
            title: tpl.title,
            descriptionAr: tpl.descriptionAr,
            configurationSnapshotJson:
              tpl.snapshot as unknown as Prisma.InputJsonValue,
            historicallyUsedInOrder: tpl.historicallyUsedInOrder,
            createdAt: tpl.createdAt,
            source: "SEEDED",
          }
        : {},
      create: {
        templateId: tpl.templateId,
        ownerAccountId: tpl.ownerAccountId,
        createdByUserId: tpl.createdByUserId,
        title: tpl.title,
        descriptionAr: tpl.descriptionAr,
        configurationSnapshotJson:
          tpl.snapshot as unknown as Prisma.InputJsonValue,
        historicallyUsedInOrder: tpl.historicallyUsedInOrder,
        createdAt: tpl.createdAt,
        source: "SEEDED",
      },
    });
  }

  // =========================================================================
  // 4. Seed Scoped Payments (Distributor & Direct Customer — Strictly Separated!)
  // =========================================================================
  const receiptOrd61Pending: PortalReceiptMetadataDto = {
    hasFile: true,
    fileName: "snb-transfer-ORD-2026-0061-6000.png",
    mimeType: "image/png",
    sizeBytes: 184320,
    previewDataUrl: buildDemoReceiptDataUrl({
      bankNameAr: "البنك الأهلي السعودي — إشعار حوالة",
      reference: "SNB-2026-610600",
      amountSar: "6,000.00",
      orderCode: "ORD-2026-0061",
      payerName: "معرض الأبواب الحديثة — جدة",
    }),
    uploadedAt: hoursAgo(8).toISOString(),
    sessionOnlyNoticeAr:
      "نسخة معاينة إيصال محفوظة ضمن سجل المحاكاة — تأكيد الاستلام يتم عبر مالية المصنع.",
  };

  const receiptOrd42Pending: PortalReceiptMetadataDto = {
    hasFile: true,
    fileName: "rajhi-transfer-ORD-2026-0042-5000.png",
    mimeType: "image/png",
    sizeBytes: 162400,
    previewDataUrl: buildDemoReceiptDataUrl({
      bankNameAr: "مصرف الراجحي — إيصال تحويل",
      reference: "RJ-2026-420500",
      amountSar: "5,000.00",
      orderCode: "ORD-2026-0042",
      payerName: "مؤسسة الريان للمقاولات",
    }),
    uploadedAt: hoursAgo(12).toISOString(),
    sessionOnlyNoticeAr:
      "نسخة معاينة إيصال — الدفعة بانتظار تأكيد مالية المصنع ولا تخفض الرصيد حالياً.",
  };

  const payments = [
    // Distributor BP-DIST-MODERN payments (ONLY for orders billed to BP-DIST-MODERN)
    {
      paymentId: "PAY-PRT-6101",
      orderCode: "ORD-2026-0061",
      payerAccountId: "BP-DIST-MODERN",
      payerName: "معرض الأبواب الحديثة — جدة",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      amountMinor: 900000,
      method: "BANK_TRANSFER",
      reference: "SNB-2026-610900",
      paidAt: daysAgo(14),
      recordedAt: daysAgo(14),
      status: "CONFIRMED",
      confirmedAt: daysAgo(13),
      confirmedBy: "أ. سارة العجلان (مالية سنديان)",
      confirmationReference: "FIN-CNF-6101",
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: null,
      notesAr: "دفعة اعتماد الموزع (60%).",
    },
    {
      paymentId: "PAY-PRT-6102",
      orderCode: "ORD-2026-0061",
      payerAccountId: "BP-DIST-MODERN",
      payerName: "معرض الأبواب الحديثة — جدة",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      amountMinor: 600000, // Pending — NEVER deducted until confirmed!
      method: "BANK_TRANSFER",
      reference: "SNB-2026-610600",
      paidAt: hoursAgo(9),
      recordedAt: hoursAgo(8),
      status: "PENDING_CONFIRMATION",
      confirmedAt: null,
      confirmedBy: null,
      confirmationReference: null,
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: receiptOrd61Pending,
      notesAr: "تسوية الرصيد النهائي للطلب ORD-2026-0061 — بانتظار تأكيد مالية المصنع.",
    },
    {
      paymentId: "PAY-PRT-7101",
      orderCode: "ORD-2026-0071",
      payerAccountId: "BP-DIST-MODERN",
      payerName: "معرض الأبواب الحديثة — جدة",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      amountMinor: 828000,
      method: "BANK_TRANSFER",
      reference: "SNB-2026-710828",
      paidAt: daysAgo(2),
      recordedAt: daysAgo(2),
      status: "CONFIRMED",
      confirmedAt: daysAgo(1),
      confirmedBy: "أ. سارة العجلان (مالية سنديان)",
      confirmationReference: "FIN-CNF-7101",
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: null,
      notesAr: "الدفعة المقدمة 50%.",
    },
    {
      paymentId: "PAY-PRT-7201",
      orderCode: "ORD-2026-0072",
      payerAccountId: "BP-DIST-MODERN",
      payerName: "معرض الأبواب الحديثة — جدة",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      amountMinor: 1035000,
      method: "BANK_TRANSFER",
      reference: "SNB-2026-721035",
      paidAt: daysAgo(12),
      recordedAt: daysAgo(12),
      status: "CONFIRMED",
      confirmedAt: daysAgo(11),
      confirmedBy: "أ. سارة العجلان (مالية سنديان)",
      confirmationReference: "FIN-CNF-7201",
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: null,
      notesAr: "سداد كامل للطلب.",
    },
    {
      paymentId: "PAY-PRT-5401",
      orderCode: "ORD-2026-0054",
      payerAccountId: "BP-DIST-MODERN",
      payerName: "معرض الأبواب الحديثة — جدة",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      amountMinor: 828000,
      method: "POS_MADA",
      reference: "MADA-2026-540828",
      paidAt: daysAgo(16),
      recordedAt: daysAgo(16),
      status: "CONFIRMED",
      confirmedAt: daysAgo(16),
      confirmedBy: "أ. سارة العجلان (مالية سنديان)",
      confirmationReference: "FIN-CNF-5401",
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: null,
      notesAr: "سداد كامل قبل الشحن.",
    },
    {
      paymentId: "PAY-PRT-7401",
      orderCode: "ORD-2026-0074",
      payerAccountId: "BP-DIST-MODERN",
      payerName: "معرض الأبواب الحديثة — جدة",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      amountMinor: 1200000,
      method: "BANK_TRANSFER",
      reference: "SNB-2026-741200",
      paidAt: daysAgo(7),
      recordedAt: daysAgo(7),
      status: "CONFIRMED",
      confirmedAt: daysAgo(6),
      confirmedBy: "أ. سارة العجلان (مالية سنديان)",
      confirmationReference: "FIN-CNF-7401",
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: null,
      notesAr: "دفعة مقدمة لطلب مجمع الندى.",
    },
    {
      paymentId: "PAY-PRT-7402",
      orderCode: "ORD-2026-0074",
      payerAccountId: "BP-DIST-MODERN",
      payerName: "معرض الأبواب الحديثة — جدة",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      amountMinor: 250000,
      method: "BANK_TRANSFER",
      reference: "SNB-ERR-0091",
      paidAt: daysAgo(4),
      recordedAt: daysAgo(4),
      status: "REJECTED",
      confirmedAt: null,
      confirmedBy: null,
      confirmationReference: null,
      rejectedAt: daysAgo(3),
      rejectionReasonAr:
        "رقم المرجع البنكي المرفق غير واضح ولا يظهر في كشف حساب المصنع — يرجى إعادة الرفع بإيصال واضح.",
      receiptMetadataJson: null,
      notesAr: "محاولة تسجيل سابقة.",
    },

    // Direct Customer BP-CUST-RAYYAN payments (Strictly isolated from Distributor!)
    {
      paymentId: "PAY-PRT-4201",
      orderCode: "ORD-2026-0042",
      payerAccountId: "BP-CUST-RAYYAN",
      payerName: "مؤسسة الريان للمقاولات",
      submittedByUserId: "USR-CUST-001",
      submittedByName: "م. بندر الريان",
      amountMinor: 1000000,
      method: "BANK_TRANSFER",
      reference: "RJ-2026-881042",
      paidAt: daysAgo(5),
      recordedAt: daysAgo(5),
      status: "CONFIRMED",
      confirmedAt: daysAgo(4),
      confirmedBy: "أ. سارة العجلان (مالية سنديان)",
      confirmationReference: "FIN-CNF-4201",
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: null,
      notesAr: "الدفعة المقدمة المؤكدة للطلب ORD-2026-0042.",
    },
    {
      paymentId: "PAY-PRT-4202",
      orderCode: "ORD-2026-0042",
      payerAccountId: "BP-CUST-RAYYAN",
      payerName: "مؤسسة الريان للمقاولات",
      submittedByUserId: "USR-CUST-001",
      submittedByName: "م. بندر الريان",
      amountMinor: 500000, // Pending — NEVER deducted from 16,024.50 unpaid balance!
      method: "BANK_TRANSFER",
      reference: "RJ-2026-420500",
      paidAt: hoursAgo(13),
      recordedAt: hoursAgo(12),
      status: "PENDING_CONFIRMATION",
      confirmedAt: null,
      confirmedBy: null,
      confirmationReference: null,
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: receiptOrd42Pending,
      notesAr: "دفعة مرحلية بانتظار تأكيد استلام المصنع.",
    },
    {
      paymentId: "PAY-PRT-6701",
      orderCode: "ORD-2026-0067",
      payerAccountId: "BP-CUST-RAYYAN",
      payerName: "مؤسسة الريان للمقاولات",
      submittedByUserId: "USR-CUST-001",
      submittedByName: "م. بندر الريان",
      amountMinor: 1242000,
      method: "BANK_TRANSFER",
      reference: "RJ-2026-671242",
      paidAt: daysAgo(22),
      recordedAt: daysAgo(22),
      status: "CONFIRMED",
      confirmedAt: daysAgo(21),
      confirmedBy: "أ. سارة العجلان (مالية سنديان)",
      confirmationReference: "FIN-CNF-6701",
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: null,
      notesAr: "سداد كامل لطلب ملحق فيلا النرجس.",
    },
    {
      paymentId: "PAY-PRT-7601",
      orderCode: "ORD-2026-0076",
      payerAccountId: "BP-CUST-RAYYAN",
      payerName: "مؤسسة الريان للمقاولات",
      submittedByUserId: "USR-CUST-001",
      submittedByName: "م. بندر الريان",
      amountMinor: 600000,
      method: "POS_MADA",
      reference: "MADA-2026-760600",
      paidAt: daysAgo(9),
      recordedAt: daysAgo(9),
      status: "CONFIRMED",
      confirmedAt: daysAgo(9),
      confirmedBy: "أ. سارة العجلان (مالية سنديان)",
      confirmationReference: "FIN-CNF-7601",
      rejectedAt: null,
      rejectionReasonAr: null,
      receiptMetadataJson: null,
      notesAr: "الدفعة المقدمة لطلب مكاتب الدور الثاني.",
    },
  ];

  for (const p of payments) {
    await prisma.portalPaymentRecord.upsert({
      where: { paymentId: p.paymentId },
      update: forceResetDemo
        ? {
            ...p,
            receiptMetadataJson: p.receiptMetadataJson
              ? (p.receiptMetadataJson as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            source: "SEEDED",
          }
        : {},
      create: {
        ...p,
        receiptMetadataJson: p.receiptMetadataJson
          ? (p.receiptMetadataJson as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        source: "SEEDED",
      },
    });
  }

  // =========================================================================
  // 5. Seed Support Tickets & Chronological Messages (Open / In-Review / Resolved)
  // =========================================================================
  const tickets = [
    {
      ticketId: "TKT-2026-0101",
      orderCode: "ORD-2026-0074",
      ownerAccountId: "BP-DIST-MODERN",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      category: "ORDER_INQUIRY",
      title: "استفسار عن موعد جاهزية الأبواب الأربعة المتبقية لمجمع الندى",
      description:
        "نرغب بمعرفة الموعد التقريبي لاكتمال بقية أبواب الطلب ORD-2026-0074 لتنسيق جدول التركيب مع مقاول المشروع في جدة.",
      contactPhone: "+966559012340",
      status: "NEW",
      createdAt: hoursAgo(11),
      updatedAt: hoursAgo(11),
      messages: [
        {
          messageId: "MSG-0101-1",
          authorId: "USR-DIST-001",
          authorName: "أ. وليد باوزير",
          authorType: "USER",
          message:
            "نرغب بمعرفة الموعد التقريبي لاكتمال بقية أبواب الطلب ORD-2026-0074 لتنسيق جدول التركيب مع مقاول المشروع في جدة.",
          isSimulatedStaffReply: false,
          createdAt: hoursAgo(11),
        },
      ],
    },
    {
      ticketId: "TKT-2026-0102",
      orderCode: "ORD-2026-0061",
      ownerAccountId: "BP-DIST-MODERN",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      category: "DELIVERY_ISSUE",
      title: "متابعة تأكيد الحوالة الأخيرة وتنسيق شحن طلب مجموعة البناء المتقدم",
      description:
        "تم رفع إيصال الحوالة بمبلغ 6,000 ر.س عبر البوابة — نرجو الإفادة بموعد التأكيد المتوقع لترتيب الشحن إلى جدة.",
      contactPhone: "+966559012340",
      status: "IN_REVIEW",
      createdAt: hoursAgo(7),
      updatedAt: hoursAgo(3),
      messages: [
        {
          messageId: "MSG-0102-1",
          authorId: "USR-DIST-001",
          authorName: "أ. وليد باوزير",
          authorType: "USER",
          message:
            "تم رفع إيصال الحوالة بمبلغ 6,000 ر.س عبر البوابة — نرجو الإفادة بموعد التأكيد المتوقع لترتيب الشحن إلى جدة.",
          isSimulatedStaffReply: false,
          createdAt: hoursAgo(7),
        },
        {
          messageId: "MSG-0102-2",
          authorId: "STAFF-COORD",
          authorName: "خدمة شركاء سنديان (أ. ريم الشهري)",
          authorType: "FACTORY_SUPPORT",
          message:
            "أهلاً أ. وليد، تم استلام الإيصال وإحالته للمطابقة المالية. فور التأكيد سيتم إشعاركم مباشرةً لتحديد موعد الشحن.",
          isSimulatedStaffReply: false,
          createdAt: hoursAgo(3),
        },
      ],
    },
    {
      ticketId: "TKT-2026-0103",
      orderCode: "ORD-2026-0054",
      ownerAccountId: "BP-DIST-MODERN",
      submittedByUserId: "USR-DIST-001",
      submittedByName: "أ. وليد باوزير",
      category: "DOCUMENTS_ISSUE",
      title: "طلب نسخة PDF من شهادة الضمان المجمّعة للطلب المسلم",
      description:
        "نرجو تزويدنا بنسخة محدثة من ملخص الضمان للأبواب الأربعة المسلّمة في فيلا حي الشاطئ.",
      contactPhone: "+966559012340",
      status: "RESOLVED",
      createdAt: daysAgo(10),
      updatedAt: daysAgo(9),
      messages: [
        {
          messageId: "MSG-0103-1",
          authorId: "USR-DIST-001",
          authorName: "أ. وليد باوزير",
          authorType: "USER",
          message:
            "نرجو تزويدنا بنسخة محدثة من ملخص الضمان للأبواب الأربعة المسلّمة في فيلا حي الشاطئ.",
          isSimulatedStaffReply: false,
          createdAt: daysAgo(10),
        },
        {
          messageId: "MSG-0103-2",
          authorId: "STAFF-COORD",
          authorName: "خدمة شركاء سنديان",
          authorType: "FACTORY_SUPPORT",
          message:
            "تم تجهيز وتفعيل وثيقة الضمان للأبواب DR-000541 إلى DR-000544 وإرسالها عبر البريد المعتمد.",
          isSimulatedStaffReply: false,
          createdAt: daysAgo(9),
        },
      ],
    },
    // Customer tickets (BP-CUST-RAYYAN)
    {
      ticketId: "TKT-2026-0201",
      orderCode: "ORD-2026-0042",
      ownerAccountId: "BP-CUST-RAYYAN",
      submittedByUserId: "USR-CUST-001",
      submittedByName: "م. بندر الريان",
      category: "ORDER_INQUIRY",
      title: "متابعة موعد اكتمال الأبواب المتبقية في برج الريان",
      description:
        "اطلعنا على جاهزية 7 أبواب من أصل 12، ونود التأكد من إمكانية استكمال البقية قبل نهاية الشهر.",
      contactPhone: "+966554821930",
      status: "IN_REVIEW",
      createdAt: daysAgo(1),
      updatedAt: hoursAgo(5),
      messages: [
        {
          messageId: "MSG-0201-1",
          authorId: "USR-CUST-001",
          authorName: "م. بندر الريان",
          authorType: "USER",
          message:
            "اطلعنا على جاهزية 7 أبواب من أصل 12، ونود التأكد من إمكانية استكمال البقية قبل نهاية الشهر.",
          isSimulatedStaffReply: false,
          createdAt: daysAgo(1),
        },
        {
          messageId: "MSG-0201-2",
          authorId: "STAFF-COORD",
          authorName: "خدمة عملاء سنديان",
          authorType: "FACTORY_SUPPORT",
          message:
            "مرحباً م. بندر، الأبواب المتبقية في مراحل الاستكمال والفحص النهائي، وسنحدثكم فور وصول الطلب لجاهزية 100%.",
          isSimulatedStaffReply: false,
          createdAt: hoursAgo(5),
        },
      ],
    },
    {
      ticketId: "TKT-2026-0202",
      orderCode: "ORD-2026-0067",
      ownerAccountId: "BP-CUST-RAYYAN",
      submittedByUserId: "USR-CUST-001",
      submittedByName: "م. بندر الريان",
      category: "GENERAL_NOTE",
      title: "شكر على جودة التشطيب وسرعة التسليم",
      description:
        "تم تركيب الأبواب الستة في ملحق فيلا النرجس وكانت مطابقة تماماً للمقاسات واللون.",
      contactPhone: "+966554821930",
      status: "RESOLVED",
      createdAt: daysAgo(14),
      updatedAt: daysAgo(13),
      messages: [
        {
          messageId: "MSG-0202-1",
          authorId: "USR-CUST-001",
          authorName: "م. بندر الريان",
          authorType: "USER",
          message:
            "تم تركيب الأبواب الستة في ملحق فيلا النرجس وكانت مطابقة تماماً للمقاسات واللون.",
          isSimulatedStaffReply: false,
          createdAt: daysAgo(14),
        },
        {
          messageId: "MSG-0202-2",
          authorId: "STAFF-COORD",
          authorName: "خدمة عملاء سنديان",
          authorType: "FACTORY_SUPPORT",
          message: "سعدنا جداً بثقتكم بمصنع سنديان ونتشرف بخدمتكم دائماً.",
          isSimulatedStaffReply: false,
          createdAt: daysAgo(13),
        },
      ],
    },
  ];

  for (const tk of tickets) {
    const existingTk = await prisma.portalSupportTicket.findUnique({
      where: { ticketId: tk.ticketId },
    });
    if (existingTk && !forceResetDemo) continue;

    const record = await prisma.portalSupportTicket.upsert({
      where: { ticketId: tk.ticketId },
      update: {
        status: tk.status,
        updatedAt: tk.updatedAt,
      },
      create: {
        ticketId: tk.ticketId,
        orderCode: tk.orderCode,
        ownerAccountId: tk.ownerAccountId,
        submittedByUserId: tk.submittedByUserId,
        submittedByName: tk.submittedByName,
        category: tk.category,
        title: tk.title,
        description: tk.description,
        contactPhone: tk.contactPhone,
        attachmentsJson: [] as unknown as Prisma.InputJsonValue,
        status: tk.status,
        createdAt: tk.createdAt,
        updatedAt: tk.updatedAt,
        source: "SEEDED",
      },
    });

    for (const msg of tk.messages) {
      await prisma.portalSupportMessage.upsert({
        where: { messageId: msg.messageId },
        update: {},
        create: {
          messageId: msg.messageId,
          ticketRecordId: record.id,
          ticketId: tk.ticketId,
          authorId: msg.authorId,
          authorName: msg.authorName,
          authorType: msg.authorType,
          message: msg.message,
          isSimulatedStaffReply: msg.isSimulatedStaffReply,
          createdAt: msg.createdAt,
          source: "SEEDED",
        },
      });
    }
  }

  // =========================================================================
  // 6. Seed Scoped Portal Notifications (Including Mandatory ORD-2026-0039 Alert!)
  // =========================================================================
  const notifications = [
    // Distributor USR-DIST-001
    {
      notificationId: "PNTF-DIST-001",
      recipientUserId: "USR-DIST-001",
      ownerAccountId: "BP-DIST-MODERN",
      eventType: "order.correction_requested",
      orderCode: "ORD-2026-0039",
      ticketId: null,
      paymentId: null,
      titleAr: "طلب ORD-2026-0039 يحتاج تصحيحاً",
      messageAr:
        "أُعيد طلب مشروع فلل أبحر الشمالية لاستكمال 3 ملاحظات فنية قبل الاعتماد (سماكة الجدار واللون البديل وصورة الفتحة).",
      actionType: "OPEN_CORRECTION",
      actionLabelAr: "استكمال التصحيح",
      actionTarget: "ORD-2026-0039",
      requiresAction: true,
      actionCompleted: false,
      readAt: null,
      isSimulated: false,
      createdAt: hoursAgo(6),
    },
    {
      notificationId: "PNTF-DIST-002",
      recipientUserId: "USR-DIST-001",
      ownerAccountId: "BP-DIST-MODERN",
      eventType: "order.ready",
      orderCode: "ORD-2026-0061",
      ticketId: null,
      paymentId: null,
      titleAr: "اكتملت جاهزية الطلب ORD-2026-0061 (6 من 6)",
      messageAr:
        "جميع أبواب الطلب جاهزة بعد اجتياز فحص الجودة — ترتيبات التسليم بانتظار تأكيد الدفعة المعلقة (6,000.00 ر.س).",
      actionType: "OPEN_ORDER",
      actionLabelAr: "عرض تفاصيل الطلب",
      actionTarget: "ORD-2026-0061",
      requiresAction: true,
      actionCompleted: false,
      readAt: null,
      isSimulated: false,
      createdAt: hoursAgo(8),
    },
    {
      notificationId: "PNTF-DIST-003",
      recipientUserId: "USR-DIST-001",
      ownerAccountId: "BP-DIST-MODERN",
      eventType: "payment.pending",
      orderCode: "ORD-2026-0061",
      ticketId: null,
      paymentId: "PAY-PRT-6102",
      titleAr: "دفعة بانتظار تأكيد المصنع (6,000.00 ر.س)",
      messageAr:
        "تم تسجيل حوالة SNB-2026-610600 على الطلب ORD-2026-0061 وهي بانتظار مراجعة وتأكيد الإدارة المالية.",
      actionType: "OPEN_PAYMENTS",
      actionLabelAr: "متابعة الدفعة",
      actionTarget: "PAY-PRT-6102",
      requiresAction: false,
      actionCompleted: false,
      readAt: null,
      isSimulated: false,
      createdAt: hoursAgo(8),
    },
    {
      notificationId: "PNTF-DIST-004",
      recipientUserId: "USR-DIST-001",
      ownerAccountId: "BP-DIST-MODERN",
      eventType: "support.updated",
      orderCode: "ORD-2026-0061",
      ticketId: "TKT-2026-0102",
      paymentId: null,
      titleAr: "رد جديد من فريق سنديان على البلاغ TKT-2026-0102",
      messageAr:
        "أفادت منسقة الطلبات بإحالة الإيصال للمطابقة المالية وسيتم تنسيق الشحن فور التأكيد.",
      actionType: "OPEN_TICKET",
      actionLabelAr: "عرض الرد",
      actionTarget: "TKT-2026-0102",
      requiresAction: false,
      actionCompleted: false,
      readAt: hoursAgo(2),
      isSimulated: false,
      createdAt: hoursAgo(3),
    },
    {
      notificationId: "PNTF-DIST-005",
      recipientUserId: "USR-DIST-001",
      ownerAccountId: "BP-DIST-MODERN",
      eventType: "order.approved",
      orderCode: "ORD-2026-0071",
      ticketId: null,
      paymentId: null,
      titleAr: "تم اعتماد طلبك ORD-2026-0071 (8 أبواب)",
      messageAr:
        "تم اعتماد مواصفات معرض الشاطئ الإداري وتوليد أرقام الأبواب، وجارٍ الجدولة للتصنيع.",
      actionType: "OPEN_ORDER",
      actionLabelAr: "عرض الطلب",
      actionTarget: "ORD-2026-0071",
      requiresAction: false,
      actionCompleted: false,
      readAt: hoursAgo(9),
      isSimulated: false,
      createdAt: daysAgo(1),
    },

    // Direct Customer USR-CUST-001 (Strictly isolated!)
    {
      notificationId: "PNTF-CUST-001",
      recipientUserId: "USR-CUST-001",
      ownerAccountId: "BP-CUST-RAYYAN",
      eventType: "order.production_progress",
      orderCode: "ORD-2026-0042",
      ticketId: null,
      paymentId: null,
      titleAr: "تقدم تصنيع ORD-2026-0042: جاهزية 7 من 12 باباً",
      messageAr:
        "وصلت نسبة الأبواب الجاهزة في برج الريان إلى 58.3% بعد اجتياز 7 أبواب لفحص الجودة النهائي.",
      actionType: "OPEN_ORDER",
      actionLabelAr: "تتبع الطلب",
      actionTarget: "ORD-2026-0042",
      requiresAction: false,
      actionCompleted: false,
      readAt: null,
      isSimulated: false,
      createdAt: hoursAgo(2),
    },
    {
      notificationId: "PNTF-CUST-002",
      recipientUserId: "USR-CUST-001",
      ownerAccountId: "BP-CUST-RAYYAN",
      eventType: "order.ready",
      orderCode: "ORD-2026-0076",
      ticketId: null,
      paymentId: null,
      titleAr: "طلبك ORD-2026-0076 جاهز بالكامل (4 من 4)",
      messageAr:
        "اكتمل تصنيع وفحص أبواب مكاتب الدور الثاني — يرجى استكمال الرصيد المتبقي (2,970.00 ر.س) لترتيب التسليم.",
      actionType: "OPEN_ORDER",
      actionLabelAr: "استكمال السداد",
      actionTarget: "ORD-2026-0076",
      requiresAction: true,
      actionCompleted: false,
      readAt: null,
      isSimulated: false,
      createdAt: hoursAgo(8),
    },
    {
      notificationId: "PNTF-CUST-003",
      recipientUserId: "USR-CUST-001",
      ownerAccountId: "BP-CUST-RAYYAN",
      eventType: "payment.pending",
      orderCode: "ORD-2026-0042",
      ticketId: null,
      paymentId: "PAY-PRT-4202",
      titleAr: "دفعة 5,000.00 ر.س بانتظار تأكيد الاستلام",
      messageAr:
        "حوالة RJ-2026-420500 مسجلة في السجل وبانتظار تأكيد الإدارة المالية قبل خصمها من الرصيد المتبقي.",
      actionType: "OPEN_PAYMENTS",
      actionLabelAr: "عرض الدفعة",
      actionTarget: "PAY-PRT-4202",
      requiresAction: false,
      actionCompleted: false,
      readAt: null,
      isSimulated: false,
      createdAt: hoursAgo(12),
    },
    {
      notificationId: "PNTF-CUST-004",
      recipientUserId: "USR-CUST-001",
      ownerAccountId: "BP-CUST-RAYYAN",
      eventType: "support.updated",
      orderCode: "ORD-2026-0042",
      ticketId: "TKT-2026-0201",
      paymentId: null,
      titleAr: "تحديث جديد على ملاحظتك TKT-2026-0201",
      messageAr: "تم الرد من فريق خدمة عملاء سنديان بخصوص تقدم الأبواب المتبقية.",
      actionType: "OPEN_TICKET",
      actionLabelAr: "عرض الرد",
      actionTarget: "TKT-2026-0201",
      requiresAction: false,
      actionCompleted: false,
      readAt: hoursAgo(4),
      isSimulated: false,
      createdAt: hoursAgo(5),
    },

    // Customer-via-Distributor USR-CUST-002
    {
      notificationId: "PNTF-CUST2-001",
      recipientUserId: "USR-CUST-002",
      ownerAccountId: "BP-CUST-BAINA",
      eventType: "order.ready",
      orderCode: "ORD-2026-0061",
      ticketId: null,
      paymentId: null,
      titleAr: "اكتملت جاهزية جميع أبواب ORD-2026-0061 (6 من 6)",
      messageAr:
        "أبواب مشروع مجمع البناء المتقدم جاهزة بعد فحص الجودة، ويجري التنسيق النهائي مع الموزع المعتمد.",
      actionType: "OPEN_ORDER",
      actionLabelAr: "عرض تفاصيل الطلب",
      actionTarget: "ORD-2026-0061",
      requiresAction: false,
      actionCompleted: false,
      readAt: null,
      isSimulated: false,
      createdAt: hoursAgo(8),
    },
  ];

  for (const n of notifications) {
    await prisma.portalNotification.upsert({
      where: { notificationId: n.notificationId },
      update: forceResetDemo ? { ...n, source: "SEEDED" } : {},
      create: { ...n, source: "SEEDED" },
    });
  }
}
