"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Info,
  Layers,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  ALLOWED_FORMULA_FUNCTIONS,
  ALLOWED_FORMULA_VARIABLES,
  OPENING_DIRECTION_LABELS,
} from "@/domain/catalog-studio/config";
import type { CatalogStation5Code, SandboxDoorConfig } from "@/domain/catalog-studio/types";
import {
  CANONICAL_RULES_STATIONS,
  MESSAGE_DYNAMIC_TOKENS,
  PRICING_SLOT_OPTIONS,
  RULE_ACTION_LABELS_AR,
  RULE_FIELD_DEFINITIONS,
  RULE_FIELD_MAP,
  RULE_OPERATOR_META,
  RULE_SCOPE_LABELS_AR,
  RULE_SEVERITY_META,
  RULE_TYPE_META,
  STATION_CODE_TO_NAME_AR,
} from "@/domain/rules-studio/config";
import {
  describeConditionGroupArabic,
  interpolateRuleMessage,
  validateSingleRuleDefinition,
} from "@/domain/rules-studio/engine";
import type {
  BusinessRule,
  BusinessRuleSeverity,
  BusinessRuleType,
  ConditionGroup,
  LogicalOperator,
  RuleActionType,
  RuleCondition,
  RuleConditionOperator,
  RuleFieldKey,
  RuleScopeKey,
  RulesStudioCatalogRef,
} from "@/domain/rules-studio/types";

interface VisualRuleBuilderModalProps {
  open: boolean;
  rule: BusinessRule | null;
  isNew: boolean;
  readOnly: boolean;
  allDraftRules: BusinessRule[];
  catalogRef: RulesStudioCatalogRef;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (rule: BusinessRule, reasonAr: string) => Promise<void>;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function defaultValueForField(
  field: RuleFieldKey,
  operator: RuleConditionOperator,
  catalogRef: RulesStudioCatalogRef
): RuleCondition["value"] {
  const def = RULE_FIELD_MAP[field];
  if (def.dataType === "number") {
    if (operator === "between") {
      if (field === "widthMm") return [600, 1200];
      if (field === "heightMm") return [1900, 2600];
      if (field === "wallThicknessMm") return [80, 250];
      return [1, 100];
    }
    if (field === "widthMm") return 1200;
    if (field === "heightMm") return 2600;
    if (field === "wallThicknessMm") return 250;
    if (field === "doorCount") return 1;
    return 15;
  }

  let firstVal = "FLAT";
  if (field === "modelCode") firstVal = catalogRef.models[0]?.code ?? "GLASS-S";
  else if (field === "finishCode") firstVal = catalogRef.finishes[0]?.code ?? "dark_walnut";
  else if (field === "lockCode") firstVal = catalogRef.locks[0]?.code ?? "LOCK-STD";
  else if (field === "frameCode")
    firstVal =
      catalogRef.framesAndTrims.find((ft) => ft.itemKind === "FRAME")?.code ?? "FRM-STD";
  else if (field === "architraveCode")
    firstVal =
      catalogRef.framesAndTrims.find((ft) => ft.itemKind === "ARCHITRAVE")?.code ??
      "TRM-BOTH";
  else if (field === "openingDirection") firstVal = "right_push";
  else if (field === "stationCode") firstVal = "CUTTING";

  return operator === "in" || operator === "not_in" ? [firstVal] : firstVal;
}

function getEnumOptionsForField(
  field: RuleFieldKey,
  catalogRef: RulesStudioCatalogRef
): Array<{ value: string; labelAr: string }> {
  switch (field) {
    case "modelCode":
      return catalogRef.models.map((m) => ({
        value: m.code,
        labelAr: `${m.nameAr} (${m.code})`,
      }));
    case "finishCode":
      return catalogRef.finishes.map((f) => ({
        value: f.code,
        labelAr: `${f.nameAr} (${f.sku})`,
      }));
    case "lockCode":
      return catalogRef.locks.map((l) => ({
        value: l.code,
        labelAr: `${l.nameAr} (${l.code})`,
      }));
    case "frameCode":
      return catalogRef.framesAndTrims
        .filter((ft) => ft.itemKind === "FRAME")
        .map((ft) => ({ value: ft.code, labelAr: `${ft.nameAr} (${ft.code})` }));
    case "architraveCode":
      return catalogRef.framesAndTrims
        .filter((ft) => ft.itemKind === "ARCHITRAVE")
        .map((ft) => ({ value: ft.code, labelAr: `${ft.nameAr} (${ft.code})` }));
    case "openingDirection":
      return Object.entries(OPENING_DIRECTION_LABELS).map(([k, v]) => ({
        value: k,
        labelAr: v.labelAr,
      }));
    case "stationCode":
      return CANONICAL_RULES_STATIONS.map((s) => ({
        value: s.stationCode,
        labelAr: `${s.stationNameAr} (${s.stationCode})`,
      }));
    default:
      return [];
  }
}

export function createBlankRuleDraft(
  existingRules: BusinessRule[],
  ruleType: BusinessRuleType = "COMPATIBILITY",
  catalogRef?: RulesStudioCatalogRef
): BusinessRule {
  const prefix = RULE_TYPE_META[ruleType].codePrefix;
  let n = existingRules.filter((r) => r.ruleCode.startsWith(prefix)).length + 1;
  let code = `${prefix}-${String(n).padStart(2, "0")}`;
  const existingSet = new Set(existingRules.map((r) => r.ruleCode.toUpperCase()));
  while (existingSet.has(code)) {
    n += 1;
    code = `${prefix}-${String(n).padStart(2, "0")}`;
  }

  const defaultAction = RULE_TYPE_META[ruleType].allowedActions[0]!;
  const nowIso = new Date().toISOString();

  if (ruleType === "COMPATIBILITY") {
    return {
      ruleId: makeId("rule"),
      ruleCode: code,
      nameAr: "قاعدة توافق جديدة",
      descriptionAr: "تحقق من توافق الموديل مع اللون المختار.",
      ruleType: "COMPATIBILITY",
      severity: "BLOCKER",
      enabled: true,
      priority: 30,
      scope: "FINISH_OPTIONS",
      relatedModelCodes: ["GLASS-S"],
      relatedStationCodes: ["CLADDING"],
      conditionTree: {
        kind: "group",
        groupId: makeId("grp"),
        logicalOperator: "AND",
        children: [
          {
            kind: "condition",
            conditionId: makeId("cond"),
            field: "modelCode",
            operator: "eq",
            value: "GLASS-S",
            dataType: "enum",
          },
          {
            kind: "condition",
            conditionId: makeId("cond"),
            field: "finishCode",
            operator: "eq",
            value: "dark_walnut",
            dataType: "enum",
          },
        ],
      },
      actionDefinition: {
        actionType: "BLOCK_CONFIGURATION",
        affectedFields: ["modelCode", "finishCode"],
        parameters: {},
      },
      userMessageAr:
        "لون {{finishName}} غير متوافق مع موديل {{modelName}}. يرجى اختيار لون آخر.",
      version: "RULES-V3-DRAFT",
      historicallyPublished: false,
      lastModifiedBy: "م. عبدالكريم السديري",
      lastModifiedAt: nowIso,
    };
  }

  return {
    ruleId: makeId("rule"),
    ruleCode: code,
    nameAr: `قاعدة ${RULE_TYPE_META[ruleType].labelAr} جديدة`,
    descriptionAr: "",
    ruleType,
    severity: ruleType === "NUMERIC_RANGE" ? "BLOCKER" : "INFO",
    enabled: true,
    priority: 50,
    scope:
      ruleType === "MATERIAL_BOM"
        ? "BOM_MATERIALS"
        : ruleType === "PRICING"
          ? "PRICING"
          : ruleType === "ROUTING"
            ? "PRODUCTION_ROUTING"
            : "ALL_MODELS",
    relatedModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
    relatedStationCodes: [],
    conditionTree: {
      kind: "group",
      groupId: makeId("grp"),
      logicalOperator: "AND",
      children: [
        {
          kind: "condition",
          conditionId: makeId("cond"),
          field: ruleType === "NUMERIC_RANGE" ? "widthMm" : "modelCode",
          operator: ruleType === "NUMERIC_RANGE" ? "gt" : "eq",
          value: ruleType === "NUMERIC_RANGE" ? 1200 : "FLAT",
          dataType: ruleType === "NUMERIC_RANGE" ? "number" : "enum",
        },
      ],
    },
    actionDefinition: {
      actionType: defaultAction,
      affectedFields: [ruleType === "NUMERIC_RANGE" ? "widthMm" : "modelCode"],
      parameters:
        ruleType === "MATERIAL_BOM"
          ? {
              materialId: catalogRef?.materials[0]?.id ?? "MAT-LOCK-001",
              formula: "1 * door_count",
              wasteRate: 0,
              formulaIncludesWaste: false,
              roundingPolicy: "CEIL_INTEGER",
            }
          : ruleType === "PRICING"
            ? {
                amountHalala: 5000,
                pricingSlot: "CUSTOM_SURCHARGE",
                pricingLabelAr: "إضافة تسعير مخصصة",
              }
            : ruleType === "ROUTING"
              ? {
                  routingSequence: [
                    "CLADDING",
                    "CUTTING",
                    "AUTO_LINE",
                    "FRAMES",
                    "PACKAGING",
                  ],
                }
              : {},
    },
    userMessageAr:
      ruleType === "NUMERIC_RANGE"
        ? "قيمة {{widthMm}} مم تتجاوز الحد المسموح به."
        : "تطبيق قاعدة {{modelName}} تلقائياً.",
    version: "RULES-V3-DRAFT",
    historicallyPublished: false,
    lastModifiedBy: "م. عبدالكريم السديري",
    lastModifiedAt: nowIso,
  };
}

export function VisualRuleBuilderModal({
  open,
  rule,
  isNew,
  readOnly,
  allDraftRules,
  catalogRef,
  darkMode,
  busy,
  onClose,
  onSave,
}: VisualRuleBuilderModalProps) {
  const [form, setForm] = useState<BusinessRule>(() =>
    rule ? structuredClone(rule) : createBlankRuleDraft(allDraftRules, "COMPATIBILITY", catalogRef)
  );
  const [initialJson, setInitialJson] = useState("");
  const [editReasonAr, setEditReasonAr] = useState("");
  const [confirmUnsavedOpen, setConfirmUnsavedOpen] = useState(false);

  // Sample config used purely for live Customer Message Preview
  const [previewSample, setPreviewSample] = useState<Partial<SandboxDoorConfig>>({
    modelCode: "GLASS-S",
    finishCode: "dark_walnut",
    widthMm: 1300,
    heightMm: 2100,
    wallThicknessMm: 150,
    lockCode: "LOCK-SPEC",
    openingDirection: "right_push",
    doorCount: 20,
  });

  useEffect(() => {
    if (!open) return;
    const base = rule
      ? structuredClone(rule)
      : createBlankRuleDraft(allDraftRules, "COMPATIBILITY", catalogRef);
    setForm(base);
    setInitialJson(JSON.stringify(base));
    setEditReasonAr(base.editReasonAr ?? "");
    setConfirmUnsavedOpen(false);
    // Align preview sample with condition values if present!
    const firstModel = base.conditionTree.children.find(
      (c): c is RuleCondition => c.kind === "condition" && c.field === "modelCode"
    );
    const firstFinish = base.conditionTree.children.find(
      (c): c is RuleCondition => c.kind === "condition" && c.field === "finishCode"
    );
    setPreviewSample((prev) => ({
      ...prev,
      modelCode:
        typeof firstModel?.value === "string"
          ? firstModel.value
          : prev.modelCode ?? "GLASS-S",
      finishCode:
        typeof firstFinish?.value === "string"
          ? firstFinish.value
          : prev.finishCode ?? "dark_walnut",
    }));
  }, [open, rule, allDraftRules, catalogRef]);

  const isDirty = useMemo(
    () => !readOnly && initialJson !== "" && JSON.stringify(form) !== initialJson,
    [form, initialJson, readOnly]
  );

  // Escape key closes modal with Unsaved Changes Guard
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (confirmUnsavedOpen) {
          setConfirmUnsavedOpen(false);
        } else if (isDirty) {
          setConfirmUnsavedOpen(true);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, isDirty, confirmUnsavedOpen, onClose]);

  const validationIssues = useMemo(
    () => validateSingleRuleDefinition(form, allDraftRules, catalogRef),
    [form, allDraftRules, catalogRef]
  );
  const blockingIssues = validationIssues.filter((i) => i.severity === "BLOCKING");

  const renderedPreviewMessage = useMemo(
    () => interpolateRuleMessage(form.userMessageAr, previewSample, catalogRef),
    [form.userMessageAr, previewSample, catalogRef]
  );

  const readableRuleSummary = useMemo(
    () => describeConditionGroupArabic(form.conditionTree, catalogRef),
    [form.conditionTree, catalogRef]
  );

  if (!open) return null;

  const surfaceCls = darkMode
    ? "bg-[#1C1815] text-[#F5EFE8] border-[#383029]"
    : "bg-white text-[#171412] border-[#E3D9CB]";
  const subCardCls = darkMode
    ? "bg-[#241F1B] border-[#3B332C]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";
  const inputCls = darkMode
    ? "bg-[#161311] border-[#423830] text-[#F5EFE8] focus:border-[#D19A5E]"
    : "bg-white border-[#D9CEBE] text-[#171412] focus:border-[#0E6B4E]";

  const handleRequestClose = () => {
    if (isDirty) {
      setConfirmUnsavedOpen(true);
    } else {
      onClose();
    }
  };

  const handleRuleTypeChange = (nextType: BusinessRuleType) => {
    const allowed = RULE_TYPE_META[nextType].allowedActions;
    const nextAction = allowed.includes(form.actionDefinition.actionType)
      ? form.actionDefinition.actionType
      : allowed[0]!;
    setForm((prev) => ({
      ...prev,
      ruleType: nextType,
      actionDefinition: {
        actionType: nextAction,
        affectedFields: prev.actionDefinition.affectedFields,
        parameters:
          nextType === "MATERIAL_BOM"
            ? {
                materialId: catalogRef.materials[0]?.id ?? "MAT-LOCK-001",
                formula: "1 * door_count",
                wasteRate: 0,
                formulaIncludesWaste: false,
                roundingPolicy: "CEIL_INTEGER",
              }
            : nextType === "PRICING"
              ? {
                  amountHalala: 5000,
                  pricingSlot: "CUSTOM_SURCHARGE",
                  pricingLabelAr: prev.nameAr,
                }
              : nextType === "ROUTING"
                ? {
                    routingSequence: [
                      "CLADDING",
                      "CUTTING",
                      "AUTO_LINE",
                      "FRAMES",
                      "PACKAGING",
                    ],
                  }
                : {},
      },
    }));
  };

  // Recursive immutable group updater
  const updateGroupById = (
    node: ConditionGroup,
    targetGroupId: string,
    updater: (g: ConditionGroup) => ConditionGroup
  ): ConditionGroup => {
    if (node.groupId === targetGroupId) return updater(node);
    return {
      ...node,
      children: node.children.map((ch) =>
        ch.kind === "group" ? updateGroupById(ch, targetGroupId, updater) : ch
      ),
    };
  };

  const renderGroupEditor = (group: ConditionGroup, depth: number) => {
    return (
      <div
        key={group.groupId}
        className={`rounded-xl border p-3 space-y-2.5 ${
          depth === 0
            ? subCardCls
            : darkMode
              ? "border-[#5C4630] bg-[#1F1A16]"
              : "border-[#D6B892] bg-[#FCF7F0]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#99612B] dark:text-[#D19A5E]">
              {depth === 0 ? "إذا تحققت الشروط التالية:" : "مجموعة شروط فرعية (أقواس):"}
            </span>
            <div className="inline-flex rounded-lg border border-[#D9CEBE] dark:border-[#423830] overflow-hidden text-xs font-bold">
              {(["AND", "OR"] as LogicalOperator[]).map((op) => (
                <button
                  key={op}
                  type="button"
                  disabled={readOnly}
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      conditionTree: updateGroupById(
                        prev.conditionTree,
                        group.groupId,
                        (g) => ({ ...g, logicalOperator: op })
                      ),
                    }))
                  }
                  className={`px-2.5 py-1 transition ${
                    group.logicalOperator === op
                      ? "bg-[#0E6B4E] text-white"
                      : darkMode
                        ? "bg-[#1A1614] text-[#C5B9AB]"
                        : "bg-white text-[#5C534B]"
                  }`}
                >
                  {op === "AND" ? "و (AND)" : "أو (OR)"}
                </button>
              ))}
            </div>
          </div>

          {!readOnly && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid={`add-condition-${depth}`}
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    conditionTree: updateGroupById(
                      prev.conditionTree,
                      group.groupId,
                      (g) => ({
                        ...g,
                        children: [
                          ...g.children,
                          {
                            kind: "condition",
                            conditionId: makeId("cond"),
                            field: "finishCode",
                            operator: "eq",
                            value: defaultValueForField("finishCode", "eq", catalogRef),
                            dataType: "enum",
                          },
                        ],
                      })
                    ),
                  }))
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[#0E6B4E]/40 bg-[#0E6B4E]/10 px-2.5 py-1 text-xs font-bold text-[#0E6B4E] dark:text-emerald-300 hover:bg-[#0E6B4E]/20"
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة شرط
              </button>

              {depth < 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      conditionTree: updateGroupById(
                        prev.conditionTree,
                        group.groupId,
                        (g) => ({
                          ...g,
                          children: [
                            ...g.children,
                            {
                              kind: "group",
                              groupId: makeId("grp"),
                              logicalOperator: "OR",
                              children: [
                                {
                                  kind: "condition",
                                  conditionId: makeId("cond"),
                                  field: "widthMm",
                                  operator: "gt",
                                  value: 1000,
                                  dataType: "number",
                                },
                              ],
                            },
                          ],
                        })
                      ),
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-2.5 py-1 text-xs font-bold text-[#99612B] dark:text-[#E6C093]"
                >
                  <Layers className="h-3.5 w-3.5" />
                  مجموعة أقواس
                </button>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2">
          {group.children.map((child, idx) => (
            <div key={child.kind === "condition" ? child.conditionId : child.groupId}>
              {idx > 0 && (
                <div className="my-1.5 flex items-center gap-2">
                  <span className="rounded-md bg-[#0E6B4E]/15 px-2 py-0.5 text-[11px] font-bold text-[#0E6B4E] dark:text-emerald-300">
                    {group.logicalOperator === "AND" ? "و (AND)" : "أو (OR)"}
                  </span>
                  <div className="h-px flex-1 bg-[#E3D9CB] dark:bg-[#3A322B]" />
                </div>
              )}

              {child.kind === "group" ? (
                <div className="relative">
                  {renderGroupEditor(child, depth + 1)}
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label="حذف المجموعة الفرعية"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          conditionTree: updateGroupById(
                            prev.conditionTree,
                            group.groupId,
                            (g) => ({
                              ...g,
                              children: g.children.filter(
                                (item) =>
                                  item.kind !== "group" ||
                                  item.groupId !== child.groupId
                              ),
                            })
                          ),
                        }))
                      }
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      حذف المجموعة الفرعية
                    </button>
                  )}
                </div>
              ) : (
                (() => {
                  const fDef = RULE_FIELD_MAP[child.field] ?? RULE_FIELD_DEFINITIONS[0]!;
                  const enumOpts = getEnumOptionsForField(child.field, catalogRef);
                  const updateThisCond = (patch: Partial<RuleCondition>) => {
                    setForm((prev) => ({
                      ...prev,
                      conditionTree: updateGroupById(
                        prev.conditionTree,
                        group.groupId,
                        (g) => ({
                          ...g,
                          children: g.children.map((item) =>
                            item.kind === "condition" &&
                            item.conditionId === child.conditionId
                              ? { ...item, ...patch }
                              : item
                          ),
                        })
                      ),
                    }));
                  };

                  return (
                    <div
                      className={`grid grid-cols-1 gap-2 rounded-xl border p-2.5 sm:grid-cols-12 sm:items-center ${
                        darkMode
                          ? "border-[#383029] bg-[#181412]"
                          : "border-[#E3D9CB] bg-white"
                      }`}
                    >
                      {/* Field */}
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-[#B5A99B]">
                          الحقل
                        </label>
                        <select
                          disabled={readOnly}
                          value={child.field}
                          onChange={(e) => {
                            const nextField = e.target.value as RuleFieldKey;
                            const nextDef = RULE_FIELD_MAP[nextField];
                            const nextOp = nextDef.allowedOperators[0]!;
                            updateThisCond({
                              field: nextField,
                              dataType: nextDef.dataType,
                              operator: nextOp,
                              value: defaultValueForField(nextField, nextOp, catalogRef),
                            });
                          }}
                          className={`w-full rounded-lg border px-2.5 py-2 text-xs font-semibold outline-none ${inputCls}`}
                        >
                          {RULE_FIELD_DEFINITIONS.map((fd) => (
                            <option key={fd.field} value={fd.field}>
                              {fd.labelAr} ({fd.dataType === "number" ? "رقمي" : "قائمة كتالوج"})
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Operator */}
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-[#B5A99B]">
                          معامل المقارنة
                        </label>
                        <select
                          disabled={readOnly}
                          value={child.operator}
                          onChange={(e) => {
                            const nextOp = e.target.value as RuleConditionOperator;
                            updateThisCond({
                              operator: nextOp,
                              value: defaultValueForField(child.field, nextOp, catalogRef),
                            });
                          }}
                          className={`w-full rounded-lg border px-2.5 py-2 text-xs font-semibold outline-none ${inputCls}`}
                        >
                          {fDef.allowedOperators.map((op) => (
                            <option key={op} value={op}>
                              {RULE_OPERATOR_META[op].labelAr} ({RULE_OPERATOR_META[op].symbol})
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Value */}
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[11px] font-semibold text-[#5C534B] dark:text-[#B5A99B]">
                          القيمة {fDef.unitAr ? `(${fDef.unitAr})` : ""}
                        </label>
                        {fDef.dataType === "number" ? (
                          child.operator === "between" ? (
                            <div className="flex items-center gap-1.5" dir="ltr">
                              <input
                                type="number"
                                disabled={readOnly}
                                value={Array.isArray(child.value) ? Number(child.value[0] ?? 0) : 0}
                                onChange={(e) => {
                                  const high = Array.isArray(child.value)
                                    ? Number(child.value[1] ?? 1200)
                                    : 1200;
                                  updateThisCond({
                                    value: [Number(e.target.value), high],
                                  });
                                }}
                                className={`w-full rounded-lg border px-2 py-2 font-mono text-xs outline-none ${inputCls}`}
                              />
                              <span className="text-xs font-bold text-[#5C534B]">–</span>
                              <input
                                type="number"
                                disabled={readOnly}
                                value={Array.isArray(child.value) ? Number(child.value[1] ?? 0) : 0}
                                onChange={(e) => {
                                  const low = Array.isArray(child.value)
                                    ? Number(child.value[0] ?? 600)
                                    : 600;
                                  updateThisCond({
                                    value: [low, Number(e.target.value)],
                                  });
                                }}
                                className={`w-full rounded-lg border px-2 py-2 font-mono text-xs outline-none ${inputCls}`}
                              />
                            </div>
                          ) : (
                            <input
                              type="number"
                              disabled={readOnly}
                              dir="ltr"
                              value={typeof child.value === "number" ? child.value : Number(child.value) || 0}
                              onChange={(e) =>
                                updateThisCond({ value: Number(e.target.value) })
                              }
                              className={`w-full rounded-lg border px-2.5 py-2 font-mono text-xs font-semibold outline-none ${inputCls}`}
                            />
                          )
                        ) : child.operator === "in" || child.operator === "not_in" ? (
                          <div className="flex flex-wrap gap-1 rounded-lg border border-[#D9CEBE] dark:border-[#423830] p-1.5">
                            {enumOpts.map((opt) => {
                              const arr = Array.isArray(child.value)
                                ? child.value.map(String)
                                : [String(child.value)];
                              const checked = arr.includes(opt.value);
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  disabled={readOnly}
                                  onClick={() => {
                                    const nextArr = checked
                                      ? arr.filter((v) => v !== opt.value)
                                      : [...arr, opt.value];
                                    updateThisCond({
                                      value: nextArr.length > 0 ? nextArr : [opt.value],
                                    });
                                  }}
                                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                                    checked
                                      ? "bg-[#0E6B4E] text-white"
                                      : darkMode
                                        ? "bg-[#26201B] text-[#B5A99B]"
                                        : "bg-[#F3EFE8] text-[#5C534B]"
                                  }`}
                                >
                                  {opt.labelAr}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <select
                            disabled={readOnly}
                            value={String(child.value)}
                            onChange={(e) => updateThisCond({ value: e.target.value })}
                            className={`w-full rounded-lg border px-2.5 py-2 text-xs font-semibold outline-none ${inputCls}`}
                          >
                            {enumOpts.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.labelAr}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {/* Remove condition */}
                      <div className="flex justify-end sm:col-span-1 sm:pt-4">
                        {!readOnly && group.children.length > 1 && (
                          <button
                            type="button"
                            aria-label="حذف الشرط"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                conditionTree: updateGroupById(
                                  prev.conditionTree,
                                  group.groupId,
                                  (g) => ({
                                    ...g,
                                    children: g.children.filter(
                                      (item) =>
                                        item.kind !== "condition" ||
                                        item.conditionId !== child.conditionId
                                    ),
                                  })
                                ),
                              }))
                            }
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const allowedActions = RULE_TYPE_META[form.ruleType].allowedActions;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="محرر القواعد البصري"
      data-testid="visual-rule-builder-modal"
    >
      <div
        className={`relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${surfaceCls}`}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E3D9CB] dark:border-[#383029] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E]/15 px-2.5 py-0.5 text-xs font-bold text-[#0E6B4E] dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                محرر القواعد البصري (بلا كود)
              </span>
              <span className="font-mono text-xs font-bold text-[#99612B]" dir="ltr">
                {form.ruleCode}
              </span>
              {isDirty && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  تعديلات غير محفوظة
                </span>
              )}
            </div>
            <h2 className="mt-1 font-display text-lg font-bold">
              {readOnly
                ? `استعراض القاعدة: ${form.nameAr}`
                : isNew
                  ? "إنشاء قاعدة جديدة ضمن المسودة"
                  : `تحرير القاعدة: ${form.nameAr}`}
            </h2>
          </div>

          <button
            type="button"
            aria-label="إغلاق المحرر"
            onClick={handleRequestClose}
            className="rounded-xl border border-[#E3D9CB] dark:border-[#3A322B] p-2 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable 7-Section Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. Rule Metadata */}
          <section className={`rounded-2xl border p-4 space-y-3 ${subCardCls}`}>
            <h3 className="font-display text-sm font-bold flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0E6B4E] text-[11px] font-bold text-white">
                1
              </span>
              معلومات القاعدة ونطاق التطبيق
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-bold">رمز القاعدة *</label>
                <input
                  type="text"
                  dir="ltr"
                  disabled={readOnly || form.historicallyPublished}
                  data-testid="rule-code-input"
                  value={form.ruleCode}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, ruleCode: e.target.value.toUpperCase() }))
                  }
                  className={`w-full rounded-xl border px-3 py-2 font-mono text-xs font-bold outline-none ${inputCls}`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">اسم القاعدة بالعربية *</label>
                <input
                  type="text"
                  disabled={readOnly}
                  data-testid="rule-name-input"
                  value={form.nameAr}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, nameAr: e.target.value }))
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">نوع القاعدة</label>
                <select
                  disabled={readOnly}
                  data-testid="rule-type-select"
                  value={form.ruleType}
                  onChange={(e) =>
                    handleRuleTypeChange(e.target.value as BusinessRuleType)
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {Object.values(RULE_TYPE_META).map((meta) => (
                    <option key={meta.key} value={meta.key}>
                      {meta.labelAr}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">نطاق التطبيق</label>
                <select
                  disabled={readOnly}
                  value={form.scope}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      scope: e.target.value as RuleScopeKey,
                    }))
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {Object.entries(RULE_SCOPE_LABELS_AR).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">أولوية التقييم (أقل = أسبق)</label>
                <input
                  type="number"
                  dir="ltr"
                  disabled={readOnly}
                  min={1}
                  max={999}
                  value={form.priority}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      priority: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className={`w-full rounded-xl border px-3 py-2 font-mono text-xs font-bold outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">حالة التفعيل في المسودة</label>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => setForm((p) => ({ ...p, enabled: true }))}
                    className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                      form.enabled
                        ? "border-emerald-500 bg-emerald-600 text-white"
                        : inputCls
                    }`}
                  >
                    نشطة
                  </button>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => setForm((p) => ({ ...p, enabled: false }))}
                    className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                      !form.enabled
                        ? "border-stone-500 bg-stone-600 text-white"
                        : inputCls
                    }`}
                  >
                    معطّلة
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">سبب التعديل (للتوثيق)</label>
                <input
                  type="text"
                  disabled={readOnly}
                  placeholder="مثال: تحديث توافق لون جديد"
                  value={editReasonAr}
                  onChange={(e) => setEditReasonAr(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${inputCls}`}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">الوصف العربي المفهوم للقاعدة</label>
              <textarea
                rows={2}
                disabled={readOnly}
                value={form.descriptionAr}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, descriptionAr: e.target.value }))
                }
                className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${inputCls}`}
              />
            </div>
          </section>

          {/* 2. Visual Condition Blocks */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0E6B4E] text-[11px] font-bold text-white">
                  2
                </span>
                بناء الشروط المنطقية المرئية (دون كتابة كود)
              </h3>
              <span className="text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                الملخص المقروء: <strong className="text-[#171412] dark:text-white">{readableRuleSummary}</strong>
              </span>
            </div>
            {renderGroupEditor(form.conditionTree, 0)}
          </section>

          {/* 3. Action Definition & 4. Severity */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* 3. Action */}
            <section className={`rounded-2xl border p-4 space-y-3 ${subCardCls}`}>
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0E6B4E] text-[11px] font-bold text-white">
                  3
                </span>
                الإجراء الناتج عند تحقق الشروط
              </h3>
              <div>
                <label className="mb-1 block text-xs font-bold">نوع الإجراء (متوافق مع نوع القاعدة)</label>
                <select
                  disabled={readOnly}
                  value={form.actionDefinition.actionType}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      actionDefinition: {
                        ...prev.actionDefinition,
                        actionType: e.target.value as RuleActionType,
                      },
                    }))
                  }
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                >
                  {allowedActions.map((act) => (
                    <option key={act} value={act}>
                      {RULE_ACTION_LABELS_AR[act]}
                    </option>
                  ))}
                </select>
              </div>

              {/* BOM Action Parameters */}
              {form.ruleType === "MATERIAL_BOM" && (
                <div className="space-y-2.5 rounded-xl border border-amber-300/60 bg-amber-50/40 dark:bg-amber-950/20 p-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold">المادة من الكتالوج</label>
                    <select
                      disabled={readOnly}
                      value={form.actionDefinition.parameters.materialId ?? ""}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          actionDefinition: {
                            ...prev.actionDefinition,
                            parameters: {
                              ...prev.actionDefinition.parameters,
                              materialId: e.target.value,
                            },
                          },
                        }))
                      }
                      className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
                    >
                      {catalogRef.materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nameAr} ({m.code} — {m.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold">
                      معادلة BOM الآمنة (بدون eval أو JavaScript)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={readOnly}
                      value={form.actionDefinition.parameters.formula ?? ""}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          actionDefinition: {
                            ...prev.actionDefinition,
                            parameters: {
                              ...prev.actionDefinition.parameters,
                              formula: e.target.value,
                            },
                          },
                        }))
                      }
                      className={`w-full rounded-xl border px-3 py-2 font-mono text-xs font-bold outline-none ${inputCls}`}
                    />
                    {!readOnly && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {ALLOWED_FORMULA_VARIABLES.slice(0, 4).map((v) => (
                          <button
                            key={v.name}
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                actionDefinition: {
                                  ...prev.actionDefinition,
                                  parameters: {
                                    ...prev.actionDefinition.parameters,
                                    formula: `${prev.actionDefinition.parameters.formula ?? ""} ${v.name}`.trim(),
                                  },
                                },
                              }))
                            }
                            className="rounded-md border border-[#D9CEBE] bg-white dark:bg-[#1E1915] px-1.5 py-0.5 font-mono text-[10px] text-[#0E6B4E]"
                          >
                            +{v.name}
                          </button>
                        ))}
                        {ALLOWED_FORMULA_FUNCTIONS.slice(0, 3).map((fn) => (
                          <button
                            key={fn.name}
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                actionDefinition: {
                                  ...prev.actionDefinition,
                                  parameters: {
                                    ...prev.actionDefinition.parameters,
                                    formula: `${fn.name}(${prev.actionDefinition.parameters.formula || "door_count"})`,
                                  },
                                },
                              }))
                            }
                            className="rounded-md border border-[#D9CEBE] bg-white dark:bg-[#1E1915] px-1.5 py-0.5 font-mono text-[10px] text-[#99612B]"
                          >
                            {fn.signature}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold">نسبة الهالك (%)</label>
                      <input
                        type="number"
                        dir="ltr"
                        disabled={readOnly}
                        min={0}
                        max={50}
                        step={1}
                        value={Math.round((form.actionDefinition.parameters.wasteRate ?? 0) * 100)}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            actionDefinition: {
                              ...prev.actionDefinition,
                              parameters: {
                                ...prev.actionDefinition.parameters,
                                wasteRate: Math.max(0, Number(e.target.value) || 0) / 100,
                              },
                            },
                          }))
                        }
                        className={`w-full rounded-xl border px-3 py-1.5 font-mono text-xs font-bold outline-none ${inputCls}`}
                      />
                    </div>
                    <div className="flex items-end">
                      <label className="flex items-center gap-2 text-xs font-semibold">
                        <input
                          type="checkbox"
                          disabled={readOnly}
                          checked={Boolean(form.actionDefinition.parameters.formulaIncludesWaste)}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              actionDefinition: {
                                ...prev.actionDefinition,
                                parameters: {
                                  ...prev.actionDefinition.parameters,
                                  formulaIncludesWaste: e.target.checked,
                                },
                              },
                            }))
                          }
                        />
                        المعادلة تشمل الهالك (منع التكرار)
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Pricing Action Parameters */}
              {form.ruleType === "PRICING" && (
                <div className="space-y-2.5 rounded-xl border border-emerald-300/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold">
                        {form.actionDefinition.actionType === "APPLY_PRICE_PERCENT"
                          ? "النسبة (%)"
                          : "المبلغ (ر.س)"}
                      </label>
                      {form.actionDefinition.actionType === "APPLY_PRICE_PERCENT" ? (
                        <input
                          type="number"
                          dir="ltr"
                          disabled={readOnly}
                          value={Math.round((form.actionDefinition.parameters.percentRate ?? 0) * 100)}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              actionDefinition: {
                                ...prev.actionDefinition,
                                parameters: {
                                  ...prev.actionDefinition.parameters,
                                  percentRate: (Number(e.target.value) || 0) / 100,
                                },
                              },
                            }))
                          }
                          className={`w-full rounded-xl border px-3 py-1.5 font-mono text-xs font-bold outline-none ${inputCls}`}
                        />
                      ) : (
                        <input
                          type="number"
                          dir="ltr"
                          disabled={readOnly}
                          value={(form.actionDefinition.parameters.amountHalala ?? 0) / 100}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              actionDefinition: {
                                ...prev.actionDefinition,
                                parameters: {
                                  ...prev.actionDefinition.parameters,
                                  amountHalala: Math.round((Number(e.target.value) || 0) * 100),
                                },
                              },
                            }))
                          }
                          className={`w-full rounded-xl border px-3 py-1.5 font-mono text-xs font-bold outline-none ${inputCls}`}
                        />
                      )}
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold">بند التسعير (لمنع التكرار)</label>
                      <select
                        disabled={readOnly}
                        value={form.actionDefinition.parameters.pricingSlot ?? "CUSTOM_SURCHARGE"}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            actionDefinition: {
                              ...prev.actionDefinition,
                              parameters: {
                                ...prev.actionDefinition.parameters,
                                pricingSlot: e.target.value,
                              },
                            },
                          }))
                        }
                        className={`w-full rounded-xl border px-3 py-1.5 text-xs font-semibold outline-none ${inputCls}`}
                      >
                        {PRICING_SLOT_OPTIONS.map((p) => (
                          <option key={p.slot} value={p.slot}>
                            {p.labelAr}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold">وصف البند في ملخص السعر</label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={form.actionDefinition.parameters.pricingLabelAr ?? ""}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          actionDefinition: {
                            ...prev.actionDefinition,
                            parameters: {
                              ...prev.actionDefinition.parameters,
                              pricingLabelAr: e.target.value,
                            },
                          },
                        }))
                      }
                      className={`w-full rounded-xl border px-3 py-1.5 text-xs outline-none ${inputCls}`}
                    />
                  </div>
                </div>
              )}

              {/* Routing Action Parameters */}
              {form.ruleType === "ROUTING" && (
                <div className="space-y-2 rounded-xl border border-sky-300/60 bg-sky-50/40 dark:bg-sky-950/20 p-3">
                  {form.actionDefinition.actionType === "APPLY_STATION_DURATION_BONUS" ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold">المحطة المستهدفة</label>
                        <select
                          disabled={readOnly}
                          value={form.actionDefinition.parameters.targetStationCode ?? "AUTO_LINE"}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              actionDefinition: {
                                ...prev.actionDefinition,
                                parameters: {
                                  ...prev.actionDefinition.parameters,
                                  targetStationCode: e.target.value as CatalogStation5Code,
                                },
                              },
                            }))
                          }
                          className={`w-full rounded-xl border px-3 py-1.5 text-xs font-semibold outline-none ${inputCls}`}
                        >
                          {CANONICAL_RULES_STATIONS.map((s) => (
                            <option key={s.stationCode} value={s.stationCode}>
                              {s.stationNameAr}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold">الزمن الإضافي (دقائق)</label>
                        <input
                          type="number"
                          dir="ltr"
                          disabled={readOnly}
                          min={1}
                          max={60}
                          value={form.actionDefinition.parameters.durationBonusMinutes ?? 4}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              actionDefinition: {
                                ...prev.actionDefinition,
                                parameters: {
                                  ...prev.actionDefinition.parameters,
                                  durationBonusMinutes: Math.max(1, Number(e.target.value) || 1),
                                },
                              },
                            }))
                          }
                          className={`w-full rounded-xl border px-3 py-1.5 font-mono text-xs font-bold outline-none ${inputCls}`}
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="mb-1.5 text-xs font-bold">
                        تسلسل المحطات الخمس في القاعدة (يتبعه فحص الجودة الإلزامي دائماً):
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          form.actionDefinition.parameters.routingSequence ?? [
                            "CLADDING",
                            "CUTTING",
                            "AUTO_LINE",
                            "FRAMES",
                            "PACKAGING",
                          ]
                        ).map((stCode, idx, arr) => (
                          <div key={`${stCode}-${idx}`} className="inline-flex items-center gap-1">
                            <span className="rounded-lg border border-sky-300 bg-white dark:bg-[#1E1915] px-2 py-1 text-xs font-bold">
                              {idx + 1}. {STATION_CODE_TO_NAME_AR[stCode]}
                            </span>
                            {!readOnly && idx < arr.length - 1 && (
                              <button
                                type="button"
                                title="تبديل مع المحطة التالية (لاختبار كشف تعارض التبعيات)"
                                onClick={() => {
                                  const next = [...arr];
                                  const tmp = next[idx]!;
                                  next[idx] = next[idx + 1]!;
                                  next[idx + 1] = tmp;
                                  setForm((prev) => ({
                                    ...prev,
                                    actionDefinition: {
                                      ...prev.actionDefinition,
                                      parameters: {
                                        ...prev.actionDefinition.parameters,
                                        routingSequence: next,
                                      },
                                    },
                                  }));
                                }}
                                className="rounded bg-sky-100 px-1 py-0.5 text-[10px] font-bold text-sky-800 hover:bg-sky-200"
                              >
                                ⇄
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <p className="text-[11px] text-[#5C534B] dark:text-[#A99D8E]">
                ملاحظة حوكمة: قواعد هذا المحرر تحكم التكوين والعمليات الجديدة فقط ولا تعدّل المخزون الفعلي أو الدفعات المؤكدة أو الطلبات المعتمدة سابقاً.
              </p>
            </section>

            {/* 4. Severity */}
            <section className={`rounded-2xl border p-4 space-y-3 ${subCardCls}`}>
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0E6B4E] text-[11px] font-bold text-white">
                  4
                </span>
                مستوى القاعدة (منفصل عن نوعها)
              </h3>
              <div className="space-y-2">
                {(["BLOCKER", "WARNING", "INFO"] as BusinessRuleSeverity[]).map((sev) => {
                  const meta = RULE_SEVERITY_META[sev];
                  const active = form.severity === sev;
                  return (
                    <button
                      key={sev}
                      type="button"
                      disabled={readOnly}
                      data-testid={`severity-option-${sev}`}
                      onClick={() => setForm((p) => ({ ...p, severity: sev }))}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-right transition ${
                        active
                          ? sev === "BLOCKER"
                            ? "border-rose-500 bg-rose-50/80 dark:bg-rose-950/50"
                            : sev === "WARNING"
                              ? "border-amber-500 bg-amber-50/80 dark:bg-amber-950/50"
                              : "border-sky-500 bg-sky-50/80 dark:bg-sky-950/50"
                          : darkMode
                            ? "border-[#383029] bg-[#181412]"
                            : "border-[#E3D9CB] bg-white"
                      }`}
                    >
                      <span className="mt-0.5 shrink-0">
                        {sev === "BLOCKER" ? (
                          <AlertOctagon className="h-4 w-4 text-rose-600" />
                        ) : sev === "WARNING" ? (
                          <AlertTriangle className="h-4 w-4 text-amber-600" />
                        ) : (
                          <Info className="h-4 w-4 text-sky-600" />
                        )}
                      </span>
                      <div>
                        <div className="text-xs font-bold">
                          {meta.symbol} {meta.labelAr}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                          {meta.descriptionAr}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* 5. User Message & 6. Live Customer Message Preview (03-configurator context!) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className={`rounded-2xl border p-4 space-y-3 ${subCardCls}`}>
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0E6B4E] text-[11px] font-bold text-white">
                  5
                </span>
                رسالة المستخدم باللغة العربية
              </h3>
              <textarea
                rows={3}
                disabled={readOnly}
                data-testid="rule-message-textarea"
                value={form.userMessageAr}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, userMessageAr: e.target.value }))
                }
                placeholder="اكتب الرسالة التي ستظهر للمستخدم عند انطباق القاعدة..."
                className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none ${inputCls}`}
              />
              {!readOnly && (
                <div>
                  <span className="mb-1.5 block text-[11px] font-bold text-[#5C534B] dark:text-[#B5A99B]">
                    إدراج متغير ديناميكي في الرسالة:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {MESSAGE_DYNAMIC_TOKENS.map((t) => (
                      <button
                        key={t.token}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            userMessageAr: `${prev.userMessageAr}${prev.userMessageAr.endsWith(" ") || !prev.userMessageAr ? "" : " "}${t.token}`,
                          }))
                        }
                        className="rounded-lg border border-[#D9CEBE] dark:border-[#423830] bg-white dark:bg-[#1A1614] px-2 py-1 text-[11px] font-semibold hover:border-[#0E6B4E]"
                      >
                        {t.labelAr}{" "}
                        <span className="font-mono text-[10px] text-[#0E6B4E]" dir="ltr">
                          {t.token}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* 6. Live Customer Message Preview */}
            <section
              className={`rounded-2xl border p-4 space-y-3 ${subCardCls}`}
              data-testid="customer-message-preview"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#B87A3D] text-[11px] font-bold text-white">
                    6
                  </span>
                  <Eye className="h-4 w-4 text-[#B87A3D]" />
                  معاينة رسالة المستخدم (سياق 03-configurator)
                </h3>
              </div>

              {/* Mini Configurator Context Shell */}
              <div
                className={`rounded-xl border p-3.5 space-y-3 ${
                  darkMode
                    ? "border-[#3C332B] bg-[#161311]"
                    : "border-[#DDD3C5] bg-white shadow-xs"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C534B] dark:text-[#B5A99B]">
                  <span className="font-bold">معالج تكوين الأبواب — اختيار اللون والموديل</span>
                  <span className="font-mono" dir="ltr">
                    {previewSample.modelCode} · {previewSample.widthMm}×{previewSample.heightMm}mm
                  </span>
                </div>

                {/* Live Alert Box reflecting exact Severity (never color-only: icon + label + text!) */}
                <div
                  data-testid="customer-message-preview-box"
                  className={`flex items-start gap-2.5 rounded-xl border p-3 ${
                    form.severity === "BLOCKER"
                      ? "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-100"
                      : form.severity === "WARNING"
                        ? "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-500/50 dark:bg-amber-950/60 dark:text-amber-100"
                        : "border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-500/50 dark:bg-sky-950/60 dark:text-sky-100"
                  }`}
                >
                  <span className="mt-0.5 shrink-0">
                    {form.severity === "BLOCKER" ? (
                      <AlertOctagon className="h-4 w-4 text-rose-600 dark:text-rose-300" />
                    ) : form.severity === "WARNING" ? (
                      <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-300" />
                    ) : (
                      <Info className="h-4 w-4 text-sky-600 dark:text-sky-300" />
                    )}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="text-[11px] font-extrabold">
                      {form.severity === "BLOCKER"
                        ? "مانع فني — لا يمكن إكمال هذا الاختيار"
                        : form.severity === "WARNING"
                          ? "تنبيه مراجعة مواصفات"
                          : "إرشاد تكوين"}
                    </div>
                    <p className="text-xs font-semibold leading-relaxed">
                      {renderedPreviewMessage || "اكتب نص الرسالة لتظهر المعاينة الفورية هنا..."}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* 7. Live Validation Status */}
          <section className={`rounded-2xl border p-4 ${subCardCls}`}>
            <h3 className="font-display text-sm font-bold flex items-center gap-2 mb-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#0E6B4E] text-[11px] font-bold text-white">
                7
              </span>
              التحقق الفوري من سلامة القاعدة
            </h3>
            {blockingIssues.length === 0 ? (
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                القاعدة سليمة نحوياً ومنطقياً ومراجع الكتالوج مطابقة — جاهزة للحفظ في المسودة.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {blockingIssues.map((iss) => (
                  <li
                    key={iss.issueId}
                    className="flex items-start gap-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs font-semibold text-rose-900 dark:text-rose-200"
                  >
                    <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>
                      <strong>{iss.titleAr}:</strong> {iss.explanationAr}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3D9CB] dark:border-[#383029] px-5 py-3.5">
          <button
            type="button"
            onClick={handleRequestClose}
            className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-4 py-2 text-xs font-bold hover:bg-black/5"
          >
            {readOnly ? "إغلاق" : "إلغاء"}
          </button>

          {!readOnly && (
            <button
              type="button"
              disabled={busy || blockingIssues.length > 0}
              data-testid="save-rule-draft-btn"
              onClick={async () => {
                await onSave(form, editReasonAr);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B573F] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {busy ? "جارٍ الحفظ..." : "حفظ القاعدة في المسودة"}
            </button>
          )}
        </div>

        {/* Unsaved Changes Guard Overlay (Section 54) */}
        {confirmUnsavedOpen && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 p-4">
            <div className={`w-full max-w-md rounded-2xl border p-5 shadow-xl ${surfaceCls}`}>
              <h4 className="font-display text-base font-bold">
                لديك تعديلات غير محفوظة في القاعدة
              </h4>
              <p className="mt-1.5 text-xs text-[#5C534B] dark:text-[#B5A99B]">
                هل تريد حفظ التعديلات في المسودة قبل الإغلاق أم إلغاء التغييرات؟
              </p>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmUnsavedOpen(false)}
                  className="rounded-xl border border-[#D9CEBE] dark:border-[#423830] px-3 py-1.5 text-xs font-bold"
                >
                  متابعة التحرير
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800"
                >
                  إلغاء التغييرات
                </button>
                {blockingIssues.length === 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onSave(form, editReasonAr);
                    }}
                    className="rounded-xl bg-[#0E6B4E] px-4 py-1.5 text-xs font-bold text-white"
                  >
                    حفظ المسودة
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
