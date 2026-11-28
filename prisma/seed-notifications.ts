import { Prisma, type PrismaClient } from "@prisma/client";
import {
  COMMS_EVENT_REGISTRY,
  CORE_WHATSAPP_EVENT_TYPES,
  HISTORICAL_SENT_EXAMPLE_DISCLAIMER_AR,
} from "../src/domain/notifications/config";
import {
  buildLogicalAttemptKey,
  extractTemplateVariables,
  validateWhatsAppTemplate,
} from "../src/domain/notifications/engine";
import type {
  CommsEventType,
  RecipientTypeKey,
  RevisionSubEventType,
  TemplateStatusKey,
} from "../src/domain/notifications/types";

/**
 * Concurrency-safe seed for SINDEAN Screen 19:
 * Notification Center, WhatsApp Template Studio & Delivery Log (/notifications).
 *
 * Guarantees:
 * - All 7 core WhatsApp templates + 1 payment reminder draft
 * - Strictly separate Business Events, User Notifications (scoped per role/user/distributor),
 *   and Delivery Attempts (MOCK_SENT, FAILED, and 1 clearly labeled SENT_EXAMPLE historical demo row)
 * - Canonical ORD-2026-0042 consistency (12 doors, 7 ready, R02 approved, 16,024.50 unpaid, 5,000 pending)
 * - Preserves `source: "LIVE"` user-created records during demo reset (Rule 3.5)
 */

export async function seedNotificationsData(
  prisma: PrismaClient,
  forceResetDemo = false
): Promise<void> {
  if (!forceResetDemo) {
    const existingTemplates = await prisma.commsWhatsappTemplate.count();
    if (existingTemplates > 0) return;
  }

  const now = new Date();
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

  if (forceResetDemo) {
    // Rule 3.5: preserve user-created LIVE records; remove SEEDED, DEMO_TOOL & IMPORTED_JSON
    await prisma.$transaction([
      prisma.commsAuditEvent.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.commsMessageAttempt.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.commsUserNotification.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.commsBusinessEvent.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.commsTemplateVersion.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
      prisma.commsWhatsappTemplate.deleteMany({
        where: { source: { in: ["SEEDED", "DEMO_TOOL", "IMPORTED_JSON"] } },
      }),
    ]);
  }

  // =========================================================================
  // 1. Seed the 7 Required WhatsApp Templates + 1 Payment Reminder Draft
  // =========================================================================
  const templateSpecs: Array<{
    templateId: string;
    templateCode: string;
    nameAr: string;
    eventType: CommsEventType;
    revisionSubEvent: RevisionSubEventType | null;
    descriptionAr: string;
    language: "ar" | "en";
    recipientType: RecipientTypeKey;
    internalHeaderAr: string | null;
    status: TemplateStatusKey;
    versionId: string;
    body: string;
    draftBody?: string;
    isDirtyDraft?: boolean;
    changeNoteAr: string;
    createdDaysAgo: number;
  }> = [
    {
      templateId: "TPL-WA-SUBMITTED",
      templateCode: "WA-SUBMITTED",
      nameAr: "إشعار استلام الطلب للمراجعة",
      eventType: "order.submitted",
      revisionSubEvent: null,
      descriptionAr:
        "يُستخدم عند إحالة الطلب من مسودة إلى مسار المراجعة الفنية والتجارية (لا يعني اعتماد الطلب ولا إرسال رسالة تلقائية).",
      language: "ar",
      recipientType: "CUSTOMER",
      internalHeaderAr: "استلام طلب جديد للمراجعة — سنديان",
      status: "ACTIVE_SIMULATION",
      versionId: "WA-SUBMITTED-V1",
      body: "مرحباً {اسم_العميل}، تم استلام طلبكم رقم {رقم_الطلب} وإحالته للمراجعة. سنوافيكم بالتحديثات عند استكمال الإجراءات. شكراً لاختياركم {اسم_المصنع}.",
      changeNoteAr: "الإصدار التأسيسي المعتمد في محاكاة أحداث استلام الطلب.",
      createdDaysAgo: 30,
    },
    {
      templateId: "TPL-WA-CORRECTION",
      templateCode: "WA-CORRECTION",
      nameAr: "إشعار طلب تصحيح بيانات الطلب",
      eventType: "order.correction_requested",
      revisionSubEvent: null,
      descriptionAr:
        "موجه للمسؤول المكلف بالتصحيح (مندوب المبيعات أو المنسق) دون تسريب تفاصيل إدارية سرية للعميل.",
      language: "ar",
      recipientType: "SALES_REP",
      internalHeaderAr: "مطلوب استكمال أو تصحيح بيانات طلب",
      status: "ACTIVE_SIMULATION",
      versionId: "WA-CORRECTION-V1",
      body: "مرحباً، يحتاج الطلب رقم {رقم_الطلب} الخاص بالعميل {اسم_العميل} إلى استكمال أو تصحيح بعض البيانات: {سبب_التصحيح}. يرجى مراجعة التفاصيل واتخاذ الإجراء المطلوب.",
      changeNoteAr: "الإصدار التأسيسي لحدث طلب التصحيح الموجه للمندوب.",
      createdDaysAgo: 28,
    },
    {
      templateId: "TPL-WA-APPROVED",
      templateCode: "WA-APPROVED",
      nameAr: "إشعار اعتماد الطلب تجارياً وفنياً",
      eventType: "order.approved",
      revisionSubEvent: null,
      descriptionAr:
        "يُفعّل حصراً بعد تسجيل قرار اعتماد فعلي من مدير المصنع وتجميد المواصفات وتوليد معرفات الأبواب.",
      language: "ar",
      recipientType: "CUSTOMER",
      internalHeaderAr: "اعتماد الطلب الرسمي — مصنع سنديان",
      status: "ACTIVE_SIMULATION",
      versionId: "WA-APPROVED-V1",
      body: "مرحباً {اسم_العميل}، تمت الموافقة على طلبكم رقم {رقم_الطلب} بإجمالي {عدد_الأبواب} باباً. يمكنكم متابعة حالته عبر القنوات المعتمدة لدى سنديان: {رابط_التتبع}",
      changeNoteAr: "الإصدار الأول المعتمد في محاكاة إشعارات الاعتماد.",
      createdDaysAgo: 25,
    },
    {
      templateId: "TPL-WA-REJECTED",
      templateCode: "WA-REJECTED",
      nameAr: "إشعار عدم اعتماد الطلب التجاري",
      eventType: "order.rejected",
      revisionSubEvent: null,
      descriptionAr:
        "يخص قرار رفض الطلب التجاري فقط بصياغة خارجية مهنية تحمي الملاحظات الداخلية ولا يختلط برفض الجودة أو الدفعات.",
      language: "ar",
      recipientType: "CUSTOMER",
      internalHeaderAr: "إشعار حالة الطلب — سنديان",
      status: "ACTIVE_SIMULATION",
      versionId: "WA-REJECTED-V1",
      body: "نود إشعاركم بأن الطلب رقم {رقم_الطلب} لم تتم الموافقة عليه في صورته الحالية. يرجى التواصل مع المسؤول المختص في {اسم_المصنع} لمراجعة التفاصيل.",
      changeNoteAr: "صياغة خارجية آمنة لا تكشف الملاحظات الإدارية الداخلية.",
      createdDaysAgo: 24,
    },
    {
      templateId: "TPL-WA-READY",
      templateCode: "WA-READY",
      nameAr: "إشعار اكتمال تصنيع وجاهزية الطلب",
      eventType: "order.ready",
      revisionSubEvent: null,
      descriptionAr:
        "يُستخدم فقط عند اجتياز جميع أبواب الطلب لفحص الجودة النهائي (100%) مع ربط ترتيبات التسليم بشروط السداد المعتمدة.",
      language: "ar",
      recipientType: "CUSTOMER",
      internalHeaderAr: "اكتمال تصنيع وجاهزية الطلب",
      status: "ACTIVE_SIMULATION",
      versionId: "WA-READY-V1",
      body: "مرحباً {اسم_العميل}، اكتمل تصنيع وفحص جميع أبواب طلبكم رقم {رقم_الطلب} ({عدد_الجاهز} من {عدد_الأبواب} باب)، وأصبح الطلب جاهزاً. سيتم استكمال ترتيبات التسليم وفق شروط السداد والإجراءات المعتمدة (الرصيد المتبقي: {المبلغ_المتبقي}).",
      changeNoteAr: "يفصل بوضوح بين الجاهزية الإنتاجية وشرط السداد الكامل للتسليم.",
      createdDaysAgo: 20,
    },
    {
      templateId: "TPL-WA-DELIVERED",
      templateCode: "WA-DELIVERED",
      nameAr: "إشعار توثيق التسليم الفعلي للطلب",
      eventType: "order.delivered",
      revisionSubEvent: null,
      descriptionAr:
        "يرتبط حصراً بتسجيل واقعة تسليم ميداني موثقة في الشاشة 16 — لا يُفعّل بمجرد طباعة إذن التسليم أو تأكيد الدفعة.",
      language: "ar",
      recipientType: "CUSTOMER",
      internalHeaderAr: "تأكيد استلام وتسليم الطلب",
      status: "ACTIVE_SIMULATION",
      versionId: "WA-DELIVERED-V1",
      body: "مرحباً {اسم_العميل}، تم تسجيل تسليم الطلب رقم {رقم_الطلب} بتاريخ {تاريخ_التسليم}. نشكركم على ثقتكم بـ {اسم_المصنع}.",
      changeNoteAr: "الإصدار التأسيسي لتأكيد التسليم الميداني الموثق.",
      createdDaysAgo: 18,
    },
    {
      templateId: "TPL-WA-REVISION",
      templateCode: "WA-REVISION",
      nameAr: "إشعار تحديث مراجعة المواصفات (ECM)",
      eventType: "revision.updated",
      revisionSubEvent: "revision.approved",
      descriptionAr:
        "يعرض رقم المراجعة وحالتها الدقيقة وملخص التعديل المعتمد فقط دون خلط المسودات أو الطلبات المعلقة بالاعتماد.",
      language: "ar",
      recipientType: "CUSTOMER",
      internalHeaderAr: "تحديث مراجعة مواصفات الطلب",
      status: "ACTIVE_SIMULATION",
      versionId: "WA-REVISION-V1",
      body: "نود إشعاركم بوجود تحديث على مراجعة الطلب رقم {رقم_الطلب}، رقم المراجعة {رقم_المراجعة}. حالة المراجعة: {حالة_المراجعة}. ملخص التعديل: {ملخص_التعديل}.",
      changeNoteAr: "مقترن صراحةً برقم وحالة المراجعة المعتمدة فقط.",
      createdDaysAgo: 15,
    },
    {
      templateId: "TPL-WA-PAY-REMIND",
      templateCode: "WA-PAY-REMIND",
      nameAr: "تذكير باستكمال السداد لطلب جاهز (مسودة)",
      eventType: "payment.ready_unpaid",
      revisionSubEvent: null,
      descriptionAr:
        "قالب مسودة للتكامل مع الشاشة 15 — يعتمد على الرصيد غير المسدد المؤكد فقط ولا يرفع حجز التسليم أو يغيّر حالة الدفع.",
      language: "ar",
      recipientType: "CUSTOMER",
      internalHeaderAr: "تذكير سداد قبل إصدار إذن التسليم",
      status: "DRAFT",
      versionId: "WA-PAY-REMIND-V1",
      body: "مرحباً {اسم_العميل}، طلبكم رقم {رقم_الطلب} جاهز بالكامل منذ {تاريخ_الجاهزية}. لاستكمال إصدار إذن التسليم يرجى تسوية الرصيد المؤكد المتبقي وقدره {المبلغ_المتبقي}.",
      draftBody:
        "مرحباً {اسم_العميل}، طلبكم رقم {رقم_الطلب} جاهز بالكامل منذ {تاريخ_الجاهزية}. لاستكمال إصدار إذن التسليم يرجى تسوية الرصيد المؤكد المتبقي وقدره {المبلغ_المتبقي} عبر القنوات المالية المعتمدة.",
      isDirtyDraft: true,
      changeNoteAr: "مسودة أولية بانتظار المراجعة والتفعيل من مدير المصنع.",
      createdDaysAgo: 6,
    },
  ];

  const templateRecordMap = new Map<string, string>();

  for (const spec of templateSpecs) {
    const existing = await prisma.commsWhatsappTemplate.findUnique({
      where: { templateId: spec.templateId },
    });
    if (existing) {
      templateRecordMap.set(spec.templateId, existing.id);
      continue;
    }

    const validation = validateWhatsAppTemplate({
      templateId: spec.templateId,
      templateCode: spec.templateCode,
      nameAr: spec.nameAr,
      eventType: spec.eventType,
      revisionSubEvent: spec.revisionSubEvent,
      recipientType: spec.recipientType,
      body: spec.body,
    });

    const createdAt = daysAgo(spec.createdDaysAgo);
    const createdTpl = await prisma.commsWhatsappTemplate.create({
      data: {
        templateId: spec.templateId,
        templateCode: spec.templateCode,
        nameAr: spec.nameAr,
        eventType: spec.eventType,
        revisionSubEvent: spec.revisionSubEvent,
        descriptionAr: spec.descriptionAr,
        language: spec.language,
        recipientType: spec.recipientType,
        internalHeaderAr: spec.internalHeaderAr,
        status: spec.status,
        activeVersionId:
          spec.status === "ACTIVE_SIMULATION" ? spec.versionId : null,
        draftBody: spec.draftBody ?? spec.body,
        draftUpdatedAt: createdAt,
        draftUpdatedBy: "م. عبدالكريم السديري",
        isDirtyDraft: Boolean(spec.isDirtyDraft),
        source: "SEEDED",
        createdAt,
      },
    });
    templateRecordMap.set(spec.templateId, createdTpl.id);

    await prisma.commsTemplateVersion.create({
      data: {
        versionId: spec.versionId,
        templateRecordId: createdTpl.id,
        templateId: spec.templateId,
        versionNumber: 1,
        body: spec.body,
        variablesJson: extractTemplateVariables(
          spec.body
        ) as unknown as Prisma.InputJsonValue,
        validationStatus: validation.status,
        validationSummaryJson: validation as unknown as Prisma.InputJsonValue,
        createdBy: "م. عبدالكريم السديري",
        createdByRole: "factory_manager",
        changeNoteAr: spec.changeNoteAr,
        createdAt,
        activatedAt: spec.status === "ACTIVE_SIMULATION" ? createdAt : null,
        source: "SEEDED",
      },
    });
  }

  // =========================================================================
  // 2. Seed Notification Policies for Core & Internal Events
  // =========================================================================
  const policyTemplateLookup: Partial<Record<CommsEventType, string>> = {
    "order.submitted": "TPL-WA-SUBMITTED",
    "order.correction_requested": "TPL-WA-CORRECTION",
    "order.approved": "TPL-WA-APPROVED",
    "order.rejected": "TPL-WA-REJECTED",
    "order.ready": "TPL-WA-READY",
    "order.delivered": "TPL-WA-DELIVERED",
    "revision.updated": "TPL-WA-REVISION",
    "payment.ready_unpaid": "TPL-WA-PAY-REMIND",
  };

  for (const eventEntry of Object.values(COMMS_EVENT_REGISTRY)) {
    const linkedTpl = policyTemplateLookup[eventEntry.eventType] ?? null;
    await prisma.commsNotificationPolicy.upsert({
      where: { eventType: eventEntry.eventType },
      update: forceResetDemo
        ? {
            internalEnabled: true,
            internalTargetRolesJson:
              eventEntry.defaultInternalRoles as unknown as Prisma.InputJsonValue,
            whatsappEnabled: CORE_WHATSAPP_EVENT_TYPES.includes(
              eventEntry.eventType as (typeof CORE_WHATSAPP_EVENT_TYPES)[number]
            ),
            whatsappTemplateId: linkedTpl,
            defaultRecipientType: eventEntry.defaultRecipientType,
            requireHumanReview:
              eventEntry.isSensitive ||
              eventEntry.eventType === "order.rejected" ||
              eventEntry.eventType === "payment.ready_unpaid",
            isSensitive: eventEntry.isSensitive,
            duplicatePolicy: "BLOCK_EXACT",
            updatedBy: "م. عبدالكريم السديري",
          }
        : {},
      create: {
        eventType: eventEntry.eventType,
        internalEnabled: true,
        internalTargetRolesJson:
          eventEntry.defaultInternalRoles as unknown as Prisma.InputJsonValue,
        whatsappEnabled: CORE_WHATSAPP_EVENT_TYPES.includes(
          eventEntry.eventType as (typeof CORE_WHATSAPP_EVENT_TYPES)[number]
        ),
        whatsappTemplateId: linkedTpl,
        defaultRecipientType: eventEntry.defaultRecipientType,
        requireHumanReview:
          eventEntry.isSensitive ||
          eventEntry.eventType === "order.rejected" ||
          eventEntry.eventType === "payment.ready_unpaid",
        isSensitive: eventEntry.isSensitive,
        duplicatePolicy: "BLOCK_EXACT",
        updatedBy: "م. عبدالكريم السديري",
      },
    });
  }

  // =========================================================================
  // 3. Seed Business Events (Strictly Distinct from Notifications & Attempts)
  // =========================================================================
  const eventSpecs: Array<{
    eventId: string;
    eventType: CommsEventType;
    subEventType?: RevisionSubEventType | null;
    entityType: string;
    entityId: string;
    orderCode: string | null;
    doorCode?: string | null;
    revisionCode?: string | null;
    actorId: string;
    actorName: string;
    actorRole: string;
    payload: Record<string, unknown>;
    occurredAt: Date;
  }> = [
    {
      eventId: "EVT-2026-0901",
      eventType: "order.awaiting_approval",
      entityType: "ORDER",
      entityId: "ORD-2026-0046",
      orderCode: "ORD-2026-0046",
      actorId: "USR-CO-001",
      actorName: "أ. ريم الشهري",
      actorRole: "coordinator",
      payload: {
        customerName: "مجموعة دار العمران العقارية",
        totalDoors: 8,
        pendingCashHalala: 600000,
      },
      occurredAt: minutesAgo(35),
    },
    {
      eventId: "EVT-2026-0902",
      eventType: "order.submitted",
      entityType: "ORDER",
      entityId: "ORD-2026-0051",
      orderCode: "ORD-2026-0051",
      actorId: "USR-SR-001",
      actorName: "خالد العتيبي",
      actorRole: "sales_rep",
      payload: {
        customerName: "شركة المدار للتعمير",
        totalDoors: 6,
      },
      occurredAt: hoursAgo(1.5),
    },
    {
      eventId: "EVT-2026-0903",
      eventType: "order.correction_requested",
      entityType: "ORDER",
      entityId: "ORD-2026-0053",
      orderCode: "ORD-2026-0053",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      payload: {
        customerName: "مؤسسة روافد البناء",
        correctionReasonAr:
          "تأكيد سماكة الجدار 180 مم وتحديد اتجاه فتح باب المدخل الرئيسي قبل الاعتماد",
      },
      occurredAt: hoursAgo(2.2),
    },
    {
      eventId: "EVT-2026-0904",
      eventType: "revision.awaiting_approval",
      subEventType: "revision.awaiting_approval",
      entityType: "REVISION",
      entityId: "REV-0064-R01",
      orderCode: "ORD-2026-0064",
      revisionCode: "R01",
      actorId: "USR-CO-001",
      actorName: "أ. ريم الشهري",
      actorRole: "coordinator",
      payload: {
        revisionCode: "R01",
        summaryAr: "تعديل لون التشطيب من بلوط فاتح إلى جوز داكن على 3 أبواب",
      },
      occurredAt: hoursAgo(3.1),
    },
    {
      eventId: "EVT-2026-0905",
      eventType: "production.delayed",
      entityType: "DOOR",
      entityId: "DR-000488",
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000488",
      actorId: "USR-SW-003",
      actorName: "نظام مراقبة المحطات",
      actorRole: "production_manager",
      payload: {
        stationCode: "AUTO_LINE",
        overrunMinutes: 19,
      },
      occurredAt: hoursAgo(2.8),
    },
    {
      eventId: "EVT-2026-0906",
      eventType: "production.stopped",
      entityType: "DOOR",
      entityId: "DR-000491",
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000491",
      actorId: "USR-SW-002",
      actorName: "أحمد الحربي",
      actorRole: "station_worker",
      payload: {
        stationCode: "CUTTING",
        reasonAr: "توقف مؤقت للمطابقة الفنية مع تجميد مؤقت التشغيل",
      },
      occurredAt: hoursAgo(4.0),
    },
    {
      eventId: "EVT-2026-0907",
      eventType: "production.rework",
      entityType: "DOOR",
      entityId: "DR-000492",
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000492",
      actorId: "USR-QI-001",
      actorName: "م. نورة الدوسري",
      actorRole: "quality_inspector",
      payload: {
        returnStation: "CLADDING",
        defectSummaryAr: "ملاحظة تجانس قشرة PVC على الطرف العلوي — توجيه لإعادة التلبيس",
      },
      occurredAt: hoursAgo(5.5),
    },
    {
      eventId: "EVT-2026-0908",
      eventType: "quality.pending_inspection",
      entityType: "DOOR",
      entityId: "DR-000489",
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000489",
      actorId: "USR-SW-005",
      actorName: "فني طارق الشمري",
      actorRole: "station_worker",
      payload: {
        gate: "QUALITY_CHECK",
      },
      occurredAt: hoursAgo(3.5),
    },
    {
      eventId: "EVT-2026-0909",
      eventType: "payment.pending_confirmation",
      entityType: "PAYMENT",
      entityId: "PAY-0042-PEND",
      orderCode: "ORD-2026-0042",
      actorId: "USR-SR-001",
      actorName: "خالد العتيبي",
      actorRole: "sales_rep",
      payload: {
        amountHalala: 500000,
        noteAr: "حوالة معلقة 5,000.00 ر.س — لا تخفض الرصيد قبل التأكيد المالي",
      },
      occurredAt: hoursAgo(4.5),
    },
    {
      eventId: "EVT-2026-0910",
      eventType: "payment.ready_unpaid",
      entityType: "ORDER",
      entityId: "ORD-2026-0058",
      orderCode: "ORD-2026-0058",
      actorId: "USR-FO-001",
      actorName: "أ. سارة العجلان",
      actorRole: "finance_officer",
      payload: {
        totalDoors: 8,
        readyDoors: 8,
        unpaidBalanceHalala: 300000,
      },
      occurredAt: hoursAgo(19),
    },
    {
      eventId: "EVT-2026-0911",
      eventType: "order.approved",
      entityType: "ORDER",
      entityId: "ORD-2026-0042",
      orderCode: "ORD-2026-0042",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      payload: {
        totalDoors: 12,
        specVersion: "SPEC-V2",
      },
      occurredAt: daysAgo(3),
    },
    {
      eventId: "EVT-2026-0912",
      eventType: "order.delivered",
      entityType: "ORDER",
      entityId: "ORD-2026-0070",
      orderCode: "ORD-2026-0070",
      actorId: "USR-FM-001",
      actorName: "ف. سائق التسليم الميداني",
      actorRole: "coordinator",
      payload: {
        deliveredDoors: 3,
        podSigned: true,
      },
      occurredAt: daysAgo(1),
    },
    {
      eventId: "EVT-2026-0913",
      eventType: "revision.approved",
      subEventType: "revision.approved",
      entityType: "REVISION",
      entityId: "REV-0065-R02",
      orderCode: "ORD-2026-0065",
      revisionCode: "R02",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      payload: {
        revisionCode: "R02",
        summaryAr: "ترقية أقفال 4 أبواب إلى أقفال خدمة شاقة مع فرق سعري معتمد +1,150 ر.س",
      },
      occurredAt: daysAgo(1),
    },
    {
      eventId: "EVT-2026-0914",
      eventType: "inventory.low_stock",
      entityType: "INVENTORY",
      entityId: "MAT-PVC-TEAK",
      orderCode: null,
      actorId: "USR-WO-001",
      actorName: "نظام مراقبة المستودع",
      actorRole: "warehouse_officer",
      payload: {
        materialCode: "MAT-PVC-TEAK",
        nameAr: "فيلم تشطيب ساج طبيعي (Natural Teak)",
      },
      occurredAt: hoursAgo(22),
    },
    {
      eventId: "EVT-2026-0915",
      eventType: "order.approved",
      entityType: "ORDER",
      entityId: "ORD-2026-0067",
      orderCode: "ORD-2026-0067",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      payload: {
        distributorId: "BP-DIST-NAJD",
        distributorName: "معرض نجد للديكور والأبواب — الرياض",
        totalDoors: 9,
      },
      occurredAt: hoursAgo(5),
    },
    {
      eventId: "EVT-2026-0916",
      eventType: "system.admin_alert",
      entityType: "SYSTEM",
      entityId: "ARCH-ORD-2025-0099",
      orderCode: "ORD-2025-0099",
      actorId: "USR-FM-001",
      actorName: "مراقب الصلاحيات والحوكمة",
      actorRole: "factory_manager",
      payload: {
        noteAr: "سجل مؤرشف أو خارج النطاق التشغيلي الحالي",
      },
      occurredAt: daysAgo(5),
    },
  ];

  const eventRecordMap = new Map<string, string>();
  for (const ev of eventSpecs) {
    const existing = await prisma.commsBusinessEvent.findUnique({
      where: { eventId: ev.eventId },
    });
    if (existing) {
      eventRecordMap.set(ev.eventId, existing.id);
      continue;
    }
    const created = await prisma.commsBusinessEvent.create({
      data: {
        eventId: ev.eventId,
        eventType: ev.eventType,
        subEventType: ev.subEventType ?? null,
        entityType: ev.entityType,
        entityId: ev.entityId,
        orderCode: ev.orderCode,
        doorCode: ev.doorCode ?? null,
        revisionCode: ev.revisionCode ?? null,
        actorId: ev.actorId,
        actorName: ev.actorName,
        actorRole: ev.actorRole,
        payloadJson: ev.payload as Prisma.InputJsonValue,
        status: "RECORDED",
        isSimulated: false,
        source: "SEEDED",
        occurredAt: ev.occurredAt,
      },
    });
    eventRecordMap.set(ev.eventId, created.id);
  }

  // =========================================================================
  // 4. Seed Role-Scoped User Notifications (Today / Yesterday / Older)
  // =========================================================================
  const notificationSpecs: Array<{
    notificationId: string;
    eventId: string;
    eventType: CommsEventType;
    recipientUserId: string;
    recipientRole: string;
    linkedDistributorId?: string | null;
    linkedCustomerId?: string | null;
    salesScopeId?: string | null;
    stationScopeCode?: string | null;
    category: string;
    severity: "normal" | "important" | "urgent";
    titleAr: string;
    messageAr: string;
    orderCode?: string | null;
    doorCode?: string | null;
    revisionCode?: string | null;
    sourceLabelAr: string;
    actionType: string;
    actionLabelAr: string;
    actionTarget: string;
    requiresAction: boolean;
    actionState: "OPEN" | "COMPLETED" | "EXPIRED" | "UNAVAILABLE_ENTITY";
    readAt?: Date | null;
    createdAt: Date;
  }> = [
    // --- Factory Manager (USR-FM-001) ---
    {
      notificationId: "NTF-FM-101",
      eventId: "EVT-2026-0901",
      eventType: "order.awaiting_approval",
      recipientUserId: "USR-FM-001",
      recipientRole: "factory_manager",
      category: "approvals",
      severity: "urgent",
      titleAr: "طلب بانتظار اعتماد مدير المصنع",
      messageAr:
        "أكملت منسقة الطلبات المراجعة الفنية للطلب ORD-2026-0046 (مجموعة دار العمران — 8 أبواب) وأحالته لقرار الاعتماد النهائي.",
      orderCode: "ORD-2026-0046",
      sourceLabelAr: "مكتب تنسيق الطلبات (04/07)",
      actionType: "OPEN_APPROVAL",
      actionLabelAr: "فتح الاعتماد",
      actionTarget: "/approval?orderId=ORD-2026-0046",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: minutesAgo(32),
    },
    {
      notificationId: "NTF-FM-102",
      eventId: "EVT-2026-0904",
      eventType: "revision.awaiting_approval",
      recipientUserId: "USR-FM-001",
      recipientRole: "factory_manager",
      category: "revisions",
      severity: "important",
      titleAr: "مراجعة ما بعد الاعتماد تحتاج موافقة",
      messageAr:
        "المراجعة الهندسية R01 على الطلب ORD-2026-0064 (تعديل تشطيب 3 أبواب إلى جوز داكن) مكتملة التقييم وتنتظر قرار الاعتماد.",
      orderCode: "ORD-2026-0064",
      revisionCode: "R01",
      sourceLabelAr: "إدارة مراجعات المواصفات (08)",
      actionType: "REVIEW_REVISION",
      actionLabelAr: "مراجعة التعديل",
      actionTarget: "/revisions?orderId=ORD-2026-0064",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(3.0),
    },
    {
      notificationId: "NTF-FM-103",
      eventId: "EVT-2026-0909",
      eventType: "payment.pending_confirmation",
      recipientUserId: "USR-FM-001",
      recipientRole: "factory_manager",
      category: "payments",
      severity: "important",
      titleAr: "دفعة معلقة بانتظار التأكيد المالي",
      messageAr:
        "سجل المندوب خالد العتيبي حوالة بقيمة 5,000.00 ر.س على الطلب المرجعي ORD-2026-0042. الرصيد المؤكد المتبقي ما زال 16,024.50 ر.س حتى التحقق.",
      orderCode: "ORD-2026-0042",
      sourceLabelAr: "المدفوعات والتحصيلات (15)",
      actionType: "REVIEW_PAYMENT",
      actionLabelAr: "مراجعة الدفعة",
      actionTarget: "/payments?orderId=ORD-2026-0042",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(4.2),
    },
    {
      notificationId: "NTF-FM-104",
      eventId: "EVT-2026-0910",
      eventType: "payment.ready_unpaid",
      recipientUserId: "USR-FM-001",
      recipientRole: "factory_manager",
      category: "delivery",
      severity: "important",
      titleAr: "طلب جاهز بالكامل مع حجز تسليم مالي",
      messageAr:
        "الطلب ORD-2026-0058 (8/8 أبواب مجتازة للجودة) جاهز بالكامل لكنه محجوز عن إصدار إذن التسليم لوجود رصيد غير مسدد قدره 3,000.00 ر.س.",
      orderCode: "ORD-2026-0058",
      sourceLabelAr: "بوابة التسليم والمالية (15/16)",
      actionType: "OPEN_PAYMENTS",
      actionLabelAr: "متابعة التحصيل",
      actionTarget: "/payments?orderId=ORD-2026-0058",
      requiresAction: true,
      actionState: "OPEN",
      readAt: hoursAgo(12), // Demonstrates urgent/important READ notification still needing action!
      createdAt: hoursAgo(18.5),
    },
    {
      notificationId: "NTF-FM-105",
      eventId: "EVT-2026-0912",
      eventType: "order.delivered",
      recipientUserId: "USR-FM-001",
      recipientRole: "factory_manager",
      category: "delivery",
      severity: "normal",
      titleAr: "توثيق تسليم ميداني مكتمل (POD)",
      messageAr:
        "تم توثيق استلام الطلب ORD-2026-0070 (3 أبواب) بتوقيع المستلم في الموقع وإخراج الوحدات تلقائياً من لوحة الإنتاج.",
      orderCode: "ORD-2026-0070",
      sourceLabelAr: "إذن التسليم والشحن (16)",
      actionType: "OPEN_DELIVERY",
      actionLabelAr: "عرض سجل التسليم",
      actionTarget: "/delivery?orderId=ORD-2026-0070",
      requiresAction: false,
      actionState: "COMPLETED",
      readAt: hoursAgo(20),
      createdAt: daysAgo(1),
    },
    {
      notificationId: "NTF-FM-106",
      eventId: "EVT-2026-0916",
      eventType: "system.admin_alert",
      recipientUserId: "USR-FM-001",
      recipientRole: "factory_manager",
      category: "system",
      severity: "normal",
      titleAr: "مرجع أرشيف طلب سابق غير متاح حالياً",
      messageAr:
        "إشعار مرجعي مرتبط بالطلب المؤرشف ORD-2025-0099 من العام الماضي؛ تم نقل السجل إلى الأرشيف المغلق.",
      orderCode: "ORD-2025-0099",
      sourceLabelAr: "حوكمة النظام والأرشيف",
      actionType: "OPEN_ARCHIVED",
      actionLabelAr: "فتح المرجع",
      actionTarget: "/archived-legacy/ORD-2025-0099",
      requiresAction: false,
      actionState: "UNAVAILABLE_ENTITY",
      readAt: daysAgo(4),
      createdAt: daysAgo(5),
    },

    // --- Production Manager (USR-PM-001) ---
    {
      notificationId: "NTF-PM-201",
      eventId: "EVT-2026-0905",
      eventType: "production.delayed",
      recipientUserId: "USR-PM-001",
      recipientRole: "production_manager",
      category: "production",
      severity: "urgent",
      titleAr: "باب متأخر تشغيلياً في الخط الآلي",
      messageAr:
        "تجاوز الباب DR-000488 (الطلب ORD-2026-0042) المدة المرجعية في محطة الخط الآلي بمقدار 19 دقيقة ويحتاج متابعة فورية.",
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000488",
      sourceLabelAr: "مركز المتأخرات والراكد (13)",
      actionType: "OPEN_DELAYS",
      actionLabelAr: "عرض حالة الباب",
      actionTarget: "/delays?orderId=ORD-2026-0042&doorId=DR-000488",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(2.7),
    },
    {
      notificationId: "NTF-PM-202",
      eventId: "EVT-2026-0906",
      eventType: "production.stopped",
      recipientUserId: "USR-PM-001",
      recipientRole: "production_manager",
      category: "production",
      severity: "urgent",
      titleAr: "توقف باب داخل محطة القص",
      messageAr:
        "تم إيقاف الباب DR-000491 في محطة القص مع تجميد مؤقت التشغيل لحين تأكيد المطابقة الفنية.",
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000491",
      sourceLabelAr: "لوحة قيادة الإنتاج (10)",
      actionType: "OPEN_BOARD",
      actionLabelAr: "فتح لوحة الإنتاج",
      actionTarget: "/production-board?orderId=ORD-2026-0042&doorId=DR-000491",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(3.9),
    },
    {
      notificationId: "NTF-PM-203",
      eventId: "EVT-2026-0907",
      eventType: "production.rework",
      recipientUserId: "USR-PM-001",
      recipientRole: "production_manager",
      category: "quality",
      severity: "important",
      titleAr: "إعادة عمل مفتوحة على الباب DR-000492",
      messageAr:
        "أعادت بوابة الجودة الباب DR-000492 إلى محطة التلبيس لمعالجة تجانس قشرة PVC مع الاحتفاظ الكامل بسجل العمليات السابقة.",
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000492",
      sourceLabelAr: "بوابة فحص الجودة (12)",
      actionType: "OPEN_QUALITY",
      actionLabelAr: "متابعة إعادة العمل",
      actionTarget: "/quality?orderId=ORD-2026-0042&doorId=DR-000492",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(5.4),
    },
    {
      notificationId: "NTF-PM-204",
      eventId: "EVT-2026-0914",
      eventType: "inventory.low_stock",
      recipientUserId: "USR-PM-001",
      recipientRole: "production_manager",
      category: "inventory",
      severity: "important",
      titleAr: "انخفاض رصيد فيلم تشطيب ساج طبيعي",
      messageAr:
        "اقترب رصيد فيلم PVC (ساج طبيعي — MAT-PVC-TEAK) من حد إعادة الطلب وقد يؤثر على دفعات الأسبوع القادم.",
      sourceLabelAr: "المخزون والمواد (14)",
      actionType: "OPEN_INVENTORY",
      actionLabelAr: "فحص المخزون",
      actionTarget: "/inventory",
      requiresAction: true,
      actionState: "OPEN",
      readAt: hoursAgo(15),
      createdAt: hoursAgo(22),
    },

    // --- Coordinator (USR-CO-001) ---
    {
      notificationId: "NTF-CO-301",
      eventId: "EVT-2026-0902",
      eventType: "order.submitted",
      recipientUserId: "USR-CO-001",
      recipientRole: "coordinator",
      category: "orders",
      severity: "important",
      titleAr: "طلب جديد يحتاج إلى مراجعة",
      messageAr:
        "تم إرسال الطلب ORD-2026-0051 (شركة المدار للتعمير — 6 أبواب) للمراجعة الفنية والتحقق من اكتمال المواصفات.",
      orderCode: "ORD-2026-0051",
      sourceLabelAr: "مراجعة الطلبات (04)",
      actionType: "REVIEW_ORDER",
      actionLabelAr: "مراجعة الطلب",
      actionTarget: "/orders/ORD-2026-0051",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(1.4),
    },
    {
      notificationId: "NTF-CO-302",
      eventId: "EVT-2026-0903",
      eventType: "order.correction_requested",
      recipientUserId: "USR-CO-001",
      recipientRole: "coordinator",
      category: "corrections",
      severity: "important",
      titleAr: "مطلوب تصحيح طلب قبل الاعتماد",
      messageAr:
        "طلب مدير المصنع استكمال سماكة الجدار 180 مم واتجاه فتح باب المدخل للطلب ORD-2026-0053 قبل إعادة الإحالة.",
      orderCode: "ORD-2026-0053",
      sourceLabelAr: "المراجعة والاعتماد (07)",
      actionType: "VIEW_CORRECTIONS",
      actionLabelAr: "عرض التصحيحات",
      actionTarget: "/orders/ORD-2026-0053",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(2.1),
    },
    {
      notificationId: "NTF-CO-303",
      eventId: "EVT-2026-0913",
      eventType: "revision.approved",
      recipientUserId: "USR-CO-001",
      recipientRole: "coordinator",
      category: "revisions",
      severity: "normal",
      titleAr: "اعتماد المراجعة R02 للطلب ORD-2026-0065",
      messageAr:
        "اعتمد مدير المصنع المراجعة R02 (ترقية أقفال 4 أبواب إلى خدمة شاقة) وأصبحت النسخة المرجعية للتنسيق.",
      orderCode: "ORD-2026-0065",
      revisionCode: "R02",
      sourceLabelAr: "المراجعات الهندسية (08)",
      actionType: "OPEN_REVISION",
      actionLabelAr: "عرض المراجعة",
      actionTarget: "/revisions?orderId=ORD-2026-0065",
      requiresAction: false,
      actionState: "COMPLETED",
      readAt: hoursAgo(10),
      createdAt: daysAgo(1),
    },

    // --- Sales Rep (USR-SR-001 — خالد العتيبي) ---
    {
      notificationId: "NTF-SR-401",
      eventId: "EVT-2026-0903",
      eventType: "order.correction_requested",
      recipientUserId: "USR-SR-001",
      recipientRole: "sales_rep",
      salesScopeId: "SALES-KHALID",
      category: "corrections",
      severity: "urgent",
      titleAr: "مطلوب تصحيح طلب",
      messageAr:
        "طلب منك مدير المصنع تعديل بعض بيانات الطلب ORD-2026-0053: تأكيد سماكة الجدار 180 مم وتحديد اتجاه فتح باب المدخل الرئيسي.",
      orderCode: "ORD-2026-0053",
      sourceLabelAr: "إدارة الاعتماد (07)",
      actionType: "VIEW_CORRECTIONS",
      actionLabelAr: "عرض التصحيحات",
      actionTarget: "/orders/ORD-2026-0053",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(2.0),
    },
    {
      notificationId: "NTF-SR-402",
      eventId: "EVT-2026-0909",
      eventType: "payment.pending_confirmation",
      recipientUserId: "USR-SR-001",
      recipientRole: "sales_rep",
      salesScopeId: "SALES-KHALID",
      category: "payments",
      severity: "important",
      titleAr: "دفعتك المعلقة قيد المراجعة المالية",
      messageAr:
        "الدفعة المسجلة بقيمة 5,000.00 ر.س للطلب ORD-2026-0042 ما زالت بانتظار تأكيد مسؤول المالية ولا تخفض الرصيد المتبقي بعد.",
      orderCode: "ORD-2026-0042",
      sourceLabelAr: "المدفوعات والتحصيلات (15)",
      actionType: "OPEN_ORDER",
      actionLabelAr: "فتح تفاصيل الطلب",
      actionTarget: "/orders/ORD-2026-0042",
      requiresAction: false,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(4.4),
    },
    {
      notificationId: "NTF-SR-403",
      eventId: "EVT-2026-0910",
      eventType: "payment.ready_unpaid",
      recipientUserId: "USR-SR-001",
      recipientRole: "sales_rep",
      salesScopeId: "SALES-KHALID",
      category: "delivery",
      severity: "important",
      titleAr: "طلب عميلك جاهز بانتظار السداد النهائي",
      messageAr:
        "الطلب ORD-2026-0058 (شركة الأفق — 8/8 أبواب جاهزة) بانتظار تسوية 3,000.00 ر.س لإصدار إذن التسليم.",
      orderCode: "ORD-2026-0058",
      sourceLabelAr: "التحصيلات والتسليم (15)",
      actionType: "OPEN_PAYMENTS",
      actionLabelAr: "عرض حالة السداد",
      actionTarget: "/payments?orderId=ORD-2026-0058",
      requiresAction: true,
      actionState: "OPEN",
      readAt: hoursAgo(11),
      createdAt: daysAgo(1),
    },

    // --- Finance Officer (USR-FO-001 — أ. سارة العجلان) ---
    {
      notificationId: "NTF-FO-501",
      eventId: "EVT-2026-0909",
      eventType: "payment.pending_confirmation",
      recipientUserId: "USR-FO-001",
      recipientRole: "finance_officer",
      category: "payments",
      severity: "urgent",
      titleAr: "دفعة تحتاج إلى تأكيد استلام",
      messageAr:
        "حوالة بمبلغ 5,000.00 ر.س مسجلة على الطلب ORD-2026-0042 (مؤسسة الريان للمقاولات) بانتظار المطابقة البنكية والتأكيد.",
      orderCode: "ORD-2026-0042",
      sourceLabelAr: "المدفوعات والتحصيلات (15)",
      actionType: "REVIEW_PAYMENT",
      actionLabelAr: "مراجعة الدفعة",
      actionTarget: "/payments?orderId=ORD-2026-0042",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(4.3),
    },
    {
      notificationId: "NTF-FO-502",
      eventId: "EVT-2026-0910",
      eventType: "payment.ready_unpaid",
      recipientUserId: "USR-FO-001",
      recipientRole: "finance_officer",
      category: "payments",
      severity: "important",
      titleAr: "طلب جاهز مع رصيد غير مسدد (حجز تسليم)",
      messageAr:
        "الطلب ORD-2026-0058 جاهز منذ 3 أيام ومتبقي عليه 3,000.00 ر.س غير مسددة؛ إذن التسليم محجوز تلقائياً.",
      orderCode: "ORD-2026-0058",
      sourceLabelAr: "إدارة الذمم المدينة (15)",
      actionType: "OPEN_PAYMENTS",
      actionLabelAr: "فتح كشف الحساب",
      actionTarget: "/payments?orderId=ORD-2026-0058",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(18),
    },

    // --- Quality Inspector (USR-QI-001 — م. نورة الدوسري) ---
    {
      notificationId: "NTF-QI-601",
      eventId: "EVT-2026-0908",
      eventType: "quality.pending_inspection",
      recipientUserId: "USR-QI-001",
      recipientRole: "quality_inspector",
      category: "quality",
      severity: "urgent",
      titleAr: "باب بانتظار فحص الجودة النهائي",
      messageAr:
        "الباب DR-000489 (الطلب ORD-2026-0042) أتم محطة التغليف ووصل إلى طابور بوابة الجودة المستقلة للفحص.",
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000489",
      sourceLabelAr: "بوابة الجودة (12)",
      actionType: "OPEN_QUALITY",
      actionLabelAr: "فتح الفحص",
      actionTarget: "/quality?orderId=ORD-2026-0042&doorId=DR-000489",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(3.4),
    },

    // --- Warehouse Officer (USR-WO-001 — أ. فهد المطيري) ---
    {
      notificationId: "NTF-WO-701",
      eventId: "EVT-2026-0914",
      eventType: "inventory.low_stock",
      recipientUserId: "USR-WO-001",
      recipientRole: "warehouse_officer",
      category: "inventory",
      severity: "important",
      titleAr: "مادة وصلت إلى حد إعادة الطلب",
      messageAr:
        "رصيد فيلم تشطيب ساج طبيعي (MAT-PVC-TEAK) دون حد الأمان التشغيلي؛ يرجى مراجعة الحجوزات والتوريد.",
      sourceLabelAr: "المخزون والمواد (14)",
      actionType: "OPEN_INVENTORY",
      actionLabelAr: "فتح المستودع",
      actionTarget: "/inventory",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(21),
    },

    // --- Station Worker (USR-SW-002 — أحمد الحربي — محطة القص فقط!) ---
    {
      notificationId: "NTF-SW-801",
      eventId: "EVT-2026-0906",
      eventType: "production.stopped",
      recipientUserId: "USR-SW-002",
      recipientRole: "station_worker",
      stationScopeCode: "CUTTING",
      category: "production",
      severity: "urgent",
      titleAr: "توقف مسجل في محطة القص (DR-000491)",
      messageAr:
        "الباب DR-000491 موقوف مؤقتاً في محطتك (القص) مع تجميد المؤقت — بانتظار اعتماد الاستئناف من مدير الإنتاج.",
      orderCode: "ORD-2026-0042",
      doorCode: "DR-000491",
      sourceLabelAr: "شاشة المحطة — القص (11)",
      actionType: "OPEN_STATION",
      actionLabelAr: "فتح شاشة المحطة",
      actionTarget: "/station?station=CUTTING&doorId=DR-000491",
      requiresAction: true,
      actionState: "OPEN",
      readAt: null,
      createdAt: hoursAgo(3.8),
    },

    // --- Distributor 1 (USR-DIST-001 — BP-DIST-MODERN معرض الأبواب الحديثة — جدة) ---
    {
      notificationId: "NTF-DIST1-901",
      eventId: "EVT-2026-0911",
      eventType: "order.approved",
      recipientUserId: "USR-DIST-001",
      recipientRole: "distributor",
      linkedDistributorId: "BP-DIST-MODERN",
      category: "orders",
      severity: "normal",
      titleAr: "تحديث مرحلة الإنتاج للطلب ORD-2026-0042",
      messageAr:
        "الطلب ORD-2026-0042 (مؤسسة الريان للمقاولات) قيد التصنيع وفق النسخة المعتمدة R02، واكتمل تجهيز 7 أبواب من أصل 12 باباً حتى الآن.",
      orderCode: "ORD-2026-0042",
      sourceLabelAr: "بوابة الموزع — سنديان",
      actionType: "OPEN_TRACK",
      actionLabelAr: "متابعة حالة الطلب",
      actionTarget: "/orders/ORD-2026-0042?role=distributor",
      requiresAction: false,
      actionState: "COMPLETED",
      readAt: null,
      createdAt: hoursAgo(6),
    },
    {
      notificationId: "NTF-DIST1-902",
      eventId: "EVT-2026-0912",
      eventType: "order.delivered",
      recipientUserId: "USR-DIST-001",
      recipientRole: "distributor",
      linkedDistributorId: "BP-DIST-MODERN",
      category: "delivery",
      severity: "normal",
      titleAr: "تأكيد تسليم الطلب ORD-2026-0070",
      messageAr:
        "تم تسجيل تسليم جميع أبواب الطلب ORD-2026-0070 (3 أبواب) بنجاح لحساب معرض الأبواب الحديثة — جدة.",
      orderCode: "ORD-2026-0070",
      sourceLabelAr: "بوابة التسليم — سنديان",
      actionType: "OPEN_TRACK",
      actionLabelAr: "عرض ملخص التسليم",
      actionTarget: "/track?code=ORD-2026-0070",
      requiresAction: false,
      actionState: "COMPLETED",
      readAt: hoursAgo(14),
      createdAt: daysAgo(1),
    },

    // --- Distributor 2 (USR-DIST-NAJD — BP-DIST-NAJD معرض نجد — STRICTLY ISOLATED!) ---
    {
      notificationId: "NTF-DIST2-951",
      eventId: "EVT-2026-0915",
      eventType: "order.approved",
      recipientUserId: "USR-DIST-NAJD",
      recipientRole: "distributor",
      linkedDistributorId: "BP-DIST-NAJD",
      category: "approvals",
      severity: "important",
      titleAr: "تم اعتماد طلبكم ORD-2026-0067",
      messageAr:
        "تمت الموافقة الرسمية على الطلب ORD-2026-0067 (9 أبواب) لحساب معرض نجد للديكور والأبواب — الرياض.",
      orderCode: "ORD-2026-0067",
      sourceLabelAr: "بوابة الموزع — سنديان",
      actionType: "OPEN_TRACK",
      actionLabelAr: "تتبع الطلب",
      actionTarget: "/track?code=ORD-2026-0067",
      requiresAction: false,
      actionState: "COMPLETED",
      readAt: null,
      createdAt: hoursAgo(4.9),
    },

    // --- Customer (USR-CUST-001 — BP-CUST-RAYYAN مؤسسة الريان للمقاولات) ---
    {
      notificationId: "NTF-CUST-981",
      eventId: "EVT-2026-0911",
      eventType: "order.approved",
      recipientUserId: "USR-CUST-001",
      recipientRole: "customer",
      linkedCustomerId: "BP-CUST-RAYYAN",
      category: "orders",
      severity: "normal",
      titleAr: "تحديث تقدم طلبكم ORD-2026-0042",
      messageAr:
        "مرحباً مؤسسة الريان للمقاولات، طلبكم رقم ORD-2026-0042 قيد التصنيع، وقد اكتمل فحص 7 أبواب من أصل 12 باباً بنجاح.",
      orderCode: "ORD-2026-0042",
      sourceLabelAr: "بوابة العميل — مصنع سنديان",
      actionType: "OPEN_TRACK",
      actionLabelAr: "تتبع الطلب",
      actionTarget: "/track?code=ORD-2026-0042",
      requiresAction: false,
      actionState: "COMPLETED",
      readAt: null,
      createdAt: hoursAgo(5.8),
    },
  ];

  for (const n of notificationSpecs) {
    const existing = await prisma.commsUserNotification.findUnique({
      where: { notificationId: n.notificationId },
    });
    if (existing) continue;

    await prisma.commsUserNotification.create({
      data: {
        notificationId: n.notificationId,
        eventRecordId: eventRecordMap.get(n.eventId) ?? null,
        eventId: n.eventId,
        eventType: n.eventType,
        recipientUserId: n.recipientUserId,
        recipientRole: n.recipientRole,
        linkedDistributorId: n.linkedDistributorId ?? null,
        linkedCustomerId: n.linkedCustomerId ?? null,
        salesScopeId: n.salesScopeId ?? null,
        stationScopeCode: n.stationScopeCode ?? null,
        category: n.category,
        severity: n.severity,
        titleAr: n.titleAr,
        messageAr: n.messageAr,
        orderCode: n.orderCode ?? null,
        doorCode: n.doorCode ?? null,
        revisionCode: n.revisionCode ?? null,
        sourceLabelAr: n.sourceLabelAr,
        actionType: n.actionType,
        actionLabelAr: n.actionLabelAr,
        actionTarget: n.actionTarget,
        requiresAction: n.requiresAction,
        actionState: n.actionState,
        isSimulated: false,
        readAt: n.readAt ?? null,
        source: "SEEDED",
        createdAt: n.createdAt,
      },
    });
  }

  // =========================================================================
  // 5. Seed Delivery Attempts (MOCK_SENT, FAILED, and 1 clearly marked SENT_EXAMPLE)
  // =========================================================================
  const attemptSpecs: Array<{
    attemptId: string;
    eventId: string;
    eventType: CommsEventType;
    templateId: string;
    templateCode: string;
    templateNameAr: string;
    templateVersionId: string;
    recipientRef: string;
    recipientNameAr: string;
    recipientMaskedContact: string;
    recipientType: RecipientTypeKey;
    linkedDistributorId?: string | null;
    linkedCustomerId?: string | null;
    orderCode: string;
    renderedMessage: string;
    channel: "WHATSAPP_SIMULATION" | "WHATSAPP_HISTORICAL_EXAMPLE";
    mode: "SIMULATION" | "HISTORICAL_EXAMPLE";
    status: "MOCK_SENT" | "FAILED" | "SENT_EXAMPLE";
    failureReasonCode?: string | null;
    failureReasonAr?: string | null;
    resultSourceAr: string;
    initiatedById: string;
    initiatedByName: string;
    initiatedByRole: string;
    isHistoricalExample: boolean;
    attemptedAt: Date;
  }> = [
    {
      attemptId: "ATT-SIM-1001",
      eventId: "EVT-2026-0911",
      eventType: "order.approved",
      templateId: "TPL-WA-APPROVED",
      templateCode: "WA-APPROVED",
      templateNameAr: "إشعار اعتماد الطلب تجارياً وفنياً",
      templateVersionId: "WA-APPROVED-V1",
      recipientRef: "BP-CUST-RAYYAN",
      recipientNameAr: "مؤسسة الريان للمقاولات",
      recipientMaskedContact: "+9665****30 (تجريبي)",
      recipientType: "CUSTOMER",
      linkedDistributorId: "BP-DIST-MODERN",
      linkedCustomerId: "BP-CUST-RAYYAN",
      orderCode: "ORD-2026-0042",
      renderedMessage:
        "مرحباً مؤسسة الريان للمقاولات، تمت الموافقة على طلبكم رقم ORD-2026-0042 بإجمالي 12 باباً. يمكنكم متابعة حالته عبر القنوات المعتمدة لدى سنديان: [رابط محاكاة غير قابل للإرسال: /track?code=ORD-2026-0042]",
      channel: "WHATSAPP_SIMULATION",
      mode: "SIMULATION",
      status: "MOCK_SENT",
      resultSourceAr: "محاكاة محلية — لم تُرسل رسالة حقيقية",
      initiatedById: "USR-FM-001",
      initiatedByName: "م. عبدالكريم السديري",
      initiatedByRole: "factory_manager",
      isHistoricalExample: false,
      attemptedAt: daysAgo(2),
    },
    {
      attemptId: "ATT-SIM-1002",
      eventId: "EVT-2026-0910",
      eventType: "order.ready",
      templateId: "TPL-WA-READY",
      templateCode: "WA-READY",
      templateNameAr: "إشعار اكتمال تصنيع وجاهزية الطلب",
      templateVersionId: "WA-READY-V1",
      recipientRef: "BP-CUST-OFOQ",
      recipientNameAr: "شركة الأفق للمشاريع السكنية",
      recipientMaskedContact: "+9665****90 (تجريبي)",
      recipientType: "CUSTOMER",
      linkedCustomerId: "BP-CUST-OFOQ",
      orderCode: "ORD-2026-0058",
      renderedMessage:
        "مرحباً شركة الأفق للمشاريع السكنية، اكتمل تصنيع وفحص جميع أبواب طلبكم رقم ORD-2026-0058 (8 من 8 باب)، وأصبح الطلب جاهزاً. سيتم استكمال ترتيبات التسليم وفق شروط السداد والإجراءات المعتمدة (الرصيد المتبقي: 3,000.00 ر.س).",
      channel: "WHATSAPP_SIMULATION",
      mode: "SIMULATION",
      status: "MOCK_SENT",
      resultSourceAr: "محاكاة محلية — لم تُرسل رسالة حقيقية",
      initiatedById: "USR-FM-001",
      initiatedByName: "م. عبدالكريم السديري",
      initiatedByRole: "factory_manager",
      isHistoricalExample: false,
      attemptedAt: hoursAgo(18),
    },
    {
      attemptId: "ATT-SIM-1003",
      eventId: "EVT-2026-0902",
      eventType: "order.submitted",
      templateId: "TPL-WA-SUBMITTED",
      templateCode: "WA-SUBMITTED",
      templateNameAr: "إشعار استلام الطلب للمراجعة",
      templateVersionId: "WA-SUBMITTED-V1",
      recipientRef: "BP-CUST-NOKHBA",
      recipientNameAr: "مؤسسة النخبة للتشطيبات",
      recipientMaskedContact: "لا يوجد رقم مسجل",
      recipientType: "CUSTOMER",
      linkedCustomerId: "BP-CUST-NOKHBA",
      orderCode: "ORD-2026-0059",
      renderedMessage:
        "مرحباً مؤسسة النخبة للتشطيبات، تم استلام طلبكم رقم ORD-2026-0059 وإحالته للمراجعة. سنوافيكم بالتحديثات عند استكمال الإجراءات. شكراً لاختياركم مصنع سنديان لأبواب WPC.",
      channel: "WHATSAPP_SIMULATION",
      mode: "SIMULATION",
      status: "FAILED",
      failureReasonCode: "NO_RECIPIENT_PHONE",
      failureReasonAr:
        "لا يوجد رقم مستلم مسجل وموثق لهذه الجهة التجارية (مؤسسة النخبة للتشطيبات).",
      resultSourceAr: "فشل محاكاة موثق — تحقق قبل الإرسال",
      initiatedById: "USR-FM-001",
      initiatedByName: "م. عبدالكريم السديري",
      initiatedByRole: "factory_manager",
      isHistoricalExample: false,
      attemptedAt: hoursAgo(9),
    },
    {
      attemptId: "ATT-SIM-1004",
      eventId: "EVT-2026-0913",
      eventType: "revision.updated",
      templateId: "TPL-WA-REVISION",
      templateCode: "WA-REVISION",
      templateNameAr: "إشعار تحديث مراجعة المواصفات (ECM)",
      templateVersionId: "WA-REVISION-V1",
      recipientRef: "BP-DIST-MODERN",
      recipientNameAr: "معرض الأبواب الحديثة — جدة",
      recipientMaskedContact: "+9665****40 (تجريبي)",
      recipientType: "DISTRIBUTOR",
      linkedDistributorId: "BP-DIST-MODERN",
      orderCode: "ORD-2026-0065",
      renderedMessage:
        "نود إشعاركم بوجود تحديث على مراجعة الطلب رقم ORD-2026-0065، رقم المراجعة R02. حالة المراجعة: معتمدة. ملخص التعديل: ترقية أقفال 4 أبواب إلى أقفال خدمة شاقة مع فرق سعري معتمد +1,150 ر.س.",
      channel: "WHATSAPP_SIMULATION",
      mode: "SIMULATION",
      status: "FAILED",
      failureReasonCode: "SIMULATED_PROVIDER_FAILURE",
      failureReasonAr:
        "فشل تجريبي لمزود الرسائل (Simulated Provider Error 504 — Timeout).",
      resultSourceAr: "فشل محاكاة موثق — سيناريو اختبار مزود",
      initiatedById: "USR-FM-001",
      initiatedByName: "م. عبدالكريم السديري",
      initiatedByRole: "factory_manager",
      isHistoricalExample: false,
      attemptedAt: hoursAgo(6),
    },
    {
      attemptId: "ATT-EX-1005",
      eventId: "EVT-2026-0912",
      eventType: "order.delivered",
      templateId: "TPL-WA-DELIVERED",
      templateCode: "WA-DELIVERED",
      templateNameAr: "إشعار توثيق التسليم الفعلي للطلب",
      templateVersionId: "WA-DELIVERED-V1",
      recipientRef: "BP-DIST-MODERN",
      recipientNameAr: "معرض الأبواب الحديثة — جدة",
      recipientMaskedContact: "+9665****40 (مثال تاريخي)",
      recipientType: "DISTRIBUTOR",
      linkedDistributorId: "BP-DIST-MODERN",
      orderCode: "ORD-2026-0070",
      renderedMessage: `مرحباً مجمع الياسمين السكني، تم تسجيل تسليم الطلب رقم ORD-2026-0070 بتاريخ ${daysAgo(1).toISOString().slice(0, 10)}. نشكركم على ثقتكم بـ مصنع سنديان لأبواب WPC.`,
      channel: "WHATSAPP_HISTORICAL_EXAMPLE",
      mode: "HISTORICAL_EXAMPLE",
      status: "SENT_EXAMPLE",
      resultSourceAr: HISTORICAL_SENT_EXAMPLE_DISCLAIMER_AR,
      initiatedById: "USR-FM-001",
      initiatedByName: "م. عبدالكريم السديري",
      initiatedByRole: "factory_manager",
      isHistoricalExample: true,
      attemptedAt: daysAgo(1),
    },
  ];

  for (const att of attemptSpecs) {
    const existing = await prisma.commsMessageAttempt.findUnique({
      where: { attemptId: att.attemptId },
    });
    if (existing) continue;

    const logicalKey = buildLogicalAttemptKey({
      eventId: att.eventId,
      channel: att.channel,
      recipientRef: att.recipientRef,
      templateVersionId: att.templateVersionId,
    });

    await prisma.commsMessageAttempt.create({
      data: {
        attemptId: att.attemptId,
        idempotencyLogicalKey: logicalKey,
        eventRecordId: eventRecordMap.get(att.eventId) ?? null,
        eventId: att.eventId,
        eventType: att.eventType,
        templateRecordId: templateRecordMap.get(att.templateId) ?? null,
        templateId: att.templateId,
        templateCode: att.templateCode,
        templateNameAr: att.templateNameAr,
        templateVersionId: att.templateVersionId,
        recipientRef: att.recipientRef,
        recipientNameAr: att.recipientNameAr,
        recipientMaskedContact: att.recipientMaskedContact,
        recipientType: att.recipientType,
        linkedDistributorId: att.linkedDistributorId ?? null,
        linkedCustomerId: att.linkedCustomerId ?? null,
        orderCode: att.orderCode,
        renderedMessage: att.renderedMessage,
        channel: att.channel,
        mode: att.mode,
        status: att.status,
        failureReasonCode: att.failureReasonCode ?? null,
        failureReasonAr: att.failureReasonAr ?? null,
        resultSourceAr: att.resultSourceAr,
        initiatedById: att.initiatedById,
        initiatedByName: att.initiatedByName,
        initiatedByRole: att.initiatedByRole,
        isHistoricalExample: att.isHistoricalExample,
        source: "SEEDED",
        attemptedAt: att.attemptedAt,
      },
    });
  }

  // =========================================================================
  // 6. Seed Initial Communications Audit Events
  // =========================================================================
  const auditSpecs = [
    {
      auditId: "AUD-COM-001",
      action: "TEMPLATE_VERSION_ACTIVATED",
      entityType: "TEMPLATE_VERSION",
      entityId: "TPL-WA-APPROVED",
      templateCode: "WA-APPROVED",
      versionId: "WA-APPROVED-V1",
      orderCode: null,
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: "مسودة تأسيسية",
      nextValueAr: "نشط في المحاكاة — WA-APPROVED-V1",
      occurredAt: daysAgo(25),
    },
    {
      auditId: "AUD-COM-002",
      action: "TEMPLATE_VERSION_ACTIVATED",
      entityType: "TEMPLATE_VERSION",
      entityId: "TPL-WA-READY",
      templateCode: "WA-READY",
      versionId: "WA-READY-V1",
      orderCode: null,
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: "مسودة تأسيسية",
      nextValueAr: "نشط في المحاكاة — WA-READY-V1",
      occurredAt: daysAgo(20),
    },
    {
      auditId: "AUD-COM-003",
      action: "SIMULATION_ATTEMPT_RECORDED",
      entityType: "ATTEMPT",
      entityId: "ATT-SIM-1001",
      templateCode: "WA-APPROVED",
      versionId: "WA-APPROVED-V1",
      orderCode: "ORD-2026-0042",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: null,
      nextValueAr: "وهمي (محاكاة محلية — لم تُرسل رسالة حقيقية)",
      occurredAt: daysAgo(2),
    },
    {
      auditId: "AUD-COM-004",
      action: "SIMULATION_ATTEMPT_FAILED",
      entityType: "ATTEMPT",
      entityId: "ATT-SIM-1003",
      templateCode: "WA-SUBMITTED",
      versionId: "WA-SUBMITTED-V1",
      orderCode: "ORD-2026-0059",
      actorId: "USR-FM-001",
      actorName: "م. عبدالكريم السديري",
      actorRole: "factory_manager",
      previousValueAr: null,
      nextValueAr: "فشل تجريبي — لا يوجد رقم مستلم مسجل للجهة التجارية",
      occurredAt: hoursAgo(9),
    },
  ];

  for (const aud of auditSpecs) {
    const existing = await prisma.commsAuditEvent.findUnique({
      where: { auditId: aud.auditId },
    });
    if (existing) continue;
    await prisma.commsAuditEvent.create({
      data: {
        auditId: aud.auditId,
        action: aud.action,
        entityType: aud.entityType,
        entityId: aud.entityId,
        templateCode: aud.templateCode,
        versionId: aud.versionId,
        orderCode: aud.orderCode,
        actorId: aud.actorId,
        actorName: aud.actorName,
        actorRole: aud.actorRole,
        previousValueAr: aud.previousValueAr,
        nextValueAr: aud.nextValueAr,
        detailsJson: Prisma.JsonNull,
        source: "SEEDED",
        occurredAt: aud.occurredAt,
      },
    });
  }
}
