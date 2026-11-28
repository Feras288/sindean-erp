import { Prisma, type PrismaClient } from "@prisma/client";
import { COLOR_SWATCH_META } from "../src/domain/production-board/config";
import type {
  DoorColorCode,
  DoorModelCode,
  ProductionStationCode,
} from "../src/domain/production-board/types";
import {
  DEFECT_REASON_MAP,
  QUALITY_CHECKLIST_DEFINITIONS,
} from "../src/domain/quality/config";
import { buildReworkRouteSteps } from "../src/domain/quality/engine";
import type {
  QualityChecklistItem,
  QualityChecklistType,
  QualityInspectionType,
  QualityReworkPlanStatus,
} from "../src/domain/quality/types";

interface SeedDefectSpec {
  checkType: QualityChecklistType;
  reasonCode: string;
  responsibleStation?: ProductionStationCode;
  returnStation?: ProductionStationCode;
  overrideReason?: string | null;
  notesAr?: string | null;
}

interface SeedInspectionSpec {
  inspectionCode: string;
  doorCode: string;
  orderCode: string;
  customerName: string;
  modelCode: DoorModelCode;
  colorCode: DoorColorCode;
  widthMm: number;
  heightMm: number;
  attemptNumber: number;
  inspectionType: QualityInspectionType;
  result: "PASSED" | "FAILED";
  inspectorId: string;
  inspectorName: string;
  specVersion: string;
  daysAgo: number;
  minutesAgoOverride?: number;
  waitMinutesBeforeStart: number;
  durationMinutes: number;
  summaryNoteAr: string;
  defects?: SeedDefectSpec[];
  reworkPlan?: {
    reworkPlanCode: string;
    status: QualityReworkPlanStatus;
    targetStation: ProductionStationCode;
    completedOperations: ProductionStationCode[];
    reasonAr: string;
    approvedBy: string | null;
  };
}

function buildChecklistForResult(
  inspectionCode: string,
  spec: SeedInspectionSpec,
  completedIso: string
): QualityChecklistItem[] {
  const failedChecks = new Set((spec.defects ?? []).map((d) => d.checkType));
  const colorName = COLOR_SWATCH_META[spec.colorCode].nameAr;

  return QUALITY_CHECKLIST_DEFINITIONS.map((def) => {
    const isFail = failedChecks.has(def.checkType);
    return {
      checkId: `${inspectionCode}-${def.checkType.toUpperCase()}`,
      checkType: def.checkType,
      labelAr: def.labelAr,
      status: isFail ? "FAIL" : "PASS",
      referenceValueAr:
        def.checkType === "dimensions"
          ? `${spec.widthMm} × ${spec.heightMm} مم`
          : def.checkType === "color"
            ? colorName
            : def.checkType === "opening_direction"
              ? "يمين دفع"
              : def.checkType === "finishing"
                ? `موديل ${spec.modelCode} — ${colorName}`
                : def.checkType === "lock_hinges"
                  ? "قفل سنديان + 3 مفصلات 304"
                  : `تغليف كامل + ملصق ${spec.doorCode}`,
      measuredWidthMm:
        def.checkType === "dimensions"
          ? isFail
            ? spec.widthMm - 6
            : spec.widthMm
          : null,
      measuredHeightMm:
        def.checkType === "dimensions" ? spec.heightMm : null,
      measuredSummaryAr:
        def.checkType === "dimensions"
          ? isFail
            ? `${spec.widthMm - 6} × ${spec.heightMm} مم (فرق -6 مم)`
            : `${spec.widthMm} × ${spec.heightMm} مم (مطابق)`
          : null,
      notesAr: isFail
        ? (spec.defects?.find((d) => d.checkType === def.checkType)?.notesAr ??
          null)
        : null,
      updatedAt: completedIso,
    };
  });
}

export function buildSeededQualityDataset(now: Date = new Date()): SeedInspectionSpec[] {
  // Deterministic dataset spanning 8 Riyadh weeks (daysAgo 0..53) — NEVER uses Math.random()!
  // Includes multi-defect inspections & distinct responsible vs return stations so analytics are 100% authentic.
  const list: SeedInspectionSpec[] = [
    // --- LIVE SYNCED DOORS (TODAY / RECENT) ---
    // ORD-2026-0042 Ready doors DR-000481..DR-000487 (7 PASSED)
    ...(["DR-000481", "DR-000482", "DR-000483", "DR-000484", "DR-000485", "DR-000486", "DR-000487"] as const).map(
      (code, idx): SeedInspectionSpec => ({
        inspectionCode: `QC-${code}-01`,
        doorCode: code,
        orderCode: "ORD-2026-0042",
        customerName: "مؤسسة الريان للمقاولات",
        modelCode: idx < 5 ? "FLAT" : "LINE-H",
        colorCode: idx < 5 ? "light_oak" : "natural_teak",
        widthMm: idx < 5 ? 900 : 1000,
        heightMm: idx < 5 ? 2100 : 2200,
        attemptNumber: 1,
        inspectionType: "INITIAL",
        result: "PASSED",
        inspectorId: "USR-QC-01",
        inspectorName: "م. ناصر العتيبي",
        specVersion: "SPEC-ORD42-V2",
        daysAgo: 0,
        minutesAgoOverride: (18 - idx * 2) * 60,
        waitMinutesBeforeStart: 24 + idx * 4,
        durationMinutes: 6,
        summaryNoteAr: "مطابقة تامة لجميع بنود الفحص الستة وفق النسخة المعتمدة SPEC-ORD42-V2.",
      })
    ),

    // DR-000492 (ORD-2026-0042 — active rework in CLADDING!)
    {
      inspectionCode: "QC-DR-000492-01",
      doorCode: "DR-000492",
      orderCode: "ORD-2026-0042",
      customerName: "مؤسسة الريان للمقاولات",
      modelCode: "GLASS-S",
      colorCode: "snow_white",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-ORD42-V2",
      daysAgo: 0,
      minutesAgoOverride: 42,
      waitMinutesBeforeStart: 35,
      durationMinutes: 7,
      summaryNoteAr: "خدش سطحي واضح في طبقة التلبيس الأبيض الثلجي عند الحافة العلوية.",
      defects: [
        {
          checkType: "finishing",
          reasonCode: "FIN_SCRATCHES",
          responsibleStation: "CLADDING",
          returnStation: "CLADDING",
          notesAr: "خدش سطحي بطول 6 سم عند الحافة العلوية للضلفة.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWK-DR-000492-01",
        status: "IN_PROGRESS",
        targetStation: "CLADDING",
        completedOperations: [],
        reasonAr: "إعادة التلبيس الأبيض الثلجي بالكامل ثم استكمال المسار وإعادة الفحص.",
        approvedBy: "م. راشد القحطاني",
      },
    },

    // DR-000529 (ORD-2026-0056 — queued for CUTTING rework on Screen 11!)
    {
      inspectionCode: "QC-DR-000529-01",
      doorCode: "DR-000529",
      orderCode: "ORD-2026-0056",
      customerName: "شركة الياسمين للتطوير العقاري",
      modelCode: "LINE-H",
      colorCode: "light_oak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 0,
      minutesAgoOverride: 35,
      waitMinutesBeforeStart: 42,
      durationMinutes: 6,
      summaryNoteAr: "عدم مطابقة عرض الضلفة للمقاس المعتمد (900 مم).",
      defects: [
        {
          checkType: "dimensions",
          reasonCode: "DIM_WIDTH_MISMATCH",
          responsibleStation: "CUTTING",
          returnStation: "CUTTING",
          notesAr: "قياس العرض الفعلي 894 مم بانحراف -6 مم عن المعتمد.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWK-DR-000529-01",
        status: "APPROVED",
        targetStation: "CUTTING",
        completedOperations: [],
        reasonAr: "إعادة الباب لطابور محطة القص لضبط المقاس ثم إتمام المسار.",
        approvedBy: "م. راشد القحطاني",
      },
    },

    // DR-000562 & DR-000563 (ORD-2026-0057 Ready doors PASSED today!)
    {
      inspectionCode: "QC-DR-000562-01",
      doorCode: "DR-000562",
      orderCode: "ORD-2026-0057",
      customerName: "مجموعة الواحة العقارية",
      modelCode: "FLAT",
      colorCode: "charcoal_gray",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-ORD57-V1",
      daysAgo: 0,
      minutesAgoOverride: 240,
      waitMinutesBeforeStart: 28,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل وتحويل إلى جاهز.",
    },
    {
      inspectionCode: "QC-DR-000563-01",
      doorCode: "DR-000563",
      orderCode: "ORD-2026-0057",
      customerName: "مجموعة الواحة العقارية",
      modelCode: "FLAT",
      colorCode: "charcoal_gray",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-ORD57-V1",
      daysAgo: 0,
      minutesAgoOverride: 360,
      waitMinutesBeforeStart: 31,
      durationMinutes: 5,
      summaryNoteAr: "مطابق بالكامل وتحويل إلى جاهز.",
    },

    // DR-000564 Attempt #1 FAILED + COMPLETED Rework -> currently waiting in quality_queue for Attempt #2 (Scenario 9!)
    {
      inspectionCode: "QINSP-2026-0041",
      doorCode: "DR-000564",
      orderCode: "ORD-2026-0057",
      customerName: "مجموعة الواحة العقارية",
      modelCode: "LINE-H",
      colorCode: "charcoal_gray",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 0,
      minutesAgoOverride: 260,
      waitMinutesBeforeStart: 38,
      durationMinutes: 8,
      summaryNoteAr: "عدم مطابقة عرض الضلفة (894 مم بدل 900 مم) — أُحيل للقص وأتم إعادة العمل بالكامل.",
      defects: [
        {
          checkType: "dimensions",
          reasonCode: "DIM_WIDTH_MISMATCH",
          responsibleStation: "CUTTING",
          returnStation: "CUTTING",
          notesAr: "العرض الفعلي 894 مم؛ يتطلب إعادة ضبط بالقص واستكمال الخط الآلي والحلوق والتغليف.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0011",
        status: "COMPLETED",
        targetStation: "CUTTING",
        completedOperations: ["CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"],
        reasonAr: "إعادة قص الضلفة للعرض 900 مم ثم استكمال المحطات اللاحقة وعودة لإعادة الفحص.",
        approvedBy: "م. راشد القحطاني",
      },
    },

    // DR-000566 Attempt #1 FAILED + COMPLETED Rework -> waiting for Attempt #2 (Scenario 10!)
    {
      inspectionCode: "QINSP-2026-0043",
      doorCode: "DR-000566",
      orderCode: "ORD-2026-0057",
      customerName: "مجموعة الواحة العقارية",
      modelCode: "FLAT",
      colorCode: "dark_walnut",
      widthMm: 950,
      heightMm: 2150,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-PM-01",
      inspectorName: "م. راشد القحطاني",
      specVersion: "SPEC-V1",
      daysAgo: 0,
      minutesAgoOverride: 240,
      waitMinutesBeforeStart: 33,
      durationMinutes: 8,
      summaryNoteAr: "فقاعات تلبيس بالزاوية السفلية — أُحيل للتلبيس وأكمل المعالجة.",
      defects: [
        {
          checkType: "finishing",
          reasonCode: "FIN_CLADDING_BUBBLES",
          responsibleStation: "CLADDING",
          returnStation: "CLADDING",
          notesAr: "انفصال طفيف بفيلم الجوز الداكن أسفل الضلفة.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0012",
        status: "COMPLETED",
        targetStation: "CLADDING",
        completedOperations: ["CLADDING", "CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"],
        reasonAr: "إعادة تلبيس الضلفة وتمريرها على المسار الكامل قبل إعادة الفحص.",
        approvedBy: "م. راشد القحطاني",
      },
    },

    // DR-000565 Attempt #1 FAILED with 2 DEFECTS (distinct responsible vs return!) -> currently in QUALITY HOLD!
    {
      inspectionCode: "QINSP-2026-0042",
      doorCode: "DR-000565",
      orderCode: "ORD-2026-0057",
      customerName: "مجموعة الواحة العقارية",
      modelCode: "GLASS-S",
      colorCode: "light_oak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 0,
      minutesAgoOverride: 48,
      waitMinutesBeforeStart: 46,
      durationMinutes: 9,
      summaryNoteAr: "رصد عيبين: تلف سطحي أثناء تركيب الحلق + نقص حماية حواف التغليف — محجوز بانتظار اعتماد خطة المعالجة.",
      defects: [
        {
          checkType: "finishing",
          reasonCode: "FIN_SURFACE_DAMAGE",
          responsibleStation: "FRAMES",
          returnStation: "CLADDING",
          notesAr: "نقر سطحي في الحافة ناتج أثناء تجميع الحلق، ويستلزم إعادة التلبيس.",
        },
        {
          checkType: "packaging",
          reasonCode: "PKG_EDGE_PROTECTION",
          responsibleStation: "PACKAGING",
          returnStation: "PACKAGING",
          notesAr: "واقيات الزوايا الكرتونية ناقصة في الطرف السفلي.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0013",
        status: "PROPOSED",
        targetStation: "CLADDING",
        completedOperations: [],
        reasonAr: "خطة موحدة تبدأ من التلبيس لمعالجة تلف السطح وتغطي إعادة التغليف بالكامل.",
        approvedBy: null,
      },
    },

    // --- HISTORICAL 8-WEEK INSPECTIONS (WEEKS -1 THROUGH -7 FOR RICH ANALYTICS) ---
    // Week -1 (daysAgo 7..12)
    {
      inspectionCode: "QINSP-2026-0031",
      doorCode: "DR-000441",
      orderCode: "ORD-2026-0049",
      customerName: "شركة أعمار نجد للمقاولات",
      modelCode: "FLAT",
      colorCode: "light_oak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 8,
      waitMinutesBeforeStart: 22,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },
    {
      inspectionCode: "QINSP-2026-0032",
      doorCode: "DR-000442",
      orderCode: "ORD-2026-0049",
      customerName: "شركة أعمار نجد للمقاولات",
      modelCode: "LINE-H",
      colorCode: "natural_teak",
      widthMm: 1000,
      heightMm: 2200,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 9,
      waitMinutesBeforeStart: 40,
      durationMinutes: 9,
      summaryNoteAr: "انحراف مقاس عرض الضلفة وتفاوت في الخطوط الأفقية.",
      defects: [
        {
          checkType: "dimensions",
          reasonCode: "DIM_WIDTH_MISMATCH",
          responsibleStation: "CUTTING",
          returnStation: "CUTTING",
          notesAr: "زيادة +5 مم في العرض.",
        },
        {
          checkType: "finishing",
          reasonCode: "FIN_UNEVEN_SURFACE",
          responsibleStation: "AUTO_LINE",
          returnStation: "CLADDING",
          notesAr: "تفاوت طفيف في عمق الخطوط الأفقية CNC.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0008",
        status: "COMPLETED",
        targetStation: "CLADDING",
        completedOperations: ["CLADDING", "CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"],
        reasonAr: "إعادة معالجة موحدة تبدأ من التلبيس لمعالجة السطح والقص معاً.",
        approvedBy: "م. راشد القحطاني",
      },
    },
    {
      inspectionCode: "QINSP-2026-0033",
      doorCode: "DR-000442",
      orderCode: "ORD-2026-0049",
      customerName: "شركة أعمار نجد للمقاولات",
      modelCode: "LINE-H",
      colorCode: "natural_teak",
      widthMm: 1000,
      heightMm: 2200,
      attemptNumber: 2,
      inspectionType: "REINSPECTION",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 8,
      waitMinutesBeforeStart: 19,
      durationMinutes: 7,
      summaryNoteAr: "اجتاز إعادة الفحص بعد إتمام دورة إعادة العمل RWKP-2026-0008.",
    },
    {
      inspectionCode: "QINSP-2026-0034",
      doorCode: "DR-000443",
      orderCode: "ORD-2026-0049",
      customerName: "شركة أعمار نجد للمقاولات",
      modelCode: "GLASS-S",
      colorCode: "snow_white",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-PM-01",
      inspectorName: "م. راشد القحطاني",
      specVersion: "SPEC-V1",
      daysAgo: 10,
      waitMinutesBeforeStart: 27,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },
    {
      inspectionCode: "QINSP-2026-0035",
      doorCode: "DR-000444",
      orderCode: "ORD-2026-0049",
      customerName: "شركة أعمار نجد للمقاولات",
      modelCode: "FLAT",
      colorCode: "charcoal_gray",
      widthMm: 850,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 11,
      waitMinutesBeforeStart: 20,
      durationMinutes: 5,
      summaryNoteAr: "مطابق بالكامل.",
    },

    // Week -2 (daysAgo 14..20)
    {
      inspectionCode: "QINSP-2026-0025",
      doorCode: "DR-000421",
      orderCode: "ORD-2026-0044",
      customerName: "شركة مساكن العليا للتطوير",
      modelCode: "LINE-H",
      colorCode: "dark_walnut",
      widthMm: 950,
      heightMm: 2150,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 15,
      waitMinutesBeforeStart: 48,
      durationMinutes: 8,
      summaryNoteAr: "موضع مفصلات غير مطابق لاتجاه الفتح المعتمد.",
      defects: [
        {
          checkType: "opening_direction",
          reasonCode: "DIR_HINGE_POSITION",
          responsibleStation: "AUTO_LINE",
          returnStation: "FRAMES",
          notesAr: "انزياح 4 مم في تفريغ المفصلة الوسطى — يُصحح عبر الحلوق والبراويز.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0007",
        status: "COMPLETED",
        targetStation: "FRAMES",
        completedOperations: ["FRAMES", "PACKAGING"],
        reasonAr: "تصحيح موضع المفصلة في الحلوق ثم إعادة التغليف وإعادة الفحص.",
        approvedBy: "م. راشد القحطاني",
      },
    },
    {
      inspectionCode: "QINSP-2026-0026",
      doorCode: "DR-000421",
      orderCode: "ORD-2026-0044",
      customerName: "شركة مساكن العليا للتطوير",
      modelCode: "LINE-H",
      colorCode: "dark_walnut",
      widthMm: 950,
      heightMm: 2150,
      attemptNumber: 2,
      inspectionType: "REINSPECTION",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 14,
      waitMinutesBeforeStart: 25,
      durationMinutes: 6,
      summaryNoteAr: "اجتياز إعادة الفحص بعد ضبط المفصلات.",
    },
    {
      inspectionCode: "QINSP-2026-0027",
      doorCode: "DR-000422",
      orderCode: "ORD-2026-0044",
      customerName: "شركة مساكن العليا للتطوير",
      modelCode: "FLAT",
      colorCode: "light_oak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 16,
      waitMinutesBeforeStart: 30,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },
    {
      inspectionCode: "QINSP-2026-0028",
      doorCode: "DR-000423",
      orderCode: "ORD-2026-0044",
      customerName: "شركة مساكن العليا للتطوير",
      modelCode: "GLASS-S",
      colorCode: "snow_white",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-PM-01",
      inspectorName: "م. راشد القحطاني",
      specVersion: "SPEC-V1",
      daysAgo: 17,
      waitMinutesBeforeStart: 52,
      durationMinutes: 7,
      summaryNoteAr: "تلف غلاف الحماية ونقص ملصق QR.",
      defects: [
        {
          checkType: "packaging",
          reasonCode: "PKG_DAMAGE_DURING_PACK",
          responsibleStation: "PACKAGING",
          returnStation: "PACKAGING",
          notesAr: "تمزق الغلاف البلاستيكي بالجانب الأيمن.",
        },
        {
          checkType: "packaging",
          reasonCode: "PKG_LABEL_ISSUE",
          responsibleStation: "PACKAGING",
          returnStation: "PACKAGING",
          notesAr: "ملصق QR غير واضح الطباعة.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0006",
        status: "COMPLETED",
        targetStation: "PACKAGING",
        completedOperations: ["PACKAGING"],
        reasonAr: "إعادة التغليف وطباعة ملصق QR جديد فقط.",
        approvedBy: "م. راشد القحطاني",
      },
    },
    {
      inspectionCode: "QINSP-2026-0029",
      doorCode: "DR-000424",
      orderCode: "ORD-2026-0044",
      customerName: "شركة مساكن العليا للتطوير",
      modelCode: "FLAT",
      colorCode: "natural_teak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 18,
      waitMinutesBeforeStart: 24,
      durationMinutes: 5,
      summaryNoteAr: "مطابق بالكامل.",
    },

    // Week -3 (daysAgo 21..27)
    {
      inspectionCode: "QINSP-2026-0019",
      doorCode: "DR-000401",
      orderCode: "ORD-2026-0040",
      customerName: "مجموعة السيف الفندقية",
      modelCode: "LINE-H",
      colorCode: "dark_walnut",
      widthMm: 1000,
      heightMm: 2200,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V2",
      daysAgo: 22,
      waitMinutesBeforeStart: 39,
      durationMinutes: 8,
      summaryNoteAr: "قفل غير مطابق للمواصفة الفندقية المعتمدة.",
      defects: [
        {
          checkType: "lock_hinges",
          reasonCode: "LCK_WRONG_MODEL",
          responsibleStation: "FRAMES",
          returnStation: "FRAMES",
          notesAr: "تم تركيب قفل قياسي بدل القفل المغناطيسي المعتمد.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0005",
        status: "COMPLETED",
        targetStation: "FRAMES",
        completedOperations: ["FRAMES", "PACKAGING"],
        reasonAr: "استبدال القفل بالنوع المعتمد في محطة الحلوق وإعادة التغليف.",
        approvedBy: "م. راشد القحطاني",
      },
    },
    {
      inspectionCode: "QINSP-2026-0020",
      doorCode: "DR-000402",
      orderCode: "ORD-2026-0040",
      customerName: "مجموعة السيف الفندقية",
      modelCode: "LINE-H",
      colorCode: "dark_walnut",
      widthMm: 1000,
      heightMm: 2200,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V2",
      daysAgo: 23,
      waitMinutesBeforeStart: 28,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },
    {
      inspectionCode: "QINSP-2026-0021",
      doorCode: "DR-000403",
      orderCode: "ORD-2026-0040",
      customerName: "مجموعة السيف الفندقية",
      modelCode: "FLAT",
      colorCode: "light_oak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V2",
      daysAgo: 24,
      waitMinutesBeforeStart: 21,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },
    {
      inspectionCode: "QINSP-2026-0022",
      doorCode: "DR-000404",
      orderCode: "ORD-2026-0040",
      customerName: "مجموعة السيف الفندقية",
      modelCode: "GLASS-S",
      colorCode: "snow_white",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-PM-01",
      inspectorName: "م. راشد القحطاني",
      specVersion: "SPEC-V2",
      daysAgo: 25,
      waitMinutesBeforeStart: 18,
      durationMinutes: 5,
      summaryNoteAr: "مطابق بالكامل.",
    },

    // Week -4 (daysAgo 29..34)
    {
      inspectionCode: "QINSP-2026-0014",
      doorCode: "DR-000381",
      orderCode: "ORD-2026-0038",
      customerName: "شركة روافد البناء",
      modelCode: "FLAT",
      colorCode: "natural_teak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 30,
      waitMinutesBeforeStart: 45,
      durationMinutes: 8,
      summaryNoteAr: "تفاوت درجة اللون + خدش طفيف بالتشطيب.",
      defects: [
        {
          checkType: "color",
          reasonCode: "CLR_MISMATCH",
          responsibleStation: "CLADDING",
          returnStation: "CLADDING",
          notesAr: "درجة الساج أفتح من العينة المعتمدة.",
        },
        {
          checkType: "finishing",
          reasonCode: "FIN_SCRATCHES",
          responsibleStation: "CLADDING",
          returnStation: "CLADDING",
          notesAr: "خدوش دقيقة أعلى الوجه الخلفي.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0004",
        status: "COMPLETED",
        targetStation: "CLADDING",
        completedOperations: ["CLADDING", "CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"],
        reasonAr: "إعادة تلبيس بفيلم الدفعة المعتمدة.",
        approvedBy: "م. راشد القحطاني",
      },
    },
    {
      inspectionCode: "QINSP-2026-0015",
      doorCode: "DR-000382",
      orderCode: "ORD-2026-0038",
      customerName: "شركة روافد البناء",
      modelCode: "FLAT",
      colorCode: "natural_teak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 31,
      waitMinutesBeforeStart: 25,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },
    {
      inspectionCode: "QINSP-2026-0016",
      doorCode: "DR-000383",
      orderCode: "ORD-2026-0038",
      customerName: "شركة روافد البناء",
      modelCode: "LINE-H",
      colorCode: "light_oak",
      widthMm: 950,
      heightMm: 2150,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 32,
      waitMinutesBeforeStart: 51,
      durationMinutes: 8,
      summaryNoteAr: "خطأ في موضع القص السفلي.",
      defects: [
        {
          checkType: "dimensions",
          reasonCode: "DIM_WIDTH_MISMATCH",
          responsibleStation: "CUTTING",
          returnStation: "CUTTING",
          notesAr: "عدم استواء حافة القص بفرق 4 مم.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0003",
        status: "COMPLETED",
        targetStation: "CUTTING",
        completedOperations: ["CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"],
        reasonAr: "إعادة تسوية القص بالمنشار الدقيق.",
        approvedBy: "م. راشد القحطاني",
      },
    },
    {
      inspectionCode: "QINSP-2026-0017",
      doorCode: "DR-000384",
      orderCode: "ORD-2026-0038",
      customerName: "شركة روافد البناء",
      modelCode: "GLASS-S",
      colorCode: "charcoal_gray",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-PM-01",
      inspectorName: "م. راشد القحطاني",
      specVersion: "SPEC-V1",
      daysAgo: 33,
      waitMinutesBeforeStart: 29,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },

    // Week -5 (daysAgo 36..41)
    {
      inspectionCode: "QINSP-2026-0009",
      doorCode: "DR-000361",
      orderCode: "ORD-2026-0035",
      customerName: "مؤسسة البنيان الحديث",
      modelCode: "FLAT",
      colorCode: "snow_white",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 37,
      waitMinutesBeforeStart: 26,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },
    {
      inspectionCode: "QINSP-2026-0010",
      doorCode: "DR-000362",
      orderCode: "ORD-2026-0035",
      customerName: "مؤسسة البنيان الحديث",
      modelCode: "LINE-H",
      colorCode: "light_oak",
      widthMm: 1000,
      heightMm: 2200,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 38,
      waitMinutesBeforeStart: 44,
      durationMinutes: 9,
      summaryNoteAr: "خطأ في موضع تفريغ القفل.",
      defects: [
        {
          checkType: "lock_hinges",
          reasonCode: "LCK_WRONG_POSITION",
          responsibleStation: "AUTO_LINE",
          returnStation: "AUTO_LINE",
          notesAr: "ارتفاع مجرى القفل مختلف بـ 8 مم عن القياس المعتمد.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0002",
        status: "COMPLETED",
        targetStation: "AUTO_LINE",
        completedOperations: ["AUTO_LINE", "FRAMES", "PACKAGING"],
        reasonAr: "إعادة ضبط برمجة التفريغ بالخط الآلي ومعالجة المجرى.",
        approvedBy: "م. راشد القحطاني",
      },
    },
    {
      inspectionCode: "QINSP-2026-0011",
      doorCode: "DR-000363",
      orderCode: "ORD-2026-0035",
      customerName: "مؤسسة البنيان الحديث",
      modelCode: "FLAT",
      colorCode: "light_oak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 39,
      waitMinutesBeforeStart: 30,
      durationMinutes: 5,
      summaryNoteAr: "مطابق بالكامل.",
    },

    // Week -6 (daysAgo 43..47)
    {
      inspectionCode: "QINSP-2026-0005",
      doorCode: "DR-000341",
      orderCode: "ORD-2026-0035",
      customerName: "مؤسسة البنيان الحديث",
      modelCode: "GLASS-S",
      colorCode: "dark_walnut",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 44,
      waitMinutesBeforeStart: 37,
      durationMinutes: 8,
      summaryNoteAr: "خدوش سطحية وحماية حواف غير مكتملة.",
      defects: [
        {
          checkType: "finishing",
          reasonCode: "FIN_SCRATCHES",
          responsibleStation: "CLADDING",
          returnStation: "CLADDING",
          notesAr: "خدش واضح أسفل فتحة الزجاج.",
        },
        {
          checkType: "packaging",
          reasonCode: "PKG_EDGE_PROTECTION",
          responsibleStation: "PACKAGING",
          returnStation: "PACKAGING",
          notesAr: "واقي الحافة الجانبية مفقود.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0001",
        status: "COMPLETED",
        targetStation: "CLADDING",
        completedOperations: ["CLADDING", "CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"],
        reasonAr: "إعادة تلبيس واستكمال المسار والتغليف المحكم.",
        approvedBy: "م. عبدالكريم السديري",
      },
    },
    {
      inspectionCode: "QINSP-2026-0006",
      doorCode: "DR-000342",
      orderCode: "ORD-2026-0035",
      customerName: "مؤسسة البنيان الحديث",
      modelCode: "FLAT",
      colorCode: "snow_white",
      widthMm: 850,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 45,
      waitMinutesBeforeStart: 22,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },
    {
      inspectionCode: "QINSP-2026-0007",
      doorCode: "DR-000343",
      orderCode: "ORD-2026-0035",
      customerName: "مؤسسة البنيان الحديث",
      modelCode: "LINE-H",
      colorCode: "charcoal_gray",
      widthMm: 950,
      heightMm: 2150,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-PM-01",
      inspectorName: "م. راشد القحطاني",
      specVersion: "SPEC-V1",
      daysAgo: 46,
      waitMinutesBeforeStart: 24,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },

    // Week -7 (daysAgo 50..53)
    {
      inspectionCode: "QINSP-2026-0001",
      doorCode: "DR-000321",
      orderCode: "ORD-2026-0035",
      customerName: "مؤسسة البنيان الحديث",
      modelCode: "FLAT",
      colorCode: "light_oak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 50,
      waitMinutesBeforeStart: 28,
      durationMinutes: 6,
      summaryNoteAr: "مطابق بالكامل.",
    },
    {
      inspectionCode: "QINSP-2026-0002",
      doorCode: "DR-000322",
      orderCode: "ORD-2026-0035",
      customerName: "مؤسسة البنيان الحديث",
      modelCode: "LINE-H",
      colorCode: "natural_teak",
      widthMm: 950,
      heightMm: 2150,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "FAILED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 51,
      waitMinutesBeforeStart: 41,
      durationMinutes: 7,
      summaryNoteAr: "عرض غير مطابق للمقاس المعتمد.",
      defects: [
        {
          checkType: "dimensions",
          reasonCode: "DIM_WIDTH_MISMATCH",
          responsibleStation: "CUTTING",
          returnStation: "CUTTING",
          notesAr: "انحراف عرض الضلفة -5 مم.",
        },
      ],
      reworkPlan: {
        reworkPlanCode: "RWKP-2026-0000",
        status: "COMPLETED",
        targetStation: "CUTTING",
        completedOperations: ["CUTTING", "AUTO_LINE", "FRAMES", "PACKAGING"],
        reasonAr: "إعادة القص واستكمال المراحل.",
        approvedBy: "م. راشد القحطاني",
      },
    },
    {
      inspectionCode: "QINSP-2026-0003",
      doorCode: "DR-000323",
      orderCode: "ORD-2026-0035",
      customerName: "مؤسسة البنيان الحديث",
      modelCode: "FLAT",
      colorCode: "light_oak",
      widthMm: 900,
      heightMm: 2100,
      attemptNumber: 1,
      inspectionType: "INITIAL",
      result: "PASSED",
      inspectorId: "USR-QC-01",
      inspectorName: "م. ناصر العتيبي",
      specVersion: "SPEC-V1",
      daysAgo: 52,
      waitMinutesBeforeStart: 25,
      durationMinutes: 5,
      summaryNoteAr: "مطابق بالكامل.",
    },
  ];

  // Keep `now` referenced so TypeScript signature matches buildSeededProductionBoardDoors
  void now;
  return list;
}

export async function seedQualityData(
  prisma: PrismaClient,
  forceReset = false
): Promise<void> {
  if (forceReset) {
    // Clear all demo & live-test quality records on explicit demo reset (live WorkOrder doors stay intact in ProductionBoardDoor!)
    await prisma.qualityAuditEvent.deleteMany({});
    await prisma.qualityReworkPlan.deleteMany({});
    await prisma.qualityDefectRecord.deleteMany({});
    await prisma.qualityInspectionRecord.deleteMany({});
  }

  const existingCount = await prisma.qualityInspectionRecord.count();
  if (!forceReset && existingCount > 0) return;

  const now = new Date();
  const nowMs = now.getTime();
  const specs = buildSeededQualityDataset(now);
  let defSeq = 1;
  let evtSeq = 1;

  for (const spec of specs) {
    const completedMs =
      typeof spec.minutesAgoOverride === "number"
        ? nowMs - spec.minutesAgoOverride * 60_000
        : nowMs - spec.daysAgo * 86_400_000 - 3 * 3_600_000;
    const startedMs = completedMs - spec.durationMinutes * 60_000;
    const queuedMs = startedMs - spec.waitMinutesBeforeStart * 60_000;
    const completedIso = new Date(completedMs).toISOString();

    const checklist = buildChecklistForResult(
      spec.inspectionCode,
      spec,
      completedIso
    );

    const createdInsp = await prisma.qualityInspectionRecord.upsert({
      where: { inspectionCode: spec.inspectionCode },
      update: {},
      create: {
        inspectionCode: spec.inspectionCode,
        doorCode: spec.doorCode,
        orderCode: spec.orderCode,
        customerName: spec.customerName,
        modelCode: spec.modelCode,
        colorCode: spec.colorCode,
        colorNameAr: COLOR_SWATCH_META[spec.colorCode].nameAr,
        attemptNumber: spec.attemptNumber,
        inspectionType: spec.inspectionType,
        status: spec.result,
        inspectorId: spec.inspectorId,
        inspectorName: spec.inspectorName,
        specVersion: spec.specVersion,
        queueEnteredAt: new Date(queuedMs),
        startedAt: new Date(startedMs),
        completedAt: new Date(completedMs),
        result: spec.result,
        checklistJson: checklist as unknown as Prisma.InputJsonValue,
        summaryNoteAr: spec.summaryNoteAr,
        linkedReworkPlanCode: spec.reworkPlan?.reworkPlanCode ?? null,
        source: "SEEDED",
      },
    });

    const createdDefectCodes: string[] = [];
    const responsibleStations = new Set<ProductionStationCode>();

    if (spec.defects && spec.defects.length > 0) {
      for (const d of spec.defects) {
        const meta = DEFECT_REASON_MAP[d.reasonCode];
        const suggestedResp = meta?.suggestedResponsibleStation ?? "CUTTING";
        const suggestedRet = meta?.suggestedReturnStation ?? suggestedResp;
        const resp = d.responsibleStation ?? suggestedResp;
        const ret = d.returnStation ?? suggestedRet;
        const defCode = `DEF-2026-${String(defSeq++).padStart(4, "0")}`;
        createdDefectCodes.push(defCode);
        responsibleStations.add(resp);

        await prisma.qualityDefectRecord.upsert({
          where: { defectCode: defCode },
          update: {},
          create: {
            defectCode: defCode,
            inspectionId: createdInsp.id,
            inspectionCode: spec.inspectionCode,
            doorCode: spec.doorCode,
            orderCode: spec.orderCode,
            modelCode: spec.modelCode,
            colorCode: spec.colorCode,
            checkType: d.checkType,
            reasonCode: d.reasonCode,
            reasonDescriptionAr: meta?.labelAr ?? d.reasonCode,
            suggestedResponsibleStation: suggestedResp,
            responsibleStation: resp,
            attributionOverrideReason: d.overrideReason ?? null,
            suggestedReturnStation: suggestedRet,
            returnStation: ret,
            requiresEngineeringRevision: Boolean(meta?.mayIndicateSpecIssue),
            photoMetadataJson: Prisma.JsonNull,
            notesAr: d.notesAr ?? null,
            source: "SEEDED",
            createdAt: new Date(completedMs - 60_000),
          },
        });
      }
    }

    if (spec.reworkPlan) {
      const rp = spec.reworkPlan;
      await prisma.qualityReworkPlan.upsert({
        where: { reworkPlanCode: rp.reworkPlanCode },
        update: {},
        create: {
          reworkPlanCode: rp.reworkPlanCode,
          doorCode: spec.doorCode,
          orderCode: spec.orderCode,
          sourceInspectionId: createdInsp.id,
          sourceInspectionCode: spec.inspectionCode,
          status: rp.status,
          targetStation: rp.targetStation,
          requiredOperationsJson: buildReworkRouteSteps(
            rp.targetStation
          ) as unknown as Prisma.InputJsonValue,
          completedOperationsJson:
            rp.completedOperations as unknown as Prisma.InputJsonValue,
          affectedDefectCodesJson:
            createdDefectCodes as unknown as Prisma.InputJsonValue,
          responsibleStationsJson: Array.from(
            responsibleStations
          ) as unknown as Prisma.InputJsonValue,
          reasonAr: rp.reasonAr,
          overrideWarningAccepted: false,
          approvedBy: rp.approvedBy,
          approvedAt: rp.approvedBy ? new Date(completedMs + 60_000) : null,
          startedAt:
            rp.status === "IN_PROGRESS" || rp.status === "COMPLETED"
              ? new Date(completedMs + 120_000)
              : null,
          completedAt:
            rp.status === "COMPLETED"
              ? new Date(completedMs + 180 * 60_000)
              : null,
          source: "SEEDED",
          createdAt: new Date(completedMs),
        },
      });
    }

    const evtCode = `QEVT-2026-${String(evtSeq++).padStart(4, "0")}`;
    await prisma.qualityAuditEvent.upsert({
      where: { eventCode: evtCode },
      update: {},
      create: {
        eventCode: evtCode,
        doorCode: spec.doorCode,
        orderCode: spec.orderCode,
        inspectionId: createdInsp.id,
        inspectionCode: spec.inspectionCode,
        reworkPlanCode: spec.reworkPlan?.reworkPlanCode ?? null,
        eventType:
          spec.result === "PASSED"
            ? spec.attemptNumber > 1
              ? "REINSPECTION_PASSED"
              : "INSPECTION_PASSED"
            : spec.attemptNumber > 1
              ? "REINSPECTION_FAILED"
              : "INSPECTION_FAILED",
        actorId: spec.inspectorId,
        actorName: spec.inspectorName,
        actorRole:
          spec.inspectorId === "USR-PM-01"
            ? "production_manager"
            : "quality_inspector",
        beforeState: "quality_queue",
        afterState:
          spec.result === "PASSED"
            ? "ready"
            : spec.reworkPlan?.status === "PROPOSED"
              ? "quality_hold"
              : "rework",
        detailsJson: {
          attemptNumber: spec.attemptNumber,
          defectCount: createdDefectCodes.length,
          summaryNoteAr: spec.summaryNoteAr,
        } as unknown as Prisma.InputJsonValue,
        source: "SEEDED",
        occurredAt: new Date(completedMs),
      },
    });
  }
}
