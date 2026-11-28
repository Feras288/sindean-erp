"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bookmark,
  Camera,
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  Printer,
  Table2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  CPQ_COLOR_LIST,
  CPQ_COLORS,
  CPQ_MODEL_LIST,
  CPQ_MODELS,
  formatSarFromHalala,
  SCREEN_04_CONFIG,
} from "@/domain/cpq/config";
import {
  bulkRowToOrderLine,
  evaluateBulkRows,
  parseBulkPasteText,
  type BulkRowDraft,
} from "@/domain/cpq/bulk-parser";
import type {
  AttachmentMeta,
  CpqDraft,
  CpqOrderLine,
  DoorColorCode,
  DoorConfiguration,
  DoorModelCode,
  DoorTemplateRecord,
  DraftEvaluation,
  MeasurementAnnotation,
  ReadinessCheckResult,
} from "@/domain/cpq/types";
import { MiniDoorThumbnail } from "./MiniDoorThumbnail";

/* ============================================================================
 * 1. BULK ENTRY MODAL (Spreadsheet-style + Excel/CSV/TSV Paste + Shared Engine)
 * ==========================================================================*/
interface BulkEntryModalProps {
  open: boolean;
  onClose: () => void;
  onCommitLines: (lines: CpqOrderLine[]) => void;
  existingLinesCount: number;
}

const SAMPLE_PASTE = `900\t2100\t150\tFLAT\tبلوط فاتح\tيمين دفع\t3\tغرف النوم الدور الأول
1000\t2200\t180\tLINE-H\tساج طبيعي\tيسار دفع\t2\tالمكاتب التنفيذية
1300\t2100\t150\tFLAT\tأبيض ثلجي\tيمين سحب\t1\tفتحة عريضة للمراجعة`;

export function BulkEntryModal({
  open,
  onClose,
  onCommitLines,
  existingLinesCount,
}: BulkEntryModalProps) {
  const [rows, setRows] = useState<BulkRowDraft[]>([
    {
      rowKey: "row-init-1",
      openingWidthMm: 900,
      openingHeightMm: 2100,
      wallThicknessMm: 150,
      model: "FLAT",
      color: "light_oak",
      hingeSide: "right",
      swingDirection: "push",
      quantity: 2,
      locationNote: "غرفة نوم 1",
    },
    {
      rowKey: "row-init-2",
      openingWidthMm: 1000,
      openingHeightMm: 2200,
      wallThicknessMm: 150,
      model: "LINE-H",
      color: "natural_teak",
      hingeSide: "left",
      swingDirection: "push",
      quantity: 1,
      locationNote: "المكتب الرئيسي",
    },
  ]);
  const [pasteText, setPasteText] = useState("");

  const evaluatedRows = useMemo(() => evaluateBulkRows(rows), [rows]);
  const validRows = evaluatedRows.filter((r) => r.evaluation.blockingCount === 0);
  const invalidRows = evaluatedRows.filter((r) => r.evaluation.blockingCount > 0);
  const totalDoorsPreview = rows.reduce(
    (sum, r) => sum + (Number.isInteger(r.quantity) && r.quantity > 0 ? r.quantity : 0),
    0
  );

  if (!open) return null;

  function updateRow(idx: number, patch: Partial<BulkRowDraft>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function handleParsePaste() {
    if (!pasteText.trim()) return;
    const parsed = parseBulkPasteText(pasteText);
    if (parsed.length > 0) {
      setRows((prev) => [...prev, ...parsed]);
      setPasteText("");
    }
  }

  function addEmptyRow() {
    setRows((prev) => [
      ...prev,
      {
        rowKey: `row-${Date.now()}-${prev.length + 1}`,
        openingWidthMm: 900,
        openingHeightMm: 2100,
        wallThicknessMm: 150,
        model: "FLAT",
        color: "snow_white",
        hingeSide: "right",
        swingDirection: "push",
        quantity: 1,
        locationNote: "",
      },
    ]);
  }

  function commit(onlyValid: boolean) {
    const selected = onlyValid ? validRows : evaluatedRows;
    if (selected.length === 0) return;
    const linesToAdd = selected.map((item, i) =>
      bulkRowToOrderLine(
        item.row,
        `LN-${String(existingLinesCount + i + 1).padStart(2, "0")}`
      )
    );
    onCommitLines(linesToAdd);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="الإدخال الجماعي للمقاسات"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#E5DDD0] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EFE9DF] bg-[#FAF8F4] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Table2 className="h-5 w-5 text-[#B87A3D]" />
            <div>
              <h2 className="text-base font-black text-[#161311]">الإدخال الجماعي للمقاسات والبنود</h2>
              <p className="text-xs text-[#6E6256]">
                أدخل الصفوف يدوياً أو الصق مباشرة من Excel / CSV — يُطبق محرك التحقق نفسه دون حذف أي
                صف غير صالح بصمت.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-xl p-1.5 text-[#6E6256] hover:bg-[#EAE2D6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Paste from Excel / CSV box */}
          <div className="rounded-2xl border border-[#E5DDD0] bg-[#FAF8F4] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="bulk-paste-box" className="text-xs font-extrabold text-[#161311]">
                لصق سريع من Excel / TSV / CSV (العرض، الارتفاع، الجدار، الموديل، اللون، الاتجاه،
                الكمية، الموقع):
              </label>
              <button
                type="button"
                onClick={() => setPasteText(SAMPLE_PASTE)}
                className="text-[11px] font-bold text-[#B87A3D] hover:underline"
              >
                تعبئة مثال تجريبي (يتضمن عرض 1300 مم لاختبار التحقق)
              </button>
            </div>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <textarea
                id="bulk-paste-box"
                rows={2}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="900, 2100, 150, FLAT, بلوط فاتح, يمين دفع, 4, الدور الأول"
                className="flex-1 rounded-xl border border-[#D8CEC0] bg-white p-2.5 font-mono text-xs text-[#161311] focus:border-[#B87A3D] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                className="rounded-xl bg-[#161311] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#2C2621]"
              >
                تحليل وإضافة للجدول
              </button>
            </div>
          </div>

          {/* Interactive Spreadsheet Table */}
          <div className="overflow-x-auto rounded-2xl border border-[#E5DDD0]">
            <table className="w-full min-w-[820px] border-collapse text-right text-xs">
              <thead className="bg-[#F3EFE8] text-[11px] font-extrabold text-[#4A4138]">
                <tr>
                  <th className="p-2.5">#</th>
                  <th className="p-2.5">العرض (مم)</th>
                  <th className="p-2.5">الارتفاع (مم)</th>
                  <th className="p-2.5">الجدار (مم)</th>
                  <th className="p-2.5">الموديل</th>
                  <th className="p-2.5">اللون</th>
                  <th className="p-2.5">الاتجاه</th>
                  <th className="p-2.5">الكمية</th>
                  <th className="p-2.5">الموقع</th>
                  <th className="p-2.5">التحقق</th>
                  <th className="p-2.5">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE9DF]">
                {evaluatedRows.map((item, idx) => {
                  const blocking = item.evaluation.messages.filter(
                    (m) => m.severity === "blocking"
                  );
                  const isInvalid = blocking.length > 0;
                  return (
                    <tr
                      key={item.row.rowKey}
                      className={isInvalid ? "bg-red-50/70" : "bg-white"}
                    >
                      <td className="p-2 font-mono font-bold text-[#6E6256]">{idx + 1}</td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          dir="ltr"
                          value={item.row.openingWidthMm}
                          onChange={(e) =>
                            updateRow(idx, { openingWidthMm: Number(e.target.value) })
                          }
                          className="w-20 rounded-lg border border-[#D8CEC0] bg-white px-2 py-1 text-center font-mono font-bold"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          dir="ltr"
                          value={item.row.openingHeightMm}
                          onChange={(e) =>
                            updateRow(idx, { openingHeightMm: Number(e.target.value) })
                          }
                          className="w-20 rounded-lg border border-[#D8CEC0] bg-white px-2 py-1 text-center font-mono font-bold"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          dir="ltr"
                          value={item.row.wallThicknessMm}
                          onChange={(e) =>
                            updateRow(idx, { wallThicknessMm: Number(e.target.value) })
                          }
                          className="w-16 rounded-lg border border-[#D8CEC0] bg-white px-2 py-1 text-center font-mono font-bold"
                        />
                      </td>
                      <td className="p-1.5">
                        <select
                          value={item.row.model}
                          onChange={(e) =>
                            updateRow(idx, { model: e.target.value as DoorModelCode })
                          }
                          className="rounded-lg border border-[#D8CEC0] bg-white px-2 py-1 text-xs font-bold"
                        >
                          {CPQ_MODEL_LIST.map((m) => (
                            <option key={m.code} value={m.code}>
                              {m.nameAr} ({m.code})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-1.5">
                        <select
                          value={item.row.color}
                          onChange={(e) =>
                            updateRow(idx, { color: e.target.value as DoorColorCode })
                          }
                          className="rounded-lg border border-[#D8CEC0] bg-white px-2 py-1 text-xs font-bold"
                        >
                          {CPQ_COLOR_LIST.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.nameAr}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-1.5">
                        <select
                          value={`${item.row.hingeSide}_${item.row.swingDirection}`}
                          onChange={(e) => {
                            const [hingeSide, swingDirection] = e.target.value.split("_") as [
                              "right" | "left",
                              "push" | "pull",
                            ];
                            updateRow(idx, { hingeSide, swingDirection });
                          }}
                          className="rounded-lg border border-[#D8CEC0] bg-white px-2 py-1 text-xs font-bold"
                        >
                          <option value="right_push">يمين دفع</option>
                          <option value="left_push">يسار دفع</option>
                          <option value="right_pull">يمين سحب</option>
                          <option value="left_pull">يسار سحب</option>
                        </select>
                      </td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          dir="ltr"
                          value={item.row.quantity}
                          onChange={(e) =>
                            updateRow(idx, { quantity: Number(e.target.value) })
                          }
                          className="w-16 rounded-lg border border-[#D8CEC0] bg-white px-2 py-1 text-center font-mono font-bold"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={item.row.locationNote}
                          onChange={(e) => updateRow(idx, { locationNote: e.target.value })}
                          placeholder="الموقع..."
                          className="w-32 rounded-lg border border-[#D8CEC0] bg-white px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="p-1.5">
                        {isInvalid ? (
                          <div className="space-y-0.5 text-[10.5px] font-bold text-red-700">
                            {blocking.map((b) => (
                              <div key={b.id}>• {b.titleAr}</div>
                            ))}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            صالح
                          </span>
                        )}
                      </td>
                      <td className="p-1.5">
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="حذف الصف"
                          className="rounded-lg p-1 text-[#8A7E71] hover:bg-red-100 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            onClick={addEmptyRow}
            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[#B87A3D] px-3.5 py-2 text-xs font-extrabold text-[#8F5924] hover:bg-[#FBF5EC]"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة صف جديد</span>
          </button>
        </div>

        {/* Footer Preview & Explicit Choice */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE9DF] bg-[#FAF8F4] px-5 py-3.5">
          <div className="text-xs text-[#4A4138]">
            معاينة الإضافة:{" "}
            <strong className="font-mono text-[#161311]">{rows.length}</strong> صف •{" "}
            <strong className="font-mono text-[#161311]">{totalDoorsPreview}</strong> باب •{" "}
            <span className="font-bold text-emerald-800">صالح: {validRows.length}</span> •{" "}
            <span className="font-bold text-red-700">به موانع: {invalidRows.length}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#D8CEC0] bg-white px-4 py-2 text-xs font-bold text-[#4A4138]"
            >
              إلغاء
            </button>
            {invalidRows.length > 0 && (
              <button
                type="button"
                onClick={() => commit(false)}
                className="rounded-xl border border-amber-400 bg-amber-50 px-4 py-2 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
              >
                إضافة الكل للمسودة (مع حفظ الموانع)
              </button>
            )}
            <button
              type="button"
              disabled={validRows.length === 0}
              onClick={() => commit(true)}
              className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0A553E] disabled:opacity-40"
            >
              إضافة الصفوف الصالحة فقط ({validRows.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. DOOR TEMPLATES MODAL (Save, Preview, Rename, Delete, Apply)
 * ==========================================================================*/
interface TemplatesModalProps {
  open: boolean;
  onClose: () => void;
  templates: DoorTemplateRecord[];
  currentConfig: DoorConfiguration | null;
  onSaveTemplate: (name: string, config: DoorConfiguration) => Promise<void>;
  onRenameTemplate: (id: string, name: string) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
  onApplyToNewLine: (tpl: DoorTemplateRecord) => void;
  onApplyToCurrentLine: (tpl: DoorTemplateRecord) => void;
}

export function TemplatesModal({
  open,
  onClose,
  templates,
  currentConfig,
  onSaveTemplate,
  onRenameTemplate,
  onDeleteTemplate,
  onApplyToNewLine,
  onApplyToCurrentLine,
}: TemplatesModalProps) {
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [confirmOverwriteId, setConfirmOverwriteId] = useState<string | null>(null);

  if (!open) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!currentConfig || newName.trim().length < 2) return;
    setSaving(true);
    try {
      await onSaveTemplate(newName.trim(), currentConfig);
      setNewName("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="قوالب الأبواب المحفوظة"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E5DDD0] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#EFE9DF] bg-[#FAF8F4] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Bookmark className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="text-base font-black text-[#161311]">قوالب الأبواب المحفوظة</h2>
              <p className="text-xs text-[#6E6256]">
                احفظ التكوينات المتكررة وأعد تطبيقها بكامل مواصفاتها على بند جديد أو حالي.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="rounded-xl p-1.5 hover:bg-[#EAE2D6]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Save Current Config as Template */}
          {currentConfig && (
            <form
              onSubmit={handleSave}
              className="rounded-2xl border border-[#CFE5DC] bg-[#F3FAF7] p-3.5"
            >
              <label htmlFor="tpl-name-input" className="block text-xs font-extrabold text-[#161311]">
                حفظ تكوين الباب الحالي كقالب جديد:
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="tpl-name-input"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="مثال: باب جناح فندقي 1000×2200..."
                  className="flex-1 rounded-xl border border-[#C2DCD1] bg-white px-3 py-2 text-xs text-[#161311] focus:border-[#0E6B4E] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={saving || newName.trim().length < 2}
                  className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0A553E] disabled:opacity-45"
                >
                  {saving ? "جارٍ الحفظ..." : "حفظ القالب"}
                </button>
              </div>
            </form>
          )}

          {/* Templates List */}
          <div className="grid gap-3 sm:grid-cols-2">
            {templates.map((tpl) => {
              const cfg = tpl.configuration;
              return (
                <div
                  key={tpl.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E5DDD0] bg-white p-3.5 shadow-2xs"
                >
                  <div className="flex items-start gap-3">
                    <div className="rounded-xl border border-[#EFE9DF] bg-[#FAF8F4] p-1.5">
                      <MiniDoorThumbnail config={cfg} className="h-16 w-12" />
                    </div>
                    <div className="min-w-0 flex-1">
                      {renamingId === tpl.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={renameVal}
                            onChange={(e) => setRenameVal(e.target.value)}
                            className="w-full rounded-lg border border-[#B87A3D] px-2 py-1 text-xs font-bold"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              if (renameVal.trim().length >= 2) {
                                await onRenameTemplate(tpl.id, renameVal.trim());
                              }
                              setRenamingId(null);
                            }}
                            className="rounded-lg bg-[#161311] px-2 py-1 text-[10.5px] font-bold text-white"
                          >
                            حفظ
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1">
                          <h3 className="truncate text-sm font-extrabold text-[#161311]">
                            {tpl.name}
                          </h3>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(tpl.id);
                                setRenameVal(tpl.name);
                              }}
                              aria-label="إعادة تسمية القالب"
                              className="rounded-md p-1 text-[#7A6E62] hover:bg-[#F3EFE8]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTemplate(tpl.id)}
                              aria-label="حذف القالب"
                              className="rounded-md p-1 text-[#7A6E62] hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}

                      <p className="mt-1 text-[11px] text-[#574D43]">
                        <span dir="ltr" className="font-mono font-bold">
                          {cfg.openingWidthMm}×{cfg.openingHeightMm} mm
                        </span>{" "}
                        • {CPQ_MODELS[cfg.model].nameAr} • {CPQ_COLORS[cfg.color].nameAr}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-[#8A7E71]">
                        جدار {cfg.wallThicknessMm} مم •{" "}
                        {cfg.hingeSide === "right" ? "يمين" : "يسار"}{" "}
                        {cfg.swingDirection === "push" ? "دفع" : "سحب"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#F2ECE2] pt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyToNewLine(tpl);
                        onClose();
                      }}
                      className="flex-1 rounded-xl bg-[#161311] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#2C2621]"
                    >
                      تطبيق كبند جديد
                    </button>
                    {currentConfig &&
                      (confirmOverwriteId === tpl.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyToCurrentLine(tpl);
                            setConfirmOverwriteId(null);
                            onClose();
                          }}
                          className="flex-1 rounded-xl bg-[#B87A3D] px-3 py-1.5 text-[11px] font-extrabold text-white"
                        >
                          تأكيد استبدال الحالي
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmOverwriteId(tpl.id)}
                          className="flex-1 rounded-xl border border-[#D8CEC0] bg-[#FAF8F4] px-3 py-1.5 text-[11px] font-extrabold text-[#161311] hover:border-[#B87A3D]"
                        >
                          تطبيق على البند الحالي
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. OPENING PHOTO & MEASUREMENT ANNOTATION MODAL
 * ==========================================================================*/
interface PhotoAnnotationModalProps {
  open: boolean;
  onClose: () => void;
  activeLineId: string | null;
  defaultWidthMm: number;
  defaultHeightMm: number;
  onAddAttachment: (meta: AttachmentMeta, previewDataUrl: string) => void;
}

export function PhotoAnnotationModal({
  open,
  onClose,
  activeLineId,
  defaultWidthMm,
  defaultHeightMm,
  onAddAttachment,
}: PhotoAnnotationModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileMeta, setFileMeta] = useState<{ name: string; type: string; size: number } | null>(
    null
  );
  const [note, setNote] = useState("");
  const [widthLabel, setWidthLabel] = useState(`${defaultWidthMm} مم`);
  const [heightLabel, setHeightLabel] = useState(`${defaultHeightMm} مم`);
  const [annotations, setAnnotations] = useState<MeasurementAnnotation[]>([
    {
      id: "ann-w",
      axis: "width",
      x1Pct: 24,
      y1Pct: 20,
      x2Pct: 76,
      y2Pct: 20,
      label: `${defaultWidthMm} مم`,
    },
    {
      id: "ann-h",
      axis: "height",
      x1Pct: 82,
      y1Pct: 16,
      x2Pct: 82,
      y2Pct: 86,
      label: `${defaultHeightMm} مم`,
    },
  ]);

  if (!open) return null;

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileMeta({ name: file.name, type: file.type, size: file.size });
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function syncLabels(nextW: string, nextH: string) {
    setWidthLabel(nextW);
    setHeightLabel(nextH);
    setAnnotations((prev) =>
      prev.map((a) =>
        a.axis === "width" ? { ...a, label: nextW } : a.axis === "height" ? { ...a, label: nextH } : a
      )
    );
  }

  function handleSave() {
    if (!previewUrl || !fileMeta) return;
    const meta: AttachmentMeta = {
      id: `ATT-${Date.now()}`,
      lineId: activeLineId ?? undefined,
      fileName: fileMeta.name,
      mimeType: fileMeta.type || "image/jpeg",
      sizeBytes: fileMeta.size,
      note: note.trim(),
      annotations,
      persistedLocallyOnly: true,
      addedAt: new Date().toISOString(),
    };
    onAddAttachment(meta, previewUrl);
    setPreviewUrl(null);
    setFileMeta(null);
    setNote("");
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="صورة الفتحة وتعليم القياسات"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E5DDD0] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#EFE9DF] bg-[#FAF8F4] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-[#B87A3D]" />
            <div>
              <h2 className="text-base font-black text-[#161311]">
                إضافة صورة للفتحة وتعليم القياسات الميدانية
              </h2>
              <p className="text-xs text-[#6E6256]">
                ارفع صورة الفتحة من الجهاز أو الكاميرا وضع خطوط قياس توضيحية بالقيم التي تقيسها
                يدوياً.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="rounded-xl p-1.5 hover:bg-[#EAE2D6]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
            تنبيه هندسي صادق: القيم المكتوبة على الصورة هي قياسات يسجلها المندوب يدوياً لأغراض
            التوثيق فقط، ولا يتم استخراج المليمترات تلقائياً من بكسلات الصورة. كما تُحفظ الصورة في
            ذاكرة الجلسة الحالية (دون تخزين بيانات ثقيلة داخل localStorage).
          </div>

          {!previewUrl ? (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#D4C5B1] bg-[#FAF8F4] p-10 text-center transition hover:border-[#B87A3D]">
              <Upload className="h-8 w-8 text-[#B87A3D]" />
              <span className="mt-2 text-sm font-extrabold text-[#161311]">
                اختر صورة الفتحة من الجهاز أو الكاميرا
              </span>
              <span className="mt-1 text-xs text-[#6E6256]">JPG, PNG, WEBP</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
            </label>
          ) : (
            <div className="space-y-3">
              {/* Responsive Image + Interactive SVG Measurement Overlay */}
              <div className="relative overflow-hidden rounded-2xl border border-[#D8CEC0] bg-[#161311]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="معاينة صورة الفتحة"
                  className="max-h-[340px] w-full object-contain"
                />
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  direction="ltr"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {annotations.map((ann) => (
                    <g key={ann.id}>
                      <line
                        x1={ann.x1Pct}
                        y1={ann.y1Pct}
                        x2={ann.x2Pct}
                        y2={ann.y2Pct}
                        stroke={ann.axis === "width" ? "#F59E0B" : "#10B981"}
                        strokeWidth="0.9"
                        strokeDasharray="2 1"
                      />
                      <circle cx={ann.x1Pct} cy={ann.y1Pct} r="1.4" fill="#FFFFFF" />
                      <circle cx={ann.x2Pct} cy={ann.y2Pct} r="1.4" fill="#FFFFFF" />
                    </g>
                  ))}
                </svg>

                {/* crisp HTML overlay labels aligned to percentages so text never stretches */}
                {annotations.map((ann) => (
                  <div
                    key={`${ann.id}-lbl`}
                    style={{
                      left: `${(ann.x1Pct + ann.x2Pct) / 2}%`,
                      top: `${(ann.y1Pct + ann.y2Pct) / 2}%`,
                    }}
                    className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-md px-2 py-0.5 font-mono text-[11px] font-extrabold text-white shadow-md ${
                      ann.axis === "width" ? "bg-amber-600/95" : "bg-emerald-700/95"
                    }`}
                  >
                    {ann.label}
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-[#161311]">
                    قيمة خط العرض (مُدخلة يدوياً):
                  </label>
                  <input
                    type="text"
                    value={widthLabel}
                    onChange={(e) => syncLabels(e.target.value, heightLabel)}
                    className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3 py-1.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#161311]">
                    قيمة خط الارتفاع (مُدخلة يدوياً):
                  </label>
                  <input
                    type="text"
                    value={heightLabel}
                    onChange={(e) => syncLabels(widthLabel, e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3 py-1.5 text-xs font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#161311]">ملاحظة على الصورة:</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="مثال: الجدار يحتاج ضبط لياسة من الجهة اليمنى..."
                  className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewUrl(null);
                    setFileMeta(null);
                  }}
                  className="text-xs font-bold text-red-700 hover:underline"
                >
                  استبدال / إزالة الصورة
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#EFE9DF] bg-[#FAF8F4] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#D8CEC0] bg-white px-4 py-2 text-xs font-bold"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={!previewUrl}
            onClick={handleSave}
            className="rounded-xl bg-[#0E6B4E] px-5 py-2 text-xs font-extrabold text-white disabled:opacity-40"
          >
            حفظ الصورة مع المسودة
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. DUPLICATE WITH NEW SIZE MODAL
 * ==========================================================================*/
interface DuplicateWithSizeModalProps {
  line: CpqOrderLine | null;
  onClose: () => void;
  onConfirm: (sourceLine: CpqOrderLine, widthMm: number, heightMm: number, locationNote: string) => void;
}

export function DuplicateWithSizeModal({
  line,
  onClose,
  onConfirm,
}: DuplicateWithSizeModalProps) {
  const [widthMm, setWidthMm] = useState(line?.configuration.openingWidthMm ?? 900);
  const [heightMm, setHeightMm] = useState(line?.configuration.openingHeightMm ?? 2100);
  const [locationNote, setLocationNote] = useState(line?.locationNote ?? "");

  React.useEffect(() => {
    if (line) {
      setWidthMm(line.configuration.openingWidthMm);
      setHeightMm(line.configuration.openingHeightMm);
      setLocationNote(line.locationNote);
    }
  }, [line]);

  if (!line) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="تكرار البند بمقاس مختلف"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E5DDD0] bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-[#161311]">
            تكرار البند {line.lineId} بمقاس مختلف
          </h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-[#F3EFE8]">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 text-xs text-[#6E6256]">
          سيتم نسخ الموديل واللون والحلق والقفل في بند جديد مستقل بالمقاس المحدد أدناه.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#161311]">العرض الجديد (مم)</label>
            <input
              type="number"
              inputMode="numeric"
              dir="ltr"
              value={widthMm}
              onChange={(e) => setWidthMm(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3 py-2 text-center font-mono text-sm font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#161311]">الارتفاع الجديد (مم)</label>
            <input
              type="number"
              inputMode="numeric"
              dir="ltr"
              value={heightMm}
              onChange={(e) => setHeightMm(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3 py-2 text-center font-mono text-sm font-bold"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-bold text-[#161311]">موقع الباب الجديد</label>
            <input
              type="text"
              value={locationNote}
              onChange={(e) => setLocationNote(e.target.value)}
              placeholder="مثال: غرفة نوم 3"
              className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#D8CEC0] px-4 py-2 text-xs font-bold"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(line, widthMm, heightMm, locationNote);
              onClose();
            }}
            className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white"
          >
            إنشاء البند الجديد
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. STEP 4 REVIEW READINESS MODAL (Does NOT implement Screen 04!)
 * ==========================================================================*/
interface ReviewReadinessModalProps {
  open: boolean;
  onClose: () => void;
  draft: CpqDraft;
  draftEval: DraftEvaluation;
  readiness: ReadinessCheckResult;
  onExportJson: () => void;
  onJumpToIssue: (step: 1 | 2 | 3, lineId?: string, fieldId?: string) => void;
}

export function ReviewReadinessModal({
  open,
  onClose,
  draft,
  draftEval,
  readiness,
  onExportJson,
  onJumpToIssue,
}: ReviewReadinessModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="جاهزية الانتقال إلى المراجعة والإرسال"
    >
      <div
        data-testid="review-readiness-modal"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#E5DDD0] bg-white shadow-2xl"
      >
        <div
          className={`flex items-center justify-between px-5 py-4 ${
            readiness.canProceedToReview ? "bg-emerald-50" : "bg-red-50"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {readiness.canProceedToReview ? (
              <CheckCircle2 className="h-6 w-6 text-[#0E6B4E]" />
            ) : (
              <AlertCircle className="h-6 w-6 text-red-600" />
            )}
            <div>
              <h2 className="text-base font-black text-[#161311]">
                {readiness.canProceedToReview
                  ? "المسودة جاهزة للانتقال إلى مرحلة المراجعة والإرسال"
                  : "لا يمكن الانتقال إلى المراجعة والإرسال حالياً"}
              </h2>
              <p className="text-xs text-[#574D43]">
                معرف المسودة:{" "}
                <span dir="ltr" className="font-mono font-bold">
                  {draft.draftId}
                </span>
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="rounded-lg p-1 hover:bg-black/5">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {readiness.canProceedToReview ? (
            <>
              <div className="rounded-2xl border border-[#E5DDD0] bg-[#FAF8F4] p-4 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <span className="text-[#7A6E62]">العميل:</span>
                    <div className="font-extrabold text-[#161311]">
                      {draft.customer?.name}
                    </div>
                  </div>
                  <div>
                    <span className="text-[#7A6E62]">إجمالي الأبواب:</span>
                    <div className="font-mono font-extrabold text-[#161311]">
                      {draftEval.totalLines} بند / {draftEval.totalUnits} وحدة
                    </div>
                  </div>
                  <div>
                    <span className="text-[#7A6E62]">حالة التحقق:</span>
                    <div className="font-extrabold text-[#0E6B4E]">
                      0 أخطاء مانعة (جاهز للمراجعة)
                    </div>
                  </div>
                  <div>
                    <span className="text-[#7A6E62]">الإجمالي التقديري شامل 15%:</span>
                    <div dir="ltr" className="font-mono font-extrabold text-[#0E6B4E]">
                      {formatSarFromHalala(draftEval.grandTotalHalala)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs leading-relaxed text-emerald-950">
                <strong className="text-[#0E6B4E]">
                  الربط الحي مع {SCREEN_04_CONFIG.screenCode} مفعّل:
                </strong>{" "}
                تم حفظ المسودة في قاعدة بيانات سنديان بحالة «جاهزة للمراجعة». يمكنك الآن الانتقال
                مباشرة إلى شاشة المراجعة النهائية والإرسال لمراجعة البنود وتسجيل الدفعة المقدمة
                وتأكيد الإرسال.
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-bold text-red-800">
                يجب استكمال أو إصلاح العناصر التالية قبل الإرسال (مع استمرار إمكانية حفظ المسودة):
              </p>
              <div className="max-h-60 space-y-2 overflow-y-auto">
                {readiness.missingItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs"
                  >
                    <div>
                      <p className="font-extrabold text-red-900">{item.titleAr}</p>
                      <p className="mt-0.5 text-[11px] text-[#574D43]">{item.detailAr}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const targetStep: 1 | 2 | 3 =
                          item.step === 1 ? 1 : item.step === 3 ? 3 : 2;
                        onJumpToIssue(targetStep, item.lineId, item.fieldId);
                        onClose();
                      }}
                      className="shrink-0 rounded-lg bg-[#161311] px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      إصلاح الآن
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE9DF] bg-[#FAF8F4] px-5 py-3">
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CEC0] bg-white px-3.5 py-2 text-xs font-extrabold text-[#161311] hover:border-[#B87A3D]"
          >
            <Download className="h-3.5 w-3.5 text-[#B87A3D]" />
            <span>تصدير المسودة JSON</span>
          </button>
          <div className="flex items-center gap-2">
            {readiness.canProceedToReview &&
              SCREEN_04_CONFIG.implemented &&
              SCREEN_04_CONFIG.route && (
                <Link
                  href={`${SCREEN_04_CONFIG.route}?draft=${encodeURIComponent(draft.draftId)}&role=${draft.roleContext}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#0A553E]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>المتابعة إلى المراجعة والإرسال (04)</span>
                </Link>
              )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-[#161311] px-4 py-2 text-xs font-extrabold text-white"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 6. PRINTABLE TECHNICAL SPECIFICATION & ESTIMATED QUOTE SUMMARY MODAL
 * ==========================================================================*/
interface PrintSpecSummaryModalProps {
  open: boolean;
  onClose: () => void;
  draft: CpqDraft;
  draftEval: DraftEvaluation;
}

export function PrintSpecSummaryModal({
  open,
  onClose,
  draft,
  draftEval,
}: PrintSpecSummaryModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="ملخص المواصفات الفنية وعرض السعر التقديري"
    >
      <div
        data-testid="print-spec-modal"
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E5DDD0] bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#EFE9DF] bg-[#161311] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Printer className="h-5 w-5 text-[#D19A5E]" />
            <div>
              <h2 className="text-base font-black">
                ملخص المواصفات الفنية وعرض السعر التقديري — مصنع سنديان WPC
              </h2>
              <p className="text-[11px] text-[#C8B9A6]">
                معرف المسودة:{" "}
                <span dir="ltr" className="font-mono font-bold text-white">
                  {draft.draftId}
                </span>{" "}
                • السعر تقديري ويخضع للمراجعة والاعتماد النهائي
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-xl p-1.5 text-white/75 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Customer Header Block */}
          <div className="grid gap-3 rounded-2xl border border-[#E5DDD0] bg-[#FAF8F4] p-4 sm:grid-cols-3">
            <div>
              <span className="text-[10.5px] font-bold text-[#7A6E62]">العميل / المنشأة</span>
              <div className="mt-0.5 text-sm font-black text-[#161311]">
                {draft.customer?.name ?? "لم يُحدد عميل بعد"}
              </div>
              {draft.customer?.mobile && (
                <div dir="ltr" className="font-mono text-[11px] text-[#574D43]">
                  {draft.customer.mobile}
                </div>
              )}
            </div>
            <div>
              <span className="text-[10.5px] font-bold text-[#7A6E62]">المدينة والموقع</span>
              <div className="mt-0.5 font-bold text-[#161311]">
                {draft.customer?.city ?? "—"}
              </div>
              <div className="text-[11px] text-[#574D43]">
                {draft.customer?.address || "—"}
              </div>
            </div>
            <div>
              <span className="text-[10.5px] font-bold text-[#7A6E62]">حالة المسودة</span>
              <div className="mt-0.5 font-extrabold text-[#0E6B4E]">
                {draftEval.totalBlockingCount === 0
                  ? "صالح — خالٍ من الموانع التقنية"
                  : `توجد ${draftEval.totalBlockingCount} موانع تحتاج مراجعة`}
              </div>
              <div className="text-[11px] text-[#574D43]">
                {draftEval.totalLines} بند • {draftEval.totalUnits} وحدة باب
              </div>
            </div>
          </div>

          {/* Lines Engineering Table */}
          <div className="overflow-x-auto rounded-2xl border border-[#E5DDD0]">
            <table className="w-full min-w-[680px] border-collapse text-right text-xs">
              <thead className="bg-[#F3EFE8] text-[11px] font-extrabold text-[#4A4138]">
                <tr>
                  <th className="p-2.5">البند</th>
                  <th className="p-2.5">الموديل واللون</th>
                  <th className="p-2.5">مقاس الفتحة (مم)</th>
                  <th className="p-2.5">صافي الدرفة (مم)</th>
                  <th className="p-2.5">الاتجاه والحلق</th>
                  <th className="p-2.5">الكمية</th>
                  <th className="p-2.5">سعر الوحدة</th>
                  <th className="p-2.5">إجمالي البند</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE9DF]">
                {draft.lines.map((line) => {
                  const ev = draftEval.lineEvaluations[line.lineId];
                  const cfg = line.configuration;
                  return (
                    <tr key={line.lineId} className="bg-white">
                      <td className="p-2.5 font-mono font-bold text-[#161311]">
                        {line.lineId}
                        {line.locationNote && (
                          <div className="font-sans text-[10px] font-normal text-[#7A6E62]">
                            {line.locationNote}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5">
                        <div className="font-bold text-[#161311]">
                          {CPQ_MODELS[cfg.model].nameAr} ({cfg.model})
                          {cfg.leafType === "double" ? " — ضلفتان" : ""}
                        </div>
                        <div className="text-[10.5px] text-[#574D43]">
                          {CPQ_COLORS[cfg.color].nameAr}
                        </div>
                      </td>
                      <td dir="ltr" className="p-2.5 text-right font-mono font-bold">
                        {cfg.openingWidthMm} × {cfg.openingHeightMm} (جدار {cfg.wallThicknessMm})
                      </td>
                      <td dir="ltr" className="p-2.5 text-right font-mono font-semibold text-[#0E6B4E]">
                        {ev
                          ? cfg.leafType === "double"
                            ? `2× (${ev.geometry.singleLeafWidthMm} × ${ev.geometry.netLeafHeightMm})`
                            : `${ev.geometry.netLeafWidthMm} × ${ev.geometry.netLeafHeightMm}`
                          : "—"}
                      </td>
                      <td className="p-2.5 text-[11px] text-[#4A4138]">
                        {cfg.hingeSide === "right" ? "يمين" : "يسار"}{" "}
                        {cfg.swingDirection === "push" ? "دفع" : "سحب"} •{" "}
                        {cfg.frameOption === "with_frame" ? "مع حلق" : "بدون حلق"}
                      </td>
                      <td className="p-2.5 font-mono font-bold">{line.quantity}</td>
                      <td dir="ltr" className="p-2.5 text-right font-mono">
                        {ev ? formatSarFromHalala(ev.pricing.unitTotalHalala) : "—"}
                      </td>
                      <td dir="ltr" className="p-2.5 text-right font-mono font-extrabold text-[#161311]">
                        {ev ? formatSarFromHalala(ev.pricing.lineTotalHalala) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Aggregated BOM + Financial Totals */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#E5DDD0] bg-[#FAF8F4] p-3.5">
              <h3 className="text-xs font-black text-[#161311]">ملخص قائمة المواد التقديرية (BOM)</h3>
              <div className="mt-2 space-y-1.5">
                {draftEval.bomSummary.map((item) => (
                  <div key={`${item.code}-${item.unitAr}`} className="flex justify-between text-[11.5px]">
                    <span className="text-[#4A4138]">{item.nameAr}</span>
                    <span className="font-mono font-extrabold text-[#0E6B4E]">
                      {item.totalQty} {item.unitAr}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#2B2520] bg-[#161311] p-4 text-white">
              <h3 className="text-xs font-extrabold text-[#D19A5E]">الملخص المالي التقديري</h3>
              <div className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex justify-between text-[#D5C9BA]">
                  <span>الإجمالي قبل الضريبة:</span>
                  <span dir="ltr" className="font-mono font-bold text-white">
                    {formatSarFromHalala(draftEval.subtotalHalala)}
                  </span>
                </div>
                <div className="flex justify-between text-[#D5C9BA]">
                  <span>ضريبة القيمة المضافة (15%):</span>
                  <span dir="ltr" className="font-mono font-bold text-white">
                    {formatSarFromHalala(draftEval.vatHalala)}
                  </span>
                </div>
                <div className="mt-2 flex justify-between border-t border-white/15 pt-2 text-sm font-black">
                  <span>الإجمالي شامل الضريبة:</span>
                  <span dir="ltr" className="font-mono text-[#10B981]">
                    {formatSarFromHalala(draftEval.grandTotalHalala)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#EFE9DF] bg-[#FAF8F4] px-5 py-3">
          <span className="text-[11px] text-[#7A6E62]">
            وثيقة عرض ومراجعة أولية — مصنع سنديان لأبواب WPC (الرياض)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#D8CEC0] bg-white px-4 py-2 text-xs font-bold text-[#3B332C]"
            >
              إغلاق
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0A553E]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>طباعة / حفظ PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
