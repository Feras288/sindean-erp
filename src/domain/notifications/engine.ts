import {
  COMMS_EVENT_REGISTRY,
  DEMO_TRACKING_LINK_UNAVAILABLE_AR,
  LIVE_SINDEAN_ROUTE_PREFIXES,
  REVISION_SUB_EVENT_META,
  SINDEAN_FACTORY_DISPLAY_NAME_AR,
  TEMPLATE_VARIABLE_CATALOG,
  TEMPLATE_VARIABLE_MAP,
} from "./config";
import type {
  ActingPersonaOption,
  CommsEventType,
  CommsMessageAttemptDto,
  CommsUserNotificationDto,
  CommsWhatsappTemplateDto,
  MessageChannelKey,
  OrderEventEligibilityResult,
  RecipientTypeKey,
  ResolvedPreviewResult,
  RevisionSubEventType,
  SampleOrderContextDto,
  TemplateValidationIssue,
  TemplateValidationResult,
  TrackingLinkModeKey,
} from "./types";

/**
 * Pure, Zero-Eval, Deterministic Communications Engine for SINDEAN Screen 19.
 *
 * Guarantees:
 * - Zero `eval` / zero `new Function`
 * - Zero HTML/script injection inside template body or variable values
 * - Strict event ↔ variable compatibility checking
 * - Honest tracking link policy (never fabricates public URLs or file:// links)
 * - Strict readiness (100% QC passed), payment hold separation, delivery POD verification,
 *   commercial vs QC rejection separation, and revision state truthfulness
 * - Deterministic duplicate prevention keys & strict user/distributor scope isolation
 */

const TOKEN_REGEX = /\{([^{}\r\n]+)\}/g;

const UNSAFE_PATTERNS: Array<{ regex: RegExp; labelAr: string }> = [
  { regex: /<\s*script\b/i, labelAr: "وسم <script> غير مسموح" },
  { regex: /<\s*iframe\b/i, labelAr: "وسم <iframe> غير مسموح" },
  { regex: /javascript\s*:/i, labelAr: "رابط javascript: غير مسموح" },
  { regex: /\bon[a-z]+\s*=/i, labelAr: "سمة تنفيذ أحداث HTML غير مسموحة" },
  { regex: /<\s*\/?\s*[a-z][a-z0-9-]*(\s|>|\/)/i, labelAr: "وسوم HTML غير مسموحة في قوالب واتساب النصية" },
];

export function formatHalalaSar(halala: number): string {
  const safe = Number.isFinite(halala) ? Math.round(halala) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const sar = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedInt = sar.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const formattedDec = String(rem).padStart(2, "0");
  return `${negative ? "-" : ""}${formattedInt}.${formattedDec} ر.س`;
}

export function sanitizePlainValue(raw: string | null | undefined): string {
  if (!raw) return "";
  return String(raw).replace(/[<>]/g, "").trim();
}

export function extractTemplateVariables(body: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const text = body ?? "";
  let match: RegExpExecArray | null;
  const regex = new RegExp(TOKEN_REGEX.source, "g");
  while ((match = regex.exec(text)) !== null) {
    const token = `{${match[1]!.trim()}}`;
    if (!seen.has(token)) {
      seen.add(token);
      found.push(token);
    }
  }
  return found;
}

export function detectUnsafeContent(body: string): string[] {
  const text = body ?? "";
  const findings: string[] = [];
  for (const pat of UNSAFE_PATTERNS) {
    if (pat.regex.test(text)) {
      findings.push(pat.labelAr);
    }
  }
  return findings;
}

function findTokenLineNumber(body: string, token: string): number | undefined {
  const lines = body.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i]!.includes(token)) return i + 1;
  }
  return undefined;
}

/**
 * Validates a WhatsApp Template before Draft Save warnings or Activation Gate (Section 25).
 */
export function validateWhatsAppTemplate(input: {
  templateId?: string;
  templateCode: string;
  nameAr: string;
  eventType: CommsEventType;
  revisionSubEvent?: RevisionSubEventType | null;
  recipientType: RecipientTypeKey;
  body: string;
  status?: string;
  existingTemplates?: Array<{
    templateId: string;
    templateCode: string;
    eventType: CommsEventType;
    revisionSubEvent?: RevisionSubEventType | null;
    recipientType: RecipientTypeKey;
    status: string;
  }>;
}): TemplateValidationResult {
  const issues: TemplateValidationIssue[] = [];
  const code = (input.templateCode ?? "").trim().toUpperCase();
  const nameAr = (input.nameAr ?? "").trim();
  const body = (input.body ?? "").trim();
  const eventEntry = COMMS_EVENT_REGISTRY[input.eventType];

  if (!nameAr || nameAr.length < 3) {
    issues.push({
      severity: "error",
      code: "MISSING_NAME",
      messageAr: "اسم القالب مطلوب ويجب ألا يقل عن 3 أحرف.",
    });
  }

  if (!code || !/^[A-Z0-9_-]{3,40}$/.test(code)) {
    issues.push({
      severity: "error",
      code: "INVALID_CODE",
      messageAr:
        "رمز القالب مطلوب بصيغة لاتينية واضحة (أحرف كبيرة وأرقام وشرطة مثل WA-APPROVED).",
    });
  }

  if (!eventEntry) {
    issues.push({
      severity: "error",
      code: "INVALID_EVENT",
      messageAr: "الحدث المرتبط بالقالب غير معرّف في سجل أحداث سنديان.",
    });
  }

  if (input.eventType === "revision.updated" && !input.revisionSubEvent) {
    issues.push({
      severity: "warning",
      code: "REVISION_SUBEVENT_MISSING",
      messageAr:
        "يُنصح بتحديد الحدث الفرعي للمراجعة (تقديم / انتظار موافقة / اعتماد / رفض) لمنع الغموض.",
    });
  }

  if (!body || body.length < 10) {
    issues.push({
      severity: "error",
      code: "EMPTY_BODY",
      messageAr: "نص الرسالة مطلوب ولا يجوز أن يكون فارغاً أو قصيراً جداً.",
    });
  }

  // Unbalanced braces check
  const openCount = (body.match(/\{/g) ?? []).length;
  const closeCount = (body.match(/\}/g) ?? []).length;
  if (openCount !== closeCount) {
    issues.push({
      severity: "error",
      code: "UNBALANCED_BRACES",
      messageAr: "توجد أقواس معقوفة غير مغلقة أو غير متوازنة { } داخل نص القالب.",
    });
  }

  // Unsafe HTML / script detection
  const unsafeFindings = detectUnsafeContent(body);
  for (const finding of unsafeFindings) {
    issues.push({
      severity: "error",
      code: "UNSAFE_CONTENT",
      messageAr: `محتوى غير آمن داخل نص القالب: ${finding}.`,
    });
  }

  // Extract & check variables
  const detectedVariables = extractTemplateVariables(body);
  const unknownVariables: string[] = [];
  const incompatibleVariables: string[] = [];

  for (const token of detectedVariables) {
    const def = TEMPLATE_VARIABLE_MAP[token];
    const lineNumber = findTokenLineNumber(body, token);
    if (!def) {
      unknownVariables.push(token);
      issues.push({
        severity: "error",
        code: "UNKNOWN_VARIABLE",
        token,
        lineNumber,
        messageAr: `المتغير ${token} غير معروف في كتالوج متغيرات سنديان${lineNumber ? ` (السطر ${lineNumber})` : ""}.`,
      });
      continue;
    }

    if (eventEntry && !def.supportedEvents.includes(input.eventType)) {
      incompatibleVariables.push(token);
      issues.push({
        severity: "error",
        code: "INCOMPATIBLE_VARIABLE",
        token,
        lineNumber,
        messageAr: `المتغير ${token} غير متاح لحدث «${eventEntry.shortLabelAr}»${lineNumber ? ` (السطر ${lineNumber})` : ""}.`,
      });
    }

    if (
      def.sensitiveForExternal &&
      (input.recipientType === "CUSTOMER" || input.recipientType === "DISTRIBUTOR")
    ) {
      issues.push({
        severity: "warning",
        code: "SENSITIVE_EXTERNAL_VARIABLE",
        token,
        lineNumber,
        messageAr: `تنبيه خصوصية: المتغير ${token} موجه لجهة خارجية — تأكد من اقتصاره على الصياغة الخارجية المصرح بها دون تسريب ملاحظات إدارية داخلية.`,
      });
    }
  }

  // Missing required variables for this event
  const missingRequiredVariables: string[] = [];
  for (const def of TEMPLATE_VARIABLE_CATALOG) {
    if (
      def.requiredForEvents.includes(input.eventType) &&
      !detectedVariables.includes(def.variableKey)
    ) {
      missingRequiredVariables.push(def.variableKey);
      issues.push({
        severity: "error",
        code: "MISSING_REQUIRED_VARIABLE",
        token: def.variableKey,
        messageAr: `المتغير الإلزامي ${def.variableKey} مفقود من قالب حدث «${eventEntry?.shortLabelAr ?? input.eventType}».`,
      });
    }
  }

  // Check duplicate template code & duplicate active simulation template for same event + recipient
  if (input.existingTemplates && input.existingTemplates.length > 0) {
    const dupCode = input.existingTemplates.find(
      (t) =>
        t.templateCode.toUpperCase() === code &&
        t.templateId !== input.templateId
    );
    if (dupCode) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_TEMPLATE_CODE",
        messageAr: `رمز القالب ${code} مستخدم بالفعل في قالب آخر.`,
      });
    }

    const dupActive = input.existingTemplates.find(
      (t) =>
        t.templateId !== input.templateId &&
        t.status === "ACTIVE_SIMULATION" &&
        t.eventType === input.eventType &&
        (t.revisionSubEvent ?? null) === (input.revisionSubEvent ?? null) &&
        t.recipientType === input.recipientType
    );
    if (dupActive) {
      issues.push({
        severity: "warning",
        code: "DUPLICATE_ACTIVE_EVENT_SCOPE",
        messageAr: `يوجد قالب نشط آخر (${dupActive.templateCode}) للحدث ونوع المستلم نفسيهما — سيُؤرشَف أو يُراجع لتجنب التكرار غير المقصود.`,
      });
    }
  }

  // Special semantic check for order.ready: warn if promising unconditional immediate handover
  if (
    input.eventType === "order.ready" &&
    /(استلام\s+فوري|التسليم\s+فوراً\s+دون|جاهز\s+للتسليم\s+الفوري\s+مباشرة)/i.test(
      body
    )
  ) {
    issues.push({
      severity: "warning",
      code: "UNCONDITIONAL_DELIVERY_PROMISE",
      messageAr:
        "تنبيه سياسة التسليم: يُفضّل عدم الوعد باستلام فوري غير مشروط في قالب «جاهز» حتى لا يتعارض مع شرط السداد الكامل للطلبات غير المسددة.",
    });
  }

  const hasErrors = issues.some((i) => i.severity === "error");
  const hasWarnings = issues.some((i) => i.severity === "warning");

  const status = hasErrors
    ? "INVALID"
    : hasWarnings
      ? "NEEDS_REVIEW"
      : "VALID";

  return {
    status,
    isValidForActivation: !hasErrors,
    detectedVariables,
    unknownVariables,
    incompatibleVariables,
    missingRequiredVariables,
    issues,
  };
}

/**
 * Evaluates whether a sample order truly satisfies the business preconditions
 * of a given event (Sections 20, 35, 36, 37, 38; Scenarios 19, 20, 21, 22).
 */
export function evaluateOrderEventEligibility(
  eventType: CommsEventType,
  order: SampleOrderContextDto,
  revisionSubEvent?: RevisionSubEventType | null
): OrderEventEligibilityResult {
  if (eventType === "order.ready") {
    const remainingDoors = Math.max(0, order.totalDoors - order.readyDoors);
    if (!order.allDoorsReady || !order.allQcPassed || remainingDoors > 0) {
      return {
        eligible: false,
        severity: "blocker",
        blockerCode: "ORDER_NOT_FULLY_READY",
        messageAr: `الطلب ${order.orderCode} غير جاهز بالكامل — يحتوي على ${remainingDoors} أبواب غير جاهزة من أصل ${order.totalDoors} باباً (الجاهز ${order.readyDoors} فقط). لا يسمح النظام بمحاكاة إشعار جاهزية كاملة مضلل لهذا الطلب.`,
      };
    }
    if (order.unpaidBalanceHalala > 0) {
      return {
        eligible: true,
        severity: "warning",
        blockerCode: null,
        messageAr: `جميع أبواب الطلب ${order.orderCode} (${order.readyDoors}/${order.totalDoors}) جاهزة ومجتازة للجودة، لكن يوجد رصيد غير مسدد قدره ${formatHalalaSar(order.unpaidBalanceHalala)}. يجب فصل الجاهزية عن السماح بالتسليم.`,
        paymentHoldNoteAr: `حجز تسليم مالي نشط: المتبقي ${formatHalalaSar(order.unpaidBalanceHalala)} (لا تعد الرسالة العميل بتسليم فوري قبل السداد).`,
      };
    }
    return {
      eligible: true,
      severity: "ok",
      blockerCode: null,
      messageAr: `الطلب ${order.orderCode} مستوفٍ لشروط الجاهزية الكاملة (${order.readyDoors}/${order.totalDoors} باب اجتازت الجودة).`,
    };
  }

  if (eventType === "order.delivered") {
    if (!order.hasDocumentedDeliveryEvent || !order.deliveredAt) {
      return {
        eligible: false,
        severity: "blocker",
        blockerCode: "NO_DOCUMENTED_DELIVERY_EVENT",
        messageAr: `لا يوجد حدث تسليم ميداني فعلي موثق للطلب ${order.orderCode}. طباعة إذن التسليم أو تأكيد الدفعة لا تُعد تسليماً فعلياً.`,
      };
    }
    return {
      eligible: true,
      severity: "ok",
      blockerCode: null,
      messageAr: `يوجد حدث تسليم ميداني موثق للطلب ${order.orderCode} بتاريخ ${order.deliveredAt.slice(0, 10)}.`,
    };
  }

  if (eventType === "order.correction_requested") {
    if (order.orderStatus !== "CORRECTION_REQUIRED" && !order.correctionReasonAr) {
      return {
        eligible: false,
        severity: "blocker",
        blockerCode: "NO_CORRECTION_REQUEST_DATA",
        messageAr: `الطلب ${order.orderCode} ليس في حالة «مطلوب تصحيح» ولا يوجد سبب تصحيح مسجل عليه.`,
      };
    }
    return {
      eligible: true,
      severity: "ok",
      blockerCode: null,
      messageAr: `الطلب ${order.orderCode} يحمل طلب تصحيح موثق ومناسب لإرسال إشعار للمسؤول المكلف.`,
    };
  }

  if (eventType === "order.rejected") {
    if (order.orderStatus !== "REJECTED") {
      return {
        eligible: false,
        severity: "blocker",
        blockerCode: "ORDER_NOT_COMMERCIALLY_REJECTED",
        messageAr: `الطلب ${order.orderCode} حالته الفعلية «${order.orderStatusLabelAr}» وليس مرفوضاً تجارياً. لا يُستخدم قالب «مرفوض» لعيوب الجودة أو الدفعات.`,
      };
    }
    return {
      eligible: true,
      severity: "ok",
      blockerCode: null,
      messageAr: `الطلب ${order.orderCode} مسجل عليه قرار رفض تجاري رسمي ومناسب لصياغة الإشعار الخارجي.`,
    };
  }

  if (eventType === "order.submitted") {
    if (order.orderStatus !== "SUBMITTED") {
      return {
        eligible: true,
        severity: "warning",
        blockerCode: null,
        messageAr: `تنبيه تطابق: الحالة الحالية للطلب ${order.orderCode} هي «${order.orderStatusLabelAr}» وليست «مرسل للمراجعة» (تُقبل للمعاينة فقط مع التنبيه).`,
      };
    }
    return {
      eligible: true,
      severity: "ok",
      blockerCode: null,
      messageAr: `الطلب ${order.orderCode} في حالة «مرسل للمراجعة» ومطابق لحدث الاستلام.`,
    };
  }

  if (eventType === "order.approved") {
    const approvedStages = new Set(["APPROVED", "IN_PRODUCTION", "READY", "DELIVERED"]);
    if (!approvedStages.has(order.orderStatus)) {
      return {
        eligible: false,
        severity: "blocker",
        blockerCode: "ORDER_NOT_APPROVED",
        messageAr: `الطلب ${order.orderCode} حالته «${order.orderStatusLabelAr}» ولم يصدر بحقه قرار اعتماد فعلي بعد.`,
      };
    }
    return {
      eligible: true,
      severity: "ok",
      blockerCode: null,
      messageAr: `الطلب ${order.orderCode} يحمل قرار اعتماد موثق ومطابق لقالب الاعتماد.`,
    };
  }

  if (eventType === "revision.updated" || eventType.startsWith("revision.")) {
    if (!order.revisionCode || order.revisionStatus === "NONE") {
      return {
        eligible: false,
        severity: "blocker",
        blockerCode: "NO_REVISION_ON_ORDER",
        messageAr: `الطلب ${order.orderCode} لا يحمل سجل مراجعة محدد في بيانات الاختبار الحالية.`,
      };
    }
    const targetSub: RevisionSubEventType | null =
      eventType === "revision.updated"
        ? (revisionSubEvent ?? null)
        : (eventType as RevisionSubEventType);

    if (targetSub) {
      const expected = REVISION_SUB_EVENT_META[targetSub].expectedRevisionStatus;
      if (order.revisionStatus !== expected) {
        return {
          eligible: false,
          severity: "blocker",
          blockerCode: "REVISION_STATUS_MISMATCH",
          messageAr: `تعارض حالة المراجعة: المراجعة ${order.revisionCode} على الطلب ${order.orderCode} حالتها «${order.revisionStatusLabelAr ?? order.revisionStatus}» ولا تطابق الحدث الفرعي «${REVISION_SUB_EVENT_META[targetSub].labelAr}». يمنع خلط المسودة أو المراجعة المعلقة بالاعتماد.`,
        };
      }
    }
    return {
      eligible: true,
      severity: "ok",
      blockerCode: null,
      messageAr: `المراجعة ${order.revisionCode} (${order.revisionStatusLabelAr ?? order.revisionStatus}) على الطلب ${order.orderCode} متوافقة مع الحدث المحدد.`,
    };
  }

  if (eventType === "payment.ready_unpaid") {
    if (order.unpaidBalanceHalala <= 0) {
      return {
        eligible: false,
        severity: "blocker",
        blockerCode: "NO_UNPAID_BALANCE",
        messageAr: `الطلب ${order.orderCode} مسدد بالكامل (المتبقي 0.00 ر.س) ولا يحتاج تذكيراً بالسداد.`,
      };
    }
    return {
      eligible: true,
      severity: "ok",
      blockerCode: null,
      messageAr: `الرصيد المؤكد غير المسدد للطلب ${order.orderCode} هو ${formatHalalaSar(order.unpaidBalanceHalala)} (لا يخصم الدفعات المعلقة).`,
    };
  }

  return {
    eligible: true,
    severity: "ok",
    blockerCode: null,
    messageAr: "الحدث متوافق مع بيانات الطلب المحدد.",
  };
}

/**
 * Safely resolves all `{متغير}` placeholders with zero eval/HTML execution (Sections 17 & 18).
 */
export function resolveTemplateVariablesSafely(input: {
  body: string;
  order: SampleOrderContextDto;
  eventType: CommsEventType;
  revisionSubEvent?: RevisionSubEventType | null;
  trackingLinkMode?: TrackingLinkModeKey;
}): ResolvedPreviewResult {
  const { body, order, eventType, revisionSubEvent } = input;
  const trackingMode: TrackingLinkModeKey =
    input.trackingLinkMode ??
    (order.trackingLinkAvailable ? "SIMULATED_ONLY" : "NONE");

  const unsafeFindings = detectUnsafeContent(body);
  const eligibility = evaluateOrderEventEligibility(
    eventType,
    order,
    revisionSubEvent
  );

  // Build plain-text lookup dictionary strictly from the selected order
  let trackingValue: string | null = null;
  let trackingState: ResolvedPreviewResult["trackingLinkState"] = "NOT_USED";

  const usesTracking = body.includes("{رابط_التتبع}");
  if (usesTracking) {
    if (trackingMode === "NONE" || !order.trackingLinkAvailable) {
      trackingValue = DEMO_TRACKING_LINK_UNAVAILABLE_AR;
      trackingState = "UNAVAILABLE_DEMO";
    } else if (trackingMode === "SIMULATED_ONLY") {
      trackingValue = `[رابط محاكاة غير قابل للإرسال: /track?code=${order.orderCode}]`;
      trackingState = "SIMULATED_LOCAL";
    } else {
      trackingValue = order.trackingPreviewToken
        ? `[رابط اختبار مصرح: /track?code=${order.orderCode}&token=${order.trackingPreviewToken}]`
        : DEMO_TRACKING_LINK_UNAVAILABLE_AR;
      trackingState = order.trackingPreviewToken
        ? "AUTHORIZED_TEST"
        : "UNAVAILABLE_DEMO";
    }
  }

  const valueMap: Record<string, string | null> = {
    "{رقم_الطلب}": sanitizePlainValue(order.orderCode),
    "{اسم_العميل}": sanitizePlainValue(order.customerName),
    "{اسم_الموزع}": order.distributorName
      ? sanitizePlainValue(order.distributorName)
      : null,
    "{اسم_المصنع}": SINDEAN_FACTORY_DISPLAY_NAME_AR,
    "{حالة_الطلب}": sanitizePlainValue(order.orderStatusLabelAr),
    "{عدد_الأبواب}": String(order.totalDoors),
    "{عدد_الجاهز}": String(order.readyDoors),
    "{رابط_التتبع}": trackingValue,
    "{سبب_التصحيح}": order.correctionReasonAr
      ? sanitizePlainValue(order.correctionReasonAr)
      : null,
    "{سبب_الرفض}": order.commercialRejectionReasonExternalAr
      ? sanitizePlainValue(order.commercialRejectionReasonExternalAr)
      : null,
    "{رقم_المراجعة}": order.revisionCode
      ? sanitizePlainValue(order.revisionCode)
      : null,
    "{حالة_المراجعة}": order.revisionStatusLabelAr
      ? sanitizePlainValue(order.revisionStatusLabelAr)
      : null,
    "{ملخص_التعديل}": order.revisionSummaryAr
      ? sanitizePlainValue(order.revisionSummaryAr)
      : null,
    "{المبلغ_المتبقي}": formatHalalaSar(order.unpaidBalanceHalala),
    "{تاريخ_الجاهزية}": order.readyCompletedAt
      ? order.readyCompletedAt.slice(0, 10)
      : null,
    "{تاريخ_التسليم}": order.deliveredAt ? order.deliveredAt.slice(0, 10) : null,
  };

  const segments: ResolvedPreviewResult["segments"] = [];
  const missingValues: Array<{ token: string; reasonAr: string }> = [];
  const unknownVariables: string[] = [];
  const incompatibleVariables: string[] = [];

  const regex = new RegExp(TOKEN_REGEX.source, "g");
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let renderedText = "";

  while ((match = regex.exec(body)) !== null) {
    if (match.index > lastIndex) {
      const plainChunk = body.slice(lastIndex, match.index);
      segments.push({ text: plainChunk, kind: "plain" });
      renderedText += plainChunk;
    }

    const token = `{${match[1]!.trim()}}`;
    const def = TEMPLATE_VARIABLE_MAP[token];

    if (!def) {
      if (!unknownVariables.includes(token)) unknownVariables.push(token);
      segments.push({ text: token, kind: "unknown", token });
      renderedText += token;
    } else if (!def.supportedEvents.includes(eventType)) {
      if (!incompatibleVariables.includes(token)) {
        incompatibleVariables.push(token);
      }
      segments.push({ text: token, kind: "unknown", token });
      renderedText += token;
    } else if (token === "{رابط_التتبع}" && trackingState === "UNAVAILABLE_DEMO") {
      missingValues.push({
        token,
        reasonAr: "لا توجد قيمة لرابط تتبع عام معتمد في بيانات المحاكاة الحالية.",
      });
      segments.push({
        text: DEMO_TRACKING_LINK_UNAVAILABLE_AR,
        kind: "tracking_demo",
        token,
      });
      renderedText += DEMO_TRACKING_LINK_UNAVAILABLE_AR;
    } else {
      const val = valueMap[token];
      if (!val) {
        missingValues.push({
          token,
          reasonAr: `لا توجد قيمة للمتغير ${token} في بيانات الطلب ${order.orderCode} الحالية.`,
        });
        segments.push({ text: `[ناقص: ${token}]`, kind: "missing", token });
        renderedText += `[ناقص: ${token}]`;
      } else {
        segments.push({
          text: val,
          kind: token === "{رابط_التتبع}" ? "tracking_demo" : "resolved",
          token,
        });
        renderedText += val;
      }
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < body.length) {
    const tail = body.slice(lastIndex);
    segments.push({ text: tail, kind: "plain" });
    renderedText += tail;
  }

  // Decide testStatus & whether simulation can succeed
  let testStatus: ResolvedPreviewResult["testStatus"] = "SUCCESS";
  let summaryMessageAr = `نجح اختبار القالب على الطلب ${order.orderCode} وتم استبدال جميع المتغيرات بنجاح (لا يعني إرسالاً حقيقياً).`;

  const hardMissing = missingValues.filter((m) => m.token !== "{رابط_التتبع}");

  if (
    unsafeFindings.length > 0 ||
    unknownVariables.length > 0 ||
    incompatibleVariables.length > 0
  ) {
    testStatus = "FAILED_VARIABLE";
    summaryMessageAr =
      "فشل اختبار القالب بسبب وجود متغيرات غير معروفة أو غير متوافقة مع الحدث أو محتوى غير آمن.";
  } else if (hardMissing.length > 0) {
    testStatus = "FAILED_MISSING_DATA";
    summaryMessageAr = `فشل اكتمال البيانات: توجد قيم مفقودة (${hardMissing.map((m) => m.token).join("، ")}) للطلب ${order.orderCode}.`;
  } else if (!eligibility.eligible) {
    testStatus = "FAILED_ELIGIBILITY";
    summaryMessageAr = eligibility.messageAr;
  } else if (
    eligibility.severity === "warning" ||
    trackingState === "UNAVAILABLE_DEMO"
  ) {
    testStatus = "WARNING";
    summaryMessageAr =
      trackingState === "UNAVAILABLE_DEMO"
        ? "نجح استبدال المتغيرات مع ملاحظة: رابط التتبع العام غير مفعل في العرض التجريبي وتم عرض النص البديل الآمن."
        : eligibility.messageAr;
  }

  const canSimulateSuccess =
    testStatus === "SUCCESS" || testStatus === "WARNING";

  return {
    renderedText,
    segments,
    missingValues,
    unknownVariables,
    incompatibleVariables,
    unsafeFindings,
    trackingLinkState: trackingState,
    eligibility,
    testStatus,
    canSimulateSuccess,
    summaryMessageAr,
  };
}

/**
 * Deterministic logical deduplication key for Message Attempts (Section 33, Scenario 17).
 */
export function buildLogicalAttemptKey(params: {
  eventId: string;
  channel: MessageChannelKey;
  recipientRef: string;
  templateVersionId: string;
}): string {
  return [
    params.eventId.trim().toUpperCase(),
    params.channel.trim().toUpperCase(),
    params.recipientRef.trim().toUpperCase(),
    params.templateVersionId.trim().toUpperCase(),
  ].join("::");
}

/**
 * Strict User & Commercial Scope Filter for Notifications (Sections 11 & 39; Scenarios 1, 23, 24).
 */
export function filterNotificationsForUser(
  notifications: CommsUserNotificationDto[],
  persona: ActingPersonaOption
): CommsUserNotificationDto[] {
  return notifications.filter((n) => {
    if (n.recipientUserId !== persona.userId) return false;
    if (persona.roleId === "distributor" && persona.linkedDistributorId) {
      if (
        n.linkedDistributorId &&
        n.linkedDistributorId !== persona.linkedDistributorId
      ) {
        return false;
      }
    }
    if (persona.roleId === "customer" && persona.linkedCustomerId) {
      if (
        n.linkedCustomerId &&
        n.linkedCustomerId !== persona.linkedCustomerId
      ) {
        return false;
      }
    }
    if (persona.roleId === "station_worker" && persona.stationScopeCode) {
      if (
        n.stationScopeCode &&
        n.stationScopeCode !== persona.stationScopeCode
      ) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Checks whether a notification's direct action target resolves to a live SINDEAN route (Section 10).
 */
export function isLiveSindeanActionTarget(target: string | null | undefined): boolean {
  if (!target || !target.startsWith("/")) return false;
  const pathname = target.split("?")[0] ?? "";
  return LIVE_SINDEAN_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Computes Riyadh relative date bucket ("today" | "yesterday" | "older") for Notification Center grouping.
 */
export function getRiyadhDateBucket(
  isoString: string,
  referenceNowIso: string
): "today" | "yesterday" | "older" {
  const fmt = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Riyadh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);

  const targetDate = new Date(isoString);
  const nowDate = new Date(referenceNowIso);
  if (Number.isNaN(targetDate.getTime()) || Number.isNaN(nowDate.getTime())) {
    return "older";
  }

  const todayStr = fmt(nowDate);
  const targetStr = fmt(targetDate);
  if (targetStr === todayStr) return "today";

  const yesterdayDate = new Date(nowDate.getTime() - 86_400_000);
  if (targetStr === fmt(yesterdayDate)) return "yesterday";
  return "older";
}

export function maskContactForExport(raw: string | null | undefined): string {
  if (!raw) return "غير متوفر";
  const cleaned = raw.replace(/\s+/g, "");
  if (cleaned.includes("*")) return raw;
  if (cleaned.length <= 4) return "****";
  return `${cleaned.slice(0, 4)}****${cleaned.slice(-2)}`;
}

export interface CommunicationsImportValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  parsed?: {
    schemaVersion: string;
    templates: Array<Record<string, unknown>>;
    templateVersions: Array<Record<string, unknown>>;
    notifications: Array<Record<string, unknown>>;
    deliveryAttempts: Array<Record<string, unknown>>;
    businessEvents: Array<Record<string, unknown>>;
    notificationPolicies: Array<Record<string, unknown>>;
  };
  duplicateSummary: {
    existingTemplateIds: string[];
    existingNotificationIds: string[];
    existingAttemptIds: string[];
    existingVersionIds: string[];
    unverifiedSentImportedCount: number;
  };
}

/**
 * Validates JSON Import payload with conflict & duplicate detection (Section 44, Scenario 25).
 */
export function validateCommunicationsImportJson(
  rawJsonText: string,
  existing: {
    templateIds: Set<string>;
    templateCodes: Set<string>;
    versionIds: Set<string>;
    notificationIds: Set<string>;
    attemptIds: Set<string>;
  }
): CommunicationsImportValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let data: unknown;
  try {
    data = JSON.parse(rawJsonText);
  } catch {
    return {
      valid: false,
      errors: ["ملف JSON غير صالح — تعذر تحليل النص البرمجي للملف."],
      warnings: [],
      duplicateSummary: {
        existingTemplateIds: [],
        existingNotificationIds: [],
        existingAttemptIds: [],
        existingVersionIds: [],
        unverifiedSentImportedCount: 0,
      },
    };
  }

  if (!data || typeof data !== "object") {
    return {
      valid: false,
      errors: ["بنية الملف الجذرية غير صالحة — يجب أن يكون كائن JSON."],
      warnings: [],
      duplicateSummary: {
        existingTemplateIds: [],
        existingNotificationIds: [],
        existingAttemptIds: [],
        existingVersionIds: [],
        unverifiedSentImportedCount: 0,
      },
    };
  }

  const obj = data as Record<string, unknown>;
  const schemaVersion =
    typeof obj.schemaVersion === "string" ? obj.schemaVersion.trim() : "";

  if (!schemaVersion || !schemaVersion.startsWith("1.")) {
    errors.push(
      `إصدار المخطط (schemaVersion) مفقود أو غير مدعوم (${schemaVersion || "فارغ"}) — المتوقع 1.x.`
    );
  }

  const templates = Array.isArray(obj.templates)
    ? (obj.templates as Array<Record<string, unknown>>)
    : [];
  const templateVersions = Array.isArray(obj.templateVersions)
    ? (obj.templateVersions as Array<Record<string, unknown>>)
    : [];
  const notifications = Array.isArray(obj.notifications)
    ? (obj.notifications as Array<Record<string, unknown>>)
    : [];
  const deliveryAttempts = Array.isArray(obj.deliveryAttempts)
    ? (obj.deliveryAttempts as Array<Record<string, unknown>>)
    : [];
  const businessEvents = Array.isArray(obj.businessEvents)
    ? (obj.businessEvents as Array<Record<string, unknown>>)
    : [];
  const notificationPolicies = Array.isArray(obj.notificationPolicies)
    ? (obj.notificationPolicies as Array<Record<string, unknown>>)
    : [];

  if (
    templates.length === 0 &&
    notifications.length === 0 &&
    deliveryAttempts.length === 0
  ) {
    errors.push(
      "لا يحتوي ملف الاستيراد على قوالب أو إشعارات أو محاولات إرسال قابلة للمعالجة."
    );
  }

  const existingTemplateIds: string[] = [];
  const existingVersionIds: string[] = [];
  const existingNotificationIds: string[] = [];
  const existingAttemptIds: string[] = [];
  let unverifiedSentImportedCount = 0;

  for (const t of templates) {
    const tid = String(t.templateId ?? "").trim();
    const tcode = String(t.templateCode ?? "").trim().toUpperCase();
    const et = String(t.eventType ?? "").trim() as CommsEventType;
    const body = String(t.draftBody ?? "");
    if (!tid || !tcode) {
      errors.push("أحد القوالب المستوردة يفتقد templateId أو templateCode.");
      continue;
    }
    if (!(et in COMMS_EVENT_REGISTRY)) {
      errors.push(`القالب ${tcode} مرتبط بحدث غير معروف (${et}).`);
    }
    if (detectUnsafeContent(body).length > 0) {
      errors.push(`القالب ${tcode} يحتوي على وسوم أو شيفرات غير آمنة وتم رفضه.`);
    }
    if (existing.templateIds.has(tid) || existing.templateCodes.has(tcode)) {
      existingTemplateIds.push(tid);
    }
  }

  for (const v of templateVersions) {
    const vid = String(v.versionId ?? "").trim();
    if (!vid) {
      errors.push("أحد إصدارات القوالب المستوردة يفتقد versionId.");
      continue;
    }
    if (existing.versionIds.has(vid)) {
      existingVersionIds.push(vid);
    }
  }

  for (const n of notifications) {
    const nid = String(n.notificationId ?? "").trim();
    const et = String(n.eventType ?? "").trim() as CommsEventType;
    if (!nid || !n.recipientUserId) {
      errors.push("أحد الإشعارات المستوردة يفتقد notificationId أو recipientUserId.");
      continue;
    }
    if (!(et in COMMS_EVENT_REGISTRY)) {
      errors.push(`الإشعار ${nid} مرتبط بنوع حدث غير معروف (${et}).`);
    }
    if (existing.notificationIds.has(nid)) {
      existingNotificationIds.push(nid);
    }
  }

  const validAttemptStatuses = new Set(["MOCK_SENT", "FAILED", "SENT_EXAMPLE"]);
  for (const a of deliveryAttempts) {
    const aid = String(a.attemptId ?? "").trim();
    const st = String(a.status ?? "").trim();
    if (!aid || !a.orderCode || !a.renderedMessage) {
      errors.push("إحدى محاولات الإرسال المستوردة تفتقد attemptId أو orderCode أو نص الرسالة.");
      continue;
    }
    if (!validAttemptStatuses.has(st)) {
      errors.push(`محاولة الإرسال ${aid} تحمل حالة غير معتمدة (${st}).`);
    }
    if (st === "SENT_EXAMPLE") {
      unverifiedSentImportedCount += 1;
    }
    if (existing.attemptIds.has(aid)) {
      existingAttemptIds.push(aid);
    }
  }

  if (
    existingTemplateIds.length > 0 ||
    existingNotificationIds.length > 0 ||
    existingAttemptIds.length > 0
  ) {
    warnings.push(
      `تم اكتشاف سجلات موجودة مسبقاً (${existingTemplateIds.length} قالب، ${existingNotificationIds.length} إشعار، ${existingAttemptIds.length} محاولة) — سيتم تخطيها تلقائياً لمنع التكرار وعدم الاستبدال الصامت.`
    );
  }

  if (unverifiedSentImportedCount > 0) {
    warnings.push(
      `يحتوي الملف على ${unverifiedSentImportedCount} سجل بحالة «أُرسل» — لن يُعد دليلاً خادمياً موثوقاً وسيُوسم بوضوح كبيانات مستوردة توضيحية فقط.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    parsed:
      errors.length === 0
        ? {
            schemaVersion,
            templates,
            templateVersions,
            notifications,
            deliveryAttempts,
            businessEvents,
            notificationPolicies,
          }
        : undefined,
    duplicateSummary: {
      existingTemplateIds,
      existingNotificationIds,
      existingAttemptIds,
      existingVersionIds,
      unverifiedSentImportedCount,
    },
  };
}

/**
 * Helper to compute template-level & workspace KPIs cleanly from a single source of truth.
 */
export function computeNotificationsWorkspaceKpis(params: {
  notifications: CommsUserNotificationDto[];
  templates: CommsWhatsappTemplateDto[];
  attempts: CommsMessageAttemptDto[];
}) {
  const { notifications, templates, attempts } = params;
  return {
    totalNotifications: notifications.length,
    unreadNotifications: notifications.filter((n) => !n.readAt).length,
    actionRequiredNotifications: notifications.filter(
      (n) => n.requiresAction && n.actionState === "OPEN"
    ).length,
    urgentNotifications: notifications.filter((n) => n.severity === "urgent")
      .length,
    totalTemplates: templates.length,
    activeSimulationTemplates: templates.filter(
      (t) => t.status === "ACTIVE_SIMULATION"
    ).length,
    draftTemplates: templates.filter(
      (t) => t.status === "DRAFT" || t.isDirtyDraft
    ).length,
    invalidTemplates: templates.filter((t) => t.validation.status === "INVALID")
      .length,
    totalAttempts: attempts.length,
    mockSentAttempts: attempts.filter((a) => a.status === "MOCK_SENT").length,
    failedAttempts: attempts.filter((a) => a.status === "FAILED").length,
    historicalExampleAttempts: attempts.filter(
      (a) => a.status === "SENT_EXAMPLE"
    ).length,
  };
}
