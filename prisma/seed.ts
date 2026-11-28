import { PrismaClient, MesStage, UserRole } from "@prisma/client";
import { DOOR_CATALOG, PRICING_TIERS } from "../src/data/catalog";
import { SINDEAN_ROLES_LIST } from "../src/domain/auth/roles";
import { hashPassword } from "../src/lib/auth/password";
import { seedExecutiveDashboardData } from "./seed-executive";
import { seedConfiguratorData } from "./seed-configurator";
import { seedWorkOrdersData } from "./seed-work-orders";
import { seedManagedOrdersData } from "./seed-orders";
import { seedOrderDetailData } from "./seed-order-detail";
import { seedApprovalData } from "./seed-approval";
import { seedRevisionsData } from "./seed-revisions";
import { seedPaymentsData } from "./seed-payments";
import { seedDeliveryData } from "./seed-delivery";
import { seedIamUsersData } from "./seed-users";
import { seedWorkflowData } from "./seed-workflow";
import { seedFactorySettingsData } from "./seed-settings";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding SINDEAN PostgreSQL ERP/MES database...");

  // 1. Seed 6 SINDEAN WPC Door Series
  for (const door of DOOR_CATALOG) {
    await prisma.doorSeries.upsert({
      where: { id: door.id },
      update: {
        sku: door.sku,
        slug: door.slug,
        nameAr: door.name.ar,
        nameEn: door.name.en,
        subtitleAr: door.subtitle.ar,
        subtitleEn: door.subtitle.en,
        descriptionAr: door.description.ar,
        descriptionEn: door.description.en,
        category: door.category,
        secondaryTags: door.secondaryTags,
        badgeAr: door.badge?.ar ?? null,
        badgeEn: door.badge?.en ?? null,
        baseRetailPriceHalala: Math.round(door.baseRetailPriceSar * 100),
        image: door.image,
        defaultFinishId: door.defaultFinishId,
        defaultHandleId: door.defaultHandleId,
        finishesJson: door.finishes as unknown as object,
        specsJson: door.specs as unknown as object,
        idealForAr: door.idealFor.ar,
        idealForEn: door.idealFor.en,
        recommendedSpacesJson: door.recommendedSpaces as unknown as object,
        engineeringHighlightsJson: door.engineeringHighlights as unknown as object,
        featuredRank: door.featuredRank,
      },
      create: {
        id: door.id,
        sku: door.sku,
        slug: door.slug,
        nameAr: door.name.ar,
        nameEn: door.name.en,
        subtitleAr: door.subtitle.ar,
        subtitleEn: door.subtitle.en,
        descriptionAr: door.description.ar,
        descriptionEn: door.description.en,
        category: door.category,
        secondaryTags: door.secondaryTags,
        badgeAr: door.badge?.ar ?? null,
        badgeEn: door.badge?.en ?? null,
        baseRetailPriceHalala: Math.round(door.baseRetailPriceSar * 100),
        image: door.image,
        defaultFinishId: door.defaultFinishId,
        defaultHandleId: door.defaultHandleId,
        finishesJson: door.finishes as unknown as object,
        specsJson: door.specs as unknown as object,
        idealForAr: door.idealFor.ar,
        idealForEn: door.idealFor.en,
        recommendedSpacesJson: door.recommendedSpaces as unknown as object,
        engineeringHighlightsJson: door.engineeringHighlights as unknown as object,
        featuredRank: door.featuredRank,
      },
    });
  }

  // 2. Seed 4 Volume Pricing Tiers
  for (let i = 0; i < PRICING_TIERS.length; i += 1) {
    const tier = PRICING_TIERS[i]!;
    await prisma.volumePricingTier.upsert({
      where: { id: tier.id },
      update: {
        minQty: tier.minQty,
        maxQty: tier.maxQty,
        discountBps: Math.round(tier.discountRate * 10000),
        installationUnitHalala: Math.round(tier.installationUnitSar * 100),
        nameAr: tier.name.ar,
        nameEn: tier.name.en,
        shortLabelAr: tier.shortLabel.ar,
        shortLabelEn: tier.shortLabel.en,
        audienceAr: tier.audience.ar,
        audienceEn: tier.audience.en,
        perksJson: tier.perks as unknown as object,
        sortOrder: i + 1,
      },
      create: {
        id: tier.id,
        minQty: tier.minQty,
        maxQty: tier.maxQty,
        discountBps: Math.round(tier.discountRate * 10000),
        installationUnitHalala: Math.round(tier.installationUnitSar * 100),
        nameAr: tier.name.ar,
        nameEn: tier.name.en,
        shortLabelAr: tier.shortLabel.ar,
        shortLabelEn: tier.shortLabel.en,
        audienceAr: tier.audience.ar,
        audienceEn: tier.audience.en,
        perksJson: tier.perks as unknown as object,
        sortOrder: i + 1,
      },
    });
  }

  // 3. Seed Realistic Saudi Manufacturing Orders + MES Batches + Stage History
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000);
  const daysFromNow = (d: number) => new Date(now.getTime() + d * 86400 * 1000);

  const seededOrders = [
    {
      orderNumber: "SND-ORD-2026-0811",
      rfqReferenceId: "SND-RFQ-2026-0988",
      customerName: "م. بندر السبيعي",
      companyName: "شركة تلال النرجس للتطوير العقاري",
      customerTrack: "developer",
      city: "الرياض",
      projectName: "مجمع تلال النرجس السكني — المرحلة الثانية",
      doorSeriesId: "najd-classic",
      finishCode: "SND-01",
      coreSpec: "acoustic-45",
      dimensionSpec: "100x220",
      frameSpec: "wpc-standard",
      totalDoors: 60,
      appliedTierId: "contractors",
      grandTotalHalala: 8228760,
      priority: "priority_b2b",
      targetDeliveryDate: daysFromNow(4),
      currentStage: MesStage.LASER_QC,
      batch: {
        batchCode: "MES-RYD-2026-8841",
        qrSerial: "SND-QR-2026-8841-A01",
        productionLine: "EXT-LINE-02 • CNC-04",
        roomTag: "الفلل 12–20 — الدور الأول وغرف النوم",
        doorCount: 60,
        currentStage: MesStage.LASER_QC,
        qcLaserPassed: true,
        qcDensityKgM3: 694,
        qcMoisturePct: 0.31,
        events: [
          {
            stage: MesStage.ORDER_CONFIRMED,
            station: "Riyadh ERP Planning Desk",
            operatorName: "م. راشد القحطاني",
            notesAr: "تم اعتماد مخطط المقاسات بالليزر وحجز نافذة إنتاج المقاولين (60 باباً).",
            notesEn: "Laser site dimensions locked and contractor batch slot reserved (60 doors).",
            qcMetric: "BOQ Verified • 60 Units",
            recordedAt: hoursAgo(96),
          },
          {
            stage: MesStage.EXTRUSION,
            station: "Riyadh Extrusion Line 02",
            operatorName: "ف. سلمان العتيبي",
            notesAr: "اكتمل بثق ألواح WPC عالية الكثافة والحشوة الصوتية 38 dB بنجاح.",
            notesEn: "Completed high-density WPC skin extrusion and 38 dB acoustic core bonding.",
            qcMetric: "Density 694 kg/m³",
            recordedAt: hoursAgo(68),
          },
          {
            stage: MesStage.CNC_MACHINING,
            station: "CNC Cell 04 • Lamination Bay",
            operatorName: "ف. تركي الحربي",
            notesAr: "تم تنفيذ الحفر المعماري لنجد وتفريغ مجاري الأقفال المغناطيسية الإيطالية.",
            notesEn: "Completed Najd recessed routing, magnetic lock mortising & SND-01 oak lamination.",
            qcMetric: "CNC Precision ±0.14mm",
            recordedAt: hoursAgo(34),
          },
          {
            stage: MesStage.LASER_QC,
            station: "Optical Metrology Station QC-1",
            operatorName: "م. نورة الدوسري",
            notesAr: "اجتياز فحص الاستقامة الليزري واختبار امتصاص الرطوبة وفق معايير SASO.",
            notesEn: "Passed optical laser flatness scan and SASO moisture immersion verification.",
            qcMetric: "Tolerance ±0.11mm | Moisture 0.31%",
            recordedAt: hoursAgo(5),
          },
        ],
      },
    },
    {
      orderNumber: "SND-ORD-2026-0824",
      rfqReferenceId: "SND-RFQ-2026-1004",
      customerName: "أ. ماجد باوزير",
      companyName: "مجموعة أبحر للضيافة الساحلية",
      customerTrack: "distributor",
      city: "جدة",
      projectName: "أجنحة واجهة أبحر الفندقية",
      doorSeriesId: "sarawat-acoustic",
      finishCode: "SND-06",
      coreSpec: "project-50",
      dimensionSpec: "100x240",
      frameSpec: "aluminum-concealed",
      totalDoors: 220,
      appliedTierId: "distributors",
      grandTotalHalala: 41684520,
      priority: "priority_b2b",
      targetDeliveryDate: daysFromNow(14),
      currentStage: MesStage.CNC_MACHINING,
      batch: {
        batchCode: "MES-RYD-2026-8910",
        qrSerial: "SND-QR-2026-8910-B02",
        productionLine: "EXT-LINE-01 • CNC-02 (50mm B1)",
        roomTag: "البرج الساحلي — الأجنحة 201 إلى 420",
        doorCount: 220,
        currentStage: MesStage.CNC_MACHINING,
        qcLaserPassed: false,
        qcDensityKgM3: 762,
        qcMoisturePct: 0.24,
        events: [
          {
            stage: MesStage.ORDER_CONFIRMED,
            station: "Riyadh ERP Planning Desk",
            operatorName: "م. راشد القحطاني",
            notesAr: "اعتماد عقد توريد 220 باباً فندقياً بسماكة 50 مم وتصنيف مقاومة اللهب B1.",
            notesEn: "Approved 220 hospitality doors (50mm B1 flame-retardant core, distributor tier -31%).",
            qcMetric: "B2B Contract • 220 Units",
            recordedAt: hoursAgo(120),
          },
          {
            stage: MesStage.EXTRUSION,
            station: "Riyadh Extrusion Line 01",
            operatorName: "ف. خالد العنزي",
            notesAr: "اكتمال بثق الدفعة الأولى بكثافة فندقية 762 كجم/م³ مع معالجة مثبطة للهب.",
            notesEn: "Completed mainline B1 composite extrusion at 762 kg/m³ hospitality density.",
            qcMetric: "Density 762 kg/m³ • Class B1",
            recordedAt: hoursAgo(42),
          },
          {
            stage: MesStage.CNC_MACHINING,
            station: "CNC Cell 02 • RFID Lock Prep",
            operatorName: "ف. تركي الحربي",
            notesAr: "جاري تفريغ فتحات أقفال البطاقات الفندقية RFID وتجهيز حلق الألمنيوم المخفي.",
            notesEn: "CNC machining RFID hospitality lock pockets and concealed 3D aluminum jamb profiles.",
            qcMetric: "Batch Progress 68%",
            recordedAt: hoursAgo(3),
          },
        ],
      },
    },
    {
      orderNumber: "SND-ORD-2026-0795",
      rfqReferenceId: "SND-RFQ-2026-0912",
      customerName: "م. طارق الغامدي",
      companyName: null,
      customerTrack: "homeowner",
      city: "الرياض",
      projectName: "فيلا سكنية — حي حطين، الرياض",
      doorSeriesId: "alula-modern",
      finishCode: "SND-02",
      coreSpec: "acoustic-45",
      dimensionSpec: "90x210",
      frameSpec: "wpc-standard",
      totalDoors: 8,
      appliedTierId: "retail",
      grandTotalHalala: 1591600,
      priority: "express",
      targetDeliveryDate: hoursAgo(48),
      currentStage: MesStage.INSTALLED,
      batch: {
        batchCode: "MES-RYD-2026-8702",
        qrSerial: "SND-QR-2026-8702-C01",
        productionLine: "B2C-EXPRESS-01",
        roomTag: "الدور الأرضي والعلوي — 8 غرف",
        doorCount: 8,
        currentStage: MesStage.INSTALLED,
        qcLaserPassed: true,
        qcDensityKgM3: 706,
        qcMoisturePct: 0.29,
        warrantyActivatedAt: hoursAgo(24),
        warrantyExpiresAt: new Date(
          now.getFullYear() + 15,
          now.getMonth(),
          now.getDate()
        ),
        events: [
          {
            stage: MesStage.ORDER_CONFIRMED,
            station: "Riyadh B2C Express Desk",
            operatorName: "أ. سارة الشهري",
            notesAr: "تأكيد مقاسات الليزر الميدانية لعدد 8 أبواب من سلسلة العلا بتطعيم نحاسي.",
            notesEn: "Confirmed laser measurements for 8 AlUla brass-inlay doors.",
            qcMetric: "8 Doors • B2C Express",
            recordedAt: hoursAgo(168),
          },
          {
            stage: MesStage.EXTRUSION,
            station: "Riyadh Extrusion Line 02",
            operatorName: "ف. سلمان العتيبي",
            notesAr: "تجهيز ألواح الجوز المدخن مع الحشوة الصوتية العالية.",
            notesEn: "Extruded WPC panels with acoustic infill.",
            qcMetric: "Density 706 kg/m³",
            recordedAt: hoursAgo(140),
          },
          {
            stage: MesStage.CNC_MACHINING,
            station: "CNC Cell 03",
            operatorName: "ف. تركي الحربي",
            notesAr: "تطعيم الشرائط النحاسية المصقولة بدقة 0.2 مم وتجهيز الأقفال المغناطيسية.",
            notesEn: "Seated brushed-brass inlays to 0.2mm tolerance.",
            qcMetric: "Brass Inlay QC OK",
            recordedAt: hoursAgo(110),
          },
          {
            stage: MesStage.LASER_QC,
            station: "Optical Metrology Station QC-1",
            operatorName: "م. نورة الدوسري",
            notesAr: "اجتياز الفحص الليزري الكامل للأبواب الثمانية بنسبة تطابق 100%.",
            notesEn: "100% laser flatness pass across all 8 door assemblies.",
            qcMetric: "Tolerance ±0.09mm | Moisture 0.29%",
            recordedAt: hoursAgo(82),
          },
          {
            stage: MesStage.PACKAGING,
            station: "Dispatch Packing Bay A",
            operatorName: "ف. عبدالعزيز المطيري",
            notesAr: "تغليف كامل ووسم رموز MES QR على كل درفة وحلق.",
            notesEn: "Armored corner packaging completed with MES QR serialization.",
            qcMetric: "QR Tags: 8/8 Verified",
            recordedAt: hoursAgo(60),
          },
          {
            stage: MesStage.DISPATCHED,
            station: "Riyadh Fleet Gate 01",
            operatorName: "ف. محمد الزهراني",
            notesAr: "انطلاق شاحنة التوصيل والتركيب إلى حي حطين بالرياض.",
            notesEn: "Dispatched with SINDEAN certified install crew to Hittin, Riyadh.",
            qcMetric: "ETA On-Time",
            recordedAt: hoursAgo(32),
          },
          {
            stage: MesStage.INSTALLED,
            station: "Certified Field Install Crew #04",
            operatorName: "م. فيصل الحارثي",
            notesAr: "اكتمال التركيب والمعايرة وتوقيع العميل وتفعيل شهادة الضمان المصنعي 15 سنة.",
            notesEn: "Installation signed off by homeowner; 15-year digital factory warranty activated.",
            qcMetric: "Warranty Active Until 2041",
            recordedAt: hoursAgo(24),
          },
        ],
      },
    },
    {
      orderNumber: "SND-ORD-2026-0839",
      rfqReferenceId: "SND-RFQ-2026-1019",
      customerName: "م. فيصل الدوسري",
      companyName: "شركة الواحة للمقاولات التجارية",
      customerTrack: "contractor",
      city: "الدمام والخبر",
      projectName: "أبراج الواحة الإدارية — الخبر",
      doorSeriesId: "tuwaiq-frameless",
      finishCode: "SND-03",
      coreSpec: "acoustic-45",
      dimensionSpec: "100x220",
      frameSpec: "aluminum-concealed",
      totalDoors: 120,
      appliedTierId: "contractors",
      grandTotalHalala: 24523680,
      priority: "priority_b2b",
      targetDeliveryDate: daysFromNow(1),
      currentStage: MesStage.DISPATCHED,
      batch: {
        batchCode: "MES-RYD-2026-8955",
        qrSerial: "SND-QR-2026-8955-D04",
        productionLine: "EXT-LINE-03 • FRAMELESS-CNC",
        roomTag: "الأدوار 6–10 — المكاتب التنفيذية",
        doorCount: 120,
        currentStage: MesStage.DISPATCHED,
        qcLaserPassed: true,
        qcDensityKgM3: 724,
        qcMoisturePct: 0.27,
        events: [
          {
            stage: MesStage.ORDER_CONFIRMED,
            station: "Riyadh ERP Planning Desk",
            operatorName: "م. راشد القحطاني",
            notesAr: "جدولة 120 باب طويق مخفي مع حلوق ألمنيوم 3D للأدوار 6–10.",
            notesEn: "Scheduled 120 Tuwaiq Frameless doors with 3D aluminum jambs.",
            qcMetric: "Phased Batch 2/2",
            recordedAt: hoursAgo(190),
          },
          {
            stage: MesStage.EXTRUSION,
            station: "Riyadh Extrusion Line 03",
            operatorName: "ف. سلمان العتيبي",
            notesAr: "بثق ألواح 48 مم بكثافة 724 كجم/م³ مقاومة لرطوبة المنطقة الشرقية.",
            notesEn: "Extruded 48mm WPC boards at 724 kg/m³ for Eastern Province climate.",
            qcMetric: "Density 724 kg/m³",
            recordedAt: hoursAgo(145),
          },
          {
            stage: MesStage.CNC_MACHINING,
            station: "Frameless CNC Cell 01",
            operatorName: "ف. تركي الحربي",
            notesAr: "تحزيز رأسي دقيق وحفر مفصلات إيطالية مخفية 3D.",
            notesEn: "Completed fine vertical fluting & Italian 3D concealed hinge pockets.",
            qcMetric: "Flute Depth ±0.10mm",
            recordedAt: hoursAgo(92),
          },
          {
            stage: MesStage.LASER_QC,
            station: "Optical Metrology Station QC-2",
            operatorName: "م. نورة الدوسري",
            notesAr: "اعتماد فحص الاستقامة الليزري ومطابقة لون الرمادي الحجري SND-03.",
            notesEn: "Approved optical flatness & SND-03 Stone Greige batch color match.",
            qcMetric: "Tolerance ±0.10mm | Moisture 0.27%",
            recordedAt: hoursAgo(50),
          },
          {
            stage: MesStage.PACKAGING,
            station: "Dispatch Packing Bay B",
            operatorName: "ف. عبدالعزيز المطيري",
            notesAr: "تجهيز الطبليات ووسم كل باب برقم المكتب والطابق.",
            notesEn: "Palletized and labeled per executive office number with MES QR.",
            qcMetric: "120/120 QR Verified",
            recordedAt: hoursAgo(22),
          },
          {
            stage: MesStage.DISPATCHED,
            station: "KSA Logistics Gate 03",
            operatorName: "ف. محمد الزهراني",
            notesAr: "الشحنة في الطريق عبر طريق الرياض–الدمام السريع لتسليمها في موقع الخبر.",
            notesEn: "En route via Riyadh–Dammam highway to Al-Khobar project site.",
            qcMetric: "Truck #KSA-14 • GPS Active",
            recordedAt: hoursAgo(6),
          },
        ],
      },
    },
  ];

  for (const ord of seededOrders) {
    const existing = await prisma.manufacturingOrder.findUnique({
      where: { orderNumber: ord.orderNumber },
    });
    if (existing) continue;

    await prisma.manufacturingOrder.create({
      data: {
        orderNumber: ord.orderNumber,
        rfqReferenceId: ord.rfqReferenceId,
        customerName: ord.customerName,
        companyName: ord.companyName,
        customerTrack: ord.customerTrack,
        city: ord.city,
        projectName: ord.projectName,
        doorSeriesId: ord.doorSeriesId,
        finishCode: ord.finishCode,
        coreSpec: ord.coreSpec,
        dimensionSpec: ord.dimensionSpec,
        frameSpec: ord.frameSpec,
        totalDoors: ord.totalDoors,
        appliedTierId: ord.appliedTierId,
        grandTotalHalala: ord.grandTotalHalala,
        priority: ord.priority,
        targetDeliveryDate: ord.targetDeliveryDate,
        currentStage: ord.currentStage,
        batches: {
          create: {
            batchCode: ord.batch.batchCode,
            qrSerial: ord.batch.qrSerial,
            productionLine: ord.batch.productionLine,
            roomTag: ord.batch.roomTag,
            doorCount: ord.batch.doorCount,
            currentStage: ord.batch.currentStage,
            qcLaserPassed: ord.batch.qcLaserPassed,
            qcDensityKgM3: ord.batch.qcDensityKgM3,
            qcMoisturePct: ord.batch.qcMoisturePct,
            warrantyActivatedAt: ord.batch.warrantyActivatedAt ?? null,
            warrantyExpiresAt: ord.batch.warrantyExpiresAt ?? null,
            events: {
              create: ord.batch.events,
            },
          },
        },
      },
    });
  }

  // 4. Seed 2 Pending RFQs in PostgreSQL so /admin/mes immediately shows convertible B2B/B2C RFQs
  const sampleRfqs = [
    {
      referenceId: "SND-RFQ-2026-1038",
      fullName: "م. وليد الشمراني",
      companyName: "شركة أركان الغربية للمقاولات",
      phone: "+966 54 881 2290",
      email: "waleed@arkan-west.sa",
      city: "جدة",
      customerTrack: "contractor",
      estimatedQuantity: 85,
      doorModelId: "neom-aquashield",
      notes: "توريد أبواب دورات مياه ومطابخ مقاومة للرطوبة الساحلية لمشروع سكني بحي الشاطئ",
      includeInstallation: true,
      tierId: "contractors",
      estimatedTotalHalala: 9483415,
      status: "assigned_sales_engineer",
    },
    {
      referenceId: "SND-RFQ-2026-1039",
      fullName: "أ. عبير المنصور",
      companyName: "دار التصميم السلماني",
      phone: "+966 50 319 7742",
      email: "abeer@salmani-design.sa",
      city: "الرياض",
      customerTrack: "developer",
      estimatedQuantity: 32,
      doorModelId: "diriyah-cnc",
      notes: "فيلا ومجالس بتصميم CNC الدرعية لون تيك صحراوي مع مقابض شامبين",
      includeInstallation: true,
      tierId: "projects",
      estimatedTotalHalala: 5326336,
      status: "assigned_sales_engineer",
    },
  ];

  for (const rfq of sampleRfqs) {
    await prisma.rfqRequest.upsert({
      where: { referenceId: rfq.referenceId },
      update: {},
      create: rfq,
    });
  }

  // 5. Seed the 7 Official SINDEAN RBAC User Accounts (scrypt-hashed Demo@1234 for dev/preview ONLY)
  // P0-2: the published `Demo@1234` credential is refused in any production / enforced-auth
  // environment — an explicit, strong SINDEAN_DEMO_PASSWORD must be supplied instead.
  const seedLockedDown =
    process.env.NODE_ENV === "production" ||
    ["1", "true", "yes", "on"].includes(
      (process.env.SINDEAN_ENFORCE_AUTH ?? "").trim().toLowerCase()
    );
  const configuredSeedPassword = process.env.SINDEAN_DEMO_PASSWORD?.trim();
  if (
    seedLockedDown &&
    (!configuredSeedPassword ||
      configuredSeedPassword.length < 12 ||
      configuredSeedPassword.toLowerCase() === "demo@1234")
  ) {
    throw new Error(
      "SEED_PASSWORD_MISCONFIGURED: In production/enforced-auth environments set a unique SINDEAN_DEMO_PASSWORD (>= 12 chars, not Demo@1234) before seeding accounts."
    );
  }
  const defaultSeedPassword = configuredSeedPassword || "Demo@1234";
  for (const roleDef of SINDEAN_ROLES_LIST) {
    const normalizedPhone = `+966${roleDef.demoPhoneLocal.slice(1)}`;
    const existingUser = await prisma.user.findUnique({
      where: { email: roleDef.demoEmail },
    });
    if (!existingUser) {
      await prisma.user.create({
        data: {
          email: roleDef.demoEmail,
          phone: normalizedPhone,
          fullName: roleDef.demoUserName,
          organization: roleDef.demoOrganization,
          role: roleDef.prismaRole as UserRole,
          passwordHash: hashPassword(defaultSeedPassword),
          isActive: true,
        },
      });
    }
  }

  // 6. Seed Executive Command Center Data (ORD-2026-0042, DR-000481..000492, Stations, Inventory, Payments)
  await seedExecutiveDashboardData(prisma);

  // 7. Seed CPQ Configurator Data (Customer Directory, Starter Door Templates, Initial Draft)
  await seedConfiguratorData(prisma);

  // 8. Seed Screen 24 Manufacturing Work Orders, Warehouse Stock & Canonical Scenarios
  await seedWorkOrdersData(prisma);

  // 9. Seed Screen 05 Managed Orders & Default Saved Views
  await seedManagedOrdersData(prisma);

  // 10. Seed Screen 06 Order 360° Detail Records (ORD-2026-0042, ORD-2026-0046, ORD-2026-0053)
  await seedOrderDetailData(prisma);

  // 11. Seed Screen 07 Order Review & Approval Workspace (7 Canonical Scenarios + BOM Stock)
  await seedApprovalData(prisma);

  // 12. Seed Screen 08 Engineering Change Management & Revision Control (ORD-2026-0042 + ORD-2026-0052)
  await seedRevisionsData(prisma);

  // 13. Seed Screen 15 Payments, Collections & Receivables Control Center (/payments)
  await seedPaymentsData(prisma);

  // 14. Seed Screen 16 Delivery Permit, Dispatch & Field Handover (/delivery)
  await seedDeliveryData(prisma);

  // 15. Seed Screen 18 Identity, Users, Roles & Access Management Center (/users)
  await seedIamUsersData(prisma);

  // 16. Seed Screen 25 Workflow Control Center & Process Orchestration (/workflow)
  await seedWorkflowData(prisma);

  // 17. Seed Screen 24-settings Factory General Settings & System Configuration (/settings)
  await seedFactorySettingsData(prisma);

  console.log("SINDEAN PostgreSQL ERP/MES seeding completed successfully!");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
