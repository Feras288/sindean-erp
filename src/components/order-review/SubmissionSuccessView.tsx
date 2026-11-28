"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  Info,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import {
  buildWhatsAppShareMessage,
  buildWhatsAppShareUrl,
  ORDER_REVIEW_NAV_REGISTRY,
} from "@/domain/order-review/engine";
import type { SubmittedOrderContract } from "@/domain/order-review/types";

interface SubmissionSuccessViewProps {
  submittedOrder: SubmittedOrderContract;
  publicTrackingBaseUrl: string | null;
  darkMode: boolean;
  onExportJson: () => void;
  onStartNewReview: () => void;
  onNotify: (type: "success" | "error", text: string) => void;
}

export function SubmissionSuccessView({
  submittedOrder,
  publicTrackingBaseUrl,
  darkMode,
  onExportJson,
  onStartNewReview,
  onNotify,
}: SubmissionSuccessViewProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [copiedShareText, setCopiedShareText] = useState(false);
  const [pendingNavNotice, setPendingNavNotice] = useState<string | null>(null);

  const totalDoors = submittedOrder.lines.reduce((s, l) => s + l.quantity, 0);
  const whatsappText = buildWhatsAppShareMessage(submittedOrder.orderId);
  const whatsappUrl = buildWhatsAppShareUrl(submittedOrder.orderId);

  const screen05 = ORDER_REVIEW_NAV_REGISTRY.find((n) => n.screenCode === "05-orders");
  const screen06 = ORDER_REVIEW_NAV_REGISTRY.find((n) => n.screenCode === "06-order-detail");

  const copyToClipboard = async (text: string, kind: "id" | "share") => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      if (kind === "id") {
        setCopiedId(true);
        onNotify("success", `تم نسخ رقم الطلب ${submittedOrder.orderId} بنجاح.`);
        setTimeout(() => setCopiedId(false), 2500);
      } else {
        setCopiedShareText(true);
        onNotify("success", "تم نسخ نص مشاركة واتساب بنجاح.");
        setTimeout(() => setCopiedShareText(false), 2500);
      }
    } catch {
      onNotify("error", "تعذر النسخ التلقائي — يمكنك تحديد الرقم ونسخه يدوياً.");
    }
  };

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1C1917] text-stone-100"
    : "border-[#E5DDD0] bg-white text-[#171412]";
  const softBoxCls = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EFE9DF] bg-[#FAF8F5]";

  return (
    <div
      className="mx-auto max-w-3xl space-y-5 py-4"
      data-testid="submission-success-view"
    >
      {/* Hero Confirmation Card */}
      <div className={`overflow-hidden rounded-3xl border shadow-lg ${cardCls}`}>
        <div className="bg-gradient-to-l from-[#0E6B4E] via-[#0B5A41] to-[#171412] px-6 py-8 text-center text-white">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/15 ring-4 ring-emerald-300/30 motion-safe:animate-pulse">
            <svg
              viewBox="0 0 48 48"
              className="h-10 w-10 text-emerald-300"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="24"
                cy="24"
                r="20"
                stroke="currentColor"
                strokeWidth="3"
                opacity="0.4"
              />
              <path
                d="M15 24.5L21.5 31L34 18"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-emerald-100">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>الحالة الحالية: مرسل للمراجعة (لم يبدأ الإنتاج بعد)</span>
          </span>

          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
            تم إرسال طلبك للمراجعة بنجاح
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-emerald-50/90 sm:text-sm">
            تم تسجيل الطلب في منصة سنديان، وسيخضع للمراجعة والتحقق من المواصفات والأسعار
            والتحصيل المالي قبل الاعتماد الإداري وبدء التصنيع.
          </p>

          {/* Prominent Order ID Badge */}
          <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-white/20 bg-black/25 px-5 py-3">
            <span className="text-xs text-stone-200">رقم الطلب:</span>
            <span
              dir="ltr"
              data-testid="submitted-order-id"
              className="font-mono text-xl font-black tracking-wider text-[#F2C78C]"
            >
              {submittedOrder.orderId}
            </span>
            <button
              type="button"
              data-testid="copy-order-id-btn"
              onClick={() => void copyToClipboard(submittedOrder.orderId, "id")}
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-white/25"
            >
              {copiedId ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>نسخ رقم الطلب</span>
                </>
              )}
            </button>
          </div>

          {submittedOrder.isReferenceDemo && (
            <p className="mt-2.5 text-[11px] text-amber-200/90">
              سيناريو عرض مرجعي لرقم الطلب ORD-2026-0042 — المسودات الجديدة تحصل تلقائياً على
              معرف فريد مستقل.
            </p>
          )}
        </div>

        {/* Summary Grid */}
        <div className="space-y-5 p-6">
          <div className={`grid gap-3 rounded-2xl border p-4 text-xs sm:grid-cols-3 ${softBoxCls}`}>
            <div>
              <div className="text-stone-500">العميل</div>
              <div className="mt-1 font-extrabold">{submittedOrder.customer.name}</div>
              <div className="text-[11px] text-stone-500">
                {submittedOrder.customer.city}
              </div>
            </div>
            <div>
              <div className="text-stone-500">تاريخ ووقت الإرسال (توقيت الرياض)</div>
              <div className="mt-1 font-bold">{submittedOrder.submittedAtRiyadhAr}</div>
              <div className="font-mono text-[10px] text-stone-500">
                المسودة: {submittedOrder.draftId}
              </div>
            </div>
            <div>
              <div className="text-stone-500">حالة الطلب</div>
              <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 font-extrabold text-sky-900">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>مرسل</span>
              </div>
            </div>
            <div>
              <div className="text-stone-500">عدد البنود والأبواب</div>
              <div className="mt-1 font-mono font-extrabold">
                {submittedOrder.lines.length} بنود / {totalDoors} باباً
              </div>
            </div>
            <div>
              <div className="text-stone-500">الإجمالي التقديري شامل الضريبة</div>
              <div dir="ltr" className="mt-1 text-right font-mono font-extrabold text-[#0E6B4E]">
                {formatSarFromHalala(submittedOrder.pricingSummary.grandTotalHalala)}
              </div>
            </div>
            <div>
              <div className="text-stone-500">حالة الدفعة المقدمة المسجلة</div>
              <div className="mt-1 font-bold">
                {submittedOrder.advancePayment.amountHalala > 0
                  ? `${formatSarFromHalala(submittedOrder.advancePayment.amountHalala)} — ${submittedOrder.advancePayment.verificationStatusLabelAr}`
                  : "لا توجد دفعة مقدمة مسجلة"}
              </div>
              {submittedOrder.advancePayment.amountHalala > 0 && (
                <div className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-400">
                  الرصيد غير المسدد المؤكد:{" "}
                  <span dir="ltr" className="font-mono font-bold">
                    {formatSarFromHalala(
                      submittedOrder.pricingSummary.confirmedUnpaidBalanceHalala
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 5 Primary Follow-Up Actions */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {/* 0. Jump directly to Review & Approval (Screen 07) */}
            <Link
              href={`/approval?role=coordinator&orderId=${encodeURIComponent(submittedOrder.orderId)}`}
              data-testid="open-screen-07-approval-link"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#B87A3D] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#99612B]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>بدء المراجعة والاعتماد (07)</span>
            </Link>

            {/* 1. View Order Detail (06-order-detail) */}
            {screen06?.implemented && screen06.href ? (
              <Link
                href={`/orders/${encodeURIComponent(submittedOrder.orderId)}`}
                data-testid="open-screen-06-link"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#171412] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-stone-800"
              >
                <ExternalLink className="h-4 w-4 text-[#D19A5E]" />
                <span>عرض تفاصيل الطلب (06)</span>
              </Link>
            ) : (
              <button
                type="button"
                data-testid="open-screen-06-btn"
                onClick={() =>
                  setPendingNavNotice(
                    `شاشة تفاصيل الطلب (06-order-detail) ستُنفذ في المرحلة القادمة. يمكنك تصدير ملف JSON للطلب ${submittedOrder.orderId} الآن واستخدامه مباشرة لاختبار التكامل مع الشاشة 06.`
                  )
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#171412] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-stone-800"
              >
                <ExternalLink className="h-4 w-4 text-[#D19A5E]" />
                <span>عرض تفاصيل الطلب (06)</span>
              </button>
            )}

            {/* 2. Share via WhatsApp */}
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="whatsapp-share-link"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a553d]"
            >
              <MessageCircle className="h-4 w-4" />
              <span>مشاركة عبر واتساب</span>
            </a>

            {/* 3. Export Submitted Order JSON */}
            <button
              type="button"
              data-testid="export-submitted-json-btn"
              onClick={onExportJson}
              className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-extrabold transition ${
                darkMode
                  ? "border-stone-700 bg-stone-900 hover:bg-stone-800"
                  : "border-[#D8CEC0] bg-white hover:border-[#B87A3D]"
              }`}
            >
              <Download className="h-4 w-4 text-[#B87A3D]" />
              <span>تصدير بيانات الطلب JSON</span>
            </button>

            {/* Copy WhatsApp Share Text fallback */}
            <button
              type="button"
              onClick={() => void copyToClipboard(whatsappText, "share")}
              className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                darkMode
                  ? "border-stone-700 bg-stone-900 hover:bg-stone-800"
                  : "border-[#D8CEC0] bg-[#FAF8F5] hover:bg-stone-100"
              }`}
            >
              {copiedShareText ? (
                <Check className="h-4 w-4 text-[#0E6B4E]" />
              ) : (
                <Copy className="h-4 w-4 text-stone-500" />
              )}
              <span>{copiedShareText ? "تم نسخ رسالة واتساب" : "نسخ نص مشاركة واتساب"}</span>
            </button>

            {/* 5. Back to Orders (05-orders) */}
            {screen05?.implemented && screen05.href ? (
              <Link
                href={screen05.href}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D8CEC0] px-4 py-2.5 text-xs font-bold"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>العودة إلى الطلبات</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setPendingNavNotice(
                    "شاشة قائمة الطلبات (05-orders) قيد الإعداد للمرحلة القادمة. يمكنك العودة إلى لوحة تحكم مدير المصنع (/dashboard) أو معالج تكوين الأبواب (/configurator)."
                  )
                }
                className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                  darkMode
                    ? "border-stone-700 bg-stone-900 hover:bg-stone-800"
                    : "border-[#D8CEC0] bg-[#FAF8F5] hover:bg-stone-100"
                }`}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>العودة إلى الطلبات (05)</span>
              </button>
            )}

            {/* Start New Review */}
            <button
              type="button"
              onClick={onStartNewReview}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#B87A3D]/50 bg-[#B87A3D]/10 px-4 py-2.5 text-xs font-extrabold text-[#99612B] hover:bg-[#B87A3D]/20"
            >
              <RotateCcw className="h-4 w-4" />
              <span>مراجعة مسودة أخرى</span>
            </button>
          </div>

          {pendingNavNotice && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <FileJson className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="space-y-1.5">
                <p>{pendingNavNotice}</p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/dashboard"
                    className="font-bold text-[#0E6B4E] underline underline-offset-2"
                  >
                    الذهاب إلى لوحة مدير المصنع
                  </Link>
                  <span>·</span>
                  <Link
                    href="/configurator"
                    className="font-bold text-[#99612B] underline underline-offset-2"
                  >
                    الذهاب إلى معالج الأبواب (03)
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* Customer Tracking Link Section (Honest Public vs Local distinction!) */}
          <div className={`rounded-2xl border p-4 text-xs ${softBoxCls}`}>
            <div className="flex items-center gap-2 font-extrabold">
              <Info className="h-4 w-4 text-[#B87A3D]" />
              <span>متابعة الطلب للعميل</span>
            </div>
            {publicTrackingBaseUrl ? (
              <div className="mt-2 space-y-1.5">
                <p className="text-stone-600 dark:text-stone-300">
                  رابط التتبع العام المفعّل:
                </p>
                <a
                  href={`${publicTrackingBaseUrl.replace(/\/$/, "")}?orderId=${encodeURIComponent(submittedOrder.orderId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir="ltr"
                  className="inline-block font-mono text-xs font-bold text-[#0E6B4E] underline"
                >
                  {`${publicTrackingBaseUrl.replace(/\/$/, "")}?orderId=${submittedOrder.orderId}`}
                </a>
              </div>
            ) : (
              <div className="mt-2 space-y-1.5">
                <p
                  className="font-bold text-amber-800 dark:text-amber-300"
                  data-testid="public-tracking-disabled-notice"
                >
                  رابط التتبع العام غير مفعّل في النموذج التجريبي
                </p>
                <p className="leading-relaxed text-stone-600 dark:text-stone-400">
                  احتفظ برقم الطلب{" "}
                  <strong dir="ltr" className="font-mono">
                    {submittedOrder.orderId}
                  </strong>{" "}
                  وشارك نص واتساب أعلاه (يتضمن رقم الطلب والحالة فقط دون بيانات مالية أو
                  روابط محلية). سيصبح رابط المتابعة العام متاحاً تلقائياً عند ضبط إعداد{" "}
                  <code dir="ltr" className="rounded bg-black/5 px-1 font-mono text-[11px]">
                    PUBLIC_TRACKING_BASE_URL
                  </code>
                  .
                </p>
                <div className="pt-1">
                  <Link
                    href={`/track?order=${encodeURIComponent(submittedOrder.orderId)}`}
                    className="inline-flex items-center gap-1 font-bold text-[#0E6B4E] hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>معاينة بوابة تتبع العميل المحلية (/track) — للمعاينة فقط</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
