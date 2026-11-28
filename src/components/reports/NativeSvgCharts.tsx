"use client";

import React, { useMemo, useState } from "react";
import { Info, Table2, X } from "lucide-react";

export interface ChartTooltipData {
  title: string;
  lines: Array<{ label: string; value: string; accent?: string }>;
  footer?: string;
}

export interface ChartTableColumn {
  key: string;
  labelAr: string;
  mono?: boolean;
}

export interface ChartCardFrameProps {
  titleAr: string;
  subtitleAr?: string;
  unitBadgeAr?: string;
  selectedLabelAr?: string | null;
  onClearSelection?: () => void;
  tableColumns: ChartTableColumn[];
  tableRows: Array<Record<string, string | number>>;
  isEmpty?: boolean;
  emptyMessageAr?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export function ChartCardFrame({
  titleAr,
  subtitleAr,
  unitBadgeAr,
  selectedLabelAr,
  onClearSelection,
  tableColumns,
  tableRows,
  isEmpty = false,
  emptyMessageAr = "لا تتوفر بيانات كافية لهذه الفترة.",
  headerRight,
  children,
}: ChartCardFrameProps) {
  const [showTable, setShowTable] = useState(false);

  return (
    <section className="flex flex-col rounded-2xl border border-[#E3D9CB] bg-white p-4 shadow-2xs transition-colors dark:border-stone-800 dark:bg-stone-900">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-sm font-bold text-[#171412] dark:text-stone-100">
              {titleAr}
            </h3>
            {unitBadgeAr && (
              <span className="rounded-full border border-[#E6DDD1] bg-[#FAF8F5] px-2 py-0.5 text-[11px] font-semibold text-[#5C534B] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                الوحدة: {unitBadgeAr}
              </span>
            )}
          </div>
          {subtitleAr && (
            <p className="mt-0.5 text-xs text-[#5C534B] dark:text-stone-400">
              {subtitleAr}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {headerRight}
          {selectedLabelAr && onClearSelection && (
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1 rounded-lg border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-2.5 py-1 text-[11px] font-bold text-[#7B4C1F] hover:bg-[#B87A3D]/20 dark:text-amber-300"
            >
              <span>محدد: {selectedLabelAr}</span>
              <X className="h-3 w-3" />
              <span>إلغاء التحديد</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            aria-expanded={showTable}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              showTable
                ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                : "border-[#E3D9CB] bg-[#FAF8F5] text-[#221E1B] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            <span>{showTable ? "إخفاء الجدول" : "عرض البيانات"}</span>
          </button>
        </div>
      </div>

      {isEmpty ? (
        <div className="flex min-h-[210px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E3D9CB] bg-[#FAF8F5]/70 px-4 py-8 text-center dark:border-stone-700 dark:bg-stone-950/40">
          <Info className="mb-2 h-6 w-6 text-[#99612B]" />
          <p className="text-sm font-semibold text-[#221E1B] dark:text-stone-200">
            {emptyMessageAr}
          </p>
          <p className="mt-1 text-xs text-[#5C534B] dark:text-stone-400">
            جرّب توسيع الفترة الزمنية أو إعادة ضبط الفلاتر المحلية.
          </p>
        </div>
      ) : (
        <div className="relative w-full">{children}</div>
      )}

      {showTable && !isEmpty && (
        <div className="mt-3 overflow-x-auto rounded-xl border border-[#E6DDD1] bg-[#FAF8F5]/60 dark:border-stone-700 dark:bg-stone-950/60">
          <table className="w-full min-w-[340px] text-right text-xs">
            <thead>
              <tr className="border-b border-[#E6DDD1] bg-[#F2EDE6]/80 text-[#5C534B] dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-300">
                {tableColumns.map((col) => (
                  <th key={col.key} className="px-3 py-2 font-bold">
                    {col.labelAr}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6DDD1]/70 dark:divide-stone-800">
              {tableRows.map((row, idx) => (
                <tr
                  key={idx}
                  className="hover:bg-white/70 dark:hover:bg-stone-900/60"
                >
                  {tableColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3 py-2 text-[#171412] dark:text-stone-200 ${
                        col.mono ? "font-mono" : ""
                      }`}
                    >
                      {col.mono ? (
                        <span dir="ltr" className="inline-block">
                          {row[col.key] ?? "—"}
                        </span>
                      ) : (
                        (row[col.key] ?? "—")
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * Single non-accumulating, viewport-safe tooltip panel rendered cleanly inside chart frame
 * (works seamlessly on desktop hover, mobile tap, AND keyboard focus — zero screen overflow!).
 */
function ActiveTooltipBar({
  tooltip,
  onDismiss,
}: {
  tooltip: ChartTooltipData | null;
  onDismiss: () => void;
}) {
  if (!tooltip) {
    return (
      <div className="mt-2 flex min-h-[30px] items-center justify-between rounded-lg bg-[#FAF8F5] px-3 py-1.5 text-[11px] text-[#5C534B] dark:bg-stone-800/70 dark:text-stone-400">
        <span>
          مرّر المؤشر أو انقر/استخدم لوحة المفاتيح على أي عنصر في المخطط لعرض التفاصيل الدقيقة.
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="chart-active-tooltip"
      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B87A3D]/40 bg-[#171412] px-3 py-2 text-xs text-stone-100 shadow-sm dark:border-amber-500/40 dark:bg-stone-950"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-display font-bold text-[#D19A5E]">
          {tooltip.title}
        </span>
        {tooltip.lines.map((ln, idx) => (
          <span key={idx} className="inline-flex items-center gap-1.5">
            <span className="text-stone-400">{ln.label}:</span>
            <span
              dir="ltr"
              className="font-mono font-bold"
              style={{ color: ln.accent ?? "#FAF8F5" }}
            >
              {ln.value}
            </span>
          </span>
        ))}
        {tooltip.footer && (
          <span className="text-[11px] text-stone-300">· {tooltip.footer}</span>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="إغلاق التلميح"
        className="rounded p-0.5 text-stone-400 hover:bg-stone-800 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

// ============================================================================
// 1. NATIVE SVG TREND LINE CHART (Current + Optional Previous Dashed Overlay)
// ============================================================================

export interface SvgTrendPoint {
  key: string;
  labelAr: string;
  current: number;
  previous?: number;
  metaAr?: string;
}

export function SvgTrendLineChart({
  points,
  unitAr,
  showComparison,
  primaryColor = "#0E6B4E",
  secondaryColor = "#94A3B8",
  selectedKey,
  onSelect,
  formatVal = (v) => String(v),
}: {
  points: SvgTrendPoint[];
  unitAr: string;
  showComparison: boolean;
  primaryColor?: string;
  secondaryColor?: string;
  selectedKey?: string | null;
  onSelect?: (point: SvgTrendPoint) => void;
  formatVal?: (v: number) => string;
}) {
  const [tooltip, setTooltip] = useState<ChartTooltipData | null>(null);

  const width = 620;
  const height = 225;
  const padL = 52;
  const padR = 20;
  const padT = 18;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = useMemo(() => {
    const vals = points.flatMap((p) =>
      showComparison && typeof p.previous === "number"
        ? [p.current, p.previous]
        : [p.current]
    );
    const m = Math.max(0, ...vals);
    return m <= 0 ? 10 : m * 1.15;
  }, [points, showComparison]);

  const xAt = (i: number) =>
    points.length <= 1
      ? padL + plotW / 2
      : padL + (i / (points.length - 1)) * plotW;
  const yAt = (v: number) => padT + plotH - (Math.max(0, v) / maxVal) * plotH;

  const curLinePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(p.current).toFixed(1)}`)
    .join(" ");

  const areaPath =
    points.length > 0
      ? `${curLinePath} L ${xAt(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";

  const prevLinePath =
    showComparison && points.some((p) => typeof p.previous === "number")
      ? points
          .map(
            (p, i) =>
              `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(p.previous ?? 0).toFixed(1)}`
          )
          .join(" ")
      : "";

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
    val: maxVal * r,
    y: padT + plotH - plotH * r,
  }));

  const buildTip = (p: SvgTrendPoint): ChartTooltipData => ({
    title: p.labelAr,
    lines: [
      { label: "الفترة الحالية", value: `${formatVal(p.current)} ${unitAr}`, accent: "#34D399" },
      ...(showComparison && typeof p.previous === "number"
        ? [{ label: "الفترة السابقة", value: `${formatVal(p.previous)} ${unitAr}`, accent: "#CBD5E1" }]
        : []),
    ],
    footer: p.metaAr,
  });

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-4 text-[11px] text-[#5C534B] dark:text-stone-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: primaryColor }} />
          الفترة الحالية ({unitAr})
        </span>
        {showComparison && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" />
            الفترة السابقة
          </span>
        )}
      </div>
      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="مخطط خطي للاتجاه الزمني"
        >
          {yTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={padL}
                y1={t.y}
                x2={width - padR}
                y2={t.y}
                stroke="currentColor"
                className="text-stone-200 dark:text-stone-800"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={t.y + 4}
                textAnchor="end"
                className="fill-[#5C534B] font-mono text-[10px] dark:fill-stone-400"
              >
                {formatVal(Math.round(t.val * 10) / 10)}
              </text>
            </g>
          ))}

          {areaPath && (
            <path d={areaPath} fill={primaryColor} fillOpacity="0.1" />
          )}

          {prevLinePath && (
            <path
              d={prevLinePath}
              fill="none"
              stroke={secondaryColor}
              strokeWidth="2"
              strokeDasharray="5 4"
            />
          )}

          {curLinePath && (
            <path
              d={curLinePath}
              fill="none"
              stroke={primaryColor}
              strokeWidth="2.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {points.map((p, i) => {
            const cx = xAt(i);
            const cy = yAt(p.current);
            const isSel = selectedKey === p.key;
            const showLabel =
              points.length <= 8 || i % Math.ceil(points.length / 7) === 0 || i === points.length - 1;
            return (
              <g key={p.key}>
                {showLabel && (
                  <text
                    x={cx}
                    y={height - 12}
                    textAnchor="middle"
                    className="fill-[#5C534B] font-mono text-[10px] dark:fill-stone-400"
                  >
                    {p.labelAr}
                  </text>
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSel ? 7 : 5}
                  fill={isSel ? "#B87A3D" : primaryColor}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  tabIndex={0}
                  role="button"
                  aria-label={`${p.labelAr}: ${formatVal(p.current)} ${unitAr}`}
                  className="cursor-pointer outline-none focus:stroke-[#171412]"
                  onMouseEnter={() => setTooltip(buildTip(p))}
                  onFocus={() => setTooltip(buildTip(p))}
                  onClick={() => {
                    setTooltip(buildTip(p));
                    onSelect?.(p);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setTooltip(buildTip(p));
                      onSelect?.(p);
                    }
                  }}
                />
              </g>
            );
          })}
        </svg>
      </div>
      <ActiveTooltipBar tooltip={tooltip} onDismiss={() => setTooltip(null)} />
    </div>
  );
}

// ============================================================================
// 2. NATIVE SVG VERTICAL BAR CHART (Single or Current vs Previous Paired)
// ============================================================================

export interface SvgBarDatum {
  key: string;
  labelAr: string;
  value: number;
  previousValue?: number;
  colorHex?: string;
  extraLines?: Array<{ label: string; value: string }>;
}

export function SvgVerticalBarChart({
  items,
  unitAr,
  showComparison = false,
  defaultColor = "#0E6B4E",
  selectedKey,
  onSelect,
  formatVal = (v) => String(v),
}: {
  items: SvgBarDatum[];
  unitAr: string;
  showComparison?: boolean;
  defaultColor?: string;
  selectedKey?: string | null;
  onSelect?: (item: SvgBarDatum) => void;
  formatVal?: (v: number) => string;
}) {
  const [tooltip, setTooltip] = useState<ChartTooltipData | null>(null);

  const width = 620;
  const height = 235;
  const padL = 52;
  const padR = 16;
  const padT = 22;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = useMemo(() => {
    const vals = items.flatMap((it) =>
      showComparison && typeof it.previousValue === "number"
        ? [it.value, it.previousValue]
        : [it.value]
    );
    const m = Math.max(0, ...vals);
    return m <= 0 ? 10 : m * 1.18;
  }, [items, showComparison]);

  const groupW = items.length > 0 ? plotW / items.length : plotW;

  const buildTip = (it: SvgBarDatum): ChartTooltipData => ({
    title: it.labelAr,
    lines: [
      { label: "القيمة الحالية", value: `${formatVal(it.value)} ${unitAr}`, accent: "#34D399" },
      ...(showComparison && typeof it.previousValue === "number"
        ? [{ label: "الفترة السابقة", value: `${formatVal(it.previousValue)} ${unitAr}`, accent: "#CBD5E1" }]
        : []),
      ...(it.extraLines ?? []),
    ],
  });

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label="مخطط أعمدة عمودي"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((r, idx) => {
          const y = padT + plotH - plotH * r;
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="currentColor"
                className="text-stone-200 dark:text-stone-800"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#5C534B] font-mono text-[10px] dark:fill-stone-400"
              >
                {formatVal(Math.round(maxVal * r * 10) / 10)}
              </text>
            </g>
          );
        })}

        {items.map((it, idx) => {
          const centerX = padL + idx * groupW + groupW / 2;
          const isSel = selectedKey === it.key;
          const barW = Math.min(showComparison ? 20 : 34, groupW * (showComparison ? 0.34 : 0.56));
          const curH = (Math.max(0, it.value) / maxVal) * plotH;
          const curY = padT + plotH - curH;
          const prevH =
            showComparison && typeof it.previousValue === "number"
              ? (Math.max(0, it.previousValue) / maxVal) * plotH
              : 0;
          const prevY = padT + plotH - prevH;

          return (
            <g key={it.key}>
              {showComparison && typeof it.previousValue === "number" && (
                <rect
                  x={centerX + 2}
                  y={prevY}
                  width={barW}
                  height={Math.max(2, prevH)}
                  rx={4}
                  fill="#CBD5E1"
                  className="dark:fill-stone-600"
                />
              )}
              <rect
                x={showComparison ? centerX - barW - 2 : centerX - barW / 2}
                y={curY}
                width={barW}
                height={Math.max(2, curH)}
                rx={5}
                fill={isSel ? "#B87A3D" : (it.colorHex ?? defaultColor)}
                stroke={isSel ? "#171412" : "none"}
                strokeWidth={isSel ? 2 : 0}
                tabIndex={0}
                role="button"
                aria-label={`${it.labelAr}: ${formatVal(it.value)} ${unitAr}`}
                className="cursor-pointer transition-opacity hover:opacity-85 focus:outline-none"
                onMouseEnter={() => setTooltip(buildTip(it))}
                onFocus={() => setTooltip(buildTip(it))}
                onClick={() => {
                  setTooltip(buildTip(it));
                  onSelect?.(it);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setTooltip(buildTip(it));
                    onSelect?.(it);
                  }
                }}
              />
              <text
                x={showComparison ? centerX - barW / 2 - 2 : centerX}
                y={Math.max(padT - 4, curY - 5)}
                textAnchor="middle"
                className="fill-[#171412] font-mono text-[10px] font-bold dark:fill-stone-200"
              >
                {formatVal(it.value)}
              </text>
              <text
                x={centerX}
                y={height - 16}
                textAnchor="middle"
                className="fill-[#5C534B] text-[10px] font-semibold dark:fill-stone-400"
              >
                {it.labelAr.length > 14 ? `${it.labelAr.slice(0, 13)}…` : it.labelAr}
              </text>
            </g>
          );
        })}
      </svg>
      <ActiveTooltipBar tooltip={tooltip} onDismiss={() => setTooltip(null)} />
    </div>
  );
}

// ============================================================================
// 3. NATIVE SVG GROUPED BAR CHART (e.g., Station Reference vs Actual Active)
// ============================================================================

export interface SvgGroupedBarDatum {
  key: string;
  labelAr: string;
  seriesA: number; // e.g., Expected Reference
  seriesB: number; // e.g., Actual Active
  seriesBColorHex?: string;
  extraLines?: Array<{ label: string; value: string }>;
}

export function SvgGroupedBarChart({
  items,
  seriesALabelAr,
  seriesBLabelAr,
  unitAr,
  seriesAColor = "#94A3B8",
  seriesBDefaultColor = "#0E6B4E",
  selectedKey,
  onSelect,
}: {
  items: SvgGroupedBarDatum[];
  seriesALabelAr: string;
  seriesBLabelAr: string;
  unitAr: string;
  seriesAColor?: string;
  seriesBDefaultColor?: string;
  selectedKey?: string | null;
  onSelect?: (item: SvgGroupedBarDatum) => void;
}) {
  const [tooltip, setTooltip] = useState<ChartTooltipData | null>(null);

  const width = 640;
  const height = 245;
  const padL = 48;
  const padR = 18;
  const padT = 22;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = useMemo(() => {
    const vals = items.flatMap((it) => [it.seriesA, it.seriesB]);
    const m = Math.max(0, ...vals);
    return m <= 0 ? 10 : m * 1.2;
  }, [items]);

  const groupW = items.length > 0 ? plotW / items.length : plotW;

  const buildTip = (it: SvgGroupedBarDatum): ChartTooltipData => ({
    title: it.labelAr,
    lines: [
      { label: seriesALabelAr, value: `${it.seriesA} ${unitAr}`, accent: "#CBD5E1" },
      { label: seriesBLabelAr, value: `${it.seriesB} ${unitAr}`, accent: "#FBBF24" },
      ...(it.extraLines ?? []),
    ],
  });

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] text-[#5C534B] dark:text-stone-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: seriesAColor }} />
          {seriesALabelAr} ({unitAr})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: seriesBDefaultColor }} />
          {seriesBLabelAr} ({unitAr})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" />
          تجاوز المرجع (&gt; 0%)
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label="مخطط أعمدة مجمعة للمقارنة"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((r, i) => {
          const y = padT + plotH - plotH * r;
          return (
            <g key={i}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="currentColor"
                className="text-stone-200 dark:text-stone-800"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#5C534B] font-mono text-[10px] dark:fill-stone-400"
              >
                {Math.round(maxVal * r)}
              </text>
            </g>
          );
        })}

        {items.map((it, idx) => {
          const cx = padL + idx * groupW + groupW / 2;
          const barW = Math.min(26, groupW * 0.34);
          const hA = (Math.max(0, it.seriesA) / maxVal) * plotH;
          const hB = (Math.max(0, it.seriesB) / maxVal) * plotH;
          const yA = padT + plotH - hA;
          const yB = padT + plotH - hB;
          const isSel = selectedKey === it.key;

          return (
            <g
              key={it.key}
              tabIndex={0}
              role="button"
              aria-label={`${it.labelAr} — ${seriesALabelAr}: ${it.seriesA} ${unitAr}، ${seriesBLabelAr}: ${it.seriesB} ${unitAr}`}
              className="cursor-pointer focus:outline-none"
              onMouseEnter={() => setTooltip(buildTip(it))}
              onFocus={() => setTooltip(buildTip(it))}
              onClick={() => {
                setTooltip(buildTip(it));
                onSelect?.(it);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setTooltip(buildTip(it));
                  onSelect?.(it);
                }
              }}
            >
              {isSel && (
                <rect
                  x={cx - barW - 8}
                  y={padT - 6}
                  width={barW * 2 + 16}
                  height={plotH + 12}
                  rx={8}
                  fill="#B87A3D"
                  fillOpacity="0.12"
                  stroke="#B87A3D"
                  strokeDasharray="4 2"
                />
              )}
              <rect
                x={cx - barW - 2}
                y={yA}
                width={barW}
                height={Math.max(2, hA)}
                rx={4}
                fill={seriesAColor}
              />
              <rect
                x={cx + 2}
                y={yB}
                width={barW}
                height={Math.max(2, hB)}
                rx={4}
                fill={it.seriesBColorHex ?? seriesBDefaultColor}
              />
              <text
                x={cx - barW / 2 - 2}
                y={yA - 4}
                textAnchor="middle"
                className="fill-[#5C534B] font-mono text-[9.5px] font-semibold dark:fill-stone-400"
              >
                {it.seriesA}
              </text>
              <text
                x={cx + barW / 2 + 2}
                y={yB - 4}
                textAnchor="middle"
                className="fill-[#171412] font-mono text-[9.5px] font-bold dark:fill-stone-100"
              >
                {it.seriesB}
              </text>
              <text
                x={cx}
                y={height - 16}
                textAnchor="middle"
                className="fill-[#221E1B] text-[10.5px] font-bold dark:fill-stone-200"
              >
                {it.labelAr}
              </text>
            </g>
          );
        })}
      </svg>
      <ActiveTooltipBar tooltip={tooltip} onDismiss={() => setTooltip(null)} />
    </div>
  );
}

// ============================================================================
// 4. NATIVE SVG HORIZONTAL BAR CHART (Distributors, Materials, Models)
// ============================================================================

export interface SvgHorizontalBarDatum {
  key: string;
  labelAr: string;
  value: number;
  subLabelAr?: string;
  colorHex?: string;
  extraLines?: Array<{ label: string; value: string }>;
}

export function SvgHorizontalBarChart({
  items,
  unitAr,
  defaultColor = "#0E6B4E",
  selectedKey,
  onSelect,
  formatVal = (v) => String(v),
}: {
  items: SvgHorizontalBarDatum[];
  unitAr: string;
  defaultColor?: string;
  selectedKey?: string | null;
  onSelect?: (item: SvgHorizontalBarDatum) => void;
  formatVal?: (v: number) => string;
}) {
  const [tooltip, setTooltip] = useState<ChartTooltipData | null>(null);

  const maxVal = useMemo(() => {
    const m = Math.max(0, ...items.map((i) => i.value));
    return m <= 0 ? 1 : m;
  }, [items]);

  const buildTip = (it: SvgHorizontalBarDatum): ChartTooltipData => ({
    title: it.labelAr,
    lines: [
      { label: "القيمة", value: `${formatVal(it.value)} ${unitAr}`, accent: "#34D399" },
      ...(it.extraLines ?? []),
    ],
    footer: it.subLabelAr,
  });

  return (
    <div>
      <div className="space-y-2.5">
        {items.map((it) => {
          const pct = Math.max(2, Math.min(100, (it.value / maxVal) * 100));
          const isSel = selectedKey === it.key;
          return (
            <button
              key={it.key}
              type="button"
              onMouseEnter={() => setTooltip(buildTip(it))}
              onFocus={() => setTooltip(buildTip(it))}
              onClick={() => {
                setTooltip(buildTip(it));
                onSelect?.(it);
              }}
              className={`block w-full rounded-xl border p-2.5 text-right transition ${
                isSel
                  ? "border-[#B87A3D] bg-[#B87A3D]/10"
                  : "border-[#E6DDD1]/80 bg-[#FAF8F5]/60 hover:border-[#B87A3D]/60 dark:border-stone-800 dark:bg-stone-950/60"
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-bold text-[#171412] dark:text-stone-100">
                  {it.labelAr}
                </span>
                <span
                  dir="ltr"
                  className="shrink-0 font-mono text-xs font-bold text-[#0E6B4E] dark:text-emerald-400"
                >
                  {formatVal(it.value)} {unitAr}
                </span>
              </div>
              <svg
                viewBox="0 0 400 12"
                className="h-3 w-full overflow-hidden rounded-full"
                aria-hidden="true"
              >
                <rect
                  x="0"
                  y="0"
                  width="400"
                  height="12"
                  rx="6"
                  className="fill-[#E6DDD1] dark:fill-stone-800"
                />
                <rect
                  x={400 - (pct / 100) * 400}
                  y="0"
                  width={(pct / 100) * 400}
                  height="12"
                  rx="6"
                  fill={isSel ? "#B87A3D" : (it.colorHex ?? defaultColor)}
                />
              </svg>
              {it.subLabelAr && (
                <p className="mt-1 text-[11px] text-[#5C534B] dark:text-stone-400">
                  {it.subLabelAr}
                </p>
              )}
            </button>
          );
        })}
      </div>
      <ActiveTooltipBar tooltip={tooltip} onDismiss={() => setTooltip(null)} />
    </div>
  );
}

// ============================================================================
// 5. NATIVE SVG DONUT CHART (Status Distribution & Finish Popularity)
// ============================================================================

export interface SvgDonutSlice {
  key: string;
  labelAr: string;
  value: number;
  sharePct: number;
  colorHex: string;
  extraLines?: Array<{ label: string; value: string }>;
}

export function SvgDonutChart({
  slices,
  centerValueAr,
  centerLabelAr,
  unitAr,
  selectedKey,
  onSelect,
}: {
  slices: SvgDonutSlice[];
  centerValueAr: string;
  centerLabelAr: string;
  unitAr: string;
  selectedKey?: string | null;
  onSelect?: (slice: SvgDonutSlice) => void;
}) {
  const [tooltip, setTooltip] = useState<ChartTooltipData | null>(null);

  const total = slices.reduce((s, x) => s + x.value, 0);
  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    let acc = 0;
    return slices
      .filter((s) => s.value > 0)
      .map((s) => {
        const frac = total > 0 ? s.value / total : 0;
        const dash = frac * circumference;
        const offset = -acc * circumference;
        acc += frac;
        return { slice: s, dash, offset };
      });
  }, [slices, total, circumference]);

  const buildTip = (s: SvgDonutSlice): ChartTooltipData => ({
    title: s.labelAr,
    lines: [
      { label: "العدد", value: `${s.value} ${unitAr}`, accent: "#34D399" },
      { label: "النسبة", value: `${s.sharePct}%`, accent: "#FBBF24" },
      ...(s.extraLines ?? []),
    ],
  });

  return (
    <div>
      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[180px_1fr]">
        <div className="mx-auto flex items-center justify-center">
          <svg
            viewBox="0 0 180 180"
            className="h-44 w-44 select-none"
            role="img"
            aria-label="مخطط دائري للتوزيع النسبي"
          >
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              strokeWidth="22"
              className="stroke-stone-200 dark:stroke-stone-800"
            />
            <g transform="rotate(-90 90 90)">
              {segments.map(({ slice, dash, offset }) => {
                const isSel = selectedKey === slice.key;
                return (
                  <circle
                    key={slice.key}
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="none"
                    stroke={slice.colorHex}
                    strokeWidth={isSel ? 26 : 22}
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={offset}
                    tabIndex={0}
                    role="button"
                    aria-label={`${slice.labelAr}: ${slice.value} ${unitAr} (${slice.sharePct}%)`}
                    className="cursor-pointer transition-all hover:opacity-85 focus:outline-none"
                    onMouseEnter={() => setTooltip(buildTip(slice))}
                    onFocus={() => setTooltip(buildTip(slice))}
                    onClick={() => {
                      setTooltip(buildTip(slice));
                      onSelect?.(slice);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setTooltip(buildTip(slice));
                        onSelect?.(slice);
                      }
                    }}
                  />
                );
              })}
            </g>
            <text
              x="90"
              y="86"
              textAnchor="middle"
              className="fill-[#171412] font-mono text-xl font-extrabold dark:fill-stone-100"
            >
              {centerValueAr}
            </text>
            <text
              x="90"
              y="106"
              textAnchor="middle"
              className="fill-[#5C534B] text-[11px] font-semibold dark:fill-stone-400"
            >
              {centerLabelAr}
            </text>
          </svg>
        </div>

        <div className="space-y-1.5">
          {slices.map((s) => {
            const isSel = selectedKey === s.key;
            return (
              <button
                key={s.key}
                type="button"
                onMouseEnter={() => setTooltip(buildTip(s))}
                onFocus={() => setTooltip(buildTip(s))}
                onClick={() => {
                  setTooltip(buildTip(s));
                  onSelect?.(s);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                  isSel
                    ? "border-[#B87A3D] bg-[#B87A3D]/10"
                    : "border-transparent bg-[#FAF8F5] hover:border-[#E3D9CB] dark:bg-stone-800/70"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                    style={{ backgroundColor: s.colorHex }}
                  />
                  <span className="truncate font-semibold text-[#171412] dark:text-stone-100">
                    {s.labelAr}
                  </span>
                </span>
                <span dir="ltr" className="shrink-0 font-mono text-[11px] font-bold text-[#5C534B] dark:text-stone-300">
                  {s.value} ({s.sharePct}%)
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <ActiveTooltipBar tooltip={tooltip} onDismiss={() => setTooltip(null)} />
    </div>
  );
}

// ============================================================================
// 6. NATIVE SVG PARETO CHART (Sorted Descending Bars + Cumulative % Line)
// ============================================================================

export interface SvgParetoDatum {
  key: string;
  labelAr: string;
  count: number;
  sharePct: number;
  cumulativePct: number;
  extraNoteAr?: string;
}

export function SvgParetoChart({
  items,
  selectedKey,
  onSelect,
}: {
  items: SvgParetoDatum[];
  selectedKey?: string | null;
  onSelect?: (item: SvgParetoDatum) => void;
}) {
  const [tooltip, setTooltip] = useState<ChartTooltipData | null>(null);

  const width = 640;
  const height = 250;
  const padL = 44;
  const padR = 46;
  const padT = 22;
  const padB = 52;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxCount = useMemo(() => {
    const m = Math.max(0, ...items.map((i) => i.count));
    return m <= 0 ? 5 : Math.ceil(m * 1.2);
  }, [items]);

  const groupW = items.length > 0 ? plotW / items.length : plotW;
  const yCount = (c: number) => padT + plotH - (c / maxCount) * plotH;
  const yPct = (pct: number) => padT + plotH - (Math.min(100, pct) / 100) * plotH;

  const cumPath = items
    .map((it, i) => {
      const cx = padL + i * groupW + groupW / 2;
      return `${i === 0 ? "M" : "L"} ${cx.toFixed(1)} ${yPct(it.cumulativePct).toFixed(1)}`;
    })
    .join(" ");

  const buildTip = (it: SvgParetoDatum): ChartTooltipData => ({
    title: it.labelAr,
    lines: [
      { label: "حالات الرفض", value: `${it.count} حالة`, accent: "#F87171" },
      { label: "النسبة", value: `${it.sharePct}%`, accent: "#FBBF24" },
      { label: "النسبة التراكمية", value: `${it.cumulativePct}%`, accent: "#34D399" },
    ],
    footer: it.extraNoteAr,
  });

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] text-[#5C534B] dark:text-stone-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-xs bg-[#B87A3D]" />
          عدد حالات الرفض (مرتب تنازلياً)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[#0E6B4E]" />
          المنحنى التراكمي (%)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t border-dashed border-rose-500" />
          عتبة 80% (مبدأ باريتو)
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full select-none"
        role="img"
        aria-label="مخطط باريتو لأسباب إعادة العمل"
      >
        {[0, 25, 50, 75, 100].map((pct) => {
          const y = yPct(pct);
          return (
            <g key={pct}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="currentColor"
                className="text-stone-200 dark:text-stone-800"
                strokeDasharray="3 3"
              />
              <text
                x={width - padR + 6}
                y={y + 4}
                textAnchor="start"
                className="fill-[#0E6B4E] font-mono text-[9.5px] font-semibold dark:fill-emerald-400"
              >
                {pct}%
              </text>
            </g>
          );
        })}

        {/* 80% Pareto threshold line */}
        <line
          x1={padL}
          y1={yPct(80)}
          x2={width - padR}
          y2={yPct(80)}
          stroke="#E11D48"
          strokeWidth="1.2"
          strokeDasharray="5 4"
        />

        {/* Bars */}
        {items.map((it, idx) => {
          const cx = padL + idx * groupW + groupW / 2;
          const barW = Math.min(44, groupW * 0.56);
          const y = yCount(it.count);
          const h = padT + plotH - y;
          const isSel = selectedKey === it.key;

          return (
            <g key={it.key}>
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={Math.max(2, h)}
                rx={5}
                fill={isSel ? "#DC2626" : "#B87A3D"}
                stroke={isSel ? "#171412" : "none"}
                strokeWidth={isSel ? 2 : 0}
                tabIndex={0}
                role="button"
                aria-label={`${it.labelAr}: ${it.count} حالة، ${it.sharePct}%، تراكمي ${it.cumulativePct}%`}
                className="cursor-pointer transition-opacity hover:opacity-85 focus:outline-none"
                onMouseEnter={() => setTooltip(buildTip(it))}
                onFocus={() => setTooltip(buildTip(it))}
                onClick={() => {
                  setTooltip(buildTip(it));
                  onSelect?.(it);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setTooltip(buildTip(it));
                    onSelect?.(it);
                  }
                }}
              />
              <text
                x={cx}
                y={y - 5}
                textAnchor="middle"
                className="fill-[#171412] font-mono text-[10px] font-bold dark:fill-stone-100"
              >
                {it.count}
              </text>
              <text
                x={cx}
                y={height - 16}
                textAnchor="middle"
                className="fill-[#221E1B] text-[10px] font-semibold dark:fill-stone-300"
              >
                {it.labelAr.length > 14 ? `${it.labelAr.slice(0, 13)}…` : it.labelAr}
              </text>
            </g>
          );
        })}

        {/* Cumulative line */}
        {cumPath && (
          <path
            d={cumPath}
            fill="none"
            stroke="#0E6B4E"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
        )}
        {items.map((it, idx) => {
          const cx = padL + idx * groupW + groupW / 2;
          const cy = yPct(it.cumulativePct);
          return (
            <circle
              key={`dot-${it.key}`}
              cx={cx}
              cy={cy}
              r="4.5"
              fill="#0E6B4E"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              className="pointer-events-none"
            />
          );
        })}
      </svg>
      <ActiveTooltipBar tooltip={tooltip} onDismiss={() => setTooltip(null)} />
    </div>
  );
}

// ============================================================================
// 7. NATIVE HEATMAP MATRIX (Model × Finish Cross-Tabulation)
// ============================================================================

export interface HeatmapMatrixCell {
  rowKey: string;
  rowLabelAr: string;
  colKey: string;
  colLabelAr: string;
  value: number;
  sharePct: number;
  subInfoAr?: string;
}

export function SvgHeatmapMatrix({
  rows,
  cols,
  cells,
  unitAr,
  selectedCellKey,
  onSelectCell,
}: {
  rows: Array<{ key: string; labelAr: string }>;
  cols: Array<{ key: string; labelAr: string; swatchHex?: string }>;
  cells: HeatmapMatrixCell[];
  unitAr: string;
  selectedCellKey?: string | null;
  onSelectCell?: (cell: HeatmapMatrixCell) => void;
}) {
  const [tooltip, setTooltip] = useState<ChartTooltipData | null>(null);

  const maxVal = useMemo(
    () => Math.max(1, ...cells.map((c) => c.value)),
    [cells]
  );

  const cellMap = useMemo(() => {
    const m = new Map<string, HeatmapMatrixCell>();
    for (const c of cells) {
      m.set(`${c.rowKey}::${c.colKey}`, c);
    }
    return m;
  }, [cells]);

  const buildTip = (c: HeatmapMatrixCell): ChartTooltipData => ({
    title: `${c.rowLabelAr} × ${c.colLabelAr}`,
    lines: [
      { label: "الكمية", value: `${c.value} ${unitAr}`, accent: "#34D399" },
      { label: "الحصة من الإجمالي", value: `${c.sharePct}%`, accent: "#FBBF24" },
    ],
    footer: c.subInfoAr,
  });

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[440px] border-separate border-spacing-1.5 text-center text-xs">
          <thead>
            <tr>
              <th className="p-2 text-right font-bold text-[#5C534B] dark:text-stone-400">
                الموديل \ اللون
              </th>
              {cols.map((col) => (
                <th
                  key={col.key}
                  className="rounded-lg bg-[#FAF8F5] px-2 py-1.5 font-bold text-[#171412] dark:bg-stone-800 dark:text-stone-200"
                >
                  <span className="inline-flex items-center justify-center gap-1.5">
                    {col.swatchHex && (
                      <span
                        className="h-3 w-3 rounded-full border border-black/20"
                        style={{ backgroundColor: col.swatchHex }}
                      />
                    )}
                    <span>{col.labelAr}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th className="rounded-lg bg-[#FAF8F5] px-3 py-2 text-right font-mono font-bold text-[#171412] dark:bg-stone-800 dark:text-stone-200">
                  {row.labelAr}
                </th>
                {cols.map((col) => {
                  const key = `${row.key}::${col.key}`;
                  const cell = cellMap.get(key);
                  const val = cell?.value ?? 0;
                  const intensity = val > 0 ? 0.16 + (val / maxVal) * 0.74 : 0;
                  const isSel = selectedCellKey === key;
                  const highContrast = intensity > 0.55;

                  return (
                    <td key={col.key} className="p-0">
                      <button
                        type="button"
                        disabled={!cell}
                        onMouseEnter={() => cell && setTooltip(buildTip(cell))}
                        onFocus={() => cell && setTooltip(buildTip(cell))}
                        onClick={() => {
                          if (!cell) return;
                          setTooltip(buildTip(cell));
                          onSelectCell?.(cell);
                        }}
                        style={{
                          backgroundColor:
                            val > 0
                              ? `rgba(14, 107, 78, ${intensity.toFixed(2)})`
                              : undefined,
                        }}
                        className={`flex h-12 w-full flex-col items-center justify-center rounded-xl border transition ${
                          isSel
                            ? "border-2 border-[#B87A3D] ring-2 ring-[#B87A3D]/30"
                            : val > 0
                              ? "border-emerald-700/20"
                              : "border-[#E6DDD1] bg-[#FAF8F5]/50 dark:border-stone-800 dark:bg-stone-900"
                        } ${
                          highContrast
                            ? "text-white"
                            : "text-[#171412] dark:text-stone-200"
                        }`}
                      >
                        <span dir="ltr" className="font-mono text-sm font-extrabold">
                          {val}
                        </span>
                        <span
                          dir="ltr"
                          className={`font-mono text-[10px] ${
                            highContrast ? "text-emerald-100" : "text-[#5C534B] dark:text-stone-400"
                          }`}
                        >
                          {cell?.sharePct ?? 0}%
                        </span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ActiveTooltipBar tooltip={tooltip} onDismiss={() => setTooltip(null)} />
    </div>
  );
}
