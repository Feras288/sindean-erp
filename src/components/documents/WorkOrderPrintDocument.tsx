"use client";

import {
  CPQ_ARCHITRAVE_OPTIONS,
  CPQ_COLORS,
  CPQ_FRAME_OPTIONS,
  CPQ_LOCK_OPTIONS,
  CPQ_MODELS,
} from "@/domain/cpq/config";
import {
  DOCUMENT_5_STATIONS,
  DOCUMENT_INDEPENDENT_QC,
  HISTORICAL_WATERMARK_AR,
} from "@/domain/documents/config";
import type {
  DocumentApprovedSnapshot,
  DocumentOrderDto,
} from "@/domain/documents/types";
import { PrintDoorDiagramSvg } from "./PrintDoorDiagramSvg";

interface WorkOrderPrintDocumentProps {
  order: DocumentOrderDto;
  snapshot: DocumentApprovedSnapshot;
  selectedLineIds: string[];
  onInspectQr?: (payload: string, titleAr: string, svg: string | null) => void;
}

function formatDateShort(iso: string | null): string {
  if (!iso) return "غير محدد";
  try {
    return new Date(iso).toLocaleDateString("ar-SA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function WorkOrderPrintDocument({
  order,
  snapshot,
  selectedLineIds,
  onInspectQr,
}: WorkOrderPrintDocumentProps) {
  const activeLines =
    selectedLineIds.length > 0
      ? snapshot.lines.filter((l) => selectedLineIds.includes(l.lineId))
      : snapshot.lines;

  const isPartial =
    selectedLineIds.length > 0 && activeLines.length < snapshot.lines.length;

  const totalDisplayedDoors = activeLines.reduce(
    (sum, l) => sum + (l.doorIds.length > 0 ? l.doorIds.length : l.quantity),
    0
  );

  return (
    <article
      data-testid="work-order-document"
      className="sindean-print-a4 relative mx-auto w-full max-w-[210mm] rounded-lg border border-stone-300 bg-white p-6 text-black shadow-lg sm:p-8"
      dir="rtl"
    >
      {/* Dynamic A4 @page directive */}
      <style>{`@media print { @page { size: A4 portrait; margin: 10mm; } }`}</style>

      {/* Historical Snapshot Watermark & Top Banner (Section 6 / Scenario 7) */}
      {snapshot.isHistorical ? (
        <>
          <div
            data-testid="historical-watermark-banner"
            className="mb-4 rounded-md border-2 border-dashed border-amber-800 bg-amber-50 px-4 py-2.5 text-center font-bold text-amber-950"
          >
            ⚠ {HISTORICAL_WATERMARK_AR} — هذه النسخة ({snapshot.specVersion} /{" "}
            {snapshot.revisionCode}) محفوظة للأرشفة والمقارنة فقط، والمرجع الساري هو{" "}
            <span dir="ltr" className="font-mono">
              {order.currentSpecVersion}
            </span>
            .
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-[0.07]"
          >
            <span className="-rotate-25 select-none whitespace-nowrap border-4 border-black px-8 py-4 text-3xl font-black tracking-wide text-black">
              {HISTORICAL_WATERMARK_AR}
            </span>
          </div>
        </>
      ) : null}

      {/* Scenario 9 Missing Approved Specs Guard */}
      {!order.completeness.hasApprovedSpecs ? (
        <div
          data-testid="incomplete-specs-banner"
          className="mb-4 rounded-md border-2 border-rose-700 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-950"
        >
          ⛔ تعذر إصدار أمر تشغيل معتمد: الملف المستورد لا يتضمن لقطة مواصفات معتمدة. تُعرض
          البيانات التالية كمعاينة أولية غير صالحة للتشغيل حتى اعتماد الطلب رسمياً.
        </div>
      ) : null}

      {/* Partial Work Order Stamp (Section 16) */}
      {isPartial ? (
        <div
          data-testid="partial-work-order-stamp"
          className="mb-4 rounded-md border-2 border-black bg-stone-100 px-4 py-2 text-center text-xs font-extrabold text-black"
        >
          مستند جزئي — يعرض {activeLines.length} من أصل {snapshot.lines.length} بنود فقط (
          {totalDisplayedDoors} باباً)، ولا يمثل كامل بنود الطلب {order.orderCode}.
        </div>
      ) : null}

      {/* Document Header */}
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b-2 border-black pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-block border-2 border-black px-2 py-0.5 font-mono text-xs font-black tracking-widest">
              SINDEAN
            </span>
            <span className="text-sm font-extrabold">{order.factoryNameAr}</span>
          </div>
          <p className="text-[11px] text-neutral-700">{order.factoryCityAr}</p>
          <h2 className="pt-1 text-2xl font-black tracking-tight text-black">
            أمر تشغيل إنتاجي
          </h2>
          <p className="font-mono text-xs font-semibold text-neutral-700" dir="ltr">
            PRODUCTION WORK ORDER • {order.workOrderCode}
          </p>
          <div className="pt-1">
            <span
              data-testid="approved-snapshot-badge"
              className={`inline-block rounded border px-2.5 py-0.5 text-xs font-bold ${
                snapshot.isHistorical
                  ? "border-amber-800 bg-amber-100 text-amber-950"
                  : "border-black bg-stone-100 text-black"
              }`}
            >
              {snapshot.badgeLabelAr}
            </span>
          </div>
        </div>

        {/* Real Scannable Order QR Code (NO file://, NO sensitive PII/financials) */}
        <div className="flex flex-col items-center rounded border border-black bg-white p-2 text-center">
          <button
            type="button"
            onClick={() =>
              onInspectQr?.(
                order.orderQrPayload,
                `رمز QR للطلب ${order.orderCode}`,
                order.orderQrSvg
              )
            }
            title="فحص محتوى رمز QR للطلب"
            className="h-[24mm] w-[24mm] cursor-pointer overflow-hidden bg-white p-0.5 transition hover:opacity-80"
          >
            {order.orderQrSvg ? (
              <div
                data-testid="work-order-qr-svg"
                className="h-full w-full"
                dangerouslySetInnerHTML={{ __html: order.orderQrSvg }}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center border border-dashed border-neutral-500 text-[9px] text-neutral-600">
                QR غير متاح
              </div>
            )}
          </button>
          <span
            className="mt-1 font-mono text-[9px] font-bold tracking-tight text-black"
            dir="ltr"
          >
            {order.orderQrPayload}
          </span>
          <span className="text-[8.5px] text-neutral-600">
            معرف تقني داخلي للطلب
          </span>
        </div>
      </header>

      {/* Key Operational Metadata Grid */}
      <section className="sindean-keep-together mb-5 grid grid-cols-2 gap-2.5 rounded border border-neutral-400 bg-stone-50/60 p-3 text-xs sm:grid-cols-4">
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">رقم الطلب</p>
          <p className="font-mono text-sm font-black text-black" dir="ltr">
            {order.orderCode}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">رقم أمر التشغيل</p>
          <p className="font-mono text-sm font-bold text-black" dir="ltr">
            {order.workOrderCode}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">العميل</p>
          <p className="font-bold text-black">{order.customer.name}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">الموزع / المندوب</p>
          <p className="font-semibold text-black">
            {order.distributorName} • {order.salesRepName}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">تاريخ إنشاء الأمر</p>
          <p className="font-semibold text-black">{formatDateShort(order.createdAt)}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">موعد التسليم المخطط</p>
          <p className="font-bold text-black">
            {formatDateShort(order.plannedDeliveryAt)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">حالة الطلب / الأمر</p>
          <p className="font-bold text-black">{order.orderStatusLabelAr}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">البنود والأبواب</p>
          <p className="font-bold text-black">
            {activeLines.length} بنود • {totalDisplayedDoors} باباً
          </p>
        </div>
      </section>

      {/* Honest Work Order Release Status Notice */}
      <div className="sindean-keep-together mb-5 flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-400 px-3 py-2 text-[11px]">
        <div>
          <span className="font-bold text-black">حالة إطلاق أمر التشغيل: </span>
          <span>{order.workOrderStatusLabelAr}</span>
        </div>
        <span className="font-semibold text-neutral-700">
          الاعتماد: {snapshot.approvedBy} ({formatDateShort(snapshot.approvedAt)})
        </span>
      </div>

      {/* Door Lines & Individual Door IDs Table (NEVER collapses 12 doors into 3!) */}
      <section className="mb-5">
        <h3 className="sindean-section-heading mb-2 border-r-4 border-black pr-2 text-sm font-black text-black">
          جدول البنود والمواصفات المعتمدة ومعرفات الأبواب ({totalDisplayedDoors} باباً)
        </h3>

        <div className="overflow-x-auto">
          <table className="sindean-print-table w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-stone-100 text-right font-extrabold text-black">
                <th className="border border-black px-2 py-2">البند</th>
                <th className="border border-black px-2 py-2">الموديل واللون</th>
                <th className="border border-black px-2 py-2">الأبعاد (مم)</th>
                <th className="border border-black px-2 py-2">الفتح والملحقات</th>
                <th className="border border-black px-2 py-2 text-center">الكمية</th>
                <th className="border border-black px-2 py-2">معرفات الأبواب التابعة</th>
                <th className="border border-black px-2 py-2 text-center">رسم هندسي</th>
              </tr>
            </thead>
            <tbody>
              {activeLines.map((line) => {
                const cfg = line.configuration;
                const modelMeta = CPQ_MODELS[cfg.model];
                const colorMeta = CPQ_COLORS[cfg.color];
                const frameMeta = CPQ_FRAME_OPTIONS[cfg.frameOption];
                const archMeta = CPQ_ARCHITRAVE_OPTIONS[cfg.architraveOption];
                const lockMeta = CPQ_LOCK_OPTIONS[cfg.lockType];

                return (
                  <tr key={line.lineId} className="align-top">
                    <td className="border border-black px-2 py-2 font-mono font-black">
                      {line.lineId}
                      <div className="mt-1 font-sans text-[10px] font-normal text-neutral-700">
                        {line.locationNote}
                      </div>
                    </td>
                    <td className="border border-black px-2 py-2">
                      <p className="font-bold text-black">
                        {modelMeta.nameAr} ({cfg.model})
                      </p>
                      <p className="mt-0.5 text-neutral-800">
                        اللون: <strong>{colorMeta.nameAr}</strong>
                      </p>
                      {line.notes ? (
                        <p className="mt-1 border-t border-dotted border-neutral-400 pt-1 text-[10px] text-neutral-700">
                          {line.notes}
                        </p>
                      ) : null}
                    </td>
                    <td className="border border-black px-2 py-2 font-mono">
                      <div>العرض: {cfg.openingWidthMm} مم</div>
                      <div>الارتفاع: {cfg.openingHeightMm} مم</div>
                      <div>الجدار: {cfg.wallThicknessMm} مم</div>
                    </td>
                    <td className="border border-black px-2 py-2 text-[10.5px]">
                      <div>
                        الفتح:{" "}
                        <strong>
                          {cfg.hingeSide === "right" ? "مفصلات يمين" : "مفصلات يسار"} /{" "}
                          {cfg.swingDirection === "push" ? "دفع" : "سحب"}
                        </strong>
                      </div>
                      <div>الحلق: {frameMeta.nameAr}</div>
                      <div>البراويز: {archMeta.nameAr}</div>
                      <div>القفل: {lockMeta.nameAr}</div>
                    </td>
                    <td className="border border-black px-2 py-2 text-center font-mono text-sm font-black">
                      {line.quantity}
                    </td>
                    <td className="border border-black px-2 py-2">
                      {line.doorIds.length > 0 ? (
                        <div className="flex flex-wrap gap-1" dir="ltr">
                          {line.doorIds.map((doorId) => (
                            <span
                              key={doorId}
                              className="inline-block rounded border border-neutral-600 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-black"
                            >
                              {doorId}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[10px] font-bold text-rose-800">
                          معرفات الأبواب غير متوفرة بعد
                        </span>
                      )}
                    </td>
                    <td className="border border-black px-1.5 py-1.5 text-center">
                      <PrintDoorDiagramSvg configuration={cfg} compact />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5-Station Manufacturing Path + Independent Final Quality Check (NOT a 6th station!) */}
      <section className="sindean-keep-together mb-5">
        <h3 className="sindean-section-heading mb-2 border-r-4 border-black pr-2 text-sm font-black text-black">
          مسار التصنيع المرجعي (5 محطات إنتاج + فحص جودة نهائي مستقل)
        </h3>

        <div className="grid grid-cols-5 gap-1.5">
          {DOCUMENT_5_STATIONS.map((station) => (
            <div
              key={station.code}
              className="rounded border border-black bg-stone-50 p-2 text-center"
            >
              <div className="mx-auto mb-1 flex h-5 w-5 items-center justify-center rounded-full border border-black font-mono text-[10px] font-black">
                {station.step}
              </div>
              <p className="text-xs font-extrabold text-black">{station.labelAr}</p>
              <p className="mt-0.5 font-mono text-[9.5px] text-neutral-700">
                مرجعي: {station.refMinutes} د/باب
              </p>
              <div className="mt-2 border-t border-dashed border-neutral-400 pt-1 text-[9px] text-neutral-600">
                تأشير المشرف: ______
              </div>
            </div>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded border-2 border-black bg-white px-3 py-2 text-xs">
          <div>
            <span className="font-black text-black">
              ✓ {DOCUMENT_INDEPENDENT_QC.labelAr}:{" "}
            </span>
            <span className="text-neutral-800">{DOCUMENT_INDEPENDENT_QC.noteAr}</span>
          </div>
          <span className="font-mono text-[10px] font-bold">
            فاحص الجودة: _______________ | النتيجة: [ ] مجتاز [ ] إعادة عمل
          </span>
        </div>
      </section>

      {/* Operational Notes & Blank Manual Sign-Off (ZERO fake digital signatures!) */}
      <footer className="sindean-keep-together border-t-2 border-black pt-3 text-xs">
        <div className="mb-3 rounded border border-neutral-400 p-2.5">
          <p className="text-[10.5px] font-bold text-black">ملاحظات التشغيل والورشة:</p>
          <div className="mt-4 border-b border-dotted border-neutral-400" />
          <div className="mt-4 border-b border-dotted border-neutral-400" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="rounded border border-neutral-500 p-2.5">
            <p className="font-extrabold text-black">مسؤول إعداد أمر التشغيل</p>
            <p className="mt-2 text-[11px]">الاسم: ___________________________</p>
            <p className="mt-2 text-[11px]">التوقيع: _______________ التاريخ: ____/____</p>
          </div>
          <div className="rounded border border-neutral-500 p-2.5">
            <p className="font-extrabold text-black">مسؤول مراجعة المستند</p>
            <p className="mt-2 text-[11px]">الاسم: ___________________________</p>
            <p className="mt-2 text-[11px]">التوقيع: _______________ التاريخ: ____/____</p>
          </div>
        </div>

        <p className="mt-2.5 text-center text-[10px] text-neutral-700">
          ملاحظة تشغيلية: طباعة هذا المستند لا تُعد بدءاً أو إتماماً للتصنيع ولا تغني عن توثيق
          حركات المحطات في النظام. {order.isDemoData ? " • بيانات نموذج عرض سنديان" : ""}
        </p>
      </footer>
    </article>
  );
}
