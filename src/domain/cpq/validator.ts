import {
  CPQ_COLORS,
  CPQ_LIMITS,
  CPQ_LOCK_OPTIONS,
  CPQ_MODELS,
  getEffectiveLeafType,
  isColorCompatibleWithModel,
} from "./config";
import {
  checkPublishedModelFinishCompatibility,
  type PublishedCatalogRuntimeContext,
} from "./published-catalog-bridge";
import {
  evaluatePublishedRulesForCpqLine,
  type PublishedRulesRuntimeContext,
} from "@/domain/rules-studio/published-rules-bridge";
import type {
  CpqDraft,
  CpqOrderLine,
  ReadinessCheckResult,
  ValidationMessage,
} from "./types";

const SAUDI_MOBILE_REGEX = /^(?:05\d{8}|\+?9665\d{8})$/;

export function isValidSaudiMobile(input: string): boolean {
  const cleaned = input.replace(/[\s\-()]/g, "");
  return SAUDI_MOBILE_REGEX.test(cleaned);
}

/**
 * Single Source of Truth Validation Engine for SINDEAN CPQ.
 * Always evaluates ALL active rules and returns every blocking, warning, and info message together.
 * Never mutates or silently auto-corrects user configuration values.
 */
export function validateOrderLine(
  line: CpqOrderLine,
  publishedCatalog?: PublishedCatalogRuntimeContext | null,
  publishedRules?: PublishedRulesRuntimeContext | null
): ValidationMessage[] {
  const messages: ValidationMessage[] = [];
  const cfg = line.configuration;
  const rulesEval = publishedRules
    ? evaluatePublishedRulesForCpqLine(line, publishedRules)
    : null;

  // 1. Opening Width (adapts limits for Single Leaf from Published Rules or CPQ_LIMITS, vs Double Leaf 1200-1800mm)
  const leafType = getEffectiveLeafType(cfg);
  const isDouble = leafType === "double";
  const singleWidthBounds = rulesEval
    ? {
        min: rulesEval.dimensionLimits.singleWidthMinMm,
        max: rulesEval.dimensionLimits.singleWidthMaxMm,
        warnAbove: rulesEval.dimensionLimits.singleWidthWarnAboveMm,
      }
    : CPQ_LIMITS.openingWidthMm;
  const widthBounds = isDouble
    ? CPQ_LIMITS.doubleOpeningWidthMm
    : singleWidthBounds;
  const heightBounds = rulesEval
    ? {
        min: rulesEval.dimensionLimits.heightMinMm,
        max: rulesEval.dimensionLimits.heightMaxMm,
        warnAbove: CPQ_LIMITS.openingHeightMm.warnAbove,
      }
    : CPQ_LIMITS.openingHeightMm;
  const wallBounds = rulesEval
    ? {
        min: rulesEval.dimensionLimits.wallMinMm,
        max: rulesEval.dimensionLimits.wallMaxMm,
        warnBelow: CPQ_LIMITS.wallThicknessMm.warnBelow,
        warnAbove: CPQ_LIMITS.wallThicknessMm.warnAbove,
      }
    : CPQ_LIMITS.wallThicknessMm;

  const w = cfg.openingWidthMm;
  if (!Number.isFinite(w) || !Number.isInteger(w) || w <= 0) {
    messages.push({
      id: `${line.lineId}-width-invalid`,
      code: "WIDTH_NOT_INTEGER",
      severity: "blocking",
      fieldId: "cpq-field-width",
      accordionSection: "dimensions",
      canvasZone: "width",
      titleAr: "قيمة عرض الفتحة غير صالحة",
      reasonAr: "يجب إدخال عرض الفتحة كعدد صحيح موجب بالملليمتر (مم).",
      suggestionAr: `أدخل عدداً صحيحاً بين ${widthBounds.min} و${widthBounds.max} مم.`,
    });
  } else if (w < widthBounds.min) {
    const canConvertToSingle = isDouble && w >= CPQ_LIMITS.openingWidthMm.min;
    messages.push({
      id: `${line.lineId}-width-min`,
      code: "WIDTH_BELOW_MIN",
      severity: "blocking",
      fieldId: "cpq-field-width",
      accordionSection: "dimensions",
      canvasZone: "width",
      titleAr: `عرض الفتحة ${w} مم أقل من الحد الأدنى (${widthBounds.min} مم)`,
      reasonAr:
        (!isDouble && rulesEval?.coreMessageByRuleCode["R-RNG-01"]) ||
        (isDouble
          ? `عرض الفتحة ${w} مم أقل من الحد التجريبي الأدنى لباب ضلفتين (${widthBounds.min} مم) ولا يكفي لضلفة رئيسية وثانوية مريحة.`
          : `عرض الفتحة ${w} مم أقل من الحد التجريبي الأدنى المعتمد ${widthBounds.min} مم ولا يكفي لتركيب درفة وقفل قياسي.`),
      suggestionAr: canConvertToSingle
        ? "يمكنك التحويل إلى «باب ضلفة واحدة» (600–1200 مم) أو توسيع الفتحة إلى 1200 مم فأكثر."
        : `عدّل العرض ليكون ضمن النطاق ${widthBounds.min}–${widthBounds.max} مم أو راجع الهندسة لطلب خاص.`,
      quickFixLabelAr: canConvertToSingle
        ? "تحويل إلى باب ضلفة واحدة (Single Leaf)"
        : undefined,
      quickFixPatch: canConvertToSingle ? { leafType: "single" } : undefined,
    });
  } else if (w > widthBounds.max) {
    const canConvertToDouble =
      !isDouble &&
      w >= CPQ_LIMITS.doubleOpeningWidthMm.min &&
      w <= CPQ_LIMITS.doubleOpeningWidthMm.max;
    messages.push({
      id: `${line.lineId}-width-max`,
      code: "WIDTH_ABOVE_MAX",
      severity: "blocking",
      fieldId: "cpq-field-width",
      accordionSection: "dimensions",
      canvasZone: "width",
      titleAr: `عرض الفتحة ${w} مم يتجاوز الحد الأقصى (${widthBounds.max} مم)`,
      reasonAr:
        (!isDouble && rulesEval?.coreMessageByRuleCode["R-RNG-01"]) ||
        (isDouble
          ? `عرض الفتحة ${w} مم يتجاوز الحد التجريبي الأقصى لباب ضلفتين قياسي (${widthBounds.max} مم).`
          : `عرض الفتحة ${w} مم يتجاوز الحد التجريبي الأقصى ${widthBounds.max} مم لباب فردي قياسي.`),
      suggestionAr: canConvertToDouble
        ? "يمكنك مراجعة المقاس ليصبح ضمن (600–1200 مم) للضلفة الواحدة، أو التحويل اختيارياً إلى «باب ضلفتين (Double Leaf)» المناسب للفتحات 1200–1800 مم."
        : `راجع المقاس أو اختر عرضاً ضمن النطاق المعتمد (${widthBounds.min}–${widthBounds.max} مم). المقاسات الأكبر تحتاج إلى مراجعة هندسية خاصة.`,
      quickFixLabelAr: canConvertToDouble
        ? "تحويل إلى باب ضلفتين (Double Leaf)"
        : undefined,
      quickFixPatch: canConvertToDouble ? { leafType: "double" } : undefined,
    });
  } else if (w > widthBounds.warnAbove) {
    messages.push({
      id: `${line.lineId}-width-near-max`,
      code: "WIDTH_NEAR_LIMIT",
      severity: "warning",
      fieldId: "cpq-field-width",
      accordionSection: "dimensions",
      canvasZone: "width",
      titleAr: `عرض الفتحة ${w} مم قريب من الحد الأعلى`,
      reasonAr:
        (!isDouble && rulesEval?.coreMessageByRuleCode["R-RNG-04"]) ||
        `العرض أكبر من ${widthBounds.warnAbove} مم وقد يتطلب تحققاً إضافياً من استقامة الجدار والمفصلات قبل التصنيع.`,
      suggestionAr: "تأكد من دقة القياس الميداني أو أضف ملاحظة لمنسق الطلبات.",
    });
  }

  // 2. Opening Height
  const h = cfg.openingHeightMm;
  if (!Number.isFinite(h) || !Number.isInteger(h) || h <= 0) {
    messages.push({
      id: `${line.lineId}-height-invalid`,
      code: "HEIGHT_NOT_INTEGER",
      severity: "blocking",
      fieldId: "cpq-field-height",
      accordionSection: "dimensions",
      canvasZone: "height",
      titleAr: "قيمة ارتفاع الفتحة غير صالحة",
      reasonAr: "يجب إدخال ارتفاع الفتحة كعدد صحيح موجب بالملليمتر (مم).",
      suggestionAr: `أدخل عدداً صحيحاً بين ${heightBounds.min} و${heightBounds.max} مم (مثل 2100 مم).`,
    });
  } else if (h < heightBounds.min) {
    messages.push({
      id: `${line.lineId}-height-min`,
      code: "HEIGHT_BELOW_MIN",
      severity: "blocking",
      fieldId: "cpq-field-height",
      accordionSection: "dimensions",
      canvasZone: "height",
      titleAr: `ارتفاع الفتحة ${h} مم أقل من الحد الأدنى (${heightBounds.min} مم)`,
      reasonAr:
        rulesEval?.coreMessageByRuleCode["R-RNG-02"] ||
        `الارتفاع ${h} مم أقل من الحد التجريبي الأدنى ${heightBounds.min} مم.`,
      suggestionAr: `اختر ارتفاعاً ضمن النطاق ${heightBounds.min}–${heightBounds.max} مم.`,
    });
  } else if (h > heightBounds.max) {
    messages.push({
      id: `${line.lineId}-height-max`,
      code: "HEIGHT_ABOVE_MAX",
      severity: "blocking",
      fieldId: "cpq-field-height",
      accordionSection: "dimensions",
      canvasZone: "height",
      titleAr: `ارتفاع الفتحة ${h} مم يتجاوز الحد الأقصى (${heightBounds.max} مم)`,
      reasonAr:
        rulesEval?.coreMessageByRuleCode["R-RNG-02"] ||
        `الارتفاع ${h} مم يتجاوز أقصى ارتفاع قياسي لخطوط بثق WPC الحالية (${heightBounds.max} مم).`,
      suggestionAr: `قلّص الارتفاع إلى ${heightBounds.max} مم أو أقل، أو راجع القسم الهندسي لإضافة عتب علوي ثابت.`,
    });
  } else if (h > heightBounds.warnAbove) {
    messages.push({
      id: `${line.lineId}-height-near-max`,
      code: "HEIGHT_NEAR_LIMIT",
      severity: "warning",
      fieldId: "cpq-field-height",
      accordionSection: "dimensions",
      canvasZone: "height",
      titleAr: `ارتفاع الفتحة ${h} مم قريب من الحد الأقصى`,
      reasonAr: "الأبواب التي يتجاوز ارتفاعها 2450 مم تتطلب فحصاً هندسياً إضافياً و5 مفصلات.",
      suggestionAr: "تمت زيادة المفصلات تلقائياً إلى 5 قطع في قائمة المواد التقديرية.",
    });
  }

  // 3. Wall Thickness
  const wall = cfg.wallThicknessMm;
  if (!Number.isFinite(wall) || !Number.isInteger(wall) || wall < wallBounds.min) {
    messages.push({
      id: `${line.lineId}-wall-invalid`,
      code: "WALL_INVALID",
      severity: "blocking",
      fieldId: "cpq-field-wall",
      accordionSection: "dimensions",
      canvasZone: "wall",
      titleAr: "سماكة الجدار يجب أن تكون عدداً صحيحاً موجباً",
      reasonAr:
        rulesEval?.coreMessageByRuleCode["R-RNG-03"] ||
        "سماكة الجدار مطلوبة لتحديد عرض الحلق وامتداد البراويز.",
      suggestionAr: `أدخل سماكة جدار صحيحة موجبة بين ${wallBounds.min} و${wallBounds.max} مم (الشائع 120 أو 150 أو 200 مم).`,
    });
  } else if (wall > wallBounds.max) {
    messages.push({
      id: `${line.lineId}-wall-max`,
      code: "WALL_ABOVE_MAX",
      severity: "blocking",
      fieldId: "cpq-field-wall",
      accordionSection: "dimensions",
      canvasZone: "wall",
      titleAr: `سماكة الجدار ${wall} مم تتجاوز الحد الأقصى (${wallBounds.max} مم)`,
      reasonAr:
        rulesEval?.coreMessageByRuleCode["R-RNG-03"] ||
        `الحد التجريبي الأقصى للحلق القياسي هو ${wallBounds.max} مم.`,
      suggestionAr: `عدّل سماكة الجدار إلى ${wallBounds.max} مم فأقل، أو اطلب تلبيس حلق موسّع عبر مراجعة منسق الطلبات.`,
    });
  } else if (wall < wallBounds.warnBelow) {
    messages.push({
      id: `${line.lineId}-wall-thin`,
      code: "WALL_THIN_WARNING",
      severity: "warning",
      fieldId: "cpq-field-wall",
      accordionSection: "dimensions",
      canvasZone: "wall",
      titleAr: `سماكة الجدار (${wall} مم) أقل من المعتاد`,
      reasonAr: "الجدران الأقل من 80 مم قد تحتاج إلى تثبيت ميكانيكي إضافي للحلق.",
      suggestionAr: "تحقق من سماكة اللياسة والتكسية النهائية للجدار في الموقع.",
    });
  } else if (wall > wallBounds.warnAbove) {
    messages.push({
      id: `${line.lineId}-wall-thick`,
      code: "WALL_THICK_WARNING",
      severity: "warning",
      fieldId: "cpq-field-wall",
      accordionSection: "dimensions",
      canvasZone: "wall",
      titleAr: `سماكة الجدار (${wall} مم) مرتفعة وتتطلب مطابقة الحلق`,
      reasonAr: "السماكات بين 221 و250 مم تحتاج تأكيد توفر قطعة وصل للحلق في المخزون.",
      suggestionAr: "يُفضل إشعار منسق الطلبات قبل الاعتماد النهائي.",
    });
  }

  // 4. Model & Color Compatibility Rule (live Published Catalog rules + static fallback)
  const compatCheck = publishedCatalog
    ? checkPublishedModelFinishCompatibility(cfg.color, cfg.model, publishedCatalog)
    : {
        compatible: isColorCompatibleWithModel(cfg.color, cfg.model),
        blockReasonAr: CPQ_COLORS[cfg.color].incompatibilityReasonAr ?? null,
      };

  if (!compatCheck.compatible) {
    const colorDef = CPQ_COLORS[cfg.color];
    const modelDef = CPQ_MODELS[cfg.model];
    const altNames = (colorDef.suggestedAlternatives ?? ["snow_white", "natural_teak"])
      .filter((alt) =>
        publishedCatalog
          ? checkPublishedModelFinishCompatibility(alt, cfg.model, publishedCatalog).compatible
          : isColorCompatibleWithModel(alt, cfg.model)
      )
      .map((c) => CPQ_COLORS[c].nameAr)
      .join(" أو ");

    messages.push({
      id: `${line.lineId}-color-model-conflict`,
      code: "MODEL_COLOR_INCOMPATIBLE",
      severity: "blocking",
      fieldId: "cpq-field-color",
      accordionSection: "color",
      canvasZone: "finish",
      titleAr: `تعارض التشطيب: لون «${colorDef.nameAr}» غير متوافق مع موديل «${modelDef.nameAr} (${modelDef.code})»`,
      reasonAr:
        rulesEval?.coreMessageByRuleCode["R-CMP-01"] ??
        compatCheck.blockReasonAr ??
        colorDef.incompatibilityReasonAr ??
        "لا يدعم الموديل المختار هذا اللون ضمن قواعد الكتالوج المنشور الحالية.",
      suggestionAr: altNames
        ? `اختر لوناً متوافقاً مثل (${altNames})، أو غيّر الموديل دون فقدان اللون.`
        : "غيّر الموديل أو اختر لوناً متوافقاً وفق مصفوفة التوافق المنشورة.",
    });
  } else if (publishedCatalog) {
    const liveFinish = publishedCatalog.finishesByCode[cfg.color];
    if (liveFinish && !liveFinish.availableForNewOrders) {
      messages.push({
        id: `${line.lineId}-color-low-stock-warn`,
        code: "FINISH_LOW_STOCK_UNAVAILABLE",
        severity: "warning",
        fieldId: "cpq-field-color",
        accordionSection: "color",
        canvasZone: "finish",
        titleAr: `تنبيه توفر فيلم التشطيب «${liveFinish.nameAr}» (${publishedCatalog.catalogVersion})`,
        reasonAr:
          "اللون متوافق فنياً مع الموديل، لكن الرصيد المتاح حالياً في شاشة المخزون (14) أقل من حد الإتاحة المعتمد في الكتالوج.",
        suggestionAr:
          "يمكنك استكمال المعاينة مع إشعار منسق الطلبات أو اختيار لون آخر متوفر فورياً.",
      });
    }
  }

  // 5. Frame & Architrave Compatibility Rule
  if (cfg.frameOption === "without_frame" && cfg.architraveOption !== "none") {
    messages.push({
      id: `${line.lineId}-frame-architrave-conflict`,
      code: "ARCHITRAVE_REQUIRES_FRAME",
      severity: "blocking",
      fieldId: "cpq-field-frame",
      accordionSection: "frame",
      canvasZone: "frame",
      titleAr: "لا يمكن إضافة براويز عند اختيار «بدون حلق»",
      reasonAr: "البراويز تُثبت هندسياً في مجرى الحلق، ولا يمكن توريدها دون حلق متوافق.",
      suggestionAr: "اختر «مع حلق WPC متكامل» أو غيّر خيار البراويز إلى «بدون برواز».",
    });
  }

  // 6. Quantity Rule
  if (
    !Number.isFinite(line.quantity) ||
    !Number.isInteger(line.quantity) ||
    line.quantity < CPQ_LIMITS.quantity.min ||
    line.quantity > CPQ_LIMITS.quantity.max
  ) {
    messages.push({
      id: `${line.lineId}-quantity-invalid`,
      code: "QUANTITY_INVALID",
      severity: "blocking",
      fieldId: "cpq-field-quantity",
      accordionSection: "quantity",
      titleAr: "الكمية غير صالحة",
      reasonAr: `يجب أن تكون الكمية عدداً صحيحاً موجباً بين ${CPQ_LIMITS.quantity.min} و${CPQ_LIMITS.quantity.max} باباً للبند الواحد.`,
      suggestionAr: "أدخل كمية صحيحة مثل 1 أو 4 وحدات.",
    });
  }

  // 7. Special Lock Coordinator Warning
  const lockDef = CPQ_LOCK_OPTIONS[cfg.lockType];
  if (lockDef.requiresCoordinatorNote) {
    messages.push({
      id: `${line.lineId}-lock-special-warn`,
      code: "LOCK_REQUIRES_COORDINATOR",
      severity: "warning",
      fieldId: "cpq-field-lock",
      accordionSection: "lock",
      canvasZone: "lock",
      titleAr: "قفل بمواصفات خاصة يتطلب تأكيد منسق الطلبات",
      reasonAr: "خيار القفل الخاص يضيف تجهيز CNC إضافياً ويخضع لمطابقة المخزون.",
      suggestionAr: "يمكنك المتابعة مع التأكد من كتابة متطلبات القفل في حقل الملاحظات إن وجدت.",
    });
  }

  // 7.5. Additional Live Published Screen 17 Business Rules (custom blockers, warnings, and guidance)
  if (rulesEval && rulesEval.extraMessages.length > 0) {
    messages.push(...rulesEval.extraMessages);
  }

  // 8. Informative Notice
  messages.push({
    id: `${line.lineId}-estimate-info`,
    code: "ESTIMATE_NOTICE",
    severity: "info",
    fieldId: "cpq-field-width",
    accordionSection: "dimensions",
    titleAr: "التسعير وقائمة المواد تقديرية للمحاكاة",
    reasonAr:
      "تُحتسب الأبعاد الصافية للدرفة وقائمة المواد والسعر آلياً من الإعدادات المركزية وتخضع للاعتماد الفني النهائي.",
    suggestionAr: "تأكد من مطابقة مقاسات الموقع قبل الانتقال إلى مرحلة المراجعة النهائية.",
  });

  return messages;
}

export function validateDraftForReview(
  draft: CpqDraft,
  lineMessagesMap: Record<string, ValidationMessage[]>
): ReadinessCheckResult {
  const missingItems: ReadinessCheckResult["missingItems"] = [];

  // Step 1: Customer validation
  if (!draft.customer || !draft.customer.name.trim()) {
    missingItems.push({
      step: 1,
      titleAr: "بيانات العميل غير مكتملة",
      detailAr: "يرجى اختيار عميل موجود أو إضافة عميل جديد في الخطوة الأولى.",
    });
  } else if (!isValidSaudiMobile(draft.customer.mobile)) {
    missingItems.push({
      step: 1,
      titleAr: "صيغة رقم جوال العميل غير صالحة",
      detailAr: "أدخل رقم جوال سعودي صالح (يبدأ بـ 05 أو +9665).",
    });
  }

  // Step 2: Lines presence & zero blocking errors
  if (draft.lines.length === 0) {
    missingItems.push({
      step: 2,
      titleAr: "الطلب لا يحتوي على أي بنود أبواب",
      detailAr: "أضف باباً واحداً صالحاً على الأقل قبل المتابعة إلى المراجعة والإرسال.",
    });
  } else {
    for (const line of draft.lines) {
      const msgs = lineMessagesMap[line.lineId] ?? validateOrderLine(line);
      const blocking = msgs.filter((m) => m.severity === "blocking");
      for (const err of blocking) {
        missingItems.push({
          step: 2,
          lineId: line.lineId,
          fieldId: err.fieldId,
          titleAr: `البند ${line.lineId}: ${err.titleAr}`,
          detailAr: err.suggestionAr,
        });
      }
    }
  }

  // Step 3: Preliminary payment sanity check if enabled
  if (draft.paymentInfo.hasPreliminaryDeposit) {
    const amt = draft.paymentInfo.depositAmountSar;
    if (amt === null || !Number.isFinite(amt) || amt <= 0) {
      missingItems.push({
        step: 3,
        titleAr: "قيمة الدفعة التمهيدية غير صالحة",
        detailAr: "أدخل مبلغاً موجباً بالريال أو ألغِ تفعيل خيار الدفعة التمهيدية.",
      });
    }
  }

  return {
    canProceedToReview: missingItems.length === 0,
    missingItems,
  };
}
