import { Prisma, type PrismaClient } from "@prisma/client";
import { ACTIVE_DRIVER_ID, ACTIVE_DRIVER_NAME } from "../src/domain/delivery/config";

export async function seedDeliveryData(
  prisma: PrismaClient,
  forceResetDemo = false
): Promise<void> {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  const hoursAhead = (h: number) => new Date(now.getTime() + h * 3_600_000);
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

  if (forceResetDemo) {
    await prisma.$transaction([
      prisma.deliveryAuditEvent.deleteMany({
        where: { source: { in: ["SEEDED", "LIVE"] } },
      }),
      prisma.deliveryPermitRecord.deleteMany({
        where: { source: { in: ["SEEDED", "LIVE", "IMPORTED_JSON"] } },
      }),
      prisma.deliveryFleetDriver.deleteMany({
        where: { source: { in: ["SEEDED"] } },
      }),
    ]);

    // Also restore FinanceOrderAccount statuses for ORD-2026-0063/0068/0069 if modified during live delivery tests
    await prisma.financeOrderAccount
      .updateMany({
        where: { orderCode: { in: ["ORD-2026-0063", "ORD-2026-0068", "ORD-2026-0069"] } },
        data: { orderStatus: "READY" },
      })
      .catch(() => undefined);
  }

  // ---------------------------------------------------------------------------
  // 1. Seed SINDEAN Fleet Drivers
  // ---------------------------------------------------------------------------
  const drivers = [
    {
      driverId: ACTIVE_DRIVER_ID,
      fullName: ACTIVE_DRIVER_NAME,
      mobile: "+966552104488",
      vehiclePlate: "أ ب ج 4821",
      vehicleModelAr: "شاحنة سنديان المغلقة #02 (إيسوزو 7 طن)",
      capacityDoors: 36,
      regionAr: "الرياض والمنطقة الوسطى",
      isActive: true,
      source: "SEEDED",
    },
    {
      driverId: "DRV-02",
      fullName: "ف. فهد القحطاني",
      mobile: "+966558903312",
      vehiclePlate: "د هـ و 7190",
      vehicleModelAr: "شاحنة سنديان المغلقة #04 (هينو 10 طن)",
      capacityDoors: 48,
      regionAr: "جدة والمنطقة الغربية",
      isActive: true,
      source: "SEEDED",
    },
    {
      driverId: "DRV-03",
      fullName: "ف. تركي الدوسري",
      mobile: "+966541189920",
      vehiclePlate: "ح ط ي 2945",
      vehicleModelAr: "فان توصيل سريع #01 (للطلبات السكنية)",
      capacityDoors: 16,
      regionAr: "الدمام والخبر والمنطقة الشرقية",
      isActive: true,
      source: "SEEDED",
    },
  ];

  await Promise.all(
    drivers.map((d) =>
      prisma.deliveryFleetDriver.upsert({
        where: { driverId: d.driverId },
        update: forceResetDemo ? d : {},
        create: d,
      })
    )
  );

  // ---------------------------------------------------------------------------
  // 2. Ensure Live ProductionBoardDoor rows exist for ORD-2026-0068 (4 ready undelivered)
  //    and ORD-2026-0069 (4 ready undelivered) so Field Handover visibly flips delivered=true
  //    on real ProductionBoardDoor records!
  // ---------------------------------------------------------------------------
  const deliveryShowcaseDoors = [
    ...["DR-000681", "DR-000682", "DR-000683", "DR-000684"].map((doorCode) => ({
      doorCode,
      orderCode: "ORD-2026-0068",
      lineId: "LN-01",
      customerName: "شركة تلال النرجس للتطوير",
      distributorName: null,
      salesRepName: "خالد العتيبي",
      modelCode: "FLAT",
      colorCode: "light_oak",
      colorNameAr: "بلوط فاتح",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      locationKind: "ready",
      locationStation: null,
      qualityStatus: "PASSED",
      delivered: false,
      eventsJson: [] as unknown as Prisma.InputJsonValue,
      qualityRecordsJson: [] as unknown as Prisma.InputJsonValue,
      source: "SEEDED",
    })),
    ...["DR-000691", "DR-000692", "DR-000693", "DR-000694"].map((doorCode) => ({
      doorCode,
      orderCode: "ORD-2026-0069",
      lineId: "LN-01",
      customerName: "فيلا د. ناصر العبدالكريم",
      distributorName: null,
      salesRepName: "خالد العتيبي",
      modelCode: "LINE-H",
      colorCode: "natural_teak",
      colorNameAr: "ساج طبيعي",
      widthMm: 950,
      heightMm: 2200,
      wallThicknessMm: 180,
      locationKind: "ready",
      locationStation: null,
      qualityStatus: "PASSED",
      delivered: false,
      eventsJson: [] as unknown as Prisma.InputJsonValue,
      qualityRecordsJson: [] as unknown as Prisma.InputJsonValue,
      source: "SEEDED",
    })),
    ...["DR-000701", "DR-000702", "DR-000703"].map((doorCode) => ({
      doorCode,
      orderCode: "ORD-2026-0070",
      lineId: "LN-01",
      customerName: "مجمع الياسمين السكني",
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "سعد القحطاني",
      modelCode: "GLASS-S",
      colorCode: "snow_white",
      colorNameAr: "أبيض ثلجي",
      widthMm: 900,
      heightMm: 2100,
      wallThicknessMm: 150,
      locationKind: "delivered",
      locationStation: null,
      qualityStatus: "PASSED",
      delivered: true, // Strictly delivered -> NEVER locationKind="ready" and excluded from active Production Board!
      eventsJson: [] as unknown as Prisma.InputJsonValue,
      qualityRecordsJson: [] as unknown as Prisma.InputJsonValue,
      source: "SEEDED",
    })),
  ];

  await Promise.all(
    deliveryShowcaseDoors.map((door) =>
      prisma.productionBoardDoor.upsert({
        where: { doorCode: door.doorCode },
        update: forceResetDemo
          ? {
              delivered: door.delivered,
              locationKind: door.locationKind,
              locationStation: door.locationStation,
              qualityStatus: "PASSED",
            }
          : {},
        create: door,
      })
    )
  );

  // ---------------------------------------------------------------------------
  // 3. Seed 3 Canonical Delivery Permits across Lifecycle Stages:
  //    - DP-2026-0041 (ORD-2026-0068): LOADING (2/4 doors QR-scanned, ready to finish & dispatch)
  //    - DP-2026-0040 (ORD-2026-0069): DISPATCHED (In Transit with DRV-01, ready for Field Handover!)
  //    - DP-2026-0039 (ORD-2026-0070): DELIVERED (Completed with POD & Warranty Activated)
  // ---------------------------------------------------------------------------
  const permits = [
    {
      permitCode: "DP-2026-0041",
      orderCode: "ORD-2026-0068",
      customerName: "شركة تلال النرجس للتطوير",
      distributorName: null,
      billingPartyName: "شركة تلال النرجس للتطوير",
      city: "الرياض",
      siteAddress: "حي النرجس — طريق الملك سلمان، بوابة المشروع رقم 2",
      recipientContactName: "م. بندر السبيعي",
      recipientMobile: "+966509981144",
      status: "LOADING",
      totalDoors: 4,
      doorCodesJson: [
        "DR-000681",
        "DR-000682",
        "DR-000683",
        "DR-000684",
      ] as unknown as Prisma.InputJsonValue,
      scannedDoorCodesJson: [
        "DR-000681",
        "DR-000682",
      ] as unknown as Prisma.InputJsonValue,
      approvedTotalHalala: 860000,
      confirmedPaidHalalaSnapshot: 860000,
      unpaidBalanceHalalaSnapshot: 0,
      issuedBy: "أ. طلال الحربي",
      issuedByRole: "مسؤول التسليم والشحن",
      issuedAt: hoursAgo(5),
      shipmentCode: null,
      driverId: null,
      driverName: null,
      vehiclePlate: null,
      scheduledDispatchAt: hoursAhead(3),
      dispatchedBy: null,
      dispatchedAt: null,
      etaAt: null,
      deliveredAt: null,
      handoverRecipientName: null,
      handoverRecipientIdLast4: null,
      handoverRecipientMobile: null,
      handoverSignatureName: null,
      handoverConditionOk: true,
      handoverNotesAr: null,
      podPhotoMetadataJson: Prisma.JsonNull,
      warrantyActivatedAt: null,
      exceptionReasonCode: null,
      exceptionNotesAr: null,
      exceptionReportedAt: null,
      source: "SEEDED",
    },
    {
      permitCode: "DP-2026-0040",
      orderCode: "ORD-2026-0069",
      customerName: "فيلا د. ناصر العبدالكريم",
      distributorName: null,
      billingPartyName: "فيلا د. ناصر العبدالكريم",
      city: "الرياض",
      siteAddress: "حي حطين النموذجي — شارع الأمير محمد بن سلمان، فيلا 18",
      recipientContactName: "د. ناصر العبدالكريم",
      recipientMobile: "+966553318870",
      status: "DISPATCHED",
      totalDoors: 4,
      doorCodesJson: [
        "DR-000691",
        "DR-000692",
        "DR-000693",
        "DR-000694",
      ] as unknown as Prisma.InputJsonValue,
      scannedDoorCodesJson: [
        "DR-000691",
        "DR-000692",
        "DR-000693",
        "DR-000694",
      ] as unknown as Prisma.InputJsonValue,
      approvedTotalHalala: 920000,
      confirmedPaidHalalaSnapshot: 920000,
      unpaidBalanceHalalaSnapshot: 0,
      issuedBy: "أ. طلال الحربي",
      issuedByRole: "مسؤول التسليم والشحن",
      issuedAt: hoursAgo(8),
      shipmentCode: "SHP-2026-0018",
      driverId: ACTIVE_DRIVER_ID,
      driverName: ACTIVE_DRIVER_NAME,
      vehiclePlate: "أ ب ج 4821",
      scheduledDispatchAt: hoursAgo(3),
      dispatchedBy: "أ. طلال الحربي",
      dispatchedAt: hoursAgo(2),
      etaAt: hoursAhead(1),
      deliveredAt: null,
      handoverRecipientName: null,
      handoverRecipientIdLast4: null,
      handoverRecipientMobile: null,
      handoverSignatureName: null,
      handoverConditionOk: true,
      handoverNotesAr: null,
      podPhotoMetadataJson: Prisma.JsonNull,
      warrantyActivatedAt: null,
      exceptionReasonCode: null,
      exceptionNotesAr: null,
      exceptionReportedAt: null,
      source: "SEEDED",
    },
    {
      permitCode: "DP-2026-0039",
      orderCode: "ORD-2026-0070",
      customerName: "مجمع الياسمين السكني",
      distributorName: "معرض الأبواب الحديثة — جدة",
      billingPartyName: "معرض الأبواب الحديثة — جدة",
      city: "جدة",
      siteAddress: "حي الشاطئ — مستودع معرض الأبواب الحديثة الرئيسي",
      recipientContactName: "أ. مازن باعشن",
      recipientMobile: "+966559012340",
      status: "DELIVERED",
      totalDoors: 3,
      doorCodesJson: [
        "DR-000701",
        "DR-000702",
        "DR-000703",
      ] as unknown as Prisma.InputJsonValue,
      scannedDoorCodesJson: [
        "DR-000701",
        "DR-000702",
        "DR-000703",
      ] as unknown as Prisma.InputJsonValue,
      approvedTotalHalala: 690000,
      confirmedPaidHalalaSnapshot: 690000,
      unpaidBalanceHalalaSnapshot: 0,
      issuedBy: "م. عبدالكريم السديري",
      issuedByRole: "مدير المصنع",
      issuedAt: daysAgo(2),
      shipmentCode: "SHP-2026-0017",
      driverId: "DRV-02",
      driverName: "ف. فهد القحطاني",
      vehiclePlate: "د هـ و 7190",
      scheduledDispatchAt: daysAgo(2),
      dispatchedBy: "أ. طلال الحربي",
      dispatchedAt: daysAgo(1),
      etaAt: daysAgo(1),
      deliveredAt: hoursAgo(18),
      handoverRecipientName: "أ. مازن باعشن",
      handoverRecipientIdLast4: "4912",
      handoverRecipientMobile: "+966559012340",
      handoverSignatureName: "مازن باعشن — مفوض معرض الأبواب الحديثة",
      handoverConditionOk: true,
      handoverNotesAr: "تم استلام الأبواب الثلاثة بحالة ممتازة ومطابقة لملصقات QR مع تفعيل الضمان.",
      podPhotoMetadataJson: Prisma.JsonNull,
      warrantyActivatedAt: hoursAgo(18),
      exceptionReasonCode: null,
      exceptionNotesAr: null,
      exceptionReportedAt: null,
      source: "SEEDED",
    },
  ];

  await Promise.all(
    permits.map((p) =>
      prisma.deliveryPermitRecord.upsert({
        where: { permitCode: p.permitCode },
        update: forceResetDemo ? p : {},
        create: p,
      })
    )
  );

  // ---------------------------------------------------------------------------
  // 4. Seed Delivery Audit Events
  // ---------------------------------------------------------------------------
  const events = [
    {
      eventId: "DAUD-2026-0001",
      eventType: "HANDOVER_COMPLETED",
      permitCode: "DP-2026-0039",
      orderCode: "ORD-2026-0070",
      doorCode: null,
      actorId: "DRV-02",
      actorName: "ف. فهد القحطاني",
      actorRole: "سائق التوصيل الميداني",
      previousState: "DISPATCHED",
      nextState: "DELIVERED",
      reasonAr:
        "اكتمال التسليم الميداني وتوقيع المستلم أ. مازن باعشن (3 أبواب) وإخراج الوحدات من لوحة الإنتاج النشطة.",
      occurredAt: hoursAgo(18),
      source: "SEEDED",
    },
    {
      eventId: "DAUD-2026-0002",
      eventType: "PERMIT_ISSUED",
      permitCode: "DP-2026-0040",
      orderCode: "ORD-2026-0069",
      doorCode: null,
      actorId: "usr-delivery-talal",
      actorName: "أ. طلال الحربي",
      actorRole: "مسؤول التسليم والشحن",
      previousState: "ELIGIBLE",
      nextState: "PERMIT_ISSUED",
      reasonAr: "إصدار إذن تسليم موثق بعد التحقق من جاهزية 4/4 أبواب واجتياز الجودة ورصيد 0.00 ر.س.",
      occurredAt: hoursAgo(8),
      source: "SEEDED",
    },
    {
      eventId: "DAUD-2026-0003",
      eventType: "SHIPMENT_DISPATCHED",
      permitCode: "DP-2026-0040",
      orderCode: "ORD-2026-0069",
      doorCode: null,
      actorId: "usr-delivery-talal",
      actorName: "أ. طلال الحربي",
      actorRole: "مسؤول التسليم والشحن",
      previousState: "LOADING",
      nextState: "DISPATCHED",
      reasonAr: "انطلاق الشحنة SHP-2026-0018 بعد مسح 4/4 أبواب مع السائق ف. محمد الزهراني (أ ب ج 4821).",
      occurredAt: hoursAgo(2),
      source: "SEEDED",
    },
    {
      eventId: "DAUD-2026-0004",
      eventType: "LOADING_DOOR_SCANNED",
      permitCode: "DP-2026-0041",
      orderCode: "ORD-2026-0068",
      doorCode: "DR-000682",
      actorId: "usr-wh-fahad",
      actorName: "أ. فهد المطيري",
      actorRole: "مسؤول المستودع والتحميل",
      previousState: "PERMIT_ISSUED",
      nextState: "LOADING",
      reasonAr: "تم مسح تحميل الباب DR-000682 عبر QR (2 من 4 أبواب محمّلة).",
      occurredAt: hoursAgo(1),
      source: "SEEDED",
    },
  ];

  await Promise.all(
    events.map((ev) =>
      prisma.deliveryAuditEvent.upsert({
        where: { eventId: ev.eventId },
        update: forceResetDemo ? ev : {},
        create: ev,
      })
    )
  );
}
