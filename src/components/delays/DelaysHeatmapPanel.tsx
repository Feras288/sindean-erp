"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Flame,
  History,
  X,
} from "lucide-react";
import {
  formatDurationAr,
  formatRiyadhDateTimeCompact,
} from "@/domain/delays/engine";
import type {
  DelayOverrunIncidentDto,
  HeatmapCell,
  HeatmapWeekAnalytics,
} from "@/domain/delays/types";

interface DelaysHeatmapPanelProps {
  heatmap: HeatmapWeekAnalytics;
  weekOffset: number;
  customRange: { startKey: string; endKey: string } | null;
  onWeekOffsetChange: (nextOffset: number) => void;
  onCustomRangeChange: (next: { startKey: string; endKey: string } | null) => void;
  onSelectDoor: (doorCode: string) => void;
  darkMode: boolean;
}

function cellBgClass(level: HeatmapCell["intensityLevel"], darkMode: boolean): string {
  if (darkMode) {
    switch (level) {
      case 0:
        return "bg-[#1F1B18] border-[#332C26] text-[#7D7268] hover:border-[#5C534B]";
      case 1:
        return "bg-[#35281A] border-[#7B4C1F]/60 text-[#F3D5B5] hover:border-[#D19A5E]";
      case 2:
        return "bg-[#523416] border-[#B87A3D] text-[#FDE68A] hover:border-[#F59E0B]";
      case 3:
        return "bg-[#6C241B] border-[#DC2626]/70 text-[#FECACA] hover:border-[#F87171]";
      case 4:
      default:
        return "bg-[#881337] border-[#FB7185] text-white hover:border-white";
    }
  }
  switch (level) {
    case 0:
      return "bg-[#FAF8F5] border-[#EAE2D7] text-[#9A8F84] hover:border-[#D1C4B4]";
    case 1:
      return "bg-[#FDF3E3] border-[#E7C99E] text-[#7B4C1F] hover:border-[#B87A3D]";
    case 2:
      return "bg-[#F9DEAE] border-[#D99B4E] text-[#6B3A0E] hover:border-[#99612B]";
    case 3:
      return "bg-[#FBC5B8] border-[#E06A54] text-[#7F1D1D] hover:border-[#B91C1C]";
    case 4:
    default:
      return "bg-[#B91C1C] border-[#991B1B] text-white hover:border-[#7F1D1D]";
  }
}

export function DelaysHeatmapPanel({
  heatmap,
  weekOffset,
  customRange,
  onWeekOffsetChange,
  onCustomRangeChange,
  onSelectDoor,
  darkMode,
}: DelaysHeatmapPanelProps) {
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null);
  const [hoveredCellKey, setHoveredCellKey] = useState<string | null>(null);
  const [customPickerOpen, setCustomPickerOpen] = useState(false);
  const [draftStartKey, setDraftStartKey] = useState(heatmap.weekStartKey);
  const [draftEndKey, setDraftEndKey] = useState(heatmap.weekEndKey);

  const selectedCell = useMemo<HeatmapCell | null>(() => {
    if (!selectedCellKey) return null;
    for (const row of heatmap.rows) {
      for (const cell of row.cells) {
        if (`${cell.stationCode}::${cell.dayKey}` === selectedCellKey) {
          return cell;
        }
      }
    }
    return null;
  }, [heatmap.rows, selectedCellKey]);

  const hoveredCell = useMemo<HeatmapCell | null>(() => {
    if (!hoveredCellKey) return null;
    for (const row of heatmap.rows) {
      for (const cell of row.cells) {
        if (`${cell.stationCode}::${cell.dayKey}` === hoveredCellKey) {
          return cell;
        }
      }
    }
    return null;
  }, [heatmap.rows, hoveredCellKey]);

  const cardBg = darkMode
    ? "bg-[#1A1614] border-[#2E2823] text-[#F5EFE8]"
    : "bg-white border-[#E6DDD1] text-[#171412]";
  const mutedText = darkMode ? "text-[#A79B8E]" : "text-[#5C534B]";
  const subSurface = darkMode
    ? "bg-[#221D1A] border-[#332C26]"
    : "bg-[#FAF8F5] border-[#EAE2D7]";

  return (
    <section
      aria-labelledby="heatmap-heading"
      className={`rounded-2xl border p-4 sm:p-5 shadow-xs ${cardBg}`}
    >
      {/* Header & Week Controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b pb-4 mb-4 border-[#E6DDD1]/70 dark:border-[#2E2823]">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#B87A3D]/15 text-[#99612B]">
              <Flame className="h-4 w-4" />
            </span>
            <h2 id="heatmap-heading" className="text-base sm:text-lg font-bold">
              الخريطة الحرارية لحوادث التأخر التشغيلي (المحطات × أيام الأسبوع)
            </h2>
          </div>
          <p className={`mt-1 text-xs sm:text-sm ${mutedText}`}>
            تُحسب كل حادثة تجاوز زمن تشغيل مرة واحدة فقط عند عبور العملية مدتها المرجعية بتوقيت الرياض (
            <span dir="ltr" className="font-mono">
              Asia/Riyadh
            </span>
            ) — تحديث العدادات الحية لا يضاعف الحوادث.
          </p>
        </div>

        {/* Week Selector Controls + Optional Custom Range (Section 26) */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center rounded-xl border p-1 ${subSurface}`}
          >
            <button
              type="button"
              onClick={() => {
                setSelectedCellKey(null);
                onCustomRangeChange(null);
                setCustomPickerOpen(false);
                onWeekOffsetChange(0);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                !customRange && weekOffset === 0
                  ? "bg-[#171412] text-white"
                  : `${mutedText} hover:text-[#171412] dark:hover:text-white`
              }`}
            >
              الأسبوع الحالي
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedCellKey(null);
                onCustomRangeChange(null);
                setCustomPickerOpen(false);
                onWeekOffsetChange(-1);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                !customRange && weekOffset === -1
                  ? "bg-[#171412] text-white"
                  : `${mutedText} hover:text-[#171412] dark:hover:text-white`
              }`}
            >
              الأسبوع السابق
            </button>
            <button
              type="button"
              data-testid="heatmap-custom-range-toggle"
              onClick={() => {
                setDraftStartKey(customRange?.startKey ?? heatmap.weekStartKey);
                setDraftEndKey(customRange?.endKey ?? heatmap.weekEndKey);
                setCustomPickerOpen((v) => !v);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                customRange || customPickerOpen
                  ? "bg-[#B87A3D] text-white"
                  : `${mutedText} hover:text-[#171412] dark:hover:text-white`
              }`}
            >
              فترة مخصصة
            </button>
          </div>

          <div
            className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-xs ${subSurface}`}
          >
            <button
              type="button"
              aria-label="الأسبوع الأقدم"
              onClick={() => {
                setSelectedCellKey(null);
                onCustomRangeChange(null);
                onWeekOffsetChange(weekOffset - 1);
              }}
              className="rounded-lg p-1 hover:bg-[#E6DDD1]/50 transition"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="inline-flex items-center gap-1.5 px-2 font-semibold">
              <Calendar className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>{heatmap.weekRangeLabelAr}</span>
            </span>
            <button
              type="button"
              aria-label="الأسبوع الأحدث"
              disabled={!customRange && weekOffset >= 0}
              onClick={() => {
                setSelectedCellKey(null);
                onCustomRangeChange(null);
                onWeekOffsetChange(Math.min(0, weekOffset + 1));
              }}
              className="rounded-lg p-1 hover:bg-[#E6DDD1]/50 disabled:opacity-35 transition"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Optional Custom Date Range Bar (max 14 Riyadh days) */}
      {customPickerOpen && (
        <div
          data-testid="heatmap-custom-range-bar"
          className={`mb-4 rounded-xl border p-3 flex flex-wrap items-end gap-2.5 text-xs ${subSurface}`}
        >
          <div>
            <label htmlFor="hm-start-date" className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
              من تاريخ (الرياض)
            </label>
            <input
              id="hm-start-date"
              type="date"
              value={draftStartKey}
              onChange={(e) => setDraftStartKey(e.target.value)}
              dir="ltr"
              className="rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="hm-end-date" className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
              إلى تاريخ (بحد أقصى 14 يوماً)
            </label>
            <input
              id="hm-end-date"
              type="date"
              value={draftEndKey}
              onChange={(e) => setDraftEndKey(e.target.value)}
              dir="ltr"
              className="rounded-lg border border-[#E6DDD1] dark:border-[#332C26] bg-white dark:bg-[#171412] px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
          <button
            type="button"
            disabled={!draftStartKey || !draftEndKey || draftEndKey < draftStartKey}
            onClick={() => {
              setSelectedCellKey(null);
              onCustomRangeChange({ startKey: draftStartKey, endKey: draftEndKey });
            }}
            className="rounded-lg bg-[#0E6B4E] px-3 py-1.5 font-bold text-white hover:bg-[#0B563F] disabled:opacity-45"
          >
            تطبيق الفترة
          </button>
          {customRange && (
            <button
              type="button"
              onClick={() => {
                setSelectedCellKey(null);
                onCustomRangeChange(null);
                setCustomPickerOpen(false);
              }}
              className="rounded-lg border border-[#E6DDD1] dark:border-[#332C26] px-3 py-1.5 font-bold hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
            >
              العودة للعرض الأسبوعي
            </button>
          )}
        </div>
      )}

      {/* Main Split: Heatmap Matrix + Compact Supporting Analytics */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left/Right Main Matrix (8 cols) */}
        <div className="xl:col-span-8 min-w-0">
          <div className="overflow-x-auto pb-2">
            <table
              className="w-full min-w-[600px] border-separate border-spacing-1.5 text-center"
              aria-label="خريطة حرارية لحوادث التأخر حسب المحطة واليوم"
            >
              <thead>
                <tr>
                  <th
                    scope="col"
                    className={`w-40 rounded-lg px-3 py-2 text-right text-xs font-bold ${subSurface} border`}
                  >
                    المحطة (5 محطات)
                  </th>
                  {heatmap.days.map((day) => (
                    <th
                      key={day.dayKey}
                      scope="col"
                      className={`rounded-lg px-2 py-2 text-xs font-bold border ${
                        day.isToday
                          ? "border-[#0E6B4E] bg-[#0E6B4E]/10 text-[#0E6B4E]"
                          : `${subSurface}`
                      }`}
                    >
                      <div>{day.weekdayLabelAr}</div>
                      <div className={`text-[10px] font-medium mt-0.5 ${mutedText}`}>
                        {day.shortDateLabelAr}
                      </div>
                    </th>
                  ))}
                  <th
                    scope="col"
                    className={`w-16 rounded-lg px-2 py-2 text-xs font-bold border ${subSurface}`}
                  >
                    المجموع
                  </th>
                </tr>
              </thead>
              <tbody>
                {heatmap.rows.map((row) => (
                  <tr key={row.stationCode}>
                    <th
                      scope="row"
                      className={`rounded-xl border px-3 py-2.5 text-right text-xs font-bold ${subSurface}`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          dir="ltr"
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#171412]/10 font-mono text-[11px] font-bold"
                        >
                          {row.stepOrder}
                        </span>
                        <span className="truncate">{row.stationNameAr}</span>
                      </div>
                    </th>
                    {row.cells.map((cell) => {
                      const key = `${cell.stationCode}::${cell.dayKey}`;
                      const isSelected = selectedCellKey === key;
                      return (
                        <td key={key} className="p-0">
                          <button
                            type="button"
                            data-testid={`heatmap-cell-${cell.stationCode}-${cell.dayKey}`}
                            data-weekday={cell.weekdayLabelAr}
                            aria-label={`${cell.stationNameAr} — ${cell.weekdayLabelAr} ${cell.shortDateLabelAr}: ${cell.count} حوادث تجاوز`}
                            onClick={() =>
                              setSelectedCellKey(isSelected ? null : key)
                            }
                            onMouseEnter={() => setHoveredCellKey(key)}
                            onMouseLeave={() => setHoveredCellKey(null)}
                            onFocus={() => setHoveredCellKey(key)}
                            onBlur={() => setHoveredCellKey(null)}
                            className={`w-full min-h-[54px] rounded-xl border px-2 py-2 transition flex flex-col items-center justify-center gap-0.5 focus:outline-none focus:ring-2 focus:ring-[#0E6B4E] ${cellBgClass(
                              cell.intensityLevel,
                              darkMode
                            )} ${
                              isSelected
                                ? "ring-2 ring-[#171412] dark:ring-[#D19A5E] scale-[1.02]"
                                : ""
                            }`}
                          >
                            <span
                              dir="ltr"
                              className="font-mono text-base font-extrabold leading-none"
                            >
                              {cell.count}
                            </span>
                            {cell.count > 0 ? (
                              <span className="text-[10px] font-medium opacity-85">
                                {cell.openCount > 0
                                  ? `${cell.openCount} مفتوحة`
                                  : "مغلقة"}
                              </span>
                            ) : (
                              <span className="text-[10px] opacity-55">—</span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td
                      className={`rounded-xl border px-2 py-2 font-mono text-sm font-bold ${subSurface}`}
                      dir="ltr"
                    >
                      {row.totalCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Legend & Stable Non-Shifting Hover Info Bar */}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className={`font-semibold ${mutedText}`}>التدرج:</span>
              {[
                { lvl: 0 as const, label: "0 لا حوادث" },
                { lvl: 1 as const, label: "1 منخفض" },
                { lvl: 2 as const, label: "2 متوسط" },
                { lvl: 3 as const, label: "3 مرتفع" },
                { lvl: 4 as const, label: "4+ حرج" },
              ].map((item) => (
                <span
                  key={item.lvl}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${cellBgClass(
                    item.lvl,
                    darkMode
                  )}`}
                >
                  {item.label}
                </span>
              ))}
            </div>

            <div
              className={`min-h-[26px] text-xs ${mutedText} flex items-center gap-1.5`}
            >
              {hoveredCell ? (
                <>
                  <BarChart3 className="h-3.5 w-3.5 text-[#B87A3D] shrink-0" />
                  <span>
                    <strong>{hoveredCell.stationNameAr}</strong> ·{" "}
                    {hoveredCell.weekdayLabelAr} ({hoveredCell.shortDateLabelAr}):{" "}
                    <strong>{hoveredCell.count}</strong> حوادث (
                    {hoveredCell.openCount} مفتوحة / {hoveredCell.closedCount} تاريخية مغلقة) ·
                    مقارنة بالفترة السابقة:{" "}
                    <strong dir="ltr" className="font-mono">
                      {hoveredCell.previousWeekCount} (
                      {hoveredCell.deltaFromPrevWeek > 0
                        ? `+${hoveredCell.deltaFromPrevWeek}`
                        : hoveredCell.deltaFromPrevWeek}
                      )
                    </strong>
                  </span>
                </>
              ) : (
                <span>انقر على أي خلية لاستعراض قائمة الحوادث المفسّرة للرقم.</span>
              )}
            </div>
          </div>

          {/* Clicked Cell Incident Drilldown Panel (Strictly separates Open vs Historical Closed!) */}
          {selectedCell && (
            <div
              data-testid="heatmap-cell-drilldown"
              className={`mt-4 rounded-xl border p-4 ${subSurface}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#E6DDD1]/80 dark:border-[#332C26]">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <History className="h-4 w-4 text-[#B87A3D]" />
                    <span>
                      حوادث محطة {selectedCell.stationNameAr} —{" "}
                      {selectedCell.weekdayLabelAr} ({selectedCell.shortDateLabelAr})
                    </span>
                  </h3>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    الإجمالي: {selectedCell.count} حوادث ({selectedCell.openCount}{" "}
                    مفتوحة حالياً · {selectedCell.closedCount} حادثة تاريخية مغلقة لا تُدرج في جدول الحالات المفتوحة).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCellKey(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD1] px-2.5 py-1 text-xs font-semibold hover:bg-[#E6DDD1]/40 transition"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>إغلاق</span>
                </button>
              </div>

              {selectedCell.incidents.length === 0 ? (
                <div className={`py-4 text-center text-xs ${mutedText}`}>
                  لا توجد حوادث تجاوز مسجلة في محطة {selectedCell.stationNameAr} خلال هذا اليوم.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {selectedCell.incidents.map((inc: DelayOverrunIncidentDto) => {
                    const isClosed = inc.status === "CLOSED";
                    const refMin = Math.max(
                      1,
                      Math.round(inc.expectedDurationMs / 60_000)
                    );
                    return (
                      <div
                        key={inc.incidentCode}
                        className={`rounded-xl border p-3 flex flex-col justify-between gap-2 ${
                          darkMode
                            ? "bg-[#1A1614] border-[#332C26]"
                            : "bg-white border-[#E6DDD1]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span
                                dir="ltr"
                                className="font-mono text-xs font-bold text-[#0E6B4E] dark:text-[#34D399]"
                              >
                                {inc.doorCode}
                              </span>
                              <span
                                dir="ltr"
                                className={`font-mono text-[11px] ${mutedText}`}
                              >
                                {inc.orderCode}
                              </span>
                            </div>
                            <p className={`text-xs mt-0.5 ${mutedText}`}>
                              {inc.customerName} ·{" "}
                              {inc.operatorName ?? "مشغل المحطة"}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                              isClosed
                                ? "border-stone-300 bg-stone-100 text-stone-700"
                                : inc.status === "OPEN_STOPPED"
                                  ? "border-amber-400 bg-amber-50 text-amber-900"
                                  : "border-rose-300 bg-rose-50 text-rose-800"
                            }`}
                          >
                            {isClosed ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                <span>تاريخية مغلقة</span>
                              </>
                            ) : inc.status === "OPEN_STOPPED" ? (
                              <>
                                <AlertTriangle className="h-3 w-3" />
                                <span>مفتوحة (متوقفة)</span>
                              </>
                            ) : (
                              <>
                                <Clock className="h-3 w-3" />
                                <span>مفتوحة حالياً</span>
                              </>
                            )}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAE2D7]/70 dark:border-[#2E2823] text-[11px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>
                              بداية التجاوز:{" "}
                              <strong dir="ltr" className="font-mono">
                                {formatRiyadhDateTimeCompact(inc.startedAt)}
                              </strong>
                            </span>
                            <span>·</span>
                            <span>
                              المرجعي:{" "}
                              <strong dir="ltr" className="font-mono">
                                {refMin}m
                              </strong>
                            </span>
                            {inc.finalOverrunMs !== null && (
                              <>
                                <span>·</span>
                                <span className="text-rose-700 dark:text-rose-300 font-bold">
                                  التجاوز: +{formatDurationAr(inc.finalOverrunMs)}
                                </span>
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onSelectDoor(inc.doorCode)}
                            className="inline-flex items-center gap-1 text-[#0E6B4E] dark:text-[#34D399] font-semibold hover:underline"
                          >
                            <span>تفاصيل الباب</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Supporting Analytics Column (4 cols — Section 27) */}
        <div className="xl:col-span-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#99612B]">
              تحليلات مساندة ({heatmap.weekRangeLabelAr})
            </h3>
            <span className={`text-[11px] ${mutedText}`}>مشتقة من السجل</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5">
            <div className={`rounded-xl border p-3 ${subSurface}`}>
              <div className={`text-[11px] font-medium ${mutedText}`}>
                المحطة الأكثر تجاوزاً في الأسبوع المعروض
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold">
                  {heatmap.topStation
                    ? heatmap.topStation.stationNameAr
                    : "لا توجد حوادث"}
                </span>
                {heatmap.topStation && (
                  <span
                    dir="ltr"
                    className="font-mono text-sm font-extrabold text-rose-700 dark:text-rose-300"
                  >
                    {heatmap.topStation.count} حوادث
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className={`rounded-xl border p-3 ${subSurface}`}>
                <div className={`text-[11px] font-medium ${mutedText}`}>
                  حوادث الأسبوع
                </div>
                <div
                  dir="ltr"
                  className="mt-1 font-mono text-lg font-extrabold"
                >
                  {heatmap.totalWeekIncidents}
                </div>
                <div className={`text-[10px] ${mutedText}`}>
                  عملية متجاوزة · السابق:{" "}
                  <span dir="ltr" className="font-mono font-bold">
                    {heatmap.previousWeekTotalIncidents}
                  </span>
                </div>
              </div>

              <div className={`rounded-xl border p-3 ${subSurface}`}>
                <div className={`text-[11px] font-medium ${mutedText}`}>
                  متوسط التجاوز (المكتملة)
                </div>
                <div
                  dir="ltr"
                  className="mt-1 font-mono text-lg font-extrabold text-[#99612B]"
                >
                  {heatmap.avgCompletedOverrunMinutes !== null
                    ? `+${heatmap.avgCompletedOverrunMinutes}m`
                    : "—"}
                </div>
                <div className={`text-[10px] ${mutedText}`}>
                  من {heatmap.completedWeekIncidentsCount} حادثة مغلقة
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className={`rounded-xl border p-3 ${subSurface}`}>
                <div className={`text-[11px] font-medium ${mutedText}`}>
                  حوادث مفتوحة حالياً
                </div>
                <div
                  dir="ltr"
                  className="mt-1 font-mono text-lg font-extrabold text-rose-700 dark:text-rose-300"
                >
                  {heatmap.openIncidentsCount}
                </div>
                <div className={`text-[10px] ${mutedText}`}>
                  على مستوى المصنع
                </div>
              </div>

              <div className={`rounded-xl border p-3 ${subSurface}`}>
                <div className={`text-[11px] font-medium ${mutedText}`}>
                  ركود يتجاوز 8 ساعات
                </div>
                <div
                  dir="ltr"
                  className="mt-1 font-mono text-lg font-extrabold text-amber-700 dark:text-amber-300"
                >
                  {heatmap.staleOver8HoursCount}
                </div>
                <div className={`text-[10px] ${mutedText}`}>
                  أبواب نشطة حالياً
                </div>
              </div>
            </div>

            <div className={`rounded-xl border p-3 flex items-center justify-between ${subSurface}`}>
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#0E6B4E]" />
                <div>
                  <div className="text-xs font-bold">التنبيهات التجريبية المسجلة</div>
                  <div className={`text-[10px] ${mutedText}`}>
                    سجل المتابعة الإدارية (لا يساوي إغلاق الحالة)
                  </div>
                </div>
              </div>
              <span dir="ltr" className="font-mono text-base font-extrabold">
                {heatmap.alertsLoggedCount}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
