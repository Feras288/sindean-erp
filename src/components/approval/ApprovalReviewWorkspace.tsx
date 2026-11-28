"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  Boxes,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  ExternalLink,
  History,
  Info,
  Paperclip,
  Ruler,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { MiniDoorThumbnail } from "@/components/configurator/MiniDoorThumbnail";
import {
  SindeanDataTableFrame,
  SindeanKpiCard,
  SindeanStatusBadge,
} from "@/components/ui";
import {
  CPQ_COLORS,
  CPQ_LOCK_OPTIONS,
  CPQ_MODELS,
  formatSarFromHalala,
} from "@/domain/cpq/config";
import { formatRiyadhDateTime, formatRiyadhShortDate } from "@/domain/orders/constants";
import { APPROVAL_STATUS_META } from "@/domain/approval/config";
import type {
  ApprovalOrderDto,
  ApprovalRoleKey,
  BomAvailabilitySummary,
  PaymentEvaluationSummary,
  TechnicalEvaluationSummary,
} from "@/domain/approval/types";

interface Props {
  order: ApprovalOrderDto;
  role: ApprovalRoleKey;
  tech: TechnicalEvaluationSummary;
  bom: BomAvailabilitySummary;
  payment: PaymentEvaluationSummary;
  requireDepositPolicy: boolean;
  customWasteRates: Record<string, number>;
  darkMode: boolean;
  busy: boolean;
  onWasteRateChange: (materialCode: string, pct: number) => void;
  onToggleDepositPolicy: (nextVal: boolean) => Promise<void>;
}

export function ApprovalReviewWorkspace({
  order,
  role,
  tech,
  bom,
  payment,
  requireDepositPolicy,
  customWasteRates,
  darkMode,
  busy,
  onWasteRateChange,
  onToggleDepositPolicy,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [expandedLines, setExpandedLines] = useState<Record<string, boolean>>({});
  const [highlightedLineId, setHighlightedLineId] = useState<string | null>(null);
  const [showWasteEditor, setShowWasteEditor] = useState(false);

  const stMeta = APPROVAL_STATUS_META[order.status];
  const totalDoors = order.lines.reduce((s, l) => s + l.quantity, 0);

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";
  const mutedText = darkMode ? "text-stone-300" : "text-stone-600";

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(order.orderCode);
    } catch {
      // ignore in headless test
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const jumpToLine = (lineId: string) => {
    setExpandedLines((prev) => ({ ...prev, [lineId]: true }));
    setHighlightedLineId(lineId);
    const el = document.getElementById(`approval-line-${lineId}`);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setTimeout(() => setHighlightedLineId(null), 2400);
  };

  return (
    <div className="space-y-4" data-testid="approval-review-workspace">
      {/* 1. Selected Order Summary Header Card */}
      <section className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                data-testid="selected-order-code"
                className="font-mono text-xl font-black"
              >
                {order.orderCode}
              </span>
              <button
                type="button"
                onClick={() => void copyCode()}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                  darkMode ? "border-stone-700 bg-stone-800" : "border-stone-300 bg-stone-50"
                }`}
              >
                {copied ? <Check className="h-3 w-3 text-[#0E6B4E]" /> : <Copy className="h-3 w-3" />}
                <span>{copied ? "نُسخ" : "نسخ"}</span>
              </button>
              <span
                data-testid="selected-order-status"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-extrabold ${stMeta.badgeClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${stMeta.dotClass}`} />
                {stMeta.labelAr}
              </span>
              {order.scenarioTag === "SCENARIO_4_20_DOORS_SHORTAGE" && (
                <span className="rounded-full bg-[#B87A3D]/15 px-2.5 py-0.5 text-[10.5px] font-bold text-[#9A6027] dark:text-[#E5B176]">
                  مثال مرجعي (20 باباً) لشاشة الاعتماد
                </span>
              )}
              {order.approvedSnapshot?.catalogVersion && (
                <span
                  data-testid="frozen-catalog-version-badge"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
                >
                  <span>لقطة كتالوج مجمّدة:</span>
                  <span dir="ltr" className="font-mono font-black">
                    {order.approvedSnapshot.catalogVersion}
                  </span>
                </span>
              )}
            </div>

            <div className={`flex flex-wrap gap-x-4 gap-y-1 text-xs ${mutedText}`}>
              <strong className={darkMode ? "text-stone-100" : "text-[#171412]"}>
                العميل: {order.customer.name}
              </strong>
              <span>المدينة: {order.customer.city}</span>
              {order.distributorName && <span>الموزع: {order.distributorName}</span>}
              {order.salesRepName && <span>المندوب: {order.salesRepName}</span>}
            </div>
            {order.customer.projectName && (
              <div className="text-[11px] text-stone-500">
                المشروع: {order.customer.projectName} · الجوال: {order.customer.mobile}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/order-detail?orderId=${encodeURIComponent(order.orderCode)}&role=${role}`}
              data-testid="open-screen06-detail-link"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E6B4E] bg-[#0E6B4E]/10 px-3 py-1.5 text-xs font-extrabold text-[#0E6B4E] hover:bg-[#0E6B4E] hover:text-white transition"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>فتح التفاصيل الكاملة (06)</span>
            </Link>
          </div>
        </div>

        {/* Compact Meta Strip (2x2 in 3-col 1440px mode, 4-across on 2xl ultrawide — zero overlap!) */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 2xl:grid-cols-4">
          <SindeanKpiCard
            compact
            monoValue={false}
            label="البنود والأبواب"
            value={`${order.lines.length} بنود · ${totalDoors} باباً`}
          />
          <SindeanKpiCard
            compact
            tone="emerald"
            label="الإجمالي (شامل 15%)"
            value={formatSarFromHalala(order.paymentSummary.totalHalala)}
          />
          <SindeanKpiCard
            compact
            monoValue={false}
            label="تاريخ الإرسال"
            value={formatRiyadhShortDate(order.submittedAt)}
          />
          <SindeanKpiCard
            compact
            monoValue={false}
            label="التسليم المتوقع"
            value={formatRiyadhShortDate(order.plannedDeliveryAt)}
          />
        </div>

        {/* Coordinator Review Note (if forwarded) */}
        {order.reviewRecord?.coordinatorNoteForManagerAr && (
          <div className="mt-3 rounded-2xl border border-indigo-300 bg-indigo-50/80 p-3 text-xs text-indigo-950">
            <strong>ملاحظة منسق الطلبات ({order.reviewRecord.reviewerName}): </strong>
            <span>{order.reviewRecord.coordinatorNoteForManagerAr}</span>
          </div>
        )}

        {/* Correction Request Record (if status === CORRECTION_REQUIRED) */}
        {order.status === "CORRECTION_REQUIRED" && order.reviewRecord?.correctionReasonAr && (
          <div
            data-testid="correction-record-banner"
            className="mt-3 rounded-2xl border border-orange-400 bg-orange-50 p-3 text-xs text-orange-950"
          >
            <div className="font-black">
              تم إصدار طلب تصحيح — {order.reviewRecord.correctionIssueTypeAr} (البنود:{" "}
              {order.reviewRecord.correctionAffectedLines.join("، ")})
            </div>
            <p className="mt-1">{order.reviewRecord.correctionReasonAr}</p>
          </div>
        )}

        {/* Rejection Record (if status === REJECTED) */}
        {order.status === "REJECTED" && order.approvalRecord?.rejectionReasonAr && (
          <div
            data-testid="rejection-record-banner"
            className="mt-3 rounded-2xl border border-rose-400 bg-rose-50 p-3 text-xs text-rose-950"
          >
            <div className="font-black">
              قرار رفض إداري بواسطة {order.approvalRecord.approverName}:
            </div>
            <p className="mt-1">{order.approvalRecord.rejectionReasonAr}</p>
          </div>
        )}

        {/* Attachments pills */}
        {order.attachments.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <Paperclip className="h-3.5 w-3.5 text-[#B87A3D]" />
            <span className="font-bold text-stone-500">المرفقات ({order.attachments.length}):</span>
            {order.attachments.map((att) => (
              <span
                key={att.id}
                className="rounded-lg border border-stone-300 bg-stone-50 px-2 py-0.5 font-mono text-[10.5px] text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                {att.fileName} ({att.kindAr})
              </span>
            ))}
          </div>
        )}
      </section>

      {/* 2. Central Technical Validation Engine + Unusual Dimensions Diagnostics */}
      <section
        data-testid="technical-validation-section"
        className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black">
            <ShieldCheck className="h-4 w-4 text-[#0E6B4E]" />
            <span>نتائج التحقق الفني المركزي (قواعد التكوين — الشاشة 03)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-900">
              صالحة: {tech.validLinesCount}
            </span>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-950">
              تحذيرات: {tech.totalWarnings}
            </span>
            <span
              data-testid="tech-blocking-count"
              className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-900"
            >
              أخطاء مانعة: {tech.totalBlockingErrors}
            </span>
          </div>
        </div>

        {tech.allFindings.length === 0 ? (
          <div className="mt-3 flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-950">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0E6B4E]" />
            <span>
              جميع بنود الأبواب مطابقة لقواعد التكوين المحاكاة (الأبعاد 600–1200 × 1900–2600 مم،
              توافق الألوان والموديلات، والكميات) دون أخطاء أو تحذيرات.
            </span>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {tech.allFindings.map(({ lineId, message }) => {
              const isBlocking = message.severity === "blocking";
              return (
                <div
                  key={message.id}
                  data-testid={`finding-${lineId}-${message.code}`}
                  className={`flex flex-col gap-2 rounded-2xl border p-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
                    isBlocking
                      ? "border-rose-400 bg-rose-50 text-rose-950"
                      : "border-amber-300 bg-amber-50 text-amber-950"
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 font-black">
                      {isBlocking ? (
                        <AlertOctagon className="h-4 w-4 text-rose-600" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-700" />
                      )}
                      <span className="rounded bg-black/10 px-1.5 py-0.5 font-mono text-[10.5px]">
                        {lineId}
                      </span>
                      <span>{isBlocking ? "[مانع]" : "[تحذير]"} {message.titleAr}</span>
                    </div>
                    <p className="text-[11px]">{message.reasonAr}</p>
                    <p className="text-[11px] font-semibold opacity-90">
                      التوصية: {message.suggestionAr}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => jumpToLine(lineId)}
                    className="shrink-0 self-start rounded-xl border border-current px-3 py-1 text-[11px] font-extrabold hover:bg-black/5 sm:self-center"
                  >
                    الانتقال للبند {lineId}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Unusual Dimensions Smart Diagnostics */}
        {tech.unusualDimensions.length > 0 && (
          <div
            data-testid="unusual-dimensions-box"
            className={`mt-3 rounded-2xl border p-3.5 text-xs ${softBox}`}
          >
            <div className="flex items-center gap-1.5 font-black text-amber-800 dark:text-amber-300">
              <Ruler className="h-4 w-4" />
              <span>تمييز المقاسات غير المعتادة (فحص إرشادي غير مانع)</span>
            </div>
            <div className="mt-2 space-y-2">
              {tech.unusualDimensions.map((u, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 rounded-xl border border-amber-300/60 bg-amber-50/60 p-2.5 text-amber-950 sm:grid-cols-3"
                >
                  <div>
                    <span className="font-mono font-bold">{u.lineId}</span> · {u.dimensionAr}:{" "}
                    <strong>{u.enteredValueAr}</strong>
                  </div>
                  <div>
                    <span className="text-amber-800">النطاق المرجعي: </span>
                    <strong>{u.referenceRangeAr}</strong>
                  </div>
                  <div>{u.reasonAr}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Visual Door Lines Review */}
      <section className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}>
        <h3 className="mb-3 text-sm font-black">
          مراجعة بنود الأبواب بصرياً ({order.lines.length} بنود · {totalDoors} باباً)
        </h3>

        <div className="space-y-3">
          {order.lines.map((line) => {
            const lineMsgs = tech.messagesByLine[line.lineId] ?? [];
            const hasBlock = lineMsgs.some((m) => m.severity === "blocking");
            const hasWarn = lineMsgs.some((m) => m.severity === "warning");
            const isExpanded = Boolean(expandedLines[line.lineId]);
            const modelMeta = CPQ_MODELS[line.configuration.model];
            const colorMeta = CPQ_COLORS[line.configuration.color];
            const lockMeta = CPQ_LOCK_OPTIONS[line.configuration.lockType];
            const archPerDoor =
              line.configuration.architraveOption === "both_sides"
                ? 5
                : line.configuration.architraveOption === "one_side"
                  ? 3
                  : 0;

            return (
              <div
                key={line.lineId}
                id={`approval-line-${line.lineId}`}
                data-testid={`approval-line-card-${line.lineId}`}
                className={`rounded-2xl border p-3.5 transition ${
                  highlightedLineId === line.lineId
                    ? "border-[#B87A3D] ring-2 ring-[#B87A3D]/40"
                    : hasBlock
                      ? "border-rose-400"
                      : softBox
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="shrink-0">
                    <MiniDoorThumbnail config={line.configuration} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[#171412] px-2 py-0.5 font-mono text-[11px] font-black text-white">
                          {line.lineId}
                        </span>
                        <span className="font-black">
                          {modelMeta?.nameAr ?? line.configuration.model} ({line.configuration.model})
                        </span>
                        <span className="rounded-full bg-[#B87A3D]/15 px-2 py-0.5 text-[11px] font-extrabold text-[#9A6027] dark:text-[#E5B176]">
                          الكمية: {line.quantity} باب
                        </span>
                        {hasBlock ? (
                          <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                            خطأ فني مانع
                          </span>
                        ) : hasWarn ? (
                          <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-950">
                            تحذير فني
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-extrabold text-emerald-900">
                            صالح فنياً
                          </span>
                        )}
                      </div>

                      <div className="text-left">
                        <div dir="ltr" className="font-mono font-black text-[#0E6B4E]">
                          {formatSarFromHalala(line.lineTotalHalala)}
                        </div>
                        <div className="text-[10.5px] text-stone-500">
                          للباب: {formatSarFromHalala(line.unitTotalHalala)}
                        </div>
                      </div>
                    </div>

                    <div className={`grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4 ${mutedText}`}>
                      <div>
                        الفتحة:{" "}
                        <strong dir="ltr" className="font-mono">
                          {line.configuration.openingWidthMm}×{line.configuration.openingHeightMm} مم
                        </strong>
                      </div>
                      <div>
                        الجدار:{" "}
                        <strong dir="ltr" className="font-mono">
                          {line.configuration.wallThicknessMm} مم
                        </strong>
                      </div>
                      <div>
                        اللون: <strong>{colorMeta?.nameAr ?? line.configuration.color}</strong>
                      </div>
                      <div>
                        القفل: <strong>{lockMeta?.shortAr ?? line.configuration.lockType}</strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-stone-500">
                        {line.locationNote || "بدون موقع محدد"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLines((prev) => ({
                            ...prev,
                            [line.lineId]: !prev[line.lineId],
                          }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0E6B4E] hover:underline"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" />
                            <span>إخفاء تفاصيل BOM والمواصفات</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" />
                            <span>عرض كامل المواصفات وأثر المواد</span>
                          </>
                        )}
                      </button>
                    </div>

                    {isExpanded && (
                      <div
                        className={`mt-2 space-y-2 rounded-xl border p-3 text-[11px] ${
                          darkMode ? "border-stone-700 bg-stone-950/60" : "border-stone-200 bg-white"
                        }`}
                      >
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          <div>
                            اتجاه الفتح:{" "}
                            <strong>
                              {line.configuration.hingeSide === "right" ? "يمين" : "يسار"} ·{" "}
                              {line.configuration.swingDirection === "push" ? "دفع" : "سحب"}
                            </strong>
                          </div>
                          <div>
                            الحلق:{" "}
                            <strong>
                              {line.configuration.frameOption === "with_frame"
                                ? "مع حلق WPC"
                                : "بدون حلق"}
                            </strong>
                          </div>
                          <div>
                            البراويز:{" "}
                            <strong>
                              {line.configuration.architraveOption === "both_sides"
                                ? "جهتان (5 قطع/باب)"
                                : line.configuration.architraveOption === "one_side"
                                  ? "جهة واحدة (3 قطع/باب)"
                                  : "بدون برواز"}
                            </strong>
                          </div>
                        </div>
                        <div className="border-t border-stone-200 pt-2 dark:border-stone-800">
                          <strong>أثر البند على قائمة المواد الأساسية:</strong> أقفال:{" "}
                          {line.quantity} · مفصلات: {line.quantity * 4} · براويز:{" "}
                          {line.quantity * archPerDoor} قطعة · ربر عزل: {line.quantity * 6} متر.
                        </div>
                        {line.notes && (
                          <div className="text-stone-500">ملاحظة البند: {line.notes}</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Dynamic BOM & Material Availability Check */}
      <section
        data-testid="bom-availability-section"
        className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black">
            <Boxes className="h-4 w-4 text-[#B87A3D]" />
            <span>فحص احتياجات المواد وتوفر المخزون (BOM ديناميكي)</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="bom-overall-status"
              className={`rounded-full px-3 py-1 text-[11px] font-extrabold ${
                bom.overallStatus === "AVAILABLE"
                  ? "bg-emerald-100 text-emerald-950"
                  : bom.overallStatus === "CRITICAL_SHORTAGE"
                    ? "bg-rose-100 text-rose-950"
                    : "bg-amber-100 text-amber-950"
              }`}
            >
              {bom.overallLabelAr} ({bom.fullyAvailableCount}/{bom.totalMaterials} متوفرة)
            </span>

            <button
              type="button"
              data-testid="toggle-waste-editor-btn"
              onClick={() => setShowWasteEditor((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                darkMode ? "border-stone-700 bg-stone-900" : "border-[#D8CEC0] bg-[#FAF8F5]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>نسب الهالك</span>
            </button>
          </div>
        </div>

        {/* Editable Waste Rate Simulation Controls */}
        {showWasteEditor && (
          <div className={`mt-3 grid gap-2 rounded-2xl border p-3 text-xs sm:grid-cols-2 ${softBox}`}>
            {bom.requirements.map((req) => (
              <div key={req.materialCode} className="flex items-center justify-between gap-2">
                <span className="font-bold">{req.nameAr}</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min="0"
                    max="30"
                    step="1"
                    dir="ltr"
                    value={Math.round(
                      ((customWasteRates[req.materialCode] ?? req.wasteRate) * 100)
                    )}
                    onChange={(e) =>
                      onWasteRateChange(req.materialCode, Math.max(0, Number(e.target.value)) / 100)
                    }
                    className={`w-16 rounded-lg border px-2 py-1 text-center font-mono text-xs font-bold ${
                      darkMode ? "border-stone-700 bg-stone-900" : "border-stone-300 bg-white"
                    }`}
                  />
                  <span>%</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Desktop Table inside Unified Scroll-Aware Data Table Frame */}
        <SindeanDataTableFrame className="mt-3 hidden md:block">
          <table className="w-full min-w-[740px] border-collapse text-right text-xs">
            <thead>
              <tr className="border-b border-[#EAE2D6] bg-[#FAF8F5] text-[11px] text-[#5C534B] dark:border-stone-800 dark:bg-stone-950/60 dark:text-stone-400">
                <th className="whitespace-nowrap px-3 py-2.5 font-bold">المادة</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-bold">الأساسي</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-bold">الهالك</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-bold">الإجمالي</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-bold">الرصيد الفعلي</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-bold">محجوز لغيره</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-bold">المتاح للتخصيص</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 font-bold">النقص</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-bold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DD] dark:divide-stone-800">
              {bom.requirements.map((req) => (
                <tr
                  key={req.materialCode}
                  data-testid={`bom-row-${req.materialCode}`}
                  className={
                    req.status === "SHORTAGE"
                      ? darkMode
                        ? "bg-rose-950/35"
                        : "bg-rose-50/75"
                      : ""
                  }
                >
                  <td className="px-3 py-2.5">
                    <div className="font-extrabold">{req.nameAr}</div>
                    <div dir="ltr" className="font-mono text-[10px] text-stone-500">
                      {req.materialCode} · {req.unitAr}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 font-mono font-bold tabular-nums">
                    {req.baseQuantity}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums">
                    {req.wasteQuantity} ({Math.round(req.wasteRate * 100)}%)
                  </td>
                  <td
                    data-testid={`bom-total-${req.materialCode}`}
                    className="whitespace-nowrap px-2.5 py-2.5 font-mono font-black tabular-nums"
                  >
                    {req.totalRequired} {req.unitAr}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums">
                    {req.physicalStock}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 font-mono tabular-nums text-stone-500">
                    {req.reservedOtherOrders}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 font-mono font-bold tabular-nums text-[#0E6B4E] dark:text-emerald-400">
                    {req.availableForAllocation}
                  </td>
                  <td
                    data-testid={`bom-shortage-${req.materialCode}`}
                    className={`whitespace-nowrap px-2.5 py-2.5 font-mono font-black tabular-nums ${
                      req.shortageQuantity > 0
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-stone-400"
                    }`}
                  >
                    {req.shortageQuantity > 0 ? `${req.shortageQuantity} ${req.unitAr}` : "0"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <SindeanStatusBadge
                      size="xs"
                      tone={req.status === "SHORTAGE" ? "danger" : "emerald"}
                    >
                      {req.status === "SHORTAGE" ? "نقص" : "متوفر"}
                    </SindeanStatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SindeanDataTableFrame>

        {/* Mobile Cards (< md) */}
        <div className="mt-3 space-y-2 md:hidden">
          {bom.requirements.map((req) => (
            <div
              key={req.materialCode}
              className={`rounded-2xl border p-3 text-xs ${
                req.status === "SHORTAGE"
                  ? "border-rose-400 bg-rose-50/70 text-rose-950"
                  : softBox
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-black">{req.nameAr}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    req.status === "SHORTAGE"
                      ? "bg-rose-600 text-white"
                      : "bg-emerald-100 text-emerald-900"
                  }`}
                >
                  {req.status === "SHORTAGE" ? `نقص ${req.shortageQuantity}` : "متوفر"}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-[11px]">
                <div>الإجمالي: <strong>{req.totalRequired}</strong></div>
                <div>المتاح: <strong>{req.availableForAllocation}</strong></div>
                <div>الهالك: <strong>{req.wasteQuantity}</strong></div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-stone-200/80 bg-stone-50/70 p-2.5 text-[11px] text-stone-600 dark:border-stone-800 dark:bg-stone-900/60 dark:text-stone-300">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B87A3D]" />
          <span>
            أرقام قائمة المواد تقديرية للمحاكاة ولا تمثل BOM تصنيعياً نهائياً. فحص التوفر لا يغير
            الرصيد، وتخصيص المواد عند الاعتماد يحجز من المتاح فقط دون خصم الرصيد الفعلي.
          </span>
        </div>
      </section>

      {/* 5. Financial & Advance Payment Verification */}
      <section
        data-testid="payment-verification-section"
        className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black">
            <CreditCard className="h-4 w-4 text-[#0E6B4E]" />
            <span>التحقق من الدفعة المقدمة والوضع المالي</span>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-stone-300 px-2.5 py-1 text-[11px] font-bold dark:border-stone-700">
            <input
              type="checkbox"
              disabled={busy}
              checked={requireDepositPolicy}
              data-testid="deposit-policy-toggle"
              onChange={(e) => void onToggleDepositPolicy(e.target.checked)}
            />
            <span>سياسة: اشتراط تأكيد الدفعة المقدمة قبل إطلاق الإنتاج</span>
          </label>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">إجمالي الطلب</div>
            <div dir="ltr" className="mt-1 font-mono font-black">
              {formatSarFromHalala(payment.totalHalala)}
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">الدفعات المؤكدة فقط</div>
            <div dir="ltr" className="mt-1 font-mono font-black text-[#0E6B4E]">
              {formatSarFromHalala(payment.confirmedPaidHalala)}
            </div>
          </div>
          <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-3 text-amber-950">
            <div className="text-[10.5px] font-bold">معلقة (غير مخصومة)</div>
            <div dir="ltr" className="mt-1 font-mono font-black text-amber-800">
              {formatSarFromHalala(payment.pendingPaymentsHalala)}
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">الرصيد غير المسدد المؤكد</div>
            <div
              dir="ltr"
              data-testid="approval-unpaid-balance"
              className="mt-1 font-mono font-black text-rose-700 dark:text-rose-400"
            >
              {formatSarFromHalala(payment.unpaidBalanceHalala)}
            </div>
          </div>
        </div>

        {payment.hasUnconfirmedCashWithRep && (
          <div
            data-testid="cash-with-rep-warning"
            className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <strong>تنبيه مالي مهم:</strong> توجد دفعة نقدية مسجلة مع المندوب بانتظار تأكيد
              الاستلام — لا تُحتسب تحصيلاً فعلياً ولا تُخصم من الرصيد غير المسدد.
            </div>
          </div>
        )}

        {payment.productionPaymentHoldNoteAr && (
          <div
            data-testid="production-deposit-hold-notice"
            className="mt-2.5 rounded-2xl border border-sky-300 bg-sky-50 p-3 text-xs font-bold text-sky-950"
          >
            {payment.productionPaymentHoldNoteAr}
          </div>
        )}
      </section>

      {/* 6. Chronological Review & Decision Audit Log */}
      <section className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}>
        <div className="mb-3 flex items-center gap-2 text-sm font-black">
          <History className="h-4 w-4 text-[#B87A3D]" />
          <span>سجل المراجعة والقرارات ({order.auditEvents.length})</span>
        </div>

        <div className="space-y-2 text-xs">
          {order.auditEvents.map((ev) => (
            <div key={ev.eventId} className={`rounded-2xl border p-3 ${softBox}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-black">{ev.titleAr}</span>
                <span className="text-[10.5px] text-stone-500">
                  {formatRiyadhDateTime(ev.occurredAt)}
                </span>
              </div>
              <p className={`mt-1 text-[11px] ${mutedText}`}>{ev.descriptionAr}</p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-stone-500">
                <span>
                  بواسطة: <strong>{ev.actorName}</strong> ({ev.actorRoleAr})
                </span>
                {ev.reasonOrNoteAr && (
                  <span className="font-semibold text-amber-800 dark:text-amber-300">
                    ملاحظة/سبب: {ev.reasonOrNoteAr}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
