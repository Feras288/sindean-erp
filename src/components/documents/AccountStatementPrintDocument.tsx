"use client";

import { CPQ_COLORS, CPQ_MODELS, formatSarFromHalala } from "@/domain/cpq/config";
import {
  HISTORICAL_WATERMARK_AR,
  NON_ZATCA_STATEMENT_NOTICE_AR,
} from "@/domain/documents/config";
import type {
  DocumentApprovedSnapshot,
  DocumentOrderDto,
} from "@/domain/documents/types";

interface AccountStatementPrintDocumentProps {
  order: DocumentOrderDto;
  snapshot: DocumentApprovedSnapshot;
}

function formatDateShort(iso: string | null): string {
  if (!iso) return "—";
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

export function AccountStatementPrintDocument({
  order,
  snapshot,
}: AccountStatementPrintDocumentProps) {
  const stmt = order.accountStatement;

  if (stmt.redactedForRole) {
    return (
      <div
        data-testid="statement-role-restricted"
        className="mx-auto max-w-2xl rounded-xl border-2 border-amber-500 bg-amber-50 p-6 text-center text-amber-950"
        dir="rtl"
      >
        <h3 className="text-lg font-black">
          البيانات المالية وكشف الحساب غير متاحة للدور الحالي
        </h3>
        <p className="mt-2 text-sm">
          تم حجب تفاصيل الأسعار والدفعات على مستوى الخادم لحماية المعلومات التجارية. بدّل
          الدور إلى مدير المصنع أو منسق الطلبات أو مسؤول المالية لاستعراض كشف الحساب.
        </p>
      </div>
    );
  }

  return (
    <article
      data-testid="account-statement-document"
      className="sindean-print-a4 relative mx-auto w-full max-w-[210mm] rounded-lg border border-stone-300 bg-white p-6 text-black shadow-lg sm:p-8"
      dir="rtl"
    >
      <style>{`@media print { @page { size: A4 portrait; margin: 10mm; } }`}</style>

      {/* Historical Snapshot Warning if viewing R00/R01 */}
      {snapshot.isHistorical ? (
        <div
          data-testid="historical-watermark-banner"
          className="mb-4 rounded-md border-2 border-dashed border-amber-800 bg-amber-50 px-4 py-2 text-center text-xs font-bold text-amber-950"
        >
          ⚠ {HISTORICAL_WATERMARK_AR} — كشف الحساب التجاري يعكس دائماً التسوية المالية
          المعتمدة السارية للطلب ({stmt.specVersion}) ولا يعتمد أسعار مسودات غير معتمدة.
        </div>
      ) : null}

      {/* Scenario 9 Missing Financial Data Guard */}
      {!stmt.isComplete && stmt.missingWarningAr ? (
        <div
          data-testid="incomplete-financial-banner"
          className="mb-4 rounded-md border-2 border-rose-700 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-950"
        >
          ⛔ {stmt.missingWarningAr}
        </div>
      ) : null}

      {/* Header (NO fake ZATCA QR!) */}
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b-2 border-black pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-block border-2 border-black px-2 py-0.5 font-mono text-xs font-black tracking-widest">
              SINDEAN
            </span>
            <span className="text-sm font-extrabold">{order.factoryNameAr}</span>
          </div>
          <p className="text-[11px] text-neutral-700">{order.factoryCityAr}</p>
          <h2 className="pt-1 text-2xl font-black text-black">كشف حساب طلب</h2>
          <p className="font-mono text-xs font-semibold text-neutral-700" dir="ltr">
            CUSTOMER ACCOUNT STATEMENT • {stmt.statementCode}
          </p>
        </div>

        <div className="rounded border-2 border-black bg-stone-50 px-3 py-2 text-xs">
          <p className="font-black text-black">مستند تجاري (غير ضريبي)</p>
          <p className="mt-0.5 text-[10.5px] text-neutral-700">
            نسخة المواصفات التجارية:{" "}
            <strong className="font-mono" dir="ltr">
              {stmt.specVersion}
            </strong>
          </p>
          <p className="text-[10.5px] text-neutral-700">
            تاريخ الإصدار: <strong>{formatDateShort(stmt.issuedAt)}</strong>
          </p>
        </div>
      </header>

      {/* Prominent Non-ZATCA Honesty Notice (Section 12) */}
      <div
        data-testid="non-zatca-notice"
        className="sindean-keep-together mb-5 rounded border-2 border-black bg-stone-100 px-3.5 py-2.5 text-xs font-bold text-black"
      >
        ℹ تنويه نظامي: {NON_ZATCA_STATEMENT_NOTICE_AR}
      </div>

      {/* Customer & Order Meta */}
      <section className="sindean-keep-together mb-5 grid grid-cols-2 gap-2.5 rounded border border-neutral-400 bg-stone-50/60 p-3 text-xs sm:grid-cols-4">
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">رقم الطلب</p>
          <p className="font-mono text-sm font-black text-black" dir="ltr">
            {order.orderCode}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">العميل</p>
          <p className="font-bold text-black">{order.customer.name}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">المدينة / العنوان</p>
          <p className="font-semibold text-black">
            {order.customer.city} — {order.customer.address}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">الموزع / المندوب</p>
          <p className="font-semibold text-black">
            {order.distributorName} ({order.salesRepName})
          </p>
        </div>
      </section>

      {/* Approved Line Items Table */}
      <section className="mb-5">
        <h3 className="sindean-section-heading mb-2 border-r-4 border-black pr-2 text-sm font-black text-black">
          بنود الطلب وفق اللقطة التجارية المعتمدة ({stmt.specVersion})
        </h3>

        <div className="overflow-x-auto">
          <table className="sindean-print-table w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-stone-100 text-right font-extrabold text-black">
                <th className="border border-black px-2 py-2">البند</th>
                <th className="border border-black px-2 py-2">وصف الباب</th>
                <th className="border border-black px-2 py-2">الموديل</th>
                <th className="border border-black px-2 py-2 text-center">المقاس (مم)</th>
                <th className="border border-black px-2 py-2 text-center">الكمية</th>
                <th className="border border-black px-2 py-2 text-left">سعر الوحدة</th>
                <th className="border border-black px-2 py-2 text-left">الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {stmt.lines.map((line) => {
                const cfg = line.configuration;
                const modelMeta = CPQ_MODELS[cfg.model];
                const colorMeta = CPQ_COLORS[cfg.color];
                return (
                  <tr key={line.lineId}>
                    <td className="border border-black px-2 py-2 font-mono font-bold">
                      {line.lineId}
                    </td>
                    <td className="border border-black px-2 py-2">
                      <span className="font-bold">
                        باب WPC {modelMeta.nameAr} — {colorMeta.nameAr}
                      </span>
                      <span className="block text-[10px] text-neutral-700">
                        {line.locationNote}
                      </span>
                    </td>
                    <td className="border border-black px-2 py-2 font-mono font-bold" dir="ltr">
                      {cfg.model}
                    </td>
                    <td className="border border-black px-2 py-2 text-center font-mono" dir="ltr">
                      {cfg.openingWidthMm}×{cfg.openingHeightMm}×{cfg.wallThicknessMm}
                    </td>
                    <td className="border border-black px-2 py-2 text-center font-mono font-bold">
                      {line.quantity}
                    </td>
                    <td className="border border-black px-2 py-2 text-left font-mono" dir="ltr">
                      {formatSarFromHalala(line.unitTotalHalala)}
                    </td>
                    <td className="border border-black px-2 py-2 text-left font-mono font-bold" dir="ltr">
                      {formatSarFromHalala(line.lineTotalHalala)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Financial Totals Box (Exact Halala Arithmetic) */}
      <section className="sindean-keep-together mb-5 flex justify-end">
        <div className="w-full max-w-sm rounded border-2 border-black bg-stone-50 p-3.5 text-xs">
          <div className="flex items-center justify-between border-b border-neutral-300 py-1.5">
            <span>إجمالي البنود قبل الضريبة:</span>
            <strong className="font-mono" dir="ltr">
              {formatSarFromHalala(stmt.subtotalHalala)}
            </strong>
          </div>
          <div className="flex items-center justify-between border-b border-neutral-300 py-1.5">
            <span>ضريبة القيمة المضافة ({Math.round(stmt.vatRate * 100)}% تقديرية):</span>
            <strong className="font-mono" dir="ltr">
              {formatSarFromHalala(stmt.vatHalala)}
            </strong>
          </div>
          <div className="flex items-center justify-between border-b-2 border-black py-2 text-sm font-black">
            <span>إجمالي الطلب شامل الضريبة:</span>
            <strong className="font-mono" dir="ltr">
              {formatSarFromHalala(stmt.grandTotalHalala)}
            </strong>
          </div>
          <div className="flex items-center justify-between border-b border-neutral-300 py-1.5 text-emerald-950">
            <span>مجموع الدفعات المؤكد استلامها فقط:</span>
            <strong className="font-mono" dir="ltr">
              − {formatSarFromHalala(stmt.confirmedPaidHalala)}
            </strong>
          </div>
          <div
            data-testid="statement-unpaid-balance"
            className="mt-1 flex items-center justify-between rounded bg-black px-2.5 py-2 text-sm font-black text-white"
          >
            <span>الرصيد غير المسدد المؤكد:</span>
            <span className="font-mono" dir="ltr">
              {stmt.isComplete
                ? formatSarFromHalala(stmt.unpaidBalanceHalala)
                : "غير مؤكد (بيانات ناقصة)"}
            </span>
          </div>
          {stmt.pendingPaidHalala > 0 ? (
            <p className="mt-2 text-[10.5px] font-semibold text-neutral-800">
              * توجد دفعات معلقة بانتظار التحقق بقيمة{" "}
              <strong className="font-mono" dir="ltr">
                {formatSarFromHalala(stmt.pendingPaidHalala)}
              </strong>{" "}
              ولم تُخصم من الرصيد غير المسدد أعلاه.
            </p>
          ) : null}
        </div>
      </section>

      {/* Confirmed Payments Table */}
      <section className="sindean-keep-together mb-4">
        <h3 className="sindean-section-heading mb-2 border-r-4 border-black pr-2 text-sm font-black text-black">
          سجل الدفعات المؤكد استلامها ({stmt.confirmedPayments.length})
        </h3>
        {stmt.confirmedPayments.length > 0 ? (
          <table className="sindean-print-table w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-stone-100 text-right font-extrabold">
                <th className="border border-black px-2 py-1.5">مرجع الدفعة</th>
                <th className="border border-black px-2 py-1.5">تاريخ التسجيل</th>
                <th className="border border-black px-2 py-1.5">طريقة الدفع</th>
                <th className="border border-black px-2 py-1.5">الحالة وتاريخ التأكيد</th>
                <th className="border border-black px-2 py-1.5 text-left">المبلغ المؤكد</th>
              </tr>
            </thead>
            <tbody>
              {stmt.confirmedPayments.map((pay) => (
                <tr key={pay.paymentRef}>
                  <td className="border border-black px-2 py-1.5 font-mono font-bold" dir="ltr">
                    {pay.paymentRef}
                  </td>
                  <td className="border border-black px-2 py-1.5">
                    {formatDateShort(pay.recordedAt)}
                  </td>
                  <td className="border border-black px-2 py-1.5">{pay.methodLabelAr}</td>
                  <td className="border border-black px-2 py-1.5">
                    مؤكدة الاستلام ({formatDateShort(pay.confirmedAt)})
                  </td>
                  <td className="border border-black px-2 py-1.5 text-left font-mono font-black" dir="ltr">
                    {formatSarFromHalala(pay.amountHalala)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="rounded border border-neutral-400 p-2.5 text-xs text-neutral-700">
            لا توجد دفعات مؤكدة الاستلام مسجلة على هذا الطلب حتى الآن.
          </p>
        )}
      </section>

      {/* Pending Verification Payments — STRICTLY SEPARATE (Section 12) */}
      <section
        data-testid="pending-payments-section"
        className="sindean-keep-together mb-4 rounded border-2 border-dashed border-black p-3"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-black text-black">
            الدفعات المعلقة بانتظار التحقق ({stmt.pendingPayments.length}) — لا تُخصم من الرصيد
          </h3>
          <span className="text-[10.5px] font-bold text-neutral-800">
            النقد مع المندوب لا يُعد مستلماً حتى تؤكد الجهة المخولة استلامه.
          </span>
        </div>
        {stmt.pendingPayments.length > 0 ? (
          <table className="sindean-print-table w-full border-collapse border border-neutral-700 text-[11px]">
            <thead>
              <tr className="bg-stone-100 text-right font-bold">
                <th className="border border-neutral-700 px-2 py-1.5">مرجع الدفعة</th>
                <th className="border border-neutral-700 px-2 py-1.5">التاريخ</th>
                <th className="border border-neutral-700 px-2 py-1.5">طريقة الدفع</th>
                <th className="border border-neutral-700 px-2 py-1.5">حالة التحقق</th>
                <th className="border border-neutral-700 px-2 py-1.5 text-left">المبلغ (غير مخصوم)</th>
              </tr>
            </thead>
            <tbody>
              {stmt.pendingPayments.map((pay) => (
                <tr key={pay.paymentRef}>
                  <td className="border border-neutral-700 px-2 py-1.5 font-mono font-bold" dir="ltr">
                    {pay.paymentRef}
                  </td>
                  <td className="border border-neutral-700 px-2 py-1.5">
                    {formatDateShort(pay.recordedAt)}
                  </td>
                  <td className="border border-neutral-700 px-2 py-1.5">{pay.methodLabelAr}</td>
                  <td className="border border-neutral-700 px-2 py-1.5 font-bold">
                    بانتظار التحقق — غير مؤكدة
                  </td>
                  <td className="border border-neutral-700 px-2 py-1.5 text-left font-mono font-bold" dir="ltr">
                    {formatSarFromHalala(pay.amountHalala)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-xs text-neutral-700">لا توجد دفعات معلقة بانتظار التحقق.</p>
        )}
      </section>

      <footer className="sindean-keep-together border-t border-black pt-2 text-center text-[10px] text-neutral-700">
        الرصيد غير المسدد = إجمالي الطلب شامل الضريبة − مجموع الدفعات المؤكدة فقط • كشف حساب
        داخلي لمتابعة السداد وليس فاتورة ضريبية إلكترونية (ZATCA).
      </footer>
    </article>
  );
}
