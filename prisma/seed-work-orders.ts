import {
  WorkOrderHoldStatus,
  WorkOrderStatus,
  type PrismaClient,
} from "@prisma/client";
import type { CatalogOrderDoorSpec } from "../src/domain/work-orders/types";

function makeDoorSpec(
  code: string,
  model: "FLAT" | "LINE-H" | "GLASS-S",
  colorNameAr: string,
  colorCode: string,
  widthMm = 900,
  heightMm = 2100,
  rev = "R01",
  pendingRevisionImpact: string | null = null
): CatalogOrderDoorSpec {
  return {
    doorCode: code,
    modelCode: model,
    colorNameAr,
    colorCode,
    widthMm,
    heightMm,
    wallThicknessMm: 150,
    swingAr: "يمين دفع",
    lockAr: "قفل داخلي قياسي",
    frameAr: "مع حلق + براويز جهتين",
    approvedSpecRevision: rev,
    bomSnapshotId: `BOM-SNAP-${code}-${rev}`,
    routingSnapshotId: "RT-WPC-5ST-QC",
    pendingRevisionImpact,
  };
}

export async function seedWorkOrdersData(prisma: PrismaClient, forceReset = false): Promise<void> {
  if (forceReset) {
    await prisma.workOrderEventLog.deleteMany({});
    await prisma.workOrderOperationRef.deleteMany({});
    await prisma.workOrderHoldRecord.deleteMany({});
    await prisma.workOrderMaterialIssue.deleteMany({});
    await prisma.workOrderMaterialRequirement.deleteMany({});
    await prisma.workOrderUnit.deleteMany({});
    await prisma.workOrderBatch.deleteMany({});
    await prisma.workOrder.deleteMany({});
    await prisma.workOrderCatalogOrder.deleteMany({});
    await prisma.workOrderWarehouseStock.deleteMany({});
  }

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000);
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400 * 1000);
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86400 * 1000);

  // ---------------------------------------------------------------------------
  // 1. Warehouse Stock (Strictly separates onHand, reserved, incoming!)
  // NOTE for ORD-2026-0051 (20 doors): needs 108 architraves; available = 90 -> EXACT 18 shortage!
  // Incoming 25 architraves MUST NOT count as available before actual warehouse receipt.
  // ---------------------------------------------------------------------------
  const stockRows = [
    {
      materialCode: "MAT-LOCK-STD",
      nameAr: "أقفال داخلية قياسية ومغناطيسية",
      category: "الأقفال والإكسسوارات",
      unitAr: "قطعة",
      onHandQty: 260,
      reservedQty: 40,
      incomingQty: 50,
      incomingEta: "خلال 3 أيام (PO-2026-811)",
      wastePct: 0,
    },
    {
      materialCode: "MAT-HINGE-SS",
      nameAr: "مفصلات ستانلس ستيل 304",
      category: "الأقفال والإكسسوارات",
      unitAr: "قطعة",
      onHandQty: 920,
      reservedQty: 140,
      incomingQty: 200,
      incomingEta: "خلال 5 أيام",
      wastePct: 0,
    },
    {
      materialCode: "MAT-ARCH-WPC",
      nameAr: "براويز WPC مطابقة للتشطيب (8% هالك معياري)",
      category: "الحلوق والبراويز",
      unitAr: "قطعة",
      onHandQty: 190,
      reservedQty: 100, // Free available = 90 pcs -> ORD-2026-0051 needs 108 pcs => EXACT 18 pcs shortage!
      incomingQty: 25, // Incoming 25 pcs — explicitly NOT available until received!
      incomingEta: "توريد قادم 25 قطعة (غير مستلم بعد — متوقع غداً)",
      wastePct: 8,
    },
    {
      materialCode: "MAT-RUBBER-EPDM",
      nameAr: "ربر EPDM مانع للاهتزاز والصوت (5% هالك معياري)",
      category: "العزل والتجهيز",
      unitAr: "متر",
      onHandQty: 980,
      reservedQty: 160,
      incomingQty: 0,
      incomingEta: null,
      wastePct: 5,
    },
    {
      materialCode: "MAT-WPC-PANEL",
      nameAr: "ألواح WPC خام 45 مم عالية الكثافة",
      category: "خامات WPC",
      unitAr: "لوح",
      onHandQty: 210,
      reservedQty: 30,
      incomingQty: 80,
      incomingEta: "الأسبوع القادم",
      wastePct: 4,
    },
    {
      materialCode: "MAT-GLASS-FR",
      nameAr: "شرائح زجاج أمان مصنفر 6 مم (GLASS-S)",
      category: "الزجاج والتشطيب",
      unitAr: "وحدة",
      onHandQty: 65,
      reservedQty: 10,
      incomingQty: 0,
      incomingEta: null,
      wastePct: 0,
    },
  ];

  for (const s of stockRows) {
    await prisma.workOrderWarehouseStock.upsert({
      where: { materialCode: s.materialCode },
      update: forceReset ? s : {},
      create: s,
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Commercial Orders Catalog (Eligible, Assigned, Ineligible & Reference Scenarios)
  // ---------------------------------------------------------------------------
  const ord42Doors: CatalogOrderDoorSpec[] = [
    makeDoorSpec("DR-000481", "FLAT", "بلوط فاتح", "light_oak"),
    makeDoorSpec("DR-000482", "FLAT", "بلوط فاتح", "light_oak"),
    makeDoorSpec("DR-000483", "FLAT", "بلوط فاتح", "light_oak"),
    makeDoorSpec("DR-000484", "FLAT", "بلوط فاتح", "light_oak"),
    makeDoorSpec("DR-000485", "FLAT", "بلوط فاتح", "light_oak"),
    makeDoorSpec("DR-000486", "LINE-H", "جوز داكن", "dark_walnut"),
    makeDoorSpec("DR-000487", "LINE-H", "جوز داكن", "dark_walnut"),
    makeDoorSpec("DR-000488", "LINE-H", "جوز داكن", "dark_walnut"),
    makeDoorSpec("DR-000489", "LINE-H", "جوز داكن", "dark_walnut"),
    makeDoorSpec("DR-000490", "GLASS-S", "رمادي فحمي", "charcoal_gray"),
    makeDoorSpec("DR-000491", "GLASS-S", "رمادي فحمي", "charcoal_gray"),
    makeDoorSpec("DR-000492", "GLASS-S", "رمادي فحمي", "charcoal_gray"),
  ];

  const ord51Doors: CatalogOrderDoorSpec[] = Array.from({ length: 20 }, (_, i) =>
    makeDoorSpec(
      `DR-000${501 + i}`,
      i < 12 ? "FLAT" : "LINE-H",
      i < 12 ? "بلوط فاتح" : "ساج طبيعي",
      i < 12 ? "light_oak" : "natural_teak"
    )
  );

  const ord52Doors: CatalogOrderDoorSpec[] = Array.from({ length: 8 }, (_, i) =>
    makeDoorSpec(
      `DR-000${541 + i}`,
      "LINE-H",
      "بلوط فاتح",
      "light_oak",
      900,
      2100,
      "R01",
      i >= 5 ? "R02: تعديل اللون إلى ساج طبيعي + قفل خصوصية" : null
    )
  );

  const ord56Doors: CatalogOrderDoorSpec[] = Array.from({ length: 5 }, (_, i) =>
    makeDoorSpec(`DR-000${521 + i}`, "FLAT", "أبيض ثلجي", "snow_white")
  );

  const ord57Doors: CatalogOrderDoorSpec[] = Array.from({ length: 5 }, (_, i) =>
    makeDoorSpec(`DR-000${531 + i}`, "GLASS-S", "رمادي فحمي", "charcoal_gray")
  );

  const ord58Doors: CatalogOrderDoorSpec[] = Array.from({ length: 6 }, (_, i) =>
    makeDoorSpec(`DR-000${551 + i}`, "FLAT", "ساج طبيعي", "natural_teak")
  );

  const ord59Doors: CatalogOrderDoorSpec[] = Array.from({ length: 4 }, (_, i) =>
    makeDoorSpec(`DR-000${561 + i}`, "LINE-H", "بلوط فاتح", "light_oak")
  );

  const ord39Doors: CatalogOrderDoorSpec[] = Array.from({ length: 6 }, (_, i) =>
    makeDoorSpec(`DR-000${461 + i}`, "FLAT", "أبيض ثلجي", "snow_white")
  );

  const ord61Doors: CatalogOrderDoorSpec[] = Array.from({ length: 10 }, (_, i) =>
    makeDoorSpec(
      `DR-000${571 + i}`,
      i % 2 === 0 ? "FLAT" : "LINE-H",
      "بلوط فاتح",
      "light_oak",
      900,
      2100
    )
  );

  const ord62Doors: CatalogOrderDoorSpec[] = Array.from({ length: 20 }, (_, i) =>
    makeDoorSpec(
      `DR-000${581 + i}`,
      i < 10 ? "FLAT" : "GLASS-S",
      i < 10 ? "ساج طبيعي" : "أبيض ثلجي",
      i < 10 ? "natural_teak" : "snow_white",
      1000,
      2200
    )
  );

  const ord46UnapprovedDoors: CatalogOrderDoorSpec[] = Array.from({ length: 8 }, (_, i) =>
    makeDoorSpec(`DR-000${611 + i}`, "FLAT", "أبيض ثلجي", "snow_white")
  );

  const catalogOrders = [
    {
      orderCode: "ORD-2026-0042",
      customerName: "مؤسسة الريان للمقاولات",
      projectName: "مجمع الريان السكني — جدة",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "خالد العتيبي",
      city: "جدة",
      approvalStatus: "APPROVED",
      approvedAt: daysAgo(4),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord42Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0051",
      customerName: "شركة أركان الغربية للمقاولات",
      projectName: "أبراج الشاطئ — جدة",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "خالد العتيبي",
      city: "جدة",
      approvalStatus: "APPROVED",
      approvedAt: daysAgo(2),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord51Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0052",
      customerName: "مجموعة نجد للتطوير الفندقي",
      projectName: "أجنحة حطين التنفيذية — الرياض",
      distributorName: null,
      salesRepName: "سعد القحطاني",
      city: "الرياض",
      approvalStatus: "APPROVED",
      approvedAt: daysAgo(3),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: "R02",
      revisionSummaryAr: "مراجعة R02 معتمدة لـ 3 أبواب (DR-000546..000548): تغيير التشطيب إلى ساج طبيعي وقفل خصوصية.",
      doorsJson: ord52Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0056",
      customerName: "شركة الواحة للمقاولات",
      projectName: "فلل الياسمين — الرياض",
      distributorName: null,
      salesRepName: "خالد العتيبي",
      city: "الرياض",
      approvalStatus: "APPROVED",
      approvedAt: daysAgo(2),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord56Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0057",
      customerName: "دار التصميم السلماني",
      projectName: "مكاتب الدرعية — الرياض",
      distributorName: null,
      salesRepName: "سعد القحطاني",
      city: "الرياض",
      approvalStatus: "APPROVED",
      approvedAt: daysAgo(5),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord57Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0058",
      customerName: "شركة بوابة الشرقية للمقاولات",
      projectName: "مركز الأعمال — الخبر",
      distributorName: null,
      salesRepName: "سعد القحطاني",
      city: "الخبر",
      approvalStatus: "APPROVED",
      approvedAt: daysAgo(6),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 300000, // 3,000.00 SAR unpaid financial balance — Delivery held, Production Complete!
      deliveryHoldReason: "رصيد مالي غير مسدد بقيمة 3,000.00 ر.س — التسليم محجوز مالياً رغم اكتمال الإنتاج.",
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord58Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0059",
      customerName: "مؤسسة تلال النرجس العقارية",
      projectName: "فلل النرجس 9 — الرياض",
      distributorName: null,
      salesRepName: "خالد العتيبي",
      city: "الرياض",
      approvalStatus: "APPROVED",
      approvedAt: daysAgo(1),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord59Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0039",
      customerName: "شركة المدار للتعمير",
      projectName: "عمارة الملقا الإدارية",
      distributorName: null,
      salesRepName: "خالد العتيبي",
      city: "الرياض",
      approvalStatus: "APPROVED",
      approvedAt: daysAgo(14),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord39Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0061",
      customerName: "مجمع الواحة السكني — المرحلة الثانية",
      projectName: "وحدات الواحة الجديدة — جدة",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "خالد العتيبي",
      city: "جدة",
      approvalStatus: "APPROVED",
      approvedAt: hoursAgo(8),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord61Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0062",
      customerName: "شركة إعمار الصحراء للمشاريع",
      projectName: "مجمع إعمار السكني — الرياض (20 باباً)",
      distributorName: null,
      salesRepName: "سعد القحطاني",
      city: "الرياض",
      approvalStatus: "APPROVED",
      approvedAt: hoursAgo(5),
      approvedBy: "م. عبدالكريم السديري",
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord62Doors as unknown as object,
    },
    {
      orderCode: "ORD-2026-0046",
      customerName: "مجموعة دار العمران العقارية",
      projectName: "مبنى دار العمران التجاري — الرياض",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "خالد العتيبي",
      city: "الرياض",
      approvalStatus: "AWAITING_APPROVAL", // Ineligible!
      approvedAt: null,
      approvedBy: null,
      unpaidBalanceHalala: 0,
      deliveryHoldReason: null,
      pendingRevisionCode: null,
      revisionSummaryAr: null,
      doorsJson: ord46UnapprovedDoors as unknown as object,
    },
  ];

  for (const co of catalogOrders) {
    await prisma.workOrderCatalogOrder.upsert({
      where: { orderCode: co.orderCode },
      update: forceReset ? co : {},
      create: co,
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Seed 8 Canonical Work Orders Across Full Lifecycle
  // ---------------------------------------------------------------------------
  const existingCount = await prisma.workOrder.count();
  if (existingCount > 0 && !forceReset) return;

  // --- WO 1: WO-2026-0042-01 (ORD-2026-0042, 12 doors, 7 READY, DR-000488 in AUTO_LINE, DR-000492 REWORK) ---
  await prisma.workOrder.create({
    data: {
      workOrderNumber: "WO-2026-0042-01",
      commercialOrderCode: "ORD-2026-0042",
      customerName: "مؤسسة الريان للمقاولات",
      projectName: "مجمع الريان السكني — جدة",
      status: WorkOrderStatus.IN_PROGRESS,
      priority: "high",
      holdStatus: WorkOrderHoldStatus.NONE,
      plannedStartAt: daysAgo(3),
      plannedCompletionAt: daysAhead(2),
      releasedAt: daysAgo(3),
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 2,
      publishedRulesVersion: "RULES-V3",
      publishedCatalogVersion: "CAT-V3",
      hasBomSnapshot: true,
      routingValid: true,
      notes: "أمر التشغيل المرجعي الرئيسي للطلب ORD-2026-0042 — 7 أبواب جاهزة بعد الجودة من أصل 12.",
      batches: {
        create: [
          {
            batchCode: "WO-2026-0042-01-B1",
            unitCodesJson: ord42Doors.map((d) => d.doorCode),
            status: "IN_PROGRESS",
            priority: "high",
            plannedStartAt: daysAgo(3),
            plannedCompletionAt: daysAhead(2),
            releasedAt: daysAgo(3),
            releasedBy: "م. راشد القحطاني",
            holdStatus: WorkOrderHoldStatus.NONE,
          },
        ],
      },
      units: {
        create: ord42Doors.map((d, idx) => {
          // 7 READY (DR-000481..DR-000487), DR-000488 in AUTO_LINE, DR-000489 in FRAMES, DR-000490 in PACKAGING, DR-000491 in QUALITY_CHECK, DR-000492 in REWORK!
          if (idx < 7) {
            return {
              ...d,
              batchCode: "WO-2026-0042-01-B1",
              releaseStatus: "RELEASED",
              currentStation: "FINISHED",
              productionState: "COMPLETED",
              qualityState: "PASSED",
              readyAt: hoursAgo(12 - idx),
              lastEventAt: hoursAgo(12 - idx),
            };
          }
          if (d.doorCode === "DR-000488") {
            return {
              ...d,
              batchCode: "WO-2026-0042-01-B1",
              releaseStatus: "RELEASED",
              currentStation: "AUTO_LINE",
              productionState: "IN_PROGRESS",
              qualityState: "PENDING",
              lastEventAt: hoursAgo(2),
            };
          }
          if (d.doorCode === "DR-000489") {
            return {
              ...d,
              batchCode: "WO-2026-0042-01-B1",
              releaseStatus: "RELEASED",
              currentStation: "FRAMES",
              productionState: "IN_PROGRESS",
              qualityState: "PENDING",
              lastEventAt: hoursAgo(3),
            };
          }
          if (d.doorCode === "DR-000490") {
            return {
              ...d,
              batchCode: "WO-2026-0042-01-B1",
              releaseStatus: "RELEASED",
              currentStation: "PACKAGING",
              productionState: "IN_PROGRESS",
              qualityState: "PENDING",
              lastEventAt: hoursAgo(1),
            };
          }
          if (d.doorCode === "DR-000491") {
            return {
              ...d,
              batchCode: "WO-2026-0042-01-B1",
              releaseStatus: "RELEASED",
              currentStation: "QUALITY_CHECK",
              productionState: "IN_PROGRESS",
              qualityState: "PENDING",
              lastEventAt: hoursAgo(1),
            };
          }
          // DR-000492: Rework required — NOT ready!
          return {
            ...d,
            batchCode: "WO-2026-0042-01-B1",
            releaseStatus: "RELEASED",
            currentStation: "CLADDING",
            productionState: "IN_PROGRESS",
            qualityState: "REWORK_REQUIRED",
            isRework: true,
            reworkReason: "فشل فحص الجودة QC-2026-0199: خدش سطحي بجوار قناة الزجاج المصنفر — أُعيد للتلبيس.",
            lastEventAt: hoursAgo(4),
          };
        }),
      },
      materialRequirements: {
        create: [
          {
            materialCode: "MAT-LOCK-STD",
            materialNameAr: "أقفال داخلية قياسية ومغناطيسية",
            unitAr: "قطعة",
            requiredQty: 12,
            wastePolicyAr: "صافي بدون هالك",
            reservedQty: 0,
            issuedQty: 12,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-HINGE-SS",
            materialNameAr: "مفصلات ستانلس ستيل 304",
            unitAr: "قطعة",
            requiredQty: 48,
            wastePolicyAr: "4 مفصلات / باب",
            reservedQty: 0,
            issuedQty: 48,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-ARCH-WPC",
            materialNameAr: "براويز WPC مطابقة للتشطيب",
            unitAr: "قطعة",
            requiredQty: 65,
            wastePolicyAr: "شامل هالك معياري 8%",
            reservedQty: 0,
            issuedQty: 65,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-RUBBER-EPDM",
            materialNameAr: "ربر EPDM مانع للاهتزاز والصوت",
            unitAr: "متر",
            requiredQty: 76,
            wastePolicyAr: "شامل هالك معياري 5%",
            reservedQty: 0,
            issuedQty: 76,
            returnedQty: 0,
          },
        ],
      },
      issueOrders: {
        create: [
          {
            issueNumber: "ISS-2026-0421",
            batchCode: "WO-2026-0042-01-B1",
            status: "EXECUTED",
            createdBy: "م. راشد القحطاني",
            executedBy: "أ. فهد المطيري",
            executedAt: daysAgo(3),
            linesJson: [
              { materialCode: "MAT-LOCK-STD", materialNameAr: "أقفال داخلية قياسية", unitAr: "قطعة", requestedQty: 12, issuedQty: 12 },
              { materialCode: "MAT-HINGE-SS", materialNameAr: "مفصلات ستانلس ستيل", unitAr: "قطعة", requestedQty: 48, issuedQty: 48 },
              { materialCode: "MAT-ARCH-WPC", materialNameAr: "براويز WPC", unitAr: "قطعة", requestedQty: 65, issuedQty: 65 },
              { materialCode: "MAT-RUBBER-EPDM", materialNameAr: "ربر EPDM", unitAr: "متر", requestedQty: 76, issuedQty: 76 },
            ],
          },
        ],
      },
      operations: {
        create: [
          {
            operationCode: "OP-42-488-AL",
            doorCode: "DR-000488",
            stationCode: "AUTO_LINE",
            status: "ACTIVE",
            operatorName: "ف. تركي الحربي",
            startedAt: hoursAgo(2),
            qualityRelated: false,
            notesAr: "تفريغ مجرى القفل والحفر CNC للخطوط الأفقية LINE-H.",
          },
          {
            operationCode: "OP-42-492-RW",
            doorCode: "DR-000492",
            stationCode: "CLADDING",
            status: "REWORK",
            operatorName: "ف. سلمان العتيبي",
            startedAt: hoursAgo(4),
            qualityRelated: true,
            notesAr: "إعادة تلبيس معالجة لملاحظة فحص الجودة QC-2026-0199.",
          },
        ],
      },
      events: {
        create: [
          {
            eventCode: "EVT-WO42-01",
            eventType: "WO_CREATED",
            titleAr: "إنشاء أمر التشغيل WO-2026-0042-01 من الطلب المعتمد ORD-2026-0042",
            actorName: "م. راشد القحطاني",
            actorRole: "مدير الإنتاج",
            entityRef: "WO-2026-0042-01",
            afterState: "PLANNED",
            occurredAt: daysAgo(3),
          },
          {
            eventCode: "EVT-WO42-02",
            eventType: "WO_RELEASED",
            titleAr: "إطلاق أمر التشغيل (12 باباً) بعد اجتياز جميع شروط بوابة الإطلاق العشرة",
            actorName: "م. راشد القحطاني",
            actorRole: "مدير الإنتاج",
            entityRef: "WO-2026-0042-01-B1",
            beforeState: "READY_TO_RELEASE",
            afterState: "RELEASED",
            occurredAt: daysAgo(3),
          },
          {
            eventCode: "EVT-WO42-03",
            eventType: "MATERIAL_ISSUED",
            titleAr: "تنفيذ أمر الصرف ISS-2026-0421 بالكامل من المستودع",
            actorName: "أ. فهد المطيري",
            actorRole: "مسؤول المستودع",
            entityRef: "ISS-2026-0421",
            afterState: "EXECUTED",
            occurredAt: daysAgo(3),
          },
          {
            eventCode: "EVT-WO42-04",
            eventType: "REWORK_RECORDED",
            titleAr: "تسجيل حالة إعادة عمل للباب DR-000492 بعد فحص الجودة",
            actorName: "م. نورة الدوسري",
            actorRole: "مسؤول الجودة",
            entityRef: "DR-000492",
            reasonAr: "خدش سطحي بجوار قناة الزجاج المصنفر",
            afterState: "REWORK_REQUIRED",
            occurredAt: hoursAgo(4),
          },
        ],
      },
    },
  });

  // --- WO 2: WO-2026-0051-01 (ORD-2026-0051, 20 doors — EXACT 18-pc Architrave Shortage + 25 Incoming!) ---
  await prisma.workOrder.create({
    data: {
      workOrderNumber: "WO-2026-0051-01",
      commercialOrderCode: "ORD-2026-0051",
      customerName: "شركة أركان الغربية للمقاولات",
      projectName: "أبراج الشاطئ — جدة",
      status: WorkOrderStatus.PLANNED,
      priority: "urgent",
      holdStatus: WorkOrderHoldStatus.FULL,
      holdReasonSummary: "الإطلاق متوقف بسبب نقص 18 قطعة براويز WPC (المتاح 90 من أصل 108 مطلوبة).",
      plannedStartAt: daysAhead(1),
      plannedCompletionAt: daysAhead(7),
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 1,
      publishedRulesVersion: "RULES-V3",
      publishedCatalogVersion: "CAT-V3",
      hasBomSnapshot: true,
      routingValid: true,
      notes: "يمكن تنفيذ إطلاق جزئي مؤهل لعدد يصل إلى 16 باباً تغطيها البراويز المتاحة (90 قطعة)، مع إبقاء البقية قيد الانتظار حتى استلام التوريد القادم (25 قطعة).",
      batches: {
        create: [
          {
            batchCode: "WO-2026-0051-01-B1",
            unitCodesJson: ord51Doors.slice(0, 10).map((d) => d.doorCode),
            status: "PLANNED",
            priority: "urgent",
            plannedStartAt: daysAhead(1),
            plannedCompletionAt: daysAhead(4),
            holdStatus: WorkOrderHoldStatus.NONE,
            notes: "دفعة أولى مؤهلة للإطلاق الجزئي (10 أبواب تغطيها البراويز المتاحة)",
          },
          {
            batchCode: "WO-2026-0051-01-B2",
            unitCodesJson: ord51Doors.slice(10).map((d) => d.doorCode),
            status: "HELD",
            priority: "normal",
            plannedStartAt: daysAhead(4),
            plannedCompletionAt: daysAhead(7),
            holdStatus: WorkOrderHoldStatus.FULL,
            notes: "بانتظار استلام شحنة البراويز الواردة (25 قطعة)",
          },
        ],
      },
      units: {
        create: ord51Doors.map((d, idx) => ({
          ...d,
          batchCode: idx < 10 ? "WO-2026-0051-01-B1" : "WO-2026-0051-01-B2",
          releaseStatus: "NOT_RELEASED",
          currentStation: "QUEUE",
          productionState: "NOT_STARTED",
          qualityState: "PENDING",
          isHeld: idx >= 10,
          holdReason: idx >= 10 ? "نقص 18 قطعة براويز في المستودع" : null,
          lastEventAt: hoursAgo(6),
        })),
      },
      materialRequirements: {
        create: [
          {
            materialCode: "MAT-LOCK-STD",
            materialNameAr: "أقفال داخلية قياسية ومغناطيسية",
            unitAr: "قطعة",
            requiredQty: 20,
            wastePolicyAr: "1 قفل / باب",
            reservedQty: 20,
            issuedQty: 0,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-HINGE-SS",
            materialNameAr: "مفصلات ستانلس ستيل 304",
            unitAr: "قطعة",
            requiredQty: 80,
            wastePolicyAr: "4 مفصلات / باب",
            reservedQty: 80,
            issuedQty: 0,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-ARCH-WPC",
            materialNameAr: "براويز WPC مطابقة للتشطيب",
            unitAr: "قطعة",
            requiredQty: 108, // 20 * 5 * 1.08 = 108 pcs!
            wastePolicyAr: "شامل هالك معياري 8%",
            reservedQty: 0, // Free warehouse stock = 90 => EXACT 18 shortage!
            issuedQty: 0,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-RUBBER-EPDM",
            materialNameAr: "ربر EPDM مانع للاهتزاز والصوت",
            unitAr: "متر",
            requiredQty: 126, // 20 * 6 * 1.05 = 126 m!
            wastePolicyAr: "شامل هالك معياري 5%",
            reservedQty: 126,
            issuedQty: 0,
            returnedQty: 0,
          },
        ],
      },
      holds: {
        create: [
          {
            holdCode: "HLD-WO51-01",
            scope: "FULL",
            affectedDoorCodesJson: ord51Doors.map((d) => d.doorCode),
            reasonCode: "MATERIAL_SHORTAGE",
            descriptionAr: "نقص 18 قطعة براويز WPC (المتاح 90 قطعة فقط من أصل 108؛ التوريد القادم 25 قطعة غير مستلم بعد).",
            startedBy: "م. راشد القحطاني",
            startedAt: hoursAgo(6),
          },
        ],
      },
      events: {
        create: [
          {
            eventCode: "EVT-WO51-01",
            eventType: "WO_CREATED",
            titleAr: "إنشاء أمر التشغيل WO-2026-0051-01 لعدد 20 باباً وتقسيمه إلى دفعتين",
            actorName: "م. راشد القحطاني",
            actorRole: "مدير الإنتاج",
            entityRef: "WO-2026-0051-01",
            afterState: "PLANNED",
            occurredAt: hoursAgo(8),
          },
          {
            eventCode: "EVT-WO51-02",
            eventType: "RELEASE_BLOCKED",
            titleAr: "رفض الإطلاق الكامل بسبب نقص 18 قطعة براويز WPC",
            actorName: "م. راشد القحطاني",
            actorRole: "مدير الإنتاج",
            entityRef: "MAT-ARCH-WPC",
            reasonAr: "المتاح 90 قطعة من أصل 108 — لا يُحتسب التوريد القادم (25 قطعة) قبل الاستلام.",
            occurredAt: hoursAgo(6),
          },
        ],
      },
    },
  });

  // --- WO 3: WO-2026-0052-01 (ORD-2026-0052 — Pending Revision R02 impact on unstarted & started units) ---
  await prisma.workOrder.create({
    data: {
      workOrderNumber: "WO-2026-0052-01",
      commercialOrderCode: "ORD-2026-0052",
      customerName: "مجموعة نجد للتطوير الفندقي",
      projectName: "أجنحة حطين التنفيذية — الرياض",
      status: WorkOrderStatus.IN_PROGRESS,
      priority: "high",
      holdStatus: WorkOrderHoldStatus.PARTIAL,
      holdReasonSummary: "موقوف جزئياً لـ 3 أبواب متأثرة بمراجعة المواصفات R02.",
      plannedStartAt: daysAgo(1),
      plannedCompletionAt: daysAhead(4),
      releasedAt: daysAgo(1),
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 1,
      publishedRulesVersion: "RULES-V3",
      publishedCatalogVersion: "CAT-V3",
      hasBomSnapshot: true,
      routingValid: true,
      notes: "الباب DR-000546 بدأ تصنيعه بالفعل (لا تُستبدل مواصفاته التاريخية بصمت)، بينما DR-000547 وDR-000548 لم يبدأ تصنيعهما ويمكن تحديث خطتهما وفق R02.",
      units: {
        create: ord52Doors.map((d, idx) => ({
          ...d,
          releaseStatus: idx < 6 ? "RELEASED" : "NOT_RELEASED",
          currentStation: idx < 5 ? "CUTTING" : idx === 5 ? "CLADDING" : "QUEUE",
          productionState: idx < 6 ? "IN_PROGRESS" : "NOT_STARTED",
          qualityState: "PENDING",
          isHeld: idx >= 5,
          holdReason: idx >= 5 ? "تأثر بمراجعة المواصفات R02 (بانتظار إجراء التحديث/المعالجة)" : null,
          lastEventAt: hoursAgo(3),
        })),
      },
      materialRequirements: {
        create: [
          {
            materialCode: "MAT-LOCK-STD",
            materialNameAr: "أقفال داخلية قياسية ومغناطيسية",
            unitAr: "قطعة",
            requiredQty: 8,
            wastePolicyAr: "صافي",
            reservedQty: 3,
            issuedQty: 5,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-HINGE-SS",
            materialNameAr: "مفصلات ستانلس ستيل 304",
            unitAr: "قطعة",
            requiredQty: 32,
            wastePolicyAr: "4 / باب",
            reservedQty: 12,
            issuedQty: 20,
            returnedQty: 0,
          },
        ],
      },
      holds: {
        create: [
          {
            holdCode: "HLD-WO52-R02",
            scope: "UNITS",
            affectedDoorCodesJson: ["DR-000546", "DR-000547", "DR-000548"],
            reasonCode: "SPEC_REVISION",
            descriptionAr: "مراجعة R02 المعتمدة تتطلب قرار معالجة منفصل للباب الذي بدأ تصنيعه (DR-000546) وتحديث خطة البابين غير المبدوءين.",
            startedBy: "أ. ريم الشهري",
            startedAt: hoursAgo(3),
          },
        ],
      },
      events: {
        create: [
          {
            eventCode: "EVT-WO52-01",
            eventType: "REVISION_IMPACT_DETECTED",
            titleAr: "رصد أثر المراجعة R02 على 3 وحدات (DR-000546..DR-000548)",
            actorName: "أ. ريم الشهري",
            actorRole: "منسق الطلبات",
            entityRef: "R02",
            reasonAr: "فصل معالجة الوحدة قيد التصنيع عن الوحدتين اللتين لم يبدأ تصنيعهما.",
            occurredAt: hoursAgo(3),
          },
        ],
      },
    },
  });

  // --- WO 4: WO-2026-0056-01 (ORD-2026-0056, DR-000521..DR-000525 — Cutting station + partial hold) ---
  await prisma.workOrder.create({
    data: {
      workOrderNumber: "WO-2026-0056-01",
      commercialOrderCode: "ORD-2026-0056",
      customerName: "شركة الواحة للمقاولات",
      projectName: "فلل الياسمين — الرياض",
      status: WorkOrderStatus.IN_PROGRESS,
      priority: "normal",
      holdStatus: WorkOrderHoldStatus.PARTIAL,
      holdReasonSummary: "إيقاف جزئي للباب DR-000524 لفحص استقامة شريحة القص.",
      plannedStartAt: daysAgo(1),
      plannedCompletionAt: daysAhead(2),
      releasedAt: daysAgo(1),
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 1,
      publishedRulesVersion: "RULES-V3",
      publishedCatalogVersion: "CAT-V3",
      hasBomSnapshot: true,
      routingValid: true,
      units: {
        create: ord56Doors.map((d) => ({
          ...d,
          releaseStatus: "RELEASED",
          currentStation: "CUTTING",
          productionState: "IN_PROGRESS",
          qualityState: "PENDING",
          isHeld: d.doorCode === "DR-000524",
          holdReason: d.doorCode === "DR-000524" ? "معايرة منشار القص الدقيق" : null,
          lastEventAt: hoursAgo(2),
        })),
      },
      materialRequirements: {
        create: [
          {
            materialCode: "MAT-WPC-PANEL",
            materialNameAr: "ألواح WPC خام 45 مم",
            unitAr: "لوح",
            requiredQty: 6,
            wastePolicyAr: "شامل هالك 4%",
            reservedQty: 0,
            issuedQty: 6,
            returnedQty: 0,
          },
        ],
      },
      holds: {
        create: [
          {
            holdCode: "HLD-WO56-524",
            scope: "UNITS",
            affectedDoorCodesJson: ["DR-000524"],
            reasonCode: "OPERATIONAL_ISSUE",
            descriptionAr: "إيقاف جزئي مؤقت للباب DR-000524 دون تعطيل بقية الأبواب الأربعة في محطة القص.",
            startedBy: "م. راشد القحطاني",
            startedAt: hoursAgo(2),
          },
        ],
      },
      operations: {
        create: [
          {
            operationCode: "OP-56-521-CUT",
            doorCode: "DR-000521",
            stationCode: "CUTTING",
            status: "ACTIVE",
            operatorName: "ف. سلمان العتيبي",
            startedAt: hoursAgo(1),
            qualityRelated: false,
            notesAr: "قص الأبعاد الصافية 810 × 2043 مم.",
          },
        ],
      },
      events: {
        create: [
          {
            eventCode: "EVT-WO56-01",
            eventType: "PARTIAL_HOLD",
            titleAr: "إيقاف جزئي للباب DR-000524 في محطة القص",
            actorName: "م. راشد القحطاني",
            actorRole: "مدير الإنتاج",
            entityRef: "DR-000524",
            afterState: "PARTIAL_HOLD",
            occurredAt: hoursAgo(2),
          },
        ],
      },
    },
  });

  // --- WO 5: WO-2026-0057-01 (ORD-2026-0057, DR-000531..DR-000535 — Packaging vs QC final gate) ---
  await prisma.workOrder.create({
    data: {
      workOrderNumber: "WO-2026-0057-01",
      commercialOrderCode: "ORD-2026-0057",
      customerName: "دار التصميم السلماني",
      projectName: "مكاتب الدرعية — الرياض",
      status: WorkOrderStatus.IN_PROGRESS,
      priority: "high",
      holdStatus: WorkOrderHoldStatus.NONE,
      plannedStartAt: daysAgo(4),
      plannedCompletionAt: daysAhead(1),
      releasedAt: daysAgo(4),
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 1,
      publishedRulesVersion: "RULES-V3",
      publishedCatalogVersion: "CAT-V3",
      hasBomSnapshot: true,
      routingValid: true,
      notes: "3 أبواب اجتازت الجودة (جاهزة)، والباب DR-000534 أكمل التغليف لكنه بانتظار فحص الجودة النهائي فلا يُحسب جاهزاً بعد.",
      units: {
        create: ord57Doors.map((d, idx) => ({
          ...d,
          releaseStatus: "RELEASED",
          currentStation: idx < 3 ? "FINISHED" : idx === 3 ? "QUALITY_CHECK" : "PACKAGING",
          productionState: idx < 3 ? "COMPLETED" : "IN_PROGRESS",
          qualityState: idx < 3 ? "PASSED" : "PENDING",
          readyAt: idx < 3 ? hoursAgo(3) : null,
          lastEventAt: hoursAgo(1),
        })),
      },
      materialRequirements: {
        create: [
          {
            materialCode: "MAT-GLASS-FR",
            materialNameAr: "شرائح زجاج أمان مصنفر 6 مم",
            unitAr: "وحدة",
            requiredQty: 5,
            wastePolicyAr: "1 شريحة / باب",
            reservedQty: 0,
            issuedQty: 5,
            returnedQty: 0,
          },
        ],
      },
      events: {
        create: [
          {
            eventCode: "EVT-WO57-01",
            eventType: "QUALITY_PASSED",
            titleAr: "اجتياز الجودة للوحدات DR-000531..DR-000533",
            actorName: "م. نورة الدوسري",
            actorRole: "مسؤول الجودة",
            entityRef: "WO-2026-0057-01",
            occurredAt: hoursAgo(3),
          },
        ],
      },
    },
  });

  // --- WO 6: WO-2026-0058-01 (ORD-2026-0058 — PRODUCTION_COMPLETE despite 3,000 SAR unpaid!) ---
  await prisma.workOrder.create({
    data: {
      workOrderNumber: "WO-2026-0058-01",
      commercialOrderCode: "ORD-2026-0058",
      customerName: "شركة بوابة الشرقية للمقاولات",
      projectName: "مركز الأعمال — الخبر",
      status: WorkOrderStatus.PRODUCTION_COMPLETE,
      priority: "normal",
      holdStatus: WorkOrderHoldStatus.NONE,
      plannedStartAt: daysAgo(5),
      plannedCompletionAt: daysAgo(1),
      releasedAt: daysAgo(5),
      productionCompletedAt: hoursAgo(5),
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 1,
      publishedRulesVersion: "RULES-V3",
      publishedCatalogVersion: "CAT-V3",
      hasBomSnapshot: true,
      routingValid: true,
      notes: "جميع الوحدات الست (DR-000551..DR-000556) مكتملة واجتازت الجودة — الأمر مكتمل إنتاجياً ومؤهل للإغلاق التشغيلي.",
      units: {
        create: ord58Doors.map((d) => ({
          ...d,
          releaseStatus: "RELEASED",
          currentStation: "FINISHED",
          productionState: "COMPLETED",
          qualityState: "PASSED",
          readyAt: hoursAgo(5),
          lastEventAt: hoursAgo(5),
        })),
      },
      materialRequirements: {
        create: [
          {
            materialCode: "MAT-LOCK-STD",
            materialNameAr: "أقفال داخلية قياسية",
            unitAr: "قطعة",
            requiredQty: 6,
            wastePolicyAr: "صافي",
            reservedQty: 0,
            issuedQty: 6,
            returnedQty: 0,
          },
        ],
      },
      issueOrders: {
        create: [
          {
            issueNumber: "ISS-2026-0581",
            status: "EXECUTED",
            createdBy: "م. راشد القحطاني",
            executedBy: "أ. فهد المطيري",
            executedAt: daysAgo(5),
            linesJson: [
              { materialCode: "MAT-LOCK-STD", materialNameAr: "أقفال داخلية قياسية", unitAr: "قطعة", requestedQty: 6, issuedQty: 6 },
            ],
          },
        ],
      },
      events: {
        create: [
          {
            eventCode: "EVT-WO58-01",
            eventType: "PRODUCTION_COMPLETED",
            titleAr: "اعتماد اكتمال أمر التشغيل إنتاجياً (6/6 وحدات اجتازت الجودة)",
            actorName: "م. راشد القحطاني",
            actorRole: "مدير الإنتاج",
            entityRef: "WO-2026-0058-01",
            beforeState: "IN_PROGRESS",
            afterState: "PRODUCTION_COMPLETE",
            reasonAr: "اكتمال الإنتاج مستقل عن بقاء رصيد العميل المالي (3,000 ر.س).",
            occurredAt: hoursAgo(5),
          },
        ],
      },
    },
  });

  // --- WO 7: WO-2026-0059-01 (ORD-2026-0059 — READY_TO_RELEASE, passes all 10 Release Gate checks!) ---
  await prisma.workOrder.create({
    data: {
      workOrderNumber: "WO-2026-0059-01",
      commercialOrderCode: "ORD-2026-0059",
      customerName: "مؤسسة تلال النرجس العقارية",
      projectName: "فلل النرجس 9 — الرياض",
      status: WorkOrderStatus.READY_TO_RELEASE,
      priority: "high",
      holdStatus: WorkOrderHoldStatus.NONE,
      plannedStartAt: daysAhead(0),
      plannedCompletionAt: daysAhead(3),
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 1,
      publishedRulesVersion: "RULES-V3",
      publishedCatalogVersion: "CAT-V3",
      hasBomSnapshot: true,
      routingValid: true,
      notes: "مستوفٍ لجميع شروط بوابة الإطلاق العشرة وجاهز لإصدار أمر الإطلاق للإنتاج.",
      units: {
        create: ord59Doors.map((d) => ({
          ...d,
          releaseStatus: "NOT_RELEASED",
          currentStation: "QUEUE",
          productionState: "NOT_STARTED",
          qualityState: "PENDING",
          lastEventAt: hoursAgo(2),
        })),
      },
      materialRequirements: {
        create: [
          {
            materialCode: "MAT-LOCK-STD",
            materialNameAr: "أقفال داخلية قياسية ومغناطيسية",
            unitAr: "قطعة",
            requiredQty: 4,
            wastePolicyAr: "صافي",
            reservedQty: 4,
            issuedQty: 0,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-HINGE-SS",
            materialNameAr: "مفصلات ستانلس ستيل 304",
            unitAr: "قطعة",
            requiredQty: 16,
            wastePolicyAr: "4 / باب",
            reservedQty: 16,
            issuedQty: 0,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-ARCH-WPC",
            materialNameAr: "براويز WPC مطابقة للتشطيب",
            unitAr: "قطعة",
            requiredQty: 22,
            wastePolicyAr: "شامل هالك 8%",
            reservedQty: 22,
            issuedQty: 0,
            returnedQty: 0,
          },
          {
            materialCode: "MAT-RUBBER-EPDM",
            materialNameAr: "ربر EPDM مانع للاهتزاز",
            unitAr: "متر",
            requiredQty: 26,
            wastePolicyAr: "شامل هالك 5%",
            reservedQty: 26,
            issuedQty: 0,
            returnedQty: 0,
          },
        ],
      },
      issueOrders: {
        create: [
          {
            issueNumber: "ISS-2026-0591",
            status: "APPROVED_FOR_ISSUE",
            createdBy: "م. راشد القحطاني",
            linesJson: [
              { materialCode: "MAT-LOCK-STD", materialNameAr: "أقفال داخلية قياسية", unitAr: "قطعة", requestedQty: 4, issuedQty: 0 },
              { materialCode: "MAT-HINGE-SS", materialNameAr: "مفصلات ستانلس ستيل", unitAr: "قطعة", requestedQty: 16, issuedQty: 0 },
              { materialCode: "MAT-ARCH-WPC", materialNameAr: "براويز WPC", unitAr: "قطعة", requestedQty: 22, issuedQty: 0 },
              { materialCode: "MAT-RUBBER-EPDM", materialNameAr: "ربر EPDM", unitAr: "متر", requestedQty: 26, issuedQty: 0 },
            ],
          },
        ],
      },
      events: {
        create: [
          {
            eventCode: "EVT-WO59-01",
            eventType: "WO_PLANNED",
            titleAr: "إتمام تخطيط الأمر WO-2026-0059-01 وتأكيد الحجز المخزني",
            actorName: "م. راشد القحطاني",
            actorRole: "مدير الإنتاج",
            entityRef: "WO-2026-0059-01",
            afterState: "READY_TO_RELEASE",
            occurredAt: hoursAgo(2),
          },
        ],
      },
    },
  });

  // --- WO 8: WO-2026-0039-01 (ORD-2026-0039 — CLOSED historical order, excluded from Open KPI!) ---
  await prisma.workOrder.create({
    data: {
      workOrderNumber: "WO-2026-0039-01",
      commercialOrderCode: "ORD-2026-0039",
      customerName: "شركة المدار للتعمير",
      projectName: "عمارة الملقا الإدارية",
      status: WorkOrderStatus.CLOSED,
      priority: "normal",
      holdStatus: WorkOrderHoldStatus.NONE,
      plannedStartAt: daysAgo(12),
      plannedCompletionAt: daysAgo(7),
      releasedAt: daysAgo(12),
      productionCompletedAt: daysAgo(8),
      closedAt: daysAgo(7),
      createdBy: "م. راشد القحطاني",
      productionManagerName: "م. راشد القحطاني",
      revisionNumber: 1,
      publishedRulesVersion: "RULES-V3",
      publishedCatalogVersion: "CAT-V3",
      hasBomSnapshot: true,
      routingValid: true,
      notes: "أمر تشغيل مغلق تاريخياً بعد تسوية جميع أوامر الصرف وإغلاق العمليات.",
      units: {
        create: ord39Doors.map((d) => ({
          ...d,
          releaseStatus: "RELEASED",
          currentStation: "FINISHED",
          productionState: "COMPLETED",
          qualityState: "PASSED",
          readyAt: daysAgo(8),
          lastEventAt: daysAgo(8),
        })),
      },
      materialRequirements: {
        create: [
          {
            materialCode: "MAT-LOCK-STD",
            materialNameAr: "أقفال داخلية قياسية",
            unitAr: "قطعة",
            requiredQty: 6,
            wastePolicyAr: "صافي",
            reservedQty: 0,
            issuedQty: 6,
            returnedQty: 0,
          },
        ],
      },
      events: {
        create: [
          {
            eventCode: "EVT-WO39-01",
            eventType: "WO_CLOSED",
            titleAr: "إغلاق أمر التشغيل تاريخياً بعد اكتمال الإنتاج وتسوية أوامر الصرف",
            actorName: "م. عبدالكريم السديري",
            actorRole: "مدير المصنع",
            entityRef: "WO-2026-0039-01",
            beforeState: "PRODUCTION_COMPLETE",
            afterState: "CLOSED",
            occurredAt: daysAgo(7),
          },
        ],
      },
    },
  });
}
