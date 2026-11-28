import { CPQ_LIMITS, getEffectiveLeafType } from "@/domain/cpq/config";
import {
  mapCpqArchitraveToCatalogCode,
  mapCpqFrameToCatalogCode,
  mapCpqLockToCatalogCode,
} from "@/domain/cpq/published-catalog-bridge";
import type {
  AccordionSectionId,
  CanvasHighlightPart,
  CpqOrderLine,
  ValidationMessage,
} from "@/domain/cpq/types";
import type { ProductionStationCode } from "@/domain/production-board/types";
import { DEFECT_REASON_CATALOG } from "@/domain/quality/config";
import type { DefectReasonDefinition } from "@/domain/quality/types";
import type { SandboxDoorConfig } from "@/domain/catalog-studio/types";
import { evaluateConditionGroup, interpolateRuleMessage } from "./engine";
import type {
  BusinessRule,
  ConditionGroup,
  QualityDefectReasonConfig,
  RuleCondition,
  RuleFieldKey,
  RulesStudioCatalogRef,
} from "./types";

/**
 * Live Published Rules Bridge (Screen 17 -> Screen 03 Configurator, Screen 04 Order Review, Screen 12 Quality).
 *
 * STRICT INVARIANT:
 * - Always built EXCLUSIVELY from the currently PUBLISHED `RULES-V*` snapshot.
 * - Unpublished edits in `RULES-V*-DRAFT` NEVER leak to Configurator or Quality.
 */

export interface PublishedRulesDimensionLimits {
  singleWidthMinMm: number;
  singleWidthMaxMm: number;
  singleWidthWarnAboveMm: number;
  heightMinMm: number;
  heightMaxMm: number;
  wallMinMm: number;
  wallMaxMm: number;
}

export interface PublishedRulesRuntimeContext {
  rulesVersion: string;
  linkedCatalogVersion: string;
  generatedAt: string;
  validationRules: BusinessRule[];
  dimensionLimits: PublishedRulesDimensionLimits;
  catalogRefLite: RulesStudioCatalogRef;
}

export interface PublishedRulesConsumerPayload {
  rulesVersion: string;
  linkedCatalogVersion: string;
  generatedAt: string;
  validationRules: BusinessRule[];
  defectReasons?: QualityDefectReasonConfig[];
}

function flattenGroupConditions(group: ConditionGroup): RuleCondition[] {
  const out: RuleCondition[] = [];
  for (const child of group.children) {
    if (child.kind === "condition") out.push(child);
    else out.push(...flattenGroupConditions(child));
  }
  return out;
}

/**
 * Extracts single-leaf dimension limits dynamically from published active NUMERIC_RANGE rules
 * (R-RNG-01 width, R-RNG-02 height, R-RNG-03 wall thickness, R-RNG-04 width warning),
 * falling back cleanly to static CPQ_LIMITS whenever a bound isn't defined.
 */
export function extractDimensionLimitsFromPublishedRules(
  rules: BusinessRule[]
): PublishedRulesDimensionLimits {
  const limits: PublishedRulesDimensionLimits = {
    singleWidthMinMm: CPQ_LIMITS.openingWidthMm.min,
    singleWidthMaxMm: CPQ_LIMITS.openingWidthMm.max,
    singleWidthWarnAboveMm: CPQ_LIMITS.openingWidthMm.warnAbove,
    heightMinMm: CPQ_LIMITS.openingHeightMm.min,
    heightMaxMm: CPQ_LIMITS.openingHeightMm.max,
    wallMinMm: CPQ_LIMITS.wallThicknessMm.min,
    wallMaxMm: CPQ_LIMITS.wallThicknessMm.max,
  };

  for (const rule of rules) {
    if (!rule.enabled || rule.ruleType !== "NUMERIC_RANGE") continue;
    const conds = flattenGroupConditions(rule.conditionTree);

    if (rule.severity === "BLOCKER") {
      for (const c of conds) {
        const val = Number(c.value);
        if (!Number.isFinite(val)) continue;
        if (c.field === "widthMm") {
          if (c.operator === "lt") limits.singleWidthMinMm = val;
          else if (c.operator === "lte") limits.singleWidthMinMm = val + 1;
          else if (c.operator === "gt") limits.singleWidthMaxMm = val;
          else if (c.operator === "gte") limits.singleWidthMaxMm = val - 1;
        } else if (c.field === "heightMm") {
          if (c.operator === "lt") limits.heightMinMm = val;
          else if (c.operator === "lte") limits.heightMinMm = val + 1;
          else if (c.operator === "gt") limits.heightMaxMm = val;
          else if (c.operator === "gte") limits.heightMaxMm = val - 1;
        } else if (c.field === "wallThicknessMm") {
          if (c.operator === "lt") limits.wallMinMm = Math.max(1, val);
          else if (c.operator === "lte") limits.wallMinMm = Math.max(1, val + 1);
          else if (c.operator === "gt") limits.wallMaxMm = val;
          else if (c.operator === "gte") limits.wallMaxMm = val - 1;
        }
      }
    } else if (rule.severity === "WARNING") {
      for (const c of conds) {
        const val = Number(c.value);
        if (!Number.isFinite(val)) continue;
        if (c.field === "widthMm" && (c.operator === "gt" || c.operator === "gte")) {
          limits.singleWidthWarnAboveMm = c.operator === "gt" ? val : val - 1;
        }
      }
    }
  }

  return limits;
}

export function buildPublishedRulesRuntimeContext(
  payload: PublishedRulesConsumerPayload,
  catalogRefLite: RulesStudioCatalogRef
): PublishedRulesRuntimeContext {
  const activeValidationRules = payload.validationRules.filter(
    (r) =>
      r.enabled &&
      (r.ruleType === "NUMERIC_RANGE" || r.ruleType === "COMPATIBILITY")
  );

  return {
    rulesVersion: payload.rulesVersion,
    linkedCatalogVersion: payload.linkedCatalogVersion,
    generatedAt: payload.generatedAt,
    validationRules: activeValidationRules,
    dimensionLimits: extractDimensionLimitsFromPublishedRules(activeValidationRules),
    catalogRefLite,
  };
}

function mapCpqLineToSandboxConfig(line: CpqOrderLine): SandboxDoorConfig {
  const cfg = line.configuration;
  return {
    modelCode: cfg.model,
    finishCode: cfg.color,
    widthMm: cfg.openingWidthMm,
    heightMm: cfg.openingHeightMm,
    wallThicknessMm: cfg.wallThicknessMm,
    openingDirection: `${cfg.hingeSide}_${cfg.swingDirection}` as SandboxDoorConfig["openingDirection"],
    lockCode: mapCpqLockToCatalogCode(cfg.lockType),
    frameCode: mapCpqFrameToCatalogCode(cfg.frameOption, cfg.wallThicknessMm),
    architraveCode: mapCpqArchitraveToCatalogCode(cfg.architraveOption),
    doorCount: Math.max(1, line.quantity || 1),
    usePublishedSource: true,
  };
}

function mapRuleFieldToCpqUiMeta(fields: RuleFieldKey[]): {
  fieldId: string;
  accordionSection: AccordionSectionId;
  canvasZone?: CanvasHighlightPart;
} {
  const primary = fields[0];
  switch (primary) {
    case "finishCode":
      return { fieldId: "cpq-field-color", accordionSection: "color", canvasZone: "finish" };
    case "modelCode":
      return { fieldId: "cpq-field-model", accordionSection: "model", canvasZone: "leaf" };
    case "widthMm":
      return { fieldId: "cpq-field-width", accordionSection: "dimensions", canvasZone: "width" };
    case "heightMm":
      return { fieldId: "cpq-field-height", accordionSection: "dimensions", canvasZone: "height" };
    case "wallThicknessMm":
      return { fieldId: "cpq-field-wall", accordionSection: "dimensions", canvasZone: "wall" };
    case "openingDirection":
      return { fieldId: "cpq-field-swing", accordionSection: "swing" };
    case "lockCode":
      return { fieldId: "cpq-field-lock", accordionSection: "lock", canvasZone: "lock" };
    case "frameCode":
    case "architraveCode":
      return { fieldId: "cpq-field-frame", accordionSection: "frame", canvasZone: "frame" };
    case "doorCount":
      return { fieldId: "cpq-field-quantity", accordionSection: "quantity" };
    default:
      return { fieldId: "cpq-field-model", accordionSection: "model" };
  }
}

export interface EvaluatedCpqPublishedRulesResult {
  rulesVersion: string;
  dimensionLimits: PublishedRulesDimensionLimits;
  /** Rendered message overrides for core built-in rules (e.g. R-RNG-01..04, R-CMP-01) */
  coreMessageByRuleCode: Record<string, string>;
  /** Triggered custom or informational published rules that aren't already represented by static built-in cards */
  extraMessages: ValidationMessage[];
  /** Whether any published COMPATIBILITY blocker triggered (including newly added rules!) */
  compatibilityBlockerTriggered: boolean;
  compatibilityBlockerRuleCode: string | null;
  compatibilityBlockerMessageAr: string | null;
}

const CORE_BUILTIN_RULE_CODES = new Set([
  "R-RNG-01",
  "R-RNG-02",
  "R-RNG-03",
  "R-RNG-04",
  "R-CMP-01",
]);

/**
 * Evaluates all published active Screen 17 validation rules (NUMERIC_RANGE & COMPATIBILITY)
 * against a live Screen 03 CPQ Order Line using the exact same zero-eval condition evaluator!
 */
export function evaluatePublishedRulesForCpqLine(
  line: CpqOrderLine,
  publishedRules: PublishedRulesRuntimeContext
): EvaluatedCpqPublishedRulesResult {
  const sandboxCfg = mapCpqLineToSandboxConfig(line);
  const isDoubleLeaf = getEffectiveLeafType(line.configuration) === "double";

  const coreMessageByRuleCode: Record<string, string> = {};
  const extraMessages: ValidationMessage[] = [];
  let compatibilityBlockerTriggered = false;
  let compatibilityBlockerRuleCode: string | null = null;
  let compatibilityBlockerMessageAr: string | null = null;

  const sortedRules = [...publishedRules.validationRules].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.ruleCode.localeCompare(b.ruleCode);
  });

  for (const rule of sortedRules) {
    if (!rule.enabled) continue;
    // Double-leaf doors have their own 1200-1800mm width envelope — do not apply single-leaf R-RNG-01/R-RNG-04 directly
    if (isDoubleLeaf && (rule.ruleCode === "R-RNG-01" || rule.ruleCode === "R-RNG-04")) {
      continue;
    }

    const missing = new Set<RuleFieldKey>();
    const trace = evaluateConditionGroup(
      rule.conditionTree,
      sandboxCfg,
      [],
      publishedRules.catalogRefLite,
      missing
    );

    if (trace.outcome !== "TRUE") continue;

    const renderedMsg = interpolateRuleMessage(
      rule.userMessageAr,
      sandboxCfg,
      publishedRules.catalogRefLite
    );

    if (CORE_BUILTIN_RULE_CODES.has(rule.ruleCode)) {
      coreMessageByRuleCode[rule.ruleCode] = renderedMsg;
      if (rule.ruleCode === "R-CMP-01" && rule.severity === "BLOCKER") {
        compatibilityBlockerTriggered = true;
        compatibilityBlockerRuleCode = rule.ruleCode;
        compatibilityBlockerMessageAr = renderedMsg;
      }
      continue;
    }

    // Track if a newly published custom compatibility blocker triggered
    if (rule.ruleType === "COMPATIBILITY" && rule.severity === "BLOCKER") {
      if (!compatibilityBlockerTriggered) {
        compatibilityBlockerTriggered = true;
        compatibilityBlockerRuleCode = rule.ruleCode;
        compatibilityBlockerMessageAr = renderedMsg;
      }
    }

    const uiMeta = mapRuleFieldToCpqUiMeta(rule.actionDefinition.affectedFields);
    const severity: ValidationMessage["severity"] =
      rule.severity === "BLOCKER"
        ? "blocking"
        : rule.severity === "WARNING"
          ? "warning"
          : "info";

    extraMessages.push({
      id: `${line.lineId}-pub-rule-${rule.ruleCode}`,
      code: `PUBLISHED_RULE_${rule.ruleCode}`,
      severity,
      fieldId: uiMeta.fieldId,
      accordionSection: uiMeta.accordionSection,
      canvasZone: uiMeta.canvasZone,
      titleAr: `${rule.nameAr} (${rule.ruleCode} · ${publishedRules.rulesVersion})`,
      reasonAr: renderedMsg || rule.descriptionAr,
      suggestionAr:
        severity === "blocking"
          ? "عدّل المواصفات بما يتوافق مع القاعدة المنشورة أو راجع مدير المصنع."
          : severity === "warning"
            ? "راجع التنبيه الموضح من محرك القواعد قبل الإرسال للاعتماد."
            : `إرشاد تلقائي من محرك القواعد المنشور (${publishedRules.rulesVersion}).`,
    });
  }

  return {
    rulesVersion: publishedRules.rulesVersion,
    dimensionLimits: publishedRules.dimensionLimits,
    coreMessageByRuleCode,
    extraMessages,
    compatibilityBlockerTriggered,
    compatibilityBlockerRuleCode,
    compatibilityBlockerMessageAr,
  };
}

/**
 * Merges Screen 17's PUBLISHED Quality Defect Reasons into Screen 12's Defect Reason Catalog.
 *
 * - Updates matching `reasonCode` labels & separate `suggestedResponsibleStation` / `suggestedReturnStation` live.
 * - Appends any newly created active defect reasons published in Screen 17.
 * - Excludes reasons explicitly set to `INACTIVE` in Screen 17 from new-defect selection lists
 *   (while `allReasonsMap` preserves every code for rendering historical inspection reports!).
 */
export function mergePublishedDefectReasonsForQuality(
  publishedDefectReasons?: QualityDefectReasonConfig[] | null
): {
  activeCatalog: DefectReasonDefinition[];
  allReasonsMap: Record<string, DefectReasonDefinition>;
} {
  if (!publishedDefectReasons || publishedDefectReasons.length === 0) {
    return {
      activeCatalog: [...DEFECT_REASON_CATALOG],
      allReasonsMap: Object.fromEntries(
        DEFECT_REASON_CATALOG.map((r) => [r.reasonCode, r])
      ),
    };
  }

  const publishedByCode = new Map(
    publishedDefectReasons.map((r) => [r.reasonCode.toUpperCase(), r])
  );

  const activeCatalog: DefectReasonDefinition[] = [];
  const allReasonsMap: Record<string, DefectReasonDefinition> = {};

  // 1. Update or retain canonical Screen 12 catalog entries
  for (const base of DEFECT_REASON_CATALOG) {
    const pub = publishedByCode.get(base.reasonCode.toUpperCase());
    if (!pub) {
      activeCatalog.push(base);
      allReasonsMap[base.reasonCode] = base;
      continue;
    }

    const merged: DefectReasonDefinition = {
      ...base,
      checkType: pub.checklistCategory,
      labelAr: pub.nameAr.trim() || base.labelAr,
      suggestedResponsibleStation:
        pub.suggestedResponsibleStationCode as ProductionStationCode,
      suggestedReturnStation:
        pub.suggestedReworkStartStationCode as ProductionStationCode,
    };
    allReasonsMap[merged.reasonCode] = merged;
    if (pub.activeStatus === "ACTIVE") {
      activeCatalog.push(merged);
    }
  }

  // 2. Append any newly published custom defect reasons from Screen 17
  for (const pub of publishedDefectReasons) {
    const code = pub.reasonCode.toUpperCase();
    if (allReasonsMap[code]) continue;
    const added: DefectReasonDefinition = {
      reasonCode: code,
      checkType: pub.checklistCategory,
      labelAr: pub.nameAr.trim() || code,
      suggestedResponsibleStation:
        pub.suggestedResponsibleStationCode as ProductionStationCode,
      suggestedReturnStation:
        pub.suggestedReworkStartStationCode as ProductionStationCode,
    };
    allReasonsMap[code] = added;
    if (pub.activeStatus === "ACTIVE") {
      activeCatalog.push(added);
    }
  }

  return { activeCatalog, allReasonsMap };
}
