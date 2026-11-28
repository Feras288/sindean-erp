"use client";

import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, ShieldCheck } from "lucide-react";
import { formatRiyadhDateTime } from "@/domain/orders/constants";

interface InspectionSuccessOverlayProps {
  summary: {
    doorCode: string;
    orderCode: string;
    inspectionCode: string;
    inspectorName: string;
    completedAt: string;
    attemptNumber: number;
  } | null;
  hasNextDoor: boolean;
  onContinueNext: () => void;
  onDismiss: () => void;
}

/**
 * Calm, Reduced-Motion-Safe Pass Confirmation Overlay (Section 15).
 * Automatically returns to queue after brief confirmation or immediately on click.
 */
export function InspectionSuccessOverlay({
  summary,
  hasNextDoor,
  onContinueNext,
  onDismiss,
}: InspectionSuccessOverlayProps) {
  const [secondsLeft, setSecondsLeft] = useState(5);

  useEffect(() => {
    if (!summary) return;
    setSecondsLeft(5);
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          onDismiss();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [summary, onDismiss]);

  if (!summary) return null;

  return (
    <div
      data-testid="inspection-success-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="اجتاز الباب فحص الجودة"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-3xl border-2 border-[#0E6B4E] bg-[#FAF8F5] p-6 text-center text-[#171412] shadow-2xl">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[#0E6B4E]/15 text-[#0E6B4E]">
          <CheckCircle2 className="h-12 w-12 stroke-[2.2]" />
        </div>

        <h2 className="mt-4 text-2xl font-black text-[#0E6B4E]">
          اجتاز الباب فحص الجودة
        </h2>
        <p className="mt-1.5 text-sm font-bold text-[#171412]">
          تم تحويل الباب{" "}
          <span dir="ltr" className="font-mono font-black">
            {summary.doorCode}
          </span>{" "}
          إلى جاهز.
        </p>

        <div className="mt-4 space-y-2 rounded-2xl border border-[#E3D9CB] bg-white p-3.5 text-right text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-[#5C534B]">معرف الفحص:</span>
            <span dir="ltr" className="font-mono font-bold">
              {summary.inspectionCode} (المحاولة {summary.attemptNumber})
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#5C534B]">الفاحص المعتمد:</span>
            <span className="font-bold">{summary.inspectorName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#5C534B]">وقت الاعتماد:</span>
            <span className="font-bold">
              {formatRiyadhDateTime(summary.completedAt)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#5C534B]">الحالة التشغيلية الجديدة:</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-extrabold text-emerald-900">
              <ShieldCheck className="h-3.5 w-3.5" />
              جاهز (غير مُسلّم بعد)
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          {hasNextDoor && (
            <button
              type="button"
              onClick={onContinueNext}
              data-testid="success-next-door-btn"
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#0E6B4E] px-4 py-3 text-sm font-black text-white hover:bg-[#0b5840]"
            >
              <span>الانتقال إلى الباب التالي</span>
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            data-testid="success-close-btn"
            className="flex-1 rounded-2xl border border-[#D8CBB8] bg-white px-4 py-3 text-sm font-bold text-[#171412] hover:bg-[#F2EDE6]"
          >
            العودة للقائمة ({secondsLeft}ث)
          </button>
        </div>
      </div>
    </div>
  );
}
