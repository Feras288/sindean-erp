"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  Copy,
  CopyPlus,
  GripVertical,
  Plus,
  Table2,
  Trash2,
} from "lucide-react";
import {
  CPQ_COLORS,
  CPQ_MODELS,
  formatSarFromHalala,
  getEffectiveLeafType,
  QUICK_SIZE_PRESETS,
} from "@/domain/cpq/config";
import type { CpqOrderLine, DraftEvaluation } from "@/domain/cpq/types";
import { MiniDoorThumbnail } from "./MiniDoorThumbnail";

interface OrderLinesSidebarProps {
  lines: CpqOrderLine[];
  activeLineId: string | null;
  draftEval: DraftEvaluation;
  onSelectLine: (lineId: string) => void;
  onAddLine: (preset?: { widthMm: number; heightMm: number }) => void;
  onDuplicateLine: (lineId: string) => void;
  onOpenDuplicateWithSize: (lineId: string) => void;
  onDeleteLine: (lineId: string) => void;
  onReorderLines: (fromIndex: number, toIndex: number) => void;
  onOpenBulkModal: () => void;
  onOpenTemplatesModal: () => void;
}

export function OrderLinesSidebar({
  lines,
  activeLineId,
  draftEval,
  onSelectLine,
  onAddLine,
  onDuplicateLine,
  onOpenDuplicateWithSize,
  onDeleteLine,
  onReorderLines,
  onOpenBulkModal,
  onOpenTemplatesModal,
}: OrderLinesSidebarProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  return (
    <div className="flex h-full flex-col rounded-2xl border border-[#E5DDD0] bg-white shadow-sm">
      {/* Header */}
      <div className="border-b border-[#EFE9DF] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#161311]">بنود الأبواب في الطلب</h2>
            <p className="mt-0.5 text-[11px] text-[#6E6256]">
              <span className="font-mono font-bold text-[#161311]">{draftEval.totalLines}</span>{" "}
              بند •{" "}
              <span className="font-mono font-bold text-[#161311]">{draftEval.totalUnits}</span>{" "}
              وحدة باب
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAddLine()}
            className="inline-flex items-center gap-1 rounded-xl bg-[#161311] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#2C2621]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>إضافة باب</span>
          </button>
        </div>

        {/* Fast Bulk & Templates Action Bar */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onOpenBulkModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2D9CC] bg-[#FAF8F4] px-2.5 py-2 text-xs font-bold text-[#3B332C] transition hover:border-[#B87A3D] hover:bg-[#FBF5EC]"
          >
            <Table2 className="h-3.5 w-3.5 text-[#B87A3D]" />
            <span>إدخال جماعي</span>
          </button>
          <button
            type="button"
            onClick={onOpenTemplatesModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2D9CC] bg-[#FAF8F4] px-2.5 py-2 text-xs font-bold text-[#3B332C] transition hover:border-[#0E6B4E] hover:bg-[#EFF8F4]"
          >
            <Bookmark className="h-3.5 w-3.5 text-[#0E6B4E]" />
            <span>القوالب</span>
          </button>
        </div>
      </div>

      {/* Lines List or Empty State */}
      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {lines.length === 0 ? (
          <div
            data-testid="empty-order-state"
            className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6CBB9] bg-[#FAF8F4] px-4 py-8 text-center"
          >
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#B87A3D]/12 text-[#B87A3D]">
              <Plus className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-extrabold text-[#161311]">لا توجد بنود أبواب بعد</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#6E6256]">
              ابدأ بإضافة أول باب لتكوينه بصرياً أو استخدم مقاساً شائعاً أو الإدخال الجماعي.
            </p>
            <button
              type="button"
              onClick={() => onAddLine()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#0B563F]"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة أول باب</span>
            </button>
            <div className="mt-4 flex flex-wrap justify-center gap-1.5">
              {QUICK_SIZE_PRESETS.map((p) => (
                <button
                  key={p.labelAr}
                  type="button"
                  onClick={() => onAddLine({ widthMm: p.widthMm, heightMm: p.heightMm })}
                  className="rounded-lg border border-[#E2D9CC] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[#4A4138] hover:border-[#B87A3D]"
                >
                  {p.widthMm}×{p.heightMm}
                </button>
              ))}
            </div>
          </div>
        ) : (
          lines.map((line, index) => {
            const evalLine = draftEval.lineEvaluations[line.lineId];
            const isActive = line.lineId === activeLineId;
            const modelDef = CPQ_MODELS[line.configuration.model];
            const colorDef = CPQ_COLORS[line.configuration.color];

            return (
              <div
                key={line.lineId}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null && dragIndex !== index) {
                    onReorderLines(dragIndex, index);
                  }
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
                className={`group rounded-2xl border border-r-4 p-2.5 transition-all ${
                  evalLine?.status === "blocking"
                    ? "border-r-red-500"
                    : evalLine?.status === "warning"
                      ? "border-r-amber-500"
                      : "border-r-[#0E6B4E]"
                } ${
                  isActive
                    ? "border-[#B87A3D] bg-[#FBF7F0] shadow-sm ring-1 ring-[#B87A3D]/30"
                    : "border-[#EAE2D6] bg-white hover:border-[#D4C5B1]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {/* Drag Handle */}
                  <div
                    className="mt-1 hidden cursor-grab text-[#B3A697] group-hover:text-[#6E6256] sm:block"
                    title="اسحب لإعادة الترتيب"
                  >
                    <GripVertical className="h-4 w-4" />
                  </div>

                  {/* Clickable Card Body */}
                  <button
                    type="button"
                    onClick={() => onSelectLine(line.lineId)}
                    className="flex flex-1 items-start gap-2.5 text-right focus:outline-none"
                  >
                    <div className="rounded-xl border border-[#EAE2D6] bg-[#FAF8F4] p-1">
                      <MiniDoorThumbnail config={line.configuration} className="h-14 w-10" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span
                          dir="ltr"
                          className="rounded-md bg-[#161311] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white"
                        >
                          {line.lineId}
                        </span>
                        {evalLine?.status === "blocking" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                            <AlertCircle className="h-3 w-3" />
                            <span>أخطاء مانعة ({evalLine.blockingCount})</span>
                          </span>
                        ) : evalLine?.status === "warning" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            <AlertTriangle className="h-3 w-3" />
                            <span>تحذير ({evalLine.warningCount})</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>صالح</span>
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 truncate text-xs font-extrabold text-[#161311]">
                        <span>{modelDef.nameAr}</span>
                        <span className="font-mono text-[10px] font-semibold text-[#6E6256]">
                          ({modelDef.code})
                        </span>
                        {getEffectiveLeafType(line.configuration) === "double" && (
                          <span className="rounded bg-[#0E6B4E]/15 px-1.5 py-0.2 text-[9.5px] font-extrabold text-[#0E6B4E]">
                            ضلفتان
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#574D43]">
                        <span dir="ltr" className="font-mono font-semibold">
                          {line.configuration.openingWidthMm}×{line.configuration.openingHeightMm} مم
                        </span>
                        <span>•</span>
                        <span>{colorDef.nameAr}</span>
                      </div>

                      {line.locationNote && (
                        <div className="mt-0.5 truncate text-[10.5px] text-[#8A7E71]">
                          الموقع: {line.locationNote}
                        </div>
                      )}

                      <div className="mt-1.5 flex items-center justify-between border-t border-[#F0E9DE] pt-1.5 text-[11px]">
                        <span className="rounded-md bg-[#F3EFE8] px-1.5 py-0.5 font-bold text-[#161311]">
                          الكمية: <span className="font-mono">{line.quantity}</span>
                        </span>
                        <span
                          dir="ltr"
                          className={`font-mono font-extrabold ${
                            evalLine?.pricing.isConditional
                              ? "text-amber-700"
                              : "text-[#0E6B4E]"
                          }`}
                        >
                          {evalLine
                            ? formatSarFromHalala(evalLine.pricing.lineTotalHalala)
                            : "—"}
                        </span>
                      </div>
                    </div>
                  </button>
                </div>

                {/* Per-Line Actions Bar (Touch & Keyboard accessible) */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-[#F2ECE2] pt-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onDuplicateLine(line.lineId)}
                      title="نسخ البند بالمواصفات نفسها"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#4A4138] hover:border-[#B87A3D]"
                    >
                      <Copy className="h-3 w-3" />
                      <span>نسخ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenDuplicateWithSize(line.lineId)}
                      title="تكرار البند مع تغيير المقاس مباشرة"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#4A4138] hover:border-[#B87A3D]"
                    >
                      <CopyPlus className="h-3 w-3" />
                      <span>بمقاس آخر</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => onReorderLines(index, index - 1)}
                      aria-label="نقل البند للأعلى"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#E5DDD0] bg-white text-[#574D43] hover:bg-[#F3EFE8] disabled:opacity-35"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={index === lines.length - 1}
                      onClick={() => onReorderLines(index, index + 1)}
                      aria-label="نقل البند للأسفل"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[#E5DDD0] bg-white text-[#574D43] hover:bg-[#F3EFE8] disabled:opacity-35"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>

                    {confirmDeleteId === line.lineId ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteLine(line.lineId);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-red-700"
                        >
                          تأكيد الحذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-md bg-[#F3EFE8] px-1.5 py-0.5 text-[10px] font-semibold text-[#4A4138]"
                        >
                          تراجع
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(line.lineId)}
                        aria-label={`حذف البند ${line.lineId}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-transparent text-[#8A7E71] hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Sidebar Draft Totals Summary Footer */}
      {lines.length > 0 && (
        <div className="border-t border-[#EFE9DF] bg-[#FAF8F4] p-3">
          <div className="flex items-center justify-between text-xs text-[#574D43]">
            <span>الإجمالي التقديري (شامل 15%):</span>
            <span dir="ltr" className="font-mono text-sm font-extrabold text-[#161311]">
              {formatSarFromHalala(draftEval.grandTotalHalala)}
            </span>
          </div>
          {draftEval.totalBlockingCount > 0 && (
            <p className="mt-1 text-[10.5px] font-semibold text-red-700">
              يوجد {draftEval.totalBlockingCount} خطأ مانع في {draftEval.blockingLinesCount} بند —
              التقدير مشروط حتى معالجة الموانع.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
