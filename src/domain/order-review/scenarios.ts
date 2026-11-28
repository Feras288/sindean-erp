import {
  REFERENCE_CUSTOMER_ALRAYYAN,
  createDraftCode,
} from "@/domain/cpq/demo-scenarios";
import type { CpqOrderLine, CpqRoleContext } from "@/domain/cpq/types";
import {
  ORDER_REVIEW_SCHEMA_VERSION,
  type OrderReviewDraft,
  type OrderReviewScenarioDefinition,
  type OrderReviewScenarioId,
  type ReviewPaymentState,
} from "./types";

function makeBlankPayment(overrides?: Partial<ReviewPaymentState>): ReviewPaymentState {
  return {
    amountSar: 0,
    method: null,
    referenceCode: "",
    repName: "خالد العتيبي",
    handoverDate: new Date().toISOString().slice(0, 10),
    notes: "",
    receipt: null,
    confirmedPaidHalala: 0,
    ...overrides,
  };
}

/**
 * Canonical 3-line / 12-door reference lines for ORD-2026-0042
 * (FLAT 5 + LINE-H 4 + GLASS-S 3 = 12 doors).
 */
export function buildReferenceOrd42Lines(): CpqOrderLine[] {
  return [
    {
      lineId: "LN-01",
      quantity: 5,
      locationNote: "غرف النوم — الدور الأول (فيلا 1 إلى 5)",
      notes: "توريد كامل مع حلق WPC وبراويز من جهتين وقفل خصوصية",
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
        lockType: "privacy",
      },
    },
    {
      lineId: "LN-02",
      quantity: 4,
      locationNote: "الممرات والمكاتب الإدارية",
      notes: "خطوط أفقية CNC مع مقابض قياسية وتشطيب ساج طبيعي",
      configuration: {
        leafType: "single",
        openingWidthMm: 1000,
        openingHeightMm: 2200,
        wallThicknessMm: 180,
        model: "LINE-H",
        color: "natural_teak",
        hingeSide: "left",
        swingDirection: "push",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
    {
      lineId: "LN-03",
      quantity: 3,
      locationNote: "غرف المعيشة والصالات الداخلية",
      notes: "زجاج أمان مصنفر 6 مم بلون أبيض ثلجي",
      configuration: {
        leafType: "single",
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "GLASS-S",
        color: "snow_white",
        hingeSide: "right",
        swingDirection: "pull",
        frameOption: "with_frame",
        architraveOption: "both_sides",
        lockType: "standard",
      },
    },
  ];
}

export function buildReferenceDemoDraft(
  roleContext: CpqRoleContext = "distributor"
): OrderReviewDraft {
  return {
    schemaVersion: ORDER_REVIEW_SCHEMA_VERSION,
    draftId: "DFT-REF-0042",
    roleContext,
    isReferenceScenario: true,
    referenceOrderCode: "ORD-2026-0042",
    isDatabaseDraft: false,
    customer: {
      ...REFERENCE_CUSTOMER_ALRAYYAN,
      city: "جدة",
      address: "حي الشاطئ، شارع الأمير فيصل بن فهد، مجمع الريان السكني",
    },
    distributorName: "معرض الأبواب الحديثة — جدة",
    salesRepName: "خالد العتيبي",
    lines: buildReferenceOrd42Lines(),
    attachments: [],
    payment: makeBlankPayment(),
    notes: "سيناريو عرض مرجعي مطابق للطلب ORD-2026-0042 (12 باباً في 3 بنود) — جاهز للمراجعة والإرسال بعد إكمال الإقرارين.",
    updatedAt: new Date().toISOString(),
  };
}

/**
 * All 8 Mandatory Test Scenarios from Prompt 04 Section 24.
 * Strictly executed through the exact same validation, pricing, and submission engine!
 */
export const ORDER_REVIEW_SCENARIOS: OrderReviewScenarioDefinition[] = [
  {
    id: "ready_reference",
    badgeAr: "سيناريو 1",
    titleAr: "طلب جاهز للإرسال (ORD-2026-0042)",
    descriptionAr:
      "عميل مكتمل + 3 بنود صالحة (12 باباً: FLAT وLINE-H وGLASS-S) + إجماليات صحيحة وإقرارات غير محددة افتراضياً.",
    buildDraft: (role) => buildReferenceDemoDraft(role),
  },
  {
    id: "blocking_width_error",
    badgeAr: "سيناريو 2",
    titleAr: "خطأ مانع (عرض 1300 مم)",
    descriptionAr:
      "بند بعرض 1300 مم لضلفة واحدة يتجاوز الحد الأقصى (1200 مم) — يظهر الخطأ بوضوح ويُمنع الإرسال دون تعديل تلقائي.",
    buildDraft: (role) => {
      const base = buildReferenceDemoDraft(role);
      base.draftId = createDraftCode();
      base.isReferenceScenario = false;
      base.referenceOrderCode = undefined;
      base.lines[1] = {
        ...base.lines[1]!,
        locationNote: "مدخل المجلس — فتحة عريضة 1300 مم",
        configuration: {
          ...base.lines[1]!.configuration,
          leafType: "single",
          openingWidthMm: 1300,
        },
      };
      base.notes = "سيناريو اختبار خطأ مانع في عرض الفتحة (1300 مم).";
      return base;
    },
  },
  {
    id: "non_blocking_warnings",
    badgeAr: "سيناريو 3",
    titleAr: "تحذيرات غير مانعة",
    descriptionAr:
      "جميع البنود صالحة مع تحذير عرض قريب من الحد الأعلى (1150 مم) وقفل بمواصفات خاصة — يتطلب إقرار الاطلاع على التحذيرات.",
    buildDraft: (role) => {
      const base = buildReferenceDemoDraft(role);
      base.draftId = createDraftCode();
      base.isReferenceScenario = false;
      base.referenceOrderCode = undefined;
      base.lines[0] = {
        ...base.lines[0]!,
        configuration: {
          ...base.lines[0]!.configuration,
          openingWidthMm: 1150,
          lockType: "special_heavy",
        },
      };
      base.notes = "سيناريو اختبار التحذيرات غير المانعة وإقرار الاطلاع عليها.";
      return base;
    },
  },
  {
    id: "cash_with_rep",
    badgeAr: "سيناريو 4",
    titleAr: "دفعة نقدية مع المندوب",
    descriptionAr:
      "دفعة مقدمة 5,000 ر.س نقداً مع المندوب: تظهر رسالة انتظار تأكيد الاستلام ولا تُخصم من الرصيد غير المسدد المؤكد.",
    buildDraft: (role) => {
      const base = buildReferenceDemoDraft(role);
      base.draftId = createDraftCode();
      base.isReferenceScenario = false;
      base.referenceOrderCode = undefined;
      base.payment = makeBlankPayment({
        amountSar: 5000,
        method: "cash_with_rep",
        repName: "خالد العتيبي",
        handoverDate: new Date().toISOString().slice(0, 10),
        notes: "تم استلام المبلغ نقداً بموقع المشروع بانتظار توريده وتأكيد مدير المصنع.",
        confirmedPaidHalala: 0,
      });
      return base;
    },
  },
  {
    id: "missing_attachments",
    badgeAr: "سيناريو 5",
    titleAr: "مرفقات غير متاحة محلياً",
    descriptionAr:
      "ملفات مسجلة في بيانات JSON دون وجود الملف الفعلي في ذاكرة الصفحة — تظهر البيانات الوصفية وزر إعادة الإرفاق دون صور وهمية.",
    buildDraft: (role) => {
      const base = buildReferenceDemoDraft(role);
      base.draftId = createDraftCode();
      base.isReferenceScenario = false;
      base.referenceOrderCode = undefined;
      base.attachments = [
        {
          id: "att-json-01",
          lineId: "LN-01",
          fileName: "opening-bedroom-north.jpg",
          mimeType: "image/jpeg",
          sizeBytes: 428100,
          note: "صورة فتحة غرفة النوم الرئيسية مع القياس الليزري",
          annotations: [
            {
              id: "ann-1",
              axis: "width",
              x1Pct: 20,
              y1Pct: 50,
              x2Pct: 80,
              y2Pct: 50,
              label: "900 مم",
            },
          ],
          persistedLocallyOnly: true,
          addedAt: new Date().toISOString(),
          kind: "field_photo",
          hasLivePreview: false,
          reattachRequired: true,
        },
        {
          id: "att-json-02",
          lineId: "LN-02",
          fileName: "floor-plan-first-level.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1280400,
          note: "مخطط معماري لتوزيع أبواب الدور الأول",
          annotations: [],
          persistedLocallyOnly: true,
          addedAt: new Date().toISOString(),
          kind: "pdf",
          hasLivePreview: false,
          reattachRequired: true,
        },
      ];
      return base;
    },
  },
  {
    id: "successful_submit",
    badgeAr: "سيناريو 6",
    titleAr: "مسار الإرسال الناجح (ORD-2026-0042)",
    descriptionAr:
      "طلب مرجعي مكتمل مع دفعة تحويل بنكي لتجربة نافذة التأكيد، التحميل، التحول إلى حالة «مرسل»، شاشة النجاح، التصدير، وواتساب.",
    buildDraft: (role) => {
      const base = buildReferenceDemoDraft(role);
      base.payment = makeBlankPayment({
        amountSar: 4500,
        method: "bank_transfer",
        referenceCode: "TRF-2026-0042",
        notes: "تحويل بنكي عبر مصرف الراجحي بانتظار مطابقة المالية.",
      });
      return base;
    },
  },
  {
    id: "simulated_failure",
    badgeAr: "سيناريو 7",
    titleAr: "فشل الإرسال التجريبي",
    descriptionAr:
      "يحاكي فشل اتصال مؤقت أثناء الإرسال: رسالة واضحة، عدم تغيير الحالة إلى «مرسل»، عدم فقدان البيانات، وإمكانية إعادة المحاولة.",
    simulateFailureOnSubmit: true,
    buildDraft: (role) => {
      const base = buildReferenceDemoDraft(role);
      base.draftId = createDraftCode();
      base.isReferenceScenario = false;
      base.referenceOrderCode = undefined;
      base.notes = "اختبار سيناريو فشل الإرسال المؤقت وإعادة المحاولة بأمان.";
      return base;
    },
  },
  {
    id: "incomplete_order",
    badgeAr: "سيناريو 8",
    titleAr: "طلب غير مكتمل (بدون عميل/بنود)",
    descriptionAr:
      "يعرض قائمة النواقص التفصيلية ويمنع الإرسال مع إجراءات واضحة لاستكمال بيانات العميل أو إضافة بنود.",
    buildDraft: (role) => ({
      schemaVersion: ORDER_REVIEW_SCHEMA_VERSION,
      draftId: createDraftCode(),
      roleContext: role,
      isReferenceScenario: false,
      isDatabaseDraft: false,
      customer: null,
      distributorName: null,
      salesRepName: null,
      lines: [],
      attachments: [],
      payment: makeBlankPayment(),
      notes: "",
      updatedAt: new Date().toISOString(),
    }),
  },
];

export function getOrderReviewScenario(
  id: OrderReviewScenarioId
): OrderReviewScenarioDefinition {
  return (
    ORDER_REVIEW_SCENARIOS.find((s) => s.id === id) ?? ORDER_REVIEW_SCENARIOS[0]!
  );
}
