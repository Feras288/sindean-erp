"use client";

import {
  HISTORICAL_WATERMARK_AR,
  MATERIAL_ISSUE_DISCLAIMER_AR,
} from "@/domain/documents/config";
import type {
  DocumentApprovedSnapshot,
  DocumentOrderDto,
} from "@/domain/documents/types";

interface MaterialIssuePrintDocumentProps {
  order: DocumentOrderDto;
  snapshot: DocumentApprovedSnapshot;
}

function formatDateShort(iso: string): string {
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

export function MaterialIssuePrintDocument({
  order,
  snapshot,
}: MaterialIssuePrintDocumentProps) {
  const issue = snapshot.materialIssue;
  const shortageItems = issue.items.filter((i) => i.shortageQty > 0);

  if (!order.completeness.hasMaterialData || issue.items.length === 0) {
    return (
      <div
        data-testid="missing-material-data-guard"
        className="mx-auto max-w-2xl rounded-xl border-2 border-rose-500 bg-rose-50 p-6 text-center text-rose-950"
        dir="rtl"
      >
        <h3 className="text-lg font-black">
          لا تتوفر قائمة مواد (BOM) معتمدة لإصدار أمر صرف مواد
        </h3>
        <p className="mt-2 text-sm">
          يتطلب أمر صرف المواد مواصفات معتمدة وبنوداً مكتملة لاحتساب الكميات الأساسية ونسب
          الهالك بدقة دون افتراض أرقام ثابتة.
        </p>
      </div>
    );
  }

  return (
    <article
      data-testid="material-issue-document"
      className="sindean-print-a4 relative mx-auto w-full max-w-[210mm] rounded-lg border border-stone-300 bg-white p-6 text-black shadow-lg sm:p-8"
      dir="rtl"
    >
      <style>{`@media print { @page { size: A4 portrait; margin: 10mm; } }`}</style>

      {/* Historical Snapshot Preservation Notice */}
      {snapshot.isHistorical ? (
        <div
          data-testid="historical-watermark-banner"
          className="mb-4 rounded-md border-2 border-dashed border-amber-800 bg-amber-50 px-4 py-2.5 text-center text-xs font-bold text-amber-950"
        >
          ⚠ {HISTORICAL_WATERMARK_AR} — أمر الصرف التاريخي ({issue.issueCode}) محفوظ
          ببياناته الأصلية للنسخة {snapshot.specVersion} / {snapshot.revisionCode} ولم يُعد
          كتابته تلقائياً.
        </div>
      ) : null}

      {/* Header */}
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b-2 border-black pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-block border-2 border-black px-2 py-0.5 font-mono text-xs font-black tracking-widest">
              SINDEAN
            </span>
            <span className="text-sm font-extrabold">{order.factoryNameAr}</span>
          </div>
          <p className="text-[11px] text-neutral-700">{order.factoryCityAr}</p>
          <h2 className="pt-1 text-2xl font-black text-black">أمر صرف مواد خام</h2>
          <p className="font-mono text-xs font-semibold text-neutral-700" dir="ltr">
            MATERIAL ISSUE ORDER • {issue.issueCode}
          </p>
        </div>

        <div className="rounded border-2 border-black bg-stone-50 px-3 py-2 text-left sm:min-w-[200px]">
          <p className="text-[10px] font-semibold text-neutral-600">حالة أمر الصرف</p>
          <p className="text-xs font-black text-black">{issue.statusLabelAr}</p>
          <p className="mt-1 font-mono text-[10.5px] font-bold text-neutral-800" dir="ltr">
            {issue.specVersion} / {issue.sourceRevisionCode}
          </p>
        </div>
      </header>

      {/* Issue Metadata */}
      <section className="sindean-keep-together mb-5 grid grid-cols-2 gap-2.5 rounded border border-neutral-400 bg-stone-50/60 p-3 text-xs sm:grid-cols-3">
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">رقم أمر الصرف</p>
          <p className="font-mono font-black text-black" dir="ltr">
            {issue.issueCode}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">رقم الطلب المرجعي</p>
          <p className="font-mono font-black text-black" dir="ltr">
            {order.orderCode}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">تاريخ إصدار المستند</p>
          <p className="font-bold text-black">{formatDateShort(issue.issuedAt)}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">مصدر المواصفات (BOM)</p>
          <p className="font-bold text-black">
            {snapshot.badgeLabelAr} ({snapshot.doors.length} باباً)
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">الجهة الطالبة</p>
          <p className="font-bold text-black">{issue.requesterAr}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold text-neutral-600">المستودع / جهة الصرف</p>
          <p className="font-bold text-black">{issue.warehouseAr}</p>
        </div>
      </section>

      {/* Shortage Callout whenever any material has shortage > 0 */}
      {shortageItems.length > 0 ? (
        <section
          data-testid="material-shortage-callout"
          className="sindean-keep-together mb-5 rounded border-2 border-black bg-rose-50/80 p-3 text-xs"
        >
          <p className="font-black text-black">
            ⚠ تنبيه عجز مخزني مرصود ({shortageItems.length} مادة تتطلب استكمالاً قبل إغلاق
            الصرف)
          </p>
          <ul className="mt-1.5 space-y-1">
            {shortageItems.map((item) => (
              <li key={item.materialCode} className="text-[11px] text-black">
                • <strong>{item.nameAr}</strong> ({item.materialCode}): إجمالي الاحتياج{" "}
                <strong>
                  {item.totalRequired} {item.unitAr}
                </strong>{" "}
                | المخصص/المتاح{" "}
                <strong>
                  {item.allocatedQty} {item.unitAr}
                </strong>{" "}
                | النقص{" "}
                <strong className="underline">
                  {item.shortageQty} {item.unitAr}
                </strong>{" "}
                — {item.resolutionNoteAr}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* BOM Materials Table */}
      <section className="mb-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="sindean-section-heading border-r-4 border-black pr-2 text-sm font-black text-black">
            جدول احتياجات المواد والهالك والمخصص للصرف
          </h3>
          <span className="font-mono text-[10.5px] font-bold text-neutral-700">
            إجمالي الاحتياج = الكمية الأساسية + الهالك
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="sindean-print-table w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-stone-100 text-right font-extrabold text-black">
                <th className="border border-black px-2 py-2">رمز المادة</th>
                <th className="border border-black px-2 py-2">اسم المادة</th>
                <th className="border border-black px-1.5 py-2 text-center">الوحدة</th>
                <th className="border border-black px-1.5 py-2 text-center">الأساسية</th>
                <th className="border border-black px-1.5 py-2 text-center">الهالك %</th>
                <th className="border border-black px-1.5 py-2 text-center">كمية الهالك</th>
                <th className="border border-black px-1.5 py-2 text-center">إجمالي الاحتياج</th>
                <th className="border border-black px-1.5 py-2 text-center">المخصص</th>
                <th className="border border-black px-1.5 py-2 text-center">المصروف</th>
                <th className="border border-black px-1.5 py-2 text-center">النقص</th>
              </tr>
            </thead>
            <tbody>
              {issue.items.map((item) => (
                <tr
                  key={item.materialCode}
                  data-testid={`material-row-${item.materialCode}`}
                  className={item.shortageQty > 0 ? "bg-rose-50/70 font-bold" : ""}
                >
                  <td className="border border-black px-2 py-2 font-mono text-[10.5px] font-bold" dir="ltr">
                    {item.materialCode}
                  </td>
                  <td className="border border-black px-2 py-2">
                    <div className="font-bold text-black">{item.nameAr}</div>
                    <div className="text-[9.5px] font-normal text-neutral-700">
                      {item.resolutionNoteAr}
                    </div>
                  </td>
                  <td className="border border-black px-1.5 py-2 text-center">
                    {item.unitAr}
                  </td>
                  <td className="border border-black px-1.5 py-2 text-center font-mono">
                    {item.baseQty}
                  </td>
                  <td className="border border-black px-1.5 py-2 text-center font-mono">
                    {Math.round(item.wasteRate * 100)}%
                  </td>
                  <td className="border border-black px-1.5 py-2 text-center font-mono">
                    {item.wasteQty}
                  </td>
                  <td className="border border-black px-1.5 py-2 text-center font-mono text-xs font-black">
                    {item.totalRequired}
                  </td>
                  <td className="border border-black px-1.5 py-2 text-center font-mono">
                    {item.allocatedQty}
                  </td>
                  <td className="border border-black px-1.5 py-2 text-center font-mono">
                    {item.issuedQty}
                  </td>
                  <td className="border border-black px-1.5 py-2 text-center font-mono font-black">
                    {item.shortageQty > 0 ? (
                      <span className="rounded border border-black bg-white px-1.5 py-0.5">
                        {item.shortageQty}
                      </span>
                    ) : (
                      "0"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mandatory Non-Deduction Disclaimer (Section 10 & 11) */}
      <div
        data-testid="material-issue-disclaimer"
        className="sindean-keep-together mb-5 rounded border-2 border-black bg-stone-100 px-4 py-2.5 text-center text-xs font-extrabold text-black"
      >
        {MATERIAL_ISSUE_DISCLAIMER_AR}
        <span className="mt-0.5 block text-[10.5px] font-normal text-neutral-800">
          إنشاء أمر الصرف أو طباعته لا يخصم الرصيد المخزني تلقائياً، ولا يثبت تسليم المواد إلا
          بتوقيع أمين المستودع والمستلم وتوثيق حركة الصرف الفعلية.
        </span>
      </div>

      {/* Blank Signature & Handover Blocks (ZERO fake electronic signatures!) */}
      <footer className="sindean-keep-together grid grid-cols-1 gap-4 pt-1 text-xs sm:grid-cols-2">
        <div className="rounded border-2 border-black p-3.5">
          <h4 className="mb-3 border-b border-black pb-1 text-sm font-black text-black">
            اعتماد أمين المستودع
          </h4>
          <div className="space-y-2.5 text-[11.5px]">
            <p>الاسم الكامل: _________________________________</p>
            <p>التوقيع: ______________________________________</p>
            <p>التاريخ: ____ / ____ / 202__ م &nbsp;&nbsp; الوقت: ____ : ____</p>
            <p>مرجع حركة الصرف المخزنية: _____________________</p>
          </div>
        </div>

        <div className="rounded border-2 border-black p-3.5">
          <h4 className="mb-3 border-b border-black pb-1 text-sm font-black text-black">
            تأكيد مستلم المواد (الإنتاج)
          </h4>
          <div className="space-y-2.5 text-[11.5px]">
            <p>الاسم الكامل: _________________________________</p>
            <p>القسم / المحطة: ________________________________</p>
            <p>التوقيع: ______________________________________</p>
            <p>التاريخ: ____ / ____ / 202__ م</p>
          </div>
        </div>
      </footer>
    </article>
  );
}
