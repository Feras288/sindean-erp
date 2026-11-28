"use client";

import React from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Clock,
  CreditCard,
  Factory,
  Save,
  Send,
  ShieldAlert,
} from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import type { Door5StationCode } from "@/domain/order-detail/types";
import {
  REVISION_DOOR_STATUS_META,
  REVISION_STATIONS_ORDERED,
} from "@/domain/revisions/config";
import type {
  DoorProcessingPlan,
  DoorTreatmentDecision,
  EngineeringRevisionDto,
  RevisionMaterialImpactSummary,
  RevisionPriceImpactSummary,
  RevisionProductionImpactSummary,
  RevisionRoleKey,
} from "@/domain/revisions/types";

interface Props {
  revision: EngineeringRevisionDto;
  role: RevisionRoleKey;
  priceImpact: RevisionPriceImpactSummary;
  materialImpact: RevisionMaterialImpactSummary;
  productionImpact: RevisionProductionImpactSummary;
  treatments: Record<string, DoorProcessingPlan>;
  canEditProductionPlans: boolean;
  canConfirmCustomerAck: boolean;
  darkMode: boolean;
  busy: boolean;
  onTreatmentChange: (doorId: string, patch: Partial<DoorProcessingPlan>) => void;
  onSaveProductionEval: (advanceToManager: boolean) => Promise<void>;
  onConfirmCustomerAck: () => Promise<void>;
}

export function RevisionImpactAnalysisPanel({
  revision,
  priceImpact,
  materialImpact,
  productionImpact,
  treatments,
  canEditProductionPlans,
  canConfirmCustomerAck,
  darkMode,
  busy,
  onTreatmentChange,
  onSaveProductionEval,
  onConfirmCustomerAck,
}: Props) {
  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  const stationName = (code: string) =>
    REVISION_STATIONS_ORDERED.find((s) => s.code === code)?.labelAr ?? code;

  const deltaColor =
    priceImpact.totalDeltaInclVatHalala > 0
      ? "text-amber-700 dark:text-amber-400"
      : priceImpact.totalDeltaInclVatHalala < 0
        ? "text-[#0E6B4E]"
        : "text-stone-500";

  return (
    <div className="space-y-4">
      {/* 1. Price Impact Panel */}
      <section
        data-testid="revision-price-impact"
        className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black">
            <CreditCard className="h-4 w-4 text-[#0E6B4E]" />
            <span>أثر المراجعة على السعر (للأبواب المتأثرة فقط)</span>
          </div>
          <span className="text-[11px] font-bold text-stone-500">
            أسعار تقديرية متوافقة مع محرك الشاشة 03
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">فرق البنود قبل الضريبة</div>
            <div dir="ltr" data-testid="price-subtotal-delta" className={`mt-1 font-mono text-sm font-black ${deltaColor}`}>
              {priceImpact.subtotalDeltaHalala > 0 ? "+" : ""}
              {formatSarFromHalala(priceImpact.subtotalDeltaHalala)}
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">فرق الضريبة (15%)</div>
            <div dir="ltr" className={`mt-1 font-mono text-sm font-black ${deltaColor}`}>
              {priceImpact.vatDeltaHalala > 0 ? "+" : ""}
              {formatSarFromHalala(priceImpact.vatDeltaHalala)}
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">صافي الفرق شامل الضريبة</div>
            <div dir="ltr" data-testid="price-total-delta" className={`mt-1 font-mono text-sm font-black ${deltaColor}`}>
              {priceImpact.totalDeltaInclVatHalala > 0 ? "+" : ""}
              {formatSarFromHalala(priceImpact.totalDeltaInclVatHalala)}
            </div>
          </div>
          <div className={`rounded-2xl border p-3 ${softBox}`}>
            <div className="text-[10.5px] text-stone-500">إجمالي الطلب المقترح</div>
            <div dir="ltr" className="mt-1 font-mono text-sm font-black">
              {formatSarFromHalala(priceImpact.orderTotalAfterHalala)}
            </div>
            <div className="text-[10px] text-stone-500">
              قبل المراجعة: {formatSarFromHalala(priceImpact.orderTotalBeforeHalala)}
            </div>
          </div>
        </div>

        {/* Customer Commercial Confirmation Notice when price increases */}
        {priceImpact.requiresCustomerConfirmation && (
          <div
            data-testid="customer-confirmation-box"
            className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3 text-xs ${
              revision.customerAck.confirmed
                ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                : "border-purple-300 bg-purple-50 text-purple-950"
            }`}
          >
            <div>
              {revision.customerAck.confirmed ? (
                <span>
                  <strong>تم توثيق موافقة العميل التجارية:</strong>{" "}
                  {revision.customerAck.confirmedBy} — (فرق السعر لا يُعدّ محصّلاً تلقائياً).
                </span>
              ) : (
                <span>
                  <strong>تأكيد العميل مطلوب:</strong> المراجعة تتضمن زيادة مالية — لا يُفترض
                  موافقة العميل دون توثيق صريح.
                </span>
              )}
            </div>
            {canConfirmCustomerAck && !revision.customerAck.confirmed && (
              <button
                type="button"
                data-testid="confirm-customer-ack-btn"
                disabled={busy}
                onClick={() => void onConfirmCustomerAck()}
                className="inline-flex items-center gap-1 rounded-xl bg-purple-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-purple-800"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>توثيق موافقة العميل</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* 2. BOM Difference & Consumed-vs-Reserved Inventory Panel */}
      <section
        data-testid="revision-bom-impact"
        className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black">
            <Boxes className="h-4 w-4 text-[#B87A3D]" />
            <span>فروقات المواد وأثر المخزون (المستهلك مقابل المتاح)</span>
          </div>
          <span
            data-testid="revision-inventory-status"
            className={`rounded-full px-3 py-1 text-[11px] font-extrabold ${
              materialImpact.hasShortage
                ? "bg-rose-100 text-rose-950"
                : materialImpact.hasConsumedMaterialWarning
                  ? "bg-amber-100 text-amber-950"
                  : "bg-emerald-100 text-emerald-950"
            }`}
          >
            {materialImpact.overallStatusAr}
          </span>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-right text-xs">
            <thead>
              <tr className="border-b border-stone-200 text-[11px] text-stone-500 dark:border-stone-800">
                <th className="py-2 pl-2 font-bold">المادة</th>
                <th className="px-2 py-2 font-bold">القديم</th>
                <th className="px-2 py-2 font-bold">الجديد</th>
                <th className="px-2 py-2 font-bold">مستهلك (لا يُسترد)</th>
                <th className="px-2 py-2 font-bold">مطلوب إضافياً</th>
                <th className="px-2 py-2 font-bold">المتاح</th>
                <th className="px-2 py-2 font-bold">النقص</th>
                <th className="py-2 pr-2 font-bold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200/70 dark:divide-stone-800">
              {materialImpact.rows.map((r) => (
                <tr
                  key={r.materialCode}
                  data-testid={`rev-bom-row-${r.materialCode}`}
                  className={
                    r.status === "SHORTAGE"
                      ? darkMode
                        ? "bg-rose-950/35"
                        : "bg-rose-50/70"
                      : ""
                  }
                >
                  <td className="py-2.5 pl-2">
                    <div className="font-extrabold">{r.nameAr}</div>
                    <div className="text-[10px] text-stone-500">{r.unitAr}</div>
                  </td>
                  <td className="px-2 py-2.5 font-mono">{r.oldRequirement}</td>
                  <td className="px-2 py-2.5 font-mono font-bold">{r.newRequirement}</td>
                  <td className="px-2 py-2.5 font-mono font-bold text-amber-700 dark:text-amber-400">
                    {r.consumedQuantity}
                  </td>
                  <td className="px-2 py-2.5 font-mono font-black">{r.additionalRequired}</td>
                  <td className="px-2 py-2.5 font-mono font-bold text-[#0E6B4E]">
                    {r.availableStock}
                  </td>
                  <td
                    data-testid={`rev-bom-shortage-${r.materialCode}`}
                    className={`px-2 py-2.5 font-mono font-black ${
                      r.shortageQuantity > 0 ? "text-rose-700 dark:text-rose-400" : "text-stone-400"
                    }`}
                  >
                    {r.shortageQuantity}
                  </td>
                  <td className="py-2.5 pr-2">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        r.status === "SHORTAGE"
                          ? "bg-rose-600 text-white"
                          : r.status === "CONSUMED_REVIEW"
                            ? "bg-amber-100 text-amber-950"
                            : "bg-emerald-100 text-emerald-900"
                      }`}
                    >
                      {r.statusLabelAr}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-2.5 text-[11px] text-stone-500">
          قاعدة السلامة المخزنية: المواد المستهلكة في محطات مكتملة (مثل قشرة التلبيس PVC) لا تعود
          تلقائياً للمخزون عند تغيير اللون، ووجود نقص إضافي يمنع استئناف العملية المتأثرة حتى التوريد.
        </p>
      </section>

      {/* 3. Production Impact & Per-Door Processing Decisions */}
      <section
        data-testid="revision-production-impact"
        className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black">
            <Factory className="h-4 w-4 text-[#0E6B4E]" />
            <span>تحليل أثر الإنتاج وقرارات معالجة الأبواب المتأثرة</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
            <span
              className={`rounded-full px-2.5 py-0.5 ${
                productionImpact.overallRisk === "HIGH"
                  ? "bg-rose-100 text-rose-950"
                  : productionImpact.overallRisk === "MEDIUM"
                    ? "bg-amber-100 text-amber-950"
                    : "bg-emerald-100 text-emerald-950"
              }`}
            >
              {productionImpact.overallRiskLabelAr}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-stone-700 dark:bg-stone-800 dark:text-stone-200">
              <Clock className="h-3 w-3" />
              <span>زمن إضافي تقديري: {productionImpact.totalAdditionalMinutes} دقيقة</span>
            </span>
          </div>
        </div>

        <div className={`mt-2.5 rounded-2xl border p-3 text-xs ${softBox}`}>
          <strong>أثر خطة التسليم: </strong>
          <span>{productionImpact.deliveryImpactAr}</span>
        </div>

        <div className="mt-3 space-y-3">
          {productionImpact.perDoor.map((d) => {
            const plan = treatments[d.doorId] ?? {
              doorId: d.doorId,
              decision: d.requiresTreatmentDecision ? "" : "APPLY_BEFORE_START",
              restartStation: null,
              decisionReasonAr: "",
              specialActionAr: null,
            };

            return (
              <div
                key={d.doorId}
                data-testid={`prod-impact-door-${d.doorId}`}
                className={`rounded-2xl border p-3.5 text-xs ${softBox}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="rounded bg-[#171412] px-2 py-0.5 font-mono text-[11px] font-black text-white">
                      {d.doorId}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold ${REVISION_DOOR_STATUS_META[d.originalStatus].badgeClass}`}
                    >
                      {REVISION_DOOR_STATUS_META[d.originalStatus].labelAr}
                    </span>
                    <span className="font-bold text-stone-600 dark:text-stone-300">
                      المحطة الحالية: {stationName(d.currentStation)}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${
                      d.severity === "HIGH"
                        ? "bg-rose-100 text-rose-900"
                        : d.severity === "MEDIUM"
                          ? "bg-amber-100 text-amber-950"
                          : "bg-emerald-100 text-emerald-900"
                    }`}
                  >
                    {d.severityLabelAr}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-stone-500">
                  <span>
                    المكتملة:{" "}
                    <strong>
                      {d.completedStations.length > 0
                        ? d.completedStations.map(stationName).join(" ← ")
                        : "لا توجد مراحل مكتملة"}
                    </strong>
                  </span>
                  <span>
                    المتأثرة بالتعديل:{" "}
                    <strong className="text-rose-700 dark:text-rose-400">
                      {d.impactedStations.length > 0
                        ? d.impactedStations.map(stationName).join("، ")
                        : "لا يوجد أثر مباشر"}
                    </strong>
                  </span>
                </div>

                <p className="mt-1.5 text-[11px] font-semibold text-[#0E6B4E]">
                  التوصية: {d.recommendationAr}
                </p>

                {d.blockedByMaterialShortage && (
                  <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 p-2 text-[11px] font-bold text-rose-950">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                    <span>
                      يُمنع استئناف العملية المتأثرة لهذا الباب تلقائياً لحين توفر المواد الإضافية الناقصة.
                    </span>
                  </div>
                )}

                {d.requiresTreatmentDecision && (
                  <div className="mt-3 grid gap-2.5 border-t border-stone-200 pt-3 sm:grid-cols-2 dark:border-stone-700">
                    <div>
                      <label className="text-[11px] font-extrabold">
                        قرار معالجة الباب (إلزامي لمدير الإنتاج):
                      </label>
                      <select
                        disabled={!canEditProductionPlans}
                        value={plan.decision}
                        data-testid={`treatment-select-${d.doorId}`}
                        onChange={(e) =>
                          onTreatmentChange(d.doorId, {
                            decision: e.target.value as DoorTreatmentDecision,
                            restartStation:
                              e.target.value === "REWORK_FROM_STATION"
                                ? plan.restartStation ?? d.impactedStations[0] ?? "CUTTING"
                                : null,
                          })
                        }
                        className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-70 ${inputCls}`}
                      >
                        <option value="">-- اختر خطة معالجة الباب --</option>
                        <option value="CONTINUE_CURRENT">استكمال من المحطة الحالية</option>
                        <option value="REWORK_FROM_STATION">إعادة العمل بدءاً من محطة محددة...</option>
                        <option value="SPECIAL_TECHNICAL">يتطلب قراراً فنياً خاصاً (إعادة تصنيع / فحص خاص)</option>
                      </select>
                    </div>

                    {plan.decision === "REWORK_FROM_STATION" && (
                      <div>
                        <label className="text-[11px] font-extrabold">
                          المحطة المستهدفة للعودة (1–5):
                        </label>
                        <select
                          disabled={!canEditProductionPlans}
                          value={plan.restartStation ?? "CUTTING"}
                          data-testid={`restart-station-${d.doorId}`}
                          onChange={(e) =>
                            onTreatmentChange(d.doorId, {
                              restartStation: e.target.value as Door5StationCode,
                            })
                          }
                          className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-70 ${inputCls}`}
                        >
                          {REVISION_STATIONS_ORDERED.map((st) => (
                            <option key={st.code} value={st.code}>
                              {st.step}. {st.labelAr} ({st.refMinutes} د)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-extrabold">
                        سبب القرار الإنتاجي (إلزامي):
                      </label>
                      <input
                        type="text"
                        disabled={!canEditProductionPlans}
                        value={plan.decisionReasonAr}
                        data-testid={`treatment-reason-${d.doorId}`}
                        onChange={(e) =>
                          onTreatmentChange(d.doorId, { decisionReasonAr: e.target.value })
                        }
                        placeholder="مثال: يتطلب إعادة القص وتفريغ الخط الآلي بعد تعديل العرض إلى 1000 مم..."
                        className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs disabled:opacity-70 ${inputCls}`}
                      />
                    </div>

                    {d.repeatedStations.length > 0 && (
                      <div className="flex items-center gap-1.5 rounded-xl bg-amber-50 p-2 text-[11px] font-bold text-amber-950 sm:col-span-2">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                        <span>
                          العمليات المطلوب تكرارها:{" "}
                          {d.repeatedStations.map(stationName).join(" ← ")} + فحص جودة جديد (الزمن
                          التقديري: +{d.estimatedAdditionalMinutes} دقيقة).
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Production Manager Action Bar */}
        {canEditProductionPlans && (
          <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-stone-200 pt-3 dark:border-stone-800">
            <button
              type="button"
              data-testid="save-prod-eval-btn"
              disabled={busy}
              onClick={() => void onSaveProductionEval(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold hover:border-[#0E6B4E] dark:border-stone-700"
            >
              <Save className="h-3.5 w-3.5" />
              <span>حفظ خطة الإنتاج</span>
            </button>
            <button
              type="button"
              data-testid="advance-prod-eval-btn"
              disabled={busy}
              onClick={() => void onSaveProductionEval(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d]"
            >
              <Send className="h-3.5 w-3.5" />
              <span>اعتماد التقييم الإنتاجي ورفعها للمدير</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
