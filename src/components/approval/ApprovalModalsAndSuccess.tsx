"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Printer,
  QrCode,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import { formatRiyadhDateTime } from "@/domain/orders/constants";
import { CORRECTION_ISSUE_TYPES } from "@/domain/approval/config";
import type {
  ApprovalOrderDto,
  BomAvailabilitySummary,
  PaymentEvaluationSummary,
  TechnicalEvaluationSummary,
} from "@/domain/approval/types";

interface ApprovalImpactModalProps {
  open: boolean;
  withShortage: boolean;
  order: ApprovalOrderDto;
  tech: TechnicalEvaluationSummary;
  bom: BomAvailabilitySummary;
  payment: PaymentEvaluationSummary;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (opts: {
    warningsAcknowledged: boolean;
    shortageAcknowledged: boolean;
    shortageHandlingNoteAr: string;
  }) => Promise<void>;
}

export function ApprovalImpactModal({
  open,
  withShortage,
  order,
  tech,
  bom,
  payment,
  darkMode,
  busy,
  onClose,
  onConfirm,
}: ApprovalImpactModalProps) {
  // STRICT: Checkboxes ALWAYS start UNCHECKED! Never auto-checked!
  const [warnAck, setWarnAck] = useState(false);
  const [shortageAck, setShortageAck] = useState(false);
  const [handlingNote, setHandlingNote] = useState("");

  useEffect(() => {
    if (open) {
      setWarnAck(false);
      setShortageAck(false);
      setHandlingNote("");
    }
  }, [open, order.orderCode, withShortage]);

  if (!open) return null;

  const totalDoors = order.lines.reduce((s, l) => s + l.quantity, 0);
  const shortages = bom.requirements.filter((r) => r.shortageQuantity > 0);
  const needsWarnAck = tech.totalWarnings > 0;
  const needsShortageAck = withShortage || shortages.length > 0;
  const canSubmit =
    !busy && (!needsWarnAck || warnAck) && (!needsShortageAck || shortageAck);

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="مراجعة أثر اعتماد الطلب"
      data-testid="approval-impact-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className={`flex max-h-[90vh] w-full max-w-2xl flex-col rounded-3xl border shadow-2xl ${cardCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div>
            <h3 className="text-base font-black">مراجعة أثر اعتماد الطلب</h3>
            <p className="text-[11px] text-stone-500">
              الطلب{" "}
              <span dir="ltr" className="font-mono font-bold">
                {order.orderCode}
              </span>{" "}
              · العميل: {order.customer.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الاعتماد"
            className="rounded-lg p-1.5 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {/* Summary Grid */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className={`rounded-xl border p-2.5 ${softBox}`}>
              <div className="text-[10px] text-stone-500">البنود والأبواب</div>
              <div className="mt-0.5 font-black">
                {order.lines.length} بنود · {totalDoors} باباً
              </div>
            </div>
            <div className={`rounded-xl border p-2.5 ${softBox}`}>
              <div className="text-[10px] text-stone-500">قيمة الطلب</div>
              <div dir="ltr" className="mt-0.5 font-mono font-black text-[#0E6B4E]">
                {formatSarFromHalala(order.paymentSummary.totalHalala)}
              </div>
            </div>
            <div className={`rounded-xl border p-2.5 ${softBox}`}>
              <div className="text-[10px] text-stone-500">المخزون</div>
              <div className="mt-0.5 font-black">{bom.overallLabelAr}</div>
            </div>
            <div className={`rounded-xl border p-2.5 ${softBox}`}>
              <div className="text-[10px] text-stone-500">الدفعة المؤكدة</div>
              <div dir="ltr" className="mt-0.5 font-mono font-black">
                {formatSarFromHalala(payment.confirmedPaidHalala)}
              </div>
            </div>
          </div>

          {/* Shortage Details (when approving with shortage) */}
          {shortages.length > 0 && (
            <div
              data-testid="modal-shortage-details"
              className="space-y-2 rounded-2xl border border-amber-400 bg-amber-50 p-3.5 text-amber-950"
            >
              <div className="flex items-center gap-1.5 font-black">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                <span>تفاصيل نقص المخزون المسجّل ({shortages.length} مادة)</span>
              </div>
              {shortages.map((sh) => (
                <div key={sh.materialCode} className="rounded-xl bg-white/80 p-2.5">
                  يوجد نقص بمقدار{" "}
                  <strong className="text-rose-700">
                    {sh.shortageQuantity} {sh.unitAr}
                  </strong>{" "}
                  من <strong>{sh.nameAr}</strong> (المطلوب: {sh.totalRequired} · المتاح للتخصيص:{" "}
                  {sh.availableForAllocation}). سيُخصَّص المتاح فقط ({sh.availableForAllocation}) دون
                  خصم رصيد غير موجود ودون رصيد سالب.
                </div>
              ))}
              <div>
                <label className="font-bold">توجيه / ملاحظة معالجة النقص (اختياري):</label>
                <input
                  type="text"
                  value={handlingNote}
                  onChange={(e) => setHandlingNote(e.target.value)}
                  data-testid="shortage-handling-note-input"
                  placeholder="مثال: إصدار طلب شراء تكميلي عاجل وتوجيه المستودع لتوريد العجز خلال 24 ساعة"
                  className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs text-[#171412]"
                />
              </div>
            </div>
          )}

          {/* 10 Explicit Consequences */}
          <div className={`rounded-2xl border p-3.5 ${softBox}`}>
            <div className="font-black">النتائج المترتبة على الاعتماد (10 خطوات موثّقة):</div>
            <ol className="mt-2 list-decimal space-y-1 pr-5 text-[11px] leading-relaxed text-stone-600 dark:text-stone-300">
              <li>تغيير حالة الطلب إلى «معتمد» (ولن تتحول تلقائياً إلى «قيد الإنتاج»).</li>
              <li>تثبيت لقطة المواصفات المعتمدة (`SPEC-V1`) غير القابلة للتعديل المباشر.</li>
              <li>تسجيل هوية مدير المصنع المعتمد وتوقيت الاعتماد الدقيق.</li>
              <li>إنشاء {totalDoors} معرفاً فريداً مستقلاً لكل باب دون تكرار.</li>
              <li>تجهيز ملصقات QR الحقيقية القابلة للمسح لكل باب.</li>
              <li>تسجيل تخصيص تجريبي للمواد المتاحة فقط (لا يغيّر الرصيد الفعلي).</li>
              <li>إنشاء أمر صرف مواد بحالة «{shortages.length > 0 ? "يحتاج استكمال مواد" : "بانتظار التنفيذ"}» دون خصم مخزني.</li>
              <li>توثيق أي نقص مخزون معتمد مع الطلب دون إخفائه.</li>
              <li>إضافة أحداث الاعتماد والتخصيص والترقيم إلى سجل العمليات.</li>
              <li>مزامنة الطلب المعتمد مع شاشة تفاصيل الطلب 360° (`/orders/{order.orderCode}`).</li>
            </ol>
          </div>

          {/* Mandatory Unchecked Acknowledgments */}
          {needsWarnAck && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50/70 p-3 text-amber-950">
              <input
                type="checkbox"
                checked={warnAck}
                onChange={(e) => setWarnAck(e.target.checked)}
                data-testid="ack-warnings-checkbox"
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span className="font-bold">
                أقرّ بالاطلاع على التحذيرات الفنية المتبقية ({tech.totalWarnings}) وأوافق على
                المتابعة بالاعتماد.
              </span>
            </label>
          )}

          {needsShortageAck && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50/80 p-3 text-rose-950">
              <input
                type="checkbox"
                checked={shortageAck}
                onChange={(e) => setShortageAck(e.target.checked)}
                data-testid="ack-shortage-checkbox"
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span className="font-bold">
                أقرّ بالاطلاع على نقص المخزون المسجّل، وأفهم أن الاعتماد يخصّص المتاح فقط ولا يعني
                وصول المواد الناقصة أو بدء جميع مراحل التصنيع دون قيود.
              </span>
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-stone-200 px-5 py-3.5 dark:border-stone-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold dark:border-stone-700"
          >
            إلغاء
          </button>
          <button
            type="button"
            data-testid="confirm-final-approval-btn"
            disabled={!canSubmit}
            onClick={() =>
              void onConfirm({
                warningsAcknowledged: warnAck,
                shortageAcknowledged: shortageAck,
                shortageHandlingNoteAr: handlingNote,
              })
            }
            className={`rounded-xl px-5 py-2 text-xs font-black text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-45 ${
              needsShortageAck
                ? "bg-amber-600 hover:bg-amber-700"
                : "bg-[#0E6B4E] hover:bg-[#0a553d]"
            }`}
          >
            {needsShortageAck ? "تأكيد الاعتماد مع تسجيل النقص" : "تأكيد اعتماد الطلب الآن"}
          </button>
        </div>
      </div>
    </div>
  );
}

interface SuccessViewProps {
  order: ApprovalOrderDto;
  darkMode: boolean;
  onBackToQueue: () => void;
  onExportJson: () => void;
}

export function ApprovalSuccessView({
  order,
  darkMode,
  onBackToQueue,
  onExportJson,
}: SuccessViewProps) {
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [issueModalOpen, setIssueModalOpen] = useState(false);

  useEffect(() => {
    if (!qrModalOpen && !issueModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setQrModalOpen(false);
        setIssueModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [qrModalOpen, issueModalOpen]);

  const doors = order.generatedDoors ?? [];
  const issue = order.materialIssueOrder;
  const shortages = order.shortageRecords ?? [];

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  return (
    <div
      data-testid="approval-success-view"
      className={`overflow-hidden rounded-3xl border shadow-lg ${cardCls}`}
    >
      {/* Emerald Hero Banner */}
      <div className="bg-gradient-to-l from-[#0E6B4E] via-[#0B5940] to-[#171412] px-6 py-7 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-extrabold text-emerald-100">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>الحالة الحالية: معتمد (لم يبدأ الإنتاج تلقائياً)</span>
            </span>
            <h2 className="text-2xl font-black">تم اعتماد الطلب بنجاح</h2>
            <p className="text-xs text-emerald-50/90">
              تم تثبيت المواصفات المعتمدة وتجهيز معرفات الأبواب الفردية وملصقات QR ومستندات
              التشغيل الخاصة بالطلب.
            </p>
          </div>
          <div className="rounded-2xl border border-white/20 bg-black/25 px-4 py-3 text-left">
            <div className="text-[10.5px] text-stone-300">رقم الطلب المعتمد</div>
            <div dir="ltr" className="font-mono text-xl font-black text-[#F2C78C]">
              {order.orderCode}
            </div>
            <div className="text-[10.5px] text-emerald-200">
              نسخة المواصفات: {order.approvedSnapshot?.versionId ?? "SPEC-V1"}
            </div>
          </div>
        </div>
      </div>

      {/* Details Body */}
      <div className="space-y-4 p-5 text-xs">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">الأبواب والمعرفات المنشأة</div>
            <div data-testid="success-doors-count" className="mt-1 font-black text-[#0E6B4E]">
              {doors.length} باباً ({doors[0]?.doorId} — {doors[doors.length - 1]?.doorId})
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">المُعتمد وتاريخ الاعتماد</div>
            <div className="mt-1 font-bold">{order.approvalRecord?.approverName}</div>
            <div className="text-[10px] text-stone-500">
              {formatRiyadhDateTime(order.approvalRecord?.decidedAt)}
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">أمر صرف المواد</div>
            <div className="mt-1 font-mono font-black">{issue?.issueOrderId ?? "—"}</div>
            <div className="text-[10px] text-amber-700 dark:text-amber-300">
              {issue?.statusLabelAr}
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">حالة المخزون</div>
            <div className="mt-1 font-black">
              {shortages.length > 0
                ? `اعتماد مع نقص (${shortages.length} مادة)`
                : "المواد مخصصة بالكامل"}
            </div>
          </div>
        </div>

        {shortages.length > 0 && (
          <div className="rounded-2xl border border-amber-400 bg-amber-50 p-3.5 text-amber-950">
            <strong>تنبيه نقص مخزون مسجل (لم يُعالج تلقائياً):</strong>{" "}
            {shortages
              .map(
                (s) =>
                  `${s.nameAr}: نقص ${s.shortageQty} ${s.unitAr} (خُصص المتاح ${s.availableQty} فقط)`
              )
              .join(" · ")}
          </div>
        )}

        {order.approvalRecord?.productionReleaseHoldReasonAr && (
          <div className="rounded-2xl border border-sky-300 bg-sky-50 p-3 font-bold text-sky-950">
            قيد مالي على إطلاق الإنتاج: {order.approvalRecord.productionReleaseHoldReasonAr}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <Link
            href={`/orders/${encodeURIComponent(order.orderCode)}`}
            data-testid="success-open-detail-link"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a553d]"
          >
            <ExternalLink className="h-4 w-4" />
            <span>عرض تفاصيل الطلب (06)</span>
          </Link>

          <Link
            href={`/work-orders?createFor=${encodeURIComponent(order.orderCode)}`}
            data-testid="success-open-work-orders-link"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a553d]"
          >
            <ExternalLink className="h-4 w-4" />
            <span>إنشاء أمر تشغيل للإنتاج (24)</span>
          </Link>

          <Link
            href={buildDocumentsCenterUrl({
              orderId: order.orderCode,
              doc: "work_order",
            })}
            data-testid="success-open-documents-center-link"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#99612B]"
          >
            <Printer className="h-4 w-4" />
            <span>فتح في مركز المستندات والطباعة (09)</span>
          </Link>

          <Link
            href={buildDocumentsCenterUrl({
              orderId: order.orderCode,
              doc: "qr_labels",
            })}
            data-testid="success-open-qr-documents-link"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E6B4E] bg-[#0E6B4E]/10 px-4 py-2.5 text-xs font-extrabold text-[#0E6B4E] hover:bg-[#0E6B4E]/20 dark:text-emerald-300"
          >
            <QrCode className="h-4 w-4" />
            <span>ملصقات QR بمقاسات الطباعة ({doors.length})</span>
          </Link>

          <button
            type="button"
            data-testid="success-open-qr-btn"
            onClick={() => setQrModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-stone-800"
          >
            <QrCode className="h-4 w-4 text-[#E5B176]" />
            <span>طباعة ملصقات الأبواب ({doors.length})</span>
          </button>

          {issue && (
            <button
              type="button"
              data-testid="success-open-issue-btn"
              onClick={() => setIssueModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-4 py-2.5 text-xs font-extrabold text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
            >
              <FileText className="h-4 w-4" />
              <span>عرض أمر صرف المواد ({issue.issueOrderId})</span>
            </button>
          )}

          <button
            type="button"
            data-testid="success-export-json-btn"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-bold hover:border-[#0E6B4E] dark:border-stone-700"
          >
            <Download className="h-4 w-4" />
            <span>تصدير بيانات الاعتماد JSON</span>
          </button>

          <button
            type="button"
            data-testid="success-back-to-queue-btn"
            onClick={onBackToQueue}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-bold hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800"
          >
            <ArrowRight className="h-4 w-4" />
            <span>العودة إلى قائمة الاعتماد</span>
          </button>
        </div>
      </div>

      {/* Real Scannable QR Labels Modal */}
      {qrModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ملصقات QR للأبواب المعتمدة"
          data-testid="approval-qr-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className={`flex max-h-[88vh] w-full max-w-4xl flex-col rounded-3xl border shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
              <div>
                <h3 className="text-sm font-black">
                  ملصقات QR الحقيقية للطلب {order.orderCode} ({doors.length} باباً)
                </h3>
                <p className="text-[11px] text-stone-500">
                  رموز QR فعلية قابلة للمسح الضوئي —{" "}
                  <Link
                    href={buildDocumentsCenterUrl({
                      orderId: order.orderCode,
                      doc: "qr_labels",
                    })}
                    className="font-bold text-[#0E6B4E] underline"
                  >
                    افتح مركز المستندات (الشاشة 09) لمقاسات A4 والطابعة الحرارية
                  </Link>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#0E6B4E] px-3 py-1.5 text-xs font-extrabold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> طباعة
                </button>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(false)}
                  className="rounded-lg p-1.5"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2 lg:grid-cols-3">
              {doors.map((d) => (
                <div
                  key={d.doorId}
                  data-testid={`approval-qr-card-${d.doorId}`}
                  className="flex items-center gap-3 rounded-2xl border border-stone-300 bg-white p-3 text-[#171412]"
                >
                  <div
                    className="h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white p-1"
                    dangerouslySetInnerHTML={{ __html: d.qrSvg ?? "" }}
                  />
                  <div className="min-w-0 space-y-1 text-[11px]">
                    <div className="text-[9.5px] font-black text-[#0E6B4E]">SINDEAN WPC</div>
                    <div dir="ltr" className="font-mono text-xs font-black">
                      {d.doorId}
                    </div>
                    <div dir="ltr" className="font-mono text-[10px] text-stone-600">
                      {d.orderCode} · {d.lineId}
                    </div>
                    <div className="font-bold">
                      {d.modelCode} · {d.colorNameAr}
                    </div>
                    <div dir="ltr" className="font-mono text-[10.5px] text-stone-600">
                      {d.widthMm}×{d.heightMm} مم
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Material Issue Order Modal */}
      {issueModalOpen && issue && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="أمر صرف المواد"
          data-testid="material-issue-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setIssueModalOpen(false)}
        >
          <div
            className={`w-full max-w-2xl rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
              <div>
                <h3 className="text-sm font-black">
                  أمر صرف المواد — {issue.issueOrderId} ({issue.orderCode})
                </h3>
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  {issue.statusLabelAr}
                </p>
              </div>
              <button type="button" onClick={() => setIssueModalOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 overflow-x-auto text-xs">
              <table className="w-full border-collapse text-right">
                <thead>
                  <tr className="border-b border-stone-200 text-[11px] text-stone-500 dark:border-stone-700">
                    <th className="py-2 font-bold">المادة</th>
                    <th className="py-2 font-bold">الأساسي</th>
                    <th className="py-2 font-bold">الهالك</th>
                    <th className="py-2 font-bold">الإجمالي</th>
                    <th className="py-2 font-bold">المخصص</th>
                    <th className="py-2 font-bold">النقص</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                  {issue.items.map((it) => (
                    <tr key={it.materialCode}>
                      <td className="py-2 font-bold">{it.nameAr}</td>
                      <td className="py-2 font-mono">{it.baseQuantity}</td>
                      <td className="py-2 font-mono">{it.wasteQuantity}</td>
                      <td className="py-2 font-mono font-bold">{it.totalRequired}</td>
                      <td className="py-2 font-mono font-bold text-[#0E6B4E]">
                        {it.allocatedQuantity}
                      </td>
                      <td className="py-2 font-mono font-black text-rose-600">
                        {it.shortageQuantity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[11px] text-stone-500">{issue.notesAr}</p>
          </div>
        </div>
      )}
    </div>
  );
}

interface AuxModalsProps {
  order: ApprovalOrderDto | null;
  darkMode: boolean;
  busy: boolean;
  forwardOpen: boolean;
  correctionOpen: boolean;
  rejectOpen: boolean;
  importOpen: boolean;
  onCloseAll: () => void;
  onConfirmForward: (noteAr: string) => Promise<void>;
  onConfirmCorrection: (payload: {
    affectedLineIds: string[];
    issueTypeAr: string;
    reasonAr: string;
    notesAr: string;
  }) => Promise<void>;
  onConfirmReject: (reasonAr: string) => Promise<void>;
  onConfirmImportJson: (rawJson: string) => Promise<void>;
}

export function ApprovalAuxModals({
  order,
  darkMode,
  busy,
  forwardOpen,
  correctionOpen,
  rejectOpen,
  importOpen,
  onCloseAll,
  onConfirmForward,
  onConfirmCorrection,
  onConfirmReject,
  onConfirmImportJson,
}: AuxModalsProps) {
  const [forwardNote, setForwardNote] = useState("");
  const [corrLines, setCorrLines] = useState<string[]>([]);
  const [corrIssueType, setCorrIssueType] = useState<string>(CORRECTION_ISSUE_TYPES[0]);
  const [corrReason, setCorrReason] = useState("");
  const [corrNotes, setCorrNotes] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [importText, setImportText] = useState("");

  useEffect(() => {
    if (correctionOpen && order) {
      setCorrLines(order.lines.map((l) => l.lineId));
      setCorrReason("");
      setCorrNotes("");
    }
    if (forwardOpen) setForwardNote("");
    if (rejectOpen) setRejectReason("");
    if (importOpen) setImportText("");
  }, [forwardOpen, correctionOpen, rejectOpen, importOpen, order]);

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  return (
    <>
      {/* Coordinator Forward Modal */}
      {forwardOpen && order && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="forward-approval-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={onCloseAll}
        >
          <div
            className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black">إحالة الطلب {order.orderCode} إلى مدير المصنع</h3>
            <p className="mt-1.5 text-xs text-stone-500">
              سيُحوّل الطلب إلى حالة «بانتظار الاعتماد» ليظهر في قائمة انتظار مدير المصنع. لا يُعدّ
              هذا الإجراء اعتماداً نهائياً.
            </p>
            <div className="mt-3 text-xs">
              <label className="font-bold">ملاحظة المنسق للمدير (اختياري):</label>
              <textarea
                rows={3}
                value={forwardNote}
                onChange={(e) => setForwardNote(e.target.value)}
                data-testid="forward-note-input"
                placeholder="ملخص نتيجة المراجعة أو أي توصية للمدير..."
                className={`mt-1 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseAll}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-forward-btn"
                disabled={busy}
                onClick={() => void onConfirmForward(forwardNote)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>تأكيد الإحالة للاعتماد</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Correction Modal */}
      {correctionOpen && order && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="approval-correction-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={onCloseAll}
        >
          <div
            className={`w-full max-w-lg rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black">طلب تصحيح على الطلب {order.orderCode}</h3>
            <p className="mt-1 text-xs text-stone-500">
              حدد البنود المتأثرة وسبب التصحيح الإلزامي — لن تُعدَّل المواصفات الحالية صامتاً.
            </p>
            <div className="mt-3 space-y-3 text-xs">
              <div>
                <label className="font-bold">البنود المتأثرة:</label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {order.lines.map((l) => (
                    <label
                      key={l.lineId}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 px-2.5 py-1 font-bold dark:border-stone-700"
                    >
                      <input
                        type="checkbox"
                        checked={corrLines.includes(l.lineId)}
                        onChange={(e) =>
                          setCorrLines((prev) =>
                            e.target.checked
                              ? [...prev, l.lineId]
                              : prev.filter((id) => id !== l.lineId)
                          )
                        }
                      />
                      <span>
                        {l.lineId} ({l.configuration.model})
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="font-bold">نوع المشكلة:</label>
                <select
                  value={corrIssueType}
                  onChange={(e) => setCorrIssueType(e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
                >
                  {CORRECTION_ISSUE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold">سبب التصحيح (إلزامي):</label>
                <textarea
                  rows={3}
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  data-testid="approval-correction-reason-input"
                  placeholder="مثال: عرض الفتحة 1300 مم يتجاوز الحد الأقصى، ولون الجوز الداكن غير متوافق مع GLASS-S..."
                  className={`mt-1 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
                />
              </div>
              <div>
                <label className="font-bold">ملاحظات إضافية (اختياري):</label>
                <input
                  type="text"
                  value={corrNotes}
                  onChange={(e) => setCorrNotes(e.target.value)}
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseAll}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-correction-submit-btn"
                disabled={busy || corrReason.trim().length < 5}
                onClick={() =>
                  void onConfirmCorrection({
                    affectedLineIds: corrLines,
                    issueTypeAr: corrIssueType,
                    reasonAr: corrReason,
                    notesAr: corrNotes,
                  })
                }
                className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-45"
              >
                تأكيد طلب التصحيح
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manager Reject Modal */}
      {rejectOpen && order && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="manager-reject-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={onCloseAll}
        >
          <div
            className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-black text-rose-700 dark:text-rose-400">
              رفض الطلب {order.orderCode} (قرار إداري نهائي)
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-500">
              العميل: <strong>{order.customer.name}</strong>. الرفض قرار إداري بعدم قبول الطلب ضمن
              المسار الحالي ويختلف عن «طلب التصحيح» — لن تُنشأ معرفات أبواب أو مستندات تشغيل.
            </p>
            <div className="mt-3 text-xs">
              <label className="font-bold">سبب الرفض (إلزامي):</label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                data-testid="reject-reason-input"
                placeholder="اكتب السبب الإداري للرفض بوضوح..."
                className={`mt-1 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseAll}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-reject-btn"
                disabled={busy || rejectReason.trim().length < 5}
                onClick={() => void onConfirmReject(rejectReason)}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-45"
              >
                تأكيد رفض الطلب
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Order JSON Modal */}
      {importOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="approval-import-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={onCloseAll}
        >
          <div
            className={`w-full max-w-lg rounded-3xl border p-5 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
              <div className="flex items-center gap-2 text-sm font-black">
                <FileJson className="h-4 w-4 text-[#B87A3D]" />
                <span>استيراد طلب JSON (من الشاشة 04)</span>
              </div>
              <button type="button" onClick={onCloseAll}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-[11px] text-stone-500">
              يتم التحقق من البنية والبنود والمجاميع قبل الإدراج في قائمة الانتظار دون استبدال
              البيانات الحالية عند وجود خطأ.
            </p>
            <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-bold dark:border-stone-700">
              <Upload className="h-3.5 w-3.5 text-[#B87A3D]" />
              <span>اختيار ملف JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setImportText(await file.text());
                }}
              />
            </label>
            <textarea
              rows={6}
              dir="ltr"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              data-testid="approval-import-textarea"
              placeholder='{"orderId":"ORD-2026-9950","status":"AWAITING_APPROVAL","customer":{"name":"...","mobile":"0551122334"},"lines":[...]}'
              className={`mt-2.5 w-full rounded-xl border p-2.5 font-mono text-[11px] ${inputCls}`}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseAll}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="confirm-approval-import-btn"
                disabled={busy || !importText.trim()}
                onClick={() => void onConfirmImportJson(importText)}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-45"
              >
                استيراد وإدراج بالقائمة
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
