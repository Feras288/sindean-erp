"use client";

import React from "react";
import Link from "next/link";
import { ExternalLink, Printer, X, ShieldCheck } from "lucide-react";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import {
  formatRiyadhDate,
  PRODUCTION_STATIONS_5,
  STATION_LABEL_MAP,
  WO_HOLD_META,
  WO_PRIORITY_META,
  WO_STATUS_META,
} from "@/domain/work-orders/constants";
import type { WorkOrderDto } from "@/domain/work-orders/types";
import { DoorMiniPreview } from "./DoorMiniPreview";

interface PrintWorkOrderModalProps {
  workOrder: WorkOrderDto;
  onClose: () => void;
}

function sanitizeShopFloorNotes(raw: string | null): string | null {
  if (!raw) return null;
  // Defensively strip any accidental commercial currency amounts from shop-floor print cards
  return raw
    .replace(/\d[\d,.]*\s*(ر\.س|ريال\s*سعودي|ريال|SAR)/gi, "[محجوب تجارياً]")
    .trim();
}

/**
 * Printable Shop-Floor Work Order Card.
 * STRICT MANUFACTURING RULE: NEVER displays commercial prices, totals, or customer payment balances!
 */
export function PrintWorkOrderModal({
  workOrder,
  onClose,
}: PrintWorkOrderModalProps) {
  const safeNotes = sanitizeShopFloorNotes(workOrder.notes);
  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="بطاقة أمر التشغيل للطباعة"
      data-testid="print-work-order-modal"
    >
      <div className="w-full max-w-4xl rounded-2xl bg-white text-[#171412] shadow-2xl">
        {/* Screen-only toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-[#FAF8F5] px-5 py-3.5 rounded-t-2xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#171412]">
            <ShieldCheck className="h-4 w-4 text-[#0E6B4E]" />
            <span>
              معاينة بطاقة أمر التشغيل للطباعة — خالية من الأسعار التجارية والمبالغ المالية
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={buildDocumentsCenterUrl({
                orderId: workOrder.commercialOrderCode,
                doc: "work_order",
              })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0E6B4E] bg-[#0E6B4E]/10 px-3 py-2 text-xs font-bold text-[#0E6B4E] hover:bg-[#0E6B4E] hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              الطباعة المتقدمة وQR (09)
            </Link>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 rounded-lg bg-[#171412] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2a2521]"
            >
              <Printer className="h-4 w-4" />
              طباعة البطاقة
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              <X className="h-4 w-4" />
              إغلاق
            </button>
          </div>
        </div>

        {/* Printable Sheet Body (strictly ZERO commercial prices / SAR totals) */}
        <div className="print-work-order-sheet p-6 sm:p-8 space-y-6 text-right" dir="rtl">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#171412] pb-4">
            <div>
              <p className="text-xs font-bold tracking-wider text-[#99612B]">
                مصنع سنديان لأبواب WPC — الرياض | SINDEAN MANUFACTURING
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#171412]">
                بطاقة أمر تشغيل إنتاجي (وثيقة أرضية المصنع)
              </h2>
              <p className="mt-1 text-xs text-stone-600">
                وثيقة تشغيلية فنية — لا تتضمن أسعاراً تجارية أو مستحقات مالية
              </p>
            </div>
            <div className="rounded-xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-left">
              <div className="font-mono text-lg font-bold text-[#171412]">
                {workOrder.workOrderNumber}
              </div>
              <div className="mt-0.5 text-xs text-stone-600">
                الطلب المرجعي:{" "}
                <span className="font-mono font-semibold text-[#171412]">
                  {workOrder.commercialOrderCode}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500">
                المراجعة التشغيلية: REV-{workOrder.revisionNumber}
              </div>
            </div>
          </div>

          {/* Operational Metadata Grid */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 text-xs sm:grid-cols-4">
            <div>
              <div className="text-stone-500">العميل / المشروع</div>
              <div className="mt-1 font-semibold text-[#171412]">
                {workOrder.customerName}
              </div>
              <div className="text-[11px] text-stone-600">{workOrder.projectName}</div>
            </div>
            <div>
              <div className="text-stone-500">حالة الأمر والإيقاف</div>
              <div className="mt-1 font-semibold text-[#171412]">
                {WO_STATUS_META[workOrder.status].labelAr}
              </div>
              <div className="text-[11px] text-stone-600">
                {WO_HOLD_META[workOrder.holdStatus].labelAr}
              </div>
            </div>
            <div>
              <div className="text-stone-500">الأولوية ومسؤول الإنتاج</div>
              <div className="mt-1 font-semibold text-[#171412]">
                {WO_PRIORITY_META[workOrder.priority].labelAr}
              </div>
              <div className="text-[11px] text-stone-600">
                {workOrder.productionManagerName}
              </div>
            </div>
            <div>
              <div className="text-stone-500">الجدول المخطط</div>
              <div className="mt-1 font-semibold text-[#171412]">
                بدء: {formatRiyadhDate(workOrder.plannedStartAt)}
              </div>
              <div className="text-[11px] text-stone-600">
                إنجاز مستهدف: {formatRiyadhDate(workOrder.plannedCompletionAt)}
              </div>
            </div>
          </div>

          {/* 5-Station Routing Reference */}
          <div className="rounded-xl border border-stone-200 p-3.5">
            <div className="text-xs font-bold text-[#171412]">
              مسار التصنيع المعتمد (المحطات الخمس + بوابة الجودة النهائية)
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              {PRODUCTION_STATIONS_5.map((st, i) => (
                <React.Fragment key={st.code}>
                  <span className="rounded-md border border-stone-300 bg-stone-100 px-2.5 py-1 font-semibold text-[#171412]">
                    {st.stepNumber}. {st.titleAr}
                  </span>
                  {i < PRODUCTION_STATIONS_5.length - 1 && (
                    <span className="text-stone-400">←</span>
                  )}
                </React.Fragment>
              ))}
              <span className="text-stone-400">←</span>
              <span className="rounded-md border border-[#0E6B4E]/40 bg-emerald-50 px-2.5 py-1 font-bold text-[#0E6B4E]">
                6. فحص الجودة النهائي (شرط الجاهزية)
              </span>
            </div>
          </div>

          {/* Door Units Table */}
          <div>
            <h3 className="mb-2 text-sm font-bold text-[#171412]">
              قائمة وحدات الأبواب المشمولة ({workOrder.units.length} باب) — لقطة المواصفات المعتمدة
            </h3>
            <div className="overflow-x-auto rounded-xl border border-stone-300">
              <table className="w-full text-right text-xs">
                <thead className="bg-stone-100 text-stone-700">
                  <tr>
                    <th className="px-2.5 py-2">معاينة</th>
                    <th className="px-2.5 py-2">رمز الباب</th>
                    <th className="px-2.5 py-2">الدفعة</th>
                    <th className="px-2.5 py-2">الموديل واللون</th>
                    <th className="px-2.5 py-2">المقاسات (مم)</th>
                    <th className="px-2.5 py-2">الفتح / القفل / الحلق</th>
                    <th className="px-2.5 py-2">نسخة المواصفة</th>
                    <th className="px-2.5 py-2">المحطة الحالية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {workOrder.units.map((u) => (
                    <tr key={u.id} className="align-middle">
                      <td className="px-2.5 py-2">
                        <DoorMiniPreview
                          modelCode={u.modelCode}
                          colorCode={u.colorCode}
                          size="sm"
                        />
                      </td>
                      <td className="px-2.5 py-2 font-mono font-bold text-[#171412]">
                        {u.doorCode}
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px] text-stone-600">
                        {u.batchCode ?? "موحدة"}
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="font-semibold">{u.modelCode}</div>
                        <div className="text-[11px] text-stone-600">{u.colorNameAr}</div>
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {u.widthMm} × {u.heightMm}
                        <div className="text-[10px] text-stone-500">
                          جدار {u.wallThicknessMm} مم
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-[11px]">
                        <div>{u.swingAr}</div>
                        <div className="text-stone-600">{u.lockAr}</div>
                        <div className="text-stone-500">{u.frameAr}</div>
                      </td>
                      <td className="px-2.5 py-2 font-mono font-semibold">
                        {u.approvedSpecRevision}
                      </td>
                      <td className="px-2.5 py-2 text-[11px] font-semibold">
                        {STATION_LABEL_MAP[u.currentStation]}
                        {u.isHeld && (
                          <div className="text-amber-700">موقوف</div>
                        )}
                        {u.isRework && (
                          <div className="text-rose-700">إعادة عمل</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Operational BOM Summary (Quantities ONLY — zero prices!) */}
          <div>
            <h3 className="mb-2 text-sm font-bold text-[#171412]">
              ملخص كميات المواد المرجعية (BOM Snapshot — كميات تشغيلية فقط)
            </h3>
            <div className="overflow-x-auto rounded-xl border border-stone-300">
              <table className="w-full text-right text-xs">
                <thead className="bg-stone-100 text-stone-700">
                  <tr>
                    <th className="px-3 py-2">رمز المادة</th>
                    <th className="px-3 py-2">وصف المادة</th>
                    <th className="px-3 py-2">المطلوب</th>
                    <th className="px-3 py-2">سياسة الهالك</th>
                    <th className="px-3 py-2">المحجوز</th>
                    <th className="px-3 py-2">المصروف فعلياً</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {workOrder.materialRequirements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2 font-mono text-[11px]">{m.materialCode}</td>
                      <td className="px-3 py-2 font-semibold">{m.materialNameAr}</td>
                      <td className="px-3 py-2 font-mono font-bold">
                        {m.requiredQty} {m.unitAr}
                      </td>
                      <td className="px-3 py-2 text-stone-600">{m.wastePolicyAr}</td>
                      <td className="px-3 py-2 font-mono">{m.reservedQty}</td>
                      <td className="px-3 py-2 font-mono font-semibold text-[#0E6B4E]">
                        {m.issuedQty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {safeNotes && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs">
              <span className="font-bold text-[#171412]">ملاحظات وتعليمات التصنيع: </span>
              <span className="text-stone-700">{safeNotes}</span>
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-3 gap-4 border-t border-stone-300 pt-5 text-center text-xs">
            <div className="space-y-6">
              <div className="font-semibold text-stone-700">توقيع مدير الإنتاج (الإطلاق)</div>
              <div className="mx-auto w-36 border-b border-dashed border-stone-400" />
            </div>
            <div className="space-y-6">
              <div className="font-semibold text-stone-700">توقيع مسؤول المستودع (الصرف)</div>
              <div className="mx-auto w-36 border-b border-dashed border-stone-400" />
            </div>
            <div className="space-y-6">
              <div className="font-semibold text-stone-700">توقيع مسؤول الجودة (الاعتماد)</div>
              <div className="mx-auto w-36 border-b border-dashed border-stone-400" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
