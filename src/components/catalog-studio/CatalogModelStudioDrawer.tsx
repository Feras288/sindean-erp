"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  ImagePlus,
  Layers,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import {
  ALLOWED_FORMULA_FUNCTIONS,
  ALLOWED_FORMULA_VARIABLES,
  BOM_CONDITION_FIELDS_META,
  BOM_CONDITION_OPERATORS_META,
  INDEPENDENT_QC_GATE_INFO,
  STATION_META_BY_CODE,
} from "@/domain/catalog-studio/config";
import {
  createStandardRouting,
  formatSarFromHalala,
  reorderRoutingStations,
  validateModelRouting,
} from "@/domain/catalog-studio/engine";
import { evaluateBomFormula, parseBomFormula } from "@/domain/catalog-studio/formula-parser";
import type {
  CatalogBomCondition,
  CatalogBomRule,
  CatalogFinishItem,
  CatalogMaterialMasterItem,
  CatalogModelItem,
  CatalogModelSvgStyle,
  CatalogRoutingDefinition,
  CatalogSnapshotPayload,
} from "@/domain/catalog-studio/types";
import { CatalogDoorPreviewSvg } from "./CatalogDoorPreviewSvg";

type StudioDrawerTab = "details" | "routing" | "bom";

interface CatalogModelStudioDrawerProps {
  open: boolean;
  initialTab?: StudioDrawerTab;
  model: CatalogModelItem | null;
  isNewModel?: boolean;
  cloneSourceModelCode?: string | null;
  draftSnapshot: CatalogSnapshotPayload;
  canEdit: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSaveModel: (
    model: CatalogModelItem,
    opts: { isNew: boolean; cloneFromModelCode?: string; reasonAr?: string }
  ) => Promise<void>;
  onSaveRouting: (routing: CatalogRoutingDefinition, reasonAr?: string) => Promise<void>;
  onSaveBomRule: (rule: CatalogBomRule, isNew: boolean) => Promise<void>;
  onDeleteBomRule: (ruleId: string) => Promise<void>;
}

export function CatalogModelStudioDrawer({
  open,
  initialTab = "details",
  model,
  isNewModel = false,
  cloneSourceModelCode = null,
  draftSnapshot,
  canEdit,
  busy,
  darkMode,
  onClose,
  onSaveModel,
  onSaveRouting,
  onSaveBomRule,
  onDeleteBomRule,
}: CatalogModelStudioDrawerProps) {
  const [subTab, setSubTab] = useState<StudioDrawerTab>(initialTab);
  const [dirty, setDirty] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  // Model form state
  const [code, setCode] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [subtitleAr, setSubtitleAr] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [basePriceSar, setBasePriceSar] = useState("850");
  const [svgStyle, setSvgStyle] = useState<CatalogModelSvgStyle>("flat");
  const [hasGlassInsert, setHasGlassInsert] = useState(false);
  const [customImageDataUrl, setCustomImageDataUrl] = useState<string | null>(null);
  const [customImageName, setCustomImageName] = useState<string | null>(null);
  const [previewFinishCode, setPreviewFinishCode] = useState("light_oak");
  const [previewWidthMm, setPreviewWidthMm] = useState(900);
  const [previewHeightMm, setPreviewHeightMm] = useState(2100);
  const [reasonAr, setReasonAr] = useState("");

  // Routing draft state
  const [routingDraft, setRoutingDraft] = useState<CatalogRoutingDefinition | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // BOM Rule inline editor state
  const [editingRule, setEditingRule] = useState<CatalogBomRule | null>(null);
  const [isNewRule, setIsNewRule] = useState(false);
  const [bomTestDoors, setBomTestDoors] = useState(20);

  useEffect(() => {
    if (!open || !model) return;
    setSubTab(initialTab);
    setCode(model.code);
    setNameAr(model.nameAr);
    setNameEn(model.nameEn);
    setSubtitleAr(model.subtitleAr);
    setDescriptionAr(model.descriptionAr);
    setBasePriceSar((model.basePriceHalala / 100).toFixed(2));
    setSvgStyle(model.svgStyle);
    setHasGlassInsert(model.hasGlassInsert);
    setCustomImageDataUrl(model.customImageDataUrl);
    setCustomImageName(model.customImageName);
    setPreviewWidthMm(model.defaultWidthMm || 900);
    setPreviewHeightMm(model.defaultHeightMm || 2100);
    setReasonAr("");
    setDirty(false);
    setConfirmLeaveOpen(false);
    setEditingRule(null);

    const existingRt = draftSnapshot.routingDefinitions.find(
      (r) => r.modelCode === model.code
    );
    setRoutingDraft(
      existingRt
        ? structuredClone(existingRt)
        : createStandardRouting(model.code || "NEW-MODEL")
    );
  }, [open, model, initialTab, draftSnapshot.routingDefinitions]);

  // Escape key closes drawer cleanly (respecting unsaved changes guard!)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (dirty) {
          setConfirmLeaveOpen(true);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, dirty, onClose]);

  const parsedPriceHalala = useMemo(() => {
    const val = Number(basePriceSar);
    if (!Number.isFinite(val)) return -1;
    return Math.round(val * 100);
  }, [basePriceSar]);

  const routingValidation = useMemo(() => {
    if (!routingDraft) return null;
    return validateModelRouting(routingDraft);
  }, [routingDraft]);

  const activeMaterials = useMemo(
    () => draftSnapshot.materials,
    [draftSnapshot.materials]
  );

  const previewFinish: CatalogFinishItem | undefined = useMemo(
    () =>
      draftSnapshot.finishes.find((f) => f.code === previewFinishCode) ??
      draftSnapshot.finishes[0],
    [draftSnapshot.finishes, previewFinishCode]
  );

  // Live preview of editing BOM rule formula
  const editingRuleEval = useMemo(() => {
    if (!editingRule) return null;
    const parseRes = parseBomFormula(editingRule.formula);
    if (!parseRes.valid) {
      return { valid: false, errorAr: parseRes.errorAr, value: null, usesWasteRate: false };
    }
    const evalRes = evaluateBomFormula(editingRule.formula, {
      door_count: bomTestDoors,
      width_mm: previewWidthMm,
      height_mm: previewHeightMm,
      wall_thickness_mm: 150,
      waste_rate: editingRule.wasteRate,
      leaf_area_sqm: (previewWidthMm * previewHeightMm) / 1_000_000,
    });
    return evalRes;
  }, [editingRule, bomTestDoors, previewWidthMm, previewHeightMm]);

  if (!open || !model) return null;

  const requestClose = () => {
    if (dirty && canEdit) {
      setConfirmLeaveOpen(true);
    } else {
      onClose();
    }
  };

  const handleImageUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomImageDataUrl(reader.result);
        setCustomImageName(file.name);
        setDirty(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || parsedPriceHalala < 0 || !nameAr.trim() || !code.trim()) return;
    await onSaveModel(
      {
        ...model,
        code: code.trim().toUpperCase(),
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim() || code.trim().toUpperCase(),
        subtitleAr: subtitleAr.trim(),
        descriptionAr: descriptionAr.trim(),
        basePriceHalala: parsedPriceHalala,
        svgStyle,
        hasGlassInsert,
        customImageDataUrl,
        customImageName,
        customImageEmbedded: Boolean(customImageDataUrl),
        defaultWidthMm: previewWidthMm,
        defaultHeightMm: previewHeightMm,
      },
      {
        isNew: isNewModel,
        cloneFromModelCode: cloneSourceModelCode ?? undefined,
        reasonAr: reasonAr.trim() || undefined,
      }
    );
    setDirty(false);
  };

  const moveStation = (fromIdx: number, toIdx: number) => {
    if (!routingDraft || !canEdit) return;
    const updated = reorderRoutingStations(
      routingDraft,
      fromIdx,
      toIdx,
      "م. عبدالكريم السديري",
      new Date().toISOString()
    );
    setRoutingDraft(updated);
    setDirty(true);
  };

  const restoreStandardRouting = () => {
    if (!routingDraft || !canEdit) return;
    setRoutingDraft(createStandardRouting(routingDraft.modelCode));
    setDirty(true);
  };

  const handleSaveRoutingClick = async () => {
    if (!routingDraft || !canEdit) return;
    await onSaveRouting(routingDraft, reasonAr.trim() || undefined);
    setDirty(false);
  };

  const startNewBomRule = () => {
    const firstMat = activeMaterials[0];
    setEditingRule({
      id: `RULE-${Date.now().toString(36).toUpperCase()}`,
      code: `BOM-${model.code}-${draftSnapshot.bomRules.length + 1}`,
      nameAr: `قاعدة مادة لموديل ${model.code}`,
      materialId: firstMat?.id ?? "MAT-LOCK-001",
      requirementType: "FIXED_PER_DOOR",
      baseQuantity: 1,
      formula: "door_count * 1",
      wasteRate: firstMat?.defaultWasteRate ?? 0,
      formulaIncludesWaste: false,
      exclusivityGroup: null,
      conditions:
        model.code !== "FLAT"
          ? [{ field: "modelCode", operator: "eq", value: model.code }]
          : [],
      roundingPolicy: firstMat?.unitKind === "PIECE" ? "CEIL_INTEGER" : "ROUND_UNIT_PRECISION",
      geometryNoteAr: null,
      status: "ACTIVE",
      updatedAt: new Date().toISOString(),
      updatedBy: "م. عبدالكريم السديري",
    });
    setIsNewRule(true);
  };

  const handleSaveRuleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRule || !canEdit) return;
    await onSaveBomRule(editingRule, isNewRule);
    setEditingRule(null);
    setDirty(false);
  };

  const surfaceCls = darkMode
    ? "bg-[#191614] text-[#F5EFE7] border-[#352E28]"
    : "bg-[#FAF8F5] text-[#171412] border-[#E3D9CB]";
  const cardCls = darkMode
    ? "bg-[#221E1B] border-[#38312A]"
    : "bg-white border-[#E5DDD1]";
  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7] focus:border-[#D19A5E]"
    : "bg-white border-[#D9CEBE] text-[#171412] focus:border-[#0E6B4E]";

  const previewModelObj: CatalogModelItem = {
    ...model,
    code: code.trim().toUpperCase() || model.code,
    nameAr: nameAr || model.nameAr,
    svgStyle,
    hasGlassInsert,
    customImageDataUrl,
    customImageName,
  };

  const sortedStations = routingDraft
    ? [...routingDraft.stations].sort((a, b) => a.order - b.order)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`استوديو تحرير الموديل ${model.code}`}
    >
      <div
        className={`relative flex h-full w-full max-w-5xl flex-col border-r shadow-2xl ${surfaceCls}`}
      >
        {/* Top Drawer Header */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${
            darkMode ? "border-[#352E28] bg-[#211D1A]" : "border-[#E3D9CB] bg-white"
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-[#0E6B4E]/15 px-2.5 py-0.5 font-mono text-xs font-bold text-[#0E6B4E] dark:text-emerald-300" dir="ltr">
                {code || "NEW"}
              </span>
              <h2 className="font-display text-lg font-bold">
                {isNewModel ? "إنشاء موديل باب جديد في المسودة" : `استوديو تحرير الموديل: ${nameAr || model.nameAr}`}
              </h2>
              {dirty && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                  تعديلات غير محفوظة
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#6B6157] dark:text-[#A89C8E]">
              جميع التغييرات تُحفظ داخل المسودة النشطة فقط ولا تغيّر الإصدار المنشور أو الطلبات المعتمدة قبل النشر.
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#DFD5C6] bg-white text-[#171412] hover:bg-[#F5EFE6] dark:border-[#3A332C] dark:bg-[#2A2521] dark:text-[#F5EFE7]"
            aria-label="إغلاق استوديو الموديل"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div
          className={`flex flex-wrap items-center gap-2 border-b px-5 py-2.5 ${
            darkMode ? "border-[#352E28] bg-[#1E1A17]" : "border-[#E6DDD1] bg-[#F6F2EB]"
          }`}
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "details"}
            onClick={() => setSubTab("details")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === "details"
                ? "bg-[#171412] text-white shadow-xs dark:bg-[#D19A5E] dark:text-[#171412]"
                : "text-[#5C534B] hover:bg-white/70 dark:text-[#BDB2A4]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>الخصائص والتسعير والرسم</span>
          </button>
          {!isNewModel && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={subTab === "routing"}
                onClick={() => setSubTab("routing")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  subTab === "routing"
                    ? "bg-[#171412] text-white shadow-xs dark:bg-[#D19A5E] dark:text-[#171412]"
                    : "text-[#5C534B] hover:bg-white/70 dark:text-[#BDB2A4]"
                }`}
              >
                <Workflow className="h-3.5 w-3.5" />
                <span>مسار التصنيع (5 محطات)</span>
                {routingValidation && !routingValidation.isValid && (
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subTab === "bom"}
                onClick={() => setSubTab("bom")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  subTab === "bom"
                    ? "bg-[#171412] text-white shadow-xs dark:bg-[#D19A5E] dark:text-[#171412]"
                    : "text-[#5C534B] hover:bg-white/70 dark:text-[#BDB2A4]"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>قواعد قائمة المواد (BOM Studio)</span>
                <span className="rounded-md bg-[#0E6B4E]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#0E6B4E] dark:text-emerald-300">
                  {draftSnapshot.bomRules.length}
                </span>
              </button>
            </>
          )}
        </div>

        {/* Drawer Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* ===================== TAB 1: MODEL DETAILS & LIVE SVG ===================== */}
          {subTab === "details" && (
            <form onSubmit={handleSubmitModel} className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <div className={`rounded-2xl border p-4 ${cardCls}`}>
                  <h3 className="mb-3 text-sm font-bold">الهوية والتعريف الأساسي</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        اسم الموديل بالعربية <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        disabled={!canEdit}
                        value={nameAr}
                        onChange={(e) => {
                          setNameAr(e.target.value);
                          setDirty(true);
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-sm outline-none ${inputCls}`}
                        placeholder="مثال: سادة"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        رمز الموديل (فريد) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        disabled={!canEdit || !isNewModel}
                        dir="ltr"
                        value={code}
                        onChange={(e) => {
                          setCode(e.target.value.toUpperCase());
                          setDirty(true);
                        }}
                        className={`w-full rounded-xl border px-3 py-2 font-mono text-sm outline-none disabled:opacity-60 ${inputCls}`}
                        placeholder="FLAT"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        الاسم الإنجليزي
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        dir="ltr"
                        value={nameEn}
                        onChange={(e) => {
                          setNameEn(e.target.value);
                          setDirty(true);
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-sm outline-none ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        السعر الأساسي للباب (ر.س — قبل الضريبة والخيارات)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        disabled={!canEdit}
                        dir="ltr"
                        value={basePriceSar}
                        onChange={(e) => {
                          setBasePriceSar(e.target.value);
                          setDirty(true);
                        }}
                        className={`w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold outline-none ${inputCls}`}
                      />
                      {parsedPriceHalala < 0 && (
                        <p className="mt-1 text-xs font-bold text-rose-600">
                          لا يُقبل سعر أساسي سالب.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-3">
                    <label className="mb-1 block text-xs font-semibold">العنوان الفرعي المختصر</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={subtitleAr}
                      onChange={(e) => {
                        setSubtitleAr(e.target.value);
                        setDirty(true);
                      }}
                      className={`w-full rounded-xl border px-3 py-2 text-sm outline-none ${inputCls}`}
                    />
                  </div>

                  <div className="mt-3">
                    <label className="mb-1 block text-xs font-semibold">الوصف الفني للموديل</label>
                    <textarea
                      rows={3}
                      disabled={!canEdit}
                      value={descriptionAr}
                      onChange={(e) => {
                        setDescriptionAr(e.target.value);
                        setDirty(true);
                      }}
                      className={`w-full rounded-xl border px-3 py-2 text-sm outline-none ${inputCls}`}
                    />
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold">نمط الرسم الهندسي SVG</label>
                      <select
                        disabled={!canEdit}
                        value={svgStyle}
                        onChange={(e) => {
                          const next = e.target.value as CatalogModelSvgStyle;
                          setSvgStyle(next);
                          setHasGlassInsert(next === "glass_s");
                          setDirty(true);
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-sm outline-none ${inputCls}`}
                      >
                        <option value="flat">سادة مسطّح (FLAT)</option>
                        <option value="line_h">خطوط CNC أفقية (LINE-H)</option>
                        <option value="glass_s">شريحة زجاج مصنفر (GLASS-S)</option>
                        <option value="panel_arch">إطار كلاسيك مقوّس (ARCH)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">
                        صورة محلية اختيارية (FileReader — بدون رفع خارجي)
                      </label>
                      <div className="flex items-center gap-2">
                        <label
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                            canEdit
                              ? "border-[#B87A3D]/40 bg-[#B87A3D]/10 text-[#8F5924] hover:bg-[#B87A3D]/20 dark:text-[#E2B078]"
                              : "cursor-not-allowed opacity-50"
                          }`}
                        >
                          <ImagePlus className="h-3.5 w-3.5" />
                          <span>اختيار صورة</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={!canEdit}
                            className="hidden"
                            onChange={(e) =>
                              handleImageUpload(e.target.files?.[0] ?? null)
                            }
                          />
                        </label>
                        {customImageDataUrl && canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomImageDataUrl(null);
                              setCustomImageName(null);
                              setDirty(true);
                            }}
                            className="rounded-xl border border-rose-300 px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
                          >
                            إزالة الصورة
                          </button>
                        )}
                      </div>
                      {customImageName && (
                        <p className="mt-1 truncate text-[11px] text-[#6B6157]" dir="ltr">
                          {customImageName} (مضمّنة كـ Data URL محلياً)
                        </p>
                      )}
                    </div>
                  </div>

                  {canEdit && (
                    <div className="mt-3">
                      <label className="mb-1 block text-xs font-semibold">
                        سبب التعديل (يُوثَّق في سجل التدقيق)
                      </label>
                      <input
                        type="text"
                        value={reasonAr}
                        onChange={(e) => setReasonAr(e.target.value)}
                        placeholder="مثال: تحديث السعر الأساسي أو الوصف الفني للربع القادم"
                        className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${inputCls}`}
                      />
                    </div>
                  )}
                </div>

                {canEdit && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-[#6B6157] dark:text-[#A89C8E]">
                      نسخة التعريف: <strong className="font-mono" dir="ltr">{model.definitionVersion}</strong> · الحالة:{" "}
                      <strong>{model.status === "ACTIVE" ? "نشط" : "مؤرشف"}</strong>
                    </span>
                    <button
                      type="submit"
                      disabled={busy || parsedPriceHalala < 0 || !nameAr.trim() || !code.trim()}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#0B5940] disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      <span>{isNewModel ? "إنشاء الموديل في المسودة" : "حفظ التعديل في المسودة"}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Right Live Preview Column (strictly preview params, never overwrites existing orders) */}
              <div className="space-y-3 lg:col-span-5">
                <div className={`rounded-2xl border p-3 ${cardCls}`}>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-xs font-bold">معاينة تجريبية حية للموديل</h4>
                    <span className="font-mono text-xs font-bold text-[#0E6B4E] dark:text-emerald-400" dir="ltr">
                      {parsedPriceHalala >= 0 ? formatSarFromHalala(parsedPriceHalala) : "—"}
                    </span>
                  </div>
                  <CatalogDoorPreviewSvg
                    model={previewModelObj}
                    finish={previewFinish}
                    widthMm={previewWidthMm}
                    heightMm={previewHeightMm}
                    wallThicknessMm={150}
                    openingDirection="right_push"
                    darkMode={darkMode}
                  />
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-[#6B6157]">لون المعاينة</label>
                      <select
                        value={previewFinishCode}
                        onChange={(e) => setPreviewFinishCode(e.target.value)}
                        className={`mt-0.5 w-full rounded-lg border px-2 py-1 text-xs ${inputCls}`}
                      >
                        {draftSnapshot.finishes.map((f) => (
                          <option key={f.code} value={f.code}>
                            {f.nameAr}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-[#6B6157]">عرض المعاينة</label>
                      <input
                        type="number"
                        min={600}
                        max={1200}
                        step={50}
                        dir="ltr"
                        value={previewWidthMm}
                        onChange={(e) => setPreviewWidthMm(Number(e.target.value) || 900)}
                        className={`mt-0.5 w-full rounded-lg border px-2 py-1 font-mono text-xs ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-[#6B6157]">ارتفاع المعاينة</label>
                      <input
                        type="number"
                        min={1900}
                        max={2600}
                        step={50}
                        dir="ltr"
                        value={previewHeightMm}
                        onChange={(e) => setPreviewHeightMm(Number(e.target.value) || 2100)}
                        className={`mt-0.5 w-full rounded-lg border px-2 py-1 font-mono text-xs ${inputCls}`}
                      />
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-[#6B6157] dark:text-[#A89C8E]">
                    تغيير أبعاد أو لون المعاينة هنا تجريبي للرسم فقط ولا يعدّل الأبواب الحالية.
                  </p>
                </div>
              </div>
            </form>
          )}

          {/* ===================== TAB 2: 5-STATION MANUFACTURING ROUTING EDITOR ===================== */}
          {subTab === "routing" && routingDraft && routingValidation && (
            <div className="space-y-4">
              <div className={`rounded-2xl border p-4 ${cardCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold">
                      محرر مسار تصنيع الموديل ({model.code}) — المحطات الخمس المعتمدة
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6B6157] dark:text-[#A89C8E]">
                      المسار القياسي: <strong>التلبيس ← القص ← الخط الآلي ← الحلوق والبراويز ← التغليف</strong>. يمكنك السحب والإفلات أو استخدام أزرار التحريك للوحة المفاتيح مع التحقق الصارم من التبعيات.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-xl border border-[#DFD5C6] bg-[#FAF7F2] px-3 py-1.5 font-mono text-xs font-bold dark:border-[#3A332C] dark:bg-[#1A1715]" dir="ltr">
                      Total: {routingValidation.totalReferenceMinutes} min
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={restoreStandardRouting}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-3 py-1.5 text-xs font-bold text-[#8F5924] hover:bg-[#B87A3D]/20 dark:text-[#E2B078]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>استعادة المسار القياسي</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Routing Validation Status Banner */}
                <div
                  className={`mt-4 rounded-xl border p-3 text-xs ${
                    routingValidation.isValid
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
                      : "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200"
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    {routingValidation.isValid ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>مسار التصنيع صالح ومطابق لقواعد التبعيات وجاهز للنشر للطلبات الجديدة.</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                        <span>مسار غير صالح — سيُمنع نشر الكتالوج حتى تصحيح المخالفات التالية:</span>
                      </>
                    )}
                  </div>
                  {routingValidation.issues.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pr-5">
                      {routingValidation.issues.map((issue, i) => (
                        <li key={i}>{issue.messageAr}</li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Draggable + Keyboard-Accessible 5 Station Cards */}
                <div className="mt-4 space-y-2.5">
                  {sortedStations.map((step, idx) => {
                    const meta = STATION_META_BY_CODE[step.stationCode];
                    const isViolating = routingValidation.violatingStations.includes(
                      step.stationCode
                    );
                    return (
                      <div
                        key={step.stationCode}
                        draggable={canEdit}
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex !== null && dragIndex !== idx) {
                            moveStation(dragIndex, idx);
                          }
                          setDragIndex(null);
                        }}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 transition ${
                          isViolating
                            ? "border-rose-400 bg-rose-50/70 dark:border-rose-700 dark:bg-rose-950/25"
                            : darkMode
                              ? "border-[#3C342D] bg-[#1A1715]"
                              : "border-[#E3D9CB] bg-[#FCFBF9]"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-black ${
                              isViolating
                                ? "bg-rose-600 text-white"
                                : "bg-[#171412] text-white dark:bg-[#D19A5E] dark:text-[#171412]"
                            }`}
                          >
                            {idx + 1}
                          </div>
                          {canEdit && (
                            <GripVertical
                              className="h-4 w-4 shrink-0 cursor-grab text-[#8C7F70]"
                              aria-hidden="true"
                            />
                          )}
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold">{meta.nameAr}</span>
                              <span className="rounded bg-[#E9E1D5] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#4F463E] dark:bg-[#2F2A25] dark:text-[#C5B9AA]" dir="ltr">
                                {step.stationCode}
                              </span>
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
                                إلزامية في المسار
                              </span>
                              {isViolating && (
                                <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                  مخالفة تبعية!
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[#6B6157] dark:text-[#A89C8E]">
                              {meta.descriptionAr}
                              {meta.mustPrecede.length > 0 && (
                                <span className="mr-1.5 font-semibold text-[#8F5924] dark:text-[#D19A5E]">
                                  (يجب أن تسبق:{" "}
                                  {meta.mustPrecede
                                    .map((c) => STATION_META_BY_CODE[c].shortNameAr)
                                    .join("، ")}
                                  )
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1.5 text-xs font-semibold">
                            <span>المدة (د):</span>
                            <input
                              type="number"
                              min={1}
                              max={180}
                              disabled={!canEdit}
                              dir="ltr"
                              value={step.referenceMinutes}
                              onChange={(e) => {
                                const mins = Number(e.target.value) || 1;
                                setRoutingDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        stations: prev.stations.map((s) =>
                                          s.stationCode === step.stationCode
                                            ? { ...s, referenceMinutes: mins }
                                            : s
                                        ),
                                      }
                                    : prev
                                );
                                setDirty(true);
                              }}
                              className={`w-16 rounded-lg border px-2 py-1 text-center font-mono text-xs font-bold ${inputCls}`}
                            />
                          </label>

                          {canEdit && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveStation(idx, idx - 1)}
                                aria-label={`تحريك محطة ${meta.nameAr} لأعلى`}
                                title="تحريك لأعلى"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D9CEBE] bg-white text-[#171412] hover:bg-[#F3ECE2] disabled:opacity-35 dark:border-[#3A332C] dark:bg-[#24201C] dark:text-[#F5EFE7]"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === sortedStations.length - 1}
                                onClick={() => moveStation(idx, idx + 1)}
                                aria-label={`تحريك محطة ${meta.nameAr} لأسفل`}
                                title="تحريك لأسفل"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D9CEBE] bg-white text-[#171412] hover:bg-[#F3ECE2] disabled:opacity-35 dark:border-[#3A332C] dark:bg-[#24201C] dark:text-[#F5EFE7]"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Independent Post-Packaging Quality Check Gate (LOCKED — NEVER Station 6!) */}
                <div className="mt-4 rounded-2xl border-2 border-dashed border-[#0E6B4E]/45 bg-[#0E6B4E]/5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="h-5 w-5 text-[#0E6B4E]" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#0E6B4E] dark:text-emerald-300">
                            {INDEPENDENT_QC_GATE_INFO.nameAr}
                          </span>
                          <span className="rounded-md bg-[#0E6B4E] px-2 py-0.5 font-mono text-[10px] font-bold text-white" dir="ltr">
                            QUALITY_CHECK
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#4C5C56] dark:text-emerald-200/80">
                          {INDEPENDENT_QC_GATE_INFO.noteAr}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-900">
                      مقفل — إلزامي بعد التغليف
                    </span>
                  </div>
                </div>

                {/* Custom Exception Policy (optional documented exception when dependencies hold) */}
                {canEdit && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E6DDD1] pt-4 dark:border-[#352E28]">
                    <p className="text-xs text-[#6B6157] dark:text-[#A89C8E]">
                      تعديل المسار يحفظه في المسودة فقط؛ الأبواب التي بدأ تصنيعها في لوحة الإنتاج (10) والمحطة (11) تحتفظ بمعرف إصدار مسارها المعتمد.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSaveRoutingClick}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0B5940] disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      <span>حفظ مسودة المسار</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 3: BOM RULES STUDIO ===================== */}
          {subTab === "bom" && (
            <div className="space-y-4">
              <div className={`rounded-2xl border p-4 ${cardCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold">
                      استوديو قواعد قائمة المواد (BOM Rules & Safe Formula Studio)
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6B6157] dark:text-[#A89C8E]">
                      معادلات حسابية محدودة وآمنة (بدون <code className="font-mono" dir="ltr">eval</code> أو تنفيذ JavaScript) مع فصل كامل بين المعادلة الأساسية ونسبة الهالك ومنع احتساب الهالك مرتين.
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={startNewBomRule}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B5940]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>إضافة قاعدة BOM جديدة</span>
                    </button>
                  )}
                </div>

                {/* Inline Rule Editor Form */}
                {editingRule && (
                  <form
                    onSubmit={handleSaveRuleSubmit}
                    className={`mt-4 rounded-2xl border-2 border-[#B87A3D]/50 p-4 ${
                      darkMode ? "bg-[#1A1715]" : "bg-[#FFFDF9]"
                    }`}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <h4 className="text-sm font-bold text-[#8F5924] dark:text-[#E2B078]">
                        {isNewRule ? "إنشاء قاعدة BOM جديدة" : `تحرير القاعدة: ${editingRule.code}`}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setEditingRule(null)}
                        className="text-xs font-bold text-[#6B6157] hover:text-[#171412]"
                      >
                        إلغاء
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold">رمز القاعدة</label>
                        <input
                          type="text"
                          required
                          dir="ltr"
                          value={editingRule.code}
                          onChange={(e) =>
                            setEditingRule({ ...editingRule, code: e.target.value })
                          }
                          className={`w-full rounded-xl border px-3 py-2 font-mono text-xs ${inputCls}`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-semibold">وصف القاعدة بالعربية</label>
                        <input
                          type="text"
                          required
                          value={editingRule.nameAr}
                          onChange={(e) =>
                            setEditingRule({ ...editingRule, nameAr: e.target.value })
                          }
                          className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">المادة المرتبطة</label>
                        <select
                          value={editingRule.materialId}
                          onChange={(e) => {
                            const mat = activeMaterials.find((m) => m.id === e.target.value);
                            setEditingRule({
                              ...editingRule,
                              materialId: e.target.value,
                              wasteRate: mat?.defaultWasteRate ?? editingRule.wasteRate,
                              roundingPolicy:
                                mat?.unitKind === "PIECE"
                                  ? "CEIL_INTEGER"
                                  : "ROUND_UNIT_PRECISION",
                            });
                          }}
                          className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                        >
                          {activeMaterials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} — {m.nameAr} ({m.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">نوع الاحتياج</label>
                        <select
                          value={editingRule.requirementType}
                          onChange={(e) =>
                            setEditingRule({
                              ...editingRule,
                              requirementType: e.target.value as CatalogBomRule["requirementType"],
                            })
                          }
                          className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                        >
                          <option value="FIXED_PER_DOOR">ثابت لكل باب</option>
                          <option value="DIMENSION_BASED">مرتبط بالمقاس</option>
                          <option value="OPTION_BASED">مرتبط بالخيار</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          نسبة الهالك (%) — منفصلة عن المعادلة
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          step={0.5}
                          dir="ltr"
                          value={Math.round(editingRule.wasteRate * 1000) / 10}
                          onChange={(e) =>
                            setEditingRule({
                              ...editingRule,
                              wasteRate: Math.max(0, Math.min(0.5, (Number(e.target.value) || 0) / 100)),
                            })
                          }
                          className={`w-full rounded-xl border px-3 py-2 font-mono text-xs font-bold ${inputCls}`}
                        />
                      </div>
                    </div>

                    {/* Safe Formula Editor */}
                    <div className="mt-3">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-bold">
                          معادلة الكمية الآمنة (Safe Math Formula)
                        </label>
                        <div className="flex flex-wrap items-center gap-1">
                          {ALLOWED_FORMULA_VARIABLES.map((v) => (
                            <button
                              key={v.name}
                              type="button"
                              onClick={() =>
                                setEditingRule({
                                  ...editingRule,
                                  formula: `${editingRule.formula} ${v.name}`.trim(),
                                })
                              }
                              title={`${v.labelAr} (${v.unitAr})`}
                              className="rounded-md border border-[#DFD5C6] bg-[#FAF6EF] px-2 py-0.5 font-mono text-[10px] font-bold text-[#5C534B] hover:border-[#0E6B4E] hover:text-[#0E6B4E] dark:border-[#3A332C] dark:bg-[#26221E] dark:text-[#CFC3B5]"
                              dir="ltr"
                            >
                              +{v.name}
                            </button>
                          ))}
                          {ALLOWED_FORMULA_FUNCTIONS.map((f) => (
                            <button
                              key={f.name}
                              type="button"
                              onClick={() =>
                                setEditingRule({
                                  ...editingRule,
                                  formula: `${f.name}(${editingRule.formula})`,
                                })
                              }
                              title={f.descriptionAr}
                              className="rounded-md border border-emerald-300/60 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                              dir="ltr"
                            >
                              {f.signature}
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="text"
                        required
                        dir="ltr"
                        value={editingRule.formula}
                        onChange={(e) =>
                          setEditingRule({ ...editingRule, formula: e.target.value })
                        }
                        placeholder="door_count * 1"
                        className={`w-full rounded-xl border px-3 py-2.5 font-mono text-sm font-bold outline-none ${
                          editingRuleEval && !editingRuleEval.valid
                            ? "border-rose-500 bg-rose-50/40 text-rose-900 dark:bg-rose-950/20 dark:text-rose-200"
                            : inputCls
                        }`}
                      />

                      {/* Live Parse / Evaluation Feedback */}
                      {editingRuleEval && (
                        <div
                          className={`mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                            editingRuleEval.valid
                              ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
                              : "border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200"
                          }`}
                        >
                          {editingRuleEval.valid && editingRuleEval.value !== null ? (
                            <>
                              <div className="flex items-center gap-2">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                <span>
                                  معاينة لعدد{" "}
                                  <strong className="font-mono" dir="ltr">{bomTestDoors}</strong>{" "}
                                  باب ({previewWidthMm}×{previewHeightMm} مم): الأساسي ={" "}
                                  <strong className="font-mono" dir="ltr">
                                    {editingRuleEval.value.toFixed(2)}
                                  </strong>{" "}
                                  ·{" "}
                                  {editingRuleEval.usesWasteRate || editingRule.formulaIncludesWaste ? (
                                    <span className="font-bold text-amber-800 dark:text-amber-300">
                                      الهالك مضمّن داخل المعادلة (لن يُطبّق مرتين)
                                    </span>
                                  ) : (
                                    <>
                                      الهالك ({Math.round(editingRule.wasteRate * 100)}%) ={" "}
                                      <strong className="font-mono" dir="ltr">
                                        {(editingRuleEval.value * editingRule.wasteRate).toFixed(2)}
                                      </strong>{" "}
                                      · الإجمالي ={" "}
                                      <strong className="font-mono" dir="ltr">
                                        {(
                                          editingRuleEval.value *
                                          (1 + editingRule.wasteRate)
                                        ).toFixed(2)}
                                      </strong>
                                    </>
                                  )}
                                </span>
                              </div>
                              <label className="flex items-center gap-1 text-[11px]">
                                <span>اختبار عدد الأبواب:</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={500}
                                  dir="ltr"
                                  value={bomTestDoors}
                                  onChange={(e) => setBomTestDoors(Math.max(1, Number(e.target.value) || 1))}
                                  className="w-16 rounded border border-emerald-400 bg-white px-1.5 py-0.5 text-center font-mono text-xs text-[#171412]"
                                />
                              </label>
                            </>
                          ) : (
                            <div className="flex items-center gap-2 font-bold">
                              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                              <span>{editingRuleEval.errorAr}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Structured Conditions Builder (ZERO JS!) */}
                    <div className="mt-3 rounded-xl border border-[#E5DDD1] p-3 dark:border-[#38312A]">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-bold">
                          شروط تطبيق القاعدة (شروط منظمة بدون كود برمجي)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingRule({
                              ...editingRule,
                              conditions: [
                                ...editingRule.conditions,
                                { field: "modelCode", operator: "eq", value: model.code },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#171412]/10 px-2.5 py-1 text-[11px] font-bold hover:bg-[#171412]/20 dark:bg-white/10"
                        >
                          <Plus className="h-3 w-3" />
                          <span>إضافة شرط</span>
                        </button>
                      </div>
                      {editingRule.conditions.length === 0 ? (
                        <p className="text-[11px] text-[#6B6157]">
                          بدون شروط — تُطبّق هذه القاعدة على جميع تكوينات الأبواب.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {editingRule.conditions.map((cond, cIdx) => (
                            <div key={cIdx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                              <select
                                value={cond.field}
                                onChange={(e) => {
                                  const next = [...editingRule.conditions];
                                  next[cIdx] = {
                                    ...cond,
                                    field: e.target.value as CatalogBomCondition["field"],
                                  };
                                  setEditingRule({ ...editingRule, conditions: next });
                                }}
                                className={`rounded-lg border px-2 py-1.5 text-xs sm:col-span-4 ${inputCls}`}
                              >
                                {BOM_CONDITION_FIELDS_META.map((fm) => (
                                  <option key={fm.field} value={fm.field}>
                                    {fm.labelAr}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={cond.operator}
                                onChange={(e) => {
                                  const next = [...editingRule.conditions];
                                  next[cIdx] = {
                                    ...cond,
                                    operator: e.target.value as CatalogBomCondition["operator"],
                                  };
                                  setEditingRule({ ...editingRule, conditions: next });
                                }}
                                className={`rounded-lg border px-2 py-1.5 text-xs sm:col-span-3 ${inputCls}`}
                              >
                                {BOM_CONDITION_OPERATORS_META.map((om) => (
                                  <option key={om.operator} value={om.operator}>
                                    {om.labelAr}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                dir="ltr"
                                value={Array.isArray(cond.value) ? cond.value.join(",") : String(cond.value)}
                                onChange={(e) => {
                                  const next = [...editingRule.conditions];
                                  next[cIdx] = { ...cond, value: e.target.value };
                                  setEditingRule({ ...editingRule, conditions: next });
                                }}
                                className={`rounded-lg border px-2 py-1.5 font-mono text-xs sm:col-span-4 ${inputCls}`}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingRule({
                                    ...editingRule,
                                    conditions: editingRule.conditions.filter((_, i) => i !== cIdx),
                                  })
                                }
                                className="inline-flex items-center justify-center rounded-lg border border-rose-300 text-rose-600 hover:bg-rose-50 sm:col-span-1"
                                aria-label="حذف الشرط"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={editingRule.formulaIncludesWaste}
                          onChange={(e) =>
                            setEditingRule({
                              ...editingRule,
                              formulaIncludesWaste: e.target.checked,
                            })
                          }
                        />
                        <span>المعادلة نفسها تشمل الهالك (تعطيل تطبيق نسبة الهالك الخارجية)</span>
                      </label>
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B5940] disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>حفظ قاعدة BOM في المسودة</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Existing BOM Rules Engineering Table */}
                <div className="mt-4 overflow-x-auto rounded-xl border border-[#E5DDD1] dark:border-[#38312A]">
                  <table className="w-full min-w-[740px] border-collapse text-right text-xs">
                    <thead>
                      <tr className={darkMode ? "bg-[#1A1715] text-[#BDB2A4]" : "bg-[#F6F2EB] text-[#5C534B]"}>
                        <th className="px-3 py-2.5 font-bold">القاعدة والمادة</th>
                        <th className="px-3 py-2.5 font-bold">المعادلة الآمنة</th>
                        <th className="px-3 py-2.5 font-bold">الهالك</th>
                        <th className="px-3 py-2.5 font-bold">الشروط</th>
                        <th className="px-3 py-2.5 font-bold">التحقق</th>
                        {canEdit && <th className="px-3 py-2.5 font-bold">إجراءات</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE5DA] dark:divide-[#322C26]">
                      {draftSnapshot.bomRules.map((r) => {
                        const mat: CatalogMaterialMasterItem | undefined = activeMaterials.find(
                          (m) => m.id === r.materialId
                        );
                        const parseCheck = parseBomFormula(r.formula);
                        const validMat = Boolean(mat && mat.status === "ACTIVE");
                        const ruleOk = parseCheck.valid && validMat;
                        return (
                          <tr key={r.id} className="hover:bg-[#FAF6F0]/70 dark:hover:bg-white/5">
                            <td className="px-3 py-2.5">
                              <div className="font-bold">{r.nameAr}</div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#6B6157] dark:text-[#A89C8E]">
                                <span className="font-mono" dir="ltr">{r.code}</span>
                                <span>·</span>
                                <span className="font-mono" dir="ltr">{mat?.code ?? r.materialId}</span>
                                <span>({mat?.unit ?? "—"})</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <code
                                dir="ltr"
                                className="inline-block rounded-lg bg-[#171412]/5 px-2 py-1 font-mono text-[11px] font-bold text-[#171412] dark:bg-white/10 dark:text-[#F5EFE7]"
                              >
                                {r.formula}
                              </code>
                            </td>
                            <td className="px-3 py-2.5 font-mono font-bold" dir="ltr">
                              {Math.round(r.wasteRate * 100)}%
                            </td>
                            <td className="px-3 py-2.5 text-[11px]">
                              {r.conditions.length === 0 ? (
                                <span className="text-[#7A6F64]">عامة (كل الأبواب)</span>
                              ) : (
                                r.conditions.map((c, ci) => (
                                  <span
                                    key={ci}
                                    dir="ltr"
                                    className="ml-1 inline-block rounded bg-[#B87A3D]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#8F5924] dark:text-[#E2B078]"
                                  >
                                    {c.field} {c.operator} {String(c.value)}
                                  </span>
                                ))
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {ruleOk ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                                  <CheckCircle2 className="h-3 w-3" />
                                  صالحة
                                </span>
                              ) : (
                                <span
                                  title={parseCheck.errorAr ?? "مادة مؤرشفة أو غير موجودة"}
                                  className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-900"
                                >
                                  <AlertTriangle className="h-3 w-3" />
                                  خطأ يمنع النشر
                                </span>
                              )}
                            </td>
                            {canEdit && (
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingRule(structuredClone(r));
                                      setIsNewRule(false);
                                    }}
                                    className="rounded-lg border border-[#D9CEBE] px-2 py-1 text-[11px] font-bold hover:bg-[#F3ECE2] dark:border-[#3A332C]"
                                  >
                                    تحرير
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteBomRule(r.id)}
                                    className="rounded-lg border border-rose-300 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                                  >
                                    إزالة
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Unsaved Changes Protection Modal */}
        {confirmLeaveOpen && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/50 p-4">
            <div className={`w-full max-w-md rounded-2xl border p-5 shadow-xl ${cardCls}`}>
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="text-sm font-bold">توجد تعديلات غير محفوظة في المحرر</h3>
              </div>
              <p className="mt-2 text-xs text-[#5C534B] dark:text-[#BDB2A4]">
                مغادرة محرر الموديل الآن ستؤدي إلى تجاهل التعديلات الأخيرة غير المحفوظة في المسودة.
              </p>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLeaveOpen(false)}
                  className="rounded-xl border border-[#D9CEBE] px-3.5 py-2 text-xs font-bold"
                >
                  متابعة التحرير
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDirty(false);
                    setConfirmLeaveOpen(false);
                    onClose();
                  }}
                  className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  إلغاء التعديلات والمغادرة
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
