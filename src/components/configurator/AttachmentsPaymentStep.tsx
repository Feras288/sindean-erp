"use client";

import React from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CreditCard,
  FileText,
  Info,
  Trash2,
} from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import type {
  AttachmentMeta,
  CpqPaymentInfo,
  DraftEvaluation,
} from "@/domain/cpq/types";

interface AttachmentsPaymentStepProps {
  attachments: AttachmentMeta[];
  photoPreviews: Record<string, string>;
  paymentInfo: CpqPaymentInfo;
  orderNotes: string;
  draftEval: DraftEvaluation;
  onUpdatePayment: (patch: Partial<CpqPaymentInfo>) => void;
  onUpdateOrderNotes: (notes: string) => void;
  onOpenPhotoModal: () => void;
  onRemoveAttachment: (id: string) => void;
  onBackToDoors: () => void;
  onProceedToReview: () => void;
}

export function AttachmentsPaymentStep({
  attachments,
  photoPreviews,
  paymentInfo,
  orderNotes,
  draftEval,
  onUpdatePayment,
  onUpdateOrderNotes,
  onOpenPhotoModal,
  onRemoveAttachment,
  onBackToDoors,
  onProceedToReview,
}: AttachmentsPaymentStepProps) {
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Attachments & Field Photos Card */}
      <div className="rounded-2xl border border-[#E5DDD0] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE9DF] pb-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-[#B87A3D]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#8F5924]">
              الخطوة 3 من 4
            </span>
            <h2 className="mt-1 text-xl font-black text-[#161311]">
              المرفقات وصور الموقع والدفعة التمهيدية
            </h2>
            <p className="mt-0.5 text-xs text-[#6E6256]">
              راجع صور القياس الميداني والملاحظات العامة، وأضف بيانات الدفعة التمهيدية (اختياري) قبل
              المتابعة إلى المراجعة.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPhotoModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#161311] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#2C2621]"
          >
            <Camera className="h-4 w-4 text-[#D19A5E]" />
            <span>إضافة صورة للفتحة</span>
          </button>
        </div>

        {/* Local Photos List */}
        <div className="mt-4">
          {attachments.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D8CEC0] bg-[#FAF8F4] p-6 text-center">
              <Camera className="mx-auto h-7 w-7 text-[#B87A3D]" />
              <p className="mt-2 text-xs font-bold text-[#161311]">
                لم تُضف صور فتحات ميدانية بعد (اختياري)
              </p>
              <p className="mt-1 text-[11px] text-[#6E6256]">
                يمكن للمندوب رفع صور فتحات الجدران وإضافة علامات القياس التوضيحية لتسهيل مراجعة
                منسق الطلبات.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex gap-3 rounded-2xl border border-[#E5DDD0] bg-[#FAF8F4] p-3"
                >
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#D8CEC0] bg-white">
                    {photoPreviews[att.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photoPreviews[att.id]}
                        alt={att.fileName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center p-1 text-center text-[10px] text-[#7A6E62]">
                        <Camera className="mb-1 h-4 w-4" />
                        <span>بيانات وصفية محفوظة</span>
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-xs font-extrabold text-[#161311]">
                        {att.fileName}
                      </p>
                      <button
                        type="button"
                        onClick={() => onRemoveAttachment(att.id)}
                        aria-label={`حذف المرفق ${att.fileName}`}
                        className="text-[#8A7E71] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#574D43]">
                      {att.note || "بدون ملاحظة إضافية"}
                    </p>
                    <p className="mt-1 text-[10.5px] text-[#0E6B4E]">
                      علامات قياس مسجلة: {att.annotations.length}
                    </p>
                    <p className="mt-0.5 text-[10px] text-[#8A7E71]">
                      تُحفظ الصورة في ذاكرة الجلسة الحالية بينما تُحفظ البيانات الوصفية والملاحظات مع
                      المسودة.
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Order-Level Notes */}
      <div className="rounded-2xl border border-[#E5DDD0] bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#B87A3D]" />
          <h3 className="text-sm font-extrabold text-[#161311]">ملاحظات عامة على الطلب</h3>
        </div>
        <textarea
          rows={3}
          value={orderNotes}
          onChange={(e) => onUpdateOrderNotes(e.target.value)}
          placeholder="مثال: موعد التوريد المفضل، ظروف الموقع، طلب معاينة هندسية لفتحات معينة..."
          className="mt-2.5 w-full rounded-xl border border-[#D8CEC0] bg-[#FAF8F4] p-3 text-sm text-[#161311] focus:border-[#B87A3D] focus:bg-white focus:outline-none"
        />
      </div>

      {/* Preliminary Deposit / Payment Reference (Optional & Honestly Labeled) */}
      <div className="rounded-2xl border border-[#E5DDD0] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[#0E6B4E]" />
            <h3 className="text-sm font-extrabold text-[#161311]">
              بيانات دفعة مقدمة تمهيدية (اختياري)
            </h3>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[#161311]">
            <input
              type="checkbox"
              checked={paymentInfo.hasPreliminaryDeposit}
              onChange={(e) =>
                onUpdatePayment({ hasPreliminaryDeposit: e.target.checked })
              }
              className="h-4 w-4 rounded border-[#D8CEC0] accent-[#0E6B4E]"
            />
            <span>إرفاق بيانات دفعة تمهيدية مع المسودة</span>
          </label>
        </div>

        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11.5px] text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            هذه البيانات تمهيدية للتنسيق فقط وليست بوابة دفع ولا تُعدّ تحصيلاً مالياً مؤكداً قبل
            مطابقة القسم المالي واعتماد الطلب.
          </span>
        </div>

        {paymentInfo.hasPreliminaryDeposit && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pay-amount" className="block text-xs font-extrabold text-[#161311]">
                مبلغ الدفعة المقترحة (ر.س)
              </label>
              <input
                id="pay-amount"
                type="number"
                inputMode="decimal"
                dir="ltr"
                min={1}
                step="0.01"
                value={paymentInfo.depositAmountSar ?? ""}
                onChange={(e) =>
                  onUpdatePayment({
                    depositAmountSar: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                placeholder="مثال: 5000"
                className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3 py-2 font-mono text-sm text-[#161311] focus:border-[#B87A3D] focus:outline-none"
              />
              <p className="mt-1 text-[10.5px] text-[#7A6E62]">
                إجمالي الطلب التقديري الحالي:{" "}
                <span dir="ltr" className="font-mono font-bold text-[#161311]">
                  {formatSarFromHalala(draftEval.grandTotalHalala)}
                </span>
              </p>
            </div>

            <div>
              <label htmlFor="pay-method" className="block text-xs font-extrabold text-[#161311]">
                طريقة الدفع المتوقعة
              </label>
              <select
                id="pay-method"
                value={paymentInfo.paymentMethod}
                onChange={(e) =>
                  onUpdatePayment({
                    paymentMethod: e.target.value as CpqPaymentInfo["paymentMethod"],
                  })
                }
                className="mt-1 w-full rounded-xl border border-[#D8CEC0] bg-white px-3 py-2 text-sm text-[#161311] focus:border-[#B87A3D] focus:outline-none"
              >
                <option value="bank_transfer">تحويل بنكي (حساب مصنع سنديان)</option>
                <option value="pos_mada">نقطة بيع / مدى (في المعرض)</option>
                <option value="cash_receipt">سند قبض نقدي معتمد</option>
                <option value="credit_terms">آجل تجاري وفق اتفاقية الموزع</option>
              </select>
            </div>

            <div>
              <label htmlFor="pay-ref" className="block text-xs font-extrabold text-[#161311]">
                مرجع التحويل أو السند (إن وجد)
              </label>
              <input
                id="pay-ref"
                type="text"
                dir="ltr"
                value={paymentInfo.referenceCode}
                onChange={(e) => onUpdatePayment({ referenceCode: e.target.value })}
                placeholder="مثال: TRF-2026-8842"
                className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3 py-2 font-mono text-sm text-[#161311] focus:border-[#B87A3D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="pay-note" className="block text-xs font-extrabold text-[#161311]">
                ملاحظة التحصيل
              </label>
              <input
                id="pay-note"
                type="text"
                value={paymentInfo.collectionNote}
                onChange={(e) => onUpdatePayment({ collectionNote: e.target.value })}
                placeholder="مثال: دفعة 50% عند اعتماد المقاسات النهائية"
                className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3 py-2 text-sm text-[#161311] focus:border-[#B87A3D] focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {/* Step 3 Footer Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5DDD0] bg-white p-4 shadow-sm">
        <button
          type="button"
          onClick={onBackToDoors}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CEC0] bg-[#FAF8F4] px-4 py-2.5 text-xs font-extrabold text-[#161311] hover:bg-[#EFE9DF]"
        >
          <ArrowRight className="h-4 w-4" />
          <span>العودة إلى بنود الأبواب</span>
        </button>

        <div className="flex items-center gap-3">
          {draftEval.totalBlockingCount > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700">
              <AlertCircle className="h-4 w-4" />
              يوجد {draftEval.totalBlockingCount} خطأ مانع في الأبواب
            </span>
          )}
          <button
            type="button"
            onClick={onProceedToReview}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0A553E]"
          >
            <span>متابعة إلى المراجعة والإرسال</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
