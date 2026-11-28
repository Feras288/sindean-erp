"use client";

import React, { useMemo, useState } from "react";
import {
  BarChart3,
  Clock,
  Download,
  Factory,
  Filter,
  Info,
  RotateCcw,
  TrendingUp,
} from "lucide-react";
import {
  COLOR_SWATCH_META,
  MODEL_LABEL_AR,
  PRODUCTION_STATIONS_ORDER,
} from "@/domain/production-board/config";
import type {
  DoorColorCode,
  DoorModelCode,
  ProductionStationCode,
} from "@/domain/production-board/types";
import { DEFECT_REASON_CATALOG, STATION_NAME_AR } from "@/domain/quality/config";
import {
  buildQualityAnalyticsCsv,
  computeQualityAnalytics,
} from "@/domain/quality/engine";
import type {
  AnalyticsPeriodKey,
  DefectReasonDefinition,
  QualityAnalyticsFilters,
  QualityDefectDto,
  QualityInspectionDto,
  QualityInspectionType,
  QualityReworkPlanDto,
} from "@/domain/quality/types";

interface QualityAnalyticsTabProps {
  inspections: QualityInspectionDto[];
  defects: QualityDefectDto[];
  reworkPlans: QualityReworkPlanDto[];
  defectReasonCatalog?: DefectReasonDefinition[];
  nowMs: number;
  darkMode: boolean;
  onInspectDoor: (doorCode: string) => void;
  onNotify: (kind: "success" | "warn" | "error", text: string) => void;
}

const DEFAULT_FILTERS: QualityAnalyticsFilters = {
  period: "last_8_weeks",
  customFrom: "",
  customTo: "",
  orderCode: "ALL",
  modelCode: "ALL",
  colorCode: "ALL",
  reasonCode: "ALL",
  responsibleStation: "ALL",
  inspectionType: "ALL",
};

/**
 * Tab 2: Rework Analytics & Quality Intelligence (Sections 29–35, Scenarios 11–13).
 * Every KPI, Pareto bar, cumulative curve, station split, and weekly trend is calculated
 * dynamically from the filtered PostgreSQL inspection/defect/rework records.
 */
export function QualityAnalyticsTab({
  inspections,
  defects,
  reworkPlans,
  defectReasonCatalog,
  nowMs,
  darkMode,
  onInspectDoor,
  onNotify,
}: QualityAnalyticsTabProps) {
  const effectiveReasonCatalog =
    defectReasonCatalog && defectReasonCatalog.length > 0
      ? defectReasonCatalog
      : DEFECT_REASON_CATALOG;
  const [filters, setFilters] =
    useState<QualityAnalyticsFilters>(DEFAULT_FILTERS);
  const [selectedParetoReason, setSelectedParetoReason] = useState<
    string | null
  >(null);
  const [stationMetricMode, setStationMetricMode] = useState<
    "attributed_defects" | "rework_starts"
  >("attributed_defects");
  const [selectedStation, setSelectedStation] =
    useState<ProductionStationCode | null>(null);
  const [selectedWeekKey, setSelectedWeekKey] = useState<string | null>(null);

  const availableOrders = useMemo(() => {
    const set = new Set<string>();
    for (const i of inspections) set.add(i.orderCode);
    return Array.from(set).sort();
  }, [inspections]);

  const analytics = useMemo(
    () =>
      computeQualityAnalytics({
        inspections,
        defects,
        reworkPlans,
        filters,
        nowMs,
      }),
    [inspections, defects, reworkPlans, filters, nowMs]
  );

  const activeParetoItem = useMemo(() => {
    if (analytics.pareto.length === 0) return null;
    return (
      analytics.pareto.find((p) => p.reasonCode === selectedParetoReason) ??
      analytics.pareto[0]!
    );
  }, [analytics.pareto, selectedParetoReason]);

  const activeStationStat = useMemo(() => {
    if (!selectedStation) return null;
    return (
      analytics.stationStats.find((s) => s.stationCode === selectedStation) ??
      null
    );
  }, [analytics.stationStats, selectedStation]);

  const activeWeekPoint = useMemo(() => {
    if (!selectedWeekKey) {
      return (
        [...analytics.weeklyTrend]
          .reverse()
          .find((w) => w.totalCompleted > 0) ?? null
      );
    }
    return (
      analytics.weeklyTrend.find((w) => w.weekKey === selectedWeekKey) ?? null
    );
  }, [analytics.weeklyTrend, selectedWeekKey]);

  const handleExportCsv = () => {
    const csv = buildQualityAnalyticsCsv(analytics);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-quality-analytics-${new Date(nowMs).toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("success", "تم تصدير ملخص تحليلات الجودة بصيغة CSV بنجاح.");
  };

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const subCls = darkMode
    ? "border-stone-800 bg-stone-900/75"
    : "border-[#EAE2D6] bg-[#FAF8F5]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-950 text-stone-100"
    : "border-[#D8CBB8] bg-white text-[#171412]";

  // Pareto SVG layout math
  const paretoItems = analytics.pareto.slice(0, 8);
  const paretoMaxCount = Math.max(1, ...paretoItems.map((p) => p.count));
  const svgW = 720;
  const svgH = 290;
  const padL = 44;
  const padR = 48;
  const padT = 34;
  const padB = 72;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const barStep = paretoItems.length > 0 ? plotW / paretoItems.length : plotW;
  const barW = Math.min(54, Math.max(22, barStep * 0.56));
  const y80 = padT + plotH * (1 - 0.8);

  // Weekly trend SVG layout math
  const weeklyPts = analytics.weeklyTrend;
  const maxWeeklyFail = Math.max(1, ...weeklyPts.map((w) => w.failedCount));
  const wSvgW = 680;
  const wSvgH = 240;
  const wPadL = 44;
  const wPadR = 46;
  const wPadT = 22;
  const wPadB = 48;
  const wPlotW = wSvgW - wPadL - wPadR;
  const wPlotH = wSvgH - wPadT - wPadB;
  const wStep = weeklyPts.length > 0 ? wPlotW / weeklyPts.length : wPlotW;

  const maxStationVal = Math.max(
    1,
    ...analytics.stationStats.map((s) =>
      stationMetricMode === "attributed_defects"
        ? s.attributedDefectsCount
        : s.reworkStartsCount
    )
  );

  return (
    <div data-testid="quality-analytics-tab" className="space-y-5">
      {/* Filter Bar (Section 34) */}
      <section className={`rounded-2xl border p-4 shadow-xs ${cardCls}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="h-4 w-4 text-[#B87A3D]" />
            <h2 className="text-sm font-black">فلاتر تحليل الجودة وإعادة العمل</h2>
            <span
              data-testid="analytics-records-badge"
              className="rounded-full bg-[#0E6B4E]/12 px-2.5 py-0.5 text-xs font-extrabold text-[#0E6B4E] dark:text-emerald-300"
            >
              النطاق الحالي: {analytics.totalCompletedInspections} فحص مكتمل ·{" "}
              {analytics.totalFilteredDefects} عيب مسجل
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              data-testid="analytics-reset-filters-btn"
              className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold hover:border-[#B87A3D] dark:border-stone-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>إعادة ضبط الفلاتر</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              data-testid="analytics-export-csv-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-3 py-1.5 text-xs font-extrabold text-[#FAF8F5] hover:bg-[#2a2521] dark:bg-[#B87A3D] dark:text-[#171412]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>تصدير ملخص CSV</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <label className="space-y-1 text-[11px] font-bold">
            <span className="text-stone-500">الفترة الزمنية</span>
            <select
              data-testid="analytics-filter-period"
              value={filters.period}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  period: e.target.value as AnalyticsPeriodKey,
                }))
              }
              className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputCls}`}
            >
              <option value="this_week">هذا الأسبوع</option>
              <option value="last_4_weeks">آخر 4 أسابيع</option>
              <option value="last_8_weeks">آخر 8 أسابيع</option>
              <option value="all">جميع السجلات</option>
              <option value="custom">فترة مخصصة</option>
            </select>
          </label>

          <label className="space-y-1 text-[11px] font-bold">
            <span className="text-stone-500">الطلب</span>
            <select
              data-testid="analytics-filter-order"
              value={filters.orderCode}
              onChange={(e) =>
                setFilters((f) => ({ ...f, orderCode: e.target.value }))
              }
              className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputCls}`}
            >
              <option value="ALL">كل الطلبات</option>
              {availableOrders.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[11px] font-bold">
            <span className="text-stone-500">الموديل</span>
            <select
              data-testid="analytics-filter-model"
              value={filters.modelCode}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  modelCode: e.target.value as DoorModelCode | "ALL",
                }))
              }
              className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputCls}`}
            >
              <option value="ALL">كل الموديلات</option>
              {(["FLAT", "LINE-H", "GLASS-S"] as const).map((m) => (
                <option key={m} value={m}>
                  {MODEL_LABEL_AR[m]}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[11px] font-bold">
            <span className="text-stone-500">اللون</span>
            <select
              data-testid="analytics-filter-color"
              value={filters.colorCode}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  colorCode: e.target.value as DoorColorCode | "ALL",
                }))
              }
              className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputCls}`}
            >
              <option value="ALL">كل الألوان</option>
              {(Object.keys(COLOR_SWATCH_META) as DoorColorCode[]).map((c) => (
                <option key={c} value={c}>
                  {COLOR_SWATCH_META[c].nameAr}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[11px] font-bold">
            <span className="text-stone-500">نوع العيب</span>
            <select
              data-testid="analytics-filter-reason"
              value={filters.reasonCode}
              onChange={(e) =>
                setFilters((f) => ({ ...f, reasonCode: e.target.value }))
              }
              className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputCls}`}
            >
              <option value="ALL">كل الأسباب</option>
              {effectiveReasonCatalog.map((r) => (
                <option key={r.reasonCode} value={r.reasonCode}>
                  {r.labelAr}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[11px] font-bold">
            <span className="text-stone-500">المحطة المسؤولة</span>
            <select
              data-testid="analytics-filter-station"
              value={filters.responsibleStation}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  responsibleStation: e.target.value as
                    | ProductionStationCode
                    | "ALL",
                }))
              }
              className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputCls}`}
            >
              <option value="ALL">كل المحطات</option>
              {PRODUCTION_STATIONS_ORDER.map((st) => (
                <option key={st} value={st}>
                  {STATION_NAME_AR[st]}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-[11px] font-bold">
            <span className="text-stone-500">نوع الفحص</span>
            <select
              data-testid="analytics-filter-type"
              value={filters.inspectionType}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  inspectionType: e.target.value as
                    | QualityInspectionType
                    | "ALL",
                }))
              }
              className={`w-full rounded-xl border px-2.5 py-2 text-xs font-bold ${inputCls}`}
            >
              <option value="ALL">أولي + إعادة فحص</option>
              <option value="INITIAL">فحص أولي فقط</option>
              <option value="REINSPECTION">إعادة فحص فقط</option>
            </select>
          </label>
        </div>

        {filters.period === "custom" && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-bold">
              <span>من:</span>
              <input
                type="date"
                value={filters.customFrom}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, customFrom: e.target.value }))
                }
                className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs ${inputCls}`}
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-bold">
              <span>إلى:</span>
              <input
                type="date"
                value={filters.customTo}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, customTo: e.target.value }))
                }
                className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs ${inputCls}`}
              />
            </label>
          </div>
        )}
      </section>

      {/* Formula-Documented Quality KPI Cards (Section 33) */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div
          data-testid="kpi-fpy"
          className={`rounded-2xl border p-4 shadow-xs ${cardCls}`}
        >
          <div className="text-xs font-bold text-stone-500 dark:text-stone-400">
            معدل القبول من أول فحص (FPY)
          </div>
          <div
            dir="ltr"
            className="mt-1.5 text-right font-mono text-2xl font-black text-[#0E6B4E] dark:text-emerald-400"
          >
            {analytics.firstPassYieldPct !== null
              ? `${analytics.firstPassYieldPct}%`
              : "لا توجد بيانات"}
          </div>
          <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
            {analytics.firstPassNumerator} من {analytics.firstPassDenominator}{" "}
            وحدة اجتازت المحاولة الأولى
          </div>
        </div>

        <div
          data-testid="kpi-ncr"
          className={`rounded-2xl border p-4 shadow-xs ${cardCls}`}
        >
          <div className="text-xs font-bold text-stone-500 dark:text-stone-400">
            نسبة عدم المطابقة
          </div>
          <div
            dir="ltr"
            className="mt-1.5 text-right font-mono text-2xl font-black text-rose-600 dark:text-rose-400"
          >
            {analytics.nonConformanceRatePct !== null
              ? `${analytics.nonConformanceRatePct}%`
              : "لا توجد بيانات"}
          </div>
          <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
            {analytics.totalFailedInspections} فحص مرفوض ÷{" "}
            {analytics.totalCompletedInspections} فحص مكتمل
          </div>
        </div>

        <div
          data-testid="kpi-rework-cycles"
          className={`rounded-2xl border p-4 shadow-xs ${cardCls}`}
        >
          <div className="text-xs font-bold text-stone-500 dark:text-stone-400">
            عدد دورات إعادة العمل
          </div>
          <div
            dir="ltr"
            className="mt-1.5 text-right font-mono text-2xl font-black text-amber-600 dark:text-amber-400"
          >
            {analytics.reworkCyclesCount}
          </div>
          <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
            خطط إعادة عمل مسجلة في النطاق المفلتر
          </div>
        </div>

        <div
          data-testid="kpi-avg-wait"
          className={`rounded-2xl border p-4 shadow-xs ${cardCls}`}
        >
          <div className="flex items-center gap-1 text-xs font-bold text-stone-500 dark:text-stone-400">
            <Clock className="h-3.5 w-3.5" />
            <span>متوسط انتظار الفحص</span>
          </div>
          <div
            dir="ltr"
            className="mt-1.5 text-right font-mono text-2xl font-black"
          >
            {analytics.avgInspectionWaitMinutes !== null
              ? `${analytics.avgInspectionWaitMinutes} min`
              : "—"}
          </div>
          <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
            من دخول طابور الجودة حتى بدء الفحص
          </div>
        </div>

        <div
          data-testid="kpi-top-cause"
          className={`rounded-2xl border p-4 shadow-xs ${cardCls}`}
        >
          <div className="text-xs font-bold text-stone-500 dark:text-stone-400">
            السبب الأكثر تكراراً
          </div>
          <div className="mt-1.5 line-clamp-1 text-sm font-black text-[#B87A3D]">
            {analytics.topDefectReason
              ? analytics.topDefectReason.labelAr
              : "لا توجد عيوب"}
          </div>
          <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
            {analytics.topDefectReason
              ? `${analytics.topDefectReason.count} عيب (${analytics.topDefectReason.sharePct}% من إجمالي العيوب)`
              : "لم تُسجل عيوب في النطاق المختار"}
          </div>
        </div>
      </section>

      {/* Honest Methodology Caption (Section 33) */}
      <div
        className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[11.5px] ${subCls}`}
      >
        <Info className="h-4 w-4 shrink-0 text-[#B87A3D]" />
        <span>
          تُحسب جميع المؤشرات والمخططات عبر تجميع إحصائي مباشر من سجلات الفحص
          والعيوب وخطط إعادة العمل الفعلية. تُفصل أعداد{" "}
          <strong>العيوب المسجلة ({analytics.totalFilteredDefects})</strong> عن
          أعداد{" "}
          <strong>تقارير الفحص المرفوضة ({analytics.totalFailedInspections})</strong>.
        </span>
      </div>

      {/* 1. PARETO CHART (Section 30 & Scenario 11) */}
      <section
        data-testid="pareto-chart-section"
        className={`rounded-2xl border p-4 shadow-xs sm:p-5 ${cardCls}`}
      >
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-black">
              <BarChart3 className="h-5 w-5 text-[#B87A3D]" />
              <span>مخطط باريتو لأكثر أسباب الرفض تكراراً (Pareto 80/20)</span>
            </h3>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              قاعدة العد: تكرار <strong>العيوب المسجلة</strong> (مرتبة تنازلياً) مع
              خط النسبة التراكمية الواصل إلى 100% وخط مرجعي عند 80%. انقر على أي
              عمود لاستعراض تفاصيله وسجلاته.
            </p>
          </div>
        </div>

        {paretoItems.length === 0 ? (
          <div className={`rounded-xl border p-8 text-center text-xs ${subCls}`}>
            لا توجد عيوب مسجلة ضمن الفلاتر المختارة لبناء مخطط باريتو.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_320px]">
            <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="h-auto w-full min-w-[540px]"
                role="img"
                data-testid="pareto-svg"
                aria-label="مخطط باريتو لأسباب الرفض والنسبة التراكمية"
              >
                {/* Horizontal gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const y = padT + plotH * (1 - frac);
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={svgW - padR}
                        y2={y}
                        stroke={darkMode ? "#332E2A" : "#EAE2D6"}
                        strokeWidth="1"
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill={darkMode ? "#A8A29E" : "#5C534B"}
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {Math.round(paretoMaxCount * frac)}
                      </text>
                      <text
                        x={svgW - padR + 8}
                        y={y + 4}
                        textAnchor="start"
                        fill={darkMode ? "#A8A29E" : "#5C534B"}
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {Math.round(frac * 100)}%
                      </text>
                    </g>
                  );
                })}

                {/* 80% Pareto Reference Guide */}
                <line
                  x1={padL}
                  y1={y80}
                  x2={svgW - padR}
                  y2={y80}
                  stroke="#D97706"
                  strokeWidth="1.4"
                  strokeDasharray="5 4"
                />
                <text
                  x={svgW - padR - 4}
                  y={y80 - 5}
                  textAnchor="end"
                  fill="#D97706"
                  fontSize="10"
                  fontWeight="800"
                >
                  عتبة 80%
                </text>

                {/* Bars */}
                {paretoItems.map((item, idx) => {
                  const cx = padL + idx * barStep + barStep / 2;
                  const h = (item.count / paretoMaxCount) * plotH;
                  const y = padT + plotH - h;
                  const isSelected =
                    activeParetoItem?.reasonCode === item.reasonCode;
                  const shortLabel =
                    item.labelAr.length > 16
                      ? `${item.labelAr.slice(0, 15)}…`
                      : item.labelAr;

                  return (
                    <g
                      key={item.reasonCode}
                      role="button"
                      tabIndex={0}
                      data-testid={`pareto-bar-${item.reasonCode}`}
                      onClick={() => setSelectedParetoReason(item.reasonCode)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedParetoReason(item.reasonCode);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      <rect
                        x={cx - barW / 2}
                        y={y}
                        width={barW}
                        height={Math.max(4, h)}
                        rx="6"
                        fill={isSelected ? "#0E6B4E" : "#B87A3D"}
                        fillOpacity={isSelected ? "1" : "0.85"}
                      />
                      <text
                        x={cx}
                        y={y - 6}
                        textAnchor="middle"
                        fill={darkMode ? "#F5F5F4" : "#171412"}
                        fontSize="11"
                        fontWeight="800"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {item.count}
                      </text>
                      <text
                        x={cx}
                        y={padT + plotH + 18}
                        textAnchor="middle"
                        fill={darkMode ? "#D6D3D1" : "#3E3731"}
                        fontSize="10"
                        fontWeight={isSelected ? "800" : "600"}
                      >
                        {shortLabel}
                      </text>
                      <text
                        x={cx}
                        y={padT + plotH + 34}
                        textAnchor="middle"
                        fill={darkMode ? "#A8A29E" : "#78716C"}
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {item.cumulativePct}%
                      </text>
                    </g>
                  );
                })}

                {/* Cumulative Percentage Polyline */}
                <polyline
                  fill="none"
                  stroke="#E11D48"
                  strokeWidth="2.5"
                  points={paretoItems
                    .map((item, idx) => {
                      const cx = padL + idx * barStep + barStep / 2;
                      const cy =
                        padT + plotH * (1 - item.cumulativePct / 100);
                      return `${cx},${cy}`;
                    })
                    .join(" ")}
                />
                {paretoItems.map((item, idx) => {
                  const cx = padL + idx * barStep + barStep / 2;
                  const cy = padT + plotH * (1 - item.cumulativePct / 100);
                  return (
                    <circle
                      key={`pt-${item.reasonCode}`}
                      cx={cx}
                      cy={cy}
                      r="4.5"
                      fill="#FFFFFF"
                      stroke="#E11D48"
                      strokeWidth="2.5"
                    />
                  );
                })}
              </svg>
            </div>

            {/* Interactive Pareto Drill-Down Panel */}
            {activeParetoItem && (
              <div
                data-testid="pareto-drilldown-card"
                className={`space-y-3 rounded-2xl border p-4 text-xs ${subCls}`}
              >
                <div className="font-black text-sm">
                  {activeParetoItem.labelAr}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-white p-2 dark:bg-stone-950">
                    <div className="text-[10px] text-stone-500">التكرار</div>
                    <div className="font-mono text-base font-black">
                      {activeParetoItem.count}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-2 dark:bg-stone-950">
                    <div className="text-[10px] text-stone-500">الحصة</div>
                    <div className="font-mono text-base font-black text-[#B87A3D]">
                      {activeParetoItem.sharePct}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-2 dark:bg-stone-950">
                    <div className="text-[10px] text-stone-500">تراكمي</div>
                    <div className="font-mono text-base font-black text-rose-600">
                      {activeParetoItem.cumulativePct}%
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-bold text-stone-500">
                    المحطات المرتبطة بهذا السبب:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeParetoItem.linkedStations.map((st) => (
                      <span
                        key={st}
                        className="rounded-lg bg-[#B87A3D]/15 px-2 py-0.5 text-[11px] font-extrabold text-[#99612B] dark:text-[#E5B176]"
                      >
                        {STATION_NAME_AR[st]}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-bold text-stone-500">
                    الأبواب المسجل عليها هذا العيب ({activeParetoItem.doorCodes.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeParetoItem.doorCodes.slice(0, 8).map((dc) => (
                      <button
                        key={dc}
                        type="button"
                        onClick={() => onInspectDoor(dc)}
                        dir="ltr"
                        className="rounded-lg border border-stone-300 bg-white px-2 py-1 font-mono text-[11px] font-bold hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-950"
                      >
                        {dc}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. STATION DISTRIBUTION + 3. WEEKLY QUALITY TREND */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Station Distribution Chart (Section 31 & Scenario 12) */}
        <section
          data-testid="station-distribution-section"
          className={`rounded-2xl border p-4 shadow-xs sm:p-5 ${cardCls}`}
        >
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-black">
                <Factory className="h-5 w-5 text-[#0E6B4E]" />
                <span>توزيع العيوب وإعادة العمل على المحطات الخمس</span>
              </h3>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                بدّل بين المقياسين المستقلين للتمييز بين المحطة المسؤولة عن العيب
                ومحطة بدء إعادة العمل.
              </p>
            </div>
          </div>

          {/* Explicit Dual-Metric Toggle (Scenario 12!) */}
          <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              data-testid="station-metric-attributed"
              onClick={() => setStationMetricMode("attributed_defects")}
              className={`rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                stationMetricMode === "attributed_defects"
                  ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                  : `${subCls} hover:border-[#0E6B4E]`
              }`}
            >
              عدد العيوب المنسوبة للمحطة (المسؤولة)
            </button>
            <button
              type="button"
              data-testid="station-metric-rework-starts"
              onClick={() => setStationMetricMode("rework_starts")}
              className={`rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                stationMetricMode === "rework_starts"
                  ? "border-[#B87A3D] bg-[#B87A3D] text-white"
                  : `${subCls} hover:border-[#B87A3D]`
              }`}
            >
              عدد دورات إعادة العمل البادئة من المحطة
            </button>
          </div>

          <div className="space-y-2.5">
            {analytics.stationStats.map((st) => {
              const val =
                stationMetricMode === "attributed_defects"
                  ? st.attributedDefectsCount
                  : st.reworkStartsCount;
              const widthPct = Math.round((val / maxStationVal) * 100);
              const isSelected = selectedStation === st.stationCode;

              return (
                <button
                  key={st.stationCode}
                  type="button"
                  data-testid={`station-row-${st.stationCode}`}
                  onClick={() =>
                    setSelectedStation((prev) =>
                      prev === st.stationCode ? null : st.stationCode
                    )
                  }
                  className={`block w-full rounded-xl border p-3 text-right transition ${
                    isSelected
                      ? "border-[#0E6B4E] bg-[#0E6B4E]/8"
                      : `${subCls} hover:border-[#B87A3D]`
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span>{st.stationNameAr}</span>
                    <span dir="ltr" className="font-mono text-sm font-black">
                      {val}{" "}
                      <span className="font-sans text-[11px] font-semibold text-stone-500">
                        {stationMetricMode === "attributed_defects"
                          ? "عيب منسوب"
                          : "دورة إعادة عمل"}
                      </span>
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-stone-200/80 dark:bg-stone-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        stationMetricMode === "attributed_defects"
                          ? "bg-[#0E6B4E]"
                          : "bg-[#B87A3D]"
                      }`}
                      style={{ width: `${Math.max(val > 0 ? 6 : 0, widthPct)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {activeStationStat && (
            <div
              data-testid="station-drilldown-card"
              className={`mt-3 space-y-2 rounded-xl border p-3 text-xs ${subCls}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-black">
                <span>تفاصيل محطة {activeStationStat.stationNameAr}</span>
                <span className="text-[11px] text-stone-500">
                  {activeStationStat.attributedDefectsCount} عيب منسوب ·{" "}
                  {activeStationStat.reworkStartsCount} بدء إعادة عمل
                </span>
              </div>
              {activeStationStat.topReasons.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeStationStat.topReasons.map((r) => (
                    <span
                      key={r.reasonCode}
                      className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-bold dark:bg-stone-950"
                    >
                      {r.labelAr} ({r.count})
                    </span>
                  ))}
                </div>
              )}
              {activeStationStat.affectedDoorCodes.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activeStationStat.affectedDoorCodes.slice(0, 6).map((dc) => (
                    <button
                      key={dc}
                      type="button"
                      onClick={() => onInspectDoor(dc)}
                      dir="ltr"
                      className="rounded-md border border-stone-300 bg-white px-2 py-0.5 font-mono text-[10.5px] font-bold dark:border-stone-700 dark:bg-stone-950"
                    >
                      {dc}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Weekly Quality Trend Chart (Section 32 & Scenario 13) */}
        <section
          data-testid="weekly-trend-section"
          className={`rounded-2xl border p-4 shadow-xs sm:p-5 ${cardCls}`}
        >
          <div className="mb-3">
            <h3 className="flex items-center gap-2 text-base font-black">
              <TrendingUp className="h-5 w-5 text-rose-600" />
              <span>الاتجاه الأسبوعي للجودة (الأحد – السبت · توقيت الرياض)</span>
            </h3>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              الأعمدة: عدد تقارير الفحص غير المطابقة · الخط: نسبة الفحوص غير
              المطابقة (المرفوضة ÷ إجمالي المكتملة × 100). الأسابيع الفارغة تظهر
              «لا توجد بيانات كافية».
            </p>
          </div>

          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${wSvgW} ${wSvgH}`}
              className="h-auto w-full min-w-[500px]"
              role="img"
              data-testid="weekly-trend-svg"
              aria-label="مخطط الاتجاه الأسبوعي لتقارير عدم المطابقة"
            >
              {[0, 0.5, 1].map((frac) => {
                const y = wPadT + wPlotH * (1 - frac);
                return (
                  <g key={frac}>
                    <line
                      x1={wPadL}
                      y1={y}
                      x2={wSvgW - wPadR}
                      y2={y}
                      stroke={darkMode ? "#332E2A" : "#EAE2D6"}
                      strokeWidth="1"
                    />
                    <text
                      x={wSvgW - wPadR + 8}
                      y={y + 4}
                      textAnchor="start"
                      fill={darkMode ? "#A8A29E" : "#5C534B"}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {Math.round(frac * 100)}%
                    </text>
                  </g>
                );
              })}

              {weeklyPts.map((wk, idx) => {
                const cx = wPadL + idx * wStep + wStep / 2;
                const barH = (wk.failedCount / maxWeeklyFail) * wPlotH * 0.72;
                const y = wPadT + wPlotH - barH;
                const isSelected = activeWeekPoint?.weekKey === wk.weekKey;

                return (
                  <g
                    key={wk.weekKey}
                    role="button"
                    tabIndex={0}
                    data-testid={`week-point-${wk.weekKey}`}
                    onClick={() => setSelectedWeekKey(wk.weekKey)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedWeekKey(wk.weekKey);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={cx - 16}
                      y={y}
                      width="32"
                      height={Math.max(wk.failedCount > 0 ? 5 : 2, barH)}
                      rx="5"
                      fill={
                        wk.totalCompleted === 0
                          ? darkMode
                            ? "#332E2A"
                            : "#E5DFD5"
                          : isSelected
                            ? "#0E6B4E"
                            : "#D97706"
                      }
                      fillOpacity={wk.totalCompleted === 0 ? "0.6" : "0.85"}
                    />
                    <text
                      x={cx}
                      y={wPadT + wPlotH + 17}
                      textAnchor="middle"
                      fill={darkMode ? "#D6D3D1" : "#44403C"}
                      fontSize="9.5"
                      fontWeight={isSelected ? "800" : "600"}
                    >
                      {wk.weekKey.slice(5)}
                    </text>
                    <text
                      x={cx}
                      y={wPadT + wPlotH + 31}
                      textAnchor="middle"
                      fill={darkMode ? "#A8A29E" : "#78716C"}
                      fontSize="9"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {wk.nonConformanceRatePct !== null
                        ? `${wk.nonConformanceRatePct}%`
                        : "—"}
                    </text>
                  </g>
                );
              })}

              {/* Non-conformance rate polyline across weeks that have data */}
              <polyline
                fill="none"
                stroke="#E11D48"
                strokeWidth="2.4"
                points={weeklyPts
                  .map((wk, idx) => {
                    if (wk.nonConformanceRatePct === null) return null;
                    const cx = wPadL + idx * wStep + wStep / 2;
                    const cy =
                      wPadT + wPlotH * (1 - wk.nonConformanceRatePct / 100);
                    return `${cx},${cy}`;
                  })
                  .filter(Boolean)
                  .join(" ")}
              />
              {weeklyPts.map((wk, idx) => {
                if (wk.nonConformanceRatePct === null) return null;
                const cx = wPadL + idx * wStep + wStep / 2;
                const cy =
                  wPadT + wPlotH * (1 - wk.nonConformanceRatePct / 100);
                return (
                  <circle
                    key={`wkpt-${wk.weekKey}`}
                    cx={cx}
                    cy={cy}
                    r="4.5"
                    fill="#FFFFFF"
                    stroke="#E11D48"
                    strokeWidth="2.4"
                  />
                );
              })}
            </svg>
          </div>

          {activeWeekPoint && (
            <div
              data-testid="week-drilldown-card"
              className={`mt-3 rounded-xl border p-3 text-xs ${subCls}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-black">
                <span>أسبوع: {activeWeekPoint.weekLabelAr}</span>
                <span className="font-mono text-[11px] text-stone-500">
                  {activeWeekPoint.weekKey}
                </span>
              </div>
              {activeWeekPoint.totalCompleted === 0 ? (
                <div className="mt-1.5 font-bold text-stone-500">
                  لا توجد بيانات كافية خلال هذا الأسبوع ضمن الفلاتر المختارة.
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-lg bg-white p-2 dark:bg-stone-950">
                    <div className="text-[10px] text-stone-500">الإجمالي</div>
                    <div className="font-mono font-black">
                      {activeWeekPoint.totalCompleted}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-2 dark:bg-stone-950">
                    <div className="text-[10px] text-stone-500">مطابق</div>
                    <div className="font-mono font-black text-[#0E6B4E]">
                      {activeWeekPoint.passedCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-2 dark:bg-stone-950">
                    <div className="text-[10px] text-stone-500">غير مطابق</div>
                    <div className="font-mono font-black text-rose-600">
                      {activeWeekPoint.failedCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-2 dark:bg-stone-950">
                    <div className="text-[10px] text-stone-500">النسبة</div>
                    <div className="font-mono font-black text-amber-700">
                      {activeWeekPoint.nonConformanceRatePct}%
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
