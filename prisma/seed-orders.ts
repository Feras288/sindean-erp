import type { PrismaClient } from "@prisma/client";
import { DEFAULT_SAVED_VIEWS } from "../src/domain/orders/constants";
import type { ManagedOrderDoorUnit } from "../src/domain/orders/types";

function makeDoors(
  prefix: number,
  count: number,
  readyCount: number,
  options?: {
    inStationCount?: number;
    heldCount?: number;
    reworkCount?: number;
    models?: Array<"FLAT" | "LINE-H" | "GLASS-S">;
    delivered?: boolean;
  }
): ManagedOrderDoorUnit[] {
  const models = options?.models ?? ["FLAT", "LINE-H", "GLASS-S"];
  const heldCount = options?.heldCount ?? 0;
  const reworkCount = options?.reworkCount ?? 0;
  const inStationCount = options?.inStationCount ?? 0;

  return Array.from({ length: count }, (_, i) => {
    const code = `DR-${String(prefix + i).padStart(6, "0")}`;
    const modelCode = models[i % models.length]!;
    let status: ManagedOrderDoorUnit["status"] = "WAITING_PRODUCTION";
    let stationAr: string | undefined;

    if (i < readyCount) {
      status = "READY";
      stationAr = "جاهز بعد الجودة";
    } else if (i < readyCount + reworkCount) {
      status = "REWORK";
      stationAr = "إعادة عمل — التلبيس";
    } else if (i < readyCount + reworkCount + heldCount) {
      status = "ON_HOLD";
      stationAr = "متوقف — محطة القص";
    } else if (i < readyCount + reworkCount + heldCount + inStationCount) {
      status = "IN_STATION";
      stationAr = i % 2 === 0 ? "الخط الآلي" : "الحلوق والبراويز";
    }

    return {
      doorCode: code,
      modelCode,
      colorNameAr:
        modelCode === "FLAT"
          ? "بلوط فاتح"
          : modelCode === "LINE-H"
            ? "ساج طبيعي"
            : "أبيض ثلجي",
      widthMm: modelCode === "LINE-H" ? 1000 : 900,
      heightMm: modelCode === "LINE-H" ? 2200 : 2100,
      status,
      stationAr,
      delivered: Boolean(options?.delivered),
    };
  });
}

export async function seedManagedOrdersData(
  prisma: PrismaClient,
  forceReset = false
): Promise<void> {
  if (forceReset) {
    await prisma.managedOrder.deleteMany({});
    await prisma.savedOrderView.deleteMany({});
  }

  // Ensure the 4 default Saved Views exist
  for (const v of DEFAULT_SAVED_VIEWS) {
    await prisma.savedOrderView.upsert({
      where: { viewCode: v.viewCode },
      update: forceReset
        ? {
            nameAr: v.nameAr,
            ownerRole: v.ownerRole,
            isDefault: true,
            viewMode: v.viewMode,
            filtersJson: v.filters as unknown as object,
            sortBy: v.sortBy,
            sortDir: v.sortDir,
          }
        : {},
      create: {
        viewCode: v.viewCode,
        nameAr: v.nameAr,
        ownerRole: v.ownerRole,
        isDefault: true,
        viewMode: v.viewMode,
        filtersJson: v.filters as unknown as object,
        sortBy: v.sortBy,
        sortDir: v.sortDir,
      },
    });
  }

  const existing = await prisma.managedOrder.count();
  if (existing > 0 && !forceReset) return;

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86_400_000);

  // Canonical ORD-2026-0042 doors: DR-000481..DR-000492 (7 READY, 4 IN_STATION, 1 REWORK DR-000492)
  const ord42Doors: ManagedOrderDoorUnit[] = [
    ...Array.from({ length: 5 }, (_, i) => ({
      doorCode: `DR-000${481 + i}`,
      modelCode: "FLAT" as const,
      colorNameAr: "بلوط فاتح",
      widthMm: 900,
      heightMm: 2100,
      status: "READY" as const,
      stationAr: "جاهز بعد الجودة",
    })),
    ...Array.from({ length: 4 }, (_, i) => ({
      doorCode: `DR-000${486 + i}`,
      modelCode: "LINE-H" as const,
      colorNameAr: "ساج طبيعي",
      widthMm: 1000,
      heightMm: 2200,
      status: i < 2 ? ("READY" as const) : ("IN_STATION" as const),
      stationAr: i < 2 ? "جاهز بعد الجودة" : i === 2 ? "الخط الآلي" : "الحلوق والبراويز",
    })),
    {
      doorCode: "DR-000490",
      modelCode: "GLASS-S",
      colorNameAr: "أبيض ثلجي",
      widthMm: 900,
      heightMm: 2100,
      status: "IN_STATION",
      stationAr: "التغليف",
    },
    {
      doorCode: "DR-000491",
      modelCode: "GLASS-S",
      colorNameAr: "أبيض ثلجي",
      widthMm: 900,
      heightMm: 2100,
      status: "IN_STATION",
      stationAr: "فحص الجودة النهائي",
    },
    {
      doorCode: "DR-000492",
      modelCode: "GLASS-S",
      colorNameAr: "أبيض ثلجي",
      widthMm: 900,
      heightMm: 2100,
      status: "REWORK",
      stationAr: "إعادة عمل — التلبيس",
    },
  ];

  const seededOrders = [
    // 1. CANONICAL REFERENCE ORDER — ORD-2026-0042 (Khaled Al-Otaibi, 12 doors, 7 READY = 58.3%, IN_PRODUCTION)
    {
      orderCode: "ORD-2026-0042",
      status: "IN_PRODUCTION",
      priority: "high",
      customerName: "مؤسسة الريان للمقاولات",
      customerMobile: "0504421100",
      customerCity: "جدة",
      projectName: "مجمع الريان السكني — حي الشاطئ",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 3,
      totalDoors: 12,
      doorsJson: ord42Doors as unknown as object,
      subtotalHalala: 2263000,
      vatHalala: 339450,
      totalHalala: 2602450, // 26,024.50 SAR
      confirmedPaymentsHalala: 1000000, // 10,000.00 SAR confirmed
      pendingPaymentsHalala: 500000, // 5,000.00 SAR pending cash/transfer (NOT deducted from confirmed unpaid!)
      paymentDueDate: daysAhead(3),
      paymentNoteAr: "دفعة 5,000 ر.س بانتظار تأكيد الاستلام المالي — لا تُخصم من المتبقي المؤكد.",
      orderCreatedAt: daysAgo(5),
      deliveryDate: daysAhead(3),
      deliveredAt: null,
      lastActivityAt: hoursAgo(2),
      lastActivityTitleAr: "إنجاز فحص الجودة للباب DR-000487 (7 من 12 باباً جاهزاً) وفتح إعادة عمل لـ DR-000492",
      lastActivityActor: "م. نورة الدوسري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: "الباب DR-000492 تحت إعادة العمل في محطة التلبيس.",
      source: "SEEDED",
    },

    // 2. CANONICAL OVERDUE + STAGNANT ORDER (Scenario 4 — BOTH badges simultaneously, still IN_PRODUCTION!)
    {
      orderCode: "ORD-2026-0047",
      status: "IN_PRODUCTION",
      priority: "urgent",
      customerName: "شركة أركان الغربية للمقاولات",
      customerMobile: "0553209876",
      customerCity: "جدة",
      projectName: "أبراج الشاطئ — المرحلة الأولى",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 4,
      totalDoors: 16,
      doorsJson: makeDoors(501, 16, 6, { inStationCount: 7, heldCount: 3 }) as unknown as object,
      subtotalHalala: 3120000,
      vatHalala: 468000,
      totalHalala: 3588000,
      confirmedPaymentsHalala: 1500000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAgo(2), // Payment due!
      paymentNoteAr: "الدفعة الثانية مستحقة السداد منذ يومين.",
      orderCreatedAt: daysAgo(14),
      deliveryDate: daysAgo(4), // OVERDUE by 4 days!
      deliveredAt: null,
      lastActivityAt: hoursAgo(76), // STAGNANT (> 48 hours)!
      lastActivityTitleAr: "توقف 3 أبواب في محطة القص بسبب نقص براويز WPC مطابقة للون",
      lastActivityActor: "م. راشد القحطاني",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: "طلب متأخر عن موعد التسليم وراكد منذ أكثر من 72 ساعة مع 3 أبواب متوقفة.",
      source: "SEEDED",
    },

    // 3. AWAITING_APPROVAL (Khaled) — Payment Due + Pending Cash
    {
      orderCode: "ORD-2026-0046",
      status: "AWAITING_APPROVAL",
      priority: "high",
      customerName: "مجموعة دار العمران العقارية",
      customerMobile: "0548811200",
      customerCity: "الرياض",
      projectName: "مبنى دار العمران التجاري — العليا",
      distributorName: "دار الأناقة للمشاريع — الرياض",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 2,
      totalDoors: 8,
      doorsJson: makeDoors(611, 8, 0) as unknown as object,
      subtotalHalala: 1480000,
      vatHalala: 222000,
      totalHalala: 1702000,
      confirmedPaymentsHalala: 0,
      pendingPaymentsHalala: 600000, // Cash with rep awaiting factory manager confirmation!
      paymentDueDate: daysAgo(1),
      paymentNoteAr: "6,000 ر.س نقداً مع المندوب بانتظار تأكيد مدير المصنع.",
      orderCreatedAt: daysAgo(3),
      deliveryDate: daysAhead(6),
      deliveredAt: null,
      lastActivityAt: hoursAgo(10),
      lastActivityTitleAr: "اكتمال المراجعة الفنية وتحويل الطلب إلى قائمة بانتظار اعتماد مدير المصنع",
      lastActivityActor: "أ. ريم الشهري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 4. AWAITING_APPROVAL (Saad Al-Qahtani — tests Sales Rep isolation!)
    {
      orderCode: "ORD-2026-0049",
      status: "AWAITING_APPROVAL",
      priority: "urgent",
      customerName: "شركة المدار للتطوير الفندقي",
      customerMobile: "0507719922",
      customerCity: "الرياض",
      projectName: "أجنحة الملقا الفندقية",
      distributorName: "دار الأناقة للمشاريع — الرياض",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      totalLines: 3,
      totalDoors: 20,
      doorsJson: makeDoors(631, 20, 0) as unknown as object,
      subtotalHalala: 3960000,
      vatHalala: 594000,
      totalHalala: 4554000,
      confirmedPaymentsHalala: 2000000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAhead(10),
      paymentNoteAr: "تحويل بنكي مؤكد بنسبة 44%.",
      orderCreatedAt: daysAgo(2),
      deliveryDate: daysAhead(8),
      deliveredAt: null,
      lastActivityAt: hoursAgo(5),
      lastActivityTitleAr: "إرسال الطلب لاعتماد مدير المصنع بعد مطابقة المقاسات الميدانية",
      lastActivityActor: "أ. ريم الشهري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 5. READY (Saad — All 6 doors ready, unpaid balance 3,000 SAR due!)
    {
      orderCode: "ORD-2026-0058",
      status: "READY",
      priority: "normal",
      customerName: "شركة بوابة الشرقية للمقاولات",
      customerMobile: "0561124455",
      customerCity: "الخبر",
      projectName: "مركز الأعمال التنفيذي — الخبر",
      distributorName: "مؤسسة الخليج للأبواب — الدمام",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      totalLines: 2,
      totalDoors: 6,
      doorsJson: makeDoors(551, 6, 6) as unknown as object,
      subtotalHalala: 1120000,
      vatHalala: 168000,
      totalHalala: 1288000,
      confirmedPaymentsHalala: 988000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAgo(1), // 3,000 SAR due now!
      paymentNoteAr: "الطلب جاهز بالكامل — متبقٍ 3,000 ر.س مستحقة قبل التسليم.",
      orderCreatedAt: daysAgo(9),
      deliveryDate: daysAhead(1),
      deliveredAt: null,
      lastActivityAt: hoursAgo(6),
      lastActivityTitleAr: "اكتمال تصنيع وفحص جودة جميع الأبواب الـ 6 — الطلب جاهز للتسليم",
      lastActivityActor: "م. راشد القحطاني",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 6. READY & OVERDUE (Khaled — ready doors but missed delivery date!)
    {
      orderCode: "ORD-2026-0044",
      status: "READY",
      priority: "high",
      customerName: "مؤسسة تلال النرجس العقارية",
      customerMobile: "0509182233",
      customerCity: "الرياض",
      projectName: "فلل النرجس 9",
      distributorName: null,
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 2,
      totalDoors: 10,
      doorsJson: makeDoors(661, 10, 10) as unknown as object,
      subtotalHalala: 1850000,
      vatHalala: 277500,
      totalHalala: 2127500,
      confirmedPaymentsHalala: 2127500,
      pendingPaymentsHalala: 0,
      paymentDueDate: null,
      paymentNoteAr: "مسدد بالكامل.",
      orderCreatedAt: daysAgo(12),
      deliveryDate: daysAgo(1), // Overdue 1 day awaiting customer site slot
      deliveredAt: null,
      lastActivityAt: hoursAgo(18),
      lastActivityTitleAr: "الأبواب الـ 10 جاهزة بالمستودع بانتظار تنسيق استلام الموقع مع العميل",
      lastActivityActor: "أ. فهد المطيري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: "تجاوز موعد التسليم بيوم واحد بانتظار تأكيد جاهزية الموقع.",
      source: "SEEDED",
    },

    // 7. APPROVED (Khaled — ready for Work Order launch)
    {
      orderCode: "ORD-2026-0059",
      status: "APPROVED",
      priority: "high",
      customerName: "شركة نجد للإنشاءات الحديثة",
      customerMobile: "0552203344",
      customerCity: "الرياض",
      projectName: "مجمع الياسمين الطبي",
      distributorName: "دار الأناقة للمشاريع — الرياض",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 1,
      totalDoors: 4,
      doorsJson: makeDoors(561, 4, 0) as unknown as object,
      subtotalHalala: 760000,
      vatHalala: 114000,
      totalHalala: 874000,
      confirmedPaymentsHalala: 437000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAhead(12),
      paymentNoteAr: "دفعة مقدمة 50% مؤكدة.",
      orderCreatedAt: daysAgo(2),
      deliveryDate: daysAhead(5),
      deliveredAt: null,
      lastActivityAt: hoursAgo(4),
      lastActivityTitleAr: "اعتماد الطلب رسمياً وتحويله إلى جدولة أوامر التشغيل",
      lastActivityActor: "م. عبدالكريم السديري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 8. IN_PRODUCTION (Saad — Pending revision R02!)
    {
      orderCode: "ORD-2026-0052",
      status: "IN_PRODUCTION",
      priority: "high",
      customerName: "مجموعة نجد للتطوير الفندقي",
      customerMobile: "0503399441",
      customerCity: "الرياض",
      projectName: "أجنحة حطين التنفيذية",
      distributorName: null,
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      totalLines: 2,
      totalDoors: 8,
      doorsJson: makeDoors(541, 8, 2, { inStationCount: 4, heldCount: 2 }) as unknown as object,
      subtotalHalala: 1620000,
      vatHalala: 243000,
      totalHalala: 1863000,
      confirmedPaymentsHalala: 900000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAhead(5),
      paymentNoteAr: null,
      orderCreatedAt: daysAgo(6),
      deliveryDate: daysAhead(4),
      deliveredAt: null,
      lastActivityAt: hoursAgo(12),
      lastActivityTitleAr: "مراجعة مواصفات R02 معلقة على 3 وحدات أبواب في الإنتاج",
      lastActivityActor: "أ. ريم الشهري",
      hasQualityIssue: false,
      hasRevisionPending: true,
      issueSummaryAr: "مراجعة مواصفات R02 قيد المعالجة للوحدات المتأثرة.",
      source: "SEEDED",
    },

    // 9. IN_PRODUCTION (Omar Al-Ghamdi — 3rd sales rep!)
    {
      orderCode: "ORD-2026-0057",
      status: "IN_PRODUCTION",
      priority: "normal",
      customerName: "دار التصميم السلماني",
      customerMobile: "0534118822",
      customerCity: "الرياض",
      projectName: "مكاتب الدرعية التراثية",
      distributorName: "دار الأناقة للمشاريع — الرياض",
      salesRepId: "rep-omar",
      salesRepName: "عمر الغامدي",
      totalLines: 2,
      totalDoors: 5,
      doorsJson: makeDoors(531, 5, 3, { inStationCount: 2 }) as unknown as object,
      subtotalHalala: 1050000,
      vatHalala: 157500,
      totalHalala: 1207500,
      confirmedPaymentsHalala: 600000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAhead(7),
      paymentNoteAr: null,
      orderCreatedAt: daysAgo(7),
      deliveryDate: daysAhead(2),
      deliveredAt: null,
      lastActivityAt: hoursAgo(3),
      lastActivityTitleAr: "اجتياز 3 أبواب لفحص الجودة والباب الرابع في التغليف",
      lastActivityActor: "م. نورة الدوسري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 10. CORRECTION_REQUIRED (Khaled — Stagnant > 48h!)
    {
      orderCode: "ORD-2026-0053",
      status: "CORRECTION_REQUIRED",
      priority: "high",
      customerName: "شركة الساحل الذهبي للتطوير",
      customerMobile: "0559901122",
      customerCity: "جدة",
      projectName: "شقق أبحر الجنوبية",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 3,
      totalDoors: 9,
      doorsJson: makeDoors(681, 9, 0) as unknown as object,
      subtotalHalala: 1690000,
      vatHalala: 253500,
      totalHalala: 1943500,
      confirmedPaymentsHalala: 0,
      pendingPaymentsHalala: 0,
      paymentDueDate: null,
      paymentNoteAr: null,
      orderCreatedAt: daysAgo(5),
      deliveryDate: daysAhead(9),
      deliveredAt: null,
      lastActivityAt: hoursAgo(54), // Stagnant 54h!
      lastActivityTitleAr: "إعادة الطلب للتصحيح بسبب تعارض مقاس الفتحة 1300 مم مع باب ضلفة واحدة",
      lastActivityActor: "أ. ريم الشهري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: "مطلوب تصحيح مقاس البند LN-02 وإعادة الإرسال.",
      source: "SEEDED",
    },

    // 11. IN_REVIEW (Omar)
    {
      orderCode: "ORD-2026-0060",
      status: "IN_REVIEW",
      priority: "normal",
      customerName: "مؤسسة الأفق للمقاولات العامة",
      customerMobile: "0542287711",
      customerCity: "الدمام",
      projectName: "عمارة الشاطئ الإدارية — الدمام",
      distributorName: "مؤسسة الخليج للأبواب — الدمام",
      salesRepId: "rep-omar",
      salesRepName: "عمر الغامدي",
      totalLines: 2,
      totalDoors: 14,
      doorsJson: makeDoors(701, 14, 0) as unknown as object,
      subtotalHalala: 2540000,
      vatHalala: 381000,
      totalHalala: 2921000,
      confirmedPaymentsHalala: 0,
      pendingPaymentsHalala: 1000000,
      paymentDueDate: daysAhead(14),
      paymentNoteAr: "تحويل بنكي مرفق بقيمة 10,000 ر.س قيد التحقق.",
      orderCreatedAt: daysAgo(1),
      deliveryDate: daysAhead(11),
      deliveredAt: null,
      lastActivityAt: hoursAgo(7),
      lastActivityTitleAr: "بدء مراجعة المواصفات ومطابقة صور القياس الميداني",
      lastActivityActor: "أ. ريم الشهري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 12. SUBMITTED (Khaled — Today!)
    {
      orderCode: "ORD-2026-0063",
      status: "SUBMITTED",
      priority: "normal",
      customerName: "مجمع الواحة السكني — المرحلة الثانية",
      customerMobile: "0506633120",
      customerCity: "جدة",
      projectName: "وحدات الواحة الجديدة",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 2,
      totalDoors: 10,
      doorsJson: makeDoors(721, 10, 0) as unknown as object,
      subtotalHalala: 1840000,
      vatHalala: 276000,
      totalHalala: 2116000,
      confirmedPaymentsHalala: 0,
      pendingPaymentsHalala: 400000,
      paymentDueDate: null,
      paymentNoteAr: "دفعة شبكة نقاط بيع 4,000 ر.س بانتظار التسوية.",
      orderCreatedAt: hoursAgo(3),
      deliveryDate: daysAhead(10),
      deliveredAt: null,
      lastActivityAt: hoursAgo(3),
      lastActivityTitleAr: "استلام الطلب المرسل من الموزع بانتظار المراجعة",
      lastActivityActor: "خالد العتيبي",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 13. SUBMITTED WITHOUT DELIVERY DATE (Saad — Tests Calendar "طلبات دون موعد تسليم محدد"!)
    {
      orderCode: "ORD-2026-0066",
      status: "SUBMITTED",
      priority: "normal",
      customerName: "شركة إعمار الصحراء للمشاريع",
      customerMobile: "0558129044",
      customerCity: "الرياض",
      projectName: "مجمع إعمار السكني — شمال الرياض",
      distributorName: null,
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      totalLines: 3,
      totalDoors: 18,
      doorsJson: makeDoors(741, 18, 0) as unknown as object,
      subtotalHalala: 3420000,
      vatHalala: 513000,
      totalHalala: 3933000,
      confirmedPaymentsHalala: 0,
      pendingPaymentsHalala: 0,
      paymentDueDate: null,
      paymentNoteAr: null,
      orderCreatedAt: hoursAgo(5),
      deliveryDate: null, // Intentionally NULL!
      deliveredAt: null,
      lastActivityAt: hoursAgo(5),
      lastActivityTitleAr: "إرسال الطلب للمراجعة — موعد التسليم لم يُحدد بعد",
      lastActivityActor: "سعد القحطاني",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 14. DRAFT WITHOUT DELIVERY DATE (Khaled — Tests DRAFT column & no delivery date!)
    {
      orderCode: "ORD-2026-0065",
      status: "DRAFT",
      priority: "low",
      customerName: "فيلا المهندس فهد السديري",
      customerMobile: "0501928374",
      customerCity: "الرياض",
      projectName: "فيلا سكنية — حي النخيل",
      distributorName: null,
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 2,
      totalDoors: 7,
      doorsJson: makeDoors(761, 7, 0) as unknown as object,
      subtotalHalala: 1310000,
      vatHalala: 196500,
      totalHalala: 1506500,
      confirmedPaymentsHalala: 0,
      pendingPaymentsHalala: 0,
      paymentDueDate: null,
      paymentNoteAr: null,
      orderCreatedAt: hoursAgo(14),
      deliveryDate: null, // Intentionally NULL!
      deliveredAt: null,
      lastActivityAt: hoursAgo(14),
      lastActivityTitleAr: "حفظ مسودة طلب جديدة بانتظار استكمال قياسات الدور العلوي",
      lastActivityActor: "خالد العتيبي",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 15. DELIVERED HISTORICAL (Khaled — past delivery date MUST NOT show Overdue badge!)
    {
      orderCode: "ORD-2026-0035",
      status: "DELIVERED",
      priority: "normal",
      customerName: "شركة المدار للتعمير",
      customerMobile: "0504498877",
      customerCity: "الرياض",
      projectName: "عمارة الملقا الإدارية",
      distributorName: "دار الأناقة للمشاريع — الرياض",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 2,
      totalDoors: 6,
      doorsJson: makeDoors(461, 6, 6, { delivered: true }) as unknown as object,
      subtotalHalala: 1140000,
      vatHalala: 171000,
      totalHalala: 1311000,
      confirmedPaymentsHalala: 1311000,
      pendingPaymentsHalala: 0,
      paymentDueDate: null,
      paymentNoteAr: "تم التحصيل والتسليم بالكامل.",
      orderCreatedAt: daysAgo(19),
      deliveryDate: daysAgo(6), // In the past, BUT already DELIVERED!
      deliveredAt: daysAgo(6),
      lastActivityAt: daysAgo(6),
      lastActivityTitleAr: "توقيع سند التسليم النهائي للعميل وإغلاق الطلب",
      lastActivityActor: "م. فيصل الحارثي",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 16. DELIVERED WITH PAYMENT DUE (Omar — delivered on credit terms, balance due!)
    {
      orderCode: "ORD-2026-0038",
      status: "DELIVERED",
      priority: "normal",
      customerName: "مجموعة الرؤية للمقاولات",
      customerMobile: "0567741122",
      customerCity: "الدمام",
      projectName: "فندق الكورنيش — الدمام",
      distributorName: "مؤسسة الخليج للأبواب — الدمام",
      salesRepId: "rep-omar",
      salesRepName: "عمر الغامدي",
      totalLines: 3,
      totalDoors: 15,
      doorsJson: makeDoors(781, 15, 15, { delivered: true }) as unknown as object,
      subtotalHalala: 2950000,
      vatHalala: 442500,
      totalHalala: 3392500,
      confirmedPaymentsHalala: 2500000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAgo(3), // Credit balance due 3 days ago!
      paymentNoteAr: "رصيد آجل متبقٍ مستحق السداد (8,925 ر.س).",
      orderCreatedAt: daysAgo(24),
      deliveryDate: daysAgo(8),
      deliveredAt: daysAgo(7), // Delivered 1 day after schedule (historical late delivery info, NOT active overdue!)
      lastActivityAt: daysAgo(7),
      lastActivityTitleAr: "تسليم جميع الوحدات الـ 15 وتفعيل فاتورة الرصيد الآجل",
      lastActivityActor: "أ. فهد المطيري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 17. REJECTED (Saad)
    {
      orderCode: "ORD-2026-0041",
      status: "REJECTED",
      priority: "low",
      customerName: "مؤسسة الصرح السريع",
      customerMobile: "0541122334",
      customerCity: "الرياض",
      projectName: "معرض تجاري — مخرج 10",
      distributorName: null,
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      totalLines: 1,
      totalDoors: 3,
      doorsJson: makeDoors(811, 3, 0) as unknown as object,
      subtotalHalala: 620000,
      vatHalala: 93000,
      totalHalala: 713000,
      confirmedPaymentsHalala: 0,
      pendingPaymentsHalala: 0,
      paymentDueDate: null,
      paymentNoteAr: null,
      orderCreatedAt: daysAgo(11),
      deliveryDate: daysAgo(2), // Rejected orders are NOT flagged as active overdue!
      deliveredAt: null,
      lastActivityAt: daysAgo(9),
      lastActivityTitleAr: "رفض الطلب لطلب ارتفاع 2950 مم خارج نطاق خطوط البثق القياسية",
      lastActivityActor: "م. عبدالكريم السديري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 18. CANCELLED (Omar)
    {
      orderCode: "ORD-2026-0043",
      status: "CANCELLED",
      priority: "low",
      customerName: "شركة اليمامة للاستثمار",
      customerMobile: "0508877665",
      customerCity: "الخبر",
      projectName: "مبنى إداري مؤجل",
      distributorName: "مؤسسة الخليج للأبواب — الدمام",
      salesRepId: "rep-omar",
      salesRepName: "عمر الغامدي",
      totalLines: 2,
      totalDoors: 10,
      doorsJson: makeDoors(821, 10, 0) as unknown as object,
      subtotalHalala: 1920000,
      vatHalala: 288000,
      totalHalala: 2208000,
      confirmedPaymentsHalala: 0,
      pendingPaymentsHalala: 0,
      paymentDueDate: null,
      paymentNoteAr: null,
      orderCreatedAt: daysAgo(15),
      deliveryDate: daysAgo(1), // Cancelled orders are NOT flagged as active overdue!
      deliveredAt: null,
      lastActivityAt: daysAgo(12),
      lastActivityTitleAr: "إلغاء الطلب بناءً على طلب العميل قبل إطلاق الإنتاج",
      lastActivityActor: "م. عبدالكريم السديري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 19. APPROVED — Same delivery day as ORD-2026-0042 to test Calendar multi-order day cell!
    {
      orderCode: "ORD-2026-0061",
      status: "APPROVED",
      priority: "normal",
      customerName: "شركة رواسي جدة للمشاريع",
      customerMobile: "0554411889",
      customerCity: "جدة",
      projectName: "فلل الحمراء الحديثة",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepId: "rep-khaled",
      salesRepName: "خالد العتيبي",
      totalLines: 2,
      totalDoors: 8,
      doorsJson: makeDoors(841, 8, 0) as unknown as object,
      subtotalHalala: 1520000,
      vatHalala: 228000,
      totalHalala: 1748000,
      confirmedPaymentsHalala: 874000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAhead(15),
      paymentNoteAr: "دفعة مقدمة 50% مؤكدة.",
      orderCreatedAt: daysAgo(2),
      deliveryDate: daysAhead(3), // Same day as ORD-2026-0042!
      deliveredAt: null,
      lastActivityAt: hoursAgo(9),
      lastActivityTitleAr: "اعتماد الطلب وتجهيزه لإنشاء أمر التشغيل",
      lastActivityActor: "م. عبدالكريم السديري",
      hasQualityIssue: false,
      hasRevisionPending: false,
      issueSummaryAr: null,
      source: "SEEDED",
    },

    // 20. IN_PRODUCTION with Quality Issue — Same delivery day (+3 days) for Calendar "+X طلبات" test!
    {
      orderCode: "ORD-2026-0055",
      status: "IN_PRODUCTION",
      priority: "high",
      customerName: "شركة الواحة للمقاولات",
      customerMobile: "0502233445",
      customerCity: "الرياض",
      projectName: "فلل الياسمين 4",
      distributorName: "دار الأناقة للمشاريع — الرياض",
      salesRepId: "rep-saad",
      salesRepName: "سعد القحطاني",
      totalLines: 2,
      totalDoors: 11,
      doorsJson: makeDoors(861, 11, 8, { inStationCount: 2, reworkCount: 1 }) as unknown as object,
      subtotalHalala: 2140000,
      vatHalala: 321000,
      totalHalala: 2461000,
      confirmedPaymentsHalala: 1200000,
      pendingPaymentsHalala: 0,
      paymentDueDate: daysAhead(3),
      paymentNoteAr: null,
      orderCreatedAt: daysAgo(8),
      deliveryDate: daysAhead(3), // 3rd order on same day!
      deliveredAt: null,
      lastActivityAt: hoursAgo(4),
      lastActivityTitleAr: "رصد ملاحظة جودة في تشطيب برواز أحد الأبواب وتحويله للمعالجة",
      lastActivityActor: "م. نورة الدوسري",
      hasQualityIssue: true,
      hasRevisionPending: false,
      issueSummaryAr: "ملاحظة فحص جودة مفتوحة للباب DR-000869.",
      source: "SEEDED",
    },
  ];

  for (const row of seededOrders) {
    await prisma.managedOrder.upsert({
      where: { orderCode: row.orderCode },
      update: forceReset ? row : {},
      create: row,
    });
  }
}
