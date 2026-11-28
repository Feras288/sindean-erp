import { Prisma, type PrismaClient } from "@prisma/client";
import type {
  AnalyticsApprovedRevisionDto,
  AnalyticsDoorUnitDto,
  DoorFinishCode,
  DoorModelCode,
  MaterialCategoryKey,
  MaterialMovementType,
  MaterialUnitKey,
  OrderLifecycleStatus,
  StationCode5,
} from "../src/domain/reports/types";
import {
  daysInCalendarMonth,
  getRiyadhDatePartsFromMs,
  pad2,
  riyadhStartOfDayMs,
} from "../src/domain/reports/engine";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

function makeDoorsBatch(params: {
  orderId: string;
  startSerial: number;
  specs: Array<{
    count: number;
    modelId: DoorModelCode;
    finishId: DoorFinishCode;
    createdFinishId?: DoorFinishCode;
  }>;
  specVersion: string;
  readyAtIso: string | null;
  qualityStatus?: "PENDING" | "PASSED" | "FAILED_REWORK";
  location?: string;
}): AnalyticsDoorUnitDto[] {
  const out: AnalyticsDoorUnitDto[] = [];
  let serial = params.startSerial;
  for (const s of params.specs) {
    for (let i = 0; i < s.count; i++) {
      const doorId = `DR-${String(serial).padStart(6, "0")}`;
      serial += 1;
      out.push({
        doorId,
        orderId: params.orderId,
        modelId: s.modelId,
        finishId: s.finishId,
        createdModelId: s.modelId,
        createdFinishId: s.createdFinishId ?? s.finishId,
        manufacturedModelId: params.readyAtIso ? s.modelId : null,
        manufacturedFinishId: params.readyAtIso ? s.finishId : null,
        approvedSpecificationVersion: params.specVersion,
        currentProductionLocation:
          params.location ?? (params.readyAtIso ? "جاهز بعد الجودة" : "التصنيع"),
        qualityStatus: params.qualityStatus ?? (params.readyAtIso ? "PASSED" : "PENDING"),
        readyAt: params.readyAtIso,
      });
    }
  }
  return out;
}

export async function seedReportsData(
  prisma: PrismaClient,
  forceResetDemo = false,
  referenceNow: Date = new Date()
): Promise<void> {
  if (forceResetDemo) {
    await prisma.$transaction([
      prisma.analyticsAuditEvent.deleteMany({}),
      prisma.analyticsMaterialConsumption.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.analyticsMaterialMovement.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.analyticsQualityInspection.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.analyticsStationOperation.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.analyticsOrderRecord.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
      prisma.analyticsParty.deleteMany({
        where: { source: { in: ["SEEDED", "IMPORTED_JSON"] } },
      }),
    ]);
  }

  const existingCount = await prisma.analyticsOrderRecord.count();
  if (existingCount > 0 && !forceResetDemo) {
    return;
  }

  const nowMs = referenceNow.getTime();
  const todayParts = getRiyadhDatePartsFromMs(nowMs);
  const todayNoonMs = riyadhStartOfDayMs(todayParts.dateKey) + 12 * HOUR_MS;

  const daysAgo = (d: number, hourOffset = 0) =>
    new Date(todayNoonMs - d * DAY_MS + hourOffset * HOUR_MS);

  // Calendar-safe previous-month anchor (guarantees rich data in `last_month` & `this_month` comparisons)
  const prevYear = todayParts.month === 1 ? todayParts.year - 1 : todayParts.year;
  const prevMonth = todayParts.month === 1 ? 12 : todayParts.month - 1;
  const prevMonthDays = daysInCalendarMonth(prevYear, prevMonth);
  const prevMonthDay = (d: number, hour = 11) => {
    const safeDay = Math.max(1, Math.min(d, prevMonthDays));
    const dk = `${prevYear}-${pad2(prevMonth)}-${pad2(safeDay)}`;
    return new Date(riyadhStartOfDayMs(dk) + hour * HOUR_MS);
  };

  // Two months ago anchor (for `last_month` previous comparison & `this_quarter` / `this_year`)
  const prev2Year = prevMonth === 1 ? prevYear - 1 : prevYear;
  const prev2Month = prevMonth === 1 ? 12 : prevMonth - 1;
  const prev2MonthDays = daysInCalendarMonth(prev2Year, prev2Month);
  const prev2MonthDay = (d: number, hour = 11) => {
    const safeDay = Math.max(1, Math.min(d, prev2MonthDays));
    const dk = `${prev2Year}-${pad2(prev2Month)}-${pad2(safeDay)}`;
    return new Date(riyadhStartOfDayMs(dk) + hour * HOUR_MS);
  };

  // =========================================================================
  // 1. COMMERCIAL PARTIES (Customers, Distributors, Sales Reps)
  // =========================================================================
  const parties = [
    { partyId: "CUST-RAYYAN", partyType: "CUSTOMER", displayName: "مؤسسة الريان للمقاولات", city: "جدة" },
    { partyId: "CUST-OFOQ", partyType: "CUSTOMER", displayName: "شركة الأفق للمشاريع السكنية", city: "الرياض" },
    { partyId: "CUST-WAHA", partyType: "CUSTOMER", displayName: "مشاريع الواحة العقارية", city: "الرياض" },
    { partyId: "CUST-NASEEM", partyType: "CUSTOMER", displayName: "مجمع النسيم السكني", city: "الدمام" },
    { partyId: "CUST-SARAY", partyType: "CUSTOMER", displayName: "دار السراي للتطوير", city: "الخبر" },
    { partyId: "CUST-RAWABI", partyType: "CUSTOMER", displayName: "مجموعة الروابي للإنشاءات", city: "الرياض" },
    { partyId: "CUST-DAR", partyType: "CUSTOMER", displayName: "شركة الدار الحديثة للفلل", city: "جدة" },
    { partyId: "CUST-QASR", partyType: "CUSTOMER", displayName: "أبراج القصر التجارية", city: "الرياض" },
    { partyId: "DIST-MODERN", partyType: "DISTRIBUTOR", displayName: "معرض الأبواب الحديثة — جدة", city: "جدة" },
    { partyId: "DIST-NAJD", partyType: "DISTRIBUTOR", displayName: "شركة نجد للحلول المعمارية — الرياض", city: "الرياض" },
    { partyId: "DIST-SHARQ", partyType: "DISTRIBUTOR", displayName: "موزع الشرقية للأبواب — الدمام", city: "الدمام" },
    { partyId: "DIST-HIJAZ", partyType: "DISTRIBUTOR", displayName: "معرض الحجاز الفاخر — مكة", city: "مكة" },
    { partyId: "REP-KHALID", partyType: "SALES_REP", displayName: "خالد العتيبي", city: "الرياض" },
    { partyId: "REP-FAISAL", partyType: "SALES_REP", displayName: "فيصل القحطاني", city: "الدمام" },
    { partyId: "REP-SULTAN", partyType: "SALES_REP", displayName: "سلطان الغامدي", city: "جدة" },
  ];

  for (const p of parties) {
    await prisma.analyticsParty.upsert({
      where: { partyId: p.partyId },
      update: { displayName: p.displayName, city: p.city, partyType: p.partyType },
      create: { ...p, source: "SEEDED" },
    });
  }

  // =========================================================================
  // 2. ANALYTICAL ORDERS (Canonical Reference + Multi-Period Historical Depth)
  // =========================================================================
  // Canonical ORD-2026-0042 doors: DR-000481..DR-000492 (7 READY, 5 ACTIVE — readyAt MUST BE NULL!)
  const ord42Doors: AnalyticsDoorUnitDto[] = [
    ...Array.from({ length: 5 }, (_, i): AnalyticsDoorUnitDto => ({
      doorId: `DR-000${481 + i}`,
      orderId: "ORD-2026-0042",
      modelId: "FLAT",
      finishId: "light_oak",
      createdModelId: "FLAT",
      // Door DR-000485 had an approved color revision R02 from snow_white -> light_oak (Scenario Section 32!)
      createdFinishId: i === 4 ? "snow_white" : "light_oak",
      manufacturedModelId: "FLAT",
      manufacturedFinishId: "light_oak",
      approvedSpecificationVersion: "SPEC-V2 / R02",
      currentProductionLocation: "جاهز بعد الجودة",
      qualityStatus: "PASSED",
      readyAt: daysAgo(1, -4 + i).toISOString(),
    })),
    ...Array.from({ length: 2 }, (_, i): AnalyticsDoorUnitDto => ({
      doorId: `DR-000${486 + i}`,
      orderId: "ORD-2026-0042",
      modelId: "LINE-H",
      finishId: "natural_teak",
      createdModelId: "LINE-H",
      createdFinishId: "natural_teak",
      manufacturedModelId: "LINE-H",
      manufacturedFinishId: "natural_teak",
      approvedSpecificationVersion: "SPEC-V2 / R02",
      currentProductionLocation: "جاهز بعد الجودة",
      qualityStatus: "PASSED",
      readyAt: daysAgo(0, -5 + i).toISOString(),
    })),
    {
      doorId: "DR-000488",
      orderId: "ORD-2026-0042",
      modelId: "LINE-H",
      finishId: "natural_teak",
      createdModelId: "LINE-H",
      createdFinishId: "natural_teak",
      manufacturedModelId: null,
      manufacturedFinishId: null,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      currentProductionLocation: "الخط الآلي",
      qualityStatus: "PENDING",
      readyAt: null,
    },
    {
      doorId: "DR-000489",
      orderId: "ORD-2026-0042",
      modelId: "LINE-H",
      finishId: "natural_teak",
      createdModelId: "LINE-H",
      createdFinishId: "natural_teak",
      manufacturedModelId: null,
      manufacturedFinishId: null,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      currentProductionLocation: "الحلوق والبراويز",
      qualityStatus: "PENDING",
      readyAt: null,
    },
    {
      doorId: "DR-000490",
      orderId: "ORD-2026-0042",
      modelId: "GLASS-S",
      finishId: "snow_white",
      createdModelId: "GLASS-S",
      createdFinishId: "snow_white",
      manufacturedModelId: null,
      manufacturedFinishId: null,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      currentProductionLocation: "بانتظار الخط الآلي",
      qualityStatus: "PENDING",
      readyAt: null,
    },
    {
      doorId: "DR-000491",
      orderId: "ORD-2026-0042",
      modelId: "GLASS-S",
      finishId: "snow_white",
      createdModelId: "GLASS-S",
      createdFinishId: "snow_white",
      manufacturedModelId: null,
      manufacturedFinishId: null,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      currentProductionLocation: "متوقف — القص",
      qualityStatus: "PENDING",
      readyAt: null,
    },
    {
      doorId: "DR-000492",
      orderId: "ORD-2026-0042",
      modelId: "GLASS-S",
      finishId: "snow_white",
      createdModelId: "GLASS-S",
      createdFinishId: "snow_white",
      manufacturedModelId: null,
      manufacturedFinishId: null,
      approvedSpecificationVersion: "SPEC-V2 / R02",
      currentProductionLocation: "إعادة عمل — التلبيس",
      qualityStatus: "FAILED_REWORK",
      readyAt: null,
    },
  ];

  const ord42Revisions: AnalyticsApprovedRevisionDto[] = [
    {
      revisionId: "REV-0042-R01",
      orderId: "ORD-2026-0042",
      revisionCode: "R01",
      approvedAt: daysAgo(4, -2).toISOString(),
      commercialDeltaMinor: 115000, // +1,150.00 SAR incl. VAT
      affectedDoorIds: ["DR-000486", "DR-000487"],
      summaryAr: "ترقية أقفال ومفصلات 304 للبنود LINE-H",
      status: "APPROVED",
    },
    {
      revisionId: "REV-0042-R02",
      orderId: "ORD-2026-0042",
      revisionCode: "R02",
      approvedAt: daysAgo(2, -1).toISOString(),
      commercialDeltaMinor: 87450, // +874.50 SAR incl. VAT
      affectedDoorIds: ["DR-000485"],
      summaryAr: "تعديل لون الباب DR-000485 من أبيض ثلجي إلى بلوط فاتح",
      status: "APPROVED",
    },
    {
      revisionId: "REV-0042-R03-PENDING",
      orderId: "ORD-2026-0042",
      revisionCode: "R03",
      approvedAt: daysAgo(0, -1).toISOString(),
      commercialDeltaMinor: 345000, // PENDING — MUST NEVER be added to approved value!
      affectedDoorIds: ["DR-000490"],
      summaryAr: "مقترح تعديل معلق غير معتمد — لا يدخل في القيمة المعتمدة",
      status: "PENDING",
    },
  ];

  interface OrderSeedSpec {
    orderId: string;
    customerId: string;
    customerName: string;
    distributorId: string | null;
    distributorName: string | null;
    salesRepresentativeId: string | null;
    salesRepresentativeName: string | null;
    city: string;
    status: OrderLifecycleStatus;
    specVersion: string;
    createdAtEvent: Date;
    submittedAt: Date | null;
    approvedAt: Date | null;
    readyAt: Date | null;
    deliveredAt: Date | null;
    baseApprovedTotalMinor: number;
    approvedRevisionDeltaMinor: number;
    approvedTotalMinor: number;
    confirmedPaidMinor: number;
    pendingPaidMinor: number;
    hasRework: boolean;
    hasMaterialShortageNote: boolean;
    revisions: AnalyticsApprovedRevisionDto[];
    doors: AnalyticsDoorUnitDto[];
  }

  const seededOrders: OrderSeedSpec[] = [
    // --- CANONICAL ORDER 1: ORD-2026-0042 (In Production, 7/12 Ready — NEVER in completed cycle time!) ---
    {
      orderId: "ORD-2026-0042",
      customerId: "CUST-RAYYAN",
      customerName: "مؤسسة الريان للمقاولات",
      distributorId: "DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepresentativeId: "REP-KHALID",
      salesRepresentativeName: "خالد العتيبي",
      city: "جدة",
      status: "IN_PRODUCTION",
      specVersion: "SPEC-V2 / R02",
      createdAtEvent: daysAgo(5, -3),
      submittedAt: daysAgo(5, -2),
      approvedAt: daysAgo(4, -5),
      readyAt: null, // Strictly incomplete (7/12 ready)
      deliveredAt: null,
      baseApprovedTotalMinor: 2400000, // 24,000.00 SAR
      approvedRevisionDeltaMinor: 202450, // +2,024.50 SAR (R01 + R02)
      approvedTotalMinor: 2602450, // 26,024.50 SAR canonical total!
      confirmedPaidMinor: 1000000, // 10,000.00 SAR confirmed
      pendingPaidMinor: 500000, // 5,000.00 SAR pending
      hasRework: true,
      hasMaterialShortageNote: false,
      revisions: ord42Revisions,
      doors: ord42Doors,
    },

    // --- CANONICAL ORDER 2: ORD-2026-0051 (Approved, Material Shortage Note, Open In-Progress) ---
    {
      orderId: "ORD-2026-0051",
      customerId: "CUST-OFOQ",
      customerName: "شركة الأفق للمشاريع السكنية",
      distributorId: "DIST-NAJD",
      distributorName: "شركة نجد للحلول المعمارية — الرياض",
      salesRepresentativeId: "REP-FAISAL",
      salesRepresentativeName: "فيصل القحطاني",
      city: "الرياض",
      status: "APPROVED",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(4, -1),
      submittedAt: daysAgo(4, 0),
      approvedAt: daysAgo(3, -2),
      readyAt: null,
      deliveredAt: null,
      baseApprovedTotalMinor: 1840000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 1840000, // 18,400.00 SAR
      confirmedPaidMinor: 736000,
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: true,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0051",
        startSerial: 511,
        specs: [
          { count: 6, modelId: "FLAT", finishId: "charcoal_gray" },
          { count: 2, modelId: "LINE-H", finishId: "light_oak" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: null,
        location: "بانتظار استكمال مواد (براويز/فيلم)",
      }),
    },

    // --- CANONICAL ORDER 3: ORD-2026-0058 (100% READY after QC, Unpaid Hold — INCLUDED in Cycle Time!) ---
    {
      orderId: "ORD-2026-0058",
      customerId: "CUST-WAHA",
      customerName: "مشاريع الواحة العقارية",
      distributorId: "DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepresentativeId: "REP-KHALID",
      salesRepresentativeName: "خالد العتيبي",
      city: "جدة",
      status: "READY",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(7, -2),
      submittedAt: daysAgo(7, -1),
      approvedAt: daysAgo(6, -1), // Approved 6d ago
      readyAt: daysAgo(1, -6), // Ready 1.25d ago -> Cycle Time = 4.79 days (deliveredAt = null!)
      deliveredAt: null, // Unpaid balance hold!
      baseApprovedTotalMinor: 1610000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 1610000, // 16,100.00 SAR
      confirmedPaidMinor: 1310000, // 3,000 SAR unpaid balance hold
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0058",
        startSerial: 581,
        specs: [
          { count: 4, modelId: "LINE-H", finishId: "light_oak" },
          { count: 3, modelId: "FLAT", finishId: "snow_white" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: daysAgo(1, -6).toISOString(),
      }),
    },

    // --- CANONICAL ORDER 4: ORD-2026-0039 (CORRECTION_REQUIRED — NOT approved, NOT ready!) ---
    {
      orderId: "ORD-2026-0039",
      customerId: "CUST-DAR",
      customerName: "شركة الدار الحديثة للفلل",
      distributorId: "DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepresentativeId: "REP-SULTAN",
      salesRepresentativeName: "سلطان الغامدي",
      city: "جدة",
      status: "CORRECTION_REQUIRED",
      specVersion: "DRAFT-V1",
      createdAtEvent: daysAgo(3, -3),
      submittedAt: daysAgo(3, -2),
      approvedAt: null,
      readyAt: null,
      deliveredAt: null,
      baseApprovedTotalMinor: 0,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 0,
      confirmedPaidMinor: 0,
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0039",
        startSerial: 391,
        specs: [{ count: 4, modelId: "GLASS-S", finishId: "dark_walnut" }],
        specVersion: "DRAFT-V1",
        readyAtIso: null,
        location: "معاد للتصحيح التجاري",
      }),
    },

    // --- LARGE FLAT ORDER (20 Doors in 1 Order — Proves Scenario 19: Ranking by Door Units!) ---
    {
      orderId: "ORD-2026-0064",
      customerId: "CUST-QASR",
      customerName: "أبراج القصر التجارية",
      distributorId: "DIST-NAJD",
      distributorName: "شركة نجد للحلول المعمارية — الرياض",
      salesRepresentativeId: "REP-KHALID",
      salesRepresentativeName: "خالد العتيبي",
      city: "الرياض",
      status: "DELIVERED",
      specVersion: "SPEC-V2",
      createdAtEvent: daysAgo(11, -2),
      submittedAt: daysAgo(11, -1),
      approvedAt: daysAgo(10, -2), // Cycle time: 10d -> 4d = 6.0 days (had rework!)
      readyAt: daysAgo(4, -2),
      deliveredAt: daysAgo(2, -1), // Delivered 2 days AFTER ready — cycle time MUST use readyAt (6d), NOT deliveredAt (8d)!
      baseApprovedTotalMinor: 3910000,
      approvedRevisionDeltaMinor: 230000,
      approvedTotalMinor: 4140000, // 41,400.00 SAR
      confirmedPaidMinor: 4140000,
      pendingPaidMinor: 0,
      hasRework: true,
      hasMaterialShortageNote: false,
      revisions: [
        {
          revisionId: "REV-0064-R01",
          orderId: "ORD-2026-0064",
          revisionCode: "R01",
          approvedAt: daysAgo(8, -1).toISOString(),
          commercialDeltaMinor: 230000,
          affectedDoorIds: ["DR-000601", "DR-000602"],
          summaryAr: "تعديل عرض الحلق لبرج القصر إلى 180 مم",
          status: "APPROVED",
        },
      ],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0064",
        startSerial: 601,
        specs: [
          { count: 14, modelId: "FLAT", finishId: "light_oak" },
          { count: 6, modelId: "FLAT", finishId: "snow_white" },
        ],
        specVersion: "SPEC-V2",
        readyAtIso: daysAgo(4, -2).toISOString(),
      }),
    },

    // --- RECENT DELIVERED ORDER (Current 7d — Fast Cycle Time 2.5d, Unassigned Direct Factory Sale!) ---
    {
      orderId: "ORD-2026-0067",
      customerId: "CUST-RAWABI",
      customerName: "مجموعة الروابي للإنشاءات",
      distributorId: null, // Unassigned — MUST appear as «غير منسوب»!
      distributorName: null,
      salesRepresentativeId: null, // Unassigned direct factory inquiry
      salesRepresentativeName: null,
      city: "الرياض",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(5, -5),
      submittedAt: daysAgo(5, -4),
      approvedAt: daysAgo(4, -4),
      readyAt: daysAgo(1, -16), // ~2.5 days cycle time
      deliveredAt: daysAgo(0, -5),
      baseApprovedTotalMinor: 1150000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 1150000,
      confirmedPaidMinor: 1150000,
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0067",
        startSerial: 671,
        specs: [
          { count: 3, modelId: "LINE-H", finishId: "natural_teak" },
          { count: 2, modelId: "FLAT", finishId: "charcoal_gray" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: daysAgo(1, -16).toISOString(),
      }),
    },

    // --- TODAY'S NEW ORDER (Today has activity; yesterday had 0 created orders -> Zero-Previous demo on `today`!) ---
    {
      orderId: "ORD-2026-0071",
      customerId: "CUST-SARAY",
      customerName: "دار السراي للتطوير",
      distributorId: "DIST-HIJAZ", // New distributor active ONLY in current period (previous = 0!)
      distributorName: "معرض الحجاز الفاخر — مكة",
      salesRepresentativeId: "REP-SULTAN",
      salesRepresentativeName: "سلطان الغامدي",
      city: "مكة",
      status: "APPROVED",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(0, -4),
      submittedAt: daysAgo(0, -3),
      approvedAt: daysAgo(0, -2),
      readyAt: null,
      deliveredAt: null,
      baseApprovedTotalMinor: 1380000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 1380000,
      confirmedPaidMinor: 690000,
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0071",
        startSerial: 711,
        specs: [
          { count: 4, modelId: "LINE-H", finishId: "dark_walnut" },
          { count: 2, modelId: "GLASS-S", finishId: "snow_white" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: null,
        location: "في طابور التلبيس",
      }),
    },

    // --- SMALL GLASS-S ORDERS (3 separate orders, small door counts — proves order count != door popularity!) ---
    {
      orderId: "ORD-2026-0068",
      customerId: "CUST-NASEEM",
      customerName: "مجمع النسيم السكني",
      distributorId: "DIST-SHARQ",
      distributorName: "موزع الشرقية للأبواب — الدمام",
      salesRepresentativeId: "REP-FAISAL",
      salesRepresentativeName: "فيصل القحطاني",
      city: "الدمام",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(14, -2),
      submittedAt: daysAgo(14, -1),
      approvedAt: daysAgo(13, -3),
      readyAt: daysAgo(8, -3), // 5.0 days cycle time
      deliveredAt: daysAgo(7, -1),
      baseApprovedTotalMinor: 747500,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 747500,
      confirmedPaidMinor: 747500,
      pendingPaidMinor: 0,
      hasRework: true,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0068",
        startSerial: 681,
        specs: [{ count: 2, modelId: "GLASS-S", finishId: "snow_white" }],
        specVersion: "SPEC-V1",
        readyAtIso: daysAgo(8, -3).toISOString(),
      }),
    },
    {
      orderId: "ORD-2026-0069",
      customerId: "CUST-SARAY",
      customerName: "دار السراي للتطوير",
      distributorId: "DIST-SHARQ",
      distributorName: "موزع الشرقية للأبواب — الدمام",
      salesRepresentativeId: "REP-FAISAL",
      salesRepresentativeName: "فيصل القحطاني",
      city: "الخبر",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(18, -3),
      submittedAt: daysAgo(18, -2),
      approvedAt: daysAgo(17, -2),
      readyAt: daysAgo(14, -2), // 3.0 days cycle time
      deliveredAt: daysAgo(13, -2),
      baseApprovedTotalMinor: 460000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 460000,
      confirmedPaidMinor: 460000,
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0069",
        startSerial: 691,
        specs: [{ count: 1, modelId: "GLASS-S", finishId: "charcoal_gray" }],
        specVersion: "SPEC-V1",
        readyAtIso: daysAgo(14, -2).toISOString(),
      }),
    },
    {
      orderId: "ORD-2026-0070",
      customerId: "CUST-DAR",
      customerName: "شركة الدار الحديثة للفلل",
      distributorId: "DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepresentativeId: "REP-SULTAN",
      salesRepresentativeName: "سلطان الغامدي",
      city: "جدة",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(22, -4),
      submittedAt: daysAgo(22, -3),
      approvedAt: daysAgo(21, -2),
      readyAt: daysAgo(13, -10), // 7.67 days (>7d bucket!)
      deliveredAt: daysAgo(12, -2),
      baseApprovedTotalMinor: 1955000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 1955000,
      confirmedPaidMinor: 1955000,
      pendingPaidMinor: 0,
      hasRework: true,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0070",
        startSerial: 701,
        specs: [
          { count: 6, modelId: "LINE-H", finishId: "natural_teak" },
          { count: 2, modelId: "GLASS-S", finishId: "light_oak" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: daysAgo(13, -10).toISOString(),
      }),
    },

    // --- REJECTED ORDER (Current Month) ---
    {
      orderId: "ORD-2026-0065",
      customerId: "CUST-RAWABI",
      customerName: "مجموعة الروابي للإنشاءات",
      distributorId: "DIST-SHARQ",
      distributorName: "موزع الشرقية للأبواب — الدمام",
      salesRepresentativeId: "REP-FAISAL",
      salesRepresentativeName: "فيصل القحطاني",
      city: "الدمام",
      status: "REJECTED",
      specVersion: "DRAFT-V1",
      createdAtEvent: daysAgo(12, -1),
      submittedAt: daysAgo(12, 0),
      approvedAt: null,
      readyAt: null,
      deliveredAt: null,
      baseApprovedTotalMinor: 0,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 0,
      confirmedPaidMinor: 0,
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0065",
        startSerial: 651,
        specs: [{ count: 3, modelId: "FLAT", finishId: "dark_walnut" }],
        specVersion: "DRAFT-V1",
        readyAtIso: null,
        location: "مرفوض فنياً (مقاس خارج النطاق)",
      }),
    },

    // =========================================================================
    // PREVIOUS PERIOD ORDERS (31-60 days ago & Calendar Previous Month)
    // Faster cycle times (~3.8d vs current ~4.9d) so Cycle Time shows an authentic operational slowdown (+%)
    // Lower order volume & value so Commercial growth shows authentic positive growth (+%)
    // =========================================================================
    {
      orderId: "ORD-2026-0028",
      customerId: "CUST-RAYYAN",
      customerName: "مؤسسة الريان للمقاولات",
      distributorId: "DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepresentativeId: "REP-KHALID",
      salesRepresentativeName: "خالد العتيبي",
      city: "جدة",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(35, -3),
      submittedAt: daysAgo(35, -2),
      approvedAt: daysAgo(34, -2),
      readyAt: daysAgo(30, -8), // ~3.75 days cycle time
      deliveredAt: daysAgo(29, -2),
      baseApprovedTotalMinor: 2185000,
      approvedRevisionDeltaMinor: 115000,
      approvedTotalMinor: 2300000,
      confirmedPaidMinor: 2300000,
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [
        {
          revisionId: "REV-0028-R01",
          orderId: "ORD-2026-0028",
          revisionCode: "R01",
          approvedAt: daysAgo(32, -1).toISOString(),
          commercialDeltaMinor: 115000,
          affectedDoorIds: ["DR-000281"],
          summaryAr: "إضافة عتبة عزل سفلي لـ 4 أبواب",
          status: "APPROVED",
        },
      ],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0028",
        startSerial: 281,
        specs: [
          { count: 6, modelId: "FLAT", finishId: "light_oak" },
          { count: 4, modelId: "LINE-H", finishId: "snow_white" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: daysAgo(30, -8).toISOString(),
      }),
    },
    {
      orderId: "ORD-2026-0025",
      customerId: "CUST-OFOQ",
      customerName: "شركة الأفق للمشاريع السكنية",
      distributorId: "DIST-NAJD",
      distributorName: "شركة نجد للحلول المعمارية — الرياض",
      salesRepresentativeId: "REP-FAISAL",
      salesRepresentativeName: "فيصل القحطاني",
      city: "الرياض",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(40, -2),
      submittedAt: daysAgo(40, -1),
      approvedAt: daysAgo(39, -2),
      readyAt: daysAgo(35, -2), // 4.0 days cycle time
      deliveredAt: daysAgo(34, -1),
      baseApprovedTotalMinor: 2875000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 2875000,
      confirmedPaidMinor: 2875000,
      pendingPaidMinor: 0,
      hasRework: true,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0025",
        startSerial: 251,
        specs: [
          { count: 8, modelId: "FLAT", finishId: "snow_white" },
          { count: 5, modelId: "LINE-H", finishId: "natural_teak" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: daysAgo(35, -2).toISOString(),
      }),
    },
    {
      orderId: "ORD-2026-0021",
      customerId: "CUST-NASEEM",
      customerName: "مجمع النسيم السكني",
      distributorId: "DIST-SHARQ",
      distributorName: "موزع الشرقية للأبواب — الدمام",
      salesRepresentativeId: "REP-SULTAN",
      salesRepresentativeName: "سلطان الغامدي",
      city: "الدمام",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAtEvent: daysAgo(48, -3),
      submittedAt: daysAgo(48, -2),
      approvedAt: daysAgo(47, -2),
      readyAt: daysAgo(43, -14), // 3.5 days cycle time
      deliveredAt: daysAgo(42, -2),
      baseApprovedTotalMinor: 1725000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 1725000,
      confirmedPaidMinor: 1725000,
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0021",
        startSerial: 211,
        specs: [
          { count: 5, modelId: "LINE-H", finishId: "charcoal_gray" },
          { count: 3, modelId: "GLASS-S", finishId: "dark_walnut" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: daysAgo(43, -14).toISOString(),
      }),
    },
    {
      orderId: "ORD-2026-0018",
      customerId: "CUST-WAHA",
      customerName: "مشاريع الواحة العقارية",
      distributorId: "DIST-MODERN",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepresentativeId: "REP-KHALID",
      salesRepresentativeName: "خالد العتيبي",
      city: "جدة",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAtEvent: prevMonthDay(6, 10),
      submittedAt: prevMonthDay(6, 11),
      approvedAt: prevMonthDay(7, 10),
      readyAt: prevMonthDay(10, 16), // 3.25 days cycle time
      deliveredAt: prevMonthDay(11, 14),
      baseApprovedTotalMinor: 1495000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 1495000,
      confirmedPaidMinor: 1495000,
      pendingPaidMinor: 0,
      hasRework: false,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0018",
        startSerial: 181,
        specs: [
          { count: 4, modelId: "FLAT", finishId: "light_oak" },
          { count: 3, modelId: "LINE-H", finishId: "natural_teak" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: prevMonthDay(10, 16).toISOString(),
      }),
    },
    {
      orderId: "ORD-2026-0014",
      customerId: "CUST-QASR",
      customerName: "أبراج القصر التجارية",
      distributorId: "DIST-NAJD",
      distributorName: "شركة نجد للحلول المعمارية — الرياض",
      salesRepresentativeId: "REP-FAISAL",
      salesRepresentativeName: "فيصل القحطاني",
      city: "الرياض",
      status: "DELIVERED",
      specVersion: "SPEC-V1",
      createdAtEvent: prev2MonthDay(10, 9),
      submittedAt: prev2MonthDay(10, 10),
      approvedAt: prev2MonthDay(11, 10),
      readyAt: prev2MonthDay(15, 18), // 4.33 days cycle time
      deliveredAt: prev2MonthDay(16, 15),
      baseApprovedTotalMinor: 2530000,
      approvedRevisionDeltaMinor: 0,
      approvedTotalMinor: 2530000,
      confirmedPaidMinor: 2530000,
      pendingPaidMinor: 0,
      hasRework: true,
      hasMaterialShortageNote: false,
      revisions: [],
      doors: makeDoorsBatch({
        orderId: "ORD-2026-0014",
        startSerial: 141,
        specs: [
          { count: 7, modelId: "FLAT", finishId: "snow_white" },
          { count: 4, modelId: "GLASS-S", finishId: "light_oak" },
        ],
        specVersion: "SPEC-V1",
        readyAtIso: prev2MonthDay(15, 18).toISOString(),
      }),
    },
  ];

  for (const o of seededOrders) {
    await prisma.analyticsOrderRecord.upsert({
      where: { orderId: o.orderId },
      update: {
        status: o.status,
        readyAt: o.readyAt,
        deliveredAt: o.deliveredAt,
        approvedTotalMinor: o.approvedTotalMinor,
        confirmedPaidMinor: o.confirmedPaidMinor,
        pendingPaidMinor: o.pendingPaidMinor,
        doorCount: o.doors.length,
        revisionsJson: o.revisions as unknown as Prisma.InputJsonValue,
        doorsJson: o.doors as unknown as Prisma.InputJsonValue,
      },
      create: {
        orderId: o.orderId,
        customerId: o.customerId,
        customerName: o.customerName,
        distributorId: o.distributorId,
        distributorName: o.distributorName,
        salesRepresentativeId: o.salesRepresentativeId,
        salesRepresentativeName: o.salesRepresentativeName,
        city: o.city,
        status: o.status,
        specVersion: o.specVersion,
        createdAtEvent: o.createdAtEvent,
        submittedAt: o.submittedAt,
        approvedAt: o.approvedAt,
        readyAt: o.readyAt,
        deliveredAt: o.deliveredAt,
        baseApprovedTotalMinor: o.baseApprovedTotalMinor,
        approvedRevisionDeltaMinor: o.approvedRevisionDeltaMinor,
        approvedTotalMinor: o.approvedTotalMinor,
        vatRateBps: 1500,
        confirmedPaidMinor: o.confirmedPaidMinor,
        pendingPaidMinor: o.pendingPaidMinor,
        doorCount: o.doors.length,
        hasRework: o.hasRework,
        hasMaterialShortageNote: o.hasMaterialShortageNote,
        revisionsJson: o.revisions as unknown as Prisma.InputJsonValue,
        doorsJson: o.doors as unknown as Prisma.InputJsonValue,
        source: "SEEDED",
      },
    });
  }

  // =========================================================================
  // 3. STATION OPERATIONS (5 Canonical Stations — Frozen Ref Durations, Active != Paused, Rework!)
  //    Reference Durations per Section 46:
  //    CLADDING: 25m | CUTTING: 12m | AUTO_LINE: 18m | FRAMES: 22m | PACKAGING: 10m
  // =========================================================================
  interface OpSeedSpec {
    operationId: string;
    doorId: string;
    orderId: string;
    stationId: StationCode5;
    operatorName: string;
    daysAgoDone: number;
    activeMin: number;
    pausedMin: number;
    queueMin: number;
    expectedMin: number;
    isRework: boolean;
    status: "COMPLETED" | "ACTIVE" | "PAUSED" | "FAILED";
  }

  const opSpecs: OpSeedSpec[] = [
    // --- Current 7d / 30d Operations (ORD-2026-0042 completed doors + ORD-2026-0058 + ORD-2026-0064 + ORD-2026-0067) ---
    // CLADDING (ref 25m) — mostly near/under reference, 1 overrun, 1 rework
    { operationId: "OP-R22-001", doorId: "DR-000481", orderId: "ORD-2026-0042", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 2, activeMin: 23, pausedMin: 0, queueMin: 14, expectedMin: 25, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-002", doorId: "DR-000482", orderId: "ORD-2026-0042", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 2, activeMin: 24, pausedMin: 6, queueMin: 18, expectedMin: 25, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-003", doorId: "DR-000486", orderId: "ORD-2026-0042", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 1, activeMin: 28, pausedMin: 10, queueMin: 20, expectedMin: 25, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-004", doorId: "DR-000602", orderId: "ORD-2026-0064", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 5, activeMin: 27, pausedMin: 0, queueMin: 12, expectedMin: 25, isRework: true, status: "COMPLETED" },
    { operationId: "OP-R22-005", doorId: "DR-000581", orderId: "ORD-2026-0058", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 3, activeMin: 22, pausedMin: 0, queueMin: 15, expectedMin: 25, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-006", doorId: "DR-000671", orderId: "ORD-2026-0067", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 2, activeMin: 24, pausedMin: 0, queueMin: 11, expectedMin: 25, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-007", doorId: "DR-000701", orderId: "ORD-2026-0070", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 15, activeMin: 26, pausedMin: 8, queueMin: 25, expectedMin: 25, isRework: false, status: "COMPLETED" },
    // Active rework op in CLADDING (DR-000492 — NOT COMPLETED, excluded from completed average!)
    { operationId: "OP-R22-008-ACT", doorId: "DR-000492", orderId: "ORD-2026-0042", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 0, activeMin: 11, pausedMin: 0, queueMin: 18, expectedMin: 25, isRework: true, status: "ACTIVE" },

    // CUTTING (ref 12m) — clear bottleneck / positive overrun (+25% avg, includes explicit paused op!)
    { operationId: "OP-R22-011", doorId: "DR-000481", orderId: "ORD-2026-0042", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 2, activeMin: 10, pausedMin: 0, queueMin: 16, expectedMin: 12, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-012", doorId: "DR-000482", orderId: "ORD-2026-0042", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 2, activeMin: 13, pausedMin: 18, queueMin: 22, expectedMin: 12, isRework: false, status: "COMPLETED" }, // 18m pause EXCLUDED from active 13m!
    { operationId: "OP-R22-013", doorId: "DR-000486", orderId: "ORD-2026-0042", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 1, activeMin: 18, pausedMin: 12, queueMin: 30, expectedMin: 12, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-014", doorId: "DR-000602", orderId: "ORD-2026-0064", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 5, activeMin: 16, pausedMin: 5, queueMin: 19, expectedMin: 12, isRework: true, status: "COMPLETED" },
    { operationId: "OP-R22-015", doorId: "DR-000581", orderId: "ORD-2026-0058", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 3, activeMin: 15, pausedMin: 0, queueMin: 24, expectedMin: 12, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-016", doorId: "DR-000671", orderId: "ORD-2026-0067", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 2, activeMin: 14, pausedMin: 0, queueMin: 14, expectedMin: 12, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-017", doorId: "DR-000681", orderId: "ORD-2026-0068", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 10, activeMin: 17, pausedMin: 15, queueMin: 21, expectedMin: 12, isRework: false, status: "COMPLETED" },
    // Paused op in CUTTING (DR-000491 — NOT COMPLETED!)
    { operationId: "OP-R22-018-PAU", doorId: "DR-000491", orderId: "ORD-2026-0042", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 0, activeMin: 7, pausedMin: 45, queueMin: 12, expectedMin: 12, isRework: false, status: "PAUSED" },

    // AUTO_LINE (ref 18m) — second bottleneck (+19% avg)
    { operationId: "OP-R22-021", doorId: "DR-000481", orderId: "ORD-2026-0042", stationId: "AUTO_LINE", operatorName: "فني ماجد القحطاني", daysAgoDone: 1, activeMin: 22, pausedMin: 14, queueMin: 35, expectedMin: 18, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-022", doorId: "DR-000482", orderId: "ORD-2026-0042", stationId: "AUTO_LINE", operatorName: "فني ماجد القحطاني", daysAgoDone: 1, activeMin: 21, pausedMin: 0, queueMin: 28, expectedMin: 18, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-023", doorId: "DR-000581", orderId: "ORD-2026-0058", stationId: "AUTO_LINE", operatorName: "فني ماجد القحطاني", daysAgoDone: 2, activeMin: 24, pausedMin: 9, queueMin: 42, expectedMin: 18, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-024", doorId: "DR-000602", orderId: "ORD-2026-0064", stationId: "AUTO_LINE", operatorName: "فني ماجد القحطاني", daysAgoDone: 4, activeMin: 19, pausedMin: 0, queueMin: 20, expectedMin: 18, isRework: true, status: "COMPLETED" },
    { operationId: "OP-R22-025", doorId: "DR-000671", orderId: "ORD-2026-0067", stationId: "AUTO_LINE", operatorName: "فني ماجد القحطاني", daysAgoDone: 2, activeMin: 17, pausedMin: 0, queueMin: 18, expectedMin: 18, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-026", doorId: "DR-000701", orderId: "ORD-2026-0070", stationId: "AUTO_LINE", operatorName: "فني ماجد القحطاني", daysAgoDone: 14, activeMin: 26, pausedMin: 20, queueMin: 38, expectedMin: 18, isRework: false, status: "COMPLETED" },

    // FRAMES (ref 22m) — close to reference (+3%)
    { operationId: "OP-R22-031", doorId: "DR-000481", orderId: "ORD-2026-0042", stationId: "FRAMES", operatorName: "فني سلطان الحربي", daysAgoDone: 1, activeMin: 21, pausedMin: 0, queueMin: 18, expectedMin: 22, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-032", doorId: "DR-000486", orderId: "ORD-2026-0042", stationId: "FRAMES", operatorName: "فني سلطان الحربي", daysAgoDone: 1, activeMin: 25, pausedMin: 7, queueMin: 22, expectedMin: 22, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-033", doorId: "DR-000581", orderId: "ORD-2026-0058", stationId: "FRAMES", operatorName: "فني سلطان الحربي", daysAgoDone: 2, activeMin: 22, pausedMin: 0, queueMin: 19, expectedMin: 22, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-034", doorId: "DR-000671", orderId: "ORD-2026-0067", stationId: "FRAMES", operatorName: "فني سلطان الحربي", daysAgoDone: 1, activeMin: 20, pausedMin: 0, queueMin: 14, expectedMin: 22, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-035", doorId: "DR-000681", orderId: "ORD-2026-0068", stationId: "FRAMES", operatorName: "فني سلطان الحربي", daysAgoDone: 9, activeMin: 26, pausedMin: 5, queueMin: 26, expectedMin: 22, isRework: true, status: "COMPLETED" },

    // PACKAGING (ref 10m) — fast / under reference (-8%)
    { operationId: "OP-R22-041", doorId: "DR-000481", orderId: "ORD-2026-0042", stationId: "PACKAGING", operatorName: "فني طارق الشمري", daysAgoDone: 1, activeMin: 9, pausedMin: 0, queueMin: 10, expectedMin: 10, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-042", doorId: "DR-000486", orderId: "ORD-2026-0042", stationId: "PACKAGING", operatorName: "فني طارق الشمري", daysAgoDone: 0, activeMin: 10, pausedMin: 0, queueMin: 9, expectedMin: 10, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-043", doorId: "DR-000581", orderId: "ORD-2026-0058", stationId: "PACKAGING", operatorName: "فني طارق الشمري", daysAgoDone: 1, activeMin: 8, pausedMin: 0, queueMin: 11, expectedMin: 10, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-044", doorId: "DR-000671", orderId: "ORD-2026-0067", stationId: "PACKAGING", operatorName: "فني طارق الشمري", daysAgoDone: 1, activeMin: 9, pausedMin: 0, queueMin: 8, expectedMin: 10, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-045", doorId: "DR-000602", orderId: "ORD-2026-0064", stationId: "PACKAGING", operatorName: "فني طارق الشمري", daysAgoDone: 4, activeMin: 11, pausedMin: 4, queueMin: 15, expectedMin: 10, isRework: false, status: "COMPLETED" },

    // --- PREVIOUS PERIOD OPERATIONS (32-50 days ago — slightly lower overrun rate to show period contrast!) ---
    { operationId: "OP-R22-P01", doorId: "DR-000281", orderId: "ORD-2026-0028", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 33, activeMin: 24, pausedMin: 0, queueMin: 15, expectedMin: 25, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-P02", doorId: "DR-000281", orderId: "ORD-2026-0028", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 33, activeMin: 11, pausedMin: 0, queueMin: 12, expectedMin: 12, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-P03", doorId: "DR-000281", orderId: "ORD-2026-0028", stationId: "AUTO_LINE", operatorName: "فني ماجد القحطاني", daysAgoDone: 32, activeMin: 17, pausedMin: 0, queueMin: 20, expectedMin: 18, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-P04", doorId: "DR-000281", orderId: "ORD-2026-0028", stationId: "FRAMES", operatorName: "فني سلطان الحربي", daysAgoDone: 32, activeMin: 21, pausedMin: 0, queueMin: 14, expectedMin: 22, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-P05", doorId: "DR-000281", orderId: "ORD-2026-0028", stationId: "PACKAGING", operatorName: "فني طارق الشمري", daysAgoDone: 31, activeMin: 9, pausedMin: 0, queueMin: 8, expectedMin: 10, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-P06", doorId: "DR-000251", orderId: "ORD-2026-0025", stationId: "CUTTING", operatorName: "أ. سالم الدوسري", daysAgoDone: 37, activeMin: 14, pausedMin: 6, queueMin: 18, expectedMin: 12, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-P07", doorId: "DR-000251", orderId: "ORD-2026-0025", stationId: "AUTO_LINE", operatorName: "فني ماجد القحطاني", daysAgoDone: 37, activeMin: 20, pausedMin: 5, queueMin: 25, expectedMin: 18, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-P08", doorId: "DR-000211", orderId: "ORD-2026-0021", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 45, activeMin: 23, pausedMin: 0, queueMin: 13, expectedMin: 25, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-P09", doorId: "DR-000211", orderId: "ORD-2026-0021", stationId: "FRAMES", operatorName: "فني سلطان الحربي", daysAgoDone: 44, activeMin: 20, pausedMin: 0, queueMin: 16, expectedMin: 22, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-P10", doorId: "DR-000211", orderId: "ORD-2026-0021", stationId: "PACKAGING", operatorName: "فني طارق الشمري", daysAgoDone: 44, activeMin: 10, pausedMin: 0, queueMin: 9, expectedMin: 10, isRework: false, status: "COMPLETED" },
    // Historical previous-7d operations (daysAgo 8..13) for `last_7d` comparison!
    { operationId: "OP-R22-W01", doorId: "DR-000681", orderId: "ORD-2026-0068", stationId: "CLADDING", operatorName: "م. فهد العنزي", daysAgoDone: 11, activeMin: 24, pausedMin: 0, queueMin: 14, expectedMin: 25, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-W02", doorId: "DR-000681", orderId: "ORD-2026-0068", stationId: "AUTO_LINE", operatorName: "فني ماجد القحطاني", daysAgoDone: 10, activeMin: 21, pausedMin: 4, queueMin: 22, expectedMin: 18, isRework: false, status: "COMPLETED" },
    { operationId: "OP-R22-W03", doorId: "DR-000681", orderId: "ORD-2026-0068", stationId: "PACKAGING", operatorName: "فني طارق الشمري", daysAgoDone: 9, activeMin: 9, pausedMin: 0, queueMin: 10, expectedMin: 10, isRework: false, status: "COMPLETED" },
  ];

  for (const op of opSpecs) {
    const completedAt =
      op.status === "COMPLETED" ? daysAgo(op.daysAgoDone, -1) : null;
    const startedAt = new Date(
      (completedAt ?? daysAgo(op.daysAgoDone, 0)).getTime() -
        (op.activeMin + op.pausedMin) * 60_000
    );
    await prisma.analyticsStationOperation.upsert({
      where: { operationId: op.operationId },
      update: {
        activeDurationMs: op.activeMin * 60_000,
        pausedDurationMs: op.pausedMin * 60_000,
        queueDurationMs: op.queueMin * 60_000,
        expectedDurationMs: op.expectedMin * 60_000,
        status: op.status,
      },
      create: {
        operationId: op.operationId,
        doorId: op.doorId,
        orderId: op.orderId,
        stationId: op.stationId,
        operatorName: op.operatorName,
        startedAt,
        completedAt,
        activeDurationMs: op.activeMin * 60_000,
        pausedDurationMs: op.pausedMin * 60_000,
        queueDurationMs: op.queueMin * 60_000,
        expectedDurationMs: op.expectedMin * 60_000,
        isRework: op.isRework,
        status: op.status,
        source: "SEEDED",
      },
    });
  }

  // =========================================================================
  // 4. QUALITY INSPECTIONS (Repeated Rejection on Same Door + Responsible != Rework Start!)
  // =========================================================================
  interface QcSeedSpec {
    inspectionId: string;
    doorId: string;
    orderId: string;
    modelId: DoorModelCode;
    finishId: DoorFinishCode;
    attemptNumber: number;
    daysAgoDone: number;
    result: "PASSED" | "FAILED";
    reasons: string[];
    responsibleStationId: StationCode5 | null;
    reworkStartStationId: StationCode5 | null;
    passedAfterRework: boolean;
    notesAr: string;
  }

  const qcSpecs: QcSeedSpec[] = [
    // ORD-2026-0042 Ready doors PASSED on 1st attempt
    { inspectionId: "QCR-481-1", doorId: "DR-000481", orderId: "ORD-2026-0042", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 1, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة تامة" },
    { inspectionId: "QCR-482-1", doorId: "DR-000482", orderId: "ORD-2026-0042", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 1, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة تامة" },
    { inspectionId: "QCR-483-1", doorId: "DR-000483", orderId: "ORD-2026-0042", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 1, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة تامة" },
    { inspectionId: "QCR-484-1", doorId: "DR-000484", orderId: "ORD-2026-0042", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 1, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة تامة" },
    { inspectionId: "QCR-485-1", doorId: "DR-000485", orderId: "ORD-2026-0042", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 1, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة بعد مراجعة اللون R02" },
    { inspectionId: "QCR-486-1", doorId: "DR-000486", orderId: "ORD-2026-0042", modelId: "LINE-H", finishId: "natural_teak", attemptNumber: 1, daysAgoDone: 0, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة تامة" },
    { inspectionId: "QCR-487-1", doorId: "DR-000487", orderId: "ORD-2026-0042", modelId: "LINE-H", finishId: "natural_teak", attemptNumber: 1, daysAgoDone: 0, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة تامة" },
    // ORD-2026-0042 DR-000492 FAILED (active rework in CLADDING!)
    { inspectionId: "QCR-492-1", doorId: "DR-000492", orderId: "ORD-2026-0042", modelId: "GLASS-S", finishId: "snow_white", attemptNumber: 1, daysAgoDone: 0, result: "FAILED", reasons: ["FINISH_DEFECT"], responsibleStationId: "CLADDING", reworkStartStationId: "CLADDING", passedAfterRework: false, notesAr: "خدش في طبقة التلبيس الأبيض الثلجي" },

    // SCENARIO 12 & 13: DR-000602 REJECTED TWICE (2 rejections, 1 unique affected door!) + Responsible != ReworkStart!
    { inspectionId: "QCR-602-1", doorId: "DR-000602", orderId: "ORD-2026-0064", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 6, result: "FAILED", reasons: ["DIM_MISMATCH"], responsibleStationId: "CUTTING", reworkStartStationId: "CLADDING", passedAfterRework: false, notesAr: "فرق عرض -5 مم ناتج عن القص — استدعى إعادة التلبيس أولاً" },
    { inspectionId: "QCR-602-2", doorId: "DR-000602", orderId: "ORD-2026-0064", modelId: "FLAT", finishId: "light_oak", attemptNumber: 2, daysAgoDone: 5, result: "FAILED", reasons: ["WRONG_OPENING"], responsibleStationId: "AUTO_LINE", reworkStartStationId: "CUTTING", passedAfterRework: false, notesAr: "اتجاه حفر القفل عكسي في الخط الآلي — إعادة المسار من القص" },
    { inspectionId: "QCR-602-3", doorId: "DR-000602", orderId: "ORD-2026-0064", modelId: "FLAT", finishId: "light_oak", attemptNumber: 3, daysAgoDone: 4, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: true, notesAr: "اجتاز الفحص بنجاح بعد المعالجة الثانية" },

    // More Current 30d Failures (with Responsible Station != Rework Start Station!)
    { inspectionId: "QCR-603-1", doorId: "DR-000603", orderId: "ORD-2026-0064", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 6, result: "FAILED", reasons: ["DIM_MISMATCH"], responsibleStationId: "CUTTING", reworkStartStationId: "CLADDING", passedAfterRework: false, notesAr: "فرق ارتفاع -4 مم في القص" },
    { inspectionId: "QCR-603-2", doorId: "DR-000603", orderId: "ORD-2026-0064", modelId: "FLAT", finishId: "light_oak", attemptNumber: 2, daysAgoDone: 4, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: true, notesAr: "اجتياز بعد إعادة العمل" },
    { inspectionId: "QCR-681-1", doorId: "DR-000681", orderId: "ORD-2026-0068", modelId: "GLASS-S", finishId: "snow_white", attemptNumber: 1, daysAgoDone: 10, result: "FAILED", reasons: ["LOCK_ISSUE"], responsibleStationId: "AUTO_LINE", reworkStartStationId: "AUTO_LINE", passedAfterRework: false, notesAr: "عدم استقامة تجويف القفل" },
    { inspectionId: "QCR-681-2", doorId: "DR-000681", orderId: "ORD-2026-0068", modelId: "GLASS-S", finishId: "snow_white", attemptNumber: 2, daysAgoDone: 8, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: true, notesAr: "مطابقة بعد ضبط القفل" },
    { inspectionId: "QCR-701-1", doorId: "DR-000701", orderId: "ORD-2026-0070", modelId: "LINE-H", finishId: "natural_teak", attemptNumber: 1, daysAgoDone: 16, result: "FAILED", reasons: ["HINGE_ISSUE"], responsibleStationId: "FRAMES", reworkStartStationId: "FRAMES", passedAfterRework: false, notesAr: "انحراف طفيف في تثبيت المفصلة الوسطى" },
    { inspectionId: "QCR-701-2", doorId: "DR-000701", orderId: "ORD-2026-0070", modelId: "LINE-H", finishId: "natural_teak", attemptNumber: 2, daysAgoDone: 14, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: true, notesAr: "تمت المعالجة واجتياز الفحص" },
    { inspectionId: "QCR-702-1", doorId: "DR-000702", orderId: "ORD-2026-0070", modelId: "LINE-H", finishId: "natural_teak", attemptNumber: 1, daysAgoDone: 15, result: "FAILED", reasons: ["DIM_MISMATCH", "PACKAGING_DAMAGE"], responsibleStationId: "CUTTING", reworkStartStationId: "CUTTING", passedAfterRework: false, notesAr: "فرق عرض بسيط وتلف زاوية التغليف" },
    { inspectionId: "QCR-702-2", doorId: "DR-000702", orderId: "ORD-2026-0070", modelId: "LINE-H", finishId: "natural_teak", attemptNumber: 2, daysAgoDone: 13, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: true, notesAr: "تمت المعالجة" },

    // Current 30d PASSED Inspections (ORD-2026-0058, ORD-2026-0064, ORD-2026-0067, ORD-2026-0069)
    { inspectionId: "QCR-581-1", doorId: "DR-000581", orderId: "ORD-2026-0058", modelId: "LINE-H", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 1, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-582-1", doorId: "DR-000582", orderId: "ORD-2026-0058", modelId: "LINE-H", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 1, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-583-1", doorId: "DR-000583", orderId: "ORD-2026-0058", modelId: "FLAT", finishId: "snow_white", attemptNumber: 1, daysAgoDone: 2, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-601-1", doorId: "DR-000601", orderId: "ORD-2026-0064", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 4, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-604-1", doorId: "DR-000604", orderId: "ORD-2026-0064", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 4, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-605-1", doorId: "DR-000605", orderId: "ORD-2026-0064", modelId: "FLAT", finishId: "snow_white", attemptNumber: 1, daysAgoDone: 5, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-671-1", doorId: "DR-000671", orderId: "ORD-2026-0067", modelId: "LINE-H", finishId: "natural_teak", attemptNumber: 1, daysAgoDone: 2, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-672-1", doorId: "DR-000672", orderId: "ORD-2026-0067", modelId: "FLAT", finishId: "charcoal_gray", attemptNumber: 1, daysAgoDone: 2, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-691-1", doorId: "DR-000691", orderId: "ORD-2026-0069", modelId: "GLASS-S", finishId: "charcoal_gray", attemptNumber: 1, daysAgoDone: 14, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },

    // --- PREVIOUS PERIOD INSPECTIONS (31-50 days ago — Different Pareto leader: COLOR_MISMATCH & FINISH_DEFECT!) ---
    { inspectionId: "QCR-P281-1", doorId: "DR-000281", orderId: "ORD-2026-0028", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 31, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-P282-1", doorId: "DR-000282", orderId: "ORD-2026-0028", modelId: "FLAT", finishId: "light_oak", attemptNumber: 1, daysAgoDone: 32, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-P283-1", doorId: "DR-000283", orderId: "ORD-2026-0028", modelId: "LINE-H", finishId: "snow_white", attemptNumber: 1, daysAgoDone: 32, result: "FAILED", reasons: ["COLOR_MISMATCH"], responsibleStationId: "CLADDING", reworkStartStationId: "CLADDING", passedAfterRework: false, notesAr: "اختلاف درجة اللون" },
    { inspectionId: "QCR-P283-2", doorId: "DR-000283", orderId: "ORD-2026-0028", modelId: "LINE-H", finishId: "snow_white", attemptNumber: 2, daysAgoDone: 31, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: true, notesAr: "تمت المعالجة" },
    { inspectionId: "QCR-P251-1", doorId: "DR-000251", orderId: "ORD-2026-0025", modelId: "FLAT", finishId: "snow_white", attemptNumber: 1, daysAgoDone: 36, result: "FAILED", reasons: ["COLOR_MISMATCH"], responsibleStationId: "CLADDING", reworkStartStationId: "CLADDING", passedAfterRework: false, notesAr: "درجة فيلم مختلفة" },
    { inspectionId: "QCR-P252-1", doorId: "DR-000252", orderId: "ORD-2026-0025", modelId: "LINE-H", finishId: "natural_teak", attemptNumber: 1, daysAgoDone: 36, result: "FAILED", reasons: ["FINISH_DEFECT"], responsibleStationId: "CLADDING", reworkStartStationId: "CLADDING", passedAfterRework: false, notesAr: "فقاعة هواء في التلبيس" },
    { inspectionId: "QCR-P253-1", doorId: "DR-000253", orderId: "ORD-2026-0025", modelId: "LINE-H", finishId: "natural_teak", attemptNumber: 1, daysAgoDone: 35, result: "FAILED", reasons: ["COLOR_MISMATCH"], responsibleStationId: "CLADDING", reworkStartStationId: "CLADDING", passedAfterRework: false, notesAr: "اختلاف شحنة اللون" },
    { inspectionId: "QCR-P254-1", doorId: "DR-000254", orderId: "ORD-2026-0025", modelId: "FLAT", finishId: "snow_white", attemptNumber: 1, daysAgoDone: 35, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-P211-1", doorId: "DR-000211", orderId: "ORD-2026-0021", modelId: "LINE-H", finishId: "charcoal_gray", attemptNumber: 1, daysAgoDone: 44, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
    { inspectionId: "QCR-P212-1", doorId: "DR-000212", orderId: "ORD-2026-0021", modelId: "GLASS-S", finishId: "dark_walnut", attemptNumber: 1, daysAgoDone: 44, result: "FAILED", reasons: ["PACKAGING_DAMAGE"], responsibleStationId: "PACKAGING", reworkStartStationId: "PACKAGING", passedAfterRework: false, notesAr: "خدش تغليف" },
    { inspectionId: "QCR-P213-1", doorId: "DR-000213", orderId: "ORD-2026-0021", modelId: "LINE-H", finishId: "charcoal_gray", attemptNumber: 1, daysAgoDone: 43, result: "PASSED", reasons: [], responsibleStationId: null, reworkStartStationId: null, passedAfterRework: false, notesAr: "مطابقة" },
  ];

  for (const qc of qcSpecs) {
    await prisma.analyticsQualityInspection.upsert({
      where: { inspectionId: qc.inspectionId },
      update: {
        result: qc.result,
        rejectionReasonIdsJson: qc.reasons as unknown as Prisma.InputJsonValue,
        responsibleStationId: qc.responsibleStationId,
        reworkStartStationId: qc.reworkStartStationId,
      },
      create: {
        inspectionId: qc.inspectionId,
        doorId: qc.doorId,
        orderId: qc.orderId,
        modelId: qc.modelId,
        finishId: qc.finishId,
        attemptNumber: qc.attemptNumber,
        inspectedAt: daysAgo(qc.daysAgoDone, -2),
        result: qc.result,
        rejectionReasonIdsJson: qc.reasons as unknown as Prisma.InputJsonValue,
        responsibleStationId: qc.responsibleStationId,
        reworkStartStationId: qc.reworkStartStationId,
        passedAfterRework: qc.passedAfterRework,
        inspectorName: "م. ناصر العتيبي",
        notesAr: qc.notesAr,
        source: "SEEDED",
      },
    });
  }

  // =========================================================================
  // 5. MATERIAL MOVEMENTS & CONSUMPTIONS (3 Incompatible Units + Reservations Excluded + Measured vs Unmeasured Waste!)
  // =========================================================================
  interface MovSeedSpec {
    movementId: string;
    materialId: string;
    materialCode: string;
    materialNameAr: string;
    category: MaterialCategoryKey;
    movementType: MaterialMovementType;
    quantity: number;
    unit: MaterialUnitKey;
    orderId: string | null;
    reasonAr: string;
    daysAgoDone: number;
  }

  const movSpecs: MovSeedSpec[] = [
    // UNIT: قطعة (Pieces)
    { movementId: "MOV-R22-001", materialId: "MAT-WPC-001", materialCode: "MAT-WPC-001", materialNameAr: "ألواح WPC خام 45 مم", category: "RAW_MATERIALS", movementType: "PRODUCTION_ISSUE", quantity: 52, unit: "قطعة", orderId: "ORD-2026-0064", reasonAr: "صرف فعلي لتصنيع الدفعة", daysAgoDone: 8 },
    { movementId: "MOV-R22-002", materialId: "MAT-WPC-001", materialCode: "MAT-WPC-001", materialNameAr: "ألواح WPC خام 45 مم", category: "RAW_MATERIALS", movementType: "PRODUCTION_ISSUE", quantity: 14, unit: "قطعة", orderId: "ORD-2026-0042", reasonAr: "صرف فعلي للطلب ORD-2026-0042", daysAgoDone: 4 },
    { movementId: "MOV-R22-003", materialId: "MAT-WPC-001", materialCode: "MAT-WPC-001", materialNameAr: "ألواح WPC خام 45 مم", category: "RAW_MATERIALS", movementType: "MATERIAL_RETURN", quantity: 3, unit: "قطعة", orderId: "ORD-2026-0064", reasonAr: "مرتجع ألواح سليمة للمستودع", daysAgoDone: 4 },
    // RESERVATION_ONLY — MUST NEVER BE COUNTED IN CONSUMPTION (Scenario 16!)
    { movementId: "MOV-R22-004-RES", materialId: "MAT-WPC-001", materialCode: "MAT-WPC-001", materialNameAr: "ألواح WPC خام 45 مم", category: "RAW_MATERIALS", movementType: "RESERVATION_ONLY", quantity: 24, unit: "قطعة", orderId: "ORD-2026-0051", reasonAr: "حجز اعتماد (غير مصروف فعلياً)", daysAgoDone: 3 },

    { movementId: "MOV-R22-005", materialId: "MAT-ARCH-001", materialCode: "MAT-ARCH-001", materialNameAr: "براويز WPC قياسية", category: "ARCHITRAVES", movementType: "PRODUCTION_ISSUE", quantity: 260, unit: "قطعة", orderId: "ORD-2026-0064", reasonAr: "صرف براويز للإنتاج", daysAgoDone: 6 },
    { movementId: "MOV-R22-006", materialId: "MAT-ARCH-001", materialCode: "MAT-ARCH-001", materialNameAr: "براويز WPC قياسية", category: "ARCHITRAVES", movementType: "PRODUCTION_ISSUE", quantity: 65, unit: "قطعة", orderId: "ORD-2026-0042", reasonAr: "صرف براويز ORD-2026-0042", daysAgoDone: 3 },
    { movementId: "MOV-R22-007", materialId: "MAT-ARCH-001", materialCode: "MAT-ARCH-001", materialNameAr: "براويز WPC قياسية", category: "ARCHITRAVES", movementType: "MATERIAL_RETURN", quantity: 10, unit: "قطعة", orderId: "ORD-2026-0064", reasonAr: "مرتجع براويز غير مستخدمة", daysAgoDone: 3 },
    { movementId: "MOV-R22-008-RES", materialId: "MAT-ARCH-001", materialCode: "MAT-ARCH-001", materialNameAr: "براويز WPC قياسية", category: "ARCHITRAVES", movementType: "RESERVATION_ONLY", quantity: 45, unit: "قطعة", orderId: "ORD-2026-0051", reasonAr: "حجز براويز اعتماد (غير مصروف)", daysAgoDone: 3 },

    // Locks & Hinges & Packaging (Pieces — NO measured waste records! Proves Scenario 18!)
    { movementId: "MOV-R22-009", materialId: "MAT-LOCK-001", materialCode: "MAT-LOCK-001", materialNameAr: "أقفال WPC قياسية داخلية", category: "LOCKS", movementType: "PRODUCTION_ISSUE", quantity: 46, unit: "قطعة", orderId: "ORD-2026-0064", reasonAr: "صرف أقفال للخط الآلي", daysAgoDone: 5 },
    { movementId: "MOV-R22-010", materialId: "MAT-HINGE-001", materialCode: "MAT-HINGE-001", materialNameAr: "مفصلات فولاذية ثقيلة 304", category: "HINGES", movementType: "PRODUCTION_ISSUE", quantity: 184, unit: "قطعة", orderId: "ORD-2026-0064", reasonAr: "صرف مفصلات للحلوق", daysAgoDone: 5 },
    { movementId: "MOV-R22-011", materialId: "MAT-PKG-001", materialCode: "MAT-PKG-001", materialNameAr: "أطقم تغليف وحماية زوايا", category: "PACKAGING", movementType: "PRODUCTION_ISSUE", quantity: 42, unit: "قطعة", orderId: "ORD-2026-0058", reasonAr: "صرف مواد تغليف", daysAgoDone: 2 },

    // UNIT: متر (Meters — strictly isolated from Pieces & m²!)
    { movementId: "MOV-R22-020", materialId: "MAT-RUBBER-001", materialCode: "MAT-RUBBER-001", materialNameAr: "ربر عزل صوتي ورطوبة EPDM", category: "RUBBER", movementType: "PRODUCTION_ISSUE", quantity: 295.5, unit: "متر", orderId: "ORD-2026-0064", reasonAr: "صرف ربر عزل للحلق", daysAgoDone: 6 },
    { movementId: "MOV-R22-021", materialId: "MAT-RUBBER-001", materialCode: "MAT-RUBBER-001", materialNameAr: "ربر عزل صوتي ورطوبة EPDM", category: "RUBBER", movementType: "MATERIAL_RETURN", quantity: 15.5, unit: "متر", orderId: "ORD-2026-0064", reasonAr: "مرتجع لفات ربر متبقية", daysAgoDone: 3 },
    { movementId: "MOV-R22-022-RES", materialId: "MAT-RUBBER-001", materialCode: "MAT-RUBBER-001", materialNameAr: "ربر عزل صوتي ورطوبة EPDM", category: "RUBBER", movementType: "RESERVATION_ONLY", quantity: 62, unit: "متر", orderId: "ORD-2026-0051", reasonAr: "حجز ربر عزل (غير مصروف)", daysAgoDone: 3 },

    // UNIT: متر مربع (Square Meters — Decorative Films!)
    { movementId: "MOV-R22-030", materialId: "MAT-FILM-OAK", materialCode: "MAT-FILM-OAK", materialNameAr: "أفلام تشطيب — بلوط فاتح", category: "DECORATIVE_FILMS", movementType: "PRODUCTION_ISSUE", quantity: 148.0, unit: "متر مربع", orderId: "ORD-2026-0064", reasonAr: "صرف فيلم بلوط فاتح للتلبيس", daysAgoDone: 7 },
    { movementId: "MOV-R22-031", materialId: "MAT-FILM-OAK", materialCode: "MAT-FILM-OAK", materialNameAr: "أفلام تشطيب — بلوط فاتح", category: "DECORATIVE_FILMS", movementType: "MATERIAL_RETURN", quantity: 8.0, unit: "متر مربع", orderId: "ORD-2026-0064", reasonAr: "مرتجع رول فيلم بلوط فاتح", daysAgoDone: 4 },
    { movementId: "MOV-R22-032", materialId: "MAT-FILM-WHITE", materialCode: "MAT-FILM-WHITE", materialNameAr: "أفلام تشطيب — أبيض ثلجي", category: "DECORATIVE_FILMS", movementType: "PRODUCTION_ISSUE", quantity: 92.5, unit: "متر مربع", orderId: "ORD-2026-0042", reasonAr: "صرف فيلم أبيض ثلجي", daysAgoDone: 3 },
    { movementId: "MOV-R22-033-RES", materialId: "MAT-FILM-TEAK", materialCode: "MAT-FILM-TEAK", materialNameAr: "أفلام تشطيب — ساج طبيعي", category: "DECORATIVE_FILMS", movementType: "RESERVATION_ONLY", quantity: 40.0, unit: "متر مربع", orderId: "ORD-2026-0051", reasonAr: "حجز فيلم ساج طبيعي (غير مصروف)", daysAgoDone: 3 },

    // PREVIOUS PERIOD MOVEMENTS (34-46 days ago)
    { movementId: "MOV-R22-P01", materialId: "MAT-WPC-001", materialCode: "MAT-WPC-001", materialNameAr: "ألواح WPC خام 45 مم", category: "RAW_MATERIALS", movementType: "PRODUCTION_ISSUE", quantity: 48, unit: "قطعة", orderId: "ORD-2026-0028", reasonAr: "صرف الشهر السابق", daysAgoDone: 35 },
    { movementId: "MOV-R22-P02", materialId: "MAT-ARCH-001", materialCode: "MAT-ARCH-001", materialNameAr: "براويز WPC قياسية", category: "ARCHITRAVES", movementType: "PRODUCTION_ISSUE", quantity: 240, unit: "قطعة", orderId: "ORD-2026-0025", reasonAr: "صرف براويز الشهر السابق", daysAgoDone: 38 },
    { movementId: "MOV-R22-P03", materialId: "MAT-RUBBER-001", materialCode: "MAT-RUBBER-001", materialNameAr: "ربر عزل صوتي ورطوبة EPDM", category: "RUBBER", movementType: "PRODUCTION_ISSUE", quantity: 230, unit: "متر", orderId: "ORD-2026-0025", reasonAr: "صرف ربر الشهر السابق", daysAgoDone: 38 },
    { movementId: "MOV-R22-P04", materialId: "MAT-FILM-OAK", materialCode: "MAT-FILM-OAK", materialNameAr: "أفلام تشطيب — بلوط فاتح", category: "DECORATIVE_FILMS", movementType: "PRODUCTION_ISSUE", quantity: 112, unit: "متر مربع", orderId: "ORD-2026-0028", reasonAr: "صرف أفلام الشهر السابق", daysAgoDone: 35 },
  ];

  for (const m of movSpecs) {
    await prisma.analyticsMaterialMovement.upsert({
      where: { movementId: m.movementId },
      update: { quantity: m.quantity, movementType: m.movementType },
      create: {
        movementId: m.movementId,
        materialId: m.materialId,
        materialCode: m.materialCode,
        materialNameAr: m.materialNameAr,
        category: m.category,
        movementType: m.movementType,
        quantity: m.quantity,
        unit: m.unit,
        orderId: m.orderId,
        reasonAr: m.reasonAr,
        occurredAt: daysAgo(m.daysAgoDone, -1),
        source: "SEEDED",
      },
    });
  }

  // Material Consumptions & Measured Actual Waste vs Unmeasured Materials (Scenario 18!)
  interface ConsSeedSpec {
    consumptionId: string;
    materialId: string;
    materialCode: string;
    materialNameAr: string;
    category: MaterialCategoryKey;
    unit: MaterialUnitKey;
    orderId: string;
    bomStandardQuantity: number;
    bomStandardWasteRate: number;
    actualUsedQuantity: number;
    measuredWasteQuantity: number | null;
    hasMeasuredWaste: boolean;
    daysAgoDone: number;
  }

  const consSpecs: ConsSeedSpec[] = [
    // MEASURED WASTE MATERIALS (Current 30d)
    { consumptionId: "CON-R22-001", materialId: "MAT-ARCH-001", materialCode: "MAT-ARCH-001", materialNameAr: "براويز WPC قياسية", category: "ARCHITRAVES", unit: "قطعة", orderId: "ORD-2026-0064", bomStandardQuantity: 235, bomStandardWasteRate: 0.08, actualUsedQuantity: 250, measuredWasteQuantity: 28, hasMeasuredWaste: true, daysAgoDone: 5 }, // 11.2% actual vs 8.0% std (+3.2pp overrun!)
    { consumptionId: "CON-R22-002", materialId: "MAT-ARCH-001", materialCode: "MAT-ARCH-001", materialNameAr: "براويز WPC قياسية", category: "ARCHITRAVES", unit: "قطعة", orderId: "ORD-2026-0042", bomStandardQuantity: 60, bomStandardWasteRate: 0.08, actualUsedQuantity: 65, measuredWasteQuantity: 6, hasMeasuredWaste: true, daysAgoDone: 2 },
    { consumptionId: "CON-R22-003", materialId: "MAT-WPC-001", materialCode: "MAT-WPC-001", materialNameAr: "ألواح WPC خام 45 مم", category: "RAW_MATERIALS", unit: "قطعة", orderId: "ORD-2026-0064", bomStandardQuantity: 48, bomStandardWasteRate: 0.04, actualUsedQuantity: 49, measuredWasteQuantity: 2, hasMeasuredWaste: true, daysAgoDone: 6 }, // 4.1% actual vs 4.0% std
    { consumptionId: "CON-R22-004", materialId: "MAT-WPC-001", materialCode: "MAT-WPC-001", materialNameAr: "ألواح WPC خام 45 مم", category: "RAW_MATERIALS", unit: "قطعة", orderId: "ORD-2026-0042", bomStandardQuantity: 13, bomStandardWasteRate: 0.04, actualUsedQuantity: 14, measuredWasteQuantity: 0.5, hasMeasuredWaste: true, daysAgoDone: 3 },
    { consumptionId: "CON-R22-005", materialId: "MAT-RUBBER-001", materialCode: "MAT-RUBBER-001", materialNameAr: "ربر عزل صوتي ورطوبة EPDM", category: "RUBBER", unit: "متر", orderId: "ORD-2026-0064", bomStandardQuantity: 268, bomStandardWasteRate: 0.05, actualUsedQuantity: 280, measuredWasteQuantity: 18.2, hasMeasuredWaste: true, daysAgoDone: 5 }, // 6.5% actual vs 5.0% std
    { consumptionId: "CON-R22-006", materialId: "MAT-FILM-OAK", materialCode: "MAT-FILM-OAK", materialNameAr: "أفلام تشطيب — بلوط فاتح", category: "DECORATIVE_FILMS", unit: "متر مربع", orderId: "ORD-2026-0064", bomStandardQuantity: 132, bomStandardWasteRate: 0.07, actualUsedQuantity: 140, measuredWasteQuantity: 12.6, hasMeasuredWaste: true, daysAgoDone: 6 }, // 9.0% actual vs 7.0% std

    // UNMEASURED WASTE MATERIALS (hasMeasuredWaste: false, measuredWasteQuantity: null -> MUST show insufficient data!)
    { consumptionId: "CON-R22-007", materialId: "MAT-LOCK-001", materialCode: "MAT-LOCK-001", materialNameAr: "أقفال WPC قياسية داخلية", category: "LOCKS", unit: "قطعة", orderId: "ORD-2026-0064", bomStandardQuantity: 46, bomStandardWasteRate: 0.0, actualUsedQuantity: 46, measuredWasteQuantity: null, hasMeasuredWaste: false, daysAgoDone: 5 },
    { consumptionId: "CON-R22-008", materialId: "MAT-HINGE-001", materialCode: "MAT-HINGE-001", materialNameAr: "مفصلات فولاذية ثقيلة 304", category: "HINGES", unit: "قطعة", orderId: "ORD-2026-0064", bomStandardQuantity: 184, bomStandardWasteRate: 0.0, actualUsedQuantity: 184, measuredWasteQuantity: null, hasMeasuredWaste: false, daysAgoDone: 5 },
    { consumptionId: "CON-R22-009", materialId: "MAT-PKG-001", materialCode: "MAT-PKG-001", materialNameAr: "أطقم تغليف وحماية زوايا", category: "PACKAGING", unit: "قطعة", orderId: "ORD-2026-0058", bomStandardQuantity: 40, bomStandardWasteRate: 0.05, actualUsedQuantity: 42, measuredWasteQuantity: null, hasMeasuredWaste: false, daysAgoDone: 2 }, // BOM has 5%, yet NO actual waste measurement! Proves Section 28!
    { consumptionId: "CON-R22-010", materialId: "MAT-FILM-WHITE", materialCode: "MAT-FILM-WHITE", materialNameAr: "أفلام تشطيب — أبيض ثلجي", category: "DECORATIVE_FILMS", unit: "متر مربع", orderId: "ORD-2026-0042", bomStandardQuantity: 88, bomStandardWasteRate: 0.07, actualUsedQuantity: 92.5, measuredWasteQuantity: null, hasMeasuredWaste: false, daysAgoDone: 3 },

    // PREVIOUS PERIOD MEASURED WASTE (35-40d ago)
    { consumptionId: "CON-R22-P01", materialId: "MAT-ARCH-001", materialCode: "MAT-ARCH-001", materialNameAr: "براويز WPC قياسية", category: "ARCHITRAVES", unit: "قطعة", orderId: "ORD-2026-0025", bomStandardQuantity: 225, bomStandardWasteRate: 0.08, actualUsedQuantity: 240, measuredWasteQuantity: 19, hasMeasuredWaste: true, daysAgoDone: 37 }, // 7.9% actual vs 8.0% std
    { consumptionId: "CON-R22-P02", materialId: "MAT-WPC-001", materialCode: "MAT-WPC-001", materialNameAr: "ألواح WPC خام 45 مم", category: "RAW_MATERIALS", unit: "قطعة", orderId: "ORD-2026-0028", bomStandardQuantity: 46, bomStandardWasteRate: 0.04, actualUsedQuantity: 48, measuredWasteQuantity: 1.8, hasMeasuredWaste: true, daysAgoDone: 35 },
  ];

  for (const c of consSpecs) {
    await prisma.analyticsMaterialConsumption.upsert({
      where: { consumptionId: c.consumptionId },
      update: {
        actualUsedQuantity: c.actualUsedQuantity,
        measuredWasteQuantity: c.measuredWasteQuantity,
        hasMeasuredWaste: c.hasMeasuredWaste,
      },
      create: {
        consumptionId: c.consumptionId,
        materialId: c.materialId,
        materialCode: c.materialCode,
        materialNameAr: c.materialNameAr,
        category: c.category,
        unit: c.unit,
        orderId: c.orderId,
        doorId: null,
        bomStandardQuantity: c.bomStandardQuantity,
        bomStandardWasteRate: c.bomStandardWasteRate,
        actualUsedQuantity: c.actualUsedQuantity,
        measuredWasteQuantity: c.measuredWasteQuantity,
        hasMeasuredWaste: c.hasMeasuredWaste,
        recordedAt: daysAgo(c.daysAgoDone, -2),
        source: "SEEDED",
      },
    });
  }

  await prisma.analyticsAuditEvent.upsert({
    where: { eventId: "AUD-R22-INIT" },
    update: {},
    create: {
      eventId: "AUD-R22-INIT",
      action: "REFRESH_SNAPSHOT",
      actorName: "نظام سنديان التحليلي",
      actorRole: "factory_manager",
      summaryAr:
        "تهيئة مركز التقارير والتحليلات ببيانات مرجعية متسقة ومتعددة الفترات متزامنة مع الطلب المرجعي ORD-2026-0042.",
      detailsJson: Prisma.JsonNull,
      occurredAt: referenceNow,
    },
  });
}
