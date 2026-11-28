"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileWarning,
  Filter,
  History,
  Info,
  RefreshCw,
  Search,
  Send,
  X,
} from "lucide-react";
import {
  ATTEMPT_STATUS_META,
  COMMS_EVENT_REGISTRY,
  HISTORICAL_SENT_EXAMPLE_DISCLAIMER_AR,
  RECIPIENT_TYPE_META,
} from "@/domain/notifications/config";
import {
  SindeanDataTableFrame,
  SindeanKpiCard,
  SindeanStatusBadge,
} from "@/components/ui";
import { getRiyadhDateBucket } from "@/domain/notifications/engine";
import type {
  CommsEventType,
  CommsMessageAttemptDto,
  CommsWhatsappTemplateDto,
  MessageAttemptModeKey,
  MessageAttemptStatusKey,
  MessageChannelKey,
} from "@/domain/notifications/types";

interface DeliveryLogTabProps {
  attempts: CommsMessageAttemptDto[];
  templates: CommsWhatsappTemplateDto[];
  referenceNowIso: string;
  darkMode: boolean;
  canRetry: boolean;
  globalSearch: string;
  onOpenRetryModal: (attempt: CommsMessageAttemptDto) => void;
  onCopyText: (text: string, labelAr: string) => void;
  onExportFilteredAttempts?: (attemptIds: string[]) => void;
}

function formatRiyadhDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-SA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function DeliveryLogTab({
  attempts,
  templates,
  referenceNowIso,
  darkMode,
  canRetry,
  globalSearch,
  onOpenRetryModal,
  onCopyText,
  onExportFilteredAttempts,
}: DeliveryLogTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [eventFilter, setEventFilter] = useState<CommsEventType | "ALL">("ALL");
  const [templateFilter, setTemplateFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<
    MessageAttemptStatusKey | "ALL"
  >("ALL");
  const [channelFilter, setChannelFilter] = useState<MessageChannelKey | "ALL">(
    "ALL"
  );
  const [modeFilter, setModeFilter] = useState<MessageAttemptModeKey | "ALL">(
    "ALL"
  );
  const [periodFilter, setPeriodFilter] = useState<
    "ALL" | "today" | "yesterday" | "older"
  >("ALL");
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(
    null
  );

  const effectiveSearch = (searchQuery || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return attempts.filter((a) => {
      if (eventFilter !== "ALL" && a.eventType !== eventFilter) return false;
      if (templateFilter !== "ALL" && a.templateCode !== templateFilter) {
        return false;
      }
      if (statusFilter !== "ALL" && a.status !== statusFilter) return false;
      if (channelFilter !== "ALL" && a.channel !== channelFilter) return false;
      if (modeFilter !== "ALL" && a.mode !== modeFilter) return false;
      if (periodFilter !== "ALL") {
        const b = getRiyadhDateBucket(a.attemptedAt, referenceNowIso);
        if (b !== periodFilter) return false;
      }
      if (effectiveSearch) {
        const hay = [
          a.attemptId,
          a.orderCode,
          a.recipientNameAr,
          a.recipientRef,
          a.templateCode,
          a.templateVersionId,
          a.failureReasonAr ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });
  }, [
    attempts,
    eventFilter,
    templateFilter,
    statusFilter,
    channelFilter,
    modeFilter,
    periodFilter,
    effectiveSearch,
    referenceNowIso,
  ]);

  const selectedAttempt = useMemo(
    () => attempts.find((a) => a.attemptId === selectedAttemptId) ?? null,
    [attempts, selectedAttemptId]
  );

  const relatedAttemptsForEvent = useMemo(() => {
    if (!selectedAttempt) return [];
    return attempts.filter(
      (a) =>
        a.eventId === selectedAttempt.eventId &&
        a.attemptId !== selectedAttempt.attemptId
    );
  }, [attempts, selectedAttempt]);

  const currentTemplateForSelected = useMemo(() => {
    if (!selectedAttempt) return null;
    return (
      templates.find((t) => t.templateId === selectedAttempt.templateId) ?? null
    );
  }, [templates, selectedAttempt]);

  const uniqueTemplateCodes = useMemo(() => {
    const set = new Set<string>(attempts.map((a) => a.templateCode));
    return Array.from(set);
  }, [attempts]);

  const uniqueEvents = useMemo(() => {
    const set = new Set<CommsEventType>(attempts.map((a) => a.eventType));
    return Array.from(set);
  }, [attempts]);

  const hasFilters =
    searchQuery.trim().length > 0 ||
    eventFilter !== "ALL" ||
    templateFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    channelFilter !== "ALL" ||
    modeFilter !== "ALL" ||
    periodFilter !== "ALL";

  const mockCount = attempts.filter((a) => a.status === "MOCK_SENT").length;
  const failCount = attempts.filter((a) => a.status === "FAILED").length;
  const exCount = attempts.filter((a) => a.status === "SENT_EXAMPLE").length;

  const cardSurface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const mutedText = darkMode ? "text-[#B5AAA0]" : "text-[#5C534B]";
  const inputStyle = darkMode
    ? "bg-[#14110F] border-[#38312B] text-[#FAF8F5] placeholder:text-[#847A70]"
    : "bg-[#FAF8F5] border-[#DDD2C2] text-[#171412] placeholder:text-[#8A7F73]";

  return (
    <div className="space-y-4">
      {/* KPI Cards (Unified SindeanKpiCard) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SindeanKpiCard
          compact
          label="إجمالي المحاولات"
          tone="emerald"
          icon={<Send className="h-4 w-4 text-[#0E6B4E]" />}
          value={attempts.length}
          sublabel="سجل تاريخي محفوظ بنص الرسالة وقتها"
        />

        <SindeanKpiCard
          compact
          label="وهمي (محاكاة ناجحة)"
          tone="info"
          icon={<CheckCircle2 className="h-4 w-4 text-sky-600" />}
          value={mockCount}
          sublabel="لا تُنتج حالة «أُرسل فعلياً» أبداً"
        />

        <SindeanKpiCard
          compact
          label="محاولات فاشلة"
          tone="danger"
          icon={<AlertCircle className="h-4 w-4 text-rose-600" />}
          value={failCount}
          sublabel="مع سبب موثق وإعادة محاولة صريحة"
        />

        <SindeanKpiCard
          compact
          label="أمثلة تاريخية توضيحية"
          tone="bronze"
          icon={<Info className="h-4 w-4 text-[#B87A3D]" />}
          value={exCount}
          sublabel="موسومة بوضوح كبيانات عرض فقط"
        />
      </div>

      {/* Filters Toolbar */}
      <div className={`rounded-2xl border p-4 shadow-xs ${cardSurface}`}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#8A7F73]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث برقم الطلب، معرف المحاولة، أو المستلم..."
              aria-label="بحث في سجل الإرسال"
              className={`w-full rounded-xl border py-2 pr-9 pl-3 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
            />
          </div>

          <select
            value={eventFilter}
            onChange={(e) =>
              setEventFilter(e.target.value as CommsEventType | "ALL")
            }
            aria-label="تصفية حسب الحدث"
            className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
          >
            <option value="ALL">كل الأحداث</option>
            {uniqueEvents.map((ev) => (
              <option key={ev} value={ev}>
                {COMMS_EVENT_REGISTRY[ev]?.shortLabelAr ?? ev}
              </option>
            ))}
          </select>

          <select
            value={templateFilter}
            onChange={(e) => setTemplateFilter(e.target.value)}
            aria-label="تصفية حسب القالب"
            className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
          >
            <option value="ALL">كل القوالب</option>
            {uniqueTemplateCodes.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as MessageAttemptStatusKey | "ALL")
            }
            aria-label="تصفية حسب حالة المحاولة"
            className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
          >
            <option value="ALL">كل الحالات</option>
            <option value="MOCK_SENT">وهمي (محاكاة)</option>
            <option value="FAILED">فشل</option>
            <option value="SENT_EXAMPLE">أُرسل (مثال تاريخي توضيحي)</option>
          </select>

          <select
            value={channelFilter}
            onChange={(e) =>
              setChannelFilter(e.target.value as MessageChannelKey | "ALL")
            }
            aria-label="تصفية حسب القناة"
            className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
          >
            <option value="ALL">كل القنوات</option>
            <option value="WHATSAPP_SIMULATION">واتساب — محاكاة محلية</option>
            <option value="WHATSAPP_HISTORICAL_EXAMPLE">
              واتساب — مثال تاريخي توضيحي
            </option>
          </select>

          <select
            value={modeFilter}
            onChange={(e) =>
              setModeFilter(e.target.value as MessageAttemptModeKey | "ALL")
            }
            aria-label="تصفية حسب المصدر"
            className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
          >
            <option value="ALL">التجريبي والأمثلة التاريخية</option>
            <option value="SIMULATION">محاكاة الصفحة فقط</option>
            <option value="HISTORICAL_EXAMPLE">أمثلة تاريخية توضيحية فقط</option>
          </select>

          <select
            value={periodFilter}
            onChange={(e) =>
              setPeriodFilter(
                e.target.value as "ALL" | "today" | "yesterday" | "older"
              )
            }
            aria-label="تصفية حسب الفترة"
            className={`rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
          >
            <option value="ALL">كل الفترات</option>
            <option value="today">اليوم</option>
            <option value="yesterday">أمس</option>
            <option value="older">أقدم</option>
          </select>

          <div className="flex items-center gap-2">
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setEventFilter("ALL");
                  setTemplateFilter("ALL");
                  setStatusFilter("ALL");
                  setChannelFilter("ALL");
                  setModeFilter("ALL");
                  setPeriodFilter("ALL");
                }}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#DDD2C2] px-3 py-2 text-xs font-semibold hover:bg-black/5"
              >
                <X className="h-3.5 w-3.5" />
                مسح
              </button>
            )}
            {onExportFilteredAttempts && (
              <button
                type="button"
                onClick={() =>
                  onExportFilteredAttempts(filtered.map((a) => a.attemptId))
                }
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#0E6B4E]/35 bg-[#0E6B4E]/10 px-3 py-2 text-xs font-semibold text-[#0E6B4E] hover:bg-[#0E6B4E]/20"
              >
                تصدير المصفّى ({filtered.length})
              </button>
            )}
          </div>
        </div>

        <div className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] ${mutedText}`}>
          <span className="inline-flex items-center gap-1">
            <Filter className="h-3 w-3" />
            عرض <strong className="font-mono">{filtered.length}</strong> من{" "}
            <strong className="font-mono">{attempts.length}</strong> محاولة
          </span>
          <span>
            لا يُدَّعى «تم التسليم إلى الهاتف» أو «تمت القراءة» في وضع المحاكاة المحلي
          </span>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div
          className={`flex flex-col items-center justify-center rounded-2xl border p-10 text-center ${cardSurface}`}
        >
          <FileWarning className="h-10 w-10 text-[#9B8F82]" />
          <h3 className="mt-3 text-sm font-bold">
            لا توجد محاولات إرسال مطابقة للبحث أو الفلاتر
          </h3>
          <p className={`mt-1 max-w-md text-xs ${mutedText}`}>
            لا يولّد النظام محاولات تلقائياً عند فتح التبويب؛ يمكنك تشغيل «محاكاة الإرسال» من
            تبويب «قوالب واتساب» أو مسح الفلاتر الحالية.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop / Tablet Data Table (Unified SindeanDataTableFrame) */}
          <SindeanDataTableFrame
            className="hidden md:block"
            title="سجل محاولات الإرسال"
            badge={
              <SindeanStatusBadge tone="neutral" mono>
                {filtered.length} / {attempts.length}
              </SindeanStatusBadge>
            }
          >
              <table className="w-full min-w-[980px] border-collapse text-right text-xs">
                <thead>
                  <tr
                    className={`border-b text-[11px] font-bold ${
                      darkMode
                        ? "border-[#312B25] bg-[#14110F] text-[#C8BEB3]"
                        : "border-[#E3D9CB] bg-[#F5F0E8] text-[#4E453D]"
                    }`}
                  >
                    <th className="px-3 py-3">معرف المحاولة</th>
                    <th className="px-3 py-3">التاريخ والوقت</th>
                    <th className="px-3 py-3">المستلم</th>
                    <th className="px-3 py-3">رقم الطلب</th>
                    <th className="px-3 py-3">نوع الحدث</th>
                    <th className="px-3 py-3">القالب</th>
                    <th className="px-3 py-3">الإصدار</th>
                    <th className="px-3 py-3">القناة</th>
                    <th className="px-3 py-3">الحالة</th>
                    <th className="px-3 py-3">سبب الفشل</th>
                    <th className="px-3 py-3">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8DFD3]/60">
                  {filtered.map((att) => {
                    const statusMeta = ATTEMPT_STATUS_META[att.status];
                    const evMeta = COMMS_EVENT_REGISTRY[att.eventType];
                    return (
                      <tr
                        key={att.attemptId}
                        onClick={() => setSelectedAttemptId(att.attemptId)}
                        className={`cursor-pointer transition ${
                          selectedAttemptId === att.attemptId
                            ? darkMode
                              ? "bg-[#0E6B4E]/20"
                              : "bg-[#0E6B4E]/5"
                            : darkMode
                              ? "hover:bg-[#241F1B]"
                              : "hover:bg-[#FAF6F0]"
                        }`}
                      >
                        <td className="px-3 py-3 font-mono font-semibold" dir="ltr">
                          <div>{att.attemptId}</div>
                          {att.previousAttemptId && (
                            <div className="text-[10px] text-[#99612B]">
                              ↳ إعادة لـ {att.previousAttemptId}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {formatRiyadhDateTime(att.attemptedAt)}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold">{att.recipientNameAr}</div>
                          <div className={`font-mono text-[10px] ${mutedText}`} dir="ltr">
                            {att.recipientMaskedContact}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold" dir="ltr">
                          {att.orderCode}
                        </td>
                        <td className="px-3 py-3">
                          {evMeta?.shortLabelAr ?? att.eventType}
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-mono font-semibold" dir="ltr">
                            {att.templateCode}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            dir="ltr"
                            className="rounded-md border border-[#D8CCBC] bg-[#F4EFE7] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#171412]"
                          >
                            {att.templateVersionId}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-[11px]">
                          {att.channel === "WHATSAPP_SIMULATION"
                            ? "واتساب (محاكاة)"
                            : "واتساب (مثال تاريخي)"}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.labelAr}
                          </span>
                          {att.isHistoricalExample && (
                            <div className="mt-1 max-w-[155px] text-[10px] leading-snug text-[#99612B]">
                              مثال توضيحي فقط
                            </div>
                          )}
                        </td>
                        <td className="max-w-[200px] px-3 py-3 text-[11px]">
                          {att.failureReasonAr ? (
                            <span className="text-rose-700">{att.failureReasonAr}</span>
                          ) : (
                            <span className={mutedText}>—</span>
                          )}
                        </td>
                        <td
                          className="px-3 py-3"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedAttemptId(att.attemptId)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D8CCBC] px-2 py-1 text-[11px] font-semibold hover:bg-black/5"
                            >
                              <Eye className="h-3 w-3" />
                              تفاصيل
                            </button>
                            {canRetry && att.status === "FAILED" && (
                              <button
                                type="button"
                                onClick={() => onOpenRetryModal(att)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#B87A3D] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#99612B]"
                              >
                                <RefreshCw className="h-3 w-3" />
                                إعادة
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
          </SindeanDataTableFrame>

          {/* Mobile Cards (390px zero-overflow layout!) */}
          <div className="space-y-3 md:hidden">
            {filtered.map((att) => {
              const statusMeta = ATTEMPT_STATUS_META[att.status];
              return (
                <div
                  key={att.attemptId}
                  className={`rounded-2xl border p-4 shadow-xs ${cardSurface}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold" dir="ltr">
                        {att.attemptId}
                      </span>
                      <p className="mt-0.5 text-xs font-semibold">
                        {att.recipientNameAr}
                      </p>
                    </div>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.labelAr}
                    </span>
                  </div>

                  {att.isHistoricalExample && (
                    <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[10px] text-amber-950">
                      {HISTORICAL_SENT_EXAMPLE_DISCLAIMER_AR}
                    </p>
                  )}

                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                    <span
                      dir="ltr"
                      className="rounded border border-[#DDD2C2] bg-[#F4EFE7] px-2 py-0.5 font-mono font-semibold text-[#171412]"
                    >
                      {att.orderCode}
                    </span>
                    <span
                      dir="ltr"
                      className="rounded border border-[#DDD2C2] bg-[#F4EFE7] px-2 py-0.5 font-mono font-semibold text-[#171412]"
                    >
                      {att.templateVersionId}
                    </span>
                    <span className={mutedText}>
                      {COMMS_EVENT_REGISTRY[att.eventType]?.shortLabelAr ??
                        att.eventType}
                    </span>
                  </div>

                  {att.failureReasonAr && (
                    <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-900">
                      <strong>سبب الفشل:</strong> {att.failureReasonAr}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2.5">
                    <span className={`text-[11px] ${mutedText}`}>
                      {formatRiyadhDateTime(att.attemptedAt)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedAttemptId(att.attemptId)}
                        className="rounded-lg border border-[#D8CCBC] px-3 py-1.5 text-xs font-semibold"
                      >
                        عرض التفاصيل
                      </button>
                      {canRetry && att.status === "FAILED" && (
                        <button
                          type="button"
                          onClick={() => onOpenRetryModal(att)}
                          className="rounded-lg bg-[#B87A3D] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          إعادة المحاولة
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Attempt Detail Slide-Over Drawer (Section 31 — Protects Historical Text!) */}
      {selectedAttempt && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
          role="dialog"
          aria-modal="true"
          aria-label="تفاصيل محاولة الإرسال"
          onClick={() => setSelectedAttemptId(null)}
        >
          <div
            className={`flex h-full w-full max-w-lg flex-col overflow-y-auto border-r p-5 shadow-2xl ${cardSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-black/10 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold" dir="ltr">
                    {selectedAttempt.attemptId}
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                      ATTEMPT_STATUS_META[selectedAttempt.status].badgeClass
                    }`}
                  >
                    {ATTEMPT_STATUS_META[selectedAttempt.status].labelAr}
                  </span>
                </div>
                <p className={`mt-1 text-xs ${mutedText}`}>
                  {selectedAttempt.resultSourceAr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAttemptId(null)}
                aria-label="إغلاق درج التفاصيل"
                className="rounded-lg p-1.5 text-[#8A7F73] hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedAttempt.isHistoricalExample && (
              <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <strong>تنبيه إلزامي:</strong> {HISTORICAL_SENT_EXAMPLE_DISCLAIMER_AR}
              </div>
            )}

            {/* Metadata Grid */}
            <dl className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-black/5 bg-black/[0.02] p-2.5">
                <dt className={`text-[10px] ${mutedText}`}>الطلب المرتبط</dt>
                <dd className="mt-0.5 font-mono font-bold" dir="ltr">
                  {selectedAttempt.orderCode}
                </dd>
              </div>
              <div className="rounded-xl border border-black/5 bg-black/[0.02] p-2.5">
                <dt className={`text-[10px] ${mutedText}`}>الحدث الأصلي</dt>
                <dd className="mt-0.5 font-semibold">
                  {COMMS_EVENT_REGISTRY[selectedAttempt.eventType]?.shortLabelAr ??
                    selectedAttempt.eventType}
                </dd>
                <dd className={`font-mono text-[10px] ${mutedText}`} dir="ltr">
                  {selectedAttempt.eventId}
                </dd>
              </div>
              <div className="rounded-xl border border-black/5 bg-black/[0.02] p-2.5">
                <dt className={`text-[10px] ${mutedText}`}>المستلم ونوعه</dt>
                <dd className="mt-0.5 font-semibold">
                  {selectedAttempt.recipientNameAr}
                </dd>
                <dd className={`text-[10px] ${mutedText}`}>
                  {RECIPIENT_TYPE_META[selectedAttempt.recipientType]?.labelAr ??
                    selectedAttempt.recipientType}{" "}
                  •{" "}
                  <span className="font-mono" dir="ltr">
                    {selectedAttempt.recipientMaskedContact}
                  </span>
                </dd>
              </div>
              <div className="rounded-xl border border-black/5 bg-black/[0.02] p-2.5">
                <dt className={`text-[10px] ${mutedText}`}>القالب والإصدار التاريخي</dt>
                <dd className="mt-0.5 font-mono font-bold" dir="ltr">
                  {selectedAttempt.templateVersionId}
                </dd>
                <dd className={`text-[10px] ${mutedText}`}>
                  {selectedAttempt.templateNameAr}
                </dd>
              </div>
              <div className="rounded-xl border border-black/5 bg-black/[0.02] p-2.5">
                <dt className={`text-[10px] ${mutedText}`}>وقت إنشاء المحاولة</dt>
                <dd className="mt-0.5 font-medium">
                  {formatRiyadhDateTime(selectedAttempt.attemptedAt)}
                </dd>
              </div>
              <div className="rounded-xl border border-black/5 bg-black/[0.02] p-2.5">
                <dt className={`text-[10px] ${mutedText}`}>بدأ المحاكاة</dt>
                <dd className="mt-0.5 font-medium">
                  {selectedAttempt.initiatedByName}
                </dd>
              </div>
            </dl>

            {/* Frozen Historical Rendered Message Snapshot (Scenario 14!) */}
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#0E6B4E]">
                  لقطة نص الرسالة المحفوظة وقت المحاولة (غير قابلة للتعديل)
                </h4>
                <button
                  type="button"
                  onClick={() =>
                    onCopyText(
                      selectedAttempt.renderedMessage,
                      "تم نسخ نص الرسالة التاريخية."
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D8CCBC] px-2.5 py-1 text-[11px] font-semibold hover:bg-black/5"
                >
                  <Copy className="h-3 w-3" />
                  نسخ النص
                </button>
              </div>
              <div
                data-testid="historical-rendered-message"
                className={`mt-2 whitespace-pre-wrap rounded-xl border p-3.5 text-xs leading-relaxed ${
                  darkMode
                    ? "border-[#352E28] bg-[#14110F] text-[#FAF8F5]"
                    : "border-[#D8E7DF] bg-[#F2FBF6] text-[#171412]"
                }`}
              >
                {selectedAttempt.renderedMessage}
              </div>

              {currentTemplateForSelected &&
                currentTemplateForSelected.activeVersionId &&
                currentTemplateForSelected.activeVersionId !==
                  selectedAttempt.templateVersionId && (
                  <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50 p-2.5 text-[11px] text-indigo-950">
                    <History className="ml-1 inline h-3.5 w-3.5" />
                    <strong>حماية السجل التاريخي:</strong> الإصدار النشط حالياً للقالب هو{" "}
                    <span className="font-mono font-bold" dir="ltr">
                      {currentTemplateForSelected.activeVersionId}
                    </span>
                    ، بينما تحتفظ هذه المحاولة بنصها الأصلي الصادر عن{" "}
                    <span className="font-mono font-bold" dir="ltr">
                      {selectedAttempt.templateVersionId}
                    </span>{" "}
                    دون تغيير.
                  </div>
                )}
            </div>

            {selectedAttempt.failureReasonAr && (
              <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950">
                <strong>سبب الفشل الموثق:</strong> {selectedAttempt.failureReasonAr}
              </div>
            )}

            {selectedAttempt.previousAttemptId && (
              <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <strong>إعادة محاولة مرتبطة بـ:</strong>{" "}
                <span className="font-mono font-bold" dir="ltr">
                  {selectedAttempt.previousAttemptId}
                </span>
                {selectedAttempt.retryReasonAr && (
                  <div className="mt-1">السبب: {selectedAttempt.retryReasonAr}</div>
                )}
              </div>
            )}

            {/* Related Attempts for the same Event */}
            {relatedAttemptsForEvent.length > 0 && (
              <div className="mt-4">
                <h4 className="text-xs font-bold text-[#99612B]">
                  محاولات أخرى مرتبطة بالحدث نفسه ({relatedAttemptsForEvent.length})
                </h4>
                <div className="mt-2 space-y-1.5">
                  {relatedAttemptsForEvent.map((rel) => (
                    <button
                      key={rel.attemptId}
                      type="button"
                      onClick={() => setSelectedAttemptId(rel.attemptId)}
                      className="flex w-full items-center justify-between rounded-xl border border-black/10 px-3 py-2 text-right text-xs hover:bg-black/5"
                    >
                      <span className="font-mono font-semibold" dir="ltr">
                        {rel.attemptId}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                          ATTEMPT_STATUS_META[rel.status].badgeClass
                        }`}
                      >
                        {ATTEMPT_STATUS_META[rel.status].labelAr}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Footer Actions */}
            <div className="mt-auto flex flex-wrap gap-2 border-t border-black/10 pt-4">
              <Link
                href={`/orders/${selectedAttempt.orderCode}`}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0B573F]"
              >
                <span>فتح الطلب {selectedAttempt.orderCode}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
              {canRetry && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedAttempt;
                    setSelectedAttemptId(null);
                    onOpenRetryModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#99612B]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  إعادة المحاولة التجريبية
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
