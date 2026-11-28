"use client";

import {
  HISTORICAL_WATERMARK_AR,
  LABEL_SIZE_PRESETS,
} from "@/domain/documents/config";
import type {
  DocumentApprovedSnapshot,
  DocumentOrderDto,
  LabelInstance,
  LabelPrintPlan,
} from "@/domain/documents/types";

interface QrLabelsPrintDocumentProps {
  order: DocumentOrderDto;
  snapshot: DocumentApprovedSnapshot;
  plan: LabelPrintPlan;
  onInspectQr?: (payload: string, titleAr: string, svg: string | null) => void;
}

function SingleDoorQrLabel({
  instance,
  orderCode,
  sizeKey,
  isHistorical,
  onInspectQr,
}: {
  instance: LabelInstance;
  orderCode: string;
  sizeKey: LabelPrintPlan["sizeKey"];
  isHistorical: boolean;
  onInspectQr?: (payload: string, titleAr: string, svg: string | null) => void;
}) {
  const preset = LABEL_SIZE_PRESETS[sizeKey];
  const { door } = instance;
  const openDirAr = `${door.hingeSide === "right" ? "يمين" : "يسار"}•${
    door.swingDirection === "push" ? "دفع" : "سحب"
  }`;

  return (
    <div
      data-testid={`qr-label-card-${door.doorId}`}
      data-label-size={sizeKey}
      style={{
        width: `${preset.widthMm}mm`,
        height: `${preset.heightMm}mm`,
        padding: `${preset.paddingMm}mm`,
      }}
      className="sindean-keep-together relative box-border flex flex-row-reverse items-center justify-between gap-1.5 overflow-hidden rounded-[1.5mm] border border-black bg-white text-black"
      dir="rtl"
    >
      {/* Left side in RTL (placed via row-reverse): Crisp Real QR SVG with Quiet Zone */}
      <button
        type="button"
        onClick={() =>
          onInspectQr?.(
            door.qrPayload,
            `رمز QR للباب ${door.doorId} (${orderCode})`,
            door.qrSvg
          )
        }
        title={`فحص رمز QR: ${door.qrPayload}`}
        style={{
          width: `${preset.qrMm}mm`,
          height: `${preset.qrMm}mm`,
        }}
        className="shrink-0 cursor-pointer overflow-hidden border border-neutral-300 bg-white p-[0.5mm] transition hover:opacity-80"
      >
        {door.qrSvg ? (
          <div
            data-testid={`door-qr-svg-${door.doorId}`}
            className="h-full w-full"
            dangerouslySetInnerHTML={{ __html: door.qrSvg }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[6pt] text-neutral-600">
            QR غير متاح
          </div>
        )}
      </button>

      {/* Right side in RTL: Technical Door Traceability Info (ZERO sensitive PII/prices!) */}
      <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch overflow-hidden text-right">
        <div className="flex items-center justify-between gap-1 border-b border-black pb-[0.5mm]">
          <span
            style={{ fontSize: `${Math.max(5.5, preset.metaFontPt - 0.6)}pt` }}
            className="truncate font-black tracking-tight text-black"
          >
            سنديان SINDEAN
          </span>
          <span
            style={{ fontSize: `${Math.max(5.2, preset.metaFontPt - 0.9)}pt` }}
            className="shrink-0 rounded border border-black px-[1mm] font-mono font-bold"
            dir="ltr"
          >
            {door.specVersion}
            {isHistorical ? "*" : ""}
          </span>
        </div>

        {/* Ultra-Bold Door ID */}
        <div
          style={{ fontSize: `${preset.doorIdFontPt}pt`, lineHeight: 1.05 }}
          className="my-[0.5mm] truncate font-mono font-black tracking-tight text-black"
          dir="ltr"
        >
          {door.doorId}
        </div>

        {/* Essential Shop-Floor Specs */}
        <div
          style={{ fontSize: `${preset.metaFontPt}pt`, lineHeight: 1.25 }}
          className="space-y-[0.3mm] text-black"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="truncate font-mono font-bold" dir="ltr">
              {orderCode}
            </span>
            <span className="shrink-0 font-mono font-extrabold" dir="ltr">
              {door.modelCode}
            </span>
          </div>

          <div className="flex items-center justify-between gap-1 font-mono font-bold" dir="ltr">
            <span>
              {door.widthMm}×{door.heightMm}×{door.wallThicknessMm}mm
            </span>
          </div>

          <div className="flex items-center justify-between gap-1 truncate font-semibold">
            <span className="truncate">{door.colorNameAr}</span>
            <span className="shrink-0">{openDirAr}</span>
          </div>
        </div>

        {isHistorical ? (
          <div
            style={{ fontSize: `${Math.max(5, preset.metaFontPt - 1.2)}pt` }}
            className="truncate bg-black px-1 text-center font-bold text-white"
          >
            نسخة تاريخية — للأرشفة فقط
          </div>
        ) : instance.copiesTotal > 1 ? (
          <div
            style={{ fontSize: `${Math.max(5, preset.metaFontPt - 1.2)}pt` }}
            className="text-left font-mono text-neutral-700"
            dir="ltr"
          >
            Copy {instance.copyIndex}/{instance.copiesTotal}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function QrLabelsPrintDocument({
  order,
  snapshot,
  plan,
  onInspectQr,
}: QrLabelsPrintDocumentProps) {
  const preset = LABEL_SIZE_PRESETS[plan.sizeKey];

  // Scenario 9 Guard: Missing Door IDs -> NEVER fabricate fake traceability labels!
  if (!order.completeness.hasDoorIds || snapshot.doors.length === 0) {
    return (
      <div
        data-testid="missing-door-ids-guard"
        className="mx-auto max-w-2xl rounded-xl border-2 border-rose-500 bg-rose-50 p-6 text-center text-rose-950"
        dir="rtl"
      >
        <h3 className="text-lg font-black">
          لا تتوفر معرفات أبواب معتمدة لتوليد ملصقات QR
        </h3>
        <p className="mt-2 text-sm">
          الملف المستورد أو الطلب الحالي لا يحتوي على معرفات وحدات الأبواب (DR-...). لا
          يقوم مركز المستندات باختلاق ملصقات تتبع نهائية قبل اعتماد الطلب وتوليد المعرفات
          الرسمية من شاشة المراجعة والاعتماد.
        </p>
      </div>
    );
  }

  if (plan.totalLabels === 0) {
    return (
      <div
        data-testid="no-labels-selected-guard"
        className="mx-auto max-w-xl rounded-xl border border-amber-400 bg-amber-50 p-6 text-center text-amber-950"
        dir="rtl"
      >
        <h3 className="text-base font-bold">لم يتم تحديد أي باب لطباعة ملصقاته</h3>
        <p className="mt-1 text-sm">
          استخدم لوحة إعدادات الملصقات لاختيار باب واحد أو أكثر أو الضغط على «تحديد جميع
          الأبواب».
        </p>
      </div>
    );
  }

  return (
    <div data-testid="qr-labels-document" className="space-y-5" dir="rtl">
      {/* Dynamic real CSS @page size matching A4 sheet OR exact thermal mm dimensions */}
      <style>{`@media print { ${plan.atPageCss} }`}</style>

      {/* Screen-only informative header (hidden in print so labels stay pure!) */}
      <div className="no-print mx-auto max-w-[210mm] space-y-2">
        {snapshot.isHistorical ? (
          <div
            data-testid="historical-watermark-banner"
            className="rounded-lg border-2 border-dashed border-amber-700 bg-amber-50 px-4 py-2 text-center text-xs font-bold text-amber-950"
          >
            ⚠ {HISTORICAL_WATERMARK_AR} — الملصقات المعروضة تتبع النسخة التاريخية{" "}
            {snapshot.specVersion} / {snapshot.revisionCode}.
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-xs text-stone-800 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-stone-950">
              وضع الطباعة:{" "}
              {plan.printMode === "thermal_roll"
                ? "طابعة ملصقات حرارية (ملصق مستقل لكل صفحة)"
                : `ورق ملصقات A4 (${preset.a4Cols} أعمدة × ${preset.a4Rows} صفوف = ${preset.perA4Page} ملصق/صفحة)`}
            </span>
            <span className="rounded bg-stone-100 px-2 py-0.5 font-mono font-bold text-stone-900">
              {preset.shortLabelAr}
            </span>
          </div>
          <span className="font-bold text-[#0E6B4E]">
            إجمالي الملصقات للطباعة: {plan.totalLabels} ملصق ({plan.totalPages} صفحة)
          </span>
        </div>
      </div>

      {/* MODE 1: A4 Sticker Sheet (Multi-label grid computed from physical mm dimensions) */}
      {plan.printMode === "a4_sheet" ? (
        <div className="space-y-6">
          {plan.pages.map((pageInstances, pageIdx) => (
            <section
              key={`a4-page-${pageIdx}`}
              data-testid={`a4-label-page-${pageIdx + 1}`}
              style={{
                padding: `${preset.a4MarginMm}mm`,
              }}
              className="sindean-a4-label-page mx-auto box-border w-[210mm] min-h-[297mm] rounded-lg border border-stone-300 bg-white shadow-lg"
            >
              <div className="no-print mb-2 flex items-center justify-between border-b border-stone-200 pb-1.5 text-[11px] text-stone-500">
                <span>
                  صفحة ملصقات A4 رقم {pageIdx + 1} من {plan.totalPages} • الطلب{" "}
                  <strong className="font-mono text-stone-800">{order.orderCode}</strong>
                </span>
                <span className="font-mono">
                  {preset.widthMm}mm × {preset.heightMm}mm • {pageInstances.length} ملصقات
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${preset.a4Cols}, ${preset.widthMm}mm)`,
                  gap: `${preset.a4GapMm}mm`,
                  justifyContent: "center",
                }}
              >
                {pageInstances.map((inst) => (
                  <SingleDoorQrLabel
                    key={inst.instanceKey}
                    instance={inst}
                    orderCode={order.orderCode}
                    sizeKey={plan.sizeKey}
                    isHistorical={snapshot.isHistorical}
                    onInspectQr={onInspectQr}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        /* MODE 2: Thermal Label Printer (1 standalone physical mm label per page!) */
        <div
          data-testid="thermal-roll-container"
          className="flex flex-col items-center gap-4"
        >
          {plan.pages.map((pageInstances, pageIdx) => {
            const inst = pageInstances[0]!;
            return (
              <div
                key={inst.instanceKey}
                data-testid={`thermal-label-page-${pageIdx + 1}`}
                style={{
                  width: `${preset.widthMm}mm`,
                  height: `${preset.heightMm}mm`,
                }}
                className="sindean-thermal-page relative bg-white shadow-md"
              >
                <SingleDoorQrLabel
                  instance={inst}
                  orderCode={order.orderCode}
                  sizeKey={plan.sizeKey}
                  isHistorical={snapshot.isHistorical}
                  onInspectQr={onInspectQr}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
