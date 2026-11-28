import {
  CommercialOrderStatus,
  DoorUnitStatus,
  FactoryStation,
  type PrismaClient,
} from "@prisma/client";

export async function seedExecutiveDashboardData(prisma: PrismaClient) {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000);
  const hoursAhead = (h: number) => new Date(now.getTime() + h * 3600 * 1000);
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400 * 1000);
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86400 * 1000);

  // ---------------------------------------------------------------------------
  // 1. Canonical Reference Order: ORD-2026-0042 (12 doors in 3 lines: DR-000481..DR-000492)
  // ---------------------------------------------------------------------------
  const existingRefOrder = await prisma.commercialOrder.findUnique({
    where: { orderCode: "ORD-2026-0042" },
  });

  if (!existingRefOrder) {
    // 5*1450 + 4*1650 + 3*1850 = 7250 + 6600 + 5550 = 19,400 SAR subtotal; 15% VAT = 2,910; Total = 22,310 SAR
    const ord42 = await prisma.commercialOrder.create({
      data: {
        orderCode: "ORD-2026-0042",
        customerName: "مؤسسة الريان للمقاولات",
        distributorName: "معرض الأبواب الحديثة — جدة",
        salesRepName: "خالد العتيبي",
        city: "جدة",
        status: CommercialOrderStatus.IN_PRODUCTION,
        priority: "high",
        totalDoors: 12,
        subtotalHalala: 1940000,
        vatHalala: 291000,
        grandTotalHalala: 2231000,
        specsComplete: true,
        submittedAt: daysAgo(4),
        approvedAt: daysAgo(3),
        approvedBy: "م. عبدالكريم السديري",
        plannedDeliveryDate: daysAhead(2),
        createdAt: daysAgo(4),
        lines: {
          create: [
            {
              modelCode: "FLAT",
              modelNameAr: "سادة — FLAT",
              colorNameAr: "بلوط فاتح",
              colorCode: "light_oak",
              widthMm: 900,
              heightMm: 2100,
              thicknessMm: 45,
              accessoriesAr: "قفل مغناطيسي أسود + 3 مفصلات مخفية",
              quantity: 5,
              unitPriceHalala: 145000,
            },
            {
              modelCode: "LINE-H",
              modelNameAr: "خطوط أفقية — LINE-H",
              colorNameAr: "جوز داكن",
              colorCode: "dark_walnut",
              widthMm: 900,
              heightMm: 2100,
              thicknessMm: 45,
              accessoriesAr: "قفل مغناطيسي برونز + ربل EPDM صوتي",
              quantity: 4,
              unitPriceHalala: 165000,
            },
            {
              modelCode: "GLASS-S",
              modelNameAr: "زجاج مصنفر — GLASS-S",
              colorNameAr: "رمادي فحمي",
              colorCode: "charcoal_gray",
              widthMm: 900,
              heightMm: 2100,
              thicknessMm: 45,
              accessoriesAr: "زجاج مقسى مصنفر 8 مم + قفل إيطالي",
              quantity: 3,
              unitPriceHalala: 185000,
            },
          ],
        },
      },
      include: { lines: true },
    });

    const [lineFlat, lineH, lineGlass] = ord42.lines;

    // 12 individual DoorUnits DR-000481..DR-000492 (sum === 12, zero double-counting)
    const ord42Units: Array<{
      code: string;
      lineId: string;
      station: FactoryStation;
      status: DoorUnitStatus;
      dueAt: Date;
      lastAt: Date;
      holdReason?: string;
      holdSince?: Date;
      reworkCount?: number;
    }> = [
      { code: "DR-000481", lineId: lineFlat!.id, station: FactoryStation.QUALITY_CHECK, status: DoorUnitStatus.READY, dueAt: daysAhead(2), lastAt: hoursAgo(4) },
      { code: "DR-000482", lineId: lineFlat!.id, station: FactoryStation.QUALITY_CHECK, status: DoorUnitStatus.READY, dueAt: daysAhead(2), lastAt: hoursAgo(3) },
      { code: "DR-000483", lineId: lineFlat!.id, station: FactoryStation.PACKAGING, status: DoorUnitStatus.IN_STATION, dueAt: daysAhead(1), lastAt: hoursAgo(2) },
      { code: "DR-000484", lineId: lineFlat!.id, station: FactoryStation.FRAMES, status: DoorUnitStatus.IN_STATION, dueAt: daysAhead(1), lastAt: hoursAgo(5) },
      { code: "DR-000485", lineId: lineFlat!.id, station: FactoryStation.FRAMES, status: DoorUnitStatus.QUEUED_NEXT, dueAt: hoursAhead(14), lastAt: hoursAgo(11) },
      { code: "DR-000486", lineId: lineH!.id, station: FactoryStation.AUTO_LINE, status: DoorUnitStatus.IN_STATION, dueAt: hoursAhead(10), lastAt: hoursAgo(2) },
      { code: "DR-000487", lineId: lineH!.id, station: FactoryStation.CUTTING, status: DoorUnitStatus.QUEUED_NEXT, dueAt: hoursAgo(6), lastAt: hoursAgo(22) }, // Delayed + Stagnant
      {
        code: "DR-000488",
        lineId: lineH!.id,
        station: FactoryStation.CUTTING,
        status: DoorUnitStatus.ON_HOLD,
        dueAt: hoursAgo(12),
        lastAt: hoursAgo(26),
        holdReason: "تباين سماكة الجدار المبلغ عنها (185 مم) مع حلق البروفايل القياسي — يتطلب اعتماد ملحق حلق",
        holdSince: hoursAgo(14),
      },
      {
        code: "DR-000489",
        lineId: lineH!.id,
        station: FactoryStation.CLADDING,
        status: DoorUnitStatus.REWORK,
        dueAt: hoursAgo(4),
        lastAt: hoursAgo(6),
        reworkCount: 1,
      },
      { code: "DR-000490", lineId: lineGlass!.id, station: FactoryStation.CUTTING, status: DoorUnitStatus.IN_STATION, dueAt: hoursAhead(18), lastAt: hoursAgo(3) },
      { code: "DR-000491", lineId: lineGlass!.id, station: FactoryStation.CUTTING, status: DoorUnitStatus.QUEUED_NEXT, dueAt: hoursAhead(12), lastAt: hoursAgo(20) }, // Stagnant
      { code: "DR-000492", lineId: lineGlass!.id, station: FactoryStation.CLADDING, status: DoorUnitStatus.IN_STATION, dueAt: daysAhead(1), lastAt: hoursAgo(2) },
    ];

    for (const u of ord42Units) {
      await prisma.doorUnit.create({
        data: {
          doorCode: u.code,
          orderId: ord42.id,
          lineId: u.lineId,
          currentStation: u.station,
          status: u.status,
          plannedDueAt: u.dueAt,
          lastActivityAt: u.lastAt,
          holdReason: u.holdReason ?? null,
          holdSince: u.holdSince ?? null,
          reworkCount: u.reworkCount ?? 0,
        },
      });
    }

    // Quality rework record linked to DR-000489
    const dr489 = await prisma.doorUnit.findUnique({ where: { doorCode: "DR-000489" } });
    if (dr489) {
      await prisma.qualityRecord.create({
        data: {
          recordCode: "QC-2026-0191",
          doorUnitId: dr489.id,
          orderCode: "ORD-2026-0042",
          station: FactoryStation.CLADDING,
          decision: "REWORK",
          defectSummaryAr: "فقاعة هواء دقيقة بحافة فيلم الجوز الداكن (dark_walnut) — أُعيد للتلبيس",
          inspectorName: "م. نورة الدوسري",
          createdAt: hoursAgo(6),
        },
      });
    }

    // Payment collection pending confirmation from Khalid Al-Otaibi
    await prisma.paymentCollection.create({
      data: {
        collectionRef: "PAY-2026-0318",
        orderId: ord42.id,
        salesRepName: "خالد العتيبي",
        customerName: "مؤسسة الريان للمقاولات",
        amountHalala: 1115500, // 11,155.00 SAR (50% advance incl. 15% VAT)
        vatIncludedHalala: 145500,
        paymentMethod: "تحويل بنكي — مصرف الراجحي",
        status: "PENDING_CONFIRMATION",
        recordedAt: hoursAgo(9),
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Additional In-Production Order: ORD-2026-0044 (10 doors — adds load to Cutting bottleneck)
  // ---------------------------------------------------------------------------
  const existingOrd44 = await prisma.commercialOrder.findUnique({
    where: { orderCode: "ORD-2026-0044" },
  });
  if (!existingOrd44) {
    const ord44 = await prisma.commercialOrder.create({
      data: {
        orderCode: "ORD-2026-0044",
        customerName: "شركة نجد للضيافة والتطوير",
        distributorName: "موزع المنطقة الوسطى — الرياض",
        salesRepName: "خالد العتيبي",
        city: "الرياض",
        status: CommercialOrderStatus.IN_PRODUCTION,
        priority: "urgent",
        totalDoors: 10,
        subtotalHalala: 1720000,
        vatHalala: 258000,
        grandTotalHalala: 1978000,
        specsComplete: true,
        submittedAt: daysAgo(2),
        approvedAt: daysAgo(2),
        approvedBy: "م. عبدالكريم السديري",
        plannedDeliveryDate: daysAhead(1),
        createdAt: daysAgo(2),
        lines: {
          create: [
            {
              modelCode: "LINE-H",
              modelNameAr: "خطوط أفقية — LINE-H",
              colorNameAr: "ساج طبيعي",
              colorCode: "natural_teak",
              widthMm: 950,
              heightMm: 2200,
              thicknessMm: 45,
              accessoriesAr: "قفل بطاقة فندقي RFID + ربل صوتي",
              quantity: 10,
              unitPriceHalala: 172000,
            },
          ],
        },
      },
      include: { lines: true },
    });

    const line44 = ord44.lines[0]!;
    const ord44Units: Array<{
      code: string;
      station: FactoryStation;
      status: DoorUnitStatus;
      dueAt: Date;
      lastAt: Date;
      holdReason?: string;
      holdSince?: Date;
      reworkCount?: number;
    }> = [
      { code: "DR-000493", station: FactoryStation.QUALITY_CHECK, status: DoorUnitStatus.READY, dueAt: daysAhead(1), lastAt: hoursAgo(2) },
      { code: "DR-000494", station: FactoryStation.QUALITY_CHECK, status: DoorUnitStatus.READY, dueAt: daysAhead(1), lastAt: hoursAgo(2) },
      { code: "DR-000495", station: FactoryStation.PACKAGING, status: DoorUnitStatus.QUEUED_NEXT, dueAt: daysAhead(1), lastAt: hoursAgo(5) },
      { code: "DR-000496", station: FactoryStation.AUTO_LINE, status: DoorUnitStatus.IN_STATION, dueAt: hoursAhead(8), lastAt: hoursAgo(3) },
      { code: "DR-000497", station: FactoryStation.AUTO_LINE, status: DoorUnitStatus.QUEUED_NEXT, dueAt: hoursAhead(6), lastAt: hoursAgo(9) },
      { code: "DR-000498", station: FactoryStation.CUTTING, status: DoorUnitStatus.IN_STATION, dueAt: hoursAhead(10), lastAt: hoursAgo(2) },
      { code: "DR-000499", station: FactoryStation.CUTTING, status: DoorUnitStatus.QUEUED_NEXT, dueAt: hoursAgo(10), lastAt: hoursAgo(24) }, // Delayed + Stagnant
      { code: "DR-000500", station: FactoryStation.CUTTING, status: DoorUnitStatus.QUEUED_NEXT, dueAt: hoursAgo(5), lastAt: hoursAgo(19) }, // Delayed + Stagnant
      {
        code: "DR-000501",
        station: FactoryStation.AUTO_LINE,
        status: DoorUnitStatus.ON_HOLD,
        dueAt: hoursAgo(8),
        lastAt: hoursAgo(21),
        holdReason: "تأخر مطابقة قالب القفل الفندقي RFID مع برمجة CNC",
        holdSince: hoursAgo(11),
      },
      {
        code: "DR-000502",
        station: FactoryStation.FRAMES,
        status: DoorUnitStatus.REWORK,
        dueAt: hoursAhead(4),
        lastAt: hoursAgo(7),
        reworkCount: 1,
      },
    ];

    for (const u of ord44Units) {
      await prisma.doorUnit.create({
        data: {
          doorCode: u.code,
          orderId: ord44.id,
          lineId: line44.id,
          currentStation: u.station,
          status: u.status,
          plannedDueAt: u.dueAt,
          lastActivityAt: u.lastAt,
          holdReason: u.holdReason ?? null,
          holdSince: u.holdSince ?? null,
          reworkCount: u.reworkCount ?? 0,
        },
      });
    }

    const dr502 = await prisma.doorUnit.findUnique({ where: { doorCode: "DR-000502" } });
    if (dr502) {
      await prisma.qualityRecord.create({
        data: {
          recordCode: "QC-2026-0194",
          doorUnitId: dr502.id,
          orderCode: "ORD-2026-0044",
          station: FactoryStation.FRAMES,
          decision: "REWORK",
          defectSummaryAr: "انحراف زاوية شطف البرواز بمقدار 0.8 مم — إعادة قص وتجميع",
          inspectorName: "م. نورة الدوسري",
          createdAt: hoursAgo(7),
        },
      });
    }

    await prisma.paymentCollection.create({
      data: {
        collectionRef: "PAY-2026-0321",
        orderId: ord44.id,
        salesRepName: "سعد القحطاني",
        customerName: "شركة نجد للضيافة والتطوير",
        amountHalala: 1978000, // 19,780.00 SAR
        vatIncludedHalala: 258000,
        paymentMethod: "شيك مصدّق — البنك الأهلي السعودي",
        status: "PENDING_CONFIRMATION",
        recordedAt: hoursAgo(5),
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Orders Awaiting Approval & Pending Reviews (Today + Yesterday for KPI comparison)
  // ---------------------------------------------------------------------------
  const decisionOrders = [
    {
      orderCode: "ORD-2026-0046",
      customerName: "مجموعة دار العمران العقارية",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "خالد العتيبي",
      city: "الرياض",
      status: CommercialOrderStatus.AWAITING_APPROVAL,
      priority: "urgent",
      totalDoors: 24,
      subtotalHalala: 3648000,
      vatHalala: 547200,
      grandTotalHalala: 4195200,
      specsComplete: true,
      missingRequirements: null,
      reviewNotes: "اكتملت مراجعة المقاسات والألوان وجاهز لاعتماد مدير المصنع.",
      submittedAt: hoursAgo(3),
      createdAt: hoursAgo(3),
      plannedDeliveryDate: daysAhead(9),
      line: {
        modelCode: "FLAT",
        modelNameAr: "سادة — FLAT",
        colorNameAr: "أبيض ثلجي",
        colorCode: "snow_white",
        widthMm: 900,
        heightMm: 2100,
        accessoriesAr: "حلق WPC كامل + قفل مغناطيسي أسود",
        quantity: 24,
        unitPriceHalala: 152000,
      },
    },
    {
      orderCode: "ORD-2026-0047",
      customerName: "شركة بوابة الشرقية للمقاولات",
      distributorName: null,
      salesRepName: "سعد القحطاني",
      city: "الخبر",
      status: CommercialOrderStatus.AWAITING_APPROVAL,
      priority: "high",
      totalDoors: 18,
      subtotalHalala: 2970000,
      vatHalala: 445500,
      grandTotalHalala: 3415500,
      specsComplete: false, // Intentionally tests precondition blocking unverified approval!
      missingRequirements: "ينقص تأكيد اتجاه فتح الأبواب (يمين/يسار) لبند دورات المياه ومقاس سماكة الجدار النهائية.",
      reviewNotes: "بانتظار استكمال شرط المقاسات قبل السماح بالاعتماد النهائي.",
      submittedAt: hoursAgo(2),
      createdAt: hoursAgo(2),
      plannedDeliveryDate: daysAhead(12),
      line: {
        modelCode: "GLASS-S",
        modelNameAr: "زجاج مصنفر — GLASS-S",
        colorNameAr: "رمادي فحمي",
        colorCode: "charcoal_gray",
        widthMm: 850,
        heightMm: 2100,
        accessoriesAr: "ستانلس ستيل 316 مقاوم للرطوبة الساحلية",
        quantity: 18,
        unitPriceHalala: 165000,
      },
    },
    {
      orderCode: "ORD-2026-0048",
      customerName: "فيلا الشيخ فهد المحيسن",
      distributorName: null,
      salesRepName: "خالد العتيبي",
      city: "الرياض",
      status: CommercialOrderStatus.IN_REVIEW,
      priority: "normal",
      totalDoors: 9,
      subtotalHalala: 1665000,
      vatHalala: 249750,
      grandTotalHalala: 1914750,
      specsComplete: false,
      missingRequirements: "الارتفاع المطلوب 2420 مم يتطلب تأكيد خيار الإطار العلوي الممتد.",
      reviewNotes: "تحت مراجعة منسق الطلبات للتأكد من توافق الحلق والبرواز.",
      submittedAt: hoursAgo(1),
      createdAt: hoursAgo(1),
      plannedDeliveryDate: daysAhead(8),
      line: {
        modelCode: "LINE-H",
        modelNameAr: "خطوط أفقية — LINE-H",
        colorNameAr: "جوز داكن",
        colorCode: "dark_walnut",
        widthMm: 1000,
        heightMm: 2400,
        accessoriesAr: "مقبض ذهبي شامبين + مفصلات 3D",
        quantity: 9,
        unitPriceHalala: 185000,
      },
    },
    {
      orderCode: "ORD-2026-0045",
      customerName: "مجمع الواحة السكني",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "خالد العتيبي",
      city: "جدة",
      status: CommercialOrderStatus.APPROVED,
      priority: "normal",
      totalDoors: 16,
      subtotalHalala: 2320000,
      vatHalala: 348000,
      grandTotalHalala: 2668000,
      specsComplete: true,
      missingRequirements: null,
      reviewNotes: "معتمد وجاهز لجدولة الإنتاج.",
      submittedAt: daysAgo(1),
      createdAt: daysAgo(1),
      approvedAt: hoursAgo(16),
      approvedBy: "م. عبدالكريم السديري",
      plannedDeliveryDate: daysAhead(10),
      line: {
        modelCode: "FLAT",
        modelNameAr: "سادة — FLAT",
        colorNameAr: "بلوط فاتح",
        colorCode: "light_oak",
        widthMm: 900,
        heightMm: 2100,
        accessoriesAr: "قفل مغناطيسي إيطالي",
        quantity: 16,
        unitPriceHalala: 145000,
      },
    },
  ];

  for (const item of decisionOrders) {
    const exists = await prisma.commercialOrder.findUnique({
      where: { orderCode: item.orderCode },
    });
    if (exists) continue;

    const created = await prisma.commercialOrder.create({
      data: {
        orderCode: item.orderCode,
        customerName: item.customerName,
        distributorName: item.distributorName,
        salesRepName: item.salesRepName,
        city: item.city,
        status: item.status,
        priority: item.priority,
        totalDoors: item.totalDoors,
        subtotalHalala: item.subtotalHalala,
        vatHalala: item.vatHalala,
        grandTotalHalala: item.grandTotalHalala,
        specsComplete: item.specsComplete,
        missingRequirements: item.missingRequirements,
        reviewNotes: item.reviewNotes,
        submittedAt: item.submittedAt,
        approvedAt: item.approvedAt ?? null,
        approvedBy: item.approvedBy ?? null,
        plannedDeliveryDate: item.plannedDeliveryDate,
        createdAt: item.createdAt,
        lines: { create: [item.line] },
      },
    });

    if (item.orderCode === "ORD-2026-0046") {
      await prisma.paymentCollection.create({
        data: {
          collectionRef: "PAY-2026-0325",
          orderId: created.id,
          salesRepName: "خالد العتيبي",
          customerName: item.customerName,
          amountHalala: 1450000, // 14,500.00 SAR
          vatIncludedHalala: 189130,
          paymentMethod: "تحويل بنكي — بنك الرياض",
          status: "PENDING_CONFIRMATION",
          recordedAt: hoursAgo(2),
        },
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. WPC Inventory Materials (Reorder Alerts)
  // ---------------------------------------------------------------------------
  const materials = [
    {
      materialCode: "MAT-WPC-45",
      nameAr: "ألواح WPC خام عالية الكثافة (45 مم)",
      nameEn: "High-Density Raw WPC Panels (45mm)",
      category: "خامات أساسية",
      currentStock: 42,
      reorderPoint: 80,
      unitAr: "لوح",
      unitEn: "sheets",
    },
    {
      materialCode: "MAT-FLM-DW",
      nameAr: "فيلم تشطيب PVC جوز داكن (dark_walnut)",
      nameEn: "PVC Surface Film — Dark Walnut",
      category: "أفلام التشطيب",
      currentStock: 145,
      reorderPoint: 250,
      unitAr: "متر طولي",
      unitEn: "linear m",
    },
    {
      materialCode: "MAT-FRM-140",
      nameAr: "بروفايل حلق WPC قياسي (عرض 140 مم)",
      nameEn: "Standard WPC Jamb Profile (140mm)",
      category: "الحلوق والبراويز",
      currentStock: 68,
      reorderPoint: 90,
      unitAr: "قطعة",
      unitEn: "pcs",
    },
    {
      materialCode: "MAT-LCK-MAG",
      nameAr: "أقفال مغناطيسية إيطالية صامتة (أسود مطفي)",
      nameEn: "Italian Silent Magnetic Locks (Matte Black)",
      category: "الملحقات والإكسسوارات",
      currentStock: 26,
      reorderPoint: 60,
      unitAr: "طقم",
      unitEn: "sets",
    },
    {
      materialCode: "MAT-PKG-CRN",
      nameAr: "زوايا حماية تغليف صناعي + نايلون حراري",
      nameEn: "Industrial Corner Protectors & Shrink Film",
      category: "مواد التغليف",
      currentStock: 340,
      reorderPoint: 200,
      unitAr: "وحدة",
      unitEn: "units",
    },
  ];

  for (const mat of materials) {
    await prisma.inventoryMaterial.upsert({
      where: { materialCode: mat.materialCode },
      update: {},
      create: mat,
    });
  }

  // ---------------------------------------------------------------------------
  // 5. Chronological Factory Activity Timeline (Consistent with above DB records)
  // ---------------------------------------------------------------------------
  const existingActivities = await prisma.factoryActivityLog.count();
  if (existingActivities === 0) {
    await prisma.factoryActivityLog.createMany({
      data: [
        {
          eventType: "PAYMENT_RECORDED",
          titleAr: "تسجيل دفعة تحصيل بانتظار التأكيد (PAY-2026-0325)",
          descriptionAr: "سجّل المندوب خالد العتيبي تحويلاً بقيمة 14,500.00 ر.س لصالح الطلب ORD-2026-0046.",
          actorName: "خالد العتيبي",
          actorRole: "مندوب المبيعات",
          orderCode: "ORD-2026-0046",
          createdAt: hoursAgo(2),
        },
        {
          eventType: "DOOR_READY",
          titleAr: "اكتمال فحص الجودة وجاهزية الباب DR-000482",
          descriptionAr: "اجتاز الباب DR-000482 فحص الجودة النهائي وأصبح جاهزاً للتسليم ضمن الطلب ORD-2026-0042.",
          actorName: "م. نورة الدوسري",
          actorRole: "مراقب الجودة",
          orderCode: "ORD-2026-0042",
          doorCode: "DR-000482",
          createdAt: hoursAgo(3),
        },
        {
          eventType: "ORDER_SUBMITTED",
          titleAr: "إرسال الطلب ORD-2026-0046 للاعتماد التنفيذي",
          descriptionAr: "أكمل منسق الطلبات مراجعة 24 باباً من سلسلة FLAT ورفع الطلب لاعتماد مدير المصنع.",
          actorName: "أ. ريم الشهري",
          actorRole: "منسق الطلبات",
          orderCode: "ORD-2026-0046",
          createdAt: hoursAgo(3.5),
        },
        {
          eventType: "REWORK_OPENED",
          titleAr: "فتح حالة إعادة عمل للباب DR-000489 في محطة التلبيس",
          descriptionAr: "رصد فقاعة دقيقة بحافة فيلم الجوز الداكن أثناء التفتيش المرحلي.",
          actorName: "م. نورة الدوسري",
          actorRole: "مراقب الجودة",
          orderCode: "ORD-2026-0042",
          doorCode: "DR-000489",
          createdAt: hoursAgo(6),
        },
        {
          eventType: "HOLD_OPENED",
          titleAr: "تسجيل توقف فني للباب DR-000501 في الخط الآلي",
          descriptionAr: "توقف مؤقت لمطابقة قالب القفل الفندقي RFID قبل الحفر الآلي.",
          actorName: "ف. تركي الحربي",
          actorRole: "عامل المحطة",
          orderCode: "ORD-2026-0044",
          doorCode: "DR-000501",
          createdAt: hoursAgo(11),
        },
        {
          eventType: "HOLD_OPENED",
          titleAr: "تسجيل توقف للباب DR-000488 في محطة القص",
          descriptionAr: "تباين سماكة الجدار المبلغ عنها (185 مم) يتطلب اعتماد ملحق حلق.",
          actorName: "ف. سلمان العتيبي",
          actorRole: "عامل المحطة",
          orderCode: "ORD-2026-0042",
          doorCode: "DR-000488",
          createdAt: hoursAgo(14),
        },
        {
          eventType: "ORDER_APPROVED",
          titleAr: "اعتماد الطلب ORD-2026-0045 (16 باباً)",
          descriptionAr: "تم اعتماد الطلب التجاري لمجمع الواحة السكني تمهيداً لإدراجه بخطة الإنتاج.",
          actorName: "م. عبدالكريم السديري",
          actorRole: "مدير المصنع",
          orderCode: "ORD-2026-0045",
          createdAt: hoursAgo(16),
        },
      ],
    });
  }
}
