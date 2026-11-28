"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Image as ImageIcon,
  Plus,
  Ruler,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { PRODUCTION_STATIONS_ORDER } from "@/domain/production-board/config";
import type {
  ProductionBoardDoorDto,
  ProductionStationCode,
} from "@/domain/production-board/types";
import {
  DEFECT_REASON_MAP,
  getReasonsForCheckType,
  QUALITY_CHECKLIST_DEFINITIONS,
  STATION_NAME_AR,
} from "@/domain/quality/config";
import type {
  DefectPhotoMetadata,
  DefectReasonDefinition,
  QualityChecklistItem,
  QualityChecklistType,
  QualityDefectDraftInput,
} from "@/domain/quality/types";

export interface LocalDefectDraft extends QualityDefectDraftInput {
  localId: string;
  previewDataUrl?: string | null;
}

interface QualityChecklistPanelProps {
  door: ProductionBoardDoorDto;
  checklist: QualityChecklistItem[];
  defectDrafts: LocalDefectDraft[];
  defectReasonCatalog?: DefectReasonDefinition[];
  readOnly: boolean;
  darkMode: boolean;
  onRateItem: (
    checkType: QualityChecklistType,
    status: "PASS" | "FAIL"
  ) => void;
  onUpdateDimensions: (
    measuredWidthMm: number | null,
    measuredHeightMm: number | null
  ) => void;
  onAddDefectForCheck: (checkType: QualityChecklistType) => void;
  onUpdateDefect: (
    localId: string,
    patch: Partial<LocalDefectDraft>
  ) => void;
  onRemoveDefect: (localId: string) => void;
}

/**
 * 6-Item Mandatory Quality Inspection Checklist + Inline Multi-Defect & Local Photo Capture (Sections 11, 12, 17–21).
 * Touch-first 60px Pass / Fail buttons separated visually with zero hover dependency!
 */
export function QualityChecklistPanel({
  door,
  checklist,
  defectDrafts,
  defectReasonCatalog,
  readOnly,
  darkMode,
  onRateItem,
  onUpdateDimensions,
  onAddDefectForCheck,
  onUpdateDefect,
  onRemoveDefect,
}: QualityChecklistPanelProps) {
  const [confirmClearType, setConfirmClearType] =
    useState<QualityChecklistType | null>(null);
  const liveReasonMap = React.useMemo(
    () =>
      defectReasonCatalog && defectReasonCatalog.length > 0
        ? Object.fromEntries(defectReasonCatalog.map((r) => [r.reasonCode, r]))
        : DEFECT_REASON_MAP,
    [defectReasonCatalog]
  );

  const handleClickPass = (checkType: QualityChecklistType) => {
    if (readOnly) return;
    const item = checklist.find((c) => c.checkType === checkType);
    const existingDefects = defectDrafts.filter(
      (d) => d.checkType === checkType
    );
    // Section 11: Ask confirmation before flipping FAIL -> PASS when defect data exists!
    if (item?.status === "FAIL" && existingDefects.length > 0) {
      setConfirmClearType(checkType);
      return;
    }
    onRateItem(checkType, "PASS");
  };

  const handlePhotoFile = (localId: string, file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const previewUrl =
        typeof reader.result === "string" ? reader.result : null;
      const meta: DefectPhotoMetadata = {
        fileName: file.name,
        mimeType: file.type || "image/jpeg",
        sizeBytes: file.size,
        capturedAt: new Date().toISOString(),
        storageScope: "LOCAL_SESSION_PREVIEW_ONLY",
        noteAr:
          "معاينة محلية داخل جلسة المتصفح فقط — لم تُرفع الصورة لخادم ملفات مركزي.",
      };
      onUpdateDefect(localId, {
        photoMetadata: meta,
        previewDataUrl: previewUrl,
      });
    };
    reader.readAsDataURL(file);
  };

  const cardBase = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";

  return (
    <section
      data-testid="quality-checklist-panel"
      className="space-y-3"
      aria-label="قائمة فحص الجودة الإلزامية"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-black sm:text-lg">
            قائمة التحقق الفنية الإلزامية (6 بنود)
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            يبدأ كل بند بحالة «لم يُفحص بعد» — قيّم كل بند يدوياً بضغطة واضحة.
          </p>
        </div>
      </div>

      {QUALITY_CHECKLIST_DEFINITIONS.map((def) => {
        const item = checklist.find((c) => c.checkType === def.checkType);
        const status = item?.status ?? "UNCHECKED";
        const itemDefects = defectDrafts.filter(
          (d) => d.checkType === def.checkType
        );
        const reasons =
          defectReasonCatalog && defectReasonCatalog.length > 0
            ? defectReasonCatalog.filter((r) => r.checkType === def.checkType)
            : getReasonsForCheckType(def.checkType);

        const borderTone =
          status === "PASS"
            ? "border-emerald-500/60 ring-1 ring-emerald-500/20"
            : status === "FAIL"
              ? "border-rose-500/70 ring-1 ring-rose-500/25"
              : "";

        const widthDiff =
          def.checkType === "dimensions" &&
          typeof item?.measuredWidthMm === "number"
            ? item.measuredWidthMm - door.widthMm
            : null;
        const heightDiff =
          def.checkType === "dimensions" &&
          typeof item?.measuredHeightMm === "number"
            ? item.measuredHeightMm - door.heightMm
            : null;

        return (
          <div
            key={def.checkType}
            data-testid={`checklist-item-${def.checkType}`}
            data-status={status}
            className={`rounded-2xl border p-4 transition ${cardBase} ${borderTone}`}
          >
            {/* Header + Large Separated Pass / Fail Touch Buttons */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#171412] font-mono text-xs font-black text-[#FAF8F5] dark:bg-stone-700">
                    {def.stepNumber}
                  </span>
                  <h3 className="text-base font-black">{def.labelAr}</h3>
                  {status === "UNCHECKED" && (
                    <span className="rounded-full bg-stone-200/80 px-2.5 py-0.5 text-[11px] font-bold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                      لم يُفحص بعد
                    </span>
                  )}
                  {status === "PASS" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      مطابق
                    </span>
                  )}
                  {status === "FAIL" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-900 dark:bg-rose-950/70 dark:text-rose-300">
                      <XCircle className="h-3.5 w-3.5" />
                      غير مطابق ({itemDefects.length} عيب)
                    </span>
                  )}
                </div>

                <p className="text-xs text-stone-600 dark:text-stone-300">
                  {def.descriptionAr}
                </p>

                {item?.referenceValueAr && (
                  <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-[#FAF8F5] px-2.5 py-1 text-xs font-bold text-[#171412] dark:bg-stone-900 dark:text-stone-200">
                    <span className="text-stone-500 dark:text-stone-400">
                      المرجع المعتمد:
                    </span>
                    <span>{item.referenceValueAr}</span>
                  </div>
                )}
              </div>

              {/* Large Glove/Tablet-Friendly Buttons (>= 58px height, cleanly separated!) */}
              <div className="grid shrink-0 grid-cols-2 gap-3 sm:w-80">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => handleClickPass(def.checkType)}
                  data-testid={`btn-pass-${def.checkType}`}
                  aria-pressed={status === "PASS"}
                  className={`flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 px-4 text-sm font-black transition active:scale-[0.99] disabled:opacity-50 ${
                    status === "PASS"
                      ? "border-[#0E6B4E] bg-[#0E6B4E] text-white shadow-md shadow-emerald-900/20"
                      : darkMode
                        ? "border-stone-700 bg-stone-900 text-stone-200 hover:border-emerald-500"
                        : "border-[#D9CFC1] bg-[#FAF8F5] text-[#171412] hover:border-[#0E6B4E]"
                  }`}
                >
                  <Check className="h-5 w-5 stroke-[2.8]" />
                  <span>مطابق</span>
                </button>

                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => onRateItem(def.checkType, "FAIL")}
                  data-testid={`btn-fail-${def.checkType}`}
                  aria-pressed={status === "FAIL"}
                  className={`flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 px-4 text-sm font-black transition active:scale-[0.99] disabled:opacity-50 ${
                    status === "FAIL"
                      ? "border-rose-700 bg-rose-600 text-white shadow-md shadow-rose-900/20"
                      : darkMode
                        ? "border-stone-700 bg-stone-900 text-stone-200 hover:border-rose-500"
                        : "border-[#D9CFC1] bg-[#FAF8F5] text-[#171412] hover:border-rose-600"
                  }`}
                >
                  <X className="h-5 w-5 stroke-[2.8]" />
                  <span>غير مطابق</span>
                </button>
              </div>
            </div>

            {/* Confirmation Prompt if Switching FAIL -> PASS while Defects Exist */}
            {confirmClearType === def.checkType && (
              <div
                data-testid={`confirm-clear-${def.checkType}`}
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100"
              >
                <span className="font-bold">
                  تحويل هذا البند إلى «مطابق» سيُزيل بيانات العيب المسجّلة تحته
                  منعاً لتعارض النتائج. هل تؤكد التعديل؟
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearType(null);
                      onRateItem(def.checkType, "PASS");
                    }}
                    className="rounded-lg bg-[#0E6B4E] px-3 py-1.5 font-extrabold text-white"
                  >
                    نعم، تحويل إلى مطابق
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearType(null)}
                    className="rounded-lg border border-amber-500 px-3 py-1.5 font-bold"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {/* Optional Manual Measurement Inputs for Dimensions (Section 12) */}
            {def.checkType === "dimensions" && (
              <div
                className={`mt-3 rounded-xl border p-3 ${
                  darkMode
                    ? "border-stone-800 bg-stone-900/60"
                    : "border-[#EAE2D6] bg-[#FAF8F5]"
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-extrabold">
                    <Ruler className="h-3.5 w-3.5 text-[#B87A3D]" />
                    <span>القياس الفعلي بالملليمتر (اختياري — إدخال يدوي)</span>
                  </span>
                  <span className="text-stone-500 dark:text-stone-400">
                    لا يوجد جهاز قياس متصل — التقييم النهائي بيد الفاحص
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="flex items-center justify-between gap-2 rounded-lg border border-stone-300/80 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950">
                    <span className="font-bold">العرض الفعلي (مم):</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        disabled={readOnly}
                        placeholder={String(door.widthMm)}
                        value={item?.measuredWidthMm ?? ""}
                        onChange={(e) => {
                          const val = e.target.value
                            ? Number(e.target.value)
                            : null;
                          onUpdateDimensions(
                            Number.isFinite(val) ? val : null,
                            item?.measuredHeightMm ?? null
                          );
                        }}
                        data-testid="input-measured-width"
                        dir="ltr"
                        className="w-24 rounded-md border border-stone-300 px-2 py-1 text-center font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
                      />
                      {widthDiff !== null && (
                        <span
                          dir="ltr"
                          className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-black ${
                            widthDiff === 0
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {widthDiff > 0 ? `+${widthDiff}` : widthDiff} mm
                        </span>
                      )}
                    </div>
                  </label>

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-stone-300/80 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950">
                    <span className="font-bold">الارتفاع الفعلي (مم):</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        disabled={readOnly}
                        placeholder={String(door.heightMm)}
                        value={item?.measuredHeightMm ?? ""}
                        onChange={(e) => {
                          const val = e.target.value
                            ? Number(e.target.value)
                            : null;
                          onUpdateDimensions(
                            item?.measuredWidthMm ?? null,
                            Number.isFinite(val) ? val : null
                          );
                        }}
                        data-testid="input-measured-height"
                        dir="ltr"
                        className="w-24 rounded-md border border-stone-300 px-2 py-1 text-center font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-900"
                      />
                      {heightDiff !== null && (
                        <span
                          dir="ltr"
                          className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-black ${
                            heightDiff === 0
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {heightDiff > 0 ? `+${heightDiff}` : heightDiff} mm
                        </span>
                      )}
                    </div>
                  </label>
                </div>
              </div>
            )}

            {/* Inline Defect Details Panel when FAIL (Sections 17, 18, 19, 20, 21) */}
            {status === "FAIL" && (
              <div
                data-testid={`defect-panel-${def.checkType}`}
                className={`mt-4 space-y-3 rounded-2xl border p-3.5 ${
                  darkMode
                    ? "border-rose-900/70 bg-rose-950/20"
                    : "border-rose-200 bg-rose-50/50"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-black text-rose-900 dark:text-rose-200">
                    <AlertTriangle className="h-4 w-4 text-rose-600" />
                    <span>توثيق عيب عدم المطابقة — {def.labelAr}</span>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => onAddDefectForCheck(def.checkType)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-rose-800 hover:bg-rose-50 dark:border-rose-800 dark:bg-stone-900 dark:text-rose-300"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>إضافة عيب إضافي لهذا البند</span>
                    </button>
                  )}
                </div>

                {itemDefects.map((defect, dIdx) => {
                  const reasonDef =
                    liveReasonMap[defect.reasonCode] ??
                    DEFECT_REASON_MAP[defect.reasonCode];
                  const suggestedResp =
                    reasonDef?.suggestedResponsibleStation ?? "CUTTING";
                  const suggestedRet =
                    reasonDef?.suggestedReturnStation ?? suggestedResp;
                  const isOverridden =
                    defect.responsibleStation !== suggestedResp;

                  return (
                    <div
                      key={defect.localId}
                      data-testid={`defect-card-${def.checkType}-${dIdx}`}
                      className={`space-y-3 rounded-xl border p-3.5 ${
                        darkMode
                          ? "border-stone-700 bg-[#171412]"
                          : "border-rose-200/80 bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-rose-800 dark:text-rose-300">
                          عيب #{dIdx + 1} ({def.labelAr})
                        </span>
                        {!readOnly && itemDefects.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onRemoveDefect(defect.localId)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50 dark:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>حذف العيب</span>
                          </button>
                        )}
                      </div>

                      {/* Reason Selection Chips + Dropdown */}
                      <div>
                        <label className="mb-1.5 block text-xs font-extrabold">
                          سبب الرفض (من الكتالوج المعتمد):
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {reasons.map((r) => {
                            const active = defect.reasonCode === r.reasonCode;
                            return (
                              <button
                                key={r.reasonCode}
                                type="button"
                                disabled={readOnly}
                                data-testid={`reason-chip-${r.reasonCode}`}
                                onClick={() =>
                                  onUpdateDefect(defect.localId, {
                                    reasonCode: r.reasonCode,
                                    responsibleStation:
                                      r.suggestedResponsibleStation,
                                    returnStation: r.suggestedReturnStation,
                                    attributionOverrideReason: null,
                                    requiresEngineeringRevision: Boolean(
                                      r.mayIndicateSpecIssue
                                    ),
                                  })
                                }
                                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                                  active
                                    ? "border-rose-600 bg-rose-600 text-white shadow-xs"
                                    : darkMode
                                      ? "border-stone-700 bg-stone-900 text-stone-200 hover:border-rose-400"
                                      : "border-stone-300 bg-[#FAF8F5] text-[#171412] hover:border-rose-400"
                                }`}
                              >
                                {r.labelAr}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* STRICT SEPARATION: Responsible Station vs Return Station (Sections 18 & 19) */}
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div
                          className={`rounded-xl border p-3 ${
                            darkMode
                              ? "border-stone-800 bg-stone-900/70"
                              : "border-[#E3D9CB] bg-[#FAF8F5]"
                          }`}
                        >
                          <label className="block text-[11.5px] font-black">
                            المحطة المسؤولة عن العيب (تقييم الفاحص):
                          </label>
                          <p className="mt-0.5 text-[10.5px] text-stone-500 dark:text-stone-400">
                            المقترحة أولياً:{" "}
                            <strong>{STATION_NAME_AR[suggestedResp]}</strong>{" "}
                            (اقتراح قابل للمراجعة — ليس تحديداً آلياً مؤكداً)
                          </p>
                          <select
                            disabled={readOnly}
                            value={defect.responsibleStation}
                            data-testid={`select-responsible-${def.checkType}-${dIdx}`}
                            onChange={(e) =>
                              onUpdateDefect(defect.localId, {
                                responsibleStation: e.target
                                  .value as ProductionStationCode,
                              })
                            }
                            className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-stone-950"
                          >
                            {PRODUCTION_STATIONS_ORDER.map((st) => (
                              <option key={st} value={st}>
                                {STATION_NAME_AR[st]}
                                {st === suggestedResp ? " (مقترحة)" : ""}
                              </option>
                            ))}
                          </select>

                          {isOverridden && (
                            <div className="mt-2">
                              <label className="block text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
                                سبب تعديل المحطة المسؤولة (إلزامي):
                              </label>
                              <input
                                type="text"
                                disabled={readOnly}
                                data-testid={`input-override-reason-${def.checkType}-${dIdx}`}
                                value={defect.attributionOverrideReason ?? ""}
                                onChange={(e) =>
                                  onUpdateDefect(defect.localId, {
                                    attributionOverrideReason: e.target.value,
                                  })
                                }
                                placeholder="مثال: ثبت بالفحص أن الخدش حدث أثناء التجميع في الحلوق..."
                                className="mt-1 w-full rounded-lg border border-amber-400 bg-amber-50/70 px-2.5 py-1.5 text-xs dark:border-amber-700 dark:bg-amber-950/40"
                              />
                            </div>
                          )}
                        </div>

                        <div
                          className={`rounded-xl border p-3 ${
                            darkMode
                              ? "border-stone-800 bg-stone-900/70"
                              : "border-[#E3D9CB] bg-[#FAF8F5]"
                          }`}
                        >
                          <label className="block text-[11.5px] font-black">
                            محطة بدء إعادة العمل لهذا العيب (منفصلة عن المسؤولية):
                          </label>
                          <p className="mt-0.5 text-[10.5px] text-stone-500 dark:text-stone-400">
                            المقترحة للمعالجة:{" "}
                            <strong>{STATION_NAME_AR[suggestedRet]}</strong>{" "}
                            (الموقع الذي يبدأ منه الإصلاح الفعلي)
                          </p>
                          <select
                            disabled={readOnly}
                            value={defect.returnStation}
                            data-testid={`select-return-${def.checkType}-${dIdx}`}
                            onChange={(e) =>
                              onUpdateDefect(defect.localId, {
                                returnStation: e.target
                                  .value as ProductionStationCode,
                              })
                            }
                            className="mt-2 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-stone-950"
                          >
                            {PRODUCTION_STATIONS_ORDER.map((st) => (
                              <option key={st} value={st}>
                                {STATION_NAME_AR[st]}
                                {st === suggestedRet ? " (مقترحة للمعالجة)" : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Notes + Spec Issue Flag */}
                      <div className="space-y-2">
                        <label className="block text-xs font-bold">
                          ملاحظات العيب{" "}
                          {reasonDef?.requiresNote ? (
                            <span className="text-rose-600">(إلزامية)</span>
                          ) : (
                            <span className="text-stone-400">(اختياري)</span>
                          )}
                        </label>
                        <textarea
                          rows={2}
                          disabled={readOnly}
                          data-testid={`textarea-defect-note-${def.checkType}-${dIdx}`}
                          value={defect.notesAr ?? ""}
                          onChange={(e) =>
                            onUpdateDefect(defect.localId, {
                              notesAr: e.target.value,
                            })
                          }
                          placeholder="وصف مختصر لموقع العيب أو تفاصيله الميدانية..."
                          className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
                        />

                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-600 dark:text-stone-300">
                          <input
                            type="checkbox"
                            disabled={readOnly}
                            checked={Boolean(defect.requiresEngineeringRevision)}
                            onChange={(e) =>
                              onUpdateDefect(defect.localId, {
                                requiresEngineeringRevision: e.target.checked,
                              })
                            }
                            className="h-4 w-4 rounded accent-[#B87A3D]"
                          />
                          <span>
                            يرجّح وجود تعارض في المواصفات المعتمدة (توصية بمراجعة
                            هندسية — الشاشة 08)
                          </span>
                        </label>
                      </div>

                      {/* Defect Photo Local Preview (Section 20 & Scenario 7) */}
                      <div
                        className={`rounded-xl border border-dashed p-3 ${
                          darkMode
                            ? "border-stone-700 bg-stone-900/50"
                            : "border-stone-300 bg-[#FAF8F5]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold">
                            <Camera className="h-4 w-4 text-[#B87A3D]" />
                            <span>صورة العيب (اختيارية — معاينة محلية بالجلسة)</span>
                          </div>
                          {!readOnly && (
                            <div className="flex items-center gap-2">
                              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-950">
                                <ImageIcon className="h-3.5 w-3.5" />
                                <span>
                                  {defect.photoMetadata
                                    ? "استبدال الصورة"
                                    : "إضافة صورة للعيب"}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  data-testid={`input-defect-photo-${def.checkType}-${dIdx}`}
                                  onChange={(e) => {
                                    handlePhotoFile(
                                      defect.localId,
                                      e.target.files?.[0] ?? null
                                    );
                                    e.target.value = "";
                                  }}
                                  className="hidden"
                                />
                              </label>
                              {defect.photoMetadata && (
                                <button
                                  type="button"
                                  data-testid={`btn-remove-photo-${def.checkType}-${dIdx}`}
                                  onClick={() =>
                                    onUpdateDefect(defect.localId, {
                                      photoMetadata: null,
                                      previewDataUrl: null,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>حذف</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {defect.photoMetadata && (
                          <div
                            data-testid={`photo-preview-${def.checkType}-${dIdx}`}
                            className="mt-2.5 flex flex-wrap items-center gap-3"
                          >
                            {defect.previewDataUrl && (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={defect.previewDataUrl}
                                alt={`معاينة صورة العيب ${defect.photoMetadata.fileName}`}
                                className="h-20 w-20 rounded-xl border border-stone-300 object-cover shadow-xs"
                              />
                            )}
                            <div className="space-y-0.5 text-[11px]">
                              <div className="font-mono font-bold">
                                {defect.photoMetadata.fileName} (
                                {Math.max(
                                  1,
                                  Math.round(
                                    defect.photoMetadata.sizeBytes / 1024
                                  )
                                )}{" "}
                                KB)
                              </div>
                              <div className="text-amber-700 dark:text-amber-300">
                                {defect.photoMetadata.noteAr}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
