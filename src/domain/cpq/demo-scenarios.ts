import {
  CPQ_COLORS,
  CPQ_MODELS,
  DEFAULT_DOOR_CONFIG,
} from "./config";
import type {
  CpqCustomer,
  CpqDraft,
  CpqOrderLine,
  CpqRoleContext,
  DoorConfiguration,
} from "./types";
import { CPQ_SCHEMA_VERSION } from "./types";

export const REFERENCE_CUSTOMER_ALRAYYAN: CpqCustomer = {
  id: "cust-alrayyan",
  customerCode: "CUST-001",
  name: "مؤسسة الريان للمقاولات",
  mobile: "0504421100",
  city: "الرياض",
  address: "حي الملقا، طريق أنس بن مالك، مبنى الأعمال 14",
  segment: "contractor",
  isSeeded: true,
};

export function createDraftCode(): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `DFT-2026-${rand}`;
}

export function createTemporaryLineId(existingLines: CpqOrderLine[]): string {
  let maxNum = 0;
  for (const l of existingLines) {
    const match = /^LN-(\d+)$/.exec(l.lineId);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `LN-${String(maxNum + 1).padStart(2, "0")}`;
}

export function createBlankPaymentInfo(): CpqDraft["paymentInfo"] {
  return {
    hasPreliminaryDeposit: false,
    depositAmountSar: null,
    paymentMethod: "bank_transfer",
    referenceCode: "",
    collectionNote: "",
  };
}

export function createNewLine(
  existingLines: CpqOrderLine[],
  overrides?: Partial<Omit<CpqOrderLine, "configuration">> & {
    configuration?: Partial<DoorConfiguration>;
  }
): CpqOrderLine {
  return {
    lineId: overrides?.lineId ?? createTemporaryLineId(existingLines),
    quantity: overrides?.quantity ?? 1,
    locationNote: overrides?.locationNote ?? "",
    notes: overrides?.notes ?? "",
    configuration: {
      ...DEFAULT_DOOR_CONFIG,
      ...(overrides?.configuration ?? {}),
    },
  };
}

export type DemoScenarioId =
  | "empty_order"
  | "valid_door"
  | "invalid_width"
  | "model_color_conflict"
  | "dual_violation"
  | "double_leaf_majlis"
  | "reference_ord_0042";

export interface DemoScenarioDefinition {
  id: DemoScenarioId;
  badgeAr: string;
  titleAr: string;
  descriptionAr: string;
  buildDraft: (roleContext: CpqRoleContext) => CpqDraft;
}

export const CPQ_DEMO_SCENARIOS: DemoScenarioDefinition[] = [
  {
    id: "empty_order",
    badgeAr: "سيناريو 1",
    titleAr: "طلب فارغ (بدون بنود)",
    descriptionAr: "يختبر الحالة الفارغة الاحترافية، زر إضافة أول باب، ومنع الإرسال قبل وجود بنود.",
    buildDraft: (roleContext) => ({
      schemaVersion: CPQ_SCHEMA_VERSION,
      draftId: createDraftCode(),
      roleContext,
      customer: REFERENCE_CUSTOMER_ALRAYYAN,
      lines: [],
      attachments: [],
      paymentInfo: createBlankPaymentInfo(),
      notes: "",
      updatedAt: new Date().toISOString(),
    }),
  },
  {
    id: "valid_door",
    badgeAr: "سيناريو 2",
    titleAr: "باب صالح قياسي (900 × 2100)",
    descriptionAr: "باب سادة FLAT بمقاس 900 × 2100 مم ولون متوافق، رسم صحيح النسب، تسعير وBOM كاملان.",
    buildDraft: (roleContext) => ({
      schemaVersion: CPQ_SCHEMA_VERSION,
      draftId: createDraftCode(),
      roleContext,
      customer: REFERENCE_CUSTOMER_ALRAYYAN,
      lines: [
        {
          lineId: "LN-01",
          quantity: 2,
          locationNote: "غرفة نوم رئيسية + غرفة نوم 2",
          notes: "توريد مع حلق كامل وبراويز من جهتين",
          configuration: {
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
      ],
      attachments: [],
      paymentInfo: createBlankPaymentInfo(),
      notes: "مسودة جاهزة للتقدم إلى المراجعة بعد تأكيد المرفقات.",
      updatedAt: new Date().toISOString(),
    }),
  },
  {
    id: "invalid_width",
    badgeAr: "سيناريو 3",
    titleAr: "عرض غير صالح (1300 × 2100)",
    descriptionAr: "يتجاوز الحد الأقصى 1200 مم: خطأ مانع، إبراز خط العرض على الرسم، حفظ المسودة مسموح والإرسال ممنوع.",
    buildDraft: (roleContext) => ({
      schemaVersion: CPQ_SCHEMA_VERSION,
      draftId: createDraftCode(),
      roleContext,
      customer: REFERENCE_CUSTOMER_ALRAYYAN,
      lines: [
        {
          lineId: "LN-01",
          quantity: 1,
          locationNote: "المدخل الداخلي للمجلس",
          notes: "فتحة عريضة تم قياسها ميدانياً وتحتاج مراجعة",
          configuration: {
            openingWidthMm: 1300,
            openingHeightMm: 2100,
            wallThicknessMm: 150,
            model: "FLAT",
            color: "natural_teak",
            hingeSide: "right",
            swingDirection: "push",
            frameOption: "with_frame",
            architraveOption: "both_sides",
            lockType: "standard",
          },
        },
      ],
      attachments: [],
      paymentInfo: createBlankPaymentInfo(),
      notes: "",
      updatedAt: new Date().toISOString(),
    }),
  },
  {
    id: "model_color_conflict",
    badgeAr: "سيناريو 4",
    titleAr: "تعارض الموديل واللون (GLASS-S + جوز داكن)",
    descriptionAr: "يحافظ على اختيار المستخدم دون استبدال تلقائي، ويعرض خطأ التعارض واقتراح لون بديل.",
    buildDraft: (roleContext) => ({
      schemaVersion: CPQ_SCHEMA_VERSION,
      draftId: createDraftCode(),
      roleContext,
      customer: REFERENCE_CUSTOMER_ALRAYYAN,
      lines: [
        {
          lineId: "LN-01",
          quantity: 3,
          locationNote: "مكاتب الدور الأول",
          notes: "",
          configuration: {
            openingWidthMm: 900,
            openingHeightMm: 2100,
            wallThicknessMm: 150,
            model: "GLASS-S",
            color: "dark_walnut",
            hingeSide: "left",
            swingDirection: "push",
            frameOption: "with_frame",
            architraveOption: "both_sides",
            lockType: "standard",
          },
        },
      ],
      attachments: [],
      paymentInfo: createBlankPaymentInfo(),
      notes: "",
      updatedAt: new Date().toISOString(),
    }),
  },
  {
    id: "dual_violation",
    badgeAr: "سيناريو 5",
    titleAr: "مخالفتان معاً (1300 مم + GLASS-S وجوز داكن)",
    descriptionAr: "يعرض الخطأين معاً مع عداد موانع = 2 وروابط الانتقال للحقول؛ إصلاح أحدهما يُبقي الآخر نشطاً.",
    buildDraft: (roleContext) => ({
      schemaVersion: CPQ_SCHEMA_VERSION,
      draftId: createDraftCode(),
      roleContext,
      customer: REFERENCE_CUSTOMER_ALRAYYAN,
      lines: [
        {
          lineId: "LN-01",
          quantity: 2,
          locationNote: "قاعة الاجتماعات الرئيسية",
          notes: "اختبار تعدد الموانع في وقت واحد",
          configuration: {
            openingWidthMm: 1300,
            openingHeightMm: 2100,
            wallThicknessMm: 150,
            model: "GLASS-S",
            color: "dark_walnut",
            hingeSide: "right",
            swingDirection: "pull",
            frameOption: "with_frame",
            architraveOption: "both_sides",
            lockType: "privacy",
          },
        },
      ],
      attachments: [],
      paymentInfo: createBlankPaymentInfo(),
      notes: "",
      updatedAt: new Date().toISOString(),
    }),
  },
  {
    id: "double_leaf_majlis",
    badgeAr: "باب ضلفتين",
    titleAr: "باب مجلس مزدوج ضلفتين (1600 × 2200)",
    descriptionAr: "باب WPC مزدوج بضلفتين للفتحات العريضة (1200–1800 مم) مع فتح مستقل للضلفتين في 3D وBOM مزدوج.",
    buildDraft: (roleContext) => ({
      schemaVersion: CPQ_SCHEMA_VERSION,
      draftId: createDraftCode(),
      roleContext,
      customer: REFERENCE_CUSTOMER_ALRAYYAN,
      lines: [
        {
          lineId: "LN-01",
          quantity: 1,
          locationNote: "مدخل المجلس الرئيسي — الدور الأرضي",
          notes: "باب ضلفتين متقابلتين بتحزيز أفقي LINE-H وترابس مخفية",
          configuration: {
            leafType: "double",
            openingWidthMm: 1600,
            openingHeightMm: 2200,
            wallThicknessMm: 200,
            model: "LINE-H",
            color: "natural_teak",
            hingeSide: "right",
            swingDirection: "push",
            frameOption: "with_frame",
            architraveOption: "both_sides",
            lockType: "special_heavy",
          },
        },
      ],
      attachments: [],
      paymentInfo: createBlankPaymentInfo(),
      notes: "مثال معماري لباب ضلفتين WPC للمجالس والقاعات.",
      updatedAt: new Date().toISOString(),
    }),
  },
  {
    id: "reference_ord_0042",
    badgeAr: "مثال مرجعي",
    titleAr: "نسخة مسودة من ORD-2026-0042 (12 باباً في 3 بنود)",
    descriptionAr: "مثال عملي قابل للتحرير لطلب مؤسسة الريان (بمعرف مسودة مستقل دون تعديل الطلب المعتمد).",
    buildDraft: (roleContext) => ({
      schemaVersion: CPQ_SCHEMA_VERSION,
      draftId: createDraftCode(),
      roleContext,
      customer: REFERENCE_CUSTOMER_ALRAYYAN,
      lines: [
        {
          lineId: "LN-01",
          quantity: 5,
          locationNote: "غرف النوم — الدور الأول",
          notes: "نسخة مسودة مستندة إلى مواصفات ORD-2026-0042",
          configuration: {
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
          notes: "خطوط أفقية CNC مع مقابض قياسية",
          configuration: {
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
          locationNote: "غرف المعيشة والمساحات المشتركة",
          notes: "زجاج مصنفر بلون أبيض ثلجي",
          configuration: {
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
      ],
      attachments: [],
      paymentInfo: {
        hasPreliminaryDeposit: true,
        depositAmountSar: 5000,
        paymentMethod: "bank_transfer",
        referenceCode: "PRE-ALRAYYAN-042",
        collectionNote: "دفعة تمهيدية مقترحة — تخضع للتأكيد المالي بعد الاعتماد",
      },
      notes: "مسودة جديدة مستوحاة من الطلب المرجعي ORD-2026-0042 (معرف مسودة مؤقت منفصل).",
      updatedAt: new Date().toISOString(),
    }),
  },
];

/**
 * Validates and safely parses an imported Draft JSON file so invalid JSON
 * can never corrupt or wipe the currently active draft.
 */
export function parseImportedDraftJson(
  rawText: string
): { ok: true; draft: CpqDraft } | { ok: false; errorAr: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      errorAr: "تعذر قراءة الملف: صيغة JSON غير صالحة. تم الاحتفاظ بالمسودة الحالية دون تغيير.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      errorAr: "بنية ملف المسودة غير متوافقة (يجب أن يكون كائن JSON لمسودة سنديان).",
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.lines)) {
    return {
      ok: false,
      errorAr: "الملف المستورد لا يحتوي على مصفوفة بنود الأبواب (lines).",
    };
  }

  const sanitizedLines: CpqOrderLine[] = [];
  for (let i = 0; i < obj.lines.length; i += 1) {
    const rawLine = obj.lines[i];
    if (!rawLine || typeof rawLine !== "object") {
      return {
        ok: false,
        errorAr: `البند رقم ${i + 1} في الملف المستورد غير صالح.`,
      };
    }
    const l = rawLine as Record<string, unknown>;
    const rawCfg = (l.configuration ?? {}) as Record<string, unknown>;

    const modelVal = String(rawCfg.model ?? "FLAT") as keyof typeof CPQ_MODELS;
    const colorVal = String(rawCfg.color ?? "light_oak") as keyof typeof CPQ_COLORS;

    if (!(modelVal in CPQ_MODELS) || !(colorVal in CPQ_COLORS)) {
      return {
        ok: false,
        errorAr: `البند رقم ${i + 1} يحتوي على موديل أو لون غير معروف في مخطط سنديان.`,
      };
    }

    sanitizedLines.push({
      lineId:
        typeof l.lineId === "string" && l.lineId.trim()
          ? l.lineId.trim()
          : `LN-${String(i + 1).padStart(2, "0")}`,
      quantity: typeof l.quantity === "number" ? l.quantity : Number(l.quantity ?? 1),
      locationNote: typeof l.locationNote === "string" ? l.locationNote : "",
      notes: typeof l.notes === "string" ? l.notes : "",
      configuration: {
        leafType: rawCfg.leafType === "double" ? "double" : "single",
        openingWidthMm: Number(rawCfg.openingWidthMm ?? 900),
        openingHeightMm: Number(rawCfg.openingHeightMm ?? 2100),
        wallThicknessMm: Number(rawCfg.wallThicknessMm ?? 150),
        model: modelVal,
        color: colorVal,
        hingeSide: rawCfg.hingeSide === "left" ? "left" : "right",
        swingDirection: rawCfg.swingDirection === "pull" ? "pull" : "push",
        frameOption:
          rawCfg.frameOption === "without_frame" ? "without_frame" : "with_frame",
        architraveOption:
          rawCfg.architraveOption === "none" ||
          rawCfg.architraveOption === "one_side" ||
          rawCfg.architraveOption === "both_sides"
            ? rawCfg.architraveOption
            : "both_sides",
        lockType:
          rawCfg.lockType === "privacy" || rawCfg.lockType === "special_heavy"
            ? rawCfg.lockType
            : "standard",
      },
    });
  }

  let customer: CpqCustomer | null = null;
  if (obj.customer && typeof obj.customer === "object") {
    const c = obj.customer as Record<string, unknown>;
    if (typeof c.name === "string" && c.name.trim()) {
      customer = {
        id: typeof c.id === "string" && c.id ? c.id : `cust-imp-${Date.now()}`,
        customerCode: typeof c.customerCode === "string" ? c.customerCode : undefined,
        name: c.name.trim(),
        mobile: typeof c.mobile === "string" ? c.mobile : "",
        city: typeof c.city === "string" ? c.city : "",
        address: typeof c.address === "string" ? c.address : "",
      };
    }
  }

  const rawPay = (obj.paymentInfo ?? {}) as Record<string, unknown>;
  const paymentInfo: CpqDraft["paymentInfo"] = {
    hasPreliminaryDeposit: Boolean(rawPay.hasPreliminaryDeposit),
    depositAmountSar:
      typeof rawPay.depositAmountSar === "number" && Number.isFinite(rawPay.depositAmountSar)
        ? rawPay.depositAmountSar
        : null,
    paymentMethod:
      rawPay.paymentMethod === "pos_mada" ||
      rawPay.paymentMethod === "cash_receipt" ||
      rawPay.paymentMethod === "credit_terms"
        ? rawPay.paymentMethod
        : "bank_transfer",
    referenceCode: typeof rawPay.referenceCode === "string" ? rawPay.referenceCode : "",
    collectionNote: typeof rawPay.collectionNote === "string" ? rawPay.collectionNote : "",
  };

  const roleVal: CpqRoleContext =
    obj.roleContext === "sales_rep" ||
    obj.roleContext === "distributor" ||
    obj.roleContext === "coordinator"
      ? obj.roleContext
      : "coordinator";

  return {
    ok: true,
    draft: {
      schemaVersion:
        typeof obj.schemaVersion === "string" ? obj.schemaVersion : CPQ_SCHEMA_VERSION,
      draftId:
        typeof obj.draftId === "string" && obj.draftId.trim()
          ? obj.draftId.trim()
          : createDraftCode(),
      roleContext: roleVal,
      customer,
      lines: sanitizedLines,
      attachments: Array.isArray(obj.attachments)
        ? (obj.attachments as CpqDraft["attachments"])
        : [],
      paymentInfo,
      notes: typeof obj.notes === "string" ? obj.notes : "",
      updatedAt: new Date().toISOString(),
    },
  };
}
