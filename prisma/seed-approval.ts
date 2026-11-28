import type { PrismaClient } from "@prisma/client";
import { CPQ_VAT_RATE } from "../src/domain/cpq/config";
import type {
  ApprovalLineItem,
  ApprovalMaterialStockDto,
  ApprovalOrderDto,
} from "../src/domain/approval/types";

export const SEEDED_APPROVAL_MATERIALS: ApprovalMaterialStockDto[] = [
  {
    materialCode: "MAT-LOCK-STD",
    nameAr: "أقفال أبواب WPC قياسية",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0,
    physicalStock: 140,
    reservedOtherOrders: 40, // Available = 100 >= 20
  },
  {
    materialCode: "MAT-HINGE-HD",
    nameAr: "مفصلات فولاذية ثقيلة (4 لكل باب)",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0,
    physicalStock: 500,
    reservedOtherOrders: 120, // Available = 380 >= 80
  },
  {
    materialCode: "MAT-ARCH-WPC",
    nameAr: "براويز WPC قياسية (5 قطع لكل باب)",
    unitAr: "قطعة",
    isPieceUnit: true,
    wasteRate: 0.08, // 8% waste -> 100 base + 8 waste = 108 pcs on 20 doors
    physicalStock: 150,
    reservedOtherOrders: 60, // Available = 90 -> EXACT 18-pc shortage on ORD-2026-0051 (108 - 90 = 18)!
  },
  {
    materialCode: "MAT-RUBBER-SEAL",
    nameAr: "ربر عزل صوتي ورطوبة (6 أمتار لكل باب)",
    unitAr: "متر",
    isPieceUnit: false,
    wasteRate: 0.05, // 5% waste -> 120m base + 6m waste = 126m on 20 doors
    physicalStock: 350,
    reservedOtherOrders: 100, // Available = 250m >= 126m
  },
];

function calcPaymentTotals(lines: ApprovalLineItem[], requiredPct = 0.3) {
  const subtotalHalala = lines.reduce((s, l) => s + l.lineTotalHalala, 0);
  const vatHalala = Math.round(subtotalHalala * CPQ_VAT_RATE);
  const totalHalala = subtotalHalala + vatHalala;
  const requiredDepositHalala = Math.round(totalHalala * requiredPct);
  return { subtotalHalala, vatHalala, totalHalala, requiredDepositHalala };
}

export function buildSeededApprovalOrders(now: Date = new Date()): ApprovalOrderDto[] {
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

  // 1. SCENARIO 4 — ORD-2026-0051 (20 doors, exact 18-pc architrave shortage, AWAITING_APPROVAL)
  const lines51: ApprovalLineItem[] = [
    {
      lineId: "LN-01",
      quantity: 12,
      locationNote: "أجنحة الفلل 1–4 — غرف النوم الرئيسية",
      notes: "مثال مرجعي (20 باباً إجمالاً) لاختبار BOM وفحص نقص البراويز.",
      unitTotalHalala: 175000,
      lineTotalHalala: 2100000,
      configuration: {
        leafType: "single",
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "light_oak",
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
    {
      lineId: "LN-02",
      quantity: 8,
      locationNote: "المجالس والصالات — الدور الأرضي",
      notes: "براويز جهتين + مفصلات ثقيلة (4 لكل باب).",
      unitTotalHalala: 192000,
      lineTotalHalala: 1536000,
      configuration: {
        leafType: "single",
        openingWidthMm: 1000,
        openingHeightMm: 2200,
        wallThicknessMm: 180,
        model: "LINE-H",
        color: "natural_teak",
        hingeSide: "left",
        swingDirection: "pull",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "privacy",
      },
    },
  ];
  const fin51 = calcPaymentTotals(lines51);

  // 2. SCENARIO 3 — ORD-2026-0054 (10 doors, ALL materials available + 1150mm near-max warning, AWAITING_APPROVAL)
  const lines54: ApprovalLineItem[] = [
    {
      lineId: "LN-01",
      quantity: 6,
      locationNote: "مكاتب الدور الرابع — برج رواسي",
      notes: "مقاسات معتمدة ومطابقة تماماً للمخزون.",
      unitTotalHalala: 175000,
      lineTotalHalala: 1050000,
      configuration: {
        leafType: "single",
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "snow_white",
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
    {
      lineId: "LN-02",
      quantity: 4,
      locationNote: "قاعات الاجتماعات — عرض واسع 1150 مم",
      notes: "عرض 1150 مم قريب من الحد الأقصى المرجعي (1200 مم) لإظهار تحذير المقاس غير المعتاد.",
      unitTotalHalala: 198000,
      lineTotalHalala: 792000,
      configuration: {
        leafType: "single",
        openingWidthMm: 1150, // Triggers WIDTH_NEAR_LIMIT warning (> 1120mm)!
        openingHeightMm: 2100,
        wallThicknessMm: 160,
        model: "LINE-H",
        color: "natural_teak",
        hingeSide: "left",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
  ];
  const fin54 = calcPaymentTotals(lines54);

  // 3. SCENARIO 1 — ORD-2026-0055 (SUBMITTED, 8 valid doors, ready for Coordinator Start Review -> Forward)
  const lines55: ApprovalLineItem[] = [
    {
      lineId: "LN-01",
      quantity: 5,
      locationNote: "العيادات الداخلية — الطابق الثاني",
      notes: "توريد عاجل ضمن توسعة المجمع.",
      unitTotalHalala: 176000,
      lineTotalHalala: 880000,
      configuration: {
        leafType: "single",
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "snow_white",
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "privacy",
      },
    },
    {
      lineId: "LN-02",
      quantity: 3,
      locationNote: "مكاتب الاستقبال — زجاج مصنفر",
      notes: "زجاج أمان مصنفر + لون أبيض ثلجي متوافق.",
      unitTotalHalala: 205000,
      lineTotalHalala: 615000,
      configuration: {
        leafType: "single",
        openingWidthMm: 950,
        openingHeightMm: 2150,
        wallThicknessMm: 150,
        model: "GLASS-S",
        color: "snow_white",
        hingeSide: "left",
        swingDirection: "pull",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
  ];
  const fin55 = calcPaymentTotals(lines55);

  // 4. SCENARIO 2 & 7 — ORD-2026-0056 (IN_REVIEW, Blocking Technical Errors: 1300mm width + dark_walnut GLASS-S!)
  const lines56: ApprovalLineItem[] = [
    {
      lineId: "LN-01",
      quantity: 4,
      locationNote: "مدخل الصالة الرئيسية — عرض 1300 مم (خطأ مانع)",
      notes: "مقاس 1300 مم يتجاوز الحد الأقصى للضلفة الواحدة (1200 مم).",
      unitTotalHalala: 185000,
      lineTotalHalala: 740000,
      configuration: {
        leafType: "single",
        openingWidthMm: 1300, // BLOCKING ERROR!
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "light_oak",
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
    {
      lineId: "LN-02",
      quantity: 3,
      locationNote: "مداخل المكاتب — جوز داكن + زجاج (تعارض مانع)",
      notes: "لون الجوز الداكن غير متوافق مع موديل GLASS-S.",
      unitTotalHalala: 210000,
      lineTotalHalala: 630000,
      configuration: {
        leafType: "single",
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "GLASS-S",
        color: "dark_walnut", // BLOCKING ERROR (MODEL_COLOR_INCOMPATIBLE)!
        hingeSide: "left",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
  ];
  const fin56 = calcPaymentTotals(lines56);

  // 5. SCENARIO 6 — ORD-2026-0057 (AWAITING_APPROVAL, 6 valid doors + unconfirmed cash_with_rep 5,000 SAR!)
  const lines57: ApprovalLineItem[] = [
    {
      lineId: "LN-01",
      quantity: 6,
      locationNote: "أجنحة فيلا سكنية — حي الياسمين",
      notes: "يوجد تحصيل نقدي مسجل مع المندوب بانتظار تأكيد مدير المصنع.",
      unitTotalHalala: 180000,
      lineTotalHalala: 1080000,
      configuration: {
        leafType: "single",
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "light_oak",
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
  ];
  const fin57 = calcPaymentTotals(lines57);

  // 6. SCENARIO 5 — ORD-2026-0058 (AWAITING_APPROVAL, 5 valid doors ready for Reject test)
  const lines58: ApprovalLineItem[] = [
    {
      lineId: "LN-01",
      quantity: 5,
      locationNote: "مكاتب إدارية — طلب خاص للمراجعة الإدارية",
      notes: "ملاحظة: العميل طلب استثناء شروط التسليم المعتمدة.",
      unitTotalHalala: 175000,
      lineTotalHalala: 875000,
      configuration: {
        leafType: "single",
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "snow_white",
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
  ];
  const fin58 = calcPaymentTotals(lines58);

  // 7. SCENARIO 8 — ORD-2026-0059 (ALREADY APPROVED — Duplicate Approval Guard!)
  const lines59: ApprovalLineItem[] = [
    {
      lineId: "LN-01",
      quantity: 4,
      locationNote: "شقق سكنية — قمم الرياض",
      notes: "معتمد مسبقاً لاختبار منع الاعتماد المتكرر وتكرار أرقام الأبواب.",
      unitTotalHalala: 175000,
      lineTotalHalala: 700000,
      configuration: {
        leafType: "single",
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "light_oak",
        hingeSide: "right",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
  ];
  const fin59 = calcPaymentTotals(lines59);

  return [
    {
      orderCode: "ORD-2026-0051",
      status: "AWAITING_APPROVAL",
      priority: "urgent",
      scenarioTag: "SCENARIO_4_20_DOORS_SHORTAGE",
      customer: {
        name: "شركة منازل نجد للتطوير العقاري",
        mobile: "0552104488",
        city: "الرياض",
        address: "حي النرجس — طريق أنس بن مالك، مشروع نجد 9",
        projectName: "فلل منازل نجد — المرحلة الثالثة (مثال 20 باباً)",
      },
      distributorName: "دار الأناقة للمشاريع — الرياض",
      salesRepName: "خالد العتيبي",
      assignedCoordinatorName: "أ. ريم الشهري",
      orderCreatedAt: daysAgo(4),
      submittedAt: daysAgo(3),
      enteredQueueAt: hoursAgo(38), // Oldest in manager queue!
      plannedDeliveryAt: daysAhead(12),
      lines: lines51,
      paymentSummary: {
        ...fin51,
        payments: [
          {
            paymentRef: "PAY-2026-0051-01",
            amountHalala: 1500000, // 15,000 SAR CONFIRMED
            method: "bank_transfer",
            methodLabelAr: "تحويل بنكي (مصرف الراجحي)",
            status: "CONFIRMED",
            recordedAt: daysAgo(3),
            recordedBy: "خالد العتيبي",
            repName: "خالد العتيبي",
            receiptFileName: "najd-transfer-15000.pdf",
            notesAr: "دفعة مقدمة مؤكدة ومطابقة لكشف الحساب.",
          },
        ],
      },
      reviewRecord: {
        reviewId: "REV-0051-01",
        reviewerName: "أ. ريم الشهري",
        startedAt: hoursAgo(44),
        completedAt: hoursAgo(38),
        decision: "FORWARDED_TO_APPROVAL",
        notesAr: "تمت مراجعة جميع المقاسات الـ 20 والتأكد من خلوها من الأخطاء المانعة.",
        coordinatorNoteForManagerAr:
          "يوجد عجز متوقع 18 قطعة من براويز WPC (108 مطلوبة مقابل 90 متاحة). يُوصى بالاعتماد مع تسجيل النقص وطلب التوريد التكميلي.",
        correctionAffectedLines: [],
        correctionIssueTypeAr: null,
        correctionReasonAr: null,
      },
      approvalRecord: null,
      approvedSnapshot: null,
      generatedDoors: null,
      materialAllocations: null,
      materialIssueOrder: null,
      shortageRecords: null,
      attachments: [
        {
          id: "ATT-051-01",
          fileName: "najd-20doors-laser-sheet.pdf",
          kindAr: "كشف قياسات الليزر الميداني",
          sizeBytes: 1_180_000,
          addedAt: daysAgo(3),
          addedBy: "خالد العتيبي",
          lineId: null,
        },
        {
          id: "ATT-051-02",
          fileName: "najd-transfer-15000.pdf",
          kindAr: "إيصال التحويل البنكي",
          sizeBytes: 342_000,
          addedAt: daysAgo(3),
          addedBy: "خالد العتيبي",
          lineId: null,
        },
      ],
      auditEvents: [
        {
          eventId: "AUD-051-02",
          action: "FORWARDED_TO_APPROVAL",
          orderCode: "ORD-2026-0051",
          actorName: "أ. ريم الشهري",
          actorRoleAr: "منسق الطلبات",
          occurredAt: hoursAgo(38),
          titleAr: "إحالة الطلب ORD-2026-0051 إلى مدير المصنع للاعتماد",
          descriptionAr: "اكتمال المراجعة الفنية لعدد 20 باباً مع تنبيه بوجود عجز 18 قطعة براويز.",
          beforeStatus: "IN_REVIEW",
          afterStatus: "AWAITING_APPROVAL",
          reasonOrNoteAr: "جاهز لقرار الاعتماد مع تسجيل النقص.",
        },
        {
          eventId: "AUD-051-01",
          action: "ORDER_RECEIVED",
          orderCode: "ORD-2026-0051",
          actorName: "خالد العتيبي",
          actorRoleAr: "مندوب المبيعات",
          occurredAt: daysAgo(3),
          titleAr: "استلام الطلب التجريبي ORD-2026-0051 (20 باباً)",
          descriptionAr: "تم إرسال الطلب من الشاشة 04 للمراجعة الفنية والاعتماد.",
          beforeStatus: null,
          afterStatus: "SUBMITTED",
          reasonOrNoteAr: null,
        },
      ],
    },

    {
      orderCode: "ORD-2026-0054",
      status: "AWAITING_APPROVAL",
      priority: "high",
      scenarioTag: "SCENARIO_3_CLEAN_APPROVAL",
      customer: {
        name: "مؤسسة رواسي الخليج للمقاولات",
        mobile: "0508823311",
        city: "الدمام",
        address: "حي الشاطئ — طريق الأمير محمد بن فهد",
        projectName: "برج رواسي الإداري — الدور الرابع",
      },
      distributorName: "معرض الخليج للأبواب — الدمام",
      salesRepName: "سعد القحطاني",
      assignedCoordinatorName: "أ. ريم الشهري",
      orderCreatedAt: daysAgo(3),
      submittedAt: daysAgo(2),
      enteredQueueAt: hoursAgo(26),
      plannedDeliveryAt: daysAhead(9),
      lines: lines54,
      paymentSummary: {
        ...fin54,
        payments: [
          {
            paymentRef: "PAY-2026-0054-01",
            amountHalala: 800000, // 8,000 SAR CONFIRMED
            method: "bank_transfer",
            methodLabelAr: "تحويل بنكي (البنك الأهلي)",
            status: "CONFIRMED",
            recordedAt: daysAgo(2),
            recordedBy: "سعد القحطاني",
            repName: "سعد القحطاني",
            receiptFileName: "rawasi-transfer-8000.pdf",
            notesAr: "تم التحقق من وصول التحويل البنكي.",
          },
        ],
      },
      reviewRecord: {
        reviewId: "REV-0054-01",
        reviewerName: "أ. ريم الشهري",
        startedAt: hoursAgo(30),
        completedAt: hoursAgo(26),
        decision: "FORWARDED_TO_APPROVAL",
        notesAr: "جميع المواد متوفرة بالكامل (10 أبواب). يوجد تحذير مقاس عريض 1150 مم في LN-02.",
        coordinatorNoteForManagerAr:
          "المواد متوفرة 100% دون نقص. يرجى الإقرار بملاحظة عرض 1150 مم في البند LN-02 عند الاعتماد.",
        correctionAffectedLines: [],
        correctionIssueTypeAr: null,
        correctionReasonAr: null,
      },
      approvalRecord: null,
      approvedSnapshot: null,
      generatedDoors: null,
      materialAllocations: null,
      materialIssueOrder: null,
      shortageRecords: null,
      attachments: [
        {
          id: "ATT-054-01",
          fileName: "rawasi-floor4-cad.pdf",
          kindAr: "مخطط الفتحات المعتمد",
          sizeBytes: 940_000,
          addedAt: daysAgo(2),
          addedBy: "سعد القحطاني",
          lineId: "LN-02",
        },
      ],
      auditEvents: [
        {
          eventId: "AUD-054-02",
          action: "FORWARDED_TO_APPROVAL",
          orderCode: "ORD-2026-0054",
          actorName: "أ. ريم الشهري",
          actorRoleAr: "منسق الطلبات",
          occurredAt: hoursAgo(26),
          titleAr: "إحالة الطلب ORD-2026-0054 للاعتماد",
          descriptionAr: "اكتملت المراجعة الفنية والمواد متوفرة بالكامل.",
          beforeStatus: "IN_REVIEW",
          afterStatus: "AWAITING_APPROVAL",
          reasonOrNoteAr: "تنبيه مقاس عريض 1150 مم فقط (غير مانع).",
        },
      ],
    },

    {
      orderCode: "ORD-2026-0055",
      status: "SUBMITTED",
      priority: "high",
      scenarioTag: "SCENARIO_1_COORDINATOR_REVIEW",
      customer: {
        name: "مجمع اليمامة الطبي التخصصي",
        mobile: "0543319900",
        city: "الرياض",
        address: "حي الملز — شارع صلاح الدين الأيوبي",
        projectName: "توسعة العيادات التخصصية — الطابق الثاني",
      },
      distributorName: "دار الأناقة للمشاريع — الرياض",
      salesRepName: "خالد العتيبي",
      assignedCoordinatorName: "أ. ريم الشهري",
      orderCreatedAt: daysAgo(2),
      submittedAt: hoursAgo(20),
      enteredQueueAt: hoursAgo(20),
      plannedDeliveryAt: daysAhead(14),
      lines: lines55,
      paymentSummary: {
        ...fin55,
        payments: [
          {
            paymentRef: "PAY-2026-0055-01",
            amountHalala: 600000,
            method: "bank_transfer",
            methodLabelAr: "تحويل بنكي",
            status: "CONFIRMED",
            recordedAt: hoursAgo(20),
            recordedBy: "خالد العتيبي",
            repName: "خالد العتيبي",
            receiptFileName: "yamamah-deposit-6000.pdf",
            notesAr: "دفعة مقدمة مؤكدة.",
          },
        ],
      },
      reviewRecord: null,
      approvalRecord: null,
      approvedSnapshot: null,
      generatedDoors: null,
      materialAllocations: null,
      materialIssueOrder: null,
      shortageRecords: null,
      attachments: [
        {
          id: "ATT-055-01",
          fileName: "yamamah-clinics-doors.pdf",
          kindAr: "جدول أبواب العيادات",
          sizeBytes: 620_000,
          addedAt: hoursAgo(20),
          addedBy: "خالد العتيبي",
          lineId: null,
        },
      ],
      auditEvents: [
        {
          eventId: "AUD-055-01",
          action: "ORDER_RECEIVED",
          orderCode: "ORD-2026-0055",
          actorName: "خالد العتيبي",
          actorRoleAr: "مندوب المبيعات",
          occurredAt: hoursAgo(20),
          titleAr: "استلام طلب جديد ORD-2026-0055 بانتظار بدء مراجعة المنسق",
          descriptionAr: "طلب مرسل (8 أبواب صالحة) يحتاج بدء المراجعة الفنية من منسق الطلبات.",
          beforeStatus: null,
          afterStatus: "SUBMITTED",
          reasonOrNoteAr: null,
        },
      ],
    },

    {
      orderCode: "ORD-2026-0056",
      status: "IN_REVIEW",
      priority: "urgent",
      scenarioTag: "SCENARIO_2_7_BLOCKING_ERRORS",
      customer: {
        name: "شركة أفق الغربية التجارية",
        mobile: "0559012233",
        city: "جدة",
        address: "حي الحمراء — شارع فلسطين",
        projectName: "مقر شركة أفق الإداري — جدة",
      },
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "خالد العتيبي",
      assignedCoordinatorName: "أ. ريم الشهري",
      orderCreatedAt: daysAgo(2),
      submittedAt: hoursAgo(18),
      enteredQueueAt: hoursAgo(16),
      plannedDeliveryAt: daysAhead(11),
      lines: lines56,
      paymentSummary: {
        ...fin56,
        payments: [],
      },
      reviewRecord: {
        reviewId: "REV-0056-01",
        reviewerName: "أ. ريم الشهري",
        startedAt: hoursAgo(16),
        completedAt: null,
        decision: "IN_PROGRESS",
        notesAr: "تم رصد خطأين مانعين في LN-01 (عرض 1300 مم) وLN-02 (جوز داكن مع زجاج GLASS-S).",
        coordinatorNoteForManagerAr: null,
        correctionAffectedLines: [],
        correctionIssueTypeAr: null,
        correctionReasonAr: null,
      },
      approvalRecord: null,
      approvedSnapshot: null,
      generatedDoors: null,
      materialAllocations: null,
      materialIssueOrder: null,
      shortageRecords: null,
      attachments: [],
      auditEvents: [
        {
          eventId: "AUD-056-02",
          action: "REVIEW_STARTED",
          orderCode: "ORD-2026-0056",
          actorName: "أ. ريم الشهري",
          actorRoleAr: "منسق الطلبات",
          occurredAt: hoursAgo(16),
          titleAr: "بدء المراجعة الفنية للطلب ORD-2026-0056",
          descriptionAr: "تقييم المواصفات كشف خطأين مانعين يتطلبان طلب تصحيح.",
          beforeStatus: "SUBMITTED",
          afterStatus: "IN_REVIEW",
          reasonOrNoteAr: null,
        },
      ],
    },

    {
      orderCode: "ORD-2026-0057",
      status: "AWAITING_APPROVAL",
      priority: "normal",
      scenarioTag: "SCENARIO_6_UNCONFIRMED_CASH",
      customer: {
        name: "دار العمارة العصرية للمقاولات",
        mobile: "0507718822",
        city: "جدة",
        address: "حي المحمدية — طريق الملك عبدالعزيز",
        projectName: "فيلا المحمدية — 6 أبواب داخلية",
      },
      distributorName: "معرض الأبواب الحديثة — جدة",
      salesRepName: "خالد العتيبي",
      assignedCoordinatorName: "أ. ريم الشهري",
      orderCreatedAt: daysAgo(2),
      submittedAt: hoursAgo(15),
      enteredQueueAt: hoursAgo(11),
      plannedDeliveryAt: daysAhead(10),
      lines: lines57,
      paymentSummary: {
        ...fin57,
        payments: [
          {
            paymentRef: "PAY-2026-0057-01",
            amountHalala: 500000, // 5,000 SAR cash_with_rep PENDING — NOT deducted from unpaid balance!
            method: "cash_with_rep",
            methodLabelAr: "نقد مع المندوب",
            status: "PENDING_VERIFICATION",
            recordedAt: hoursAgo(15),
            recordedBy: "خالد العتيبي",
            repName: "خالد العتيبي",
            receiptFileName: "cash-slip-0057.jpg",
            notesAr:
              "المبلغ المسجل نقداً مع المندوب لا يُحتسب ضمن التحصيلات المؤكدة ولا يُخصم من الرصيد غير المسدد قبل تأكيد الاستلام.",
          },
        ],
      },
      reviewRecord: {
        reviewId: "REV-0057-01",
        reviewerName: "أ. ريم الشهري",
        startedAt: hoursAgo(13),
        completedAt: hoursAgo(11),
        decision: "FORWARDED_TO_APPROVAL",
        notesAr: "المواصفات صالحة والمواد متوفرة؛ توجد دفعة نقدية مع المندوب غير مؤكدة الاستلام.",
        coordinatorNoteForManagerAr:
          "يرجى ملاحظة أن مبلغ 5,000 ر.س مسجل نقداً مع المندوب ولم يؤكد استلامه مالياً بعد.",
        correctionAffectedLines: [],
        correctionIssueTypeAr: null,
        correctionReasonAr: null,
      },
      approvalRecord: null,
      approvedSnapshot: null,
      generatedDoors: null,
      materialAllocations: null,
      materialIssueOrder: null,
      shortageRecords: null,
      attachments: [],
      auditEvents: [
        {
          eventId: "AUD-057-01",
          action: "FORWARDED_TO_APPROVAL",
          orderCode: "ORD-2026-0057",
          actorName: "أ. ريم الشهري",
          actorRoleAr: "منسق الطلبات",
          occurredAt: hoursAgo(11),
          titleAr: "إحالة الطلب ORD-2026-0057 للاعتماد مع تنبيه مالي",
          descriptionAr: "الدفعة النقدية المسجلة مع المندوب غير مؤكدة ولم تُخصم من الرصيد المستحق.",
          beforeStatus: "IN_REVIEW",
          afterStatus: "AWAITING_APPROVAL",
          reasonOrNoteAr: null,
        },
      ],
    },

    {
      orderCode: "ORD-2026-0058",
      status: "AWAITING_APPROVAL",
      priority: "low",
      scenarioTag: "SCENARIO_5_MANAGER_REJECT",
      customer: {
        name: "مكتب نماء للتوريدات السريعة",
        mobile: "0542290011",
        city: "الخبر",
        address: "حي العقربية — الشارع العاشر",
        projectName: "تجهيز مكتب نماء — الخبر",
      },
      distributorName: null,
      salesRepName: "سعد القحطاني",
      assignedCoordinatorName: "أ. ريم الشهري",
      orderCreatedAt: daysAgo(1),
      submittedAt: hoursAgo(9),
      enteredQueueAt: hoursAgo(6),
      plannedDeliveryAt: daysAhead(15),
      lines: lines58,
      paymentSummary: {
        ...fin58,
        payments: [],
      },
      reviewRecord: {
        reviewId: "REV-0058-01",
        reviewerName: "أ. ريم الشهري",
        startedAt: hoursAgo(8),
        completedAt: hoursAgo(6),
        decision: "FORWARDED_TO_APPROVAL",
        notesAr: "المواصفات صالحة، مرفوع لقرار الإدارة بشأن شروط التسليم الاستثنائية.",
        coordinatorNoteForManagerAr:
          "العميل يشترط تسليماً خلال 48 ساعة فقط دون دفعة مقدمة — يُرفع لمدير المصنع للبت أو الرفض الإداري.",
        correctionAffectedLines: [],
        correctionIssueTypeAr: null,
        correctionReasonAr: null,
      },
      approvalRecord: null,
      approvedSnapshot: null,
      generatedDoors: null,
      materialAllocations: null,
      materialIssueOrder: null,
      shortageRecords: null,
      attachments: [],
      auditEvents: [
        {
          eventId: "AUD-058-01",
          action: "FORWARDED_TO_APPROVAL",
          orderCode: "ORD-2026-0058",
          actorName: "أ. ريم الشهري",
          actorRoleAr: "منسق الطلبات",
          occurredAt: hoursAgo(6),
          titleAr: "إحالة الطلب ORD-2026-0058 لقرار مدير المصنع",
          descriptionAr: "طلب مستوفٍ فنياً مع ملاحظة تجارية استثنائية للبت الإداري.",
          beforeStatus: "IN_REVIEW",
          afterStatus: "AWAITING_APPROVAL",
          reasonOrNoteAr: null,
        },
      ],
    },

    {
      orderCode: "ORD-2026-0059",
      status: "APPROVED",
      priority: "normal",
      scenarioTag: "SCENARIO_8_ALREADY_APPROVED",
      customer: {
        name: "شركة قمم الرياض السكنية",
        mobile: "0556109988",
        city: "الرياض",
        address: "حي الملقا — طريق الملك سلمان",
        projectName: "مجمع قمم الرياض السكني — بلوك ج",
      },
      distributorName: "دار الأناقة للمشاريع — الرياض",
      salesRepName: "خالد العتيبي",
      assignedCoordinatorName: "أ. ريم الشهري",
      orderCreatedAt: daysAgo(5),
      submittedAt: daysAgo(4),
      enteredQueueAt: daysAgo(3),
      plannedDeliveryAt: daysAhead(7),
      lines: lines59,
      paymentSummary: {
        ...fin59,
        payments: [
          {
            paymentRef: "PAY-2026-0059-01",
            amountHalala: 400000,
            method: "bank_transfer",
            methodLabelAr: "تحويل بنكي",
            status: "CONFIRMED",
            recordedAt: daysAgo(4),
            recordedBy: "خالد العتيبي",
            repName: "خالد العتيبي",
            receiptFileName: "qimam-transfer.pdf",
            notesAr: "دفعة مؤكدة.",
          },
        ],
      },
      reviewRecord: {
        reviewId: "REV-0059-01",
        reviewerName: "أ. ريم الشهري",
        startedAt: daysAgo(4),
        completedAt: daysAgo(3),
        decision: "FORWARDED_TO_APPROVAL",
        notesAr: "مكتمل فنياً ومخزنياً.",
        coordinatorNoteForManagerAr: "جاهز للاعتماد.",
        correctionAffectedLines: [],
        correctionIssueTypeAr: null,
        correctionReasonAr: null,
      },
      approvalRecord: {
        approvalId: "APR-2026-0059",
        approverName: "م. عبدالكريم السديري",
        decidedAt: daysAgo(2),
        decision: "APPROVED",
        warningsAcknowledged: true,
        shortageAcknowledged: false,
        shortageHandlingNoteAr: null,
        rejectionReasonAr: null,
        approvedSpecVersionId: "SPEC-ORD59-V1",
        productionReleaseHoldReasonAr: null,
      },
      approvedSnapshot: {
        versionId: "SPEC-ORD59-V1",
        orderCode: "ORD-2026-0059",
        approvedAt: daysAgo(2),
        approvedBy: "م. عبدالكريم السديري",
        customer: {
          name: "شركة قمم الرياض السكنية",
          mobile: "0556109988",
          city: "الرياض",
          address: "حي الملقا — طريق الملك سلمان",
          projectName: "مجمع قمم الرياض السكني — بلوك ج",
        },
        lines: lines59,
        totalHalala: fin59.totalHalala,
        conditionsNoteAr: "لقطة مواصفات مجمّدة عند الاعتماد — غير قابلة للتعديل المباشر.",
      },
      generatedDoors: Array.from({ length: 4 }, (_, i) => ({
        doorId: `DR-000${791 + i}`,
        orderCode: "ORD-2026-0059",
        lineId: "LN-01",
        modelCode: "FLAT" as const,
        colorCode: "light_oak" as const,
        colorNameAr: "بلوط فاتح",
        widthMm: 900,
        heightMm: 2100,
        wallThicknessMm: 150,
        approvedConfiguration: lines59[0]!.configuration,
      })),
      materialAllocations: [
        {
          orderCode: "ORD-2026-0059",
          materialCode: "MAT-LOCK-STD",
          nameAr: "أقفال أبواب WPC قياسية",
          unitAr: "قطعة",
          allocatedQuantity: 4,
          shortageQuantity: 0,
          status: "ALLOCATED_FULL",
          allocatedAt: daysAgo(2),
        },
        {
          orderCode: "ORD-2026-0059",
          materialCode: "MAT-HINGE-HD",
          nameAr: "مفصلات فولاذية ثقيلة (4 لكل باب)",
          unitAr: "قطعة",
          allocatedQuantity: 16,
          shortageQuantity: 0,
          status: "ALLOCATED_FULL",
          allocatedAt: daysAgo(2),
        },
        {
          orderCode: "ORD-2026-0059",
          materialCode: "MAT-ARCH-WPC",
          nameAr: "براويز WPC قياسية (5 قطع لكل باب)",
          unitAr: "قطعة",
          allocatedQuantity: 22,
          shortageQuantity: 0,
          status: "ALLOCATED_FULL",
          allocatedAt: daysAgo(2),
        },
        {
          orderCode: "ORD-2026-0059",
          materialCode: "MAT-RUBBER-SEAL",
          nameAr: "ربر عزل صوتي ورطوبة (6 أمتار لكل باب)",
          unitAr: "متر",
          allocatedQuantity: 25.2,
          shortageQuantity: 0,
          status: "ALLOCATED_FULL",
          allocatedAt: daysAgo(2),
        },
      ],
      materialIssueOrder: {
        issueOrderId: "MI-2026-0059",
        orderCode: "ORD-2026-0059",
        createdAt: daysAgo(2),
        status: "AWAITING_EXECUTION",
        statusLabelAr: "بانتظار التنفيذ (لم يُصرف من المخزون بعد)",
        items: [
          { materialCode: "MAT-LOCK-STD", nameAr: "أقفال أبواب WPC قياسية", unitAr: "قطعة", baseQuantity: 4, wasteQuantity: 0, totalRequired: 4, allocatedQuantity: 4, shortageQuantity: 0 },
          { materialCode: "MAT-HINGE-HD", nameAr: "مفصلات فولاذية ثقيلة (4 لكل باب)", unitAr: "قطعة", baseQuantity: 16, wasteQuantity: 0, totalRequired: 16, allocatedQuantity: 16, shortageQuantity: 0 },
          { materialCode: "MAT-ARCH-WPC", nameAr: "براويز WPC قياسية (5 قطع لكل باب)", unitAr: "قطعة", baseQuantity: 20, wasteQuantity: 2, totalRequired: 22, allocatedQuantity: 22, shortageQuantity: 0 },
          { materialCode: "MAT-RUBBER-SEAL", nameAr: "ربر عزل صوتي ورطوبة (6 أمتار لكل باب)", unitAr: "متر", baseQuantity: 24, wasteQuantity: 1.2, totalRequired: 25.2, allocatedQuantity: 25.2, shortageQuantity: 0 },
        ],
        notesAr: "أمر صرف مواد تجريبي — لا يخصم الرصيد الفعلي حتى التنفيذ المخزني المستقل.",
      },
      shortageRecords: [],
      attachments: [],
      auditEvents: [
        {
          eventId: "AUD-059-02",
          action: "ORDER_APPROVED",
          orderCode: "ORD-2026-0059",
          actorName: "م. عبدالكريم السديري",
          actorRoleAr: "مدير المصنع",
          occurredAt: daysAgo(2),
          titleAr: "اعتماد الطلب ORD-2026-0059 وتثبيت SPEC-ORD59-V1",
          descriptionAr: "توليد 4 معرفات أبواب (DR-000791..DR-000794) وأمر الصرف MI-2026-0059 دون بدء الإنتاج تلقائياً.",
          beforeStatus: "AWAITING_APPROVAL",
          afterStatus: "APPROVED",
          reasonOrNoteAr: null,
        },
      ],
    },
  ];
}

export async function seedApprovalData(
  prisma: PrismaClient,
  forceReset = false
): Promise<void> {
  if (forceReset) {
    await prisma.approvalOrderRecord.deleteMany({});
    await prisma.approvalMaterialStock.deleteMany({});
    await prisma.approvalSystemState.deleteMany({});
  }

  // 1. Singleton system state (door serial counter starts at 800 -> DR-000801+)
  await prisma.approvalSystemState.upsert({
    where: { id: "singleton" },
    update: forceReset ? { lastIssuedDoorSerial: 800, requireDepositPolicy: false } : {},
    create: {
      id: "singleton",
      lastIssuedDoorSerial: 800,
      requireDepositPolicy: false,
    },
  });

  // 2. Seed BOM material stocks
  for (const m of SEEDED_APPROVAL_MATERIALS) {
    await prisma.approvalMaterialStock.upsert({
      where: { materialCode: m.materialCode },
      update: forceReset
        ? {
            nameAr: m.nameAr,
            unitAr: m.unitAr,
            isPieceUnit: m.isPieceUnit,
            wasteRate: m.wasteRate,
            physicalStock: m.physicalStock,
            reservedOtherOrders: m.reservedOtherOrders,
          }
        : {},
      create: m,
    });
  }

  // 3. Seed 7 canonical orders covering all 10 mandatory scenarios
  const orders = buildSeededApprovalOrders(new Date());
  for (const ord of orders) {
    await prisma.approvalOrderRecord.upsert({
      where: { orderCode: ord.orderCode },
      update: forceReset
        ? {
            status: ord.status,
            priority: ord.priority,
            scenarioTag: ord.scenarioTag,
            customerJson: ord.customer as unknown as object,
            distributorName: ord.distributorName,
            salesRepName: ord.salesRepName,
            assignedCoordinatorName: ord.assignedCoordinatorName,
            orderCreatedAt: new Date(ord.orderCreatedAt),
            submittedAt: new Date(ord.submittedAt),
            enteredQueueAt: new Date(ord.enteredQueueAt),
            plannedDeliveryAt: ord.plannedDeliveryAt ? new Date(ord.plannedDeliveryAt) : null,
            linesJson: ord.lines as unknown as object,
            paymentSummaryJson: ord.paymentSummary as unknown as object,
            reviewRecordJson: ord.reviewRecord as unknown as object,
            approvalRecordJson: ord.approvalRecord as unknown as object,
            approvedSnapshotJson: ord.approvedSnapshot as unknown as object,
            generatedDoorsJson: ord.generatedDoors as unknown as object,
            materialAllocationsJson: ord.materialAllocations as unknown as object,
            materialIssueOrderJson: ord.materialIssueOrder as unknown as object,
            shortageRecordsJson: ord.shortageRecords as unknown as object,
            attachmentsJson: ord.attachments as unknown as object,
            auditEventsJson: ord.auditEvents as unknown as object,
          }
        : {},
      create: {
        orderCode: ord.orderCode,
        status: ord.status,
        priority: ord.priority,
        scenarioTag: ord.scenarioTag,
        customerJson: ord.customer as unknown as object,
        distributorName: ord.distributorName,
        salesRepName: ord.salesRepName,
        assignedCoordinatorName: ord.assignedCoordinatorName,
        orderCreatedAt: new Date(ord.orderCreatedAt),
        submittedAt: new Date(ord.submittedAt),
        enteredQueueAt: new Date(ord.enteredQueueAt),
        plannedDeliveryAt: ord.plannedDeliveryAt ? new Date(ord.plannedDeliveryAt) : null,
        linesJson: ord.lines as unknown as object,
        paymentSummaryJson: ord.paymentSummary as unknown as object,
        reviewRecordJson: ord.reviewRecord ? (ord.reviewRecord as unknown as object) : undefined,
        approvalRecordJson: ord.approvalRecord ? (ord.approvalRecord as unknown as object) : undefined,
        approvedSnapshotJson: ord.approvedSnapshot ? (ord.approvedSnapshot as unknown as object) : undefined,
        generatedDoorsJson: ord.generatedDoors ? (ord.generatedDoors as unknown as object) : undefined,
        materialAllocationsJson: ord.materialAllocations ? (ord.materialAllocations as unknown as object) : undefined,
        materialIssueOrderJson: ord.materialIssueOrder ? (ord.materialIssueOrder as unknown as object) : undefined,
        shortageRecordsJson: ord.shortageRecords ? (ord.shortageRecords as unknown as object) : undefined,
        attachmentsJson: ord.attachments as unknown as object,
        auditEventsJson: ord.auditEvents as unknown as object,
      },
    });
  }
}
