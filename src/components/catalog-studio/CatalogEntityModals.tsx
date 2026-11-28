"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  GitCompare,
  History,
  ImagePlus,
  Layers,
  Lock,
  RefreshCcw,
  Rocket,
  Save,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import { MATERIAL_CATEGORY_LABELS_AR } from "@/domain/catalog-studio/config";
import {
  buildCatalogExportBundle,
  computeCatalogDiff,
  computeFinishStockAvailability,
  getMaterialDependencies,
  validateCatalogImportJson,
} from "@/domain/catalog-studio/engine";
import type {
  CatalogAuditEventDto,
  CatalogDiffSummary,
  CatalogFinishItem,
  CatalogFinishVisualPattern,
  CatalogFinishVisibilityPolicy,
  CatalogFrameTrimItem,
  CatalogLockItem,
  CatalogMaterialCategory,
  CatalogMaterialMasterItem,
  CatalogSnapshotPayload,
  CatalogValidationError,
  CatalogVersionRecordDto,
  ComputedCompatibilityCell,
  LiveInventoryMaterialRef,
} from "@/domain/catalog-studio/types";
import { formatRiyadhDateTime } from "@/domain/work-orders/constants";

function ModalFrame({
  open,
  title,
  subtitle,
  maxWidth = "max-w-2xl",
  darkMode,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  darkMode: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`flex max-h-[92vh] w-full ${maxWidth} flex-col overflow-hidden rounded-3xl border shadow-2xl ${
          darkMode
            ? "border-[#38312A] bg-[#1A1715] text-[#F5EFE7]"
            : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412]"
        }`}
      >
        <div
          className={`flex items-center justify-between gap-3 border-b px-5 py-4 ${
            darkMode ? "border-[#342D27] bg-[#211D1A]" : "border-[#E3D9CB] bg-white"
          }`}
        >
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#6B6157] dark:text-[#A89C8E]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#DFD5C6] bg-white text-[#171412] hover:bg-[#F4EEE5] dark:border-[#3A332C] dark:bg-[#26221E] dark:text-[#F5EFE7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

// ============================================================================
// 1. FINISH EDITOR MODAL (WITH LIVE INVENTORY PREVIEW & THRESHOLD CONTROL)
// ============================================================================

export function FinishEditorModal({
  open,
  finish,
  isNew,
  materials,
  liveInventoryByMaterialId,
  canEdit,
  busy,
  darkMode,
  onClose,
  onSave,
}: {
  open: boolean;
  finish: CatalogFinishItem | null;
  isNew: boolean;
  materials: CatalogMaterialMasterItem[];
  liveInventoryByMaterialId: Record<string, LiveInventoryMaterialRef>;
  canEdit: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSave: (finish: CatalogFinishItem, isNew: boolean, reasonAr?: string) => Promise<void>;
}) {
  const [form, setForm] = useState<CatalogFinishItem | null>(null);
  const [deltaSar, setDeltaSar] = useState("0");
  const [reasonAr, setReasonAr] = useState("");

  useEffect(() => {
    if (!open || !finish) return;
    setForm(structuredClone(finish));
    setDeltaSar((finish.priceDeltaHalala / 100).toFixed(2));
    setReasonAr("");
  }, [open, finish]);

  const livePreview = useMemo(() => {
    if (!form) return null;
    return computeFinishStockAvailability(form, liveInventoryByMaterialId);
  }, [form, liveInventoryByMaterialId]);

  if (!open || !form) return null;

  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  const filmMaterials = materials.filter(
    (m) => m.category === "DECORATIVE_FILMS" || m.id === form.linkedMaterialId
  );

  const handleTextureUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setForm({ ...form, customImageDataUrl: reader.result, customImageName: file.name });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <ModalFrame
      open={open}
      title={isNew ? "إضافة لون / فيلم تشطيب جديد" : `تحرير اللون: ${form.nameAr} (${form.sku})`}
      subtitle="إدارة فرق السعر والمادة المخزنية المرتبطة وحد الإتاحة (دون تعديل الرصيد الفعلي في شاشة المخزون 14)."
      darkMode={darkMode}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const halala = Math.round((Number(deltaSar) || 0) * 100);
          await onSave({ ...form, priceDeltaHalala: halala }, isNew, reasonAr.trim() || undefined);
          onClose();
        }}
        className="space-y-4 text-xs"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-bold">اسم اللون بالعربية *</label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              className={`w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">الاسم الإنجليزي</label>
            <input
              type="text"
              dir="ltr"
              disabled={!canEdit}
              value={form.nameEn}
              onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
              className={`w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">رمز اللون (فريد) *</label>
            <input
              type="text"
              required
              dir="ltr"
              disabled={!canEdit || !isNew}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase() })}
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm disabled:opacity-60 ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">رمز SKU *</label>
            <input
              type="text"
              required
              dir="ltr"
              disabled={!canEdit}
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })}
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">فرق السعر (ر.س — موجب أو صفر أو تخفيض)</label>
            <input
              type="number"
              step="0.01"
              dir="ltr"
              disabled={!canEdit}
              value={deltaSar}
              onChange={(e) => setDeltaSar(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">المادة المخزنية المرتبطة (أفلام التشطيب)</label>
            <select
              disabled={!canEdit}
              value={form.linkedMaterialId}
              onChange={(e) => setForm({ ...form, linkedMaterialId: e.target.value })}
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            >
              {filmMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.nameAr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold">نمط العينة المرئية (SVG)</label>
            <select
              disabled={!canEdit}
              value={form.visualPattern}
              onChange={(e) =>
                setForm({
                  ...form,
                  visualPattern: e.target.value as CatalogFinishVisualPattern,
                })
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            >
              <option value="solid_white">أبيض ثلجي سادة مطفي</option>
              <option value="wood_light_oak">خشب بلوط فاتح</option>
              <option value="wood_natural_teak">خشب ساج طبيعي</option>
              <option value="solid_charcoal">رمادي فحمي سادة</option>
              <option value="wood_dark_walnut">خشب جوز داكن</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold">سياسة ظهور اللون للعميل</label>
            <select
              disabled={!canEdit}
              value={form.visibilityPolicy}
              onChange={(e) =>
                setForm({
                  ...form,
                  visibilityPolicy: e.target.value as CatalogFinishVisibilityPolicy,
                })
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            >
              <option value="SHOW_UNAVAILABLE_BADGE">إظهار شارة «غير متاح حالياً» عند انخفاض المتاح</option>
              <option value="HIDE_WHEN_UNAVAILABLE">إخفاء من الطلبات الجديدة عند انخفاض المتاح</option>
              <option value="ALWAYS_HIDDEN">مخفي يدوياً عن الطلبات الجديدة</option>
            </select>
          </div>
        </div>

        {/* Availability Threshold vs Live Screen 14 Stock (READ-ONLY STOCK!) */}
        <div
          className={`rounded-2xl border p-4 ${
            darkMode ? "border-[#38312A] bg-[#211D1A]" : "border-[#E3D9CB] bg-white"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold">قاعدة حد توفر اللون (متكاملة مع شاشة المخزون 14)</h3>
            <span className="rounded-md bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
              الرصيد الفعلي للقراءة فقط — لا يتعدل من الكتالوج
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E5DDD1] bg-[#FAF7F2] p-2.5 dark:border-[#3A332C] dark:bg-[#171412]">
              <div className="text-[10px] text-[#6B6157]">الرصيد الفعلي (شاشة 14)</div>
              <div className="mt-0.5 font-mono text-sm font-black" dir="ltr">
                {livePreview?.onHand ?? 0} m²
              </div>
            </div>
            <div className="rounded-xl border border-[#E5DDD1] bg-[#FAF7F2] p-2.5 dark:border-[#3A332C] dark:bg-[#171412]">
              <div className="text-[10px] text-[#6B6157]">المحجوز للطلبات</div>
              <div className="mt-0.5 font-mono text-sm font-black text-amber-700" dir="ltr">
                {livePreview?.reserved ?? 0} m²
              </div>
            </div>
            <div className="rounded-xl border border-[#E5DDD1] bg-[#FAF7F2] p-2.5 dark:border-[#3A332C] dark:bg-[#171412]">
              <div className="text-[10px] text-[#6B6157]">المتاح للتخصيص</div>
              <div className="mt-0.5 font-mono text-sm font-black text-[#0E6B4E]" dir="ltr">
                {livePreview?.available ?? 0} m²
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold">
                حد إتاحة اللون (م²) — يُدار هنا
              </label>
              <input
                type="number"
                min={0}
                step={1}
                dir="ltr"
                disabled={!canEdit}
                value={form.customerAvailabilityThreshold}
                onChange={(e) =>
                  setForm({
                    ...form,
                    customerAvailabilityThreshold: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className={`w-full rounded-xl border px-3 py-1.5 font-mono text-sm font-black ${inputCls}`}
              />
            </div>
          </div>

          {livePreview && (
            <div
              className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                livePreview.availableForNewOrders
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                  : "border-amber-300 bg-amber-50 text-amber-950"
              }`}
            >
              {livePreview.availableForNewOrders ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              )}
              <span>
                النتيجة الفورية: {livePreview.statusLabelAr}
                {livePreview.blockingReasonAr ? ` — ${livePreview.blockingReasonAr}` : ""}
              </span>
            </div>
          )}
        </div>

        {/* Optional Local Texture Image Upload */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5DDD1] p-3 dark:border-[#38312A]">
          <div>
            <div className="font-bold">صورة ملمس محلية اختيارية (FileReader)</div>
            <div className="text-[11px] text-[#6B6157]">
              {form.customImageName ? `الملف المختار: ${form.customImageName}` : "يُعرض حالياً ملمس SVG مضمن عالي الدقة."}
            </div>
          </div>
          {canEdit && (
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-3 py-1.5 font-bold text-[#8F5924]">
                <ImagePlus className="h-3.5 w-3.5" />
                <span>اختيار عينة</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleTextureUpload(e.target.files?.[0] ?? null)}
                />
              </label>
              {form.customImageDataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setForm({ ...form, customImageDataUrl: null, customImageName: null })
                  }
                  className="rounded-xl border border-rose-300 px-2.5 py-1.5 font-bold text-rose-700"
                >
                  إزالة
                </button>
              )}
            </div>
          )}
        </div>

        <div>
          <label className="mb-1 block font-bold">وصف التشطيب</label>
          <textarea
            rows={2}
            disabled={!canEdit}
            value={form.descriptionAr}
            onChange={(e) => setForm({ ...form, descriptionAr: e.target.value })}
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          />
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <input
              type="text"
              value={reasonAr}
              onChange={(e) => setReasonAr(e.target.value)}
              placeholder="سبب التعديل (اختياري للتدقيق)..."
              className={`min-w-[220px] flex-1 rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0B5940] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>حفظ تعديل اللون في المسودة</span>
            </button>
          </div>
        )}
      </form>
    </ModalFrame>
  );
}

// ============================================================================
// 2. LOCK EDITOR MODAL
// ============================================================================

export function LockEditorModal({
  open,
  lock,
  isNew,
  materials,
  models,
  canEdit,
  busy,
  darkMode,
  onClose,
  onSave,
}: {
  open: boolean;
  lock: CatalogLockItem | null;
  isNew: boolean;
  materials: CatalogMaterialMasterItem[];
  models: CatalogSnapshotPayload["models"];
  canEdit: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSave: (lock: CatalogLockItem, isNew: boolean) => Promise<void>;
}) {
  const [form, setForm] = useState<CatalogLockItem | null>(null);
  const [deltaSar, setDeltaSar] = useState("0");

  useEffect(() => {
    if (!open || !lock) return;
    setForm(structuredClone(lock));
    setDeltaSar((lock.priceDeltaHalala / 100).toFixed(2));
  }, [open, lock]);

  if (!open || !form) return null;

  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <ModalFrame
      open={open}
      title={isNew ? "إضافة نوع قفل جديد" : `تحرير القفل: ${form.nameAr}`}
      subtitle="ربط القفل بالمادة المخزنية وفرق السعر والموديلات المتوافقة ضمن المسودة."
      darkMode={darkMode}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await onSave(
            { ...form, priceDeltaHalala: Math.round((Number(deltaSar) || 0) * 100) },
            isNew
          );
          onClose();
        }}
        className="space-y-3 text-xs"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-bold">رمز القفل *</label>
            <input
              type="text"
              required
              dir="ltr"
              disabled={!canEdit || !isNew}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm disabled:opacity-60 ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">اسم القفل بالعربية *</label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              className={`w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">نوع القفل</label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.lockTypeAr}
              onChange={(e) => setForm({ ...form, lockTypeAr: e.target.value })}
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">فرق السعر (ر.س)</label>
            <input
              type="number"
              step="0.01"
              dir="ltr"
              disabled={!canEdit}
              value={deltaSar}
              onChange={(e) => setDeltaSar(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold ${inputCls}`}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-bold">المادة المرتبطة في BOM</label>
            <select
              disabled={!canEdit}
              value={form.linkedMaterialId}
              onChange={(e) => setForm({ ...form, linkedMaterialId: e.target.value })}
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            >
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.nameAr} ({m.unit})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block font-bold">الموديلات المتوافقة</label>
          <div className="flex flex-wrap gap-2">
            {models.map((m) => {
              const checked = form.compatibleModelCodes.includes(m.code);
              return (
                <label
                  key={m.code}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD5C6] px-3 py-1.5 dark:border-[#3A332C]"
                >
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...form.compatibleModelCodes, m.code]
                        : form.compatibleModelCodes.filter((c) => c !== m.code);
                      setForm({ ...form, compatibleModelCodes: next });
                    }}
                  />
                  <span className="font-mono font-bold" dir="ltr">{m.code}</span>
                  <span>({m.nameAr})</span>
                </label>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1 block font-bold">الوصف</label>
          <textarea
            rows={2}
            disabled={!canEdit}
            value={form.descriptionAr}
            onChange={(e) => setForm({ ...form, descriptionAr: e.target.value })}
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          />
        </div>

        {canEdit && (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0B5940] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>حفظ القفل في المسودة</span>
            </button>
          </div>
        )}
      </form>
    </ModalFrame>
  );
}

// ============================================================================
// 3. FRAME / TRIM EDITOR MODAL
// ============================================================================

export function FrameTrimEditorModal({
  open,
  item,
  isNew,
  materials,
  models,
  canEdit,
  busy,
  darkMode,
  onClose,
  onSave,
}: {
  open: boolean;
  item: CatalogFrameTrimItem | null;
  isNew: boolean;
  materials: CatalogMaterialMasterItem[];
  models: CatalogSnapshotPayload["models"];
  canEdit: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSave: (item: CatalogFrameTrimItem, isNew: boolean) => Promise<void>;
}) {
  const [form, setForm] = useState<CatalogFrameTrimItem | null>(null);
  const [deltaSar, setDeltaSar] = useState("0");

  useEffect(() => {
    if (!open || !item) return;
    setForm(structuredClone(item));
    setDeltaSar((item.priceDeltaHalala / 100).toFixed(2));
  }, [open, item]);

  if (!open || !form) return null;

  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  const rangeInvalid =
    form.minWallThicknessMm < 0 ||
    form.maxWallThicknessMm < form.minWallThicknessMm ||
    form.maxWallThicknessMm > 300;

  return (
    <ModalFrame
      open={open}
      title={isNew ? "إضافة مكون حلق أو برواز" : `تحرير: ${form.nameAr} (${form.code})`}
      subtitle="تحديد نطاق سماكة الجدار، فرق السعر، والمادة المرتبطة بقواعد BOM."
      darkMode={darkMode}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (rangeInvalid) return;
          await onSave(
            { ...form, priceDeltaHalala: Math.round((Number(deltaSar) || 0) * 100) },
            isNew
          );
          onClose();
        }}
        className="space-y-3 text-xs"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-bold">الرمز *</label>
            <input
              type="text"
              required
              dir="ltr"
              disabled={!canEdit || !isNew}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm disabled:opacity-60 ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">النوع</label>
            <select
              disabled={!canEdit || !isNew}
              value={form.itemKind}
              onChange={(e) =>
                setForm({
                  ...form,
                  itemKind: e.target.value as CatalogFrameTrimItem["itemKind"],
                })
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            >
              <option value="FRAME">حلق (Frame / Jamb)</option>
              <option value="ARCHITRAVE">برواز (Architrave Trim)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-bold">الاسم بالعربية *</label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              className={`w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">أدنى سماكة جدار (مم)</label>
            <input
              type="number"
              min={1}
              max={250}
              dir="ltr"
              disabled={!canEdit}
              value={form.minWallThicknessMm}
              onChange={(e) =>
                setForm({ ...form, minWallThicknessMm: Number(e.target.value) || 0 })
              }
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">أقصى سماكة جدار (مم)</label>
            <input
              type="number"
              min={1}
              max={300}
              dir="ltr"
              disabled={!canEdit}
              value={form.maxWallThicknessMm}
              onChange={(e) =>
                setForm({ ...form, maxWallThicknessMm: Number(e.target.value) || 0 })
              }
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm ${inputCls}`}
            />
          </div>
          {rangeInvalid && (
            <div className="sm:col-span-2 rounded-xl border border-rose-400 bg-rose-50 px-3 py-2 font-bold text-rose-800">
              نطاق سماكة الجدار غير منطقي (يجب أن يكون الحد الأدنى ≤ الحد الأعلى ولا يتجاوز 300 مم).
            </div>
          )}
          <div>
            <label className="mb-1 block font-bold">فرق السعر (ر.س)</label>
            <input
              type="number"
              step="0.01"
              dir="ltr"
              disabled={!canEdit}
              value={deltaSar}
              onChange={(e) => setDeltaSar(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">المادة المرتبطة في BOM</label>
            <select
              disabled={!canEdit}
              value={form.linkedMaterialId ?? ""}
              onChange={(e) =>
                setForm({ ...form, linkedMaterialId: e.target.value || null })
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            >
              <option value="">بدون مادة (مثال: بدون حلق / بدون برواز)</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.nameAr}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block font-bold">الموديلات المتوافقة</label>
          <div className="flex flex-wrap gap-2">
            {models.map((m) => {
              const checked = form.compatibleModelCodes.includes(m.code);
              return (
                <label
                  key={m.code}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD5C6] px-3 py-1.5 dark:border-[#3A332C]"
                >
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...form.compatibleModelCodes, m.code]
                        : form.compatibleModelCodes.filter((c) => c !== m.code);
                      setForm({ ...form, compatibleModelCodes: next });
                    }}
                  />
                  <span className="font-mono font-bold" dir="ltr">{m.code}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1 block font-bold">الوصف</label>
          <textarea
            rows={2}
            disabled={!canEdit}
            value={form.descriptionAr}
            onChange={(e) => setForm({ ...form, descriptionAr: e.target.value })}
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          />
        </div>

        {canEdit && (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={busy || rangeInvalid}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0B5940] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>حفظ المكون في المسودة</span>
            </button>
          </div>
        )}
      </form>
    </ModalFrame>
  );
}

// ============================================================================
// 4. MATERIAL MASTER DATA EDITOR & DEPENDENCY INSPECTOR (NO STOCK EDITING!)
// ============================================================================

export function MaterialEditorModal({
  open,
  material,
  isNew,
  draftSnapshot,
  liveInventory,
  canEdit,
  busy,
  darkMode,
  onClose,
  onSave,
}: {
  open: boolean;
  material: CatalogMaterialMasterItem | null;
  isNew: boolean;
  draftSnapshot: CatalogSnapshotPayload;
  liveInventory: LiveInventoryMaterialRef | null;
  canEdit: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSave: (
    material: CatalogMaterialMasterItem,
    isNew: boolean,
    confirmUnitMigration?: boolean
  ) => Promise<void>;
}) {
  const [form, setForm] = useState<CatalogMaterialMasterItem | null>(null);
  const [originalUnit, setOriginalUnit] = useState("");
  const [confirmUnitMigration, setConfirmUnitMigration] = useState(false);

  useEffect(() => {
    if (!open || !material) return;
    setForm(structuredClone(material));
    setOriginalUnit(material.unit);
    setConfirmUnitMigration(false);
  }, [open, material]);

  const deps = useMemo(() => {
    if (!form) return null;
    return getMaterialDependencies(draftSnapshot, form.id);
  }, [draftSnapshot, form]);

  if (!open || !form) return null;

  const unitChangedHistorically =
    !isNew && form.historicallyUsedInOrders && form.unit !== originalUnit;

  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <ModalFrame
      open={open}
      title={isNew ? "تعريف مادة خام / مكون جديد" : `تعريف المادة المرجعي: ${form.code}`}
      subtitle="إدارة تعريف المادة ووحدة القياس والهالك والتبعيات — الرصيد الفعلي وحركات الصرف تُدار حصراً في شاشة المخزون (14)."
      darkMode={darkMode}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (unitChangedHistorically && !confirmUnitMigration) return;
          await onSave(form, isNew, confirmUnitMigration);
          onClose();
        }}
        className="space-y-4 text-xs"
      >
        <div className="rounded-xl border border-sky-300 bg-sky-50/80 px-3 py-2 text-sky-950 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
          <strong>فصل الصلاحيات المعماري:</strong> لا توجد هنا حقول لتغيير الرصيد الفعلي أو إنشاء حركات توريد/صرف؛ تلك العمليات حصرية لشاشة المخزون 14.
          {liveInventory && (
            <span className="mr-1 font-mono" dir="ltr">
              (On-Hand: {liveInventory.onHand} | Available: {liveInventory.available} {liveInventory.unit})
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-bold">رمز المادة (فريد) *</label>
            <input
              type="text"
              required
              dir="ltr"
              disabled={!canEdit || !isNew}
              value={form.code}
              onChange={(e) =>
                setForm({
                  ...form,
                  code: e.target.value.toUpperCase(),
                  id: isNew ? e.target.value.toUpperCase() : form.id,
                })
              }
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm disabled:opacity-60 ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">التصنيف</label>
            <select
              disabled={!canEdit}
              value={form.category}
              onChange={(e) =>
                setForm({
                  ...form,
                  category: e.target.value as CatalogMaterialCategory,
                })
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            >
              {(Object.keys(MATERIAL_CATEGORY_LABELS_AR) as CatalogMaterialCategory[]).map(
                (cat) => (
                  <option key={cat} value={cat}>
                    {MATERIAL_CATEGORY_LABELS_AR[cat]}
                  </option>
                )
              )}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-bold">اسم المادة بالعربية *</label>
            <input
              type="text"
              required
              disabled={!canEdit}
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              className={`w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
            />
          </div>
          <div>
            <label className="mb-1 block font-bold">وحدة القياس</label>
            <select
              disabled={!canEdit}
              value={form.unit}
              onChange={(e) => {
                const u = e.target.value;
                setForm({
                  ...form,
                  unit: u,
                  unitKind: u === "قطعة" ? "PIECE" : "CONTINUOUS",
                  decimalPrecision: u === "قطعة" ? 0 : 2,
                });
              }}
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            >
              <option value="قطعة">قطعة (عدد صحيح)</option>
              <option value="متر">متر (طولي)</option>
              <option value="متر مربع">متر مربع (مساحة)</option>
              <option value="لفة">لفة</option>
              <option value="لتر">لتر</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold">نسبة الهالك الافتراضية (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              step={0.5}
              dir="ltr"
              disabled={!canEdit}
              value={Math.round(form.defaultWasteRate * 1000) / 10}
              onChange={(e) =>
                setForm({
                  ...form,
                  defaultWasteRate: Math.max(
                    0,
                    Math.min(0.5, (Number(e.target.value) || 0) / 100)
                  ),
                })
              }
              className={`w-full rounded-xl border px-3 py-2 font-mono text-sm font-bold ${inputCls}`}
            />
          </div>
        </div>

        {unitChangedHistorically && (
          <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 text-amber-950">
            <div className="font-bold">
              تحذير حماية البيانات التاريخية: هذه المادة مستخدمة في طلبات معتمدة سابقة بوحدة «{originalUnit}».
            </div>
            <label className="mt-2 flex items-center gap-2">
              <input
                type="checkbox"
                checked={confirmUnitMigration}
                onChange={(e) => setConfirmUnitMigration(e.target.checked)}
              />
              <span>أقر بتوثيق آلية ترحيل الوحدة للإصدار الجديد دون إعادة تفسير الكميات التاريخية.</span>
            </label>
          </div>
        )}

        <div>
          <label className="mb-1 block font-bold">وصف الاستخدام الصناعي</label>
          <textarea
            rows={2}
            disabled={!canEdit}
            value={form.usageDescriptionAr}
            onChange={(e) => setForm({ ...form, usageDescriptionAr: e.target.value })}
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          />
        </div>

        {/* Dependency Inspector */}
        {!isNew && deps && (
          <div className="rounded-2xl border border-[#E5DDD1] bg-white p-3.5 dark:border-[#38312A] dark:bg-[#211D1A]">
            <h4 className="mb-2 flex items-center gap-1.5 font-bold">
              <Layers className="h-4 w-4 text-[#0E6B4E]" />
              <span>التبعيات المرتبطة بهذه المادة ({deps.totalActiveDependents})</span>
            </h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-xl bg-[#FAF7F2] p-2.5 dark:bg-[#171412]">
                <div className="text-[11px] font-bold">قواعد BOM ({deps.bomRules.length})</div>
                <div className="mt-1 space-y-0.5 text-[11px] text-[#5C534B] dark:text-[#BDB2A4]">
                  {deps.bomRules.length === 0
                    ? "لا توجد"
                    : deps.bomRules.map((r) => (
                        <div key={r.id} className="font-mono" dir="ltr">
                          {r.code}
                        </div>
                      ))}
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF7F2] p-2.5 dark:bg-[#171412]">
                <div className="text-[11px] font-bold">الألوان والأقفال ({deps.finishes.length + deps.locks.length})</div>
                <div className="mt-1 space-y-0.5 text-[11px] text-[#5C534B] dark:text-[#BDB2A4]">
                  {deps.finishes.map((f) => (
                    <div key={f.id}>لون: {f.nameAr}</div>
                  ))}
                  {deps.locks.map((l) => (
                    <div key={l.id}>قفل: {l.nameAr}</div>
                  ))}
                  {deps.finishes.length + deps.locks.length === 0 && "لا توجد"}
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF7F2] p-2.5 dark:bg-[#171412]">
                <div className="text-[11px] font-bold">الحلوق والبراويز ({deps.framesAndTrims.length})</div>
                <div className="mt-1 space-y-0.5 text-[11px] text-[#5C534B] dark:text-[#BDB2A4]">
                  {deps.framesAndTrims.length === 0
                    ? "لا توجد"
                    : deps.framesAndTrims.map((ft) => <div key={ft.id}>{ft.nameAr}</div>)}
                </div>
              </div>
            </div>
          </div>
        )}

        {canEdit && (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={busy || (unitChangedHistorically && !confirmUnitMigration)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0B5940] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>حفظ تعريف المادة في المسودة</span>
            </button>
          </div>
        )}
      </form>
    </ModalFrame>
  );
}

// ============================================================================
// 5. COMPATIBILITY MATRIX CELL DETAIL MODAL
// ============================================================================

export function CompatibilityCellModal({
  open,
  cell,
  modelNameAr,
  finishNameAr,
  canEdit,
  busy,
  darkMode,
  onClose,
  onSave,
}: {
  open: boolean;
  cell: ComputedCompatibilityCell | null;
  modelNameAr: string;
  finishNameAr: string;
  canEdit: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onSave: (payload: {
    modelCode: string;
    finishCode: string;
    compatible: boolean;
    blockReasonAr: string | null;
    technicalNotesAr: string | null;
  }) => Promise<void>;
}) {
  const [compatible, setCompatible] = useState(true);
  const [blockReasonAr, setBlockReasonAr] = useState("");
  const [technicalNotesAr, setTechnicalNotesAr] = useState("");

  useEffect(() => {
    if (!open || !cell) return;
    setCompatible(cell.technicalCompatible);
    setBlockReasonAr(cell.rule.blockReasonAr ?? "");
    setTechnicalNotesAr(cell.rule.technicalNotesAr ?? "");
  }, [open, cell]);

  if (!open || !cell) return null;

  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <ModalFrame
      open={open}
      title={`توافق الموديل × اللون: ${modelNameAr} × ${finishNameAr}`}
      subtitle="الفصل التام بين التوافق الفني (يُدار هنا) والتوفر المخزني (يأتي حياً من شاشة المخزون 14)."
      maxWidth="max-w-lg"
      darkMode={darkMode}
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-[#E5DDD1] bg-white p-3 dark:border-[#38312A] dark:bg-[#211D1A]">
            <div className="text-[10px] text-[#6B6157]">التوافق الفني الحالي</div>
            <div className={`mt-1 text-sm font-bold ${cell.technicalCompatible ? "text-emerald-700" : "text-rose-700"}`}>
              {cell.technicalCompatible ? "متوافق فنياً" : "غير متوافق فنياً"}
            </div>
          </div>
          <div className="rounded-xl border border-[#E5DDD1] bg-white p-3 dark:border-[#38312A] dark:bg-[#211D1A]">
            <div className="text-[10px] text-[#6B6157]">التوفر المخزني الحي (شاشة 14)</div>
            <div className={`mt-1 text-sm font-bold ${cell.stockAvailable ? "text-emerald-700" : "text-amber-700"}`}>
              {cell.stockAvailable ? "متوفر للطلبات الجديدة" : "غير متوفر مخزنياً حالياً"}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <label className="block font-bold">قرار التوافق الفني داخل المسودة</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setCompatible(true)}
              className={`rounded-xl border px-3 py-2.5 font-bold transition ${
                compatible
                  ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                  : "border-[#DFD5C6] bg-white text-[#5C534B] dark:border-[#3A332C] dark:bg-[#211D1A]"
              }`}
            >
              ✓ متوافق فنياً
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setCompatible(false)}
              className={`rounded-xl border px-3 py-2.5 font-bold transition ${
                !compatible
                  ? "border-rose-500 bg-rose-50 text-rose-900"
                  : "border-[#DFD5C6] bg-white text-[#5C534B] dark:border-[#3A332C] dark:bg-[#211D1A]"
              }`}
            >
              ✕ غير متوافق فنياً
            </button>
          </div>
        </div>

        {!compatible && (
          <div>
            <label className="mb-1 block font-bold">
              سبب المنع الفني (إلزامي عند تعطيل قاعدة منشورة) *
            </label>
            <textarea
              rows={2}
              disabled={!canEdit}
              value={blockReasonAr}
              onChange={(e) => setBlockReasonAr(e.target.value)}
              placeholder="مثال: تعارض قشرة التلبيس مع قناة تثبيت الزجاج أو درجة الحرارة..."
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            />
          </div>
        )}

        <div>
          <label className="mb-1 block font-bold">ملاحظات فنية إضافية</label>
          <input
            type="text"
            disabled={!canEdit}
            value={technicalNotesAr}
            onChange={(e) => setTechnicalNotesAr(e.target.value)}
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#6B6157] dark:text-[#A89C8E]">
          <span>آخر تعديل: {cell.rule.updatedBy || "—"}</span>
          <span>{cell.rule.updatedAt ? formatRiyadhDateTime(cell.rule.updatedAt) : "—"}</span>
        </div>

        {canEdit && (
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#DFD5C6] px-4 py-2 font-bold"
            >
              إغلاق
            </button>
            <button
              type="button"
              disabled={busy || (!compatible && blockReasonAr.trim().length < 3)}
              onClick={async () => {
                await onSave({
                  modelCode: cell.modelCode,
                  finishCode: cell.finishCode,
                  compatible,
                  blockReasonAr: compatible ? null : blockReasonAr.trim(),
                  technicalNotesAr: technicalNotesAr.trim() || null,
                });
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 font-bold text-white hover:bg-[#0B5940] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>حفظ في المسودة (دون نشر تلقائي)</span>
            </button>
          </div>
        )}
      </div>
    </ModalFrame>
  );
}

// ============================================================================
// 6. ARCHIVE / REACTIVATE CONFIRMATION MODAL (NEVER HARD-DELETES!)
// ============================================================================

export function ArchiveConfirmModal({
  open,
  entityLabelAr,
  entityCode,
  targetStatus,
  dependentsCount,
  dependentsWarningAr,
  busy,
  darkMode,
  onClose,
  onConfirm,
}: {
  open: boolean;
  entityLabelAr: string;
  entityCode: string;
  targetStatus: "ACTIVE" | "ARCHIVED";
  dependentsCount: number;
  dependentsWarningAr: string | null;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onConfirm: (reasonAr: string) => Promise<void>;
}) {
  const [reasonAr, setReasonAr] = useState("");

  useEffect(() => {
    if (open) setReasonAr("");
  }, [open]);

  if (!open) return null;

  const isArchiving = targetStatus === "ARCHIVED";
  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <ModalFrame
      open={open}
      title={isArchiving ? `تأكيد أرشفة العنصر: ${entityLabelAr}` : `إعادة تنشيط العنصر: ${entityLabelAr}`}
      subtitle={`الرمز المرجعي: ${entityCode} — لا يتم حذف السجلات التاريخية نهائياً أبداً.`}
      maxWidth="max-w-lg"
      darkMode={darkMode}
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-2xl border border-[#E5DDD1] bg-white p-3.5 space-y-2 dark:border-[#38312A] dark:bg-[#211D1A]">
          <div className="flex justify-between">
            <span className="text-[#6B6157]">العنصر:</span>
            <span className="font-bold">{entityLabelAr}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6B6157]">الرمز المستقر:</span>
            <span className="font-mono font-bold" dir="ltr">{entityCode}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6B6157]">التعريفات النشطة المعتمدة عليه:</span>
            <span className={`font-mono font-bold ${dependentsCount > 0 ? "text-rose-700" : "text-emerald-700"}`} dir="ltr">
              {dependentsCount}
            </span>
          </div>
        </div>

        {isArchiving && dependentsWarningAr && (
          <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 text-amber-950">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>تحذير تبعيات نشطة</span>
            </div>
            <p className="mt-1">{dependentsWarningAr}</p>
          </div>
        )}

        <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 text-emerald-950">
          <ul className="list-disc space-y-1 pr-4">
            <li>
              {isArchiving
                ? "بعد نشر هذه المسودة، لن يظهر العنصر ضمن خيارات الطلبات الجديدة."
                : "بعد نشر هذه المسودة، سيعود العنصر متاحاً للطلبات الجديدة بنفس رمزه الأصلي دون إنشاء تكرار."}
            </li>
            <li>جميع الطلبات المعتمدة وسجلات الإنتاج التاريخية تبقى محفوظة وسليمة 100%.</li>
          </ul>
        </div>

        <div>
          <label className="mb-1 block font-bold">سبب الإجراء (يُسجَّل في سجل التدقيق)</label>
          <input
            type="text"
            value={reasonAr}
            onChange={(e) => setReasonAr(e.target.value)}
            placeholder="مثال: إيقاف الموديل للطلبات الجديدة مع بقاء الدعم التاريخي"
            className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#DFD5C6] px-4 py-2 font-bold"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              await onConfirm(reasonAr.trim());
              onClose();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold text-white disabled:opacity-50 ${
              isArchiving ? "bg-amber-700 hover:bg-amber-800" : "bg-[#0E6B4E] hover:bg-[#0B5940]"
            }`}
          >
            {isArchiving ? <Archive className="h-4 w-4" /> : <RefreshCcw className="h-4 w-4" />}
            <span>{isArchiving ? "تأكيد الأرشفة في المسودة" : "تأكيد إعادة التنشيط في المسودة"}</span>
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

// ============================================================================
// 7. PUBLISH REVIEW & DIFF MODAL (BLOCKS PUBLISH ON ERRORS!)
// ============================================================================

export function PublishReviewModal({
  open,
  currentPublishedVersion,
  activeDraftCode,
  diff,
  validationErrors,
  canPublish,
  busy,
  darkMode,
  onClose,
  onPublish,
}: {
  open: boolean;
  currentPublishedVersion: string;
  activeDraftCode: string;
  diff: CatalogDiffSummary;
  validationErrors: CatalogValidationError[];
  canPublish: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onPublish: (summaryAr: string, idempotencyKey: string) => Promise<void>;
}) {
  const [summaryAr, setSummaryAr] = useState("");
  const [publishKey, setPublishKey] = useState("");

  useEffect(() => {
    if (open) {
      setSummaryAr("");
      setPublishKey(`PUB-${activeDraftCode}-${Date.now().toString(36)}`);
    }
  }, [open, activeDraftCode]);

  if (!open) return null;

  const blocking = validationErrors.filter((e) => e.severity === "blocking");
  const warnings = validationErrors.filter((e) => e.severity === "warning");
  const canProceed = canPublish && blocking.length === 0 && diff.totalChanges > 0;

  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <ModalFrame
      open={open}
      title="مراجعة التغييرات ونشر إصدار كتالوج جديد"
      subtitle={`الإصدار المنشور حالياً: ${currentPublishedVersion} ← المسودة: ${activeDraftCode}`}
      maxWidth="max-w-3xl"
      darkMode={darkMode}
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        {/* Summary Counters */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-[#E5DDD1] bg-white p-3 dark:border-[#38312A] dark:bg-[#211D1A]">
            <div className="text-[10px] text-[#6B6157]">إجمالي العناصر المعدلة</div>
            <div className="mt-0.5 font-mono text-lg font-black text-[#0E6B4E]" dir="ltr">
              {diff.totalChanges}
            </div>
          </div>
          <div className="rounded-xl border border-[#E5DDD1] bg-white p-3 dark:border-[#38312A] dark:bg-[#211D1A]">
            <div className="text-[10px] text-[#6B6157]">قواعد BOM / المسارات</div>
            <div className="mt-0.5 font-mono text-lg font-black" dir="ltr">
              {diff.bomRulesChanged} / {diff.routingsChanged}
            </div>
          </div>
          <div className="rounded-xl border border-[#E5DDD1] bg-white p-3 dark:border-[#38312A] dark:bg-[#211D1A]">
            <div className="text-[10px] text-[#6B6157]">التوافق / الأرشفة</div>
            <div className="mt-0.5 font-mono text-lg font-black" dir="ltr">
              {diff.compatibilityChanged} / {diff.archivedOrReactivated}
            </div>
          </div>
          <div
            className={`rounded-xl border p-3 ${
              blocking.length > 0
                ? "border-rose-400 bg-rose-50 text-rose-900"
                : "border-emerald-300 bg-emerald-50 text-emerald-900"
            }`}
          >
            <div className="text-[10px]">أخطاء التحقق المانعة</div>
            <div className="mt-0.5 font-mono text-lg font-black" dir="ltr">
              {blocking.length}
            </div>
          </div>
        </div>

        {/* Blocking Errors */}
        {blocking.length > 0 && (
          <div className="rounded-2xl border border-rose-400 bg-rose-50 p-4 text-rose-950">
            <div className="flex items-center gap-2 font-bold">
              <AlertOctagon className="h-4 w-4 text-rose-600" />
              <span>لا يمكن نشر المسودة قبل معالجة الأخطاء المانعة التالية ({blocking.length}):</span>
            </div>
            <ul className="mt-2 list-disc space-y-1 pr-5">
              {blocking.map((err) => (
                <li key={err.id}>
                  <span className="font-mono font-bold" dir="ltr">[{err.entityCode}]</span>{" "}
                  {err.messageAr}
                </li>
              ))}
            </ul>
          </div>
        )}

        {warnings.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
            <div className="font-bold">تنبيهات تحقق ({warnings.length}):</div>
            <ul className="mt-1 list-disc pr-5">
              {warnings.map((w) => (
                <li key={w.id}>{w.messageAr}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Diff Table */}
        <div className="rounded-2xl border border-[#E5DDD1] bg-white p-3.5 dark:border-[#38312A] dark:bg-[#211D1A]">
          <h3 className="mb-2.5 font-bold">
            الفروقات التفصيلية بين الإصدار المنشور ({currentPublishedVersion}) والمسودة ({activeDraftCode})
          </h3>
          {diff.entries.length === 0 ? (
            <p className="py-4 text-center text-[#6B6157]">
              لا توجد تغييرات غير منشورة حالياً.
            </p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {diff.entries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-[#ECE5DA] bg-[#FCFBF8] p-2.5 dark:border-[#342D27] dark:bg-[#171412]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">{entry.entityLabelAr}</span>
                    <span className="rounded-md bg-[#B87A3D]/15 px-2 py-0.5 text-[10px] font-bold text-[#8F5924] dark:text-[#E2B078]">
                      {entry.fieldSummaryAr}
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <div className="rounded-lg bg-rose-50/70 px-2 py-1 text-[11px] text-rose-900 dark:bg-rose-950/30 dark:text-rose-200">
                      <strong>قبل (المنشور):</strong> {entry.beforeAr}
                    </div>
                    <div className="rounded-lg bg-emerald-50/70 px-2 py-1 text-[11px] text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                      <strong>بعد (المسودة):</strong> {entry.afterAr}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Impact Guarantee */}
        <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
          <strong>ضمان عدم الأثر الرجعي:</strong> سيسري الإصدار الجديد على <strong>الطلبات المستقبلية الجديدة فقط</strong>؛ وتظل جميع الطلبات المعتمدة السابقة (مثل <span className="font-mono" dir="ltr">ORD-2026-0042</span> و <span className="font-mono" dir="ltr">ORD-2026-0038</span>) والأبواب قيد الإنتاج محتفظة بلقطاتها وأسعارها ومساراتها المعتمدة.
        </div>

        {canPublish && (
          <div>
            <label className="mb-1 block font-bold">وصف الإصدار وملخص التغيير *</label>
            <input
              type="text"
              value={summaryAr}
              onChange={(e) => setSummaryAr(e.target.value)}
              placeholder="مثال: اعتماد تعديل أسعار الموديلات وتحديث قواعد BOM للربع الجديد"
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#DFD5C6] px-4 py-2 font-bold"
          >
            إغلاق
          </button>
          <button
            type="button"
            disabled={busy || !canProceed}
            onClick={async () => {
              await onPublish(
                summaryAr.trim() || `نشر ${diff.totalChanges} تعديلاً معتمداً في الكتالوج`,
                publishKey
              );
              onClose();
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2.5 font-bold text-white shadow-sm hover:bg-[#0B5940] disabled:opacity-45"
          >
            <Rocket className="h-4 w-4" />
            <span>اعتماد ونشر الإصدار الجديد</span>
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

// ============================================================================
// 8. VERSIONS COMPARISON & AUDIT TRAIL MODAL
// ============================================================================

export function VersionsAndAuditModal({
  open,
  initialMode = "versions",
  versions,
  auditEvents,
  currentPublishedVersion,
  canEdit,
  busy,
  darkMode,
  onClose,
  onCreateDraftFromVersion,
}: {
  open: boolean;
  initialMode?: "versions" | "audit";
  versions: CatalogVersionRecordDto[];
  auditEvents: CatalogAuditEventDto[];
  currentPublishedVersion: string;
  canEdit: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onCreateDraftFromVersion: (versionCode: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<"versions" | "audit">(initialMode);
  const [compareLeft, setCompareLeft] = useState<string>("");
  const [compareRight, setCompareRight] = useState<string>("");
  const [auditFilterEntity, setAuditFilterEntity] = useState<string>("ALL");

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    if (versions.length >= 2) {
      setCompareRight(versions[0]!.versionCode);
      setCompareLeft(versions[1]!.versionCode);
    } else if (versions.length === 1) {
      setCompareRight(versions[0]!.versionCode);
      setCompareLeft(versions[0]!.versionCode);
    }
  }, [open, initialMode, versions]);

  const compareDiff = useMemo(() => {
    const leftVer = versions.find((v) => v.versionCode === compareLeft);
    const rightVer = versions.find((v) => v.versionCode === compareRight);
    if (!leftVer || !rightVer) return null;
    return computeCatalogDiff(leftVer.snapshot, rightVer.snapshot);
  }, [versions, compareLeft, compareRight]);

  const filteredAudit = useMemo(() => {
    if (auditFilterEntity === "ALL") return auditEvents;
    return auditEvents.filter(
      (a) =>
        a.entityType === auditFilterEntity ||
        a.entityCode.toUpperCase() === auditFilterEntity.toUpperCase()
    );
  }, [auditEvents, auditFilterEntity]);

  if (!open) return null;

  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <ModalFrame
      open={open}
      title="إدارة الإصدارات المنشورة وسجل التدقيق التاريخي"
      subtitle="النسخ المنشورة وسجلات التدقيق محمية للقراءة فقط ولا يمكن حذفها أو تعديلها بأثر رجعي."
      maxWidth="max-w-4xl"
      darkMode={darkMode}
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMode("versions")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-bold ${
              mode === "versions"
                ? "bg-[#171412] text-white dark:bg-[#D19A5E] dark:text-[#171412]"
                : "border border-[#DFD5C6] bg-white text-[#5C534B] dark:border-[#3A332C] dark:bg-[#211D1A] dark:text-[#BDB2A4]"
            }`}
          >
            <GitCompare className="h-3.5 w-3.5" />
            <span>الإصدارات والمقارنة ({versions.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("audit")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-bold ${
              mode === "audit"
                ? "bg-[#171412] text-white dark:bg-[#D19A5E] dark:text-[#171412]"
                : "border border-[#DFD5C6] bg-white text-[#5C534B] dark:border-[#3A332C] dark:bg-[#211D1A] dark:text-[#BDB2A4]"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>سجل التغييرات والتدقيق ({auditEvents.length})</span>
          </button>
        </div>

        {mode === "versions" ? (
          <div className="space-y-4">
            <div className="space-y-2.5">
              {versions.map((v) => (
                <div
                  key={v.versionCode}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5DDD1] bg-white p-3.5 dark:border-[#38312A] dark:bg-[#211D1A]"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-[#0E6B4E]/15 px-2 py-0.5 font-mono text-xs font-black text-[#0E6B4E] dark:text-emerald-300" dir="ltr">
                        {v.versionCode}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          v.versionCode === currentPublishedVersion
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-stone-200 text-stone-700"
                        }`}
                      >
                        {v.versionCode === currentPublishedVersion ? "المنشور الحالي الساري" : "إصدار تاريخي محفوظ"}
                      </span>
                      {v.previousVersionCode && (
                        <span className="font-mono text-[11px] text-[#6B6157]" dir="ltr">
                          ← {v.previousVersionCode}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs">{v.summaryAr}</p>
                    <div className="mt-1 text-[11px] text-[#6B6157] dark:text-[#A89C8E]">
                      الناشر: <strong>{v.publishedBy}</strong> · التاريخ:{" "}
                      <span>{formatRiyadhDateTime(v.publishedAt)}</span> · عدد التغييرات:{" "}
                      <strong className="font-mono" dir="ltr">{v.changedItemsCount}</strong>
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        await onCreateDraftFromVersion(v.versionCode);
                        onClose();
                      }}
                      className="rounded-xl border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-3 py-2 text-xs font-bold text-[#8F5924] hover:bg-[#B87A3D]/20 dark:text-[#E2B078]"
                    >
                      إنشاء مسودة من هذا الإصدار
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Side-by-Side Version Comparison */}
            {versions.length >= 2 && (
              <div className="rounded-2xl border border-[#E5DDD1] bg-white p-4 dark:border-[#38312A] dark:bg-[#211D1A]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold">مقارنة تعريفات العناصر بين إصدارين</h4>
                  <div className="flex items-center gap-2">
                    <select
                      value={compareLeft}
                      onChange={(e) => setCompareLeft(e.target.value)}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-xs ${inputCls}`}
                      dir="ltr"
                    >
                      {versions.map((v) => (
                        <option key={v.versionCode} value={v.versionCode}>
                          {v.versionCode}
                        </option>
                      ))}
                    </select>
                    <span>مقابل</span>
                    <select
                      value={compareRight}
                      onChange={(e) => setCompareRight(e.target.value)}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-xs ${inputCls}`}
                      dir="ltr"
                    >
                      {versions.map((v) => (
                        <option key={v.versionCode} value={v.versionCode}>
                          {v.versionCode}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {compareDiff && compareDiff.entries.length === 0 ? (
                  <p className="mt-3 text-center text-[#6B6157]">لا توجد فروقات بين الإصدارين المختارين.</p>
                ) : (
                  <div className="mt-3 max-h-52 space-y-2 overflow-y-auto">
                    {compareDiff?.entries.map((e) => (
                      <div
                        key={e.id}
                        className="rounded-xl border border-[#ECE5DA] bg-[#FCFBF8] p-2.5 dark:border-[#342D27] dark:bg-[#171412]"
                      >
                        <div className="font-bold">
                          {e.entityLabelAr} — <span className="text-[#8F5924]">{e.fieldSummaryAr}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-3 text-[11px]">
                          <span className="text-rose-800 dark:text-rose-300">
                            {compareLeft}: {e.beforeAr}
                          </span>
                          <span className="text-emerald-800 dark:text-emerald-300">
                            {compareRight}: {e.afterAr}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] text-[#6B6157]">
                <Lock className="h-3.5 w-3.5" />
                <span>سجل تدقيق إضافي فقط — غير قابل للتعديل أو المسح.</span>
              </div>
              <select
                value={auditFilterEntity}
                onChange={(e) => setAuditFilterEntity(e.target.value)}
                className={`rounded-xl border px-3 py-1.5 text-xs ${inputCls}`}
              >
                <option value="ALL">جميع الأحداث</option>
                <option value="MODEL">الموديلات</option>
                <option value="FINISH">الألوان</option>
                <option value="LOCK">الأقفال</option>
                <option value="FRAME_TRIM">الحلوق والبراويز</option>
                <option value="MATERIAL">المواد</option>
                <option value="BOM_RULE">قواعد BOM</option>
                <option value="ROUTING">مسارات التصنيع</option>
                <option value="COMPATIBILITY">مصفوفة التوافق</option>
                <option value="VERSION">نشر الإصدارات</option>
              </select>
            </div>

            <div className="max-h-[55vh] space-y-2 overflow-y-auto">
              {filteredAudit.map((evt) => (
                <div
                  key={evt.eventId}
                  className="rounded-xl border border-[#E5DDD1] bg-white p-3 dark:border-[#38312A] dark:bg-[#211D1A]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#171412]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold dark:bg-white/10" dir="ltr">
                        {evt.entityCode}
                      </span>
                      <span className="font-bold">{evt.changeType}</span>
                      <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-900" dir="ltr">
                        {evt.versionOrDraftRef}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#6B6157]">
                      {evt.actorName} · {formatRiyadhDateTime(evt.occurredAt)}
                    </span>
                  </div>
                  {(evt.oldValueAr || evt.newValueAr) && (
                    <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[11px]">
                      {evt.oldValueAr && (
                        <div className="rounded-lg bg-stone-100 px-2 py-1 dark:bg-[#171412]">
                          <strong>القديم:</strong> {evt.oldValueAr}
                        </div>
                      )}
                      {evt.newValueAr && (
                        <div className="rounded-lg bg-emerald-50 px-2 py-1 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-200">
                          <strong>الجديد:</strong> {evt.newValueAr}
                        </div>
                      )}
                    </div>
                  )}
                  {evt.reasonAr && (
                    <div className="mt-1 text-[11px] text-[#5C534B] dark:text-[#BDB2A4]">
                      السبب: {evt.reasonAr}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalFrame>
  );
}

// ============================================================================
// 9. JSON IMPORT & EXPORT MODAL (WITH PRE-APPLY VALIDATION & CONFLICT SUMMARY)
// ============================================================================

export function ImportExportModal({
  open,
  currentPublishedVersion,
  publishedSnapshot,
  draftSnapshot,
  versions,
  auditEvents,
  canEdit,
  busy,
  darkMode,
  onClose,
  onApplyImport,
}: {
  open: boolean;
  currentPublishedVersion: string;
  publishedSnapshot: CatalogSnapshotPayload;
  draftSnapshot: CatalogSnapshotPayload;
  versions: CatalogVersionRecordDto[];
  auditEvents: CatalogAuditEventDto[];
  canEdit: boolean;
  busy: boolean;
  darkMode: boolean;
  onClose: () => void;
  onApplyImport: (rawJsonText: string) => Promise<void>;
}) {
  const [includeDraftExport, setIncludeDraftExport] = useState(true);
  const [rawJson, setRawJson] = useState("");
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  useEffect(() => {
    if (open) {
      setRawJson("");
      setConfirmOverwrite(false);
    }
  }, [open]);

  const preview = useMemo(() => {
    if (!rawJson.trim()) return null;
    return validateCatalogImportJson(rawJson, publishedSnapshot, draftSnapshot);
  }, [rawJson, publishedSnapshot, draftSnapshot]);

  if (!open) return null;

  const handleDownloadExport = () => {
    const bundle = buildCatalogExportBundle({
      exportedAt: new Date().toISOString(),
      currentPublishedVersion,
      includesDraft: includeDraftExport,
      publishedSnapshot,
      draftSnapshot,
      versions,
      auditEvents,
    });
    const content = JSON.stringify(bundle, null, 2);
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-catalog-${currentPublishedVersion.toLowerCase()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileImport = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawJson(reader.result);
        setConfirmOverwrite(false);
      }
    };
    reader.readAsText(file);
  };

  const inputCls = darkMode
    ? "bg-[#151311] border-[#3E3730] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <ModalFrame
      open={open}
      title="تصدير واستيراد بيانات الكتالوج (JSON)"
      subtitle="متوافق للتكامل مع شاشة تكوين الأبواب (03)، شاشة الاعتماد (07)، والمخزون (14) مع فحص كامل قبل الاستيراد."
      maxWidth="max-w-3xl"
      darkMode={darkMode}
      onClose={onClose}
    >
      <div className="space-y-5 text-xs">
        {/* Export Section */}
        <div className="rounded-2xl border border-[#E5DDD1] bg-white p-4 dark:border-[#38312A] dark:bg-[#211D1A]">
          <h3 className="text-sm font-bold">1. تصدير الكتالوج JSON</h3>
          <p className="mt-1 text-[#6B6157] dark:text-[#A89C8E]">
            يتضمن <span className="font-mono" dir="ltr">schemaVersion, catalogVersion, models, finishes, locks, framesAndTrims, materials, bomRules, routingDefinitions, compatibilityRules, publishedVersions, auditEvents</span>.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={includeDraftExport}
                onChange={(e) => setIncludeDraftExport(e.target.checked)}
              />
              <span>تضمين المسودة غير المنشورة بالإضافة إلى الإصدار المنشور</span>
            </label>
            <button
              type="button"
              onClick={handleDownloadExport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-4 py-2 font-bold text-white hover:bg-[#2B2622] dark:bg-[#D19A5E] dark:text-[#171412]"
            >
              <Download className="h-4 w-4" />
              <span>تصدير الكتالوج JSON</span>
            </button>
          </div>
        </div>

        {/* Import Section */}
        {canEdit && (
          <div className="rounded-2xl border border-[#E5DDD1] bg-white p-4 dark:border-[#38312A] dark:bg-[#211D1A]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">2. استيراد وفحص كتالوج JSON</h3>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#0E6B4E]/40 bg-[#0E6B4E]/10 px-3 py-1.5 font-bold text-[#0E6B4E] dark:text-emerald-300">
                <Upload className="h-3.5 w-3.5" />
                <span>اختيار ملف JSON</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => handleFileImport(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            <textarea
              rows={5}
              dir="ltr"
              value={rawJson}
              onChange={(e) => {
                setRawJson(e.target.value);
                setConfirmOverwrite(false);
              }}
              placeholder='الصق محتوى ملف الكتالوج JSON هنا أو اختر ملفاً للتحقق قبل الاعتماد...'
              className={`mt-3 w-full rounded-xl border p-3 font-mono text-[11px] ${inputCls}`}
            />

            {preview && (
              <div className="mt-3 space-y-2.5">
                <div
                  className={`rounded-xl border p-3 ${
                    preview.valid
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : "border-rose-400 bg-rose-50 text-rose-950"
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    {preview.valid ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-rose-600" />
                    )}
                    <span>
                      {preview.valid
                        ? `ملف صالح (${preview.counts.models} موديل · ${preview.counts.finishes} ألوان · ${preview.counts.bomRules} قاعدة BOM · ${preview.counts.routings} مسار).`
                        : `تعذر الاستيراد لوجود ${preview.errors.length} خطأ تحقق.`}
                    </span>
                  </div>
                  {preview.errors.length > 0 && (
                    <ul className="mt-1.5 list-disc space-y-0.5 pr-5">
                      {preview.errors.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  )}
                </div>

                {preview.conflicts.length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                    <div className="font-bold">
                      العناصر التي ستتغير مقارنة بالمسودة الحالية ({preview.conflicts.length}):
                    </div>
                    <ul className="mt-1 max-h-28 list-disc overflow-y-auto pr-5">
                      {preview.conflicts.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {preview.valid && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="flex items-center gap-2 font-bold">
                      <input
                        type="checkbox"
                        checked={confirmOverwrite}
                        onChange={(e) => setConfirmOverwrite(e.target.checked)}
                      />
                      <span>أؤكد تطبيق البيانات المتحققة على المسودة الحالية (دون استبدال صامت أو تكرار)</span>
                    </label>
                    <button
                      type="button"
                      disabled={busy || !confirmOverwrite}
                      onClick={async () => {
                        await onApplyImport(rawJson);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 font-bold text-white hover:bg-[#0B5940] disabled:opacity-45"
                    >
                      <Upload className="h-4 w-4" />
                      <span>اعتماد الاستيراد للمسودة</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </ModalFrame>
  );
}
