import { OPENING_DIRECTION_LABELS } from "@/domain/catalog-studio/config";
import { roundBomQuantitySafe } from "@/domain/catalog-studio/engine";
import { evaluateBomFormula, parseBomFormula } from "@/domain/catalog-studio/formula-parser";
import type { CatalogStation5Code, SandboxDoorConfig } from "@/domain/catalog-studio/types";
import {
  CANONICAL_RULES_STATIONS,
  DEMO_FACTORY_WORKERS,
  QUALITY_CHECKLIST_CATEGORY_LABELS_AR,
  RULE_ACTION_LABELS_AR,
  RULE_FIELD_MAP,
  RULE_OPERATOR_META,
  RULE_SEVERITY_META,
  RULE_TYPE_META,
  RULES_STUDIO_ROLES,
  STATION_CODE_TO_NAME_AR,
} from "./config";
import {
  RULES_STUDIO_SCHEMA_VERSION,
  type BusinessRule,
  type ConditionEvalOutcome,
  type ConditionEvalTrace,
  type ConditionGroup,
  type EvaluatedBomItem,
  type EvaluatedPricingAdjustment,
  type EvaluatedPricingSummary,
  type EvaluatedRoutingSummary,
  type EvaluatedRuleResult,
  type ExpectedOverallTestResult,
  type PublishGateCheckItem,
  type PublishGateStatus,
  type QualityDefectReasonConfig,
  type RuleCondition,
  type RuleConflictIssue,
  type RuleEvaluationReport,
  type RuleFieldKey,
  type RulePublishStatus,
  type RulesDiffEntry,
  type RulesDiffSummary,
  type RulesExportBundle,
  type RulesImportValidationPreview,
  type RulesOverviewKpis,
  type RulesStudioAuditEventDto,
  type RulesStudioCatalogRef,
  type RulesStudioRoleKey,
  type RulesStudioSnapshotPayload,
  type RulesStudioVersionDto,
  type RuleTestCase,
  type RuleTestCaseResult,
  type RuleTestRun,
  type StationConfiguration,
} from "./types";

const VALID_STATION_CODES = new Set<CatalogStation5Code>([
  "CLADDING",
  "CUTTING",
  "AUTO_LINE",
  "FRAMES",
  "PACKAGING",
]);

const VALID_OPENING_DIRECTIONS = new Set<string>([
  "right_push",
  "left_push",
  "right_pull",
  "left_pull",
]);

const VALID_CHECKLIST_CATEGORIES = new Set<string>(
  Object.keys(QUALITY_CHECKLIST_CATEGORY_LABELS_AR)
);

const ALLOWED_MESSAGE_TOKENS = new Set<string>([
  "modelName",
  "modelCode",
  "finishName",
  "widthMm",
  "heightMm",
  "wallThicknessMm",
  "lockName",
  "openingDirectionLabel",
  "doorCount",
]);

export function formatHalalaSar(halala: number): string {
  return `${(halala / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ر.س`;
}

export function formatSignedHalalaSar(halala: number): string {
  if (halala === 0) return "0.00 ر.س";
  const sign = halala > 0 ? "+" : "-";
  return `${sign}${(Math.abs(halala) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ر.س`;
}

// ============================================================================
// 1. SAFE CUSTOMER MESSAGE INTERPOLATION (ZERO HTML / SCRIPT INJECTION)
// ============================================================================

export function sanitizePlainArabicText(input: string): string {
  return input.replace(/[<>]/g, "").trim();
}

export function hasUnsafeHtmlOrScript(text: string): boolean {
  return /<\s*\/?\s*[a-z!]/i.test(text) || /javascript\s*:/i.test(text);
}

export function findUnresolvedMessageTokens(template: string): string[] {
  const matches = template.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  const bad: string[] = [];
  for (const m of matches) {
    const token = m[1];
    if (token && !ALLOWED_MESSAGE_TOKENS.has(token)) {
      bad.push(`{{${token}}}`);
    }
  }
  return bad;
}

export function interpolateRuleMessage(
  template: string,
  cfg: Partial<SandboxDoorConfig>,
  catalogRef: RulesStudioCatalogRef
): string {
  if (!template.trim()) return "";
  const model = catalogRef.models.find((m) => m.code === cfg.modelCode);
  const finish = catalogRef.finishes.find((f) => f.code === cfg.finishCode);
  const lock = catalogRef.locks.find((l) => l.code === cfg.lockCode);
  const dirLabel = cfg.openingDirection
    ? OPENING_DIRECTION_LABELS[cfg.openingDirection]?.shortAr ?? cfg.openingDirection
    : "غير محدد";

  const values: Record<string, string> = {
    modelName: model?.nameAr ?? cfg.modelCode ?? "غير محدد",
    modelCode: cfg.modelCode ?? "غير محدد",
    finishName: finish?.nameAr ?? cfg.finishCode ?? "غير محدد",
    widthMm:
      typeof cfg.widthMm === "number" && Number.isFinite(cfg.widthMm)
        ? String(cfg.widthMm)
        : "غير محدد",
    heightMm:
      typeof cfg.heightMm === "number" && Number.isFinite(cfg.heightMm)
        ? String(cfg.heightMm)
        : "غير محدد",
    wallThicknessMm:
      typeof cfg.wallThicknessMm === "number" && Number.isFinite(cfg.wallThicknessMm)
        ? String(cfg.wallThicknessMm)
        : "غير محدد",
    lockName: lock?.nameAr ?? cfg.lockCode ?? "غير محدد",
    openingDirectionLabel: dirLabel,
    doorCount:
      typeof cfg.doorCount === "number" && Number.isFinite(cfg.doorCount)
        ? String(cfg.doorCount)
        : "1",
  };

  const replaced = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key: string) => {
    return key in values ? values[key]! : "غير متوفر";
  });

  return sanitizePlainArabicText(replaced);
}

// ============================================================================
// 2. CONDITION TREE EVALUATOR WITH FULL ARABIC EXPLAINABILITY
// ============================================================================

export function resolveFieldDisplayValue(
  field: RuleFieldKey,
  value: unknown,
  catalogRef: RulesStudioCatalogRef
): string {
  if (value === null || value === undefined || value === "") return "غير محدد";
  if (Array.isArray(value)) {
    return value
      .map((item) => resolveFieldDisplayValue(field, item, catalogRef))
      .join("، ");
  }
  const str = String(value);
  if (field === "modelCode") {
    const m = catalogRef.models.find((item) => item.code === str);
    return m ? `${m.nameAr} (${m.code})` : str;
  }
  if (field === "finishCode") {
    const f = catalogRef.finishes.find((item) => item.code === str);
    return f ? f.nameAr : str;
  }
  if (field === "lockCode") {
    const l = catalogRef.locks.find((item) => item.code === str);
    return l ? l.nameAr : str;
  }
  if (field === "frameCode" || field === "architraveCode") {
    const ft = catalogRef.framesAndTrims.find((item) => item.code === str);
    return ft ? ft.nameAr : str;
  }
  if (field === "openingDirection") {
    return (
      OPENING_DIRECTION_LABELS[str as SandboxDoorConfig["openingDirection"]]?.shortAr ??
      str
    );
  }
  if (field === "stationCode") {
    return STATION_CODE_TO_NAME_AR[str as CatalogStation5Code] ?? str;
  }
  const def = RULE_FIELD_MAP[field];
  if (def?.unitAr) return `${str} ${def.unitAr}`;
  return str;
}

function readConfigFieldValue(
  field: RuleFieldKey,
  cfg: Partial<SandboxDoorConfig>,
  stations: StationConfiguration[]
): string | number | null {
  switch (field) {
    case "modelCode":
      return cfg.modelCode?.trim() ? cfg.modelCode : null;
    case "finishCode":
      return cfg.finishCode?.trim() ? cfg.finishCode : null;
    case "widthMm":
      return typeof cfg.widthMm === "number" && Number.isFinite(cfg.widthMm)
        ? cfg.widthMm
        : null;
    case "heightMm":
      return typeof cfg.heightMm === "number" && Number.isFinite(cfg.heightMm)
        ? cfg.heightMm
        : null;
    case "wallThicknessMm":
      return typeof cfg.wallThicknessMm === "number" &&
        Number.isFinite(cfg.wallThicknessMm)
        ? cfg.wallThicknessMm
        : null;
    case "openingDirection":
      return cfg.openingDirection?.trim() ? cfg.openingDirection : null;
    case "lockCode":
      return cfg.lockCode?.trim() ? cfg.lockCode : null;
    case "frameCode":
      return cfg.frameCode?.trim() ? cfg.frameCode : null;
    case "architraveCode":
      return cfg.architraveCode?.trim() ? cfg.architraveCode : null;
    case "doorCount":
      return typeof cfg.doorCount === "number" && Number.isFinite(cfg.doorCount)
        ? cfg.doorCount
        : null;
    case "stationCode":
      return stations[0]?.stationCode ?? "CLADDING";
    case "referenceMinutes":
      return stations.reduce((s, st) => s + st.expectedDurationMinutes, 0);
  }
}

export function describeConditionArabic(
  cond: RuleCondition,
  catalogRef: RulesStudioCatalogRef
): string {
  const fieldDef = RULE_FIELD_MAP[cond.field];
  const fieldLabel = fieldDef?.labelAr ?? cond.field;
  const opLabel = RULE_OPERATOR_META[cond.operator]?.labelAr ?? cond.operator;
  if (cond.operator === "between" && Array.isArray(cond.value) && cond.value.length === 2) {
    const unit = fieldDef?.unitAr ? ` ${fieldDef.unitAr}` : "";
    return `${fieldLabel} بين ${cond.value[0]} و ${cond.value[1]}${unit}`;
  }
  const targetLabel = resolveFieldDisplayValue(cond.field, cond.value, catalogRef);
  return `${fieldLabel} ${opLabel} ${targetLabel}`;
}

export function describeConditionGroupArabic(
  group: ConditionGroup,
  catalogRef: RulesStudioCatalogRef
): string {
  if (group.children.length === 0) return "بدون شروط محددة";
  const joiner = group.logicalOperator === "AND" ? " و " : " أو ";
  return group.children
    .map((child) =>
      child.kind === "condition"
        ? describeConditionArabic(child, catalogRef)
        : `(${describeConditionGroupArabic(child, catalogRef)})`
    )
    .join(joiner);
}

export function evaluateConditionLeaf(
  cond: RuleCondition,
  cfg: Partial<SandboxDoorConfig>,
  stations: StationConfiguration[],
  catalogRef: RulesStudioCatalogRef,
  missingFields: Set<RuleFieldKey>
): ConditionEvalTrace {
  const fieldDef = RULE_FIELD_MAP[cond.field];
  const labelAr = describeConditionArabic(cond, catalogRef);

  if (!fieldDef) {
    return {
      nodeId: cond.conditionId,
      kind: "condition",
      outcome: "INVALID",
      labelAr,
      explanationAr: `الحقل «${cond.field}» غير معرّف في قاموس حقول سنديان.`,
    };
  }

  if (!fieldDef.allowedOperators.includes(cond.operator)) {
    return {
      nodeId: cond.conditionId,
      kind: "condition",
      outcome: "INVALID",
      labelAr,
      explanationAr: `معامل المقارنة «${RULE_OPERATOR_META[cond.operator]?.labelAr ?? cond.operator}» غير متوافق مع نوع حقل «${fieldDef.labelAr}».`,
    };
  }

  const actual = readConfigFieldValue(cond.field, cfg, stations);
  if (actual === null) {
    missingFields.add(cond.field);
    return {
      nodeId: cond.conditionId,
      kind: "condition",
      outcome: "MISSING_DATA",
      labelAr,
      explanationAr: `تعذر تقييم الشرط لأن «${fieldDef.labelAr}» لم يُحدد بعد.`,
    };
  }

  const actualDisplay = resolveFieldDisplayValue(cond.field, actual, catalogRef);
  const targetDisplay = resolveFieldDisplayValue(cond.field, cond.value, catalogRef);

  if (fieldDef.dataType === "number") {
    const numActual = Number(actual);
    if (!Number.isFinite(numActual)) {
      return {
        nodeId: cond.conditionId,
        kind: "condition",
        outcome: "INVALID",
        labelAr,
        explanationAr: `قيمة «${fieldDef.labelAr}» غير رقمية ولا يمكن مقارنتها عددياً.`,
      };
    }

    if (cond.operator === "between") {
      if (!Array.isArray(cond.value) || cond.value.length !== 2) {
        return {
          nodeId: cond.conditionId,
          kind: "condition",
          outcome: "INVALID",
          labelAr,
          explanationAr: `شرط المدى يتطلب حدّين رقميين (الأدنى والأعلى).`,
        };
      }
      const low = Number(cond.value[0]);
      const high = Number(cond.value[1]);
      if (!Number.isFinite(low) || !Number.isFinite(high) || low > high) {
        return {
          nodeId: cond.conditionId,
          kind: "condition",
          outcome: "INVALID",
          labelAr,
          explanationAr: `حدود المدى غير صالحة (${low} إلى ${high}).`,
        };
      }
      const matched = numActual >= low && numActual <= high;
      return {
        nodeId: cond.conditionId,
        kind: "condition",
        outcome: matched ? "TRUE" : "FALSE",
        labelAr,
        explanationAr: matched
          ? `${fieldDef.labelAr} يساوي ${actualDisplay} وهو ضمن المدى المحدد (${low}–${high}).`
          : `${fieldDef.labelAr} يساوي ${actualDisplay} وهو خارج المدى المحدد (${low}–${high}).`,
      };
    }

    const numTarget = Number(cond.value);
    if (!Number.isFinite(numTarget)) {
      return {
        nodeId: cond.conditionId,
        kind: "condition",
        outcome: "INVALID",
        labelAr,
        explanationAr: `القيمة المستهدفة غير رقمية لحقل «${fieldDef.labelAr}».`,
      };
    }

    let matched = false;
    switch (cond.operator) {
      case "eq":
        matched = numActual === numTarget;
        break;
      case "neq":
        matched = numActual !== numTarget;
        break;
      case "gt":
        matched = numActual > numTarget;
        break;
      case "gte":
        matched = numActual >= numTarget;
        break;
      case "lt":
        matched = numActual < numTarget;
        break;
      case "lte":
        matched = numActual <= numTarget;
        break;
    }

    return {
      nodeId: cond.conditionId,
      kind: "condition",
      outcome: matched ? "TRUE" : "FALSE",
      labelAr,
      explanationAr: matched
        ? `تحقق الشرط: ${fieldDef.labelAr} (${actualDisplay}) ${RULE_OPERATOR_META[cond.operator].labelAr} ${targetDisplay}.`
        : `لم يتحقق الشرط: ${fieldDef.labelAr} (${actualDisplay}) ليس ${RULE_OPERATOR_META[cond.operator].labelAr} ${targetDisplay}.`,
    };
  }

  // Enum / categorical comparison
  const actualStr = String(actual);
  let matched = false;
  if (cond.operator === "eq") {
    matched = actualStr === String(cond.value);
  } else if (cond.operator === "neq") {
    matched = actualStr !== String(cond.value);
  } else if (cond.operator === "in" || cond.operator === "not_in") {
    const list = Array.isArray(cond.value)
      ? cond.value.map(String)
      : String(cond.value)
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
    const inList = list.includes(actualStr);
    matched = cond.operator === "in" ? inList : !inList;
  }

  return {
    nodeId: cond.conditionId,
    kind: "condition",
    outcome: matched ? "TRUE" : "FALSE",
    labelAr,
    explanationAr: matched
      ? `تحقق الشرط: ${fieldDef.labelAr} المحدد هو «${actualDisplay}» ويطابق (${RULE_OPERATOR_META[cond.operator].labelAr} ${targetDisplay}).`
      : `لم يتحقق الشرط: ${fieldDef.labelAr} المحدد هو «${actualDisplay}» ولا يطابق (${RULE_OPERATOR_META[cond.operator].labelAr} ${targetDisplay}).`,
  };
}

export function evaluateConditionGroup(
  group: ConditionGroup,
  cfg: Partial<SandboxDoorConfig>,
  stations: StationConfiguration[],
  catalogRef: RulesStudioCatalogRef,
  missingFields: Set<RuleFieldKey>
): ConditionEvalTrace {
  const labelAr = describeConditionGroupArabic(group, catalogRef);
  if (group.children.length === 0) {
    return {
      nodeId: group.groupId,
      kind: "group",
      logicalOperator: group.logicalOperator,
      outcome: "INVALID",
      labelAr,
      explanationAr: "مجموعة شروط فارغة لا يمكن تقييمها.",
      children: [],
    };
  }

  const childTraces = group.children.map((child) =>
    child.kind === "condition"
      ? evaluateConditionLeaf(child, cfg, stations, catalogRef, missingFields)
      : evaluateConditionGroup(child, cfg, stations, catalogRef, missingFields)
  );

  let outcome: ConditionEvalOutcome;
  if (childTraces.some((t) => t.outcome === "INVALID")) {
    outcome = "INVALID";
  } else if (group.logicalOperator === "AND") {
    if (childTraces.some((t) => t.outcome === "FALSE")) {
      outcome = "FALSE";
    } else if (childTraces.some((t) => t.outcome === "MISSING_DATA")) {
      outcome = "MISSING_DATA";
    } else {
      outcome = "TRUE";
    }
  } else {
    // OR group
    if (childTraces.some((t) => t.outcome === "TRUE")) {
      outcome = "TRUE";
    } else if (childTraces.some((t) => t.outcome === "MISSING_DATA")) {
      outcome = "MISSING_DATA";
    } else {
      outcome = "FALSE";
    }
  }

  const joinLabel = group.logicalOperator === "AND" ? "و (AND)" : "أو (OR)";
  const trueCount = childTraces.filter((c) => c.outcome === "TRUE").length;
  const explanationAr =
    outcome === "TRUE"
      ? `تحققت مجموعة الربط «${joinLabel}» (${trueCount} من ${childTraces.length} شروط متحققة).`
      : outcome === "MISSING_DATA"
        ? `تعذر استكمال تقييم مجموعة «${joinLabel}» بسبب نقص بيانات مدخلة.`
        : outcome === "INVALID"
          ? `توجد صيغة شرط غير صالحة داخل مجموعة «${joinLabel}».`
          : `لم تتحقق مجموعة الربط «${joinLabel}» (${trueCount} من ${childTraces.length} شروط متحققة).`;

  return {
    nodeId: group.groupId,
    kind: "group",
    logicalOperator: group.logicalOperator,
    outcome,
    labelAr,
    explanationAr,
    children: childTraces,
  };
}

function buildRuleExplanationArabic(
  rule: BusinessRule,
  trace: ConditionEvalTrace,
  cfg: Partial<SandboxDoorConfig>,
  catalogRef: RulesStudioCatalogRef,
  missingFields: RuleFieldKey[]
): string {
  if (trace.outcome === "MISSING_DATA") {
    const missingNames = missingFields
      .map((f) => RULE_FIELD_MAP[f]?.labelAr ?? f)
      .join("، ");
    return `تعذر تقييم القاعدة «${rule.nameAr}» لأن ${missingNames || "بعض الحقول المطلوبة"} لم تُحدد بعد.`;
  }

  if (trace.outcome === "INVALID") {
    return `تعذر تقييم القاعدة «${rule.nameAr}» بسبب خطأ في تعريف شروطها (${trace.explanationAr}).`;
  }

  // Build crisp domain-specific explanation using actual evaluated inputs
  const leafSummaries: string[] = [];
  const collectLeaves = (node: ConditionEvalTrace) => {
    if (node.kind === "condition") {
      leafSummaries.push(node.explanationAr);
    } else if (node.children) {
      node.children.forEach(collectLeaves);
    }
  };
  collectLeaves(trace);

  if (trace.outcome === "TRUE") {
    const reasonDetail = leafSummaries.slice(0, 3).join(" ");
    return `تم تشغيل القاعدة (${rule.ruleCode}) لأن: ${reasonDetail}`;
  }

  // NOT TRIGGERED — explain clearly why (e.g. width 900mm is within 600..1200mm)
  if (rule.ruleType === "NUMERIC_RANGE") {
    if (rule.actionDefinition.affectedFields.includes("widthMm") && cfg.widthMm != null) {
      return `لم تنطبق القاعدة: عرض الباب ${cfg.widthMm} مم، وهو ضمن النطاق المقبول لهذه القاعدة.`;
    }
    if (rule.actionDefinition.affectedFields.includes("heightMm") && cfg.heightMm != null) {
      return `لم تنطبق القاعدة: ارتفاع الباب ${cfg.heightMm} مم، وهو ضمن النطاق المقبول لهذه القاعدة.`;
    }
    if (
      rule.actionDefinition.affectedFields.includes("wallThicknessMm") &&
      cfg.wallThicknessMm != null
    ) {
      return `لم تنطبق القاعدة: سماكة الجدار ${cfg.wallThicknessMm} مم، وهي ضمن النطاق المقبول لهذه القاعدة.`;
    }
  }

  return `لم تنطبق القاعدة (${rule.ruleCode}): ${leafSummaries.slice(0, 2).join(" ")}`;
}

// ============================================================================
// 3. STATION SEQUENCE & DEPENDENCY VALIDATOR (5 CANONICAL STATIONS + LOCKED QC)
// ============================================================================

export function validateStationSequence(
  stations: StationConfiguration[]
): {
  isValid: boolean;
  isCanonicalOrder: boolean;
  issues: Array<{
    stationCode: CatalogStation5Code | "ROUTING";
    severity: "BLOCKING" | "WARNING";
    messageAr: string;
  }>;
  violatingStations: CatalogStation5Code[];
  totalMinutes: number;
} {
  const issues: Array<{
    stationCode: CatalogStation5Code | "ROUTING";
    severity: "BLOCKING" | "WARNING";
    messageAr: string;
  }> = [];
  const violating = new Set<CatalogStation5Code>();

  const sorted = [...stations].sort((a, b) => a.sequence - b.sequence);
  const seen = new Set<CatalogStation5Code>();

  for (const st of sorted) {
    if (!VALID_STATION_CODES.has(st.stationCode)) {
      issues.push({
        stationCode: "ROUTING",
        severity: "BLOCKING",
        messageAr: `محطة غير معروفة في المسار (${String(st.stationCode)}).`,
      });
      continue;
    }
    if (seen.has(st.stationCode)) {
      violating.add(st.stationCode);
      issues.push({
        stationCode: st.stationCode,
        severity: "BLOCKING",
        messageAr: `تكرار غير مسموح به لمحطة «${st.stationNameAr}» داخل مسار التصنيع.`,
      });
    }
    seen.add(st.stationCode);

    if (!Number.isFinite(st.expectedDurationMinutes) || st.expectedDurationMinutes <= 0) {
      violating.add(st.stationCode);
      issues.push({
        stationCode: st.stationCode,
        severity: "BLOCKING",
        messageAr: `المدة المرجعية لمحطة «${st.stationNameAr}» يجب أن تكون أكبر من صفر (بالدقائق).`,
      });
    } else if (st.expectedDurationMinutes > 240) {
      issues.push({
        stationCode: st.stationCode,
        severity: "WARNING",
        messageAr: `المدة المرجعية لمحطة «${st.stationNameAr}» (${st.expectedDurationMinutes} دقيقة) مرتفعة فوق الحد الإداري الموصى به (240 دقيقة).`,
      });
    }

    if (
      st.staleThresholdOverrideHours !== null &&
      (!Number.isFinite(st.staleThresholdOverrideHours) ||
        st.staleThresholdOverrideHours <= 0 ||
        st.staleThresholdOverrideHours > 72)
    ) {
      violating.add(st.stationCode);
      issues.push({
        stationCode: st.stationCode,
        severity: "BLOCKING",
        messageAr: `حد الركود الاستثنائي لمحطة «${st.stationNameAr}» يجب أن يكون بين 1 و 72 ساعة.`,
      });
    }
  }

  for (const canonical of CANONICAL_RULES_STATIONS) {
    const found = sorted.find((s) => s.stationCode === canonical.stationCode);
    if (!found) {
      violating.add(canonical.stationCode);
      issues.push({
        stationCode: canonical.stationCode,
        severity: "BLOCKING",
        messageAr: `المحطة الإلزامية «${canonical.stationNameAr}» مفقودة من ترتيب المحطات.`,
      });
    } else if (found.activeStatus !== "ACTIVE") {
      violating.add(canonical.stationCode);
      issues.push({
        stationCode: canonical.stationCode,
        severity: "BLOCKING",
        messageAr: `لا يجوز تعطيل المحطة الإلزامية «${canonical.stationNameAr}» من مسار الإنتاج القياسي.`,
      });
    }
  }

  const posMap = new Map<CatalogStation5Code, number>();
  sorted.forEach((st, idx) => {
    if (!posMap.has(st.stationCode)) posMap.set(st.stationCode, idx + 1);
  });

  for (const canonical of CANONICAL_RULES_STATIONS) {
    const posA = posMap.get(canonical.stationCode);
    if (posA == null) continue;
    for (const dep of canonical.mustPrecede) {
      const posB = posMap.get(dep);
      if (posB == null) continue;
      if (posA > posB) {
        violating.add(canonical.stationCode);
        violating.add(dep);
        issues.push({
          stationCode: dep,
          severity: "BLOCKING",
          messageAr: `مخالفة تبعية تصنيعية: يجب أن تسبق محطة «${canonical.stationNameAr}» محطة «${STATION_CODE_TO_NAME_AR[dep]}».`,
        });
      }
    }
  }

  const packPos = posMap.get("PACKAGING");
  if (packPos != null && packPos !== sorted.length) {
    violating.add("PACKAGING");
    issues.push({
      stationCode: "PACKAGING",
      severity: "BLOCKING",
      messageAr:
        "محطة «التغليف» يجب أن تكون المحطة الخامسة الأخيرة مباشرة قبل بوابة فحص الجودة النهائي المستقلة.",
    });
  }

  const isCanonicalOrder =
    sorted.length === 5 &&
    CANONICAL_RULES_STATIONS.every(
      (c, idx) => sorted[idx]?.stationCode === c.stationCode && sorted[idx]?.activeStatus === "ACTIVE"
    );

  // Enforce strict canonical sequence on factory stations (Section 35: standard route required unless compliant with all dependencies)
  if (!isCanonicalOrder && issues.filter((i) => i.severity === "BLOCKING").length === 0) {
    // e.g. FRAMES swapped before AUTO_LINE — still flag as non-standard blocking policy unless canonical
    const framesPos = posMap.get("FRAMES");
    const autoPos = posMap.get("AUTO_LINE");
    if (framesPos != null && autoPos != null && framesPos < autoPos) {
      violating.add("FRAMES");
      violating.add("AUTO_LINE");
      issues.push({
        stationCode: "FRAMES",
        severity: "BLOCKING",
        messageAr:
          "ترتيب غير معتمد في سياسة مصنع سنديان: يجب إكمال «الخط الآلي» قبل «الحلوق والبراويز» للحفاظ على التسلسل الخماسي المرجعي.",
      });
    }
  }

  const totalMinutes = sorted.reduce(
    (sum, s) => sum + (Number.isFinite(s.expectedDurationMinutes) ? s.expectedDurationMinutes : 0),
    0
  );

  return {
    isValid: issues.filter((i) => i.severity === "BLOCKING").length === 0,
    isCanonicalOrder,
    issues,
    violatingStations: Array.from(violating),
    totalMinutes,
  };
}

export function validateRoutingCodeSequence(
  seq: CatalogStation5Code[]
): { valid: boolean; errorsAr: string[] } {
  const errors: string[] = [];
  if (seq.length !== 5) {
    errors.push(
      `المسار يجب أن يتضمن المحطات التصنيعية الخمس بالضبط (المعرّف حالياً: ${seq.length} محطات).`
    );
  }
  const seen = new Set<CatalogStation5Code>();
  for (const code of seq) {
    if (!VALID_STATION_CODES.has(code)) {
      errors.push(`رمز محطة غير معروف (${String(code)}).`);
      continue;
    }
    if (seen.has(code)) {
      errors.push(`تكرار محطة «${STATION_CODE_TO_NAME_AR[code]}» داخل قاعدة المسار.`);
    }
    seen.add(code);
  }
  for (const c of CANONICAL_RULES_STATIONS) {
    if (!seen.has(c.stationCode)) {
      errors.push(`تجاوز غير مسموح للمحطة الإلزامية «${c.stationNameAr}».`);
    }
  }
  const pos = new Map<CatalogStation5Code, number>();
  seq.forEach((c, i) => {
    if (!pos.has(c)) pos.set(c, i + 1);
  });
  for (const c of CANONICAL_RULES_STATIONS) {
    const pA = pos.get(c.stationCode);
    if (pA == null) continue;
    for (const dep of c.mustPrecede) {
      const pB = pos.get(dep);
      if (pB != null && pA > pB) {
        errors.push(
          `مخالفة تبعية مسار: لا يجوز تنفيذ «${STATION_CODE_TO_NAME_AR[dep]}» قبل «${c.stationNameAr}».`
        );
      }
    }
  }
  if (pos.get("PACKAGING") != null && pos.get("PACKAGING") !== seq.length) {
    errors.push("محطة «التغليف» يجب أن تكون آخر محطة تصنيعية قبل بوابة فحص الجودة.");
  }
  return { valid: errors.length === 0, errorsAr: errors };
}

export function reorderStationConfigurations(
  stations: StationConfiguration[],
  fromIndex: number,
  toIndex: number,
  actorName: string,
  nowIso: string
): StationConfiguration[] {
  const sorted = [...stations].sort((a, b) => a.sequence - b.sequence);
  if (
    fromIndex < 0 ||
    fromIndex >= sorted.length ||
    toIndex < 0 ||
    toIndex >= sorted.length ||
    fromIndex === toIndex
  ) {
    return sorted;
  }
  const [moved] = sorted.splice(fromIndex, 1);
  if (!moved) return sorted;
  sorted.splice(toIndex, 0, moved);
  return sorted.map((st, idx) => ({
    ...st,
    sequence: idx + 1,
    lastModifiedBy: actorName,
    lastModifiedAt: nowIso,
  }));
}

// ============================================================================
// 4. MASTER RULE EVALUATION ENGINE (DETERMINISTIC, ISOLATED, EXPLAINABLE)
// ============================================================================

export function evaluateRulesForConfig(
  snapshot: RulesStudioSnapshotPayload,
  rawConfig: Partial<SandboxDoorConfig>,
  catalogRef: RulesStudioCatalogRef
): RuleEvaluationReport {
  // Work strictly on an isolated copy — never mutate inputs or snapshot
  const cfg: Partial<SandboxDoorConfig> = { ...rawConfig };
  const inputValidationErrors: string[] = [];
  const runtimeConflicts: string[] = [];

  if (cfg.doorCount !== undefined && (!Number.isFinite(cfg.doorCount) || cfg.doorCount < 1)) {
    inputValidationErrors.push("عدد الأبواب يجب أن يكون عدداً صحيحاً موجباً (1 على الأقل).");
  }
  if (cfg.widthMm !== undefined && !Number.isFinite(cfg.widthMm)) {
    inputValidationErrors.push("قيمة عرض الفتحة غير صالحة.");
  }
  if (cfg.heightMm !== undefined && !Number.isFinite(cfg.heightMm)) {
    inputValidationErrors.push("قيمة ارتفاع الفتحة غير صالحة.");
  }
  if (cfg.wallThicknessMm !== undefined && !Number.isFinite(cfg.wallThicknessMm)) {
    inputValidationErrors.push("قيمة سماكة الجدار غير صالحة.");
  }

  const orderedRules = [...snapshot.rules].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.ruleCode.localeCompare(b.ruleCode);
  });

  const blockers: EvaluatedRuleResult[] = [];
  const warnings: EvaluatedRuleResult[] = [];
  const infos: EvaluatedRuleResult[] = [];
  const triggeredRules: EvaluatedRuleResult[] = [];
  const notTriggeredRules: EvaluatedRuleResult[] = [];
  const cannotEvaluateRules: EvaluatedRuleResult[] = [];
  const disabledRules: EvaluatedRuleResult[] = [];

  const triggeredRawRules: BusinessRule[] = [];

  const sourceValuesSummaryAr = [
    `الموديل: ${resolveFieldDisplayValue("modelCode", cfg.modelCode, catalogRef)}`,
    `اللون: ${resolveFieldDisplayValue("finishCode", cfg.finishCode, catalogRef)}`,
    `المقاس: ${cfg.widthMm ?? "—"}×${cfg.heightMm ?? "—"} مم`,
    `السماكة: ${cfg.wallThicknessMm ?? "—"} مم`,
    `القفل: ${resolveFieldDisplayValue("lockCode", cfg.lockCode, catalogRef)}`,
    `الكمية: ${cfg.doorCount ?? 1} باب`,
  ].join(" · ");

  for (const rule of orderedRules) {
    if (!rule.enabled) {
      disabledRules.push({
        ruleId: rule.ruleId,
        ruleCode: rule.ruleCode,
        ruleNameAr: rule.nameAr,
        ruleType: rule.ruleType,
        severity: rule.severity,
        priority: rule.priority,
        version: rule.version,
        enabled: false,
        status: "DISABLED",
        explanationAr: `القاعدة (${rule.ruleCode}) معطلة حالياً ولم تُنفذ.`,
        renderedUserMessageAr: interpolateRuleMessage(rule.userMessageAr, cfg, catalogRef),
        actionSummaryAr:
          RULE_ACTION_LABELS_AR[rule.actionDefinition.actionType] ??
          rule.actionDefinition.actionType,
        sourceValuesSummaryAr,
        conditionTrace: {
          nodeId: rule.conditionTree.groupId,
          kind: "group",
          outcome: "FALSE",
          labelAr: describeConditionGroupArabic(rule.conditionTree, catalogRef),
          explanationAr: "القاعدة معطلة.",
        },
        affectedFields: rule.actionDefinition.affectedFields,
        missingFields: [],
      });
      continue;
    }

    const missingSet = new Set<RuleFieldKey>();
    const trace = evaluateConditionGroup(
      rule.conditionTree,
      cfg,
      snapshot.stationConfigurations,
      catalogRef,
      missingSet
    );
    const missingFields = Array.from(missingSet);
    const renderedMsg = interpolateRuleMessage(rule.userMessageAr, cfg, catalogRef);
    const explanationAr = buildRuleExplanationArabic(
      rule,
      trace,
      cfg,
      catalogRef,
      missingFields
    );

    const status: EvaluatedRuleResult["status"] =
      trace.outcome === "TRUE"
        ? "TRIGGERED"
        : trace.outcome === "FALSE"
          ? "NOT_TRIGGERED"
          : "CANNOT_EVALUATE";

    const evalResult: EvaluatedRuleResult = {
      ruleId: rule.ruleId,
      ruleCode: rule.ruleCode,
      ruleNameAr: rule.nameAr,
      ruleType: rule.ruleType,
      severity: rule.severity,
      priority: rule.priority,
      version: rule.version,
      enabled: true,
      status,
      explanationAr,
      renderedUserMessageAr: renderedMsg,
      actionSummaryAr:
        RULE_ACTION_LABELS_AR[rule.actionDefinition.actionType] ??
        rule.actionDefinition.actionType,
      sourceValuesSummaryAr,
      conditionTrace: trace,
      affectedFields: rule.actionDefinition.affectedFields,
      missingFields,
    };

    if (status === "TRIGGERED") {
      triggeredRules.push(evalResult);
      triggeredRawRules.push(rule);
      if (rule.severity === "BLOCKER") blockers.push(evalResult);
      else if (rule.severity === "WARNING") warnings.push(evalResult);
      else infos.push(evalResult);
    } else if (status === "NOT_TRIGGERED") {
      notTriggeredRules.push(evalResult);
    } else {
      cannotEvaluateRules.push(evalResult);
    }
  }

  // ---- BOM CALCULATION (Safe Formula Parser — Zero eval/new Function!) ----
  const materialById = new Map(catalogRef.materials.map((m) => [m.id, m]));
  const bomRulesMatched = triggeredRawRules.filter(
    (r) =>
      r.ruleType === "MATERIAL_BOM" &&
      (r.actionDefinition.actionType === "ADD_BOM_MATERIAL" ||
        r.actionDefinition.actionType === "REPLACE_BOM_MATERIAL")
  );

  // Handle REPLACE_BOM_MATERIAL cleanly (replaces target materialId without duplicating!)
  const replacedMaterialIds = new Set<string>();
  for (const rule of bomRulesMatched) {
    if (
      rule.actionDefinition.actionType === "REPLACE_BOM_MATERIAL" &&
      rule.actionDefinition.parameters.replaceMaterialId
    ) {
      replacedMaterialIds.add(rule.actionDefinition.parameters.replaceMaterialId);
    }
  }

  const effectiveBomRules = bomRulesMatched.filter((rule) => {
    if (
      rule.actionDefinition.actionType === "ADD_BOM_MATERIAL" &&
      rule.actionDefinition.parameters.materialId &&
      replacedMaterialIds.has(rule.actionDefinition.parameters.materialId)
    ) {
      return false;
    }
    return true;
  });

  // Detect exclusivity group conflicts
  const bomGroupMap = new Map<string, BusinessRule[]>();
  for (const r of effectiveBomRules) {
    const grp = r.actionDefinition.parameters.exclusivityGroup;
    if (grp) {
      const list = bomGroupMap.get(grp) ?? [];
      list.push(r);
      bomGroupMap.set(grp, list);
    }
  }
  const bomConflictedRuleIds = new Set<string>();
  const bomErrors: string[] = [];
  for (const [grp, list] of bomGroupMap.entries()) {
    if (list.length > 1) {
      const codes = list.map((r) => r.ruleCode).join(" ، ");
      const msg = `تعارض قواعد مواد بديلة ضمن المجموعة «${grp}»: انطبقت القواعد (${codes}) معاً ولا تُجمع صامتاً.`;
      bomErrors.push(msg);
      runtimeConflicts.push(msg);
      list.forEach((r) => bomConflictedRuleIds.add(r.ruleId));
    }
  }

  // Also detect duplicate ADD_BOM_MATERIAL rules targeting the exact same materialId without exclusivity separation
  const bomMaterialRules = new Map<string, BusinessRule[]>();
  for (const r of effectiveBomRules) {
    const matId = r.actionDefinition.parameters.materialId;
    if (!matId) continue;
    const list = bomMaterialRules.get(matId) ?? [];
    list.push(r);
    bomMaterialRules.set(matId, list);
  }
  for (const [matId, list] of bomMaterialRules.entries()) {
    if (list.length > 1) {
      const codes = list.map((r) => r.ruleCode).join(" ، ");
      const msg = `تداخل قواعد BOM على المادة (${matId}): انطبقت القواعد (${codes}) معاً — يرجى المراجعة لمنع تكرار الاحتياج.`;
      bomErrors.push(msg);
      runtimeConflicts.push(msg);
      list.forEach((r) => bomConflictedRuleIds.add(r.ruleId));
    }
  }

  const safeDoorCount =
    typeof cfg.doorCount === "number" && Number.isFinite(cfg.doorCount) && cfg.doorCount > 0
      ? Math.trunc(cfg.doorCount)
      : 1;
  const safeWidth = typeof cfg.widthMm === "number" && Number.isFinite(cfg.widthMm) ? cfg.widthMm : 900;
  const safeHeight =
    typeof cfg.heightMm === "number" && Number.isFinite(cfg.heightMm) ? cfg.heightMm : 2100;
  const safeWall =
    typeof cfg.wallThicknessMm === "number" && Number.isFinite(cfg.wallThicknessMm)
      ? cfg.wallThicknessMm
      : 150;

  const bomItems: EvaluatedBomItem[] = [];
  for (const rule of effectiveBomRules) {
    const matId = rule.actionDefinition.parameters.materialId ?? "";
    const mat = materialById.get(matId);
    const formula = rule.actionDefinition.parameters.formula ?? "0";
    const wasteRate = Math.max(0, Number(rule.actionDefinition.parameters.wasteRate ?? 0));
    const isConflict = bomConflictedRuleIds.has(rule.ruleId);

    if (!mat) {
      const err = `القاعدة (${rule.ruleCode}) تشير إلى مادة غير موجودة في الكتالوج (${matId || "فارغ"}).`;
      bomErrors.push(err);
      bomItems.push({
        ruleId: rule.ruleId,
        ruleCode: rule.ruleCode,
        ruleNameAr: rule.nameAr,
        materialId: matId,
        materialCode: matId || "UNKNOWN",
        materialNameAr: "مادة غير معرّفة",
        unit: "—",
        formula,
        baseQty: 0,
        wasteRate,
        wasteQty: 0,
        totalQty: 0,
        formulaIncludedWaste: Boolean(rule.actionDefinition.parameters.formulaIncludesWaste),
        errorAr: err,
        isConflict,
      });
      continue;
    }

    const evalRes = evaluateBomFormula(formula, {
      door_count: safeDoorCount,
      width_mm: safeWidth,
      height_mm: safeHeight,
      wall_thickness_mm: safeWall,
      waste_rate: wasteRate,
      leaf_area_sqm: (safeWidth * safeHeight) / 1_000_000,
    });

    if (!evalRes.valid || evalRes.value === null) {
      const err = `خطأ معادلة BOM في (${rule.ruleCode}): ${evalRes.errorAr ?? "صيغة غير صالحة"}`;
      bomErrors.push(err);
      bomItems.push({
        ruleId: rule.ruleId,
        ruleCode: rule.ruleCode,
        ruleNameAr: rule.nameAr,
        materialId: mat.id,
        materialCode: mat.code,
        materialNameAr: mat.nameAr,
        unit: mat.unit,
        formula,
        baseQty: 0,
        wasteRate,
        wasteQty: 0,
        totalQty: 0,
        formulaIncludedWaste: Boolean(
          rule.actionDefinition.parameters.formulaIncludesWaste || evalRes.usesWasteRate
        ),
        errorAr: evalRes.errorAr ?? err,
        isConflict,
      });
      continue;
    }

    // Strict Anti-Double-Waste Guarantee
    const formulaAlreadyAppliedWaste = Boolean(
      rule.actionDefinition.parameters.formulaIncludesWaste || evalRes.usesWasteRate
    );
    const rawBase = evalRes.value;
    const rawWaste = formulaAlreadyAppliedWaste ? 0 : rawBase * wasteRate;
    const rawTotal = rawBase + rawWaste;

    const unitKind =
      rule.actionDefinition.parameters.roundingPolicy === "CEIL_INTEGER"
        ? "PIECE"
        : mat.unitKind;
    const baseQty = roundBomQuantitySafe(rawBase, unitKind, mat.decimalPrecision);
    const wasteQty = formulaAlreadyAppliedWaste
      ? 0
      : roundBomQuantitySafe(rawWaste, unitKind, mat.decimalPrecision);
    const totalQty = formulaAlreadyAppliedWaste
      ? roundBomQuantitySafe(rawTotal, unitKind, mat.decimalPrecision)
      : roundBomQuantitySafe(baseQty + wasteQty, unitKind, mat.decimalPrecision);

    bomItems.push({
      ruleId: rule.ruleId,
      ruleCode: rule.ruleCode,
      ruleNameAr: rule.nameAr,
      materialId: mat.id,
      materialCode: mat.code,
      materialNameAr: mat.nameAr,
      unit: mat.unit,
      formula,
      baseQty,
      wasteRate,
      wasteQty,
      totalQty,
      formulaIncludedWaste: formulaAlreadyAppliedWaste,
      errorAr: null,
      isConflict,
    });
  }

  // ---- PRICING CALCULATION (Integer Halalas, Conflict Detection, Single 15% VAT) ----
  const model = catalogRef.models.find((m) => m.code === cfg.modelCode);
  const finish = catalogRef.finishes.find((f) => f.code === cfg.finishCode);
  const lock = catalogRef.locks.find((l) => l.code === cfg.lockCode);
  const frame = catalogRef.framesAndTrims.find(
    (ft) => ft.code === cfg.frameCode && ft.itemKind === "FRAME"
  );
  const architrave = catalogRef.framesAndTrims.find(
    (ft) => ft.code === cfg.architraveCode && ft.itemKind === "ARCHITRAVE"
  );

  const modelBaseHalala = model?.basePriceHalala ?? 0;

  const pricingRulesMatched = triggeredRawRules.filter(
    (r) =>
      r.ruleType === "PRICING" &&
      (r.actionDefinition.actionType === "ADD_FIXED_PRICE_HALALA" ||
        r.actionDefinition.actionType === "APPLY_PRICE_DELTA_HALALA" ||
        r.actionDefinition.actionType === "APPLY_PRICE_PERCENT")
  );

  // Group matched pricing rules by pricingSlot to detect duplicate/conflicting adjustments!
  const slotMap = new Map<string, BusinessRule[]>();
  for (const r of pricingRulesMatched) {
    const slot = (r.actionDefinition.parameters.pricingSlot ?? "CUSTOM_SURCHARGE").trim();
    const list = slotMap.get(slot) ?? [];
    list.push(r);
    slotMap.set(slot, list);
  }

  const pricingConflicts: string[] = [];
  const ruleAdjustments: EvaluatedPricingAdjustment[] = [];
  let ruleAdjustmentsTotalHalala = 0;

  for (const [slot, list] of slotMap.entries()) {
    const hasSlotConflict = list.length > 1;
    if (hasSlotConflict) {
      const codes = list.map((r) => r.ruleCode).join(" ، ");
      const msg = `تعارض تسعير على البند (${slot}): تطابقت القواعد (${codes}) على الإضافة نفسها — لم تُطبق زيادة مزدوجة صامتاً.`;
      pricingConflicts.push(msg);
      runtimeConflicts.push(msg);
    }

    for (let idx = 0; idx < list.length; idx++) {
      const r = list[idx]!;
      const params = r.actionDefinition.parameters;
      let deltaHalala = 0;
      if (r.actionDefinition.actionType === "APPLY_PRICE_PERCENT") {
        const rate = Number(params.percentRate ?? 0);
        deltaHalala = Math.round(modelBaseHalala * rate);
      } else {
        deltaHalala = Math.round(Number(params.amountHalala ?? 0));
      }
      // Do NOT double-apply conflicted duplicate rules silently: only the first rule contributes while conflict blocks publish!
      const isDuplicateSkipped = hasSlotConflict && idx > 0;
      if (!isDuplicateSkipped) {
        ruleAdjustmentsTotalHalala += deltaHalala;
      }
      ruleAdjustments.push({
        ruleId: r.ruleId,
        ruleCode: r.ruleCode,
        labelAr: params.pricingLabelAr?.trim() || r.nameAr,
        pricingSlot: slot,
        deltaHalala,
        isConflict: hasSlotConflict,
        conflictNoteAr: hasSlotConflict
          ? isDuplicateSkipped
            ? "لم تُطبق الإضافة المكررة صامتاً بسبب تعارض بند التسعير."
            : "تعارض مع قاعدة سعرية أخرى على نفس البند."
          : null,
      });
    }
  }

  // Prevent double-counting catalog option deltas when a Pricing Rule already governs FINISH_DELTA / LOCK_DELTA / FRAME_DELTA
  const finishHandledByRule = slotMap.has("FINISH_DELTA");
  const lockHandledByRule = slotMap.has("LOCK_DELTA");
  const frameHandledByRule = slotMap.has("FRAME_DELTA");

  // Only include catalog option delta if NOT already represented by an active Pricing Rule on that slot
  const catalogOptionDeltasHalala =
    (finishHandledByRule ? 0 : finish?.priceDeltaHalala ?? 0) +
    (lockHandledByRule ? 0 : lock?.priceDeltaHalala ?? 0) +
    (frameHandledByRule ? 0 : (frame?.priceDeltaHalala ?? 0) + (architrave?.priceDeltaHalala ?? 0));

  const unitSubtotalBeforeVatHalala =
    modelBaseHalala + catalogOptionDeltasHalala + ruleAdjustmentsTotalHalala;
  const subtotalBeforeVatHalala = unitSubtotalBeforeVatHalala * safeDoorCount;
  const vatRate = catalogRef.vatRate ?? 0.15;
  const vatHalala = Math.round(subtotalBeforeVatHalala * vatRate);
  const grandTotalHalala = subtotalBeforeVatHalala + vatHalala;
  const hasNegativePriceError = unitSubtotalBeforeVatHalala < 0 || grandTotalHalala < 0;
  if (hasNegativePriceError) {
    const msg = "خطأ تسعير: لا يُسمح بأن يصبح السعر النهائي سالباً.";
    pricingConflicts.push(msg);
    runtimeConflicts.push(msg);
  }

  const pricing: EvaluatedPricingSummary = {
    modelBaseHalala,
    catalogOptionDeltasHalala,
    ruleAdjustments,
    ruleAdjustmentsTotalHalala,
    unitSubtotalBeforeVatHalala,
    doorCount: safeDoorCount,
    subtotalBeforeVatHalala,
    vatRate,
    vatHalala,
    grandTotalHalala,
    hasNegativePriceError,
    pricingConflicts,
  };

  // ---- ROUTING RESOLUTION (Strict 5 Stations + Locked Independent QC Gate) ----
  const routingRulesMatched = triggeredRawRules.filter((r) => r.ruleType === "ROUTING");
  const sequenceRules = routingRulesMatched.filter(
    (r) =>
      r.actionDefinition.actionType === "SELECT_ROUTING_SEQUENCE" &&
      Array.isArray(r.actionDefinition.parameters.routingSequence) &&
      r.actionDefinition.parameters.routingSequence.length > 0
  );
  const bonusRules = routingRulesMatched.filter(
    (r) => r.actionDefinition.actionType === "APPLY_STATION_DURATION_BONUS"
  );
  const requiredStationRules = routingRulesMatched.filter(
    (r) => r.actionDefinition.actionType === "REQUIRE_STATION"
  );

  const routingConflicts: string[] = [];
  const defaultSeq = [...snapshot.stationConfigurations]
    .sort((a, b) => a.sequence - b.sequence)
    .map((s) => s.stationCode);

  let chosenSequence: CatalogStation5Code[] = defaultSeq;

  if (sequenceRules.length === 1) {
    chosenSequence = sequenceRules[0]!.actionDefinition.parameters.routingSequence!;
  } else if (sequenceRules.length > 1) {
    const serialized = new Set(
      sequenceRules.map((r) =>
        (r.actionDefinition.parameters.routingSequence ?? []).join(">")
      )
    );
    chosenSequence = sequenceRules[0]!.actionDefinition.parameters.routingSequence!;
    if (serialized.size > 1) {
      const codes = sequenceRules.map((r) => r.ruleCode).join(" ، ");
      const msg = `تعارض مسارات تصنيع: انطبقت قواعد مسار متناقضة (${codes}) على نفس المواصفات.`;
      routingConflicts.push(msg);
      runtimeConflicts.push(msg);
    }
  }

  const seqValidation = validateRoutingCodeSequence(chosenSequence);
  if (!seqValidation.valid) {
    for (const err of seqValidation.errorsAr) {
      routingConflicts.push(err);
      runtimeConflicts.push(err);
    }
  }

  for (const reqRule of requiredStationRules) {
    const reqCode = reqRule.actionDefinition.parameters.requiredStationCode;
    if (reqCode && !chosenSequence.includes(reqCode)) {
      const msg = `القاعدة (${reqRule.ruleCode}) تشترط المرور بمحطة «${STATION_CODE_TO_NAME_AR[reqCode]}» غير المدرجة في المسار المختار.`;
      routingConflicts.push(msg);
      runtimeConflicts.push(msg);
    }
  }

  const stationByCode = new Map(
    snapshot.stationConfigurations.map((s) => [s.stationCode, s])
  );
  const bonusByStation = new Map<CatalogStation5Code, number>();
  for (const br of bonusRules) {
    const target = br.actionDefinition.parameters.targetStationCode;
    const bonus = Number(br.actionDefinition.parameters.durationBonusMinutes ?? 0);
    if (target && Number.isFinite(bonus) && bonus > 0) {
      bonusByStation.set(target, (bonusByStation.get(target) ?? 0) + bonus);
    }
  }

  const routingStations = chosenSequence.map((code, idx) => {
    const cfgSt = stationByCode.get(code);
    const baseMin = cfgSt?.expectedDurationMinutes ?? 15;
    const bonusMinutes = bonusByStation.get(code) ?? 0;
    return {
      stationCode: code,
      stationNameAr: cfgSt?.stationNameAr ?? STATION_CODE_TO_NAME_AR[code] ?? code,
      sequence: idx + 1,
      expectedDurationMinutes: baseMin,
      bonusMinutes,
      totalMinutes: baseMin + bonusMinutes,
    };
  });

  const routing: EvaluatedRoutingSummary = {
    matchedRuleCodes: routingRulesMatched.map((r) => r.ruleCode),
    sequence: chosenSequence,
    stations: routingStations,
    independentQcGate: {
      code: "QUALITY_CHECK",
      labelAr: "فحص الجودة النهائي (بوابة تحقق مستقلة بعد التغليف)",
      mandatory: true,
    },
    totalReferenceMinutes: routingStations.reduce((s, st) => s + st.totalMinutes, 0),
    isValid: routingConflicts.length === 0,
    conflicts: routingConflicts,
  };

  // ---- STRICT SEVERITY RESOLUTION (Warning/Info NEVER overrides Blocker!) ----
  const hasBlocking =
    blockers.length > 0 ||
    inputValidationErrors.length > 0 ||
    bomErrors.length > 0 ||
    pricingConflicts.length > 0 ||
    routingConflicts.length > 0;

  const overallStatus: ExpectedOverallTestResult = hasBlocking
    ? "BLOCKED"
    : warnings.length > 0
      ? "WARNING"
      : "VALID";

  return {
    evaluatedVersionCode: snapshot.versionCode,
    overallStatus,
    isValidConfiguration: !hasBlocking,
    blockers,
    warnings,
    infos,
    triggeredRules,
    notTriggeredRules,
    cannotEvaluateRules,
    disabledRules,
    bomItems,
    bomErrors,
    pricing,
    routing,
    runtimeConflicts,
    inputValidationErrors,
  };
}

// ============================================================================
// 5. STATIC CONFLICT DETECTION & CATALOG CONSISTENCY VALIDATOR
// ============================================================================

function flattenConditions(group: ConditionGroup): RuleCondition[] {
  const out: RuleCondition[] = [];
  for (const child of group.children) {
    if (child.kind === "condition") out.push(child);
    else out.push(...flattenConditions(child));
  }
  return out;
}

function normalizeConditionSignature(group: ConditionGroup): string {
  const parts = group.children
    .map((child) => {
      if (child.kind === "condition") {
        const val = Array.isArray(child.value)
          ? [...child.value].map(String).sort().join(",")
          : String(child.value);
        return `${child.field}:${child.operator}:${val}`;
      }
      return `(${normalizeConditionSignature(child)})`;
    })
    .sort();
  return `${group.logicalOperator}[${parts.join("|")}]`;
}

export function validateSingleRuleDefinition(
  rule: BusinessRule,
  allRules: BusinessRule[],
  catalogRef: RulesStudioCatalogRef
): RuleConflictIssue[] {
  const issues: RuleConflictIssue[] = [];
  const code = rule.ruleCode.trim().toUpperCase();

  if (!code) {
    issues.push({
      issueId: `INVALID-CODE-${rule.ruleId}`,
      category: "INVALID_DEFINITION",
      severity: "BLOCKING",
      relatedRuleCodes: [rule.ruleCode],
      relatedEntityCode: rule.ruleCode || rule.ruleId,
      titleAr: "رمز القاعدة فارغ",
      explanationAr: "يجب تحديد رمز فريد ومستقر للقاعدة مثل R-CMP-01.",
    });
  } else {
    const dup = allRules.find(
      (r) => r.ruleId !== rule.ruleId && r.ruleCode.trim().toUpperCase() === code
    );
    if (dup) {
      issues.push({
        issueId: `DUP-CODE-${rule.ruleId}`,
        category: "INVALID_DEFINITION",
        severity: "BLOCKING",
        relatedRuleCodes: [rule.ruleCode, dup.ruleCode],
        relatedEntityCode: rule.ruleCode,
        titleAr: `تكرار رمز القاعدة (${code})`,
        explanationAr: `رمز القاعدة «${code}» مستخدم في أكثر من قاعدة ولا يجوز تكراره.`,
      });
    }
  }

  if (!rule.nameAr.trim()) {
    issues.push({
      issueId: `INVALID-NAME-${rule.ruleId}`,
      category: "INVALID_DEFINITION",
      severity: "BLOCKING",
      relatedRuleCodes: [rule.ruleCode],
      relatedEntityCode: rule.ruleCode,
      titleAr: "اسم القاعدة فارغ",
      explanationAr: `القاعدة (${rule.ruleCode}) تفتقر إلى اسم عربي واضح.`,
    });
  }

  const typeMeta = RULE_TYPE_META[rule.ruleType];
  if (!typeMeta) {
    issues.push({
      issueId: `INVALID-TYPE-${rule.ruleId}`,
      category: "INVALID_DEFINITION",
      severity: "BLOCKING",
      relatedRuleCodes: [rule.ruleCode],
      relatedEntityCode: rule.ruleCode,
      titleAr: "نوع قاعدة غير معروف",
      explanationAr: `نوع القاعدة (${String(rule.ruleType)}) غير معتمد في محرك سنديان.`,
    });
  } else if (!typeMeta.allowedActions.includes(rule.actionDefinition.actionType)) {
    issues.push({
      issueId: `INVALID-ACTION-${rule.ruleId}`,
      category: "INVALID_DEFINITION",
      severity: "BLOCKING",
      relatedRuleCodes: [rule.ruleCode],
      relatedEntityCode: rule.ruleCode,
      titleAr: "عدم توافق الإجراء مع نوع القاعدة",
      explanationAr: `الإجراء «${RULE_ACTION_LABELS_AR[rule.actionDefinition.actionType] ?? rule.actionDefinition.actionType}» لا يتوافق مع نوع القاعدة «${typeMeta.labelAr}».`,
    });
  }

  if (!RULE_SEVERITY_META[rule.severity]) {
    issues.push({
      issueId: `INVALID-SEV-${rule.ruleId}`,
      category: "INVALID_DEFINITION",
      severity: "BLOCKING",
      relatedRuleCodes: [rule.ruleCode],
      relatedEntityCode: rule.ruleCode,
      titleAr: "مستوى قاعدة غير صالح",
      explanationAr: `يجب أن يكون مستوى القاعدة مانع أو تحذير أو معلومة.`,
    });
  }

  if (
    (rule.severity === "BLOCKER" || rule.severity === "WARNING") &&
    !rule.userMessageAr.trim()
  ) {
    issues.push({
      issueId: `MISSING-MSG-${rule.ruleId}`,
      category: "INVALID_DEFINITION",
      severity: "BLOCKING",
      relatedRuleCodes: [rule.ruleCode],
      relatedEntityCode: rule.ruleCode,
      titleAr: "رسالة المستخدم مطلوبة",
      explanationAr: `القاعدة (${rule.ruleCode}) بمستوى «${RULE_SEVERITY_META[rule.severity].labelAr}» وتتطلب رسالة عربية واضحة للعميل أو المنسق.`,
    });
  }

  if (hasUnsafeHtmlOrScript(rule.userMessageAr)) {
    issues.push({
      issueId: `UNSAFE-MSG-${rule.ruleId}`,
      category: "INVALID_DEFINITION",
      severity: "BLOCKING",
      relatedRuleCodes: [rule.ruleCode],
      relatedEntityCode: rule.ruleCode,
      titleAr: "محتوى HTML أو JavaScript ممنوع في الرسالة",
      explanationAr: `القاعدة (${rule.ruleCode}) تحتوي على وسوم HTML أو شيفرة غير مسموح بها في رسالة المستخدم.`,
    });
  }

  const badTokens = findUnresolvedMessageTokens(rule.userMessageAr);
  if (badTokens.length > 0) {
    issues.push({
      issueId: `BAD-TOKEN-${rule.ruleId}`,
      category: "INVALID_DEFINITION",
      severity: "BLOCKING",
      relatedRuleCodes: [rule.ruleCode],
      relatedEntityCode: rule.ruleCode,
      titleAr: "متغيرات غير معروفة في نص الرسالة",
      explanationAr: `القاعدة (${rule.ruleCode}) تستخدم متغيرات غير معتمدة (${badTokens.join("، ")}) وستظهر غير مستبدلة للمستخدم.`,
    });
  }

  // Validate conditions & catalog references
  const flatConds = flattenConditions(rule.conditionTree);
  if (flatConds.length === 0) {
    issues.push({
      issueId: `EMPTY-CONDS-${rule.ruleId}`,
      category: "INVALID_DEFINITION",
      severity: "BLOCKING",
      relatedRuleCodes: [rule.ruleCode],
      relatedEntityCode: rule.ruleCode,
      titleAr: "القاعدة لا تحتوي على أي شروط",
      explanationAr: `يجب إضافة شرط واحد قابل للتقييم على الأقل للقاعدة (${rule.ruleCode}).`,
    });
  }

  const modelCodes = new Set(catalogRef.models.map((m) => m.code));
  const finishCodes = new Set(catalogRef.finishes.map((f) => f.code));
  const lockCodes = new Set(catalogRef.locks.map((l) => l.code));
  const frameCodes = new Set(
    catalogRef.framesAndTrims.filter((ft) => ft.itemKind === "FRAME").map((ft) => ft.code)
  );
  const archCodes = new Set(
    catalogRef.framesAndTrims
      .filter((ft) => ft.itemKind === "ARCHITRAVE")
      .map((ft) => ft.code)
  );
  const materialIds = new Set(catalogRef.materials.map((m) => m.id));

  for (const cond of flatConds) {
    const fDef = RULE_FIELD_MAP[cond.field];
    if (!fDef) {
      issues.push({
        issueId: `BAD-FIELD-${rule.ruleId}-${cond.conditionId}`,
        category: "INVALID_DEFINITION",
        severity: "BLOCKING",
        relatedRuleCodes: [rule.ruleCode],
        relatedEntityCode: rule.ruleCode,
        titleAr: "حقل شرط غير معروف",
        explanationAr: `الحقل (${cond.field}) غير موجود في قائمة الحقول المعتمدة.`,
      });
      continue;
    }

    if (!fDef.allowedOperators.includes(cond.operator)) {
      issues.push({
        issueId: `BAD-OP-${rule.ruleId}-${cond.conditionId}`,
        category: "INVALID_DEFINITION",
        severity: "BLOCKING",
        relatedRuleCodes: [rule.ruleCode],
        relatedEntityCode: rule.ruleCode,
        titleAr: "مقارنة غير متوافقة مع نوع الحقل",
        explanationAr: `لا يسمح باستخدام معامل «${RULE_OPERATOR_META[cond.operator]?.labelAr ?? cond.operator}» مع حقل «${fDef.labelAr}».`,
      });
    }

    if (fDef.dataType === "number") {
      if (cond.operator === "between") {
        if (
          !Array.isArray(cond.value) ||
          cond.value.length !== 2 ||
          !Number.isFinite(Number(cond.value[0])) ||
          !Number.isFinite(Number(cond.value[1])) ||
          Number(cond.value[0]) > Number(cond.value[1])
        ) {
          issues.push({
            issueId: `BAD-BETWEEN-${rule.ruleId}-${cond.conditionId}`,
            category: "INVALID_DEFINITION",
            severity: "BLOCKING",
            relatedRuleCodes: [rule.ruleCode],
            relatedEntityCode: rule.ruleCode,
            titleAr: "نطاق رقمي غير صالح",
            explanationAr: `في القاعدة (${rule.ruleCode}) الحد الأدنى يجب أن يكون أقل من أو يساوي الحد الأعلى.`,
          });
        }
      } else if (
        cond.value === "" ||
        Array.isArray(cond.value) ||
        !Number.isFinite(Number(cond.value))
      ) {
        issues.push({
          issueId: `BAD-NUM-${rule.ruleId}-${cond.conditionId}`,
          category: "INVALID_DEFINITION",
          severity: "BLOCKING",
          relatedRuleCodes: [rule.ruleCode],
          relatedEntityCode: rule.ruleCode,
          titleAr: "قيمة رقمية غير صالحة في الشرط",
          explanationAr: `الحقل «${fDef.labelAr}» في القاعدة (${rule.ruleCode}) يتطلب قيمة رقمية صالحة.`,
        });
      }
    } else {
      // Enum catalog membership validation
      const vals = Array.isArray(cond.value) ? cond.value.map(String) : [String(cond.value)];
      if (vals.length === 0 || vals.some((v) => !v.trim())) {
        issues.push({
          issueId: `EMPTY-VAL-${rule.ruleId}-${cond.conditionId}`,
          category: "INVALID_DEFINITION",
          severity: "BLOCKING",
          relatedRuleCodes: [rule.ruleCode],
          relatedEntityCode: rule.ruleCode,
          titleAr: "قيمة الشرط فارغة",
          explanationAr: `يرجى تحديد قيمة من الكتالوج لحقل «${fDef.labelAr}» في القاعدة (${rule.ruleCode}).`,
        });
      } else {
        const checkSet =
          cond.field === "modelCode"
            ? modelCodes
            : cond.field === "finishCode"
              ? finishCodes
              : cond.field === "lockCode"
                ? lockCodes
                : cond.field === "frameCode"
                  ? frameCodes
                  : cond.field === "architraveCode"
                    ? archCodes
                    : cond.field === "openingDirection"
                      ? VALID_OPENING_DIRECTIONS
                      : cond.field === "stationCode"
                        ? VALID_STATION_CODES
                        : null;
        if (checkSet) {
          for (const v of vals) {
            if (!checkSet.has(v as never)) {
              issues.push({
                issueId: `MISSING-REF-${rule.ruleId}-${cond.conditionId}-${v}`,
                category: "MISSING_REFERENCE",
                severity: "BLOCKING",
                relatedRuleCodes: [rule.ruleCode],
                relatedEntityCode: v,
                titleAr: `مرجع كتالوج غير موجود (${v})`,
                explanationAr: `القاعدة (${rule.ruleCode}) تشير إلى قيمة «${v}» في حقل «${fDef.labelAr}» غير موجودة في إصدار الكتالوج الحالي (${catalogRef.catalogVersion}).`,
              });
            }
          }
        }
      }
    }
  }

  // Action-specific validations
  if (rule.ruleType === "MATERIAL_BOM") {
    const matId = rule.actionDefinition.parameters.materialId;
    if (!matId || !materialIds.has(matId)) {
      issues.push({
        issueId: `MISSING-MAT-${rule.ruleId}`,
        category: "MISSING_REFERENCE",
        severity: "BLOCKING",
        relatedRuleCodes: [rule.ruleCode],
        relatedEntityCode: matId ?? rule.ruleCode,
        titleAr: "مادة غير موجودة في كتالوج المواد",
        explanationAr: `قاعدة المواد (${rule.ruleCode}) تشير إلى مادة غير معرّفة (${matId || "فارغ"}) في الكتالوج (${catalogRef.catalogVersion}).`,
      });
    }
    const formula = rule.actionDefinition.parameters.formula ?? "";
    const parsed = parseBomFormula(formula);
    if (!parsed.valid) {
      issues.push({
        issueId: `BAD-FORMULA-${rule.ruleId}`,
        category: "BOM_CONFLICT",
        severity: "BLOCKING",
        relatedRuleCodes: [rule.ruleCode],
        relatedEntityCode: rule.ruleCode,
        titleAr: `معادلة BOM غير صالحة (${rule.ruleCode})`,
        explanationAr: parsed.errorAr ?? "صيغة معادلة BOM غير صالحة.",
      });
    }
    const waste = Number(rule.actionDefinition.parameters.wasteRate ?? 0);
    if (!Number.isFinite(waste) || waste < 0 || waste > 0.5) {
      issues.push({
        issueId: `BAD-WASTE-${rule.ruleId}`,
        category: "BOM_CONFLICT",
        severity: "BLOCKING",
        relatedRuleCodes: [rule.ruleCode],
        relatedEntityCode: rule.ruleCode,
        titleAr: "نسبة هالك غير صالحة",
        explanationAr: `نسبة الهالك في القاعدة (${rule.ruleCode}) يجب أن تكون بين 0% و 50%.`,
      });
    }
  }

  if (rule.ruleType === "PRICING") {
    if (rule.actionDefinition.actionType === "APPLY_PRICE_PERCENT") {
      const rate = Number(rule.actionDefinition.parameters.percentRate ?? NaN);
      if (!Number.isFinite(rate) || rate < -0.5 || rate > 2) {
        issues.push({
          issueId: `BAD-PRC-PCT-${rule.ruleId}`,
          category: "INVALID_DEFINITION",
          severity: "BLOCKING",
          relatedRuleCodes: [rule.ruleCode],
          relatedEntityCode: rule.ruleCode,
          titleAr: "نسبة تسعير غير صالحة",
          explanationAr: `نسبة التعديل السعري في (${rule.ruleCode}) خارج النطاق المسموح (-50% إلى +200%).`,
        });
      }
    } else {
      const amt = Number(rule.actionDefinition.parameters.amountHalala ?? NaN);
      if (!Number.isFinite(amt)) {
        issues.push({
          issueId: `BAD-PRC-AMT-${rule.ruleId}`,
          category: "INVALID_DEFINITION",
          severity: "BLOCKING",
          relatedRuleCodes: [rule.ruleCode],
          relatedEntityCode: rule.ruleCode,
          titleAr: "مبلغ تسعير غير صالح",
          explanationAr: `يجب إدخال مبلغ صحيح (بالهللات / الريال) في القاعدة السعرية (${rule.ruleCode}).`,
        });
      }
    }
  }

  if (rule.ruleType === "ROUTING") {
    if (rule.actionDefinition.actionType === "SELECT_ROUTING_SEQUENCE") {
      const seq = rule.actionDefinition.parameters.routingSequence ?? [];
      const seqRes = validateRoutingCodeSequence(seq);
      if (!seqRes.valid) {
        issues.push({
          issueId: `BAD-ROUTE-SEQ-${rule.ruleId}`,
          category: "ROUTING_CONFLICT",
          severity: "BLOCKING",
          relatedRuleCodes: [rule.ruleCode],
          relatedEntityCode: rule.ruleCode,
          titleAr: `مسار تصنيع غير صالح في القاعدة (${rule.ruleCode})`,
          explanationAr: seqRes.errorsAr.join(" "),
        });
      }
    }
  }

  return issues;
}

export function detectRuleConflictsAndValidationErrors(
  snapshot: RulesStudioSnapshotPayload,
  catalogRef: RulesStudioCatalogRef
): RuleConflictIssue[] {
  const issues: RuleConflictIssue[] = [];

  // 1. Per-rule structural & reference checks
  for (const rule of snapshot.rules) {
    issues.push(...validateSingleRuleDefinition(rule, snapshot.rules, catalogRef));
  }

  const activeRules = snapshot.rules.filter((r) => r.enabled);

  // 2. Duplicate / Conflicting Pricing Rules on same condition signature & same pricingSlot (Scenario 12!)
  const pricingSigMap = new Map<string, BusinessRule[]>();
  for (const r of activeRules.filter((x) => x.ruleType === "PRICING")) {
    const slot = (r.actionDefinition.parameters.pricingSlot ?? "CUSTOM_SURCHARGE").trim();
    const sig = `${slot}::${normalizeConditionSignature(r.conditionTree)}`;
    const list = pricingSigMap.get(sig) ?? [];
    list.push(r);
    pricingSigMap.set(sig, list);
  }
  for (const [sig, list] of pricingSigMap.entries()) {
    if (list.length > 1) {
      const codes = list.map((r) => r.ruleCode).join(" ، ");
      issues.push({
        issueId: `CONFLICT-PRICING-${sig}`,
        category: "PRICING_CONFLICT",
        severity: "BLOCKING",
        relatedRuleCodes: list.map((r) => r.ruleCode),
        relatedEntityCode: list[0]!.ruleCode,
        titleAr: `تعارض / تكرار إضافات سعرية (${codes})`,
        explanationAr: `القواعد (${codes}) تستهدف نفس الشرط ونفس بند التسعير — يُمنع تطبيق الزيادة السعرية مرتين أو ترك تعارض سعري دون حل.`,
      });
    }
  }

  // 3. Conflicting Routing Rules targeting identical conditions with different sequences (Scenario 13!)
  const routingSigMap = new Map<string, BusinessRule[]>();
  for (const r of activeRules.filter(
    (x) =>
      x.ruleType === "ROUTING" &&
      x.actionDefinition.actionType === "SELECT_ROUTING_SEQUENCE"
  )) {
    const sig = normalizeConditionSignature(r.conditionTree);
    const list = routingSigMap.get(sig) ?? [];
    list.push(r);
    routingSigMap.set(sig, list);
  }
  for (const [sig, list] of routingSigMap.entries()) {
    if (list.length > 1) {
      const distinctSeqs = new Set(
        list.map((r) => (r.actionDefinition.parameters.routingSequence ?? []).join(">"))
      );
      if (distinctSeqs.size > 1) {
        const codes = list.map((r) => r.ruleCode).join(" ، ");
        issues.push({
          issueId: `CONFLICT-ROUTING-${sig}`,
          category: "ROUTING_CONFLICT",
          severity: "BLOCKING",
          relatedRuleCodes: list.map((r) => r.ruleCode),
          relatedEntityCode: list[0]!.ruleCode,
          titleAr: `تعارض مسارات تصنيع متناقضة (${codes})`,
          explanationAr: `القواعد (${codes}) تحدد مسارين مختلفين لنفس شرط الموديل/التكوين.`,
        });
      }
    }
  }

  // 4. Overlapping BOM Rules on identical materialId & identical condition signature
  const bomSigMap = new Map<string, BusinessRule[]>();
  for (const r of activeRules.filter(
    (x) =>
      x.ruleType === "MATERIAL_BOM" &&
      x.actionDefinition.actionType === "ADD_BOM_MATERIAL"
  )) {
    const matId = r.actionDefinition.parameters.materialId ?? "NONE";
    const sig = `${matId}::${normalizeConditionSignature(r.conditionTree)}`;
    const list = bomSigMap.get(sig) ?? [];
    list.push(r);
    bomSigMap.set(sig, list);
  }
  for (const [sig, list] of bomSigMap.entries()) {
    if (list.length > 1) {
      const codes = list.map((r) => r.ruleCode).join(" ، ");
      issues.push({
        issueId: `CONFLICT-BOM-${sig}`,
        category: "BOM_CONFLICT",
        severity: "BLOCKING",
        relatedRuleCodes: list.map((r) => r.ruleCode),
        relatedEntityCode: list[0]!.ruleCode,
        titleAr: `تداخل قواعد BOM على نفس المادة (${codes})`,
        explanationAr: `القواعد (${codes}) تضيف نفس المادة عند نفس الشرط مما يسبب احتساباً مزدوجاً غير مشروع.`,
      });
    }
  }

  // 5. Numeric Range Contradiction Detection (e.g., two active blocker rules on widthMm where min > max or contradictory bounds)
  const numericBounds = new Map<RuleFieldKey, Array<{ ruleCode: string; op: string; val: number }>>();
  for (const r of activeRules.filter(
    (x) => x.ruleType === "NUMERIC_RANGE" && x.severity === "BLOCKER"
  )) {
    for (const c of flattenConditions(r.conditionTree)) {
      if (RULE_FIELD_MAP[c.field]?.dataType === "number" && !Array.isArray(c.value)) {
        const list = numericBounds.get(c.field) ?? [];
        list.push({ ruleCode: r.ruleCode, op: c.operator, val: Number(c.value) });
        numericBounds.set(c.field, list);
      }
    }
  }
  for (const [field, entries] of numericBounds.entries()) {
    const ltBounds = entries.filter((e) => e.op === "lt" || e.op === "lte");
    const gtBounds = entries.filter((e) => e.op === "gt" || e.op === "gte");
    if (ltBounds.length > 0 && gtBounds.length > 0) {
      // Blocking when x < min OR x > max: valid interval is [max(lt), min(gt)]. If max(lt) > min(gt), NO valid number exists!
      const maxMin = Math.max(...ltBounds.map((e) => e.val));
      const minMax = Math.min(...gtBounds.map((e) => e.val));
      if (maxMin > minMax) {
        const codes = Array.from(new Set(entries.map((e) => e.ruleCode)));
        issues.push({
          issueId: `CONFLICT-NUM-${field}`,
          category: "NUMERIC_RANGE_CONFLICT",
          severity: "BLOCKING",
          relatedRuleCodes: codes,
          relatedEntityCode: field,
          titleAr: `تناقض قواعد المدى الرقمي لحقل «${RULE_FIELD_MAP[field].labelAr}»`,
          explanationAr: `الحد الأدنى المانع (${maxMin}) أكبر من الحد الأعلى المانع (${minMax})، مما يجعل جميع القيم مرفوضة!`,
        });
      }
    }
  }

  // 6. Cross-Screen Consistency Check against Screen 16 Catalog Studio Compatibility Matrix (Sections 15 & 32)
  for (const [pairKey, compat] of Object.entries(catalogRef.compatibilityByPair)) {
    if (!compat.compatible) {
      const [modelCode, finishCode] = pairKey.split("::");
      if (!modelCode || !finishCode) continue;
      // Check if an active BLOCKER compatibility rule covers this pair
      const evalCheck = evaluateRulesForConfig(
        snapshot,
        {
          modelCode,
          finishCode,
          widthMm: 900,
          heightMm: 2100,
          wallThicknessMm: 150,
          openingDirection: "right_push",
          lockCode: "LOCK-STD",
          frameCode: "FRM-STD",
          architraveCode: "TRM-BOTH",
          doorCount: 1,
        },
        catalogRef
      );
      const hasCompatBlocker = evalCheck.blockers.some(
        (b) => b.ruleType === "COMPATIBILITY"
      );
      if (!hasCompatBlocker) {
        issues.push({
          issueId: `CATALOG-COMPAT-MISMATCH-${pairKey}`,
          category: "CATALOG_MISMATCH",
          severity: "BLOCKING",
          relatedRuleCodes: ["R-CMP-01"],
          relatedEntityCode: pairKey,
          titleAr: `تعارض مع مصفوفة التوافق في الكتالوج 16 (${modelCode} × ${resolveFieldDisplayValue("finishCode", finishCode, catalogRef)})`,
          explanationAr: `مصفوفة التوافق المنشورة في الشاشة 16 (${catalogRef.catalogVersion}) تمنع الجمع بين ${modelCode} ولون ${resolveFieldDisplayValue("finishCode", finishCode, catalogRef)}، بينما لا توجد قاعدة مانعة مفعّلة تطبق ذلك في المسودة الحالية.`,
        });
      }
    }
  }

  // 7. Station Configuration Validation
  const stationValidation = validateStationSequence(snapshot.stationConfigurations);
  for (const stIssue of stationValidation.issues) {
    issues.push({
      issueId: `STATION-${stIssue.stationCode}-${issues.length}`,
      category: "STATION_INVALID",
      severity: stIssue.severity,
      relatedRuleCodes: [],
      relatedEntityCode: stIssue.stationCode,
      titleAr:
        stIssue.stationCode === "ROUTING"
          ? "خطأ في ترتيب المحطات الخمس"
          : `خطأ إعدادات محطة «${STATION_CODE_TO_NAME_AR[stIssue.stationCode]}»`,
      explanationAr: stIssue.messageAr,
    });
  }

  // 8. Stale Threshold Policy Validation
  if (
    !Number.isFinite(snapshot.stalePolicy.globalThresholdHours) ||
    snapshot.stalePolicy.globalThresholdHours < 1 ||
    snapshot.stalePolicy.globalThresholdHours > 72
  ) {
    issues.push({
      issueId: "STALE-GLOBAL-INVALID",
      category: "STATION_INVALID",
      severity: "BLOCKING",
      relatedRuleCodes: [],
      relatedEntityCode: "STALE_POLICY",
      titleAr: "حد الركود العام غير صالح",
      explanationAr: "حد الركود العام للمصنع يجب أن يكون بين 1 و 72 ساعة.",
    });
  }

  // 9. Quality Defect Reasons Validation (separate Responsible Station vs Rework Start Station)
  const seenReasonCodes = new Set<string>();
  for (const reason of snapshot.defectReasons) {
    const rCode = reason.reasonCode.trim().toUpperCase();
    if (!rCode || !reason.nameAr.trim()) {
      issues.push({
        issueId: `DEFECT-EMPTY-${reason.reasonId}`,
        category: "DEFECT_REASON_INVALID",
        severity: "BLOCKING",
        relatedRuleCodes: [],
        relatedEntityCode: reason.reasonCode || reason.reasonId,
        titleAr: "سبب رفض جودة ناقص البيانات",
        explanationAr: "رمز سبب رفض الجودة واسمه العربي حقول إلزامية.",
      });
    }
    if (seenReasonCodes.has(rCode)) {
      issues.push({
        issueId: `DEFECT-DUP-${reason.reasonId}`,
        category: "DEFECT_REASON_INVALID",
        severity: "BLOCKING",
        relatedRuleCodes: [],
        relatedEntityCode: rCode,
        titleAr: `تكرار رمز سبب رفض الجودة (${rCode})`,
        explanationAr: `رمز السبب «${rCode}» مكرر في كتالوج الجودة.`,
      });
    }
    seenReasonCodes.add(rCode);
    if (!VALID_CHECKLIST_CATEGORIES.has(reason.checklistCategory)) {
      issues.push({
        issueId: `DEFECT-CAT-${reason.reasonId}`,
        category: "DEFECT_REASON_INVALID",
        severity: "BLOCKING",
        relatedRuleCodes: [],
        relatedEntityCode: rCode,
        titleAr: `بند فحص غير معروف (${rCode})`,
        explanationAr: `بند الفحص المرتبط بالسبب (${rCode}) غير موجود في قائمة فحص الجودة 12.`,
      });
    }
    if (!VALID_STATION_CODES.has(reason.suggestedResponsibleStationCode)) {
      issues.push({
        issueId: `DEFECT-RESP-${reason.reasonId}`,
        category: "DEFECT_REASON_INVALID",
        severity: "BLOCKING",
        relatedRuleCodes: [],
        relatedEntityCode: rCode,
        titleAr: `المحطة المسؤولة غير صالحة (${rCode})`,
        explanationAr: `المحطة المسؤولة الافتراضية لسبب (${rCode}) ليست ضمن المحطات الخمس.`,
      });
    }
    if (!VALID_STATION_CODES.has(reason.suggestedReworkStartStationCode)) {
      issues.push({
        issueId: `DEFECT-RWK-${reason.reasonId}`,
        category: "DEFECT_REASON_INVALID",
        severity: "BLOCKING",
        relatedRuleCodes: [],
        relatedEntityCode: rCode,
        titleAr: `محطة بدء إعادة العمل غير صالحة (${rCode})`,
        explanationAr: `محطة بدء إعادة العمل المقترحة لسبب (${rCode}) ليست ضمن المحطات الخمس.`,
      });
    }
  }

  return issues;
}

// ============================================================================
// 6. REAL TEST RUNNER & EXPECTED VS ACTUAL COMPARISON (SECTIONS 24–28)
// ============================================================================

const OVERALL_LABEL_AR: Record<ExpectedOverallTestResult, string> = {
  VALID: "صالح (مقبول)",
  WARNING: "تحذير (يحتاج مراجعة)",
  BLOCKED: "مانع (مرفوض)",
};

export function executeSingleTestCase(
  testCase: RuleTestCase,
  snapshot: RulesStudioSnapshotPayload,
  catalogRef: RulesStudioCatalogRef
): RuleTestCaseResult {
  const t0 = Date.now();
  const report = evaluateRulesForConfig(
    snapshot,
    structuredClone(testCase.inputConfiguration),
    catalogRef
  );

  const actualTriggered = report.triggeredRules.map((r) => r.ruleCode);
  const actualBomMap: Record<string, number> = {};
  for (const b of report.bomItems) {
    actualBomMap[b.materialId] = (actualBomMap[b.materialId] ?? 0) + b.totalQty;
  }

  const failureReasons: string[] = [];
  const relatedCodes = new Set<string>([
    ...testCase.expectedTriggeredRuleCodes,
    ...testCase.expectedNotTriggeredRuleCodes,
  ]);

  // 1. Compare overall result
  if (report.overallStatus !== testCase.expectedOverallResult) {
    failureReasons.push(
      `اختلاف النتيجة الإجمالية — المتوقع: «${OVERALL_LABEL_AR[testCase.expectedOverallResult]}»، الفعلي: «${OVERALL_LABEL_AR[report.overallStatus]}».`
    );
  }

  // 2. Compare expected triggered rules
  for (const expectedCode of testCase.expectedTriggeredRuleCodes) {
    if (!actualTriggered.includes(expectedCode)) {
      const ruleObj = snapshot.rules.find((r) => r.ruleCode === expectedCode);
      if (!ruleObj) {
        failureReasons.push(`لم تُطلق القاعدة ${expectedCode} لأنها غير موجودة في المسودة.`);
      } else if (!ruleObj.enabled) {
        failureReasons.push(`لم تُطلق القاعدة ${expectedCode} لأنها معطّلة في المسودة الحالية.`);
      } else {
        const evalEntry =
          report.notTriggeredRules.find((r) => r.ruleCode === expectedCode) ??
          report.cannotEvaluateRules.find((r) => r.ruleCode === expectedCode);
        failureReasons.push(
          `لم تُطلق القاعدة ${expectedCode} لأن شروطها لم تتحقق في المسودة (${evalEntry?.explanationAr ?? "تم تعديل الشرط"}).`
        );
      }
    }
  }

  // 3. Compare expected NOT triggered rules
  for (const notExpectedCode of testCase.expectedNotTriggeredRuleCodes) {
    if (actualTriggered.includes(notExpectedCode)) {
      const evalEntry = report.triggeredRules.find((r) => r.ruleCode === notExpectedCode);
      failureReasons.push(
        `انطبقت القاعدة ${notExpectedCode} خلافاً للمتوقع (${evalEntry?.explanationAr ?? ""}).`
      );
    }
  }

  // 4. Compare expected pre-tax unit price (halala)
  if (
    typeof testCase.expectedPreTaxUnitHalala === "number" &&
    report.pricing.unitSubtotalBeforeVatHalala !== testCase.expectedPreTaxUnitHalala
  ) {
    failureReasons.push(
      `اختلاف سعر الوحدة قبل الضريبة — المتوقع: ${formatHalalaSar(testCase.expectedPreTaxUnitHalala)}، الفعلي: ${formatHalalaSar(report.pricing.unitSubtotalBeforeVatHalala)}.`
    );
  }

  // 5. Compare expected pre-tax total price (halala)
  if (
    typeof testCase.expectedPreTaxTotalHalala === "number" &&
    report.pricing.subtotalBeforeVatHalala !== testCase.expectedPreTaxTotalHalala
  ) {
    failureReasons.push(
      `اختلاف الإجمالي قبل الضريبة — المتوقع: ${formatHalalaSar(testCase.expectedPreTaxTotalHalala)}، الفعلي: ${formatHalalaSar(report.pricing.subtotalBeforeVatHalala)}.`
    );
  }

  // 6. Compare expected BOM quantities
  if (testCase.expectedBomQuantities) {
    for (const [matId, expectedQty] of Object.entries(testCase.expectedBomQuantities)) {
      const actualQty = actualBomMap[matId] ?? 0;
      if (Math.abs(actualQty - expectedQty) > 0.001) {
        const mat = catalogRef.materials.find((m) => m.id === matId);
        failureReasons.push(
          `اختلاف كمية مادة «${mat?.nameAr ?? matId}» — المتوقع: ${expectedQty} ${mat?.unit ?? ""}، الفعلي: ${actualQty} ${mat?.unit ?? ""}.`
        );
      }
    }
  }

  // 7. Compare expected Routing sequence & validity
  if (testCase.expectedRoutingSequence && testCase.expectedRoutingSequence.length > 0) {
    const expStr = testCase.expectedRoutingSequence.join(" ← ");
    const actStr = report.routing.sequence.join(" ← ");
    if (expStr !== actStr) {
      failureReasons.push(
        `اختلاف مسار التصنيع — المتوقع: (${expStr})، الفعلي: (${actStr}).`
      );
    }
  }
  if (
    typeof testCase.expectRoutingValid === "boolean" &&
    report.routing.isValid !== testCase.expectRoutingValid
  ) {
    failureReasons.push(
      `اختلاف صلاحية المسار — المتوقع: ${testCase.expectRoutingValid ? "مسار صالح" : "مسار مرفوض"}، الفعلي: ${report.routing.isValid ? "صالح" : "غير صالح"}.`
    );
  }

  const expectedParts = [OVERALL_LABEL_AR[testCase.expectedOverallResult]];
  if (testCase.expectedTriggeredRuleCodes.length > 0) {
    expectedParts.push(`قواعد: ${testCase.expectedTriggeredRuleCodes.join("، ")}`);
  }
  if (typeof testCase.expectedPreTaxUnitHalala === "number") {
    expectedParts.push(`سعر: ${formatHalalaSar(testCase.expectedPreTaxUnitHalala)}`);
  }
  if (testCase.expectedBomQuantities) {
    expectedParts.push(
      `BOM: ${Object.values(testCase.expectedBomQuantities).join(" / ")}`
    );
  }

  const actualParts = [OVERALL_LABEL_AR[report.overallStatus]];
  const actualKeyRules = actualTriggered.filter(
    (c) =>
      testCase.expectedTriggeredRuleCodes.includes(c) ||
      report.blockers.some((b) => b.ruleCode === c) ||
      report.warnings.some((w) => w.ruleCode === c)
  );
  if (actualKeyRules.length > 0) {
    actualParts.push(`منطبقة: ${actualKeyRules.join("، ")}`);
  }
  if (typeof testCase.expectedPreTaxUnitHalala === "number") {
    actualParts.push(`سعر: ${formatHalalaSar(report.pricing.unitSubtotalBeforeVatHalala)}`);
  }
  if (testCase.expectedBomQuantities) {
    actualParts.push(
      `BOM: ${Object.keys(testCase.expectedBomQuantities)
        .map((k) => actualBomMap[k] ?? 0)
        .join(" / ")}`
    );
  }

  return {
    testId: testCase.testId,
    testNameAr: testCase.nameAr,
    requiredForPublish: testCase.requiredForPublish,
    status: failureReasons.length === 0 ? "PASSED" : "FAILED",
    expectedSummaryAr: expectedParts.join(" · "),
    actualSummaryAr: actualParts.join(" · "),
    failureReasonsAr: failureReasons,
    actualOverallResult: report.overallStatus,
    actualTriggeredRuleCodes: actualTriggered,
    relatedRuleCodes: Array.from(relatedCodes),
    actualPreTaxUnitHalala: report.pricing.unitSubtotalBeforeVatHalala,
    actualPreTaxTotalHalala: report.pricing.subtotalBeforeVatHalala,
    actualBomQuantities: actualBomMap,
    actualRoutingSequence: report.routing.sequence,
    durationMs: Math.max(1, Date.now() - t0),
  };
}

export function runRuleTestCases(params: {
  testCases: RuleTestCase[];
  snapshot: RulesStudioSnapshotPayload;
  draftRevision: number;
  catalogRef: RulesStudioCatalogRef;
  executedBy: string;
  executedAt?: string;
}): RuleTestRun {
  const { testCases, snapshot, draftRevision, catalogRef, executedBy } = params;
  const executedAt = params.executedAt ?? new Date().toISOString();
  const results = testCases.map((tc) => executeSingleTestCase(tc, snapshot, catalogRef));
  const passedCount = results.filter((r) => r.status === "PASSED").length;
  const failedCount = results.filter((r) => r.status === "FAILED").length;
  const errorCount = results.filter((r) => r.status === "ERROR").length;
  const mandatory = results.filter((r) => r.requiredForPublish);
  const mandatoryFailedCount = mandatory.filter((r) => r.status !== "PASSED").length;

  return {
    runId: `TRUN-${draftRevision}-${Date.now().toString(36).toUpperCase()}`,
    ruleDraftRevision: draftRevision,
    targetVersionCode: snapshot.versionCode,
    executedAt,
    executedBy,
    totalCount: results.length,
    passedCount,
    failedCount,
    errorCount,
    mandatoryTotalCount: mandatory.length,
    mandatoryFailedCount,
    results,
  };
}

// ============================================================================
// 7. VERSION DIFF ENGINE (BEFORE / AFTER COMPARISON — SECTION 31)
// ============================================================================

export function computeRulesStudioDiff(
  baseSnapshot: RulesStudioSnapshotPayload,
  targetSnapshot: RulesStudioSnapshotPayload,
  catalogRef: RulesStudioCatalogRef
): RulesDiffSummary {
  const entries: RulesDiffEntry[] = [];
  let rulesAdded = 0;
  let rulesModified = 0;
  let rulesDisabledOrEnabled = 0;
  let stationsChanged = 0;
  let stalePolicyChanged = 0;
  let defectReasonsChanged = 0;

  const baseRulesMap = new Map(baseSnapshot.rules.map((r) => [r.ruleCode, r]));
  const targetRulesMap = new Map(targetSnapshot.rules.map((r) => [r.ruleCode, r]));

  for (const tr of targetSnapshot.rules) {
    const br = baseRulesMap.get(tr.ruleCode);
    if (!br) {
      rulesAdded += 1;
      entries.push({
        id: `RULE-ADD-${tr.ruleCode}`,
        category: "RULE",
        entityCode: tr.ruleCode,
        entityLabelAr: tr.nameAr,
        changeKind: "ADDED",
        fieldSummaryAr: `قاعدة جديدة (${RULE_TYPE_META[tr.ruleType].labelAr} · ${RULE_SEVERITY_META[tr.severity].labelAr})`,
        beforeAr: "غير موجودة في الإصدار السابق",
        afterAr: `${describeConditionGroupArabic(tr.conditionTree, catalogRef)} ← ${RULE_ACTION_LABELS_AR[tr.actionDefinition.actionType]}`,
      });
      continue;
    }

    if (br.enabled !== tr.enabled) {
      rulesDisabledOrEnabled += 1;
      entries.push({
        id: `RULE-TOGGLE-${tr.ruleCode}`,
        category: "RULE",
        entityCode: tr.ruleCode,
        entityLabelAr: tr.nameAr,
        changeKind: tr.enabled ? "ENABLED" : "DISABLED",
        fieldSummaryAr: "حالة تفعيل القاعدة",
        beforeAr: br.enabled ? "نشطة" : "معطّلة",
        afterAr: tr.enabled ? "نشطة" : "معطّلة",
      });
    }

    const changedFields: string[] = [];
    const beforeParts: string[] = [];
    const afterParts: string[] = [];

    if (br.nameAr !== tr.nameAr) {
      changedFields.push("الاسم");
      beforeParts.push(`الاسم: ${br.nameAr}`);
      afterParts.push(`الاسم: ${tr.nameAr}`);
    }
    if (br.severity !== tr.severity) {
      changedFields.push("المستوى");
      beforeParts.push(`المستوى: ${RULE_SEVERITY_META[br.severity].labelAr}`);
      afterParts.push(`المستوى: ${RULE_SEVERITY_META[tr.severity].labelAr}`);
    }
    if (br.priority !== tr.priority) {
      changedFields.push("الأولوية");
      beforeParts.push(`الأولوية: ${br.priority}`);
      afterParts.push(`الأولوية: ${tr.priority}`);
    }
    const oldCondDesc = describeConditionGroupArabic(br.conditionTree, catalogRef);
    const newCondDesc = describeConditionGroupArabic(tr.conditionTree, catalogRef);
    if (JSON.stringify(br.conditionTree) !== JSON.stringify(tr.conditionTree)) {
      changedFields.push("الشروط");
      beforeParts.push(`الشروط: ${oldCondDesc}`);
      afterParts.push(`الشروط: ${newCondDesc}`);
    }
    if (JSON.stringify(br.actionDefinition) !== JSON.stringify(tr.actionDefinition)) {
      changedFields.push("الإجراء");
      beforeParts.push(
        `الإجراء: ${RULE_ACTION_LABELS_AR[br.actionDefinition.actionType]} (${JSON.stringify(br.actionDefinition.parameters)})`
      );
      afterParts.push(
        `الإجراء: ${RULE_ACTION_LABELS_AR[tr.actionDefinition.actionType]} (${JSON.stringify(tr.actionDefinition.parameters)})`
      );
    }
    if (br.userMessageAr !== tr.userMessageAr) {
      changedFields.push("رسالة المستخدم");
      beforeParts.push(`الرسالة: «${br.userMessageAr}»`);
      afterParts.push(`الرسالة: «${tr.userMessageAr}»`);
    }
    if (br.descriptionAr !== tr.descriptionAr) {
      changedFields.push("الوصف");
      beforeParts.push(`الوصف: ${br.descriptionAr}`);
      afterParts.push(`الوصف: ${tr.descriptionAr}`);
    }

    if (changedFields.length > 0) {
      rulesModified += 1;
      entries.push({
        id: `RULE-MOD-${tr.ruleCode}`,
        category: "RULE",
        entityCode: tr.ruleCode,
        entityLabelAr: tr.nameAr,
        changeKind: "MODIFIED",
        fieldSummaryAr: `تعديل: ${changedFields.join("، ")}`,
        beforeAr: beforeParts.join(" | "),
        afterAr: afterParts.join(" | "),
      });
    }
  }

  for (const br of baseSnapshot.rules) {
    if (!targetRulesMap.has(br.ruleCode)) {
      rulesModified += 1;
      entries.push({
        id: `RULE-DEL-${br.ruleCode}`,
        category: "RULE",
        entityCode: br.ruleCode,
        entityLabelAr: br.nameAr,
        changeKind: "REMOVED",
        fieldSummaryAr: "إزالة قاعدة مسودة",
        beforeAr: br.nameAr,
        afterAr: "محذوفة من المسودة",
      });
    }
  }

  // Stations diff
  const baseStationMap = new Map(
    baseSnapshot.stationConfigurations.map((s) => [s.stationCode, s])
  );
  const workerName = (id: string) =>
    DEMO_FACTORY_WORKERS.find((w) => w.workerId === id)?.fullName ?? id;

  for (const ts of targetSnapshot.stationConfigurations) {
    const bs = baseStationMap.get(ts.stationCode);
    if (!bs) continue;
    const fields: string[] = [];
    const bef: string[] = [];
    const aft: string[] = [];

    if (bs.sequence !== ts.sequence) {
      fields.push("الترتيب");
      bef.push(`الترتيب: ${bs.sequence}`);
      aft.push(`الترتيب: ${ts.sequence}`);
    }
    if (bs.expectedDurationMinutes !== ts.expectedDurationMinutes) {
      fields.push("المدة المرجعية");
      bef.push(`المدة: ${bs.expectedDurationMinutes} دقيقة`);
      aft.push(`المدة: ${ts.expectedDurationMinutes} دقيقة`);
    }
    if (bs.staleThresholdOverrideHours !== ts.staleThresholdOverrideHours) {
      fields.push("استثناء الركود");
      bef.push(
        bs.staleThresholdOverrideHours === null
          ? "يتبع الحد العام"
          : `${bs.staleThresholdOverrideHours} ساعات`
      );
      aft.push(
        ts.staleThresholdOverrideHours === null
          ? "يتبع الحد العام"
          : `${ts.staleThresholdOverrideHours} ساعات`
      );
    }
    if (
      bs.leadWorkerId !== ts.leadWorkerId ||
      bs.responsibleTeamAr !== ts.responsibleTeamAr ||
      JSON.stringify([...bs.assignedWorkerIds].sort()) !==
        JSON.stringify([...ts.assignedWorkerIds].sort())
    ) {
      fields.push("الفريق والعاملون");
      bef.push(
        `${bs.responsibleTeamAr} — المسؤول: ${workerName(bs.leadWorkerId)} (${bs.assignedWorkerIds.length} عمال)`
      );
      aft.push(
        `${ts.responsibleTeamAr} — المسؤول: ${workerName(ts.leadWorkerId)} (${ts.assignedWorkerIds.length} عمال)`
      );
    }

    if (fields.length > 0) {
      stationsChanged += 1;
      entries.push({
        id: `STATION-MOD-${ts.stationCode}`,
        category:
          fields.length === 1 && fields[0] === "الفريق والعاملون"
            ? "WORKER_ASSIGNMENT"
            : "STATION",
        entityCode: ts.stationCode,
        entityLabelAr: `محطة ${ts.stationNameAr}`,
        changeKind: "MODIFIED",
        fieldSummaryAr: fields.join("، "),
        beforeAr: bef.join(" | "),
        afterAr: aft.join(" | "),
      });
    }
  }

  // Stale threshold policy diff
  if (
    baseSnapshot.stalePolicy.globalThresholdHours !==
      targetSnapshot.stalePolicy.globalThresholdHours ||
    JSON.stringify(baseSnapshot.stalePolicy.locationOverridesHours) !==
      JSON.stringify(targetSnapshot.stalePolicy.locationOverridesHours)
  ) {
    stalePolicyChanged += 1;
    entries.push({
      id: "STALE-POLICY-MOD",
      category: "STALE_POLICY",
      entityCode: "STALE_POLICY",
      entityLabelAr: "سياسة حد الركود العام للمصنع",
      changeKind: "MODIFIED",
      fieldSummaryAr: "حد الركود دون مسح",
      beforeAr: `${baseSnapshot.stalePolicy.globalThresholdHours} ساعات دون مسح`,
      afterAr: `${targetSnapshot.stalePolicy.globalThresholdHours} ساعات دون مسح`,
    });
  }

  // Quality Defect Reasons diff
  const baseDefects = new Map(baseSnapshot.defectReasons.map((d) => [d.reasonCode, d]));
  for (const td of targetSnapshot.defectReasons) {
    const bd = baseDefects.get(td.reasonCode);
    if (!bd) {
      defectReasonsChanged += 1;
      entries.push({
        id: `DEFECT-ADD-${td.reasonCode}`,
        category: "DEFECT_REASON",
        entityCode: td.reasonCode,
        entityLabelAr: td.nameAr,
        changeKind: "ADDED",
        fieldSummaryAr: "سبب رفض جودة جديد",
        beforeAr: "غير موجود",
        afterAr: `المسؤولة: ${STATION_CODE_TO_NAME_AR[td.suggestedResponsibleStationCode]} · العودة: ${STATION_CODE_TO_NAME_AR[td.suggestedReworkStartStationCode]}`,
      });
      continue;
    }
    const ch: string[] = [];
    const bef: string[] = [];
    const aft: string[] = [];
    if (bd.nameAr !== td.nameAr) {
      ch.push("الاسم");
      bef.push(bd.nameAr);
      aft.push(td.nameAr);
    }
    if (bd.suggestedResponsibleStationCode !== td.suggestedResponsibleStationCode) {
      ch.push("المحطة المسؤولة");
      bef.push(
        `المسؤولة: ${STATION_CODE_TO_NAME_AR[bd.suggestedResponsibleStationCode]}`
      );
      aft.push(
        `المسؤولة: ${STATION_CODE_TO_NAME_AR[td.suggestedResponsibleStationCode]}`
      );
    }
    if (bd.suggestedReworkStartStationCode !== td.suggestedReworkStartStationCode) {
      ch.push("محطة بدء إعادة العمل");
      bef.push(
        `العودة: ${STATION_CODE_TO_NAME_AR[bd.suggestedReworkStartStationCode]}`
      );
      aft.push(
        `العودة: ${STATION_CODE_TO_NAME_AR[td.suggestedReworkStartStationCode]}`
      );
    }
    if (bd.activeStatus !== td.activeStatus) {
      ch.push("الحالة");
      bef.push(bd.activeStatus === "ACTIVE" ? "نشط" : "معطّل");
      aft.push(td.activeStatus === "ACTIVE" ? "نشط" : "معطّل");
    }
    if (ch.length > 0) {
      defectReasonsChanged += 1;
      entries.push({
        id: `DEFECT-MOD-${td.reasonCode}`,
        category: "DEFECT_REASON",
        entityCode: td.reasonCode,
        entityLabelAr: td.nameAr,
        changeKind: "MODIFIED",
        fieldSummaryAr: ch.join("، "),
        beforeAr: bef.join(" | "),
        afterAr: aft.join(" | "),
      });
    }
  }

  return {
    totalChanges: entries.length,
    rulesAdded,
    rulesModified,
    rulesDisabledOrEnabled,
    stationsChanged,
    stalePolicyChanged,
    defectReasonsChanged,
    entries,
  };
}

// ============================================================================
// 8. PUBLISH GATE VALIDATOR (SECTION 29 — ZERO BYPASS!)
// ============================================================================

export function evaluatePublishGate(params: {
  publishedSnapshot: RulesStudioSnapshotPayload;
  draftSnapshot: RulesStudioSnapshotPayload;
  draftRevision: number;
  lastTestRun: RuleTestRun | null;
  testCases: RuleTestCase[];
  catalogRef: RulesStudioCatalogRef;
  role: RulesStudioRoleKey;
}): PublishGateStatus {
  const {
    publishedSnapshot,
    draftSnapshot,
    draftRevision,
    lastTestRun,
    testCases,
    catalogRef,
    role,
  } = params;

  const diff = computeRulesStudioDiff(publishedSnapshot, draftSnapshot, catalogRef);
  const issues = detectRuleConflictsAndValidationErrors(draftSnapshot, catalogRef);
  const blockingIssues = issues.filter((i) => i.severity === "BLOCKING");
  const stationIssues = blockingIssues.filter((i) => i.category === "STATION_INVALID");
  const bomIssues = blockingIssues.filter((i) => i.category === "BOM_CONFLICT");
  const refIssues = blockingIssues.filter(
    (i) => i.category === "MISSING_REFERENCE" || i.category === "INVALID_DEFINITION"
  );
  const conflictIssues = blockingIssues.filter(
    (i) =>
      i.category === "PRICING_CONFLICT" ||
      i.category === "ROUTING_CONFLICT" ||
      i.category === "COMPATIBILITY_CONFLICT" ||
      i.category === "NUMERIC_RANGE_CONFLICT" ||
      i.category === "CATALOG_MISMATCH"
  );

  const testRunIsCurrentForDraft = Boolean(
    lastTestRun && lastTestRun.ruleDraftRevision === draftRevision
  );

  const mandatoryTestsCount = testCases.filter((t) => t.requiredForPublish).length;
  const failedMandatoryTests = testRunIsCurrentForDraft
    ? (lastTestRun?.results.filter((r) => r.requiredForPublish && r.status !== "PASSED") ??
      [])
    : [];

  const roleMeta = RULES_STUDIO_ROLES[role];
  const publisherAuthorized = Boolean(roleMeta?.canPublishVersion);

  const checks: PublishGateCheckItem[] = [
    {
      key: "has_changes",
      labelAr: "وجود تعديلات غير منشورة في المسودة",
      passed: diff.totalChanges > 0,
      detailAr:
        diff.totalChanges > 0
          ? `تم رصد ${diff.totalChanges} تعديلاً جاهزاً للمراجعة والنشر.`
          : "المسودة مطابقة حالياً للإصدار المنشور ولا توجد تعديلات للنشر.",
    },
    {
      key: "rules_valid_refs",
      labelAr: "صلاحية جميع القواعد وسلامة مراجع الكتالوج",
      passed: refIssues.length === 0,
      detailAr:
        refIssues.length === 0
          ? "جميع القواعد والرموز والشروط ومراجع الموديلات والألوان سليمة."
          : refIssues[0]!.explanationAr,
      jumpTarget: refIssues[0]?.relatedRuleCodes[0]
        ? { tab: "rules", ruleCode: refIssues[0].relatedRuleCodes[0] }
        : { tab: "rules" },
    },
    {
      key: "bom_safe",
      labelAr: "سلامة معادلات المواد (BOM)",
      passed: bomIssues.length === 0,
      detailAr:
        bomIssues.length === 0
          ? "جميع معادلات BOM صالحة وآمنة وخالية من التداخل غير المشروع."
          : bomIssues[0]!.explanationAr,
      jumpTarget: bomIssues[0]?.relatedRuleCodes[0]
        ? { tab: "rules", ruleCode: bomIssues[0].relatedRuleCodes[0] }
        : { tab: "rules" },
    },
    {
      key: "no_conflicts",
      labelAr: "عدم وجود تعارضات مانعة أو تناقض مع الكتالوج 16",
      passed: conflictIssues.length === 0,
      detailAr:
        conflictIssues.length === 0
          ? "لا توجد تعارضات مانعة في التسعير أو التوافق أو المسارات أو المدى الرقمي."
          : conflictIssues[0]!.explanationAr,
      jumpTarget: conflictIssues[0]?.relatedRuleCodes[0]
        ? { tab: "rules", ruleCode: conflictIssues[0].relatedRuleCodes[0] }
        : { tab: "rules" },
    },
    {
      key: "stations_valid",
      labelAr: "صلاحية مسار المحطات الخمس وإعدادات الجودة والركود",
      passed:
        stationIssues.length === 0 &&
        blockingIssues.filter((i) => i.category === "DEFECT_REASON_INVALID").length === 0,
      detailAr:
        stationIssues.length === 0 &&
        blockingIssues.filter((i) => i.category === "DEFECT_REASON_INVALID").length === 0
          ? "ترتيب المحطات الخمس والمدد المرجعية وحد الركود وأسباب الجودة صالحة بالكامل."
          : (stationIssues[0] ??
              blockingIssues.find((i) => i.category === "DEFECT_REASON_INVALID"))!
              .explanationAr,
      jumpTarget: { tab: "stations" },
    },
    {
      key: "tests_fresh",
      labelAr: "حداثة نتائج الاختبارات بالنسبة لنسخة المسودة الحالية",
      passed: testRunIsCurrentForDraft,
      detailAr: testRunIsCurrentForDraft
        ? `تم تشغيل الاختبارات على المراجعة الحالية للمسودة (#${draftRevision}).`
        : "تغيرت المسودة بعد آخر اختبار. يجب إعادة تشغيل الاختبارات قبل النشر.",
      jumpTarget: { tab: "sandbox_tests" },
    },
    {
      key: "mandatory_tests_passed",
      labelAr: `اجتياز جميع الاختبارات الإلزامية (${mandatoryTestsCount} اختباراً)`,
      passed: testRunIsCurrentForDraft && failedMandatoryTests.length === 0,
      detailAr: !testRunIsCurrentForDraft
        ? "يجب تشغيل مجموعة الاختبارات على المسودة الحالية أولاً للتحقق من نجاح الاختبارات الإلزامية."
        : failedMandatoryTests.length === 0
          ? `نجحت جميع الاختبارات الإلزامية (${mandatoryTestsCount}/${mandatoryTestsCount}).`
          : `فشل ${failedMandatoryTests.length} اختبار إلزامي — أولها: «${failedMandatoryTests[0]!.testNameAr}».`,
      jumpTarget: failedMandatoryTests[0]
        ? {
            tab: "sandbox_tests",
            testId: failedMandatoryTests[0].testId,
            ruleCode: failedMandatoryTests[0].relatedRuleCodes[0],
          }
        : { tab: "sandbox_tests" },
    },
    {
      key: "publisher_identity",
      labelAr: "صلاحية وهوية الناشر المعتمدة",
      passed: publisherAuthorized,
      detailAr: publisherAuthorized
        ? `الناشر المخول: ${roleMeta.actorName} (${roleMeta.titleAr}).`
        : `دور «${roleMeta?.titleAr ?? role}» لا يملك صلاحية نشر إصدارات القواعد العامة.`,
    },
  ];

  const blockingReasonsAr = checks.filter((c) => !c.passed).map((c) => c.detailAr);

  return {
    canPublish: blockingReasonsAr.length === 0,
    hasUnpublishedChanges: diff.totalChanges > 0,
    testRunIsCurrentForDraft,
    blockingReasonsAr,
    checks,
  };
}

// ============================================================================
// 9. RULE PUBLISH STATUS & OVERVIEW KPIs
// ============================================================================

export function getRulePublishStatus(
  draftRule: BusinessRule,
  publishedSnapshot: RulesStudioSnapshotPayload
): RulePublishStatus {
  const pub = publishedSnapshot.rules.find((r) => r.ruleCode === draftRule.ruleCode);
  if (!pub) return "DRAFT_NEW";
  const same =
    pub.nameAr === draftRule.nameAr &&
    pub.descriptionAr === draftRule.descriptionAr &&
    pub.ruleType === draftRule.ruleType &&
    pub.severity === draftRule.severity &&
    pub.enabled === draftRule.enabled &&
    pub.priority === draftRule.priority &&
    pub.scope === draftRule.scope &&
    pub.userMessageAr === draftRule.userMessageAr &&
    JSON.stringify(pub.conditionTree) === JSON.stringify(draftRule.conditionTree) &&
    JSON.stringify(pub.actionDefinition) === JSON.stringify(draftRule.actionDefinition);
  return same ? "PUBLISHED" : "UNPUBLISHED_MODIFIED";
}

export function computeRulesOverviewKpis(params: {
  publishedSnapshot: RulesStudioSnapshotPayload;
  draftSnapshot: RulesStudioSnapshotPayload;
  draftRevision: number;
  testCases: RuleTestCase[];
  lastTestRun: RuleTestRun | null;
  catalogRef: RulesStudioCatalogRef;
}): RulesOverviewKpis {
  const {
    publishedSnapshot,
    draftSnapshot,
    draftRevision,
    testCases,
    lastTestRun,
    catalogRef,
  } = params;

  const activeDraftRulesCount = draftSnapshot.rules.filter((r) => r.enabled).length;
  const disabledDraftRulesCount = draftSnapshot.rules.filter((r) => !r.enabled).length;
  const modifiedInDraftCount = draftSnapshot.rules.filter(
    (r) => getRulePublishStatus(r, publishedSnapshot) !== "PUBLISHED"
  ).length;
  const mandatoryTestsCount = testCases.filter((t) => t.requiredForPublish).length;
  const testRunIsStale = !lastTestRun || lastTestRun.ruleDraftRevision !== draftRevision;
  const lastTestAllPassed = Boolean(
    lastTestRun && lastTestRun.failedCount === 0 && lastTestRun.errorCount === 0
  );

  const lastTestSummaryAr = !lastTestRun
    ? "لم تُشغّل بعد"
    : testRunIsStale
      ? `منتهية الصلاحية (${lastTestRun.passedCount}/${lastTestRun.totalCount})`
      : lastTestAllPassed
        ? `ناجحة (${lastTestRun.passedCount}/${lastTestRun.totalCount})`
        : `فشل ${lastTestRun.failedCount} من ${lastTestRun.totalCount}`;

  const conflicts = detectRuleConflictsAndValidationErrors(draftSnapshot, catalogRef);
  const blockingConflictsCount = conflicts.filter((c) => c.severity === "BLOCKING").length;

  return {
    publishedRulesCount: publishedSnapshot.rules.length,
    activeDraftRulesCount,
    disabledDraftRulesCount,
    modifiedInDraftCount,
    mandatoryTestsCount,
    lastTestSummaryAr,
    lastTestAllPassed,
    testRunIsStale,
    currentPublishedVersion: publishedSnapshot.versionCode,
    blockingConflictsCount,
  };
}

// ============================================================================
// 10. JSON EXPORT & IMPORT VALIDATION (SECTION 50 & SCENARIO 21)
// ============================================================================

export function buildRulesExportBundle(params: {
  publishedSnapshot: RulesStudioSnapshotPayload;
  draftSnapshot: RulesStudioSnapshotPayload;
  testCases: RuleTestCase[];
  versions: RulesStudioVersionDto[];
  auditEvents: RulesStudioAuditEventDto[];
  includesDraft: boolean;
  exportedAt?: string;
}): RulesExportBundle {
  const {
    publishedSnapshot,
    draftSnapshot,
    testCases,
    versions,
    auditEvents,
    includesDraft,
  } = params;
  return {
    schemaVersion: RULES_STUDIO_SCHEMA_VERSION,
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    publishedRulesVersion: publishedSnapshot.versionCode,
    linkedCatalogVersion: publishedSnapshot.linkedCatalogVersion,
    includesDraft,
    rules: includesDraft ? draftSnapshot.rules : publishedSnapshot.rules,
    ...(includesDraft ? { drafts: draftSnapshot } : {}),
    publishedSnapshot,
    testCases,
    stationConfigurations: includesDraft
      ? draftSnapshot.stationConfigurations
      : publishedSnapshot.stationConfigurations,
    stalePolicy: includesDraft
      ? draftSnapshot.stalePolicy
      : publishedSnapshot.stalePolicy,
    defectReasons: includesDraft
      ? draftSnapshot.defectReasons
      : publishedSnapshot.defectReasons,
    publicationHistory: versions.map((v) => ({
      versionCode: v.versionCode,
      previousVersionCode: v.previousVersionCode,
      linkedCatalogVersion: v.linkedCatalogVersion,
      status: v.status,
      summaryAr: v.summaryAr,
      publishedBy: v.publishedBy,
      publishedAt: v.publishedAt,
    })),
    auditEvents,
  };
}

export function validateRulesImportJson(
  rawJsonText: string,
  currentPublished: RulesStudioSnapshotPayload,
  currentDraft: RulesStudioSnapshotPayload,
  catalogRef: RulesStudioCatalogRef
): RulesImportValidationPreview {
  const emptyCounts = { rules: 0, testCases: 0, stations: 0, defectReasons: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return {
      valid: false,
      schemaVersion: null,
      sourceVersion: null,
      counts: emptyCounts,
      errors: ["صيغة JSON غير صالحة ولا يمكن تحليل الملف."],
      warnings: [],
      conflicts: [],
      duplicateRuleCodes: [],
      diffFromCurrentDraft: null,
      normalizedDraftSnapshot: null,
      normalizedTestCases: null,
    };
  }

  if (!parsed || typeof parsed !== "object") {
    return {
      valid: false,
      schemaVersion: null,
      sourceVersion: null,
      counts: emptyCounts,
      errors: ["محتوى الملف يجب أن يكون كائن JSON صالحاً."],
      warnings: [],
      conflicts: [],
      duplicateRuleCodes: [],
      diffFromCurrentDraft: null,
      normalizedDraftSnapshot: null,
      normalizedTestCases: null,
    };
  }

  const obj = parsed as Record<string, unknown>;
  const errors: string[] = [];
  const warnings: string[] = [];
  const conflicts: string[] = [];

  const schemaVersion = typeof obj.schemaVersion === "string" ? obj.schemaVersion : null;
  if (!schemaVersion) {
    errors.push("حقل schemaVersion مفقود من ملف الاستيراد.");
  } else if (schemaVersion !== RULES_STUDIO_SCHEMA_VERSION) {
    warnings.push(
      `إصدار المخطط (${schemaVersion}) يختلف عن الإصدار القياسي (${RULES_STUDIO_SCHEMA_VERSION}).`
    );
  }

  const candidateSnapshot =
    (obj.drafts as RulesStudioSnapshotPayload | undefined) ??
    (obj.publishedSnapshot as RulesStudioSnapshotPayload | undefined) ??
    ({
      versionCode: currentDraft.versionCode,
      linkedCatalogVersion:
        typeof obj.linkedCatalogVersion === "string"
          ? obj.linkedCatalogVersion
          : catalogRef.catalogVersion,
      rules: Array.isArray(obj.rules) ? (obj.rules as BusinessRule[]) : [],
      stationConfigurations: Array.isArray(obj.stationConfigurations)
        ? (obj.stationConfigurations as StationConfiguration[])
        : currentDraft.stationConfigurations,
      stalePolicy:
        obj.stalePolicy && typeof obj.stalePolicy === "object"
          ? (obj.stalePolicy as RulesStudioSnapshotPayload["stalePolicy"])
          : currentDraft.stalePolicy,
      defectReasons: Array.isArray(obj.defectReasons)
        ? (obj.defectReasons as QualityDefectReasonConfig[])
        : currentDraft.defectReasons,
      independentQcGateLocked: true,
    } satisfies RulesStudioSnapshotPayload);

  if (!Array.isArray(candidateSnapshot.rules) || candidateSnapshot.rules.length === 0) {
    errors.push("ملف الاستيراد لا يحتوي على أي قواعد صالحة داخل الحقل rules أو drafts.");
  }
  if (
    !Array.isArray(candidateSnapshot.stationConfigurations) ||
    candidateSnapshot.stationConfigurations.length !== 5
  ) {
    errors.push("يجب أن يتضمن ملف الاستيراد تعريفات المحطات الخمس بالضبط.");
  }
  if (!Array.isArray(candidateSnapshot.defectReasons)) {
    errors.push("قائمة أسباب رفض الجودة (defectReasons) مفقودة أو غير صالحة.");
  }

  // Check duplicate rule codes inside import file
  const seenCodes = new Set<string>();
  const duplicateRuleCodes: string[] = [];
  if (Array.isArray(candidateSnapshot.rules)) {
    for (const r of candidateSnapshot.rules) {
      if (!r || typeof r !== "object" || typeof r.ruleCode !== "string") {
        errors.push("توجد قاعدة تالفة بدون ruleCode صالح في الملف.");
        continue;
      }
      const code = r.ruleCode.trim().toUpperCase();
      if (seenCodes.has(code)) {
        duplicateRuleCodes.push(code);
        errors.push(`رمز القاعدة (${code}) مكرر داخل ملف الاستيراد.`);
      }
      seenCodes.add(code);
    }
  }

  const normalizedTestCases = Array.isArray(obj.testCases)
    ? (obj.testCases as RuleTestCase[]).filter(
        (tc) =>
          tc &&
          typeof tc === "object" &&
          typeof tc.testId === "string" &&
          typeof tc.nameAr === "string" &&
          tc.inputConfiguration &&
          typeof tc.inputConfiguration === "object"
      )
    : null;

  if (obj.testCases !== undefined && normalizedTestCases && normalizedTestCases.length !== (obj.testCases as unknown[]).length) {
    warnings.push("تم تجاهل بعض حالات الاختبار التالفة أثناء فحص الملف.");
  }

  const normalizedDraft: RulesStudioSnapshotPayload | null =
    errors.length === 0
      ? {
          ...structuredClone(candidateSnapshot),
          versionCode: currentDraft.versionCode,
          linkedCatalogVersion: catalogRef.catalogVersion,
          independentQcGateLocked: true,
        }
      : null;

  if (normalizedDraft) {
    const validationIssues = detectRuleConflictsAndValidationErrors(
      normalizedDraft,
      catalogRef
    );
    for (const iss of validationIssues) {
      if (iss.severity === "BLOCKING") {
        errors.push(`${iss.titleAr}: ${iss.explanationAr}`);
      } else {
        warnings.push(`${iss.titleAr}: ${iss.explanationAr}`);
      }
    }

    // Identify overlap with currently published rules (warn clearly, never silently overwrite published!)
    const publishedCodes = new Set(currentPublished.rules.map((r) => r.ruleCode));
    const overlapping = normalizedDraft.rules
      .map((r) => r.ruleCode)
      .filter((c) => publishedCodes.has(c));
    if (overlapping.length > 0) {
      conflicts.push(
        `يحتوي الملف على ${overlapping.length} قاعدة مطابقة لرموز منشورة حالياً (${overlapping.slice(0, 5).join("، ")}...) — سيتم تطبيقها داخل المسودة فقط دون استبدال الإصدار المنشور (${currentPublished.versionCode}) صامتاً.`
      );
    }
  }

  const diffFromCurrentDraft = normalizedDraft
    ? computeRulesStudioDiff(currentDraft, normalizedDraft, catalogRef)
    : null;

  return {
    valid: errors.length === 0 && normalizedDraft !== null,
    schemaVersion,
    sourceVersion:
      typeof obj.publishedRulesVersion === "string" ? obj.publishedRulesVersion : null,
    counts: {
      rules: Array.isArray(candidateSnapshot.rules) ? candidateSnapshot.rules.length : 0,
      testCases: normalizedTestCases?.length ?? 0,
      stations: Array.isArray(candidateSnapshot.stationConfigurations)
        ? candidateSnapshot.stationConfigurations.length
        : 0,
      defectReasons: Array.isArray(candidateSnapshot.defectReasons)
        ? candidateSnapshot.defectReasons.length
        : 0,
    },
    errors,
    warnings,
    conflicts,
    duplicateRuleCodes,
    diffFromCurrentDraft,
    normalizedDraftSnapshot: normalizedDraft,
    normalizedTestCases,
  };
}
